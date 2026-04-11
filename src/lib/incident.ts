import { CHECKLIST_MAP } from '@/lib/constants';
import type {
  IncidentChecklistState,
  IncidentDraft,
  IncidentGateState,
  IncidentRecord,
  WorkflowStepState,
} from '@/lib/types';

export const DEFAULT_INCIDENT_FORM = {
  num: '',
  priority: 'P3',
  status: 'Open',
  system: '',
  reporter: '',
  assignee: 'L1',
  desc: '',
  rootcause: '',
  resolution: '',
};

export function createDefaultChecks(): IncidentChecklistState {
  return {
    'inc-s1': [false, false, false, false, false, false],
    'inc-s2': [false, false, false, false, false, false],
    'inc-s3': [false, false, false, false, false, false],
    'inc-s4': [false, false, false, false, false, false],
    'inc-s5': [false, false, false, false, false, false],
  };
}

export function createDefaultGates(): IncidentGateState {
  return {
    'gate-inc-s1': { text: '', className: 'gate-result', visible: false },
    'gate-inc-s2': { text: '', className: 'gate-result', visible: false },
    'gate-inc-s3': { text: '', className: 'gate-result', visible: false },
    'gate-inc-s4': { text: '', className: 'gate-result', visible: false },
    'gate-inc-s5': { text: '', className: 'gate-result', visible: false },
  };
}

export function createEmptyIncidentDraft(): IncidentDraft {
  return {
    ...DEFAULT_INCIDENT_FORM,
    checks: createDefaultChecks(),
    gates: createDefaultGates(),
  };
}

export function createIncidentWorkflowState(checks: IncidentChecklistState): WorkflowStepState[] {
  return CHECKLIST_MAP.incident.steps.map((id: string, idx: number) => ({
    listId: CHECKLIST_MAP.incident.lists[idx],
    stepName: CHECKLIST_MAP.incident.stepNames[idx],
    items: CHECKLIST_MAP.incident.items[idx].map((text: string, itemIndex: number) => ({
      text,
      checked: checks[id][itemIndex],
    })),
  }));
}

export function createIncidentSimilarityText(input: {
  system?: string;
  reporter?: string;
  desc?: string;
}): string {
  return [
    input.desc?.trim() ? `Description ${input.desc.trim()}` : '',
    input.system?.trim() ? `Affected system ${input.system.trim()}` : '',
    input.reporter?.trim() ? `Reported by ${input.reporter.trim()}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildIncidentEntireJson(input: {
  record: IncidentRecord;
  checks: IncidentChecklistState;
  gates: IncidentGateState;
}) {
  return {
    category: 'incident',
    version: '3.0',
    exportedAt: new Date().toISOString(),
    checklist_state: input.checks,
    gate_state: input.gates,
    records: [input.record],
  };
}
