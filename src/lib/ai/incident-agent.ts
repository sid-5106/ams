import 'server-only';

import { createHash } from 'node:crypto';

import { ChatCohere } from '@langchain/cohere';
import { MistralAIEmbeddings } from '@langchain/mistralai';
import { AIMessage, HumanMessage, SystemMessage } from '@langchain/core/messages';
import { z } from 'zod';

import { CHECKLIST_MAP } from '@/lib/constants';
import { getAssistantCache, hasRedisConfigured, setAssistantCache } from '@/lib/cache/assistant-cache';
import { createEmptyIncidentDraft, createIncidentSimilarityText } from '@/lib/incident';
import { supabaseAdmin } from '@/lib/supabase-admin';
import type {
  IncidentChatMessage,
  IncidentChecklistState,
  IncidentDraft,
  SimilarIncident,
} from '@/lib/types';

const NON_REALTIME_CACHE_TTL_SECONDS = Number(process.env.ASSISTANT_CACHE_TTL_SECONDS || 180);

type AssistantMode = 'live_realtime' | 'knowledge_guidance';
type AssistantIntentName =
  | 'open_incidents_now'
  | 'sla_now'
  | 'incidents_by_status'
  | 'incident_lookup'
  | 'checklist_guidance'
  | 'similar_resolution'
  | 'ticket_analytics'
  | 'incident_comparison'
  | 'general_conversation'
  | 'out_of_domain'
  | 'general';

type AssistantToolName =
  | 'list_open_incidents'
  | 'list_incidents_by_status'
  | 'get_sla_summary'
  | 'get_incident_by_number'
  | 'search_similar_incidents'
  | 'handle_general_conversation'
  | 'get_incident_checklist_guidance'
  | 'get_ticket_status_breakdown'
  | 'get_status_ratio'
  | 'get_status_percentage'
  | 'compare_incidents'
  | 'get_priority_distribution'
  | 'get_assignment_distribution';

type ToolPlan = {
  tool: AssistantToolName;
  args?: Record<string, unknown>;
};

type AssistantIntent = {
  mode: AssistantMode;
  name: AssistantIntentName;
  tools: ToolPlan[];
  semanticSlots: Record<string, unknown>;
};

const VALID_INCIDENT_STATUSES = ['Open', 'In Progress', 'Resolved', 'Closed'] as const;
type IncidentStatus = (typeof VALID_INCIDENT_STATUSES)[number];

type AssistantStructuredSection = {
  heading: string;
  bullets: string[];
};

type AssistantStructuredAnswer = {
  title: string;
  summary: string;
  sections: AssistantStructuredSection[];
  nextActions: string[];
  source: 'live_tool' | 'knowledge' | 'context_only' | 'mixed';
  confidence: 'high' | 'medium' | 'low';
};

type AssistantRunResult = {
  answer: string;
  structured: AssistantStructuredAnswer;
  metadata: {
    intent: AssistantIntentName;
    mode: AssistantMode;
    toolsCalled: AssistantToolName[];
    cacheHit: boolean;
    cacheProvider: 'redis' | 'memory' | 'none';
  };
};

const structuredOutputSchema = z.object({
  title: z.string().min(1).max(120),
  summary: z.string().min(1).max(1200),
  sections: z
    .array(
      z.object({
        heading: z.string().min(1).max(100),
        bullets: z.array(z.string().min(1).max(240)).max(8).default([]),
      })
    )
    .max(8)
    .default([]),
  nextActions: z.array(z.string().min(1).max(240)).max(8).default([]),
  source: z.enum(['live_tool', 'knowledge', 'context_only', 'mixed']).default('context_only'),
  confidence: z.enum(['high', 'medium', 'low']).default('medium'),
});

function getRequiredEnv(name: string) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function getEmbeddingsModel() {
  return new MistralAIEmbeddings({
    apiKey: getRequiredEnv('MISTRAL_API_KEY'),
    model: process.env.MISTRAL_EMBEDDING_MODEL || 'mistral-embed',
  });
}

function getChatModel() {
  return new ChatCohere({
    apiKey: getRequiredEnv('COHERE_API_KEY'),
    model: process.env.COHERE_CHAT_MODEL || 'command-a-03-2025',
    temperature: 0.2,
  });
}

export function vectorToSqlLiteral(vector: number[]) {
  return `[${vector.join(',')}]`;
}

export async function embedIncidentText(text: string) {
  return getEmbeddingsModel().embedQuery(text);
}

function mapSimilarIncident(row: any): SimilarIncident {
  return {
    id: row.id,
    incidentNumber: row.incident_number,
    description: row.description,
    priority: row.priority,
    status: row.status,
    assignedTo: row.assigned_to ?? '',
    affectedSystem: row.affected_system ?? '',
    resolution: row.resolution ?? '',
    rootCause: row.root_cause ?? '',
    similarity: Number(row.similarity ?? 0),
    createdAt: row.created_at,
  };
}

