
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
            <span className="notepad-title daily-color">Daily Ops Log — Capture Shift Summary</span>
          </div>
          {saveFlash && <span className="save-feedback show">✓ Entry logged!</span>}
        </div>
        <div className="notepad-body">
          <div className="ticket-form three-col">
            <div className="form-field">
              <label className="form-label">Operator Name *</label>
              <input className="form-input" value={form.operator} onChange={e => setForm({...form, operator: e.target.value})} placeholder="e.g. Arjun Sharma" />
            </div>
            <div className="form-field">
              <label className="form-label">Date</label>
              <input className="form-input" type="date" value={form.date} onChange={e => setForm({...form, date: e.target.value})} />
            </div>
            <div className="form-field">
              <label className="form-label">Shift</label>
              <select className="form-select" value={form.shift} onChange={e => setForm({...form, shift: e.target.value})}>
                <option value="">— Select —</option>
                <option>Morning (9 AM – 1 PM)</option>
                <option>Afternoon (1 PM – 5 PM)</option>
                <option>Evening (5 PM – 9 PM)</option>
                <option>Night (9 PM – 9 AM)</option>
                <option>Full Day</option>
              </select>
            </div>
            <div className="form-field">
              <label className="form-label">Checklist Phase</label>
              <select className="form-select" value={form.phase} onChange={e => setForm({...form, phase: e.target.value})}>
                <option value="">— Select —</option>
                <option>🌅 Morning Check</option>
                <option>☀️ Midday Check</option>
                <option>🌆 End of Day</option>
                <option>📅 Weekly Review</option>
              </select>
            </div>
            <div className="form-field">
              <label className="form-label">Items Completed</label>
              <input className="form-input" type="number" value={form.completed} onChange={e => setForm({...form, completed: parseInt(e.target.value) || 0})} />
            </div>
            <div className="form-field">
              <label className="form-label">Items Pending / Blocked</label>
              <input className="form-input" type="number" value={form.pending} onChange={e => setForm({...form, pending: parseInt(e.target.value) || 0})} />
            </div>
            <div className="form-field">
              <label className="form-label">Active Tickets</label>
              <input className="form-input" type="number" value={form.tickets} onChange={e => setForm({...form, tickets: parseInt(e.target.value) || 0})} />
            </div>
            <div className="form-field">
              <label className="form-label">SLA Breaches Today</label>
              <input className="form-input" type="number" value={form.slaBreaches} onChange={e => setForm({...form, slaBreaches: parseInt(e.target.value) || 0})} />
            </div>
            <div className="form-field">
              <label className="form-label">P1/P2 Incidents Open</label>
              <input className="form-input" type="number" value={form.p1p2Open} onChange={e => setForm({...form, p1p2Open: parseInt(e.target.value) || 0})} />
            </div>
            <div className="form-field full-width">
              <label className="form-label">Key Activities / Observations</label>
              <textarea className="form-textarea" value={form.activities} onChange={e => setForm({...form, activities: e.target.value})} placeholder="Shift activities..." />
            </div>
            <div className="form-field full-width">
              <label className="form-label">Blockers / Escalations</label>
              <textarea className="form-textarea" value={form.blockers} onChange={e => setForm({...form, blockers: e.target.value})} placeholder="Any blockers?" />
            </div>
            <div className="form-field full-width">
              <label className="form-label">Handover Notes</label>
              <textarea className="form-textarea" value={form.handover} onChange={e => setForm({...form, handover: e.target.value})} placeholder="Handover notes..." />
            </div>
          </div>
          <button className="save-btn" onClick={handleSave}>💾 Log Entry</button>
        </div>
      </div>
    </div>
  );
}
