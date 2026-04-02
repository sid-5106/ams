
"use client";

import React, { useState, useEffect } from 'react';
import { DailyRecord } from '@/lib/types';

interface DailyOpsProps {
  onSave: (record: DailyRecord) => void;
}

export function DailyOps({ onSave }: DailyOpsProps) {
  const [saveFlash, setSaveFlash] = useState(false);
  const [form, setForm] = useState({
    operator: '', date: '', shift: '', phase: '', completed: 0, pending: 0, tickets: 0, slaBreaches: 0, p1p2Open: 0, activities: '', blockers: '', handover: ''
  });

  useEffect(() => {
    setForm(prev => ({ ...prev, date: new Date().toISOString().slice(0, 10) }));
  }, []);

  const handleSave = () => {
    if (!form.operator) { alert('Enter Operator Name'); return; }
    const now = new Date();
    const ts = now.toLocaleString('en-IN', { day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' });
    
    const record: DailyRecord = {
      ...form,
      id: Date.now(),
      timestamp: ts,
      type: 'daily',
      num: form.operator,
      status: 'Logged',
      desc: form.activities || '(daily shift)',
      assignee: form.operator
    };
    
    onSave(record);
    setForm({
      operator: '', date: new Date().toISOString().slice(0, 10), shift: '', phase: '', completed: 0, pending: 0, tickets: 0, slaBreaches: 0, p1p2Open: 0, activities: '', blockers: '', handover: ''
    });
    setSaveFlash(true);
    setTimeout(() => setSaveFlash(false), 2500);
  };

  return (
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
          <div className="notepad-header-left">
            <span style={{fontSize:'20px'}}>🗒️</span>
            <span className="notepad-title daily-color">Daily Ops Log</span>
          </div>
          {saveFlash && <span className="save-feedback">✓ Entry logged!</span>}
        </div>
        <div className="notepad-body">
          <div className="ticket-form three-col">
            <div className="form-field">
              <label className="form-label">Operator Name *</label>
              <input className="form-input" value={form.operator} onChange={e => setForm({...form, operator: e.target.value})} placeholder="Arjun Sharma" />
            </div>
            <div className="form-field">
              <label className="form-label">Phase</label>
              <select className="form-select" value={form.phase} onChange={e => setForm({...form, phase: e.target.value})}>
                <option>Morning</option><option>Midday</option><option>End of Day</option><option>Weekly</option>
              </select>
            </div>
            <div className="form-field full-width">
              <label className="form-label">Activities</label>
              <textarea className="form-textarea" value={form.activities} onChange={e => setForm({...form, activities: e.target.value})} placeholder="Shift activities..." />
            </div>
          </div>
          <button className="save-btn" onClick={handleSave}>💾 Log Entry</button>
        </div>
      </div>
    </div>
  );
}
