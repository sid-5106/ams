
export type TicketType = 'incident' | 'sr' | 'problem' | 'daily' | 'kt';

export interface ChecklistItemState {
  text: string;
  checked: boolean;
}

export interface WorkflowStepState {
  listId: string;
  stepName: string;
  items: ChecklistItemState[];
}

export interface GateState {
  text: string;
  className: string;
  visible: boolean;
}

export type IncidentChecklistState = Record<string, boolean[]>;
export type IncidentGateState = Record<string, GateState>;

export interface ReminderState {
  at: string;
  note: string;
}

export interface SimilarIncident {
  id: string;
  incidentNumber: string;
  description: string;
  priority: string;
  status: string;
  assignedTo: string;
  affectedSystem: string;
  resolution: string;
  rootCause: string;
  similarity: number;
  createdAt: string;
}

export interface IncidentChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  assistantMeta?: {
    intent?: string;
    mode?: 'live_realtime' | 'knowledge_guidance';
    toolsCalled?: string[];
    cacheHit?: boolean;
    cacheProvider?: 'redis' | 'memory' | 'none';
  };
}

export interface IncidentDraft {
  id?: string;
  num: string;
  priority: string;
  status: string;
  system: string;
  reporter: string;
  assignee: string;
  desc: string;
  rootcause: string;
  resolution: string;
  reminder: ReminderState;
  checks: IncidentChecklistState;
  gates: IncidentGateState;
}

export interface BaseRecord {
  id: number;
  timestamp: string;
  type: TicketType;
  num: string;
  desc: string;
  assignee: string;
  status: string;
  workflowSteps?: any[];
  gateAnswers?: any;
  _sourceFile?: string;
  slaMissed?: boolean;
}

export interface IncidentRecord extends BaseRecord {
  priority: string;
  system: string;
  reporter: string;
  rootcause: string;
  resolution: string;
  reminderAt?: string;
  reminderNote?: string;
  checklistState?: IncidentChecklistState;
  gateState?: IncidentGateState;
  entireJson?: Record<string, unknown>;
}

export interface SRRecord extends BaseRecord {
  category: string;
  requestor: string;
  approver: string;
  notes: string;
}

export interface ProblemRecord extends BaseRecord {
  probtype: string;
  incidents: string;
  target: string;
  rootcause: string;
  fix: string;
}

export interface DailyRecord extends BaseRecord {
  operator: string;
  date: string;
  shift: string;
  phase: string;
  completed: number;
  pending: number;
  tickets: number;
  slaBreaches: number;
  p1p2Open: number;
  activities: string;
  blockers: string;
  handover: string;
}

export interface KTRecord extends BaseRecord {
  engineer: string;
  trainer: string;
  date: string;
  topic: string;
  stageReached: string;
  readiness: string;
  effectivenessScore: number;
  checklistScore: number;
  stagesDone: number;
  summary: string;
  gaps: string;
  openGapCount: number;
  stages?: any[];
  assessment?: any;
}

export interface AppStore {
  incident: IncidentRecord[];
  sr: SRRecord[];
  problem: ProblemRecord[];
  daily: DailyRecord[];
  kt: KTRecord[];
}
