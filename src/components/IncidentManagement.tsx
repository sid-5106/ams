
"use client";

import React, { useState, useEffect } from 'react';
import { IncidentRecord } from '@/lib/types';
import { CHECKLIST_MAP } from '@/lib/constants';
import { cn } from '@/lib/utils';
import { supabase } from '@/lib/supabase';

interface IncidentManagementProps {
  onSave: (record: IncidentRecord) => void;
  onDeviation: (msg: string) => void;
}

export function IncidentManagement({ onSave, onDeviation }: IncidentManagementProps) {
  const [saveFlash, setSaveFlash] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [supabaseRecords, setSupabaseRecords] = useState<any[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingResponseTime, setEditingResponseTime] = useState<string | null>(null);

  const [form, setForm] = useState({
    num: '', priority: 'P3', status: 'Open', system: '', reporter: '', assignee: '', desc: '', rootcause: '', resolution: ''
  });

  const [checks, setChecks] = useState<Record<string, boolean[]>>({
    'inc-s1': [false, false, false, false, false, false],
    'inc-s2': [false, false, false, false, false, false],
    'inc-s3': [false, false, false, false, false, false],
    'inc-s4': [false, false, false, false, false, false, false],
    'inc-s5': [false, false, false, false, false],
  });

  const [gates, setGates] = useState<Record<string, { text: string; className: string; visible: boolean }>>({
    'gate-inc-s1': { text: '', className: 'gate-result', visible: false },
    'gate-inc-s2': { text: '', className: 'gate-result', visible: false },
    'gate-inc-s3': { text: '', className: 'gate-result', visible: false },
    'gate-inc-s4': { text: '', className: 'gate-result', visible: false },
    'gate-inc-s5': { text: '', className: 'gate-result', visible: false },
  });

  const [openSteps, setOpenSteps] = useState<string[]>(['inc-s1']);

  useEffect(() => {
    fetchSupabaseRecords();
  }, []);

  const fetchSupabaseRecords = async () => {
    const { data, error } = await supabase
      .from('incidents')
      .select('*')
      .order('created_at', { ascending: false });
    
    if (error) {
      console.error('Error fetching incidents:', error);
    } else {
      setSupabaseRecords(data || []);
    }
  };

  const toggleStep = (id: string) => {
    setOpenSteps(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  const handleCheck = (stepId: string, idx: number) => {
    setChecks(prev => ({
      ...prev,
      [stepId]: prev[stepId].map((val, i) => i === idx ? !val : val)
    }));
  };

  const handleGate = (stepId: string, gateId: string, type: 'ok'|'warn'|'block', msg: string) => {
    setGates(prev => ({ 
      ...prev, 
      [gateId]: { text: msg, className: cn('gate-result', type), visible: true } 
    }));
    if (type === 'warn' || type === 'block') onDeviation(msg);
  };

  const handleEdit = (record: any) => {
    setEditingId(record.id);
    setEditingResponseTime(record.response_time);
    setForm({
      num: record.incident_number || '',
      priority: record.priority || 'P3',
      status: record.status || 'Open',
      system: record.affected_system || '',
      reporter: record.reported_by || '',
      assignee: record.assigned_to || '',
      desc: record.description || '',
      rootcause: record.root_cause || '',
      resolution: record.resolution || ''
    });
    
    if (record.checklist_state) {
      setChecks(record.checklist_state);
    }

    if (record.entire_json?.records?.[0]?.gateAnswers) {
      setGates(record.entire_json.records[0].gateAnswers);
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const resetForm = () => {
    setEditingId(null);
    setEditingResponseTime(null);
    setForm({ num: '', priority: 'P3', status: 'Open', system: '', reporter: '', assignee: '', desc: '', rootcause: '', resolution: '' });
    setChecks({
      'inc-s1': [false, false, false, false, false, false],
      'inc-s2': [false, false, false, false, false, false],
      'inc-s3': [false, false, false, false, false, false],
      'inc-s4': [false, false, false, false, false, false, false],
      'inc-s5': [false, false, false, false, false],
    });
    setGates({
      'gate-inc-s1': { text: '', className: 'gate-result', visible: false },
      'gate-inc-s2': { text: '', className: 'gate-result', visible: false },
      'gate-inc-s3': { text: '', className: 'gate-result', visible: false },
      'gate-inc-s4': { text: '', className: 'gate-result', visible: false },
      'gate-inc-s5': { text: '', className: 'gate-result', visible: false },
    });
  };

  const handleSave = async () => {
    // Validation
    if (!form.num.trim()) { alert('Incident Number is mandatory'); return; }
    if (!form.reporter.trim()) { alert('Reported By is mandatory'); return; }
    if (!form.desc.trim()) { alert('Incident Title / Description is mandatory'); return; }

    setIsLoading(true);
    
    const now = new Date();
    const ts = now.toLocaleString('en-IN', { day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit', hour12: true });
    
    const recordPayload: IncidentRecord = {
      id: Date.now(),
      timestamp: ts,
      type: 'incident',
      num: form.num,
      desc: form.desc,
      assignee: form.assignee,
      status: form.status,
      priority: form.priority,
      system: form.system,
      reporter: form.reporter,
      rootcause: form.rootcause,
      resolution: form.resolution,
      workflowSteps: CHECKLIST_MAP.incident.steps.map((id: string, idx: number) => ({
        listId: CHECKLIST_MAP.incident.lists[idx],
        stepName: CHECKLIST_MAP.incident.stepNames[idx],
        items: CHECKLIST_MAP.incident.items[idx].map((text: string, i: number) => ({
          text, checked: checks[id][i]
        }))
      })),
      gateAnswers: gates
    };

    const entireJson = {
      category: "incident",
      version: "2.0",
      exportedAt: now.toISOString(),
      records: [recordPayload]
    };

    const dbPayload = {
      incident_number: form.num,
      priority: form.priority,
      affected_system: form.system,
      reported_by: form.reporter,
      assigned_to: form.assignee,
      description: form.desc,
      root_cause: form.rootcause,
      resolution: form.resolution,
      status: form.status,
      entire_json: entireJson,
      checklist_state: checks,
      updated_at: now.toISOString()
    };

    try {
      if (editingId) {
        // Update
        const { error } = await supabase
          .from('incidents')
          .update(dbPayload)
          .eq('id', editingId);
        if (error) throw error;
      } else {
        // Create
        const { error } = await supabase
          .from('incidents')
          .insert([{
            ...dbPayload,
            response_time: now.toISOString(),
            created_at: now.toISOString()
          }]);
        if (error) throw error;
      }

      onSave(recordPayload);
      resetForm();
      setSaveFlash(true);
      setTimeout(() => setSaveFlash(false), 2500);
      fetchSupabaseRecords();
    } catch (err: any) {
      alert('Error saving to Supabase: ' + err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const totalChecks = Object.values(checks).flat().length;
  const completionCount = Object.values(checks).flat().filter(Boolean).length;

  return (
    <div className="animate-in fade-in duration-500">
      <div className="section-header">
        <div className="section-icon incident">🚨</div>
        <div>
          <div className="section-title">Part A — Incident Management</div>
          <div className="section-desc">Fast service restoration with minimal business impact.</div>
        </div>
      </div>

      <div className={cn("notepad-panel transition-all", editingId && "ring-2 ring-warning ring-offset-2")}>
        <div className="notepad-header">
          <div className="notepad-header-left">
            <span style={{fontSize:'18px'}}>{editingId ? '✏️' : '📝'}</span>
            <span className="notepad-title incident-color">
              {editingId ? `Editing Incident: ${form.num}` : 'Incident Log — Capture Ticket Details'}
            </span>
          </div>
          {saveFlash && <span className="save-feedback show">✓ Saved to Cloud!</span>}
        </div>
        <div className="notepad-body">
          <div className="ticket-form three-col">
            <div className="form-field">
              <label className="form-label">Incident Number *</label>
              <input 
                className="form-input" 
                value={form.num} 
                onChange={e => setForm({...form, num: e.target.value})} 
                placeholder="INC-0001234" 
                disabled={!!editingId}
              />
            </div>
            <div className="form-field">
              <label className="form-label">Priority</label>
              <select className="form-select" value={form.priority} onChange={e => setForm({...form, priority: e.target.value})}>
                <option value="P1">P1 — Critical</option>
                <option value="P2">P2 — High</option>
                <option value="P3">P3 — Medium</option>
                <option value="P4">P4 — Low</option>
              </select>
            </div>
            <div className="form-field">
              <label className="form-label">Status</label>
              <select className="form-select" value={form.status} onChange={e => setForm({...form, status: e.target.value})}>
                <option value="Open">Open</option>
                <option value="In Progress">In Progress</option>
                <option value="Resolved">Resolved</option>
                <option value="Closed">Closed</option>
              </select>
            </div>
            <div className="form-field">
              <label className="form-label">Affected System</label>
              <input className="form-input" value={form.system} onChange={e => setForm({...form, system: e.target.value})} placeholder="e.g. Oracle EBS, Portal" />
            </div>
            <div className="form-field">
              <label className="form-label">Reported By *</label>
              <input className="form-input" value={form.reporter} onChange={e => setForm({...form, reporter: e.target.value})} placeholder="User / Team name" />
            </div>
            <div className="form-field">
              <label className="form-label">Assigned To</label>
              <input className="form-input" value={form.assignee} onChange={e => setForm({...form, assignee: e.target.value})} placeholder="L1 / L2 / L3 agent" />
            </div>
            <div className="form-field full-width">
              <label className="form-label">Incident Title / Description *</label>
              <textarea className="form-textarea" value={form.desc} onChange={e => setForm({...form, desc: e.target.value})} placeholder="Describe the incident clearly..." />
            </div>
            <div className="form-field">
              <label className="form-label">Root Cause (if known)</label>
              <input className="form-input" value={form.rootcause} onChange={e => setForm({...form, rootcause: e.target.value})} placeholder="e.g. DB connection pool exhausted" />
            </div>
            <div className="form-field">
              <label className="form-label">Resolution / Fix Applied</label>
              <input className="form-input" value={form.resolution} onChange={e => setForm({...form, resolution: e.target.value})} placeholder="e.g. Restarted app server" />
            </div>
          </div>
          <div className="flex gap-3">
            <button className="save-btn disabled:opacity-50" onClick={handleSave} disabled={isLoading}>
              {isLoading ? '⌛ Saving...' : editingId ? '💾 Update Record' : '💾 Save Record to Cloud'}
            </button>
            {editingId && (
              <button className="save-btn" style={{background: 'var(--text3)'}} onClick={resetForm}>
                Cancel Edit
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="records-list mb-8">
        <div className="records-title">
          <span>Cloud Saved Incidents</span>
          <span style={{fontFamily: "'JetBrains Mono', monospace", color: 'var(--accent)'}}>{supabaseRecords.length} records</span>
        </div>
        <div className="space-y-3">
          {supabaseRecords.length === 0 ? (
            <div className="no-records">No cloud records found.</div>
          ) : (
            supabaseRecords.map(r => (
              <div key={r.id} className="record-item border-l-4 border-l-primary group">
                <span className="record-num inc">{r.incident_number}</span>
                <div className="record-body">
                  <div className="record-title-text">{r.description}</div>
                  <div className="record-meta">
                    <span className="record-meta-item"><span className={cn("pbadge", `pbadge-${r.priority?.toLowerCase()}`)}>{r.priority}</span></span>
                    <span className="record-meta-item"><span className={cn("pbadge", r.status === 'Open' ? 'pbadge-open' : 'pbadge-resolved')}>{r.status}</span></span>
                    <span className="record-meta-item">🖥 {r.affected_system}</span>
                    <span className="record-meta-item">👤 {r.assigned_to}</span>
                    <span className="record-meta-item">🕐 {new Date(r.created_at).toLocaleString()}</span>
                  </div>
                </div>
                <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button 
                    className="p-2 hover:bg-warning/10 text-warning rounded-md transition-colors"
                    onClick={() => handleEdit(r)}
                    title="Edit Record"
                  >
                    ✏️
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="progress-bar-wrap">
        <div className="progress-label">
          <span>Workflow Progress — A.2 Incident Procedure</span>
          <span>{completionCount} / {totalChecks} items</span>
        </div>
        <div className="progress-track">
          <div className="progress-fill" style={{width: `${(completionCount / totalChecks) * 100}%`}}></div>
        </div>
      </div>

      <div className="steps-track">
        {CHECKLIST_MAP.incident.steps.map((stepId: string, sIdx: number) => (
          <div key={stepId} className={cn("step-card", openSteps.includes(stepId) && "open", completionCount === totalChecks && "completed")}>
            <div className="step-header" onClick={() => toggleStep(stepId)}>
              <div className="step-num">{sIdx + 1}</div>
              <div className="step-info">
                <div className="step-title">{CHECKLIST_MAP.incident.stepNames[sIdx]}</div>
                <div className="step-subtitle">Target: SLA window</div>
              </div>
              <div className="step-arrow">▶</div>
            </div>
            <div className="step-body">
              <ul className="checklist">
                {CHECKLIST_MAP.incident.items[sIdx].map((text: string, iIdx: number) => (
                  <li key={iIdx} className={cn(checks[stepId][iIdx] && "checked")} onClick={() => handleCheck(stepId, iIdx)}>
                    <div className={cn("check-box", checks[stepId][iIdx] && "checked")}></div>
                    {text}
                  </li>
                ))}
              </ul>
              <div className="gate-panel">
                <div className="gate-panel-header">⚡ Gate — Step {sIdx + 1}</div>
                <div className="gate-panel-body">
                  <div className="gate-question">Is the workflow followed correctly?</div>
                  <div className="gate-buttons">
                    <button className="gate-btn gate-btn-yes" onClick={() => handleGate(stepId, `gate-inc-s${sIdx+1}`, 'ok', 'Proceeding...')}>Yes</button>
                    <button className="gate-btn gate-btn-no" onClick={() => handleGate(stepId, `gate-inc-s${sIdx+1}`, 'warn', 'Deviation tracked.')}>No</button>
                  </div>
                  {gates[`gate-inc-s${sIdx+1}`]?.visible && (
                    <div className={cn("gate-result", gates[`gate-inc-s${sIdx+1}`].className)}>
                      {gates[`gate-inc-s${sIdx+1}`].text}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