export async function keywordSearchSimilarIncidents(query: string, limit: number) {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const keywords = Array.from(
    new Set(
      trimmed
    .split(/\s+/)
    .filter((token) => token.length > 2)
        .map((token) => token.toLowerCase())
    )
  ).slice(0, 6);

  if (keywords.length === 0) {
    return [];
  }

  let builder = supabaseAdmin
    .from('incidents')
    .select('*')
    .order('updated_at', { ascending: false })
    .limit(20);

  if (keywords.length > 0) {
    const clauses = keywords.flatMap((keyword) => [
      `description.ilike.%${keyword}%`,
      `affected_system.ilike.%${keyword}%`,
      `reported_by.ilike.%${keyword}%`,
    ]);
    builder = builder.or(clauses.join(','));
  }

  const { data, error } = await builder;
  if (error) {
    throw error;
  }

  return (data ?? [])
    .map((row) => {
      const haystack = [row.description, row.affected_system, row.reported_by]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      const matchedKeywordCount = keywords.filter((keyword) => haystack.includes(keyword)).length;
      const similarity = matchedKeywordCount / keywords.length;

      return mapSimilarIncident({
        ...row,
        similarity,
        matchSource: 'keyword',
      });
    })
    .filter((row) => row.similarity >= 0.7)
    .sort((left, right) => right.similarity - left.similarity)
    .slice(0, limit);
}

export async function vectorSearchSimilarIncidents(query: string, limit = 5): Promise<SimilarIncident[]> {
  const embedding = await embedIncidentText(query);
  const { data, error } = await supabaseAdmin.rpc('match_incident_knowledge', {
    query_embedding_text: vectorToSqlLiteral(embedding),
    match_count: limit,
  });

  if (error) {
    throw error;
  }

  return (data ?? []).map((row: any) =>
    mapSimilarIncident({
      ...row,
      matchSource: 'vector',
    })
  );
}

export async function findSimilarIncidents(query: string, limit = 5): Promise<SimilarIncident[]> {
  try {
    return await vectorSearchSimilarIncidents(query, limit);
  } catch {
    return keywordSearchSimilarIncidents(query, limit);
  }
}

export async function upsertIncidentKnowledge(input: {
  incidentId: string;
  incidentNumber: string;
  priority: string;
  status: string;
  assignedTo: string;
  affectedSystem: string;
  reportedBy: string;
  description: string;
  rootCause: string;
  resolution: string;
  checklistState: IncidentChecklistState;
}) {
  const combinedText = createIncidentSimilarityText({
    system: input.affectedSystem,
    reporter: input.reportedBy,
    desc: input.description,
  });

  const embedding = await embedIncidentText(combinedText);
  const vectorLiteral = vectorToSqlLiteral(embedding);

  const metadata = {
    priority: input.priority,
    status: input.status,
    assigned_to: input.assignedTo,
    affected_system: input.affectedSystem,
    reported_by: input.reportedBy,
    root_cause: input.rootCause,
    resolution: input.resolution,
    checklist_state: input.checklistState,
  };

  const { error: upsertError } = await supabaseAdmin
    .from('incident_knowledge')
    .upsert(
      {
        incident_id: input.incidentId,
        incident_number: input.incidentNumber,
        content: combinedText,
        content_type: 'incident_similarity_memory',
        metadata,
        embedding: vectorLiteral,
        updated_at: new Date().toISOString(),
      },
      {
        onConflict: 'incident_id',
      }
    );

  if (upsertError) {
    throw upsertError;
  }

  const { error: incidentUpdateError } = await supabaseAdmin
    .from('incidents')
    .update({
      rag_content: combinedText,
      embedding_synced_at: new Date().toISOString(),
    })
    .eq('id', input.incidentId);

  if (incidentUpdateError) {
    throw incidentUpdateError;
  }
}

function getCurrentChecklistGuidance(draft: IncidentDraft) {
  const incompleteItems = CHECKLIST_MAP.incident.steps.flatMap((stepId: string, stepIndex: number) =>
    draft.checks[stepId]
      .map((checked, itemIndex) => ({
        checked,
        item: CHECKLIST_MAP.incident.items[stepIndex][itemIndex],
        step: CHECKLIST_MAP.incident.stepNames[stepIndex],
      }))
      .filter((entry) => !entry.checked)
      .slice(0, 3)
  );

  return {
    priority: draft.priority,
    status: draft.status,
    nextActions: incompleteItems,
  };
}

function createIncidentContext(draft?: IncidentDraft) {
  if (!draft) {
    return 'No live incident draft is available.';
  }

  return [
    `Incident Number: ${draft.num || 'new draft'}`,
    `Priority: ${draft.priority}`,
    `Status: ${draft.status}`,
    `Affected System: ${draft.system || 'not yet filled'}`,
    `Reported By: ${draft.reporter || 'not yet filled'}`,
    `Assigned To: ${draft.assignee || 'not yet filled'}`,
    `Description: ${draft.desc || 'not yet filled'}`,
    `Root Cause: ${draft.rootcause || 'not yet filled'}`,
    `Resolution: ${draft.resolution || 'not yet filled'}`,
  ].join('\n');
}

function normalizeQuestion(question: string) {
  return question.toLowerCase().replace(/\s+/g, ' ').trim();
}

function isGreetingOrCourtesy(normalized: string) {
  return /^(hi|hello|hey|good morning|good afternoon|good evening|thanks|thank you|bye|goodbye|ok|okay)\b/.test(
    normalized
  );
}

function isDomainQuestion(normalized: string) {
  return /(incident|incidents|ticket|tickets|checklist|sla|open|resolved|closed|in progress|priority|assigned|assignee|similar|resolution|root cause|system|status|triage|l1|l2|l3|compare|difference|ratio|percentage|percent|breakdown|distribution)/.test(
    normalized
  );
}

