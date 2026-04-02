
"use client";

import React, { useState } from 'react';
import { SRRecord } from '@/lib/types';
import { CHECKLIST_MAP, SR_SLA_HOURS } from '@/lib/constants';

interface SRManagementProps {
  onSave: (record: SRRecord) => void;
  onDeviation: (msg: string) => void;
}

export function SRManagement({ onSave, onDeviation }: SRManagementProps) {
  const [saveFlash, setSaveFlash] = useState(false);
  const [form, setForm] = useState({
    num: '', category: 'Access Management', status: 'Open', requestor: '', approver: '', assignee: '', desc: '', notes: ''
  });

  const [checks, setChecks] = useState<Record<string, boolean[]>>({
    'sr-s1': [false, false, false, false],
    'sr-s2': [false, false, false, false, false],
    'sr-s3': [false, false, false, false],
    'sr-s4': [false, false, false, false, false, false],
    'sr-s5': [false, false, false, false, false],
  });
  const [openSteps, setOpenSteps] = useState<string[]>(['sr-s1']);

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
    if (!form.num) { alert('Enter SR Number'); return; }
    const now = new Date();
    const ts = now.toLocaleString('en-IN', { day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' });
    
    const record: SRRecord = {
      ...form,
      id: Date.now(),
      timestamp: ts,
      type: 'sr',
      workflowSteps: CHECKLIST_MAP.sr.steps.map((id: string, idx: number) => ({
        listId: CHECKLIST_MAP.sr.lists[idx],
        stepName: CHECKLIST_MAP.sr.stepNames[idx],
        items: CHECKLIST_MAP.sr.items[idx].map((text: string, i: number) => ({
          text, checked: checks[id][i]
        }))
      })),
      gateAnswers: {}
    };
    
    onSave(record);
    setForm({ num: '', category: 'Access Management', status: 'Open', requestor: '', approver: '', assignee: '', desc: '', notes: '' });
    setSaveFlash(true);
    setTimeout(() => setSaveFlash(false), 2500);
  };

  return (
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
          <div className="notepad-header-left">
            <span style={{fontSize:'18px'}}>📝</span>
            <span className="notepad-title sr-color">SR Log</span>
          </div>
          {saveFlash && <span className="save-feedback">✓ Saved!</span>}
        </div>
        <div className="notepad-body">
          <div className="ticket-form three-col">
            <div className="form-field">
              <label className="form-label">SR Number *</label>
              <input className="form-input" value={form.num} onChange={e => setForm({...form, num: e.target.value})} placeholder="SR-0001234" />
            </div>
            <div className="form-field">
              <label className="form-label">Category</label>
              <select className="form-select" value={form.category} onChange={e => setForm({...form, category: e.target.value})}>
                {Object.keys(SR_SLA_HOURS).filter(k=>k!=='default').map(c => <option key={c}>{c}</option>)}
              </select>
            </div>
            <div className="form-field full-width">
              <label className="form-label">Description</label>
              <textarea className="form-textarea" value={form.desc} onChange={e => setForm({...form, desc: e.target.value})} placeholder="Request details..." />
            </div>
          </div>
          <button className="save-btn" onClick={handleSave}>💾 Save Record</button>
        </div>
      </div>
      {CHECKLIST_MAP.sr.steps.map((stepId: string, sIdx: number) => (
        <div key={stepId} className={`step-card ${openSteps.includes(stepId) ? 'open' : ''}`}>
          <div className="step-header" onClick={() => toggleStep(stepId)}>
            <div className="step-num">{sIdx + 1}</div>
            <div className="step-info"><div className="step-title">{CHECKLIST_MAP.sr.stepNames[sIdx]}</div></div>
            <div className="step-arrow">▶</div>
          </div>
          {openSteps.includes(stepId) && (
            <div className="step-body">
              <ul className="checklist">
                {CHECKLIST_MAP.sr.items[sIdx].map((text: string, iIdx: number) => (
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
