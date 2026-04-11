import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const mistralApiKey = process.env.MISTRAL_API_KEY;
const mistralEmbeddingModel = process.env.MISTRAL_EMBEDDING_MODEL || 'mistral-embed';

if (!supabaseUrl || !serviceRoleKey || !mistralApiKey) {
  throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, or MISTRAL_API_KEY.');
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
});

function createEmptyChecks() {
  return {
    'inc-s1': [false, false, false, false, false, false],
    'inc-s2': [false, false, false, false, false, false],
    'inc-s3': [false, false, false, false, false, false],
    'inc-s4': [false, false, false, false, false, false],
    'inc-s5': [false, false, false, false, false, false],
  };
}

function createCompletedChecks() {
  return {
    'inc-s1': [true, true, true, true, true, true],
    'inc-s2': [true, true, true, true, true, true],
    'inc-s3': [true, true, true, true, true, true],
    'inc-s4': [true, true, true, true, true, true],
    'inc-s5': [true, true, true, true, true, true],
  };
}

function createGateStateForStatus(status) {
  const done = status === 'Resolved' || status === 'Closed';
  return {
    'gate-inc-s1': {
      text: done ? 'Step validated.' : '',
      className: done ? 'gate-result ok' : 'gate-result',
      visible: done,
    },
    'gate-inc-s2': {
      text: done ? 'Step validated.' : '',
      className: done ? 'gate-result ok' : 'gate-result',
      visible: done,
    },
    'gate-inc-s3': {
      text: done ? 'Step validated.' : '',
      className: done ? 'gate-result ok' : 'gate-result',
      visible: done,
    },
    'gate-inc-s4': {
      text: done ? 'Step validated.' : '',
      className: done ? 'gate-result ok' : 'gate-result',
      visible: done,
    },
    'gate-inc-s5': {
      text: done ? 'Step validated.' : '',
      className: done ? 'gate-result ok' : 'gate-result',
      visible: done,
    },
  };
}

