
"use client";

import React, { useState } from 'react';
import { ProblemRecord } from '@/lib/types';
import { CHECKLIST_MAP } from '@/lib/constants';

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
    'prob-s3': [false, false, false, false],
    'prob-s4': [false, false, false, false, false, false],
    'prob-s5': [false, false, false, false, false, false],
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
            <span className="notepad-title problem-color">Problem Log</span>
          </div>
          {saveFlash && <span className="save-feedback">✓ Saved!</span>}
        </div>
        <div className="notepad-body">
          <div className="ticket-form three-col">
            <div className="form-field">
              <label className="form-label">Problem Number *</label>
              <input className="form-input" value={form.num} onChange={e => setForm({...form, num: e.target.value})} placeholder="PRB-0001234" />
            </div>
            <div className="form-field full-width">
              <label className="form-label">Description</label>
              <textarea className="form-textarea" value={form.desc} onChange={e => setForm({...form, desc: e.target.value})} placeholder="Problem details..." />
            </div>
          </div>
          <button className="save-btn" onClick={handleSave}>💾 Save Record</button>
        </div>
      </div>
      {CHECKLIST_MAP.problem.steps.map((stepId: string, sIdx: number) => (
        <div key={stepId} className={`step-card ${openSteps.includes(stepId) ? 'open' : ''}`}>
          <div className="step-header" onClick={() => toggleStep(stepId)}>
            <div className="step-num">{sIdx + 1}</div>
            <div className="step-info"><div className="step-title">{CHECKLIST_MAP.problem.stepNames[sIdx]}</div></div>
            <div className="step-arrow">▶</div>
          </div>
          {openSteps.includes(stepId) && (
            <div className="step-body">
              <ul className="checklist">
                {CHECKLIST_MAP.problem.items[sIdx].map((text: string, iIdx: number) => (
                  <li key={iIdx} onClick={() => handleCheck(stepId, iIdx)}>
                    <div className={`check-box ${checks[stepId][iIdx] ? 'checked' : ''}`}></div>
                    {text}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
