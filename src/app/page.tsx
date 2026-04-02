"use client";

import React, { useState, useEffect, useRef } from 'react';
import { evaluateScenarioResponse, EvaluateScenarioResponseOutput } from '@/ai/flows/scenario-response-evaluation';

// ── TYPES ──
type TicketType = 'incident' | 'sr' | 'problem' | 'daily' | 'kt';

interface BaseRecord {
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

interface IncidentRecord extends BaseRecord {
  priority: string;
  system: string;
  reporter: string;
  rootcause: string;
  resolution: string;
}

interface SRRecord extends BaseRecord {
  category: string;
  requestor: string;
  approver: string;
  notes: string;
}

interface ProblemRecord extends BaseRecord {
  probtype: string;
  incidents: string;
  target: string;
  rootcause: string;
  fix: string;
}

interface DailyRecord extends BaseRecord {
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

interface KTRecord extends BaseRecord {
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

// ── CONSTANTS ──
const INC_SLA_HOURS: Record<string, number> = { P1: 4, P2: 8, P3: 24, P4: 72 };
const SR_SLA_HOURS: Record<string, number> = {
  'Access Management': 8, 'Reporting': 8, 'Configuration': 24,
  'Data Management': 8, 'default': 24
};
const PROB_SLA_HOURS = 120;

const SCENARIO_GUIDELINES: Record<string, string> = {
  scn1: "Immediately raise a P1 incident, notify L2 and Account Manager via phone, alert the client within 15 minutes, check recent changes, and ensure the SLA resolution clock is being monitored.",
  scn2: "Acknowledge the delay, log the SLA breach, escalate to the Account Manager, follow up with the approver by phone instead of email, and provide a revised ETA to the requestor.",
  scn3: "Raise a reactive 'Trend' problem ticket, link all occurrences, perform a thorough 5-Whys RCA, and document a permanent fix alongside a KEDB entry to empower L1 response.",
  scn4: "Immediate escalation to L3/SME is required. Notify the client of the ongoing investigation, update the ticket with every finding, and prepare a status update for the Account Manager.",
  scn5: "Politely decline the verbal request, explain the mandatory process for audit compliance, guide them to the self-service portal or email the service desk to raise a proper SR."
};

const SCENARIO_QUESTIONS: Record<string, string> = {
  scn1: "It is 9:15 AM. The client calls — Oracle EBS is completely inaccessible to all 200 users since 9:00 AM. No prior incident is open. What are your first 5 actions in exact order?",
  scn2: "A new-user access SR was raised 6 days ago. The SLA is 5 business days. The approver has not responded to two chase emails. What do you do now?",
  scn3: "The same Oracle payroll batch job has failed every Monday for 4 weeks at 06:30. Each time a separate incident is raised and closed. What do you raise now and what process do you follow?",
  scn4: "It's 8:30 AM. You find a P2 incident opened at 2:00 AM with no update in 6 hours. SLA resolution target is 8 hours. You have 2 hours left. What do you do right now?",
  scn5: "The client's Account Manager calls you directly and asks you to urgently change a user's system role — no SR raised. What do you say and do?"
};

export default function AMSOpsFlow() {
  const [activeTab, setActiveTab] = useState<TicketType | 'ref' | 'stats'>('incident');
  const [store, setStore] = useState<{
    incident: IncidentRecord[];
    sr: SRRecord[];
    problem: ProblemRecord[];
    daily: DailyRecord[];
    kt: KTRecord[];
  }>({ incident: [], sr: [], problem: [], daily: [], kt: [] });

  const [deviations, setDeviations] = useState<{ id: number; msg: string }[]>([]);
  const [saveFlash, setSaveFlash] = useState<Record<string, boolean>>({});

  // Form states
  const [incForm, setIncForm] = useState({
    num: '', priority: 'P3', status: 'Open', system: '', reporter: '', assignee: '', desc: '', rootcause: '', resolution: ''
  });
  const [srForm, setSrForm] = useState({
    num: '', category: 'Access Management', status: 'Open', requestor: '', approver: '', assignee: '', desc: '', notes: ''
  });
  const [probForm, setProbForm] = useState({
    num: '', probtype: 'Reactive — P1', status: 'Open', incidents: '', assignee: '', target: '', desc: '', rootcause: '', fix: ''
  });
  const [dailyForm, setDailyForm] = useState({
    operator: '', date: '', shift: '', phase: '', completed: 0, pending: 0, tickets: 0, slaBreaches: 0, p1p2Open: 0, activities: '', blockers: '', handover: ''
  });
  const [ktForm, setKtForm] = useState({
    engineer: '', trainer: '', date: '', topic: '', stageReached: '', readiness: 'In Progress', summary: '', gaps: ''
  });

  // Step checklist states
  const [incChecks, setIncChecks] = useState<Record<string, boolean[]>>({
    'inc-s1': [false, false, false, false, false, false],
    'inc-s2': [false, false, false, false, false, false],
    'inc-s3': [false, false, false, false, false, false],
    'inc-s4': [false, false, false, false, false, false, false],
    'inc-s5': [false, false, false, false, false, false, false],
  });
  const [incGates, setIncGates] = useState<Record<string, { type: 'ok'|'warn'|'block', msg: string } | null>>({});
  const [incOpenSteps, setIncOpenSteps] = useState<string[]>(['inc-s1']);

  const [srChecks, setSrChecks] = useState<Record<string, boolean[]>>({
    'sr-s1': [false, false, false, false],
    'sr-s2': [false, false, false, false, false],
    'sr-s3': [false, false, false, false],
    'sr-s4': [false, false, false, false, false, false],
    'sr-s5': [false, false, false, false, false],
  });
  const [srGates, setSrGates] = useState<Record<string, { type: 'ok'|'warn'|'block', msg: string } | null>>({});
  const [srOpenSteps, setSrOpenSteps] = useState<string[]>(['sr-s1']);

  const [probChecks, setProbChecks] = useState<Record<string, boolean[]>>({
    'prob-s1': [false, false, false, false, false],
    'prob-s2': [false, false, false, false, false, false],
    'prob-s3': [false, false, false, false],
    'prob-s4': [false, false, false, false, false, false],
    'prob-s5': [false, false, false, false, false, false],
  });
  const [probGates, setProbGates] = useState<Record<string, { type: 'ok'|'warn'|'block', msg: string } | null>>({});
  const [probOpenSteps, setProbOpenSteps] = useState<string[]>(['prob-s1']);

  // KT Specific states
  const [ktChecks, setKtChecks] = useState<Record<string, boolean[]>>({
    'kt-s1': [false, false, false, false, false, false],
    'kt-s2': [false, false, false, false, false],
    'kt-s3': [false, false, false, false, false, false],
    'kt-s4': [false, false, false, false, false],
    'kt-s5': [false, false, false, false],
    'kt-s6': [false, false, false, false],
  });
  const [ktOpenStages, setKtOpenStages] = useState<string[]>(['kt-s1']);
  const [ktRatings, setKtRatings] = useState<Record<string, number>>({});
  const [ktScenarios, setKtScenarios] = useState<Record<string, string>>({});
  const [ktDemoResults, setKtDemoResults] = useState<Record<number, 'pass'|'partial'|'fail'>>({});
  const [ktRteachClarity, setKtRteachClarity] = useState<Record<string, number>>({});
  const [ktProofChecks, setKtProofChecks] = useState<boolean[]>(new Array(10).fill(false));
  const [ktGaps, setKtGaps] = useState<{ id: number; desc: string; severity: string; owner: string; targetDate: string }[]>([]);
  
  // AI states
  const [aiLoading, setAiLoading] = useState<Record<string, boolean>>({});
  const [aiFeedback, setAiFeedback] = useState<Record<string, EvaluateScenarioResponseOutput>>({});

  useEffect(() => {
    const today = new Date().toISOString().slice(0, 10);
    setDailyForm(prev => ({ ...prev, date: today }));
    setKtForm(prev => ({ ...prev, date: today }));
  }, []);

  const showDeviation = (msg: string) => {
    const id = Date.now();
    setDeviations(prev => [...prev, { id, msg }]);
    setTimeout(() => {
      setDeviations(prev => prev.filter(d => d.id !== id));
    }, 7000);
  };

  const flashSave = (key: string) => {
    setSaveFlash(prev => ({ ...prev, [key]: true }));
    setTimeout(() => setSaveFlash(prev => ({ ...prev, [key]: false })), 2500);
  };

  // ── LOGIC: SLA & WORKFLOW ──
  const isSLAMissed = (r: BaseRecord & any): boolean => {
    if (r.slaMissed === true) return true;
    if (r.slaMissed === false) return false;
    if (!r.timestamp) return false;
    const logged = new Date(r.timestamp);
    if (isNaN(logged.getTime())) return false;
    const elapsedHours = (Date.now() - logged.getTime()) / 3600000;

    if (r.type === 'incident' || r.priority) {
      const limit = INC_SLA_HOURS[r.priority] || 24;
      return elapsedHours > limit;
    }
    if (r.type === 'sr') {
      const limit = SR_SLA_HOURS[r.category] || SR_SLA_HOURS['default'];
      return elapsedHours > limit;
    }
    if (r.type === 'problem') {
      return elapsedHours > PROB_SLA_HOURS;
    }
    return false;
  };

  const getWorkflowCompletion = (steps: any[] | undefined): number | null => {
    if (!steps || !steps.length) return null;
    let total = 0, done = 0;
    steps.forEach(s => {
      s.items.forEach((i: any) => {
        total++;
        if (i.checked) done++;
      });
    });
    return total ? Math.round(done / total * 100) : 0;
  };

  // ── HANDLERS: INCIDENT ──
  const toggleIncStep = (id: string) => {
    setIncOpenSteps(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };
  const handleIncCheck = (stepId: string, idx: number) => {
    setIncChecks(prev => ({
      ...prev,
      [stepId]: prev[stepId].map((val, i) => i === idx ? !val : val)
    }));
  };
  const handleIncGate = (stepId: string, gateId: string, type: 'ok'|'warn'|'block', msg: string) => {
    setIncGates(prev => ({ ...prev, [gateId]: { type, msg } }));
    if (type === 'warn' || type === 'block') showDeviation(msg);
  };
  const saveIncident = () => {
    if (!incForm.num) { alert('Enter Incident Number'); return; }
    const now = new Date();
    const ts = now.toLocaleString('en-IN', { day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' });
    const record: IncidentRecord = {
      ...incForm,
      id: Date.now(),
      timestamp: ts,
      type: 'incident',
      workflowSteps: Object.keys(CHECKLIST_MAP.incident.lists).map((listId, idx) => ({
        listId,
        stepName: CHECKLIST_MAP.incident.stepNames[idx],
        items: CHECKLIST_MAP.incident.items[idx].map((text, i) => ({
          text, checked: incChecks[CHECKLIST_MAP.incident.steps[idx]][i]
        }))
      })),
      gateAnswers: incGates
    };
    setStore(prev => ({ ...prev, incident: [...prev.incident, record] }));
    setIncForm({ num: '', priority: 'P3', status: 'Open', system: '', reporter: '', assignee: '', desc: '', rootcause: '', resolution: '' });
    flashSave('inc');
  };

  // ── HANDLERS: SERVICE REQUEST ──
  const toggleSrStep = (id: string) => {
    setSrOpenSteps(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };
  const handleSrCheck = (stepId: string, idx: number) => {
    setSrChecks(prev => ({
      ...prev,
      [stepId]: prev[stepId].map((val, i) => i === idx ? !val : val)
    }));
  };
  const handleSrGate = (stepId: string, gateId: string, type: 'ok'|'warn'|'block', msg: string) => {
    setSrGates(prev => ({ ...prev, [gateId]: { type, msg } }));
    if (type === 'warn' || type === 'block') showDeviation(msg);
  };
  const saveSR = () => {
    if (!srForm.num) { alert('Enter SR Number'); return; }
    const now = new Date();
    const ts = now.toLocaleString('en-IN', { day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' });
    const record: SRRecord = {
      ...srForm,
      id: Date.now(),
      timestamp: ts,
      type: 'sr',
      workflowSteps: Object.keys(CHECKLIST_MAP.sr.lists).map((listId, idx) => ({
        listId,
        stepName: CHECKLIST_MAP.sr.stepNames[idx],
        items: CHECKLIST_MAP.sr.items[idx].map((text, i) => ({
          text, checked: srChecks[CHECKLIST_MAP.sr.steps[idx]][i]
        }))
      })),
      gateAnswers: srGates
    };
    setStore(prev => ({ ...prev, sr: [...prev.sr, record] }));
    setSrForm({ num: '', category: 'Access Management', status: 'Open', requestor: '', approver: '', assignee: '', desc: '', notes: '' });
    flashSave('sr');
  };

  // ── HANDLERS: PROBLEM ──
  const toggleProbStep = (id: string) => {
    setProbOpenSteps(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };
  const handleProbCheck = (stepId: string, idx: number) => {
    setProbChecks(prev => ({
      ...prev,
      [stepId]: prev[stepId].map((val, i) => i === idx ? !val : val)
    }));
  };
  const handleProbGate = (stepId: string, gateId: string, type: 'ok'|'warn'|'block', msg: string) => {
    setProbGates(prev => ({ ...prev, [gateId]: { type, msg } }));
    if (type === 'warn' || type === 'block') showDeviation(msg);
  };
  const saveProblem = () => {
    if (!probForm.num) { alert('Enter Problem Number'); return; }
    const now = new Date();
    const ts = now.toLocaleString('en-IN', { day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' });
    const record: ProblemRecord = {
      ...probForm,
      id: Date.now(),
      timestamp: ts,
      type: 'problem',
      workflowSteps: Object.keys(CHECKLIST_MAP.problem.lists).map((listId, idx) => ({
        listId,
        stepName: CHECKLIST_MAP.problem.stepNames[idx],
        items: CHECKLIST_MAP.problem.items[idx].map((text, i) => ({
          text, checked: probChecks[CHECKLIST_MAP.problem.steps[idx]][i]
        }))
      })),
      gateAnswers: probGates
    };
    setStore(prev => ({ ...prev, problem: [...prev.problem, record] }));
    setProbForm({ num: '', probtype: 'Reactive — P1', status: 'Open', incidents: '', assignee: '', target: '', desc: '', rootcause: '', fix: '' });
    flashSave('prob');
  };

  // ── HANDLERS: DAILY OPS ──
  const saveDaily = () => {
    if (!dailyForm.operator) { alert('Enter Operator Name'); return; }
    const now = new Date();
    const ts = now.toLocaleString('en-IN', { day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' });
    const record: DailyRecord = {
      ...dailyForm,
      id: Date.now(),
      timestamp: ts,
      type: 'daily',
      num: dailyForm.operator,
      status: 'Logged',
      desc: dailyForm.activities || '(daily shift)'
    };
    setStore(prev => ({ ...prev, daily: [...prev.daily, record] }));
    setDailyForm({
      operator: '', date: prevDate => prevDate, shift: '', phase: '', completed: 0, pending: 0, tickets: 0, slaBreaches: 0, p1p2Open: 0, activities: '', blockers: '', handover: ''
    });
    flashSave('daily');
  };

  // ── HANDLERS: KT TRACKER ──
  const toggleKtStage = (id: string) => {
    setKtOpenStages(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };
  const handleKtCheck = (stageId: string, idx: number) => {
    setKtChecks(prev => ({
      ...prev,
      [stageId]: prev[stageId].map((val, i) => i === idx ? !val : val)
    }));
  };
  const handleRating = (field: string, val: number) => {
    setKtRatings(prev => ({ ...prev, [field]: val }));
  };
  const handleDemo = (idx: number, res: 'pass'|'partial'|'fail') => {
    setKtDemoResults(prev => ({ ...prev, [idx]: res }));
  };
  const handleClarity = (field: string, val: number) => {
    setKtRteachClarity(prev => ({ ...prev, [field]: val }));
  };
  const addGap = () => {
    setKtGaps(prev => [...prev, { id: Date.now(), desc: '', severity: '', owner: '', targetDate: '' }]);
  };
  const removeGap = (id: number) => {
    setKtGaps(prev => prev.filter(g => d.id !== id));
  };

  // GenAI: Scenario Evaluation
  const runAiEvaluation = async (scenarioKey: string) => {
    const response = ktScenarios[scenarioKey];
    if (!response || response.length < 10) {
      alert("Please provide a more detailed response before evaluating.");
      return;
    }
    setAiLoading(prev => ({ ...prev, [scenarioKey]: true }));
    try {
      const result = await evaluateScenarioResponse({
        scenarioQuestion: SCENARIO_QUESTIONS[scenarioKey],
        engineerResponse: response,
        expectedResponseGuidelines: SCENARIO_GUIDELINES[scenarioKey]
      });
      setAiFeedback(prev => ({ ...prev, [scenarioKey]: result }));
    } catch (err) {
      console.error(err);
      alert("AI Evaluation failed. Please check console.");
    } finally {
      setAiLoading(prev => ({ ...prev, [scenarioKey]: false }));
    }
  };

  const getKtEffectiveness = () => {
    let totalItems = 0, doneItems = 0;
    Object.values(ktChecks).forEach(arr => {
      totalItems += arr.length;
      doneItems += arr.filter(Boolean).length;
    });
    return totalItems ? Math.round(doneItems / totalItems * 100) : 0;
  };

  const saveKTSession = () => {
    if (!ktForm.engineer) { alert('Enter Engineer Name'); return; }
    const eff = getKtEffectiveness();
    const now = new Date();
    const ts = now.toLocaleString('en-IN', { day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' });
    const record: KTRecord = {
      ...ktForm,
      id: Date.now(),
      timestamp: ts,
      type: 'kt',
      num: ktForm.engineer,
      desc: ktForm.topic || 'KT Session',
      status: ktForm.readiness,
      effectivenessScore: eff,
      checklistScore: eff,
      stagesDone: Object.values(ktChecks).filter(arr => arr.every(Boolean)).length,
      openGapCount: ktGaps.length,
      stages: Object.keys(ktChecks).map(id => ({ stageId: id, done: ktChecks[id].filter(Boolean).length, total: ktChecks[id].length })),
      assessment: { ratings: ktRatings, demo: ktDemoResults, rteach: ktRteachClarity, proof: ktProofChecks, scenarios: ktScenarios }
    };
    setStore(prev => ({ ...prev, kt: [...prev.kt, record] }));
    flashSave('kt');
  };

  // ── RENDER HELPERS ──
  const statusClass = (s: string) => {
    const m: any = { 'Open':'open','In Progress':'progress','Resolved':'resolved','Closed':'closed',
      'Fulfilled':'resolved','Pending Approval':'progress','Under Investigation':'progress',
      'Root Cause Identified':'progress','Fix in Progress':'progress' };
    return m[s] || 'open';
  };

  return (
    <>
      <div className="hero">
        <div className="hero-badge">🔵 Live Workflow System</div>
        <h1>AMS OpsFlow</h1>
        <p>Exhaustive Procedure Guide — Interactive Workflow with GenAI Assessment Gates</p>
        <div className="hero-meta">
          <span>Version 1.0 · March 2026</span>
          <span>Deloitte AMS Delivery Team</span>
          <span>L1 / L2 / L3 / Account Manager</span>
          <span>Review: Quarterly</span>
        </div>
      </div>

      <div className="nav-wrap">
        <div className="nav-tabs">
          <button className={`nav-tab ${activeTab === 'incident' ? 'active' : ''}`} onClick={() => setActiveTab('incident')}>🔴 A · Incident</button>
          <button className={`nav-tab ${activeTab === 'sr' ? 'active' : ''}`} onClick={() => setActiveTab('sr')}>🔵 B · Service Request</button>
          <button className={`nav-tab ${activeTab === 'problem' ? 'active' : ''}`} onClick={() => setActiveTab('problem')}>🟣 C · Problem</button>
          <button className={`nav-tab ${activeTab === 'daily' ? 'active' : ''}`} onClick={() => setActiveTab('daily')}>🟢 D · Daily Ops</button>
          <button className={`nav-tab ${activeTab === 'kt' ? 'active' : ''}`} onClick={() => setActiveTab('kt')}>🎓 E · KT Tracker</button>
          <button className={`nav-tab ${activeTab === 'ref' ? 'active' : ''}`} onClick={() => setActiveTab('ref')}>⭐ F · Reference</button>
          <button className={`nav-tab ${activeTab === 'stats' ? 'active' : ''}`} onClick={() => setActiveTab('stats')}>📊 G · Stats Dashboard</button>
        </div>
      </div>

      <div className="container">
        {activeTab === 'incident' && (
          <div className="animate-in fade-in duration-500">
            <div className="section-header">
              <div className="section-icon incident">🚨</div>
              <div>
                <div className="section-title">Part A — Incident Management</div>
                <div className="section-desc">Fast service restoration with minimal business impact.</div>
              </div>
            </div>

            <div className="notepad-panel">
              <div className="notepad-header">
                <div className="notepad-header-left">
                  <span style={{fontSize:'18px'}}>📝</span>
                  <span className="notepad-title incident-color">Incident Log</span>
                </div>
                {saveFlash['inc'] && <span className="save-feedback">✓ Saved!</span>}
              </div>
              <div className="notepad-body">
                <div className="ticket-form three-col">
                  <div className="form-field">
                    <label className="form-label">Incident Number *</label>
                    <input className="form-input" value={incForm.num} onChange={e => setIncForm({...incForm, num: e.target.value})} placeholder="INC-0001234" />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Priority</label>
                    <select className="form-select" value={incForm.priority} onChange={e => setIncForm({...incForm, priority: e.target.value})}>
                      <option>P1</option><option>P2</option><option>P3</option><option>P4</option>
                    </select>
                  </div>
                  <div className="form-field">
                    <label className="form-label">Status</label>
                    <select className="form-select" value={incForm.status} onChange={e => setIncForm({...incForm, status: e.target.value})}>
                      <option>Open</option><option>In Progress</option><option>Resolved</option><option>Closed</option>
                    </select>
                  </div>
                  <div className="form-field">
                    <label className="form-label">Affected System</label>
                    <input className="form-input" value={incForm.system} onChange={e => setIncForm({...incForm, system: e.target.value})} placeholder="Oracle EBS" />
                  </div>
                  <div className="form-field full-width">
                    <label className="form-label">Description</label>
                    <textarea className="form-textarea" value={incForm.desc} onChange={e => setIncForm({...incForm, desc: e.target.value})} placeholder="Incident details..." />
                  </div>
                </div>
                <button className="save-btn" onClick={saveIncident}>💾 Save Record</button>
              </div>
            </div>

            <div className="progress-bar-wrap">
              <div className="progress-label">
                <span>Incident Workflow Progress</span>
                <span>{Object.values(incChecks).flat().filter(Boolean).length} / 30 items</span>
              </div>
              <div className="progress-track">
                <div className="progress-fill" style={{width: `${(Object.values(incChecks).flat().filter(Boolean).length / 30) * 100}%`}}></div>
              </div>
            </div>

            {CHECKLIST_MAP.incident.steps.map((stepId, sIdx) => (
              <div key={stepId} className={`step-card ${incOpenSteps.includes(stepId) ? 'open' : ''}`}>
                <div className="step-header" onClick={() => toggleIncStep(stepId)}>
                  <div className="step-num">{sIdx + 1}</div>
                  <div className="step-info">
                    <div className="step-title">{CHECKLIST_MAP.incident.stepNames[sIdx]}</div>
                    <div className="step-subtitle">Target: SLA window</div>
                  </div>
                  <div className="step-arrow">▶</div>
                </div>
                {incOpenSteps.includes(stepId) && (
                  <div className="step-body">
                    <ul className="checklist">
                      {CHECKLIST_MAP.incident.items[sIdx].map((text, iIdx) => (
                        <li key={iIdx} onClick={() => handleIncCheck(stepId, iIdx)}>
                          <div className={`check-box ${incChecks[stepId][iIdx] ? 'checked' : ''}`}></div>
                          {text}
                        </li>
                      ))}
                    </ul>
                    <div className="gate-panel">
                      <div className="gate-panel-header">⚡ Gate — Step {sIdx + 1}</div>
                      <div className="gate-panel-body">
                        <div className="gate-question">Is the workflow followed correctly?</div>
                        <div className="gate-buttons">
                          <button className="gate-btn gate-btn-yes" onClick={() => handleIncGate(stepId, `gate-inc-s${sIdx+1}`, 'ok', 'Proceeding...')}>Yes</button>
                          <button className="gate-btn gate-btn-no" onClick={() => handleIncGate(stepId, `gate-inc-s${sIdx+1}`, 'warn', 'Deviation tracked.')}>No</button>
                        </div>
                        {incGates[`gate-inc-s${sIdx+1}`] && (
                          <div className={`gate-result ${incGates[`gate-inc-s${sIdx+1}`]?.type}`}>
                            {incGates[`gate-inc-s${sIdx+1}`]?.msg}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {activeTab === 'sr' && (
          <div className="animate-in fade-in duration-500">
            <div className="section-header">
              <div className="section-icon sr">📋</div>
              <div>
                <div className="section-title">Part B — Service Request Management</div>
                <div className="section-desc">Provisioning access, info, or minor tasks.</div>
              </div>
            </div>
            <div className="notepad-panel">
              <div className="notepad-header">
                <div className="notepad-header-left"><span style={{fontSize:'18px'}}>📝</span><span className="notepad-title sr-color">SR Log</span></div>
                {saveFlash['sr'] && <span className="save-feedback">✓ Saved!</span>}
              </div>
              <div className="notepad-body">
                <div className="ticket-form three-col">
                  <div className="form-field">
                    <label className="form-label">SR Number *</label>
                    <input className="form-input" value={srForm.num} onChange={e => setSrForm({...srForm, num: e.target.value})} placeholder="SR-0001234" />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Category</label>
                    <select className="form-select" value={srForm.category} onChange={e => setSrForm({...srForm, category: e.target.value})}>
                      {Object.keys(SR_SLA_HOURS).filter(k=>k!=='default').map(c => <option key={c}>{c}</option>)}
                    </select>
                  </div>
                  <div className="form-field full-width">
                    <label className="form-label">Description</label>
                    <textarea className="form-textarea" value={srForm.desc} onChange={e => setSrForm({...srForm, desc: e.target.value})} placeholder="Request details..." />
                  </div>
                </div>
                <button className="save-btn" onClick={saveSR}>💾 Save Record</button>
              </div>
            </div>
            {CHECKLIST_MAP.sr.steps.map((stepId, sIdx) => (
              <div key={stepId} className={`step-card ${srOpenSteps.includes(stepId) ? 'open' : ''}`}>
                <div className="step-header" onClick={() => toggleSrStep(stepId)}>
                  <div className="step-num">{sIdx + 1}</div>
                  <div className="step-info"><div className="step-title">{CHECKLIST_MAP.sr.stepNames[sIdx]}</div></div>
                  <div className="step-arrow">▶</div>
                </div>
                {srOpenSteps.includes(stepId) && (
                  <div className="step-body">
                    <ul className="checklist">
                      {CHECKLIST_MAP.sr.items[sIdx].map((text, iIdx) => (
                        <li key={iIdx} onClick={() => handleSrCheck(stepId, iIdx)}>
                          <div className={`check-box ${srChecks[stepId][iIdx] ? 'checked' : ''}`}></div>
                          {text}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {activeTab === 'problem' && (
          <div className="animate-in fade-in duration-500">
            <div className="section-header">
              <div className="section-icon prob">🔬</div>
              <div>
                <div className="section-title">Part C — Problem Management</div>
                <div className="section-desc">Root cause identification and permanent fixes.</div>
              </div>
            </div>
            <div className="notepad-panel">
              <div className="notepad-header">
                <div className="notepad-header-left"><span style={{fontSize:'18px'}}>📝</span><span className="notepad-title problem-color">Problem Log</span></div>
                {saveFlash['prob'] && <span className="save-feedback">✓ Saved!</span>}
              </div>
              <div className="notepad-body">
                <div className="ticket-form three-col">
                  <div className="form-field">
                    <label className="form-label">Problem Number *</label>
                    <input className="form-input" value={probForm.num} onChange={e => setProbForm({...probForm, num: e.target.value})} placeholder="PRB-0001234" />
                  </div>
                  <div className="form-field full-width">
                    <label className="form-label">Description</label>
                    <textarea className="form-textarea" value={probForm.desc} onChange={e => setProbForm({...probForm, desc: e.target.value})} placeholder="Problem details..." />
                  </div>
                </div>
                <button className="save-btn" onClick={saveProblem}>💾 Save Record</button>
              </div>
            </div>
            {CHECKLIST_MAP.problem.steps.map((stepId, sIdx) => (
              <div key={stepId} className={`step-card ${probOpenSteps.includes(stepId) ? 'open' : ''}`}>
                <div className="step-header" onClick={() => toggleProbStep(stepId)}>
                  <div className="step-num">{sIdx + 1}</div>
                  <div className="step-info"><div className="step-title">{CHECKLIST_MAP.problem.stepNames[sIdx]}</div></div>
                  <div className="step-arrow">▶</div>
                </div>
                {probOpenSteps.includes(stepId) && (
                  <div className="step-body">
                    <ul className="checklist">
                      {CHECKLIST_MAP.problem.items[sIdx].map((text, iIdx) => (
                        <li key={iIdx} onClick={() => handleProbCheck(stepId, iIdx)}>
                          <div className={`check-box ${probChecks[stepId][iIdx] ? 'checked' : ''}`}></div>
                          {text}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {activeTab === 'daily' && (
          <div className="animate-in fade-in duration-500">
            <div className="section-header">
              <div className="section-icon daily">✅</div>
              <div>
                <div className="section-title">Part D — Daily Operations</div>
                <div className="section-desc">Continuous monitoring and routine checks.</div>
              </div>
            </div>
            <div className="notepad-panel">
              <div className="notepad-header">
                <div className="notepad-header-left"><span style={{fontSize:'20px'}}>🗒️</span><span className="notepad-title daily-color">Daily Ops Log</span></div>
                {saveFlash['daily'] && <span className="save-feedback">✓ Entry logged!</span>}
              </div>
              <div className="notepad-body">
                <div className="ticket-form three-col">
                  <div className="form-field">
                    <label className="form-label">Operator Name *</label>
                    <input className="form-input" value={dailyForm.operator} onChange={e => setDailyForm({...dailyForm, operator: e.target.value})} placeholder="Arjun Sharma" />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Phase</label>
                    <select className="form-select" value={dailyForm.phase} onChange={e => setDailyForm({...dailyForm, phase: e.target.value})}>
                      <option>Morning</option><option>Midday</option><option>End of Day</option><option>Weekly</option>
                    </select>
                  </div>
                  <div className="form-field full-width">
                    <label className="form-label">Activities</label>
                    <textarea className="form-textarea" value={dailyForm.activities} onChange={e => setDailyForm({...dailyForm, activities: e.target.value})} placeholder="Shift activities..." />
                  </div>
                </div>
                <button className="save-btn" onClick={saveDaily}>💾 Log Entry</button>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'kt' && (
          <div className="animate-in fade-in duration-500">
            <div className="section-header">
              <div className="section-icon kt">🎓</div>
              <div>
                <div className="section-title">Part E — Knowledge Transition (KT) Tracker</div>
                <div className="section-desc">Track transition readiness through interactive checklists and GenAI scenario analysis.</div>
              </div>
            </div>

            <div className="kt-score-banner">
              <div>
                <div className={`kt-score-big ${getKtEffectiveness() >= 80 ? 'score-green' : getKtEffectiveness() >= 50 ? 'score-amber' : 'score-red'}`}>
                  {getKtEffectiveness()}%
                </div>
                <div style={{fontSize:'12px',fontWeight:700,color:'#d97706',marginTop:'4px',textTransform:'uppercase',letterSpacing:'.06em'}}>KT Effectiveness Score</div>
              </div>
              <div className="kt-effectiveness-bar">
                <div style={{fontSize:'13px',fontWeight:600,color:'var(--text2)'}}>
                  {getKtEffectiveness() >= 80 ? '✅ Ready for sign-off' : '⚠️ Transition in progress'}
                </div>
                <div className="kt-eff-bar-bg"><div className={`kt-eff-bar-fill ${getKtEffectiveness() >= 80 ? 'green' : ''}`} style={{width: `${getKtEffectiveness()}%`}}></div></div>
              </div>
            </div>

            <div className="notepad-panel">
              <div className="notepad-header">
                <div className="notepad-header-left"><span style={{fontSize:'20px'}}>🎓</span><span className="notepad-title" style={{color:'#d97706'}}>KT Session Log</span></div>
                {saveFlash['kt'] && <span className="save-feedback">✓ Session saved!</span>}
              </div>
              <div className="notepad-body">
                <div className="ticket-form three-col">
                  <div className="form-field">
                    <label className="form-label">Engineer Name *</label>
                    <input className="form-input" value={ktForm.engineer} onChange={e => setKtForm({...ktForm, engineer: e.target.value})} placeholder="Ravi Shankar" />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Topic</label>
                    <input className="form-input" value={ktForm.topic} onChange={e => setKtForm({...ktForm, topic: e.target.value})} placeholder="Incident Lifecycle" />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Readiness</label>
                    <select className="form-select" value={ktForm.readiness} onChange={e => setKtForm({...ktForm, readiness: e.target.value})}>
                      <option>In Progress</option><option>On Track</option><option>At Risk</option><option>Ready</option><option>Signed Off</option>
                    </select>
                  </div>
                </div>

                <div className="kt-assess-block">
                  <div className="kt-assess-header" onClick={() => toggleKtStage('panel-scenarios')}>
                    <div className="kt-assess-icon">🧩</div>
                    <div style={{flex:1}}>
                      <div className="kt-assess-title">AI Scenario Walk-Through</div>
                      <div className="kt-assess-sub">Submit detailed responses. AI will evaluate your operational logic.</div>
                    </div>
                    <span className="kt-assess-badge">GenAI Powered</span>
                  </div>
                  {ktOpenStages.includes('panel-scenarios') && (
                    <div className="kt-assess-body">
                      {['scn1', 'scn2', 'scn3', 'scn4', 'scn5'].map((key) => (
                        <div key={key} className="kt-scenario">
                          <div className="kt-scenario-q">{SCENARIO_QUESTIONS[key]}</div>
                          <textarea
                            className="kt-scenario-answer"
                            value={ktScenarios[key] || ''}
                            onChange={e => setKtScenarios({...ktScenarios, [key]: e.target.value})}
                            placeholder="Write your step-by-step response..."
                          />
                          <div className="kt-scenario-meta">
                            <button
                              className="save-btn"
                              style={{padding: '6px 12px', fontSize:'11px'}}
                              onClick={() => runAiEvaluation(key)}
                              disabled={aiLoading[key]}
                            >
                              {aiLoading[key] ? 'Evaluating...' : '🚀 Evaluate Response'}
                            </button>
                          </div>
                          {aiFeedback[key] && (
                            <div className="mt-4 p-4 rounded-lg bg-surface border border-border">
                              <div className="flex justify-between items-center mb-2">
                                <span className={`font-bold ${aiFeedback[key].score >= 80 ? 'text-success' : 'text-warning'}`}>Score: {aiFeedback[key].score}/100</span>
                                <span className="text-xs uppercase font-bold text-text3">{aiFeedback[key].adherenceToGuidelines ? '✅ GUIDELINES MET' : '⚠️ GAPS DETECTED'}</span>
                              </div>
                              <p className="text-xs text-text2 mb-2"><b>AI Feedback:</b> {aiFeedback[key].feedback}</p>
                              {aiFeedback[key].missingKeyPoints.length > 0 && (
                                <div className="mb-2">
                                  <span className="text-[10px] uppercase font-bold text-danger">Missing Key Points:</span>
                                  <ul className="list-disc list-inside text-xs text-danger">
                                    {aiFeedback[key].missingKeyPoints.map((p, i) => <li key={i}>{p}</li>)}
                                  </ul>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <button className="save-btn mt-6" onClick={saveKTSession}>💾 Save KT Session</button>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'ref' && (
          <div className="animate-in fade-in duration-500">
            <div className="section-header">
              <div className="section-icon ref">⭐</div>
              <div>
                <div className="section-title">Part F — Quick Reference</div>
                <div className="section-desc">Key SLAs and Golden Rules.</div>
              </div>
            </div>
            <div className="sla-table-wrap">
              <h3>🎯 Priority Decision Tree</h3>
              <table>
                <thead><tr><th>P1</th><th>P2</th><th>P3</th><th>P4</th></tr></thead>
                <tbody>
                  <tr>
                    <td>Full service down</td><td>Major impact, workaround exists</td><td>Minor function</td><td>Cosmetic / informational</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="golden-rules">
              <div className="golden-rule"><div className="rule-num">1</div>ALWAYS log before you investigate.</div>
              <div className="golden-rule"><div className="rule-num">2</div>NEVER downgrade to avoid SLA pressure.</div>
              <div className="golden-rule"><div className="rule-num">3</div>ALWAYS notify client within response time.</div>
            </div>
          </div>
        )}

        {activeTab === 'stats' && (
          <div className="animate-in fade-in duration-500">
            <div className="section-header">
              <div className="section-icon daily">📊</div>
              <div>
                <div className="section-title">Part G — Dashboard</div>
                <div className="section-desc">Consolidated overview of all records.</div>
              </div>
            </div>
            <div className="stats-grid">
              <div className="stat-card inc">
                <div className="stat-num inc">{store.incident.length}</div>
                <div className="stat-label">Incidents</div>
              </div>
              <div className="stat-card sr">
                <div className="stat-num sr">{store.sr.length}</div>
                <div className="stat-label">Requests</div>
              </div>
              <div className="stat-card prob">
                <div className="stat-num prob">{store.problem.length}</div>
                <div className="stat-label">Problems</div>
              </div>
              <div className="stat-card daily">
                <div className="stat-num daily">{store.daily.length}</div>
                <div className="stat-label">Ops Logs</div>
              </div>
            </div>

            <div className="stats-all-records">
              <table className="stats-table">
                <thead>
                  <tr><th>No.</th><th>Type</th><th>Description</th><th>Status</th><th>Logged At</th></tr>
                </thead>
                <tbody>
                  {[...store.incident, ...store.sr, ...store.problem].map(r => (
                    <tr key={r.id}>
                      <td><span className={`record-num ${r.type.substring(0,3)}`}>{r.num}</span></td>
                      <td>{r.type.toUpperCase()}</td>
                      <td>{r.desc.substring(0,50)}...</td>
                      <td><span className={`pbadge pbadge-${statusClass(r.status)}`}>{r.status}</span></td>
                      <td>{r.timestamp}</td>
                    </tr>
                  ))}
                  {store.incident.length + store.sr.length + store.problem.length === 0 && (
                    <tr className="no-data-row"><td colSpan={5}>No data available</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      <div className="deviation-zone">
        {deviations.map(d => (
          <div key={d.id} className="deviation-toast">
            <span className="toast-close" onClick={() => setDeviations(prev => prev.filter(x => x.id !== d.id))}>✕</span>
            <div className="toast-title">⚠️ Deviation Detected</div>
            <div className="toast-msg">{d.msg}</div>
          </div>
        ))}
      </div>
    </>
  );
}

// ── DATA STRUCTURES ──
const CHECKLIST_MAP: any = {
  incident: {
    steps: ['inc-s1','inc-s2','inc-s3','inc-s4','inc-s5'],
    stepNames: ['Detect & Log','Triage & Classify','Investigate & Diagnose','Resolve & Verify','Close & Document'],
    lists: ['inc-s1-list','inc-s2-list','inc-s3-list','inc-s4-list','inc-s5-list'],
    items: [
      ['Incident detected via monitoring or alert','Open ticketing tool immediately','Fill mandatory fields','Assign ticket to self','Notify AM if P1/P2','Acknowledge user'],
      ['Verify priority impact','Search KEDB for workarounds','Check recent changes','Confirm affected components','Update ticket with triage','Upgrade priority if needed'],
      ['Check app logs','Verify user permissions','Test connectivity','Reproduce in non-prod','Document every finding','Escalate to L2 if 60m+'],
      ['Apply identified fix','Test the fix manually','Ask user to verify','Update ticket with fix details','Record resolution time','Mark as Resolved'],
      ['Send closure communication','Close ticket formally','Raise Problem ticket if P1/P2','Update KEDB','Complete post-incident checklist','Share in Weekly Ops'],
    ]
  },
  sr: {
    steps: ['sr-s1','sr-s2','sr-s3','sr-s4','sr-s5'],
    stepNames: ['Receive & Log','Categorise & Validate','Seek Approval','Fulfil','Verify & Close'],
    items: [
      ['Receive via ticketing tool','Fill title, requestor, category','Acknowledge receipt','Do not start until logged'],
      ['Match to SR Matrix','Validate if Incident instead','Check if approval needed','Assign to L1/L2','Confirm SLA timeframe'],
      ['Send approval request','Set follow-up reminder','Escalate if no response','Document written approval'],
      ['Confirm exact scope','Screenshot current config','Apply change in non-prod','Verify in prod','Update progress every 4h','Document implementation'],
      ['Notify requestor','Obtain confirmation','Close formally','Check if KB update needed','Summarize time taken'],
    ]
  },
  problem: {
    steps: ['prob-s1','prob-s2','prob-s3','prob-s4','prob-s5'],
    stepNames: ['Log Problem','Investigation & RCA','Workaround','Permanent Fix','Report & Closure'],
    items: [
      ['Raise PRB ticket','Link related incidents','Assign Problem Owner','Set RCA target date','Fill business impact'],
      ['Gather all log evidence','Interview handling team','Use 5-Whys methodology','Distinguish cause vs factors','Document findings','Share draft RCA with AM'],
      ['Document in KEDB','Brief L1 team','Update status to Known Error','Ensure step-by-step instructions'],
      ['Raise Change Request','Develop in non-prod','Test regression','Obtain L3 sign-off','Deploy in window','Monitor post-fix for 5 days'],
      ['Prepare final RCA report','Account Manager review','Send to Client Lead','Close Problem ticket','Mark KEDB as resolved','Present learnings'],
    ]
  }
};