function createSimilarityText({ description, affectedSystem, reportedBy }) {
  return [
    description?.trim() ? `Description ${description.trim()}` : '',
    affectedSystem?.trim() ? `Affected system ${affectedSystem.trim()}` : '',
    reportedBy?.trim() ? `Reported by ${reportedBy.trim()}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

function vectorToSqlLiteral(vector) {
  return `[${vector.join(',')}]`;
}

function isoHoursAgo(hoursAgo) {
  return new Date(Date.now() - hoursAgo * 60 * 60 * 1000).toISOString();
}

const demoIncidents = [
  ['INC-2027001', 'P1', 'SAP Payroll', 'Finance Ops', 'L2', 'Payroll posting failed for multiple employees after nightly run.', 'Resolved'],
  ['INC-2027002', 'P2', 'SAP Payroll', 'HR Shared Services', 'L2', 'Payslip documents are not visible for recently processed employees.', 'Open'],
  ['INC-2027003', 'P1', 'Corporate VPN', 'Remote Workforce Team', 'L3', 'Users are unable to authenticate to VPN and receive timeout errors.', 'Closed'],
  ['INC-2027004', 'P2', 'Corporate VPN', 'Network Operations', 'L2', 'VPN session setup takes over two minutes for most users.', 'In Progress'],
  ['INC-2027005', 'P3', 'ServiceNow Portal', 'IT Helpdesk', 'L1', 'Incident form attachment upload fails from browser.', 'Open'],
  ['INC-2027006', 'P3', 'ServiceNow Portal', 'Facilities Team', 'L1', 'Portal submit button spins and creates duplicate incident records.', 'Resolved'],
  ['INC-2027007', 'P2', 'Email Gateway', 'Messaging Team', 'L2', 'Inbound mail is delayed across corporate domains.', 'Resolved'],
  ['INC-2027008', 'P2', 'Email Gateway', 'Executive Support', 'L2', 'High-priority emails to leadership mailbox are not arriving on time.', 'Open'],
  ['INC-2027009', 'P1', 'Oracle Finance DB', 'Finance Controllers', 'L3', 'Finance jobs fail due to DB timeout and lock contention.', 'Closed'],
  ['INC-2027010', 'P2', 'Oracle Finance DB', 'Accounts Payable', 'L3', 'Invoice approval queries intermittently timeout during business hours.', 'In Progress'],
  ['INC-2027011', 'P3', 'HRMS', 'HR Operations', 'L1', 'Employee profile pages are loading without profile photo assets.', 'Resolved'],
  ['INC-2027012', 'P3', 'HRMS', 'Recruitment Team', 'L1', 'Candidate document preview is blank in HRMS profile.', 'Open'],
  ['INC-2027013', 'P2', 'CRM', 'Sales Operations', 'L2', 'Customer case synchronization to reporting is delayed.', 'Closed'],
  ['INC-2027014', 'P2', 'CRM', 'Regional Sales', 'L2', 'Opportunity dashboard is missing updates for recent edits.', 'In Progress'],
  ['INC-2027015', 'P1', 'VDI', 'Trading Desk', 'L3', 'Virtual desktop launch results in blank sessions after login.', 'Resolved'],
  ['INC-2027016', 'P2', 'VDI', 'Customer Support', 'L2', 'Active VDI sessions disconnect randomly during customer calls.', 'Open'],
  ['INC-2027017', 'P2', 'Identity Provider', 'Security Operations', 'L3', 'Internal apps intermittently fail SSO redirects.', 'Resolved'],
  ['INC-2027018', 'P2', 'Identity Provider', 'Field Support', 'L2', 'Users get repeated authentication prompts within short intervals.', 'Open'],
  ['INC-2027019', 'P3', 'Monitoring Platform', 'NOC', 'L1', 'Alert acknowledgements are not syncing to mobile dashboard.', 'Closed'],
  ['INC-2027020', 'P3', 'Monitoring Platform', 'Infrastructure Team', 'L1', 'Latest probe failure alerts are not visible in NOC dashboard.', 'Open'],
];

const rootCauseMap = {
  'SAP Payroll': 'Batch scheduler queue saturation after payroll dependency lag.',
  'Corporate VPN': 'Certificate renewal service instability on primary gateway.',
  'ServiceNow Portal': 'Recent UI plugin deployment introduced request handling regressions.',
  'Email Gateway': 'Mail filtering workers are underprovisioned during peak burst.',
  'Oracle Finance DB': 'High lock wait due to long-running reporting transactions.',
  HRMS: 'Asset metadata sync lag in document service.',
  CRM: 'Event consumer partition lag after mapping changes.',
  VDI: 'Session broker capacity limits exceeded for active user pools.',
  'Identity Provider': 'Auth-node session token validation drift between cluster members.',
  'Monitoring Platform': 'Alert index cache is stale after telemetry surge.',
};

const resolutionMap = {
  'SAP Payroll': 'Restarted batch worker pods and tuned queue worker concurrency.',
  'Corporate VPN': 'Switched traffic to healthy gateway and restarted certificate service.',
  'ServiceNow Portal': 'Rolled back faulty plugin and revalidated portal submission flow.',
  'Email Gateway': 'Scaled filtering workers and replayed delayed mail queue.',
  'Oracle Finance DB': 'Terminated long-running blockers and applied query governor limits.',
  HRMS: 'Restarted metadata sync workers and replayed failed document events.',
  CRM: 'Reprocessed missed event batches and corrected mapper configuration.',
  VDI: 'Redistributed load across hosts and patched broker health checks.',
  'Identity Provider': 'Drained unstable node and synchronized session validation config.',
  'Monitoring Platform': 'Invalidated cache and restarted alert ingestion pipeline.',
};

function buildIncidentRows() {
  const openIncidentIndexes = [];
  const rows = demoIncidents.map((raw, index) => {
    const [
      incidentNumber,
      priority,
      system,
      reportedBy,
      assignedTo,
      description,
      status,
    ] = raw;

    if (status === 'Open') {
      openIncidentIndexes.push(index);
    }

    const createdAt = isoHoursAgo(200 - index * 7);
    const updatedAt = isoHoursAgo(180 - index * 6);
    const checks = status === 'Resolved' || status === 'Closed' ? createCompletedChecks() : createEmptyChecks();

    const row = {
      id: randomUUID(),
      incident_number: incidentNumber,
      priority,
      affected_system: system,
      reported_by: reportedBy,
      assigned_to: assignedTo,
      description,
      root_cause: rootCauseMap[system] || 'Investigation in progress.',
      resolution: status === 'Open' ? '' : resolutionMap[system] || 'Applied workaround and monitored recovery.',
      status,
      response_time: createdAt,
      checklist_state: checks,
      gate_state: createGateStateForStatus(status),
      created_at: createdAt,
      updated_at: updatedAt,
      sla_status:
        status === 'Open'
          ? index % 3 === 0
            ? 'at-risk'
            : 'on-track'
          : status === 'In Progress'
            ? 'at-risk'
            : 'on-track',
      escalation_triggered: false,
    };

    return row;
  });

  const unknownCount = Math.floor(openIncidentIndexes.length / 2);
  for (let i = 0; i < unknownCount; i += 1) {
    const idx = openIncidentIndexes[i];
    rows[idx].root_cause = 'Unknown';
  }

  return rows.map((row) => {
    const ragContent = createSimilarityText({
      description: row.description,
      affectedSystem: row.affected_system,
      reportedBy: row.reported_by,
    });

    const record = {
      id: Number(new Date(row.created_at).getTime()),
      timestamp: new Date(row.created_at).toISOString(),
      type: 'incident',
      num: row.incident_number,
      desc: row.description,
      assignee: row.assigned_to,
      status: row.status,
      priority: row.priority,
      system: row.affected_system,
      reporter: row.reported_by,
      rootcause: row.root_cause,
      resolution: row.resolution,
    };

    return {
      ...row,
      rag_content: ragContent,
      embedding_synced_at: row.updated_at,
      entire_json: {
        category: 'incident',
        version: '3.0',
        exportedAt: row.updated_at,
        checklist_state: row.checklist_state,
        gate_state: row.gate_state,
        records: [record],
      },
    };
  });
}

async function createEmbeddings(inputs) {
  const response = await fetch('https://api.mistral.ai/v1/embeddings', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${mistralApiKey}`,
    },
    body: JSON.stringify({
      model: mistralEmbeddingModel,
      input: inputs,
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Mistral embeddings failed: ${text}`);
  }

  const payload = await response.json();
  return payload.data.map((entry) => entry.embedding);
}

async function main() {
  const rows = buildIncidentRows();
  const embeddings = await createEmbeddings(rows.map((r) => r.rag_content));

  const { error: incidentsInsertError } = await supabase.from('incidents').insert(rows);
  if (incidentsInsertError) {
    throw incidentsInsertError;
  }

  const knowledgeRows = rows.map((row, index) => ({
    incident_id: row.id,
    incident_number: row.incident_number,
    content: row.rag_content,
    content_type: 'incident_similarity_memory',
    metadata: {
      priority: row.priority,
      status: row.status,
      assigned_to: row.assigned_to,
      affected_system: row.affected_system,
      reported_by: row.reported_by,
      root_cause: row.root_cause,
      resolution: row.resolution,
    },
    embedding: vectorToSqlLiteral(embeddings[index]),
  }));

  const { error: knowledgeInsertError } = await supabase
    .from('incident_knowledge')
    .insert(knowledgeRows);
  if (knowledgeInsertError) {
    throw knowledgeInsertError;
  }

  console.log('Inserted one-time sample data: 20 incidents and 20 incident_knowledge rows.');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
