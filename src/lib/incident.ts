import { CHECKLIST_MAP } from '@/lib/constants';
import type {
  IncidentChecklistState,
  IncidentDraft,
  IncidentGateState,
  IncidentRecord,
  ReminderState,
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

export function createDefaultReminder(): ReminderState {
  return {
    at: '',
    note: '',
  };
}

export function createEmptyIncidentDraft(): IncidentDraft {
  return {
    ...DEFAULT_INCIDENT_FORM,
    reminder: createDefaultReminder(),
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

export function createIncidentSearchText(input: {
  num: string;
  priority: string;
  system: string;
  desc: string;
  rootcause?: string;
  resolution?: string;
  assignee?: string;
  status?: string;
  reminderNote?: string;
  checks: IncidentChecklistState;
}): string {
  const completedChecklist = Object.entries(input.checks)
    .flatMap(([stepId, values]) =>
      values
        .map((checked, index) =>
          checked ? CHECKLIST_MAP.incident.items[CHECKLIST_MAP.incident.steps.indexOf(stepId)][index] : null
        )
        .filter(Boolean)
    )
    .join('; ');

  return [
    `Incident ${input.num}`,
    `Priority ${input.priority}`,
    `System ${input.system}`,
    `Status ${input.status ?? ''}`,
    `Assigned to ${input.assignee ?? ''}`,
    `Description ${input.desc}`,
    `Root cause ${input.rootcause ?? ''}`,
    `Resolution ${input.resolution ?? ''}`,
    `Reminder ${input.reminderNote ?? ''}`,
    `Completed checklist ${completedChecklist}`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildIncidentEntireJson(input: {
  record: IncidentRecord;
  reminder: ReminderState;
  checks: IncidentChecklistState;
  gates: IncidentGateState;
}) {
  return {
    category: 'incident',
    version: '3.0',
    exportedAt: new Date().toISOString(),
    reminder: input.reminder,
    checklist_state: input.checks,
    gate_state: input.gates,
    records: [input.record],
  };
}