function extractIncidentNumber(question: string): string | null {
  const match = question.match(/\b[A-Za-z]{2,8}-\d{2,}\b/);
  return match ? match[0].toUpperCase() : null;
}

function extractIncidentNumbers(question: string): string[] {
  return Array.from(
    new Set((question.match(/\b[A-Za-z]{2,8}-\d{2,}\b/g) || []).map((value) => value.toUpperCase()))
  );
}

function extractOrderedStatuses(question: string): IncidentStatus[] {
  const normalized = normalizeQuestion(question);
  const statusPatterns: { status: IncidentStatus; pattern: RegExp }[] = [
    { status: 'In Progress', pattern: /\bin[- ]progress\b/g },
    { status: 'Resolved', pattern: /\bresolved\b/g },
    { status: 'Closed', pattern: /\bclosed\b/g },
    { status: 'Open', pattern: /\bopen\b/g },
  ];

  const matches = statusPatterns.flatMap(({ status, pattern }) =>
    Array.from(normalized.matchAll(pattern)).map((match) => ({
      status,
      index: match.index ?? Number.MAX_SAFE_INTEGER,
    }))
  );

  return matches
    .sort((left, right) => left.index - right.index)
    .map((entry) => entry.status)
    .filter((status, index, array) => array.indexOf(status) === index);
}

function extractStatuses(question: string): IncidentStatus[] {
  const normalized = normalizeQuestion(question);
  const statuses = new Set<IncidentStatus>();
  if (normalized.includes('open')) statuses.add('Open');
  if (normalized.includes('in progress') || normalized.includes('in-progress')) statuses.add('In Progress');
  if (normalized.includes('resolved')) statuses.add('Resolved');
  if (normalized.includes('closed')) statuses.add('Closed');
  return [...statuses];
}

function sanitizeStatuses(statuses: string[]): IncidentStatus[] {
  return statuses.filter((status): status is IncidentStatus =>
    VALID_INCIDENT_STATUSES.includes(status as IncidentStatus)
  );
}

function extractMetricKeyword(normalized: string) {
  if (/(percentage|percent|%)/.test(normalized)) return 'percentage';
  if (/\bratio\b/.test(normalized)) return 'ratio';
  if (/(distribution|breakdown|split)/.test(normalized)) return 'distribution';
  if (/(compare|difference|diff|versus|\bvs\b)/.test(normalized)) return 'comparison';
  if (/(count|how many|total)/.test(normalized)) return 'count';
  return 'summary';
}

