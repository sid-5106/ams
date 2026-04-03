
"use client";

import React, { useState } from 'react';
import { ProblemRecord } from '@/lib/types';
import { CHECKLIST_MAP } from '@/lib/constants';
import { cn } from '@/lib/utils';

interface ProblemManagementProps {
  onSave: (record: ProblemRecord) => void;
  onDeviation: (msg: string) => void;
}

export function ProblemManagement({ onSave, onDeviation }: ProblemManagementProps) {
  const [saveFlash, setSaveFlash] = useState(false);
  const [form, setForm] = useState({
    num: '', probtype: 'Reactive — P1', status: 'Open', incidents: '', assignee: '', target: '', desc: '', rootcause: '', fix: ''
  });

  const [checks, setChecks] = useState<Record<string, boolean[]>>({
    'prob-s1': [false, false, false, false, false],
    'prob-s2': [false, false, false, false, false, false],
    'prob-s3': [false, false, false, false, false],
    'prob-s4': [false, false, false, false, false, false],
    'prob-s5': [false, false, false, false, false],
  });
  const [openSteps, setOpenSteps] = useState<string[]>(['prob-s1']);

  const toggleStep = (id: string) => {
    setOpenSteps(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  const handleCheck = (stepId: string, idx: number) => {
    setChecks(prev => ({
      ...prev,
      [stepId]: prev[stepId].map((val, i) => i === idx ? !val : val)
    }));
  };

  const handleSave = () => {
    if (!form.num) { alert('Enter Problem Number'); return; }
    const now = new Date();
    const ts = now.toLocaleString('en-IN', { day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' });
    
    const record: ProblemRecord = {
      ...form,
      id: Date.now(),
      timestamp: ts,
      type: 'problem',
      num: form.num,
      desc: form.desc,
      assignee: form.assignee,
      workflowSteps: CHECKLIST_MAP.problem.steps.map((id: string, idx: number) => ({
        listId: CHECKLIST_MAP.problem.lists[idx],
        stepName: CHECKLIST_MAP.problem.stepNames[idx],
        items: CHECKLIST_MAP.problem.items[idx].map((text: string, i: number) => ({
          text, checked: checks[id][i]
        }))
      })),
      gateAnswers: {}
    };
    
    onSave(record);
    setForm({ num: '', probtype: 'Reactive — P1', status: 'Open', incidents: '', assignee: '', target: '', desc: '', rootcause: '', fix: '' });
    setSaveFlash(true);
    setTimeout(() => setSaveFlash(false), 2500);
  };

  const totalItems = Object.values(checks).flat().length;
  const completionCount = Object.values(checks).flat().filter(Boolean).length;

  return (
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
          <div className="notepad-header-left">
            <span style={{fontSize:'18px'}}>📝</span>
            <span className="notepad-title problem-color">Problem Log — Capture Ticket Details</span>
          </div>
          {saveFlash && <span className="save-feedback show">✓ Saved!</span>}
        </div>
        <div className="notepad-body">
          <div className="ticket-form three-col">
            <div className="form-field">
              <label className="form-label">Problem Number *</label>
              <input className="form-input" value={form.num} onChange={e => setForm({...form, num: e.target.value})} placeholder="PRB-0001234" />
            </div>
            <div className="form-field">
              <label className="form-label">Type</label>
              <select className="form-select" value={form.probtype} onChange={e => setForm({...form, probtype: e.target.value})}>
                <option value="Reactive — P1">Reactive — P1 Incident</option>
                <option value="Reactive — P2">Reactive — P2 Incident</option>
                <option value="Reactive — Trend">Reactive — Trend (3+ P3s)</option>
                <option value="Reactive — Pattern">Reactive — Known Pattern</option>
                <option value="Proactive">Proactive Identification</option>
                <option value="Post-Change">Post-Change Issue</option>
              </select>
            </div>
            <div className="form-field">
              <label className="form-label">Status</label>
              <select className="form-select" value={form.status} onChange={e => setForm({...form, status: e.target.value})}>
                <option value="Open">Open</option>
                <option value="Under Investigation">Under Investigation</option>
                <option value="Root Cause Identified">Root Cause Identified</option>
                <option value="Fix in Progress">Fix in Progress</option>
                <option value="Resolved">Resolved</option>
                <option value="Closed">Closed</option>
              </select>
            </div>
            <div className="form-field">
              <label className="form-label">Related Incident(s)</label>
              <input className="form-input" value={form.incidents} onChange={e => setForm({...form, incidents: e.target.value})} placeholder="INC-001, INC-002" />
            </div>
            <div className="form-field">
              <label className="form-label">Assigned To</label>
              <input className="form-input" value={form.assignee} onChange={e => setForm({...form, assignee: e.target.value})} placeholder="L2 / L3 SME" />
            </div>
            <div className="form-field">
              <label className="form-label">Target Resolution Date</label>
              <input className="form-input" value={form.target} onChange={e => setForm({...form, target: e.target.value})} placeholder="e.g. 20-Mar-2026" />
            </div>
            <div className="form-field full-width">
              <label className="form-label">Problem Title / Symptom Description</label>
              <textarea className="form-textarea" value={form.desc} onChange={e => setForm({...form, desc: e.target.value})} placeholder="Problem details..." />
            </div>
            <div className="form-field">
              <label className="form-label">Root Cause</label>
              <input className="form-input" value={form.rootcause} onChange={e => setForm({...form, rootcause: e.target.value})} placeholder="e.g. DB connection pool exhaustion" />
            </div>
            <div className="form-field">
              <label className="form-label">Permanent Fix / KEDB Action</label>
              <input className="form-input" value={form.fix} onChange={e => setForm({...form, fix: e.target.value})} placeholder="e.g. Code fix deployed" />
            </div>
          </div>
          <button className="save-btn" onClick={handleSave}>💾 Save Record</button>
        </div>
      </div>

      <div className="progress-bar-wrap">
        <div className="progress-label">
          <span>Workflow Progress — C.2 Problem Management Procedure</span>
          <span>{completionCount} / {totalItems} items</span>
        </div>
        <div className="progress-track">
          <div className="progress-fill" style={{width: `${(completionCount / totalItems) * 100}%`}}></div>
        </div>
      </div>

      <div className="steps-track">
        {CHECKLIST_MAP.problem.steps.map((stepId: string, sIdx: number) => (
          <div key={stepId} className={cn("step-card", openSteps.includes(stepId) && "open")}>
            <div className="step-header" onClick={() => toggleStep(stepId)}>
              <div className="step-num">{sIdx + 1}</div>
              <div className="step-info"><div className="step-title">{CHECKLIST_MAP.problem.stepNames[sIdx]}</div></div>
              <div className="step-arrow">▶</div>
            </div>
            <div className="step-body">
              <ul className="checklist">
                {CHECKLIST_MAP.problem.items[sIdx].map((text: string, iIdx: number) => (
                  <li key={iIdx} className={cn(checks[stepId][iIdx] && "checked")} onClick={() => handleCheck(stepId, iIdx)}>
                    <div className={cn("check-box", checks[stepId][iIdx] && "checked")}></div>
                    {text}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
