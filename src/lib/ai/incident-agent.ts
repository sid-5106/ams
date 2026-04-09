import 'server-only';

import { createHash } from 'node:crypto';

import { ChatCohere } from '@langchain/cohere';
import { MistralAIEmbeddings } from '@langchain/mistralai';
import { AIMessage, HumanMessage, SystemMessage } from '@langchain/core/messages';
import { z } from 'zod';

import { CHECKLIST_MAP } from '@/lib/constants';
import { getAssistantCache, hasRedisConfigured, setAssistantCache } from '@/lib/cache/assistant-cache';
import { createEmptyIncidentDraft, createIncidentSearchText } from '@/lib/incident';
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
  | 'reminders_now'
  | 'incidents_by_status'
  | 'incident_lookup'
  | 'checklist_guidance'
  | 'similar_resolution'
  | 'general';

type AssistantToolName =
  | 'list_open_incidents'
  | 'list_incidents_by_status'
  | 'list_urgent_reminders'
  | 'get_sla_summary'
  | 'get_incident_by_number'
  | 'search_similar_incidents'
  | 'get_incident_checklist_guidance';

type ToolPlan = {
  tool: AssistantToolName;
  args?: Record<string, unknown>;
};

type AssistantIntent = {
  mode: AssistantMode;
  name: AssistantIntentName;
  tools: ToolPlan[];
};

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

async function textFallbackSearch(query: string, limit: number) {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const keywords = trimmed
    .split(/\s+/)
    .filter((token) => token.length > 2)
    .slice(0, 4);

  let builder = supabaseAdmin
    .from('incidents')
    .select('*')
    .order('updated_at', { ascending: false })
    .limit(limit);

  if (keywords.length > 0) {
    const clauses = keywords.flatMap((keyword) => [
      `description.ilike.%${keyword}%`,
      `root_cause.ilike.%${keyword}%`,
      `resolution.ilike.%${keyword}%`,
      `affected_system.ilike.%${keyword}%`,
    ]);
    builder = builder.or(clauses.join(','));
  }

  const { data, error } = await builder;
  if (error) {
    throw error;
  }

  return (data ?? []).map((row) =>
    mapSimilarIncident({
      ...row,
      similarity: 0.35,
    })
  );
}

export async function findSimilarIncidents(query: string, limit = 5): Promise<SimilarIncident[]> {
  try {
    const embedding = await embedIncidentText(query);
    const { data, error } = await supabaseAdmin.rpc('match_incident_knowledge', {
      query_embedding_text: vectorToSqlLiteral(embedding),
      match_count: limit,
    });

    if (error) {
      return textFallbackSearch(query, limit);
    }

    return (data ?? []).map(mapSimilarIncident);
  } catch {
    return textFallbackSearch(query, limit);
  }
}

export async function upsertIncidentKnowledge(input: {
  incidentId: string;
  incidentNumber: string;
  priority: string;
  status: string;
  assignedTo: string;
  affectedSystem: string;
  description: string;
  rootCause: string;
  resolution: string;
  reminderNote: string;
  checklistState: IncidentChecklistState;
  entireJson: Record<string, unknown>;
}) {
  const combinedText = createIncidentSearchText({
    num: input.incidentNumber,
    priority: input.priority,
    system: input.affectedSystem,
    status: input.status,
    assignee: input.assignedTo,
    desc: input.description,
    rootcause: input.rootCause,
    resolution: input.resolution,
    reminderNote: input.reminderNote,
    checks: input.checklistState,
  });

  const embedding = await embedIncidentText(combinedText);

  const { error } = await supabaseAdmin.rpc('upsert_incident_knowledge', {
    p_incident_id: input.incidentId,
    p_incident_number: input.incidentNumber,
    p_title: input.description,
    p_content: combinedText,
    p_content_type: 'incident_resolution_memory',
    p_metadata: {
      priority: input.priority,
      status: input.status,
      assigned_to: input.assignedTo,
      affected_system: input.affectedSystem,
      root_cause: input.rootCause,
      resolution: input.resolution,
      reminder_note: input.reminderNote,
      checklist_state: input.checklistState,
      entire_json: input.entireJson,
    },
    p_embedding_text: vectorToSqlLiteral(embedding),
  });

  if (error) {
    throw error;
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
    `Reminder: ${draft.reminder.at || 'not set'} | ${draft.reminder.note || 'no note'}`,
  ].join('\n');
}

