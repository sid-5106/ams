
export type TicketType = 'incident' | 'sr' | 'problem' | 'daily' | 'kt';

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