function classifyIntent(question: string, draft?: IncidentDraft): AssistantIntent {
  const normalized = normalizeQuestion(question);
  const statuses = extractStatuses(question);
  const orderedStatuses = extractOrderedStatuses(question);
  const incidentNumbers = extractIncidentNumbers(question);
  const incidentFromQuestion = incidentNumbers[0] || extractIncidentNumber(question);
  const greetingOrCourtesy = isGreetingOrCourtesy(normalized);
  const domainQuestion = isDomainQuestion(normalized);
  const metric = extractMetricKeyword(normalized);

  const analyticsKeyword =
    /(ratio|percentage|percent|%|distribution|breakdown|count|how many|compare|difference|diff|versus|\bvs\b|most|least)/.test(
      normalized
    );

  const asksOpenNow =
    /(open|opened|active|current).*(incident|ticket)/.test(normalized) ||
    /(incident|ticket).*(open|opened|active|current)/.test(normalized);

  const asksSlaNow =
    /(sla|breach|at risk|on-track).*(now|current|today|right now)/.test(normalized) ||
    /(now|current|today|right now).*(sla|breach|at risk|on-track)/.test(normalized);

  const asksChecklist =
    /(checklist|next step|next action|what should l1 do|triage next|follow next)/.test(normalized);

  const asksSimilar =
    /(similar|same issue|past incident|previous incident|resolution|fix|workaround|rag)/.test(normalized);

  const asksStatusList =
    statuses.length > 0 &&
    /(incident|incidents|ticket|tickets)/.test(normalized) &&
    !asksOpenNow;

  const asksIncidentComparison =
    /(compare|difference|diff|versus|\bvs\b)/.test(normalized) &&
    incidentNumbers.length >= 2;

  const asksStatusRatio =
    /(ratio|versus|\bvs\b|compare)/.test(normalized) &&
    orderedStatuses.length >= 2 &&
    incidentNumbers.length < 2;

  const asksStatusPercentage =
    /(percentage|percent|%)/.test(normalized) &&
    statuses.length >= 1;

  const asksPriorityDistribution =
    /(priority|p1|p2|p3|p4)/.test(normalized) &&
    /(distribution|breakdown|split|count|counts|how many|most|least)/.test(normalized);

  const asksAssignmentDistribution =
    /(assigned|assignee|assignment|owner|l1|l2|l3|team)/.test(normalized) &&
    /(distribution|breakdown|split|count|counts|how many|most|least)/.test(normalized);

  const asksStatusBreakdown =
    !asksStatusRatio &&
    !asksStatusPercentage &&
    /(distribution|breakdown|split|count|counts|how many|total)/.test(normalized) &&
    /(status|open|resolved|closed|in progress)/.test(normalized);

  const asksIncidentLookup =
    Boolean(incidentFromQuestion) ||
    (/status|details|updates|resolution/.test(normalized) && Boolean(draft?.num));

  const tools: ToolPlan[] = [];
  let mode: AssistantMode = 'knowledge_guidance';
  let name: AssistantIntentName = 'general';
  const semanticSlots: Record<string, unknown> = {
    entity: 'incidents',
    metric,
    statuses,
  };

  if (greetingOrCourtesy) {
    return {
      mode,
      name: 'general_conversation',
      tools: [{ tool: 'handle_general_conversation', args: { question: normalized, kind: 'greeting' } }],
      semanticSlots: {
        entity: 'conversation',
        kind: 'greeting',
      },
    };
  }

  if (asksIncidentComparison) {
    mode = 'live_realtime';
    name = 'incident_comparison';
    tools.push({
      tool: 'compare_incidents',
      args: { incidentNumbers },
    });
    semanticSlots.metric = 'incident_comparison';
    semanticSlots.incidentNumbers = incidentNumbers;
  }

  if (asksStatusRatio) {
    mode = 'live_realtime';
    name = 'ticket_analytics';
    tools.push({
      tool: 'get_status_ratio',
      args: { leftStatus: orderedStatuses[0], rightStatus: orderedStatuses[1] },
    });
    semanticSlots.metric = 'ratio';
    semanticSlots.ratioPair = orderedStatuses.slice(0, 2);
  }

  if (asksStatusPercentage) {
    mode = 'live_realtime';
    name = 'ticket_analytics';
    tools.push({
      tool: 'get_status_percentage',
      args: { statuses },
    });
    semanticSlots.metric = 'percentage';
    semanticSlots.percentageStatuses = statuses;
  }

  if (asksPriorityDistribution) {
    mode = 'live_realtime';
    name = 'ticket_analytics';
    tools.push({ tool: 'get_priority_distribution' });
    semanticSlots.metric = 'priority_distribution';
    semanticSlots.groupBy = 'priority';
  }

  if (asksAssignmentDistribution) {
    mode = 'live_realtime';
    name = 'ticket_analytics';
    tools.push({ tool: 'get_assignment_distribution' });
    semanticSlots.metric = 'assignment_distribution';
    semanticSlots.groupBy = 'assigned_to';
  }

  if (asksStatusBreakdown) {
    mode = 'live_realtime';
    name = 'ticket_analytics';
    tools.push({
      tool: 'get_ticket_status_breakdown',
      args: { statuses: statuses.length > 0 ? statuses : VALID_INCIDENT_STATUSES },
    });
    semanticSlots.metric = 'status_breakdown';
    semanticSlots.statuses = statuses.length > 0 ? statuses : [...VALID_INCIDENT_STATUSES];
  }

  if (asksOpenNow) {
    mode = 'live_realtime';
    name = 'open_incidents_now';
    tools.push({ tool: 'list_open_incidents' });
    semanticSlots.metric = 'list';
    semanticSlots.statuses = ['Open', 'In Progress'];
    semanticSlots.scope = 'current';
  }

  if (asksSlaNow) {
    mode = 'live_realtime';
    name = 'sla_now';
    tools.push({ tool: 'get_sla_summary' });
    semanticSlots.metric = 'sla_summary';
    semanticSlots.scope = 'current';
  }

  if (asksStatusList) {
    name = mode === 'live_realtime' ? name : 'incidents_by_status';
    tools.push({
      tool: 'list_incidents_by_status',
      args: { statuses: statuses.length > 0 ? statuses : ['Open', 'In Progress'] },
    });
    semanticSlots.metric = 'list';
    semanticSlots.statuses = statuses.length > 0 ? statuses : ['Open', 'In Progress'];
  }

  if (asksIncidentLookup) {
    name = mode === 'live_realtime' ? name : 'incident_lookup';
    tools.push({
      tool: 'get_incident_by_number',
      args: { incidentNumber: incidentFromQuestion || draft?.num || '' },
    });
    semanticSlots.metric = 'detail';
    semanticSlots.incidentNumbers = [incidentFromQuestion || draft?.num || ''].filter(Boolean);
  }

  if (asksChecklist) {
    name = mode === 'live_realtime' ? name : 'checklist_guidance';
    tools.push({ tool: 'get_incident_checklist_guidance' });
    semanticSlots.metric = 'checklist';
  }

  if (asksSimilar) {
    name = mode === 'live_realtime' ? name : 'similar_resolution';
    tools.push({ tool: 'search_similar_incidents', args: { query: question, limit: 5 } });
    semanticSlots.metric = 'similarity';
  }

  if (tools.length === 0 && !domainQuestion) {
    return {
      mode,
      name: 'out_of_domain',
      tools: [{ tool: 'handle_general_conversation', args: { question: normalized, kind: 'out_of_domain' } }],
      semanticSlots: {
        entity: 'conversation',
        kind: 'out_of_domain',
      },
    };
  }

  if (tools.length === 0 && draft) {
    tools.push({ tool: 'get_incident_checklist_guidance' });
    name = 'checklist_guidance';
    semanticSlots.metric = 'checklist';
  }

  if (tools.length === 0 && analyticsKeyword) {
    mode = 'live_realtime';
    name = 'ticket_analytics';
    tools.push({ tool: 'get_ticket_status_breakdown', args: { statuses: [...VALID_INCIDENT_STATUSES] } });
    semanticSlots.metric = 'status_breakdown';
    semanticSlots.statuses = [...VALID_INCIDENT_STATUSES];
  }

  return { mode, name, tools, semanticSlots };
}