function normalizeQuestion(question: string) {
  return question.toLowerCase().replace(/\s+/g, ' ').trim();
}

function extractIncidentNumber(question: string): string | null {
  const match = question.match(/\b[A-Za-z]{2,8}-\d{2,}\b/);
  return match ? match[0].toUpperCase() : null;
}

function extractStatuses(question: string): string[] {
  const normalized = normalizeQuestion(question);
  const statuses = new Set<string>();
  if (normalized.includes('open')) statuses.add('Open');
  if (normalized.includes('in progress') || normalized.includes('in-progress')) statuses.add('In Progress');
  if (normalized.includes('resolved')) statuses.add('Resolved');
  if (normalized.includes('closed')) statuses.add('Closed');
  return [...statuses];
}

function classifyIntent(question: string, draft?: IncidentDraft): AssistantIntent {
  const normalized = normalizeQuestion(question);
  const statuses = extractStatuses(question);
  const incidentFromQuestion = extractIncidentNumber(question);

  const asksOpenNow =
    /(open|opened|active|current).*(incident|ticket)/.test(normalized) ||
    /(incident|ticket).*(open|opened|active|current)/.test(normalized);

  const asksSlaNow =
    /(sla|breach|at risk|on-track).*(now|current|today|right now)/.test(normalized) ||
    /(now|current|today|right now).*(sla|breach|at risk|on-track)/.test(normalized);

  const asksRemindersNow =
    /(reminder|reminders).*(now|current|today|urgent|pending)/.test(normalized) ||
    /(now|current|today|urgent|pending).*(reminder|reminders)/.test(normalized);

  const asksChecklist =
    /(checklist|next step|next action|what should l1 do|triage next|follow next)/.test(normalized);

  const asksSimilar =
    /(similar|same issue|past incident|previous incident|resolution|fix|workaround|rag)/.test(normalized);

  const asksStatusList =
    statuses.length > 0 &&
    /(incident|incidents|ticket|tickets)/.test(normalized) &&
    !asksOpenNow;

  const asksIncidentLookup =
    Boolean(incidentFromQuestion) ||
    (/status|details|updates|resolution/.test(normalized) && Boolean(draft?.num));

  const tools: ToolPlan[] = [];
  let mode: AssistantMode = 'knowledge_guidance';
  let name: AssistantIntentName = 'general';

  if (asksOpenNow) {
    mode = 'live_realtime';
    name = 'open_incidents_now';
    tools.push({ tool: 'list_open_incidents' });
  }

  if (asksSlaNow) {
    mode = 'live_realtime';
    name = 'sla_now';
    tools.push({ tool: 'get_sla_summary' });
  }

  if (asksRemindersNow) {
    mode = 'live_realtime';
    name = 'reminders_now';
    tools.push({ tool: 'list_urgent_reminders' });
  }

  if (asksStatusList) {
    name = mode === 'live_realtime' ? name : 'incidents_by_status';
    tools.push({
      tool: 'list_incidents_by_status',
      args: { statuses: statuses.length > 0 ? statuses : ['Open', 'In Progress'] },
    });
  }

  if (asksIncidentLookup) {
    name = mode === 'live_realtime' ? name : 'incident_lookup';
    tools.push({
      tool: 'get_incident_by_number',
      args: { incidentNumber: incidentFromQuestion || draft?.num || '' },
    });
  }

  if (asksChecklist) {
    name = mode === 'live_realtime' ? name : 'checklist_guidance';
    tools.push({ tool: 'get_incident_checklist_guidance' });
  }

  if (asksSimilar) {
    name = mode === 'live_realtime' ? name : 'similar_resolution';
    tools.push({ tool: 'search_similar_incidents', args: { query: question, limit: 5 } });
  }

  if (tools.length === 0 && draft) {
    tools.push({ tool: 'get_incident_checklist_guidance' });
    name = 'checklist_guidance';
  }

  return { mode, name, tools };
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
    'list_urgent_reminders: reminder queue sorted by urgency (live DB read).',
    'get_sla_summary: SLA rollup for current incidents (live DB read).',
    'get_incident_by_number: details for one incident number (live DB read).',
    'search_similar_incidents: semantic search for similar past incidents and resolutions.',
    'get_incident_checklist_guidance: next unresolved checklist actions from current draft.',
  ].join('\n');
}

