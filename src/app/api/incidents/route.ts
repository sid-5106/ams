import { NextResponse } from 'next/server';

import { buildIncidentEntireJson, createDefaultChecks, createDefaultGates, createIncidentWorkflowState } from '@/lib/incident';
import { upsertIncidentKnowledge } from '@/lib/ai/incident-agent';
import { supabaseAdmin } from '@/lib/supabase-admin';
import type { IncidentDraft, IncidentRecord } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function badRequest(message: string) {
  return NextResponse.json({ error: message }, { status: 400 });
}

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchIncidentsWithRetry(maxRetries = 2) {
  let attempts = 0;
  let lastError: any = null;

  while (attempts <= maxRetries) {
    const { data, error } = await supabaseAdmin
      .from('incidents')
      .select('*')
      .order('updated_at', { ascending: false });

    if (!error) {
      return { data, error: null as any };
    }

    lastError = error;
    const transient =
      /fetch failed|network|timeout|tempor/i.test(String(error.message || ''));

    if (!transient || attempts === maxRetries) {
      break;
    }

    attempts += 1;
    await wait(250 * attempts);
  }

  return { data: null as any, error: lastError };
}

function mapIncidentRowToRecord(row: any): IncidentRecord {
  const checklistState = row.checklist_state ?? createDefaultChecks();
  const gateState = row.gate_state ?? createDefaultGates();
  const timestamp = row.created_at
    ? new Date(row.created_at).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      })
    : '';

  return {
    id: Number(new Date(row.created_at ?? Date.now()).getTime()),
    timestamp,
    type: 'incident',
    num: row.incident_number,
    desc: row.description,
    assignee: row.assigned_to ?? '',
    status: row.status,
    priority: row.priority,
    system: row.affected_system ?? '',
    reporter: row.reported_by ?? '',
    rootcause: row.root_cause ?? '',
    resolution: row.resolution ?? '',
    checklistState,
    gateState,
    workflowSteps: createIncidentWorkflowState(checklistState),
    gateAnswers: gateState,
    entireJson: row.entire_json ?? undefined,
  };
}

export async function GET() {
  try {
    const { data, error } = await fetchIncidentsWithRetry(2);

    if (error) {
      return NextResponse.json(
        {
          error: `Unable to fetch incidents right now (${error.message}). Please retry in a few seconds.`,
        },
        { status: 503 }
      );
    }

    return NextResponse.json({
      incidents: (data ?? []).map(mapIncidentRowToRecord),
      rows: data ?? [],
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message ?? 'Unexpected error while fetching incidents.' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const body = (await request.json()) as { draft?: IncidentDraft };
  const draft = body.draft;

  if (!draft) {
    return badRequest('Incident draft is required.');
  }
  if (!draft.num.trim()) {
    return badRequest('Incident number is required.');
  }
  if (!draft.reporter.trim()) {
    return badRequest('Reported by is required.');
  }
  if (!draft.desc.trim()) {
    return badRequest('Description is required.');
  }

  const nowIso = new Date().toISOString();
  const placeholderEntireJson = {
    category: 'incident',
    version: '3.0',
    exportedAt: nowIso,
    checklist_state: draft.checks,
    gate_state: draft.gates,
    records: [
      {
        id: draft.id ?? null,
        type: 'incident',
        num: draft.num,
        desc: draft.desc,
        assignee: draft.assignee,
        status: draft.status,
        priority: draft.priority,
        system: draft.system,
        reporter: draft.reporter,
        rootcause: draft.rootcause,
        resolution: draft.resolution,
      },
    ],
  };
  const rowPayload = {
    incident_number: draft.num,
    priority: draft.priority,
    affected_system: draft.system,
    reported_by: draft.reporter,
    assigned_to: draft.assignee,
    description: draft.desc,
    root_cause: draft.rootcause,
    resolution: draft.resolution,
    status: draft.status,
    checklist_state: draft.checks,
    gate_state: draft.gates,
    entire_json: placeholderEntireJson,
    updated_at: nowIso,
  };

  try {
    let savedRow: any;
    let knowledgeWarning: string | null = null;

    if (draft.id) {
      const { data, error } = await supabaseAdmin
        .from('incidents')
        .update(rowPayload)
        .eq('id', draft.id)
        .select('*')
        .single();

      if (error) {
        throw error;
      }

      savedRow = data;
    } else {
      const { data, error } = await supabaseAdmin
        .from('incidents')
        .insert([
          {
            ...rowPayload,
            created_at: nowIso,
            response_time: nowIso,
          },
        ])
        .select('*')
        .single();

      if (error) {
        throw error;
      }

      savedRow = data;
    }

    const record = mapIncidentRowToRecord(savedRow);
    const entireJson = buildIncidentEntireJson({
      record,
      checks: draft.checks,
      gates: draft.gates,
    });

    const { error: jsonError } = await supabaseAdmin
      .from('incidents')
      .update({
        entire_json: entireJson,
        updated_at: nowIso,
      })
      .eq('id', savedRow.id);

    if (jsonError) {
      throw jsonError;
    }

    try {
      await upsertIncidentKnowledge({
        incidentId: savedRow.id,
        incidentNumber: draft.num,
        priority: draft.priority,
        status: draft.status,
        assignedTo: draft.assignee,
        affectedSystem: draft.system,
        reportedBy: draft.reporter,
        description: draft.desc,
        rootCause: draft.rootcause,
        resolution: draft.resolution,
        checklistState: draft.checks,
      });
    } catch (knowledgeError: any) {
      knowledgeWarning = knowledgeError.message ?? 'Incident saved, but RAG knowledge sync failed.';
    }

    const { data: refreshedRow, error: refreshError } = await supabaseAdmin
      .from('incidents')
      .select('*')
      .eq('id', savedRow.id)
      .single();

    if (refreshError) {
      throw refreshError;
    }

    return NextResponse.json({
      incident: mapIncidentRowToRecord(refreshedRow),
      row: refreshedRow,
      warning: knowledgeWarning,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message ?? 'Unable to save incident.' }, { status: 500 });
  }
}