function dedupeToolPlan(tools: ToolPlan[]): ToolPlan[] {
  const seen = new Set<string>();
  return tools.filter((plan) => {
    const key = `${plan.tool}:${JSON.stringify(plan.args || {})}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function toolCatalog() {
  return [
    'list_open_incidents: open + in-progress incidents (live DB read).',
    'list_incidents_by_status: incidents filtered by status values (live DB read).',
    'get_sla_summary: SLA rollup for current incidents (live DB read).',
    'get_incident_by_number: details for one incident number (live DB read).',
    'get_ticket_status_breakdown: counts of incidents by requested status values.',
    'get_status_ratio: ratio between two statuses such as Open vs Resolved.',
    'get_status_percentage: percentage of tickets in one or more statuses out of total tickets.',
    'compare_incidents: field-by-field comparison for two or more incident numbers.',
    'get_priority_distribution: total and active-ticket counts across P1/P2/P3/P4.',
    'get_assignment_distribution: total and active-ticket counts grouped by assignee/L1/L2/L3.',
    'search_similar_incidents: semantic search for similar past incidents and resolutions.',
    'handle_general_conversation: handles greetings, courtesy replies, and out-of-domain refusal messages.',
    'get_incident_checklist_guidance: next unresolved checklist actions from current draft.',
  ].join('\n');
}

function handleGeneralConversation(
  question: string,
  kind: 'greeting' | 'out_of_domain'
): AssistantStructuredAnswer {
  if (kind === 'greeting') {
    const lower = question.toLowerCase();
    const summary = /\b(bye|goodbye)\b/.test(lower)
      ? 'Goodbye. I can help again whenever you need incident or ticketing support.'
      : /\b(thanks|thank you)\b/.test(lower)
        ? 'You are welcome. I can help with incidents, similar tickets, checklist guidance, and status lookups.'
        : 'Hello. I can help with incident logging, similar ticket lookup, checklist guidance, open incidents, and SLA status.';

    return {
      title: 'Incident Copilot',
      summary,
      sections: [],
      nextActions: [],
      source: 'context_only',
      confidence: 'high',
    };
  }

  return {
    title: 'Incident Copilot',
    summary:
      'I cannot help with that because I am strictly tied to this ticketing tool. I can help with incidents, similar tickets, checklist guidance, open incident status, and SLA summaries.',
    sections: [],
    nextActions: [
      'Ask about an incident number, open incidents, checklist actions, or similar tickets.',
    ],
    source: 'context_only',
    confidence: 'high',
  };
}

async function listOpenIncidents() {
  const { data, error } = await supabaseAdmin
    .from('incidents')
    .select(
      'id,incident_number,priority,status,assigned_to,description,affected_system,updated_at'
    )
    .in('status', ['Open', 'In Progress'])
    .order('updated_at', { ascending: false })
    .limit(20);

  if (error) throw error;
  return data ?? [];
}

async function listIncidentsByStatus(statuses: string[]) {
  const sanitizedStatuses = statuses.filter((status) =>
    ['Open', 'In Progress', 'Resolved', 'Closed'].includes(status)
  );
  if (sanitizedStatuses.length === 0) return [];

  const { data, error } = await supabaseAdmin
    .from('incidents')
    .select(
      'id,incident_number,priority,status,assigned_to,description,affected_system,updated_at'
    )
    .in('status', sanitizedStatuses)
    .order('updated_at', { ascending: false })
    .limit(20);

  if (error) throw error;
  return data ?? [];
}

async function getSlaSummary() {
  const { data, error } = await supabaseAdmin
    .from('incidents')
    .select('incident_number,status,sla_status,priority,assigned_to,updated_at')
    .in('status', ['Open', 'In Progress'])
    .order('updated_at', { ascending: false })
    .limit(200);

  if (error) throw error;

  const rows = data ?? [];
  const breakdown = {
    on_track: 0,
    at_risk: 0,
    breached: 0,
    unknown: 0,
  };

  for (const row of rows) {
    const normalized = String(row.sla_status || '').toLowerCase().trim();
    if (normalized === 'on-track' || normalized === 'on_track') breakdown.on_track += 1;
    else if (normalized === 'at-risk' || normalized === 'at_risk') breakdown.at_risk += 1;
    else if (normalized === 'breached') breakdown.breached += 1;
    else breakdown.unknown += 1;
  }

  return {
    total_open_scope: rows.length,
    breakdown,
    top_critical: rows.filter((row) => row.priority === 'P1').slice(0, 5),
  };
}

async function getIncidentByNumber(incidentNumber: string) {
  if (!incidentNumber.trim()) {
    return null;
  }

  const { data, error } = await supabaseAdmin
    .from('incidents')
    .select('*')
    .eq('incident_number', incidentNumber.trim().toUpperCase())
    .maybeSingle();

  if (error) throw error;
  return data;
}

async function getIncidentAnalyticsRows() {
  const { data, error } = await supabaseAdmin
    .from('incidents')
    .select(
      'incident_number,status,priority,assigned_to,affected_system,reported_by,description,root_cause,resolution,sla_status,escalation_triggered,created_at,updated_at'
    )
    .order('updated_at', { ascending: false })
    .limit(500);

  if (error) throw error;
  return data ?? [];
}

async function getTicketStatusBreakdown(statuses?: string[]) {
  const rows = await getIncidentAnalyticsRows();
  const scopedStatuses =
    sanitizeStatuses(statuses ?? []).length > 0
      ? sanitizeStatuses(statuses ?? [])
      : [...VALID_INCIDENT_STATUSES];

  const counts = Object.fromEntries(scopedStatuses.map((status) => [status, 0])) as Record<string, number>;

  for (const row of rows) {
    const status = String(row.status || '');
    if (status in counts) {
      counts[status] += 1;
    }
  }

  return {
    totalTickets: rows.length,
    statuses: scopedStatuses,
    counts,
  };
}

async function getStatusRatio(leftStatus: string, rightStatus: string) {
  const [sanitizedLeft, sanitizedRight] = sanitizeStatuses([leftStatus, rightStatus]);
  const rows = await getIncidentAnalyticsRows();

  const leftCount = rows.filter((row) => row.status === sanitizedLeft).length;
  const rightCount = rows.filter((row) => row.status === sanitizedRight).length;

  return {
    leftStatus: sanitizedLeft,
    rightStatus: sanitizedRight,
    leftCount,
    rightCount,
    ratio: rightCount === 0 ? null : Number((leftCount / rightCount).toFixed(2)),
    ratioText: `${leftCount}:${rightCount}`,
    totalTickets: rows.length,
  };
}

async function getStatusPercentage(statuses: string[]) {
  const scopedStatuses = sanitizeStatuses(statuses);
  const rows = await getIncidentAnalyticsRows();
  const matchingCount = rows.filter((row) => scopedStatuses.includes(row.status as IncidentStatus)).length;
  const totalTickets = rows.length;

  return {
    statuses: scopedStatuses,
    matchingCount,
    totalTickets,
    percentage: totalTickets === 0 ? 0 : Number(((matchingCount / totalTickets) * 100).toFixed(2)),
  };
}

function summarizeComparisonValue(value: unknown) {
  if (typeof value === 'string') {
    return value.length > 160 ? `${value.slice(0, 157)}...` : value;
  }

  return value;
}

async function compareIncidents(incidentNumbers: string[]) {
  const normalizedIncidentNumbers = Array.from(new Set(incidentNumbers.map((value) => value.trim().toUpperCase()))).filter(Boolean);

  if (normalizedIncidentNumbers.length < 2) {
    return {
      requestedIncidentNumbers: normalizedIncidentNumbers,
      foundCount: 0,
      incidents: [],
      differingFields: [],
      note: 'Need at least two incident numbers to compare incidents.',
    };
  }

  const { data, error } = await supabaseAdmin
    .from('incidents')
    .select(
      'incident_number,priority,status,assigned_to,affected_system,reported_by,description,root_cause,resolution,sla_status,escalation_triggered,created_at,updated_at'
    )
    .in('incident_number', normalizedIncidentNumbers);

  if (error) throw error;

  const incidents = normalizedIncidentNumbers
    .map((incidentNumber) =>
      (data ?? []).find((row) => row.incident_number === incidentNumber)
    )
    .filter((incident): incident is NonNullable<typeof incident> => Boolean(incident));

  const comparableFields = [
    'priority',
    'status',
    'assigned_to',
    'affected_system',
    'reported_by',
    'description',
    'root_cause',
    'resolution',
    'sla_status',
    'escalation_triggered',
  ] as const;

  const differingFields = comparableFields
    .map((field) => {
      const values = incidents.map((incident) => ({
        incidentNumber: incident.incident_number,
        value: summarizeComparisonValue(incident[field]),
      }));
      const uniqueValues = Array.from(new Set(values.map((entry) => JSON.stringify(entry.value))));
      return uniqueValues.length > 1 ? { field, values } : null;
    })
    .filter(Boolean);

  return {
    requestedIncidentNumbers: normalizedIncidentNumbers,
    foundCount: incidents.length,
    incidents,
    differingFields,
    note:
      incidents.length < normalizedIncidentNumbers.length
        ? 'Some requested incident numbers were not found in the current dataset.'
        : null,
  };
}

async function getPriorityDistribution() {
  const rows = await getIncidentAnalyticsRows();
  const priorities = ['P1', 'P2', 'P3', 'P4'];
  const totals = Object.fromEntries(priorities.map((priority) => [priority, 0])) as Record<string, number>;
  const openCounts = Object.fromEntries(priorities.map((priority) => [priority, 0])) as Record<string, number>;

  for (const row of rows) {
    const priority = String(row.priority || '');
    if (priority in totals) {
      totals[priority] += 1;
      if (row.status === 'Open' || row.status === 'In Progress') {
        openCounts[priority] += 1;
      }
    }
  }

  return {
    totalTickets: rows.length,
    totals,
    openCounts,
  };
}

async function getAssignmentDistribution() {
  const rows = await getIncidentAnalyticsRows();
  const grouped = new Map<string, { total: number; active: number; p1: number }>();

  for (const row of rows) {
    const assignee = String(row.assigned_to || 'Unassigned');
    const current = grouped.get(assignee) || { total: 0, active: 0, p1: 0 };
    current.total += 1;
    if (row.status === 'Open' || row.status === 'In Progress') {
      current.active += 1;
    }
    if (row.priority === 'P1') {
      current.p1 += 1;
    }
    grouped.set(assignee, current);
  }

  const breakdown = Array.from(grouped.entries())
    .map(([assignee, counts]) => ({ assignee, ...counts }))
    .sort((left, right) => right.active - left.active || right.total - left.total);

  return {
    totalTickets: rows.length,
    breakdown,
    topActiveAssignee: breakdown[0] ?? null,
  };
}

function messageContentToString(content: unknown): string {
  if (typeof content === 'string') {
    return content;
  }

  if (Array.isArray(content)) {
    return content
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object' && 'text' in item) {
          const text = (item as { text?: unknown }).text;
          return typeof text === 'string' ? text : '';
        }
        return '';
      })
      .filter(Boolean)
      .join('\n');
  }

  return String(content ?? '');
}

function extractJsonObject(raw: string): string | null {
  const codeFenceMatch = raw.match(/```json\s*([\s\S]*?)\s*```/i);
  if (codeFenceMatch?.[1]) {
    return codeFenceMatch[1];
  }

  const firstBrace = raw.indexOf('{');
  if (firstBrace < 0) return null;
  const lastBrace = raw.lastIndexOf('}');
  if (lastBrace <= firstBrace) return null;
  return raw.slice(firstBrace, lastBrace + 1);
}

function parseStructuredAnswer(raw: string, fallbackSource: AssistantStructuredAnswer['source']) {
  const parsedSegment = extractJsonObject(raw);
  if (parsedSegment) {
    try {
      const parsedJson = JSON.parse(parsedSegment);
      const validated = structuredOutputSchema.parse(parsedJson);
      return validated;
    } catch {
      // Ignore and fallback below.
    }
  }

  return {
    title: 'Incident Copilot Response',
    summary: raw.trim() || 'No response generated.',
    sections: [],
    nextActions: [],
    source: fallbackSource,
    confidence: 'low',
  } satisfies AssistantStructuredAnswer;
}

function renderStructuredAnswer(answer: AssistantStructuredAnswer) {
  const lines: string[] = [];
  lines.push(answer.title);
  lines.push(answer.summary);

  for (const section of answer.sections) {
    lines.push('');
    lines.push(`${section.heading}:`);
    for (const bullet of section.bullets) {
      lines.push(`- ${bullet}`);
    }
  }

  if (answer.nextActions.length > 0) {
    lines.push('');
    lines.push('Recommended Next Actions:');
    for (const action of answer.nextActions) {
      lines.push(`- ${action}`);
    }
  }

  lines.push('');
  lines.push(`Confidence: ${answer.confidence}`);
  return lines.join('\n');
}

function buildCacheKey(input: {
  question: string;
  intent: AssistantIntent;
  draft?: IncidentDraft;
}) {
  const compactDraft = input.draft
    ? {
        num: input.draft.num,
        priority: input.draft.priority,
        status: input.draft.status,
        system: input.draft.system,
        assignee: input.draft.assignee,
        desc: input.draft.desc.slice(0, 220),
        rootcause: input.draft.rootcause.slice(0, 180),
        resolution: input.draft.resolution.slice(0, 180),
        checks: input.draft.checks,
      }
    : null;

  const payload = JSON.stringify({
    intent: input.intent.name,
    mode: input.intent.mode,
    slots: input.intent.semanticSlots,
    draft: compactDraft,
  });

  return createHash('sha256').update(payload).digest('hex');
}

function buildSimilarQuery(question: string, draft?: IncidentDraft) {
  return [question, draft?.desc, draft?.system, draft?.reporter]
    .filter(Boolean)
    .join('\n')
    .trim();
}

function shouldBypassAssistantCache(intent: AssistantIntent) {
  return intent.name === 'general_conversation' || intent.name === 'out_of_domain';
}

function resolveCacheProviderName(cacheable: boolean): 'redis' | 'memory' | 'none' {
  if (!cacheable) {
    return 'none';
  }

  return hasRedisConfigured() ? 'redis' : 'memory';
}

async function executeToolPlan(
  plan: ToolPlan,
  input: { question: string; draft?: IncidentDraft }
): Promise<unknown> {
  switch (plan.tool) {
    case 'list_open_incidents':
      return listOpenIncidents();
    case 'list_incidents_by_status':
      return listIncidentsByStatus((plan.args?.statuses as string[]) || []);
    case 'get_sla_summary':
      return getSlaSummary();
    case 'get_incident_by_number':
      return getIncidentByNumber(String(plan.args?.incidentNumber || input.draft?.num || ''));
    case 'get_ticket_status_breakdown':
      return getTicketStatusBreakdown((plan.args?.statuses as string[]) || []);
    case 'get_status_ratio':
      return getStatusRatio(String(plan.args?.leftStatus || ''), String(plan.args?.rightStatus || ''));
    case 'get_status_percentage':
      return getStatusPercentage((plan.args?.statuses as string[]) || []);
    case 'compare_incidents':
      return compareIncidents((plan.args?.incidentNumbers as string[]) || []);
    case 'get_priority_distribution':
      return getPriorityDistribution();
    case 'get_assignment_distribution':
      return getAssignmentDistribution();
    case 'search_similar_incidents':
      return findSimilarIncidents(
        String(plan.args?.query || buildSimilarQuery(input.question, input.draft) || input.question),
        Number(plan.args?.limit || 5)
      );
    case 'handle_general_conversation':
      return handleGeneralConversation(
        String(plan.args?.question || input.question),
        (plan.args?.kind as 'greeting' | 'out_of_domain') || 'out_of_domain'
      );
    case 'get_incident_checklist_guidance':
      return getCurrentChecklistGuidance(input.draft ?? createEmptyIncidentDraft());
    default:
      return null;
  }
}

export async function runIncidentAssistant(input: {
  question: string;
  draft?: IncidentDraft;
  history?: IncidentChatMessage[];
}): Promise<AssistantRunResult> {
  const intent = classifyIntent(input.question, input.draft);
  intent.tools = dedupeToolPlan(intent.tools);
  const currentContext = createIncidentContext(input.draft);
  const isRealtime = intent.mode === 'live_realtime';
  const shouldSkipCache = shouldBypassAssistantCache(intent);
  const shouldReadCache = !shouldSkipCache;
  const shouldWriteCache = !shouldSkipCache;
  const cacheProvider = resolveCacheProviderName(shouldWriteCache);
  const cacheKey = buildCacheKey({
    question: input.question,
    intent,
    draft: input.draft,
  });

  if (shouldReadCache) {
    const cached = await getAssistantCache<AssistantRunResult>(cacheKey);
    if (cached) {
      return {
        ...cached,
        metadata: {
          ...cached.metadata,
          cacheHit: true,
        },
      };
    }
  }

  const toolResults: Record<string, unknown> = {};
  const toolsCalled: AssistantToolName[] = [];

  for (const plan of intent.tools) {
    const output = await executeToolPlan(plan, { question: input.question, draft: input.draft });
    toolResults[plan.tool] = output;
    toolsCalled.push(plan.tool);
  }

  if (
    toolsCalled.length === 1 &&
    toolsCalled[0] === 'handle_general_conversation' &&
    toolResults.handle_general_conversation
  ) {
    const structured = structuredOutputSchema.parse(toolResults.handle_general_conversation);
    return {
      answer: renderStructuredAnswer(structured),
      structured,
      metadata: {
        intent: intent.name,
        mode: intent.mode,
        toolsCalled,
        cacheHit: false,
        cacheProvider,
      },
    };
  }

  const systemPrompt = [
    'You are the Incident Copilot for an AMS demo ticketing system.',
    'You only have read access. Never claim to create, update, or close incidents.',
    'Use retrieved tool outputs first. If data is missing, say it clearly.',
    'For math, ratios, percentages, comparisons, and breakdowns, treat tool outputs as the source of truth and do not invent calculations.',
    '',
    'Routing policy:',
    '- For all ticket-related intents, prefer cached final text if it exists and is within TTL.',
    '- If cache is not available, rely on fresh tool outputs and then cache the result.',
    '- For knowledge_guidance intents, use checklist + similar incidents + current draft context.',
    '',
    'Available tools:',
    toolCatalog(),
    '',
    'Output contract:',
    '- Return JSON only.',
    '- Use schema: {"title":string,"summary":string,"sections":[{"heading":string,"bullets":string[]}],"nextActions":string[],"source":"live_tool|knowledge|context_only|mixed","confidence":"high|medium|low"}.',
    '- Keep bullets short and actionable.',
    '- Never dump raw arrays/tables in summary; summarize them.',
    '',
    `Current incident draft:\n${currentContext}`,
  ].join('\n');

  const historyMessages =
    input.history?.slice(-6).map((message) =>
      message.role === 'assistant'
        ? new AIMessage(message.content.slice(0, 1000))
        : new HumanMessage(message.content.slice(0, 1000))
    ) ?? [];

  const userPrompt = [
    `User question:\n${input.question}`,
    `Intent: ${intent.name} (${intent.mode})`,
    `Tools called: ${toolsCalled.length > 0 ? toolsCalled.join(', ') : 'none'}`,
    `Tool outputs:\n${toolsCalled.length > 0 ? JSON.stringify(toolResults, null, 2) : 'No tool outputs were required.'}`,
  ].join('\n\n');

  const finalResponse = await getChatModel().invoke([
    new SystemMessage(systemPrompt),
    ...historyMessages,
    new HumanMessage(userPrompt),
  ]);

  const rawModelOutput = messageContentToString(finalResponse.content);
  const fallbackSource: AssistantStructuredAnswer['source'] =
    toolsCalled.length > 0 ? (isRealtime ? 'live_tool' : 'mixed') : 'context_only';

  const structured = parseStructuredAnswer(rawModelOutput, fallbackSource);
  const answer = renderStructuredAnswer(structured);

  const result: AssistantRunResult = {
    answer,
    structured,
    metadata: {
      intent: intent.name,
      mode: intent.mode,
      toolsCalled,
      cacheHit: false,
      cacheProvider,
    },
  };

  if (shouldWriteCache) {
    await setAssistantCache(cacheKey, result, NON_REALTIME_CACHE_TTL_SECONDS);
  }

  return result;
}