async function listOpenIncidents() {
  const { data, error } = await supabaseAdmin
    .from('incidents')
    .select(
      'id,incident_number,priority,status,assigned_to,description,affected_system,reminder_at,reminder_note,updated_at'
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
      'id,incident_number,priority,status,assigned_to,description,affected_system,reminder_at,reminder_note,updated_at'
    )
    .in('status', sanitizedStatuses)
    .order('updated_at', { ascending: false })
    .limit(20);

  if (error) throw error;
  return data ?? [];
}

async function listUrgentReminders() {
  const { data, error } = await supabaseAdmin
    .from('incidents')
    .select('id,incident_number,priority,status,assigned_to,reminder_at,reminder_note,updated_at')
    .in('status', ['Open', 'In Progress'])
    .not('reminder_at', 'is', null)
    .order('reminder_at', { ascending: true })
    .limit(20);

  if (error) throw error;

  const now = Date.now();
  return (data ?? []).map((row) => {
    const reminderTime = row.reminder_at ? new Date(row.reminder_at).getTime() : Number.NaN;
    const deltaMinutes = Number.isNaN(reminderTime)
      ? null
      : Math.round((reminderTime - now) / (1000 * 60));

    const urgency =
      deltaMinutes === null
        ? 'unknown'
        : deltaMinutes < 0
          ? 'overdue'
          : deltaMinutes <= 30
            ? 'due_soon'
            : 'scheduled';

    return {
      ...row,
      urgency,
      delta_minutes: deltaMinutes,
    };
  });
}

async function getSlaSummary() {
  const { data, error } = await supabaseAdmin
    .from('incidents')
    .select('incident_number,status,sla_status,priority,assigned_to,reminder_at,updated_at')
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
        reminderNote: input.draft.reminder.note.slice(0, 140),
        checks: input.draft.checks,
      }
    : null;

  const payload = JSON.stringify({
    q: normalizeQuestion(input.question),
    intent: input.intent.name,
    mode: input.intent.mode,
    tools: input.intent.tools,
    draft: compactDraft,
  });

  return createHash('sha256').update(payload).digest('hex');
}

function buildSimilarQuery(question: string, draft?: IncidentDraft) {
  return [question, draft?.desc, draft?.rootcause, draft?.resolution]
    .filter(Boolean)
    .join('\n')
    .trim();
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
    case 'list_urgent_reminders':
      return listUrgentReminders();
    case 'get_sla_summary':
      return getSlaSummary();
    case 'get_incident_by_number':
      return getIncidentByNumber(String(plan.args?.incidentNumber || input.draft?.num || ''));
    case 'search_similar_incidents':
      return findSimilarIncidents(
        String(plan.args?.query || buildSimilarQuery(input.question, input.draft) || input.question),
        Number(plan.args?.limit || 5)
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
  const cacheKey = buildCacheKey({
    question: input.question,
    intent,
    draft: input.draft,
  });

  if (!isRealtime) {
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

  const systemPrompt = [
    'You are the Incident Copilot for an AMS demo ticketing system.',
    'You only have read access. Never claim to create, update, or close incidents.',
    'Use retrieved tool outputs first. If data is missing, say it clearly.',
    '',
    'Routing policy:',
    '- For live_realtime intents (open tickets now, SLA now, reminders now), rely on live tool outputs.',
    '- For these live_realtime intents, do not use cached final text or stale assumptions.',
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
      cacheProvider: hasRedisConfigured() ? 'redis' : isRealtime ? 'none' : 'memory',
    },
  };

  if (!isRealtime) {
    await setAssistantCache(cacheKey, result, NON_REALTIME_CACHE_TTL_SECONDS);
  }

  return result;
}
