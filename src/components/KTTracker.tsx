
"use client";

import React, { useState, useEffect } from 'react';
import { KTRecord } from '@/lib/types';
import { SCENARIO_QUESTIONS, SCENARIO_GUIDELINES } from '@/lib/constants';
import { evaluateScenarioResponse, EvaluateScenarioResponseOutput } from '@/ai/flows/scenario-response-evaluation';
import { cn } from '@/lib/utils';

interface KTTrackerProps {
  onSave: (record: KTRecord) => void;
}

export function KTTracker({ onSave }: KTTrackerProps) {
  const [saveFlash, setSaveFlash] = useState(false);
  const [form, setForm] = useState({
    engineer: '', trainer: '', date: '', topic: '', stageReached: '', readiness: 'In Progress', summary: '', gaps: ''
  });

  const [checks, setChecks] = useState<Record<string, boolean[]>>({
    'kt-s1': [false, false, false, false, false, false],
    'kt-s2': [false, false, false, false, false],
    'kt-s3': [false, false, false, false, false, false],
    'kt-s4': [false, false, false, false, false],
    'kt-s5': [false, false, false, false],
    'kt-s6': [false, false, false, false],
  });

  const [ratings, setRatings] = useState<Record<string, number>>({});
  const [demoMarks, setDemoMarks] = useState<Record<string, 'pass' | 'partial' | 'fail'>>({});
  const [rteachClarity, setRteachClarity] = useState<Record<string, number>>({});
  const [proofChecks, setProofChecks] = useState<boolean[]>(new Array(10).fill(false));
  const [gapRegister, setGapRegister] = useState<{ id: number; desc: string; severity: string; owner: string; targetDate: string }[]>([]);

  const [openStages, setOpenStages] = useState<string[]>(['kt-s1']);
  const [scenarios, setScenarios] = useState<Record<string, string>>({});
  const [aiLoading, setAiLoading] = useState<Record<string, boolean>>({});
  const [aiFeedback, setAiFeedback] = useState<Record<string, EvaluateScenarioResponseOutput>>({});

  useEffect(() => {
    setForm(prev => ({ ...prev, date: new Date().toISOString().slice(0, 10) }));
  }, []);

  const getEffectiveness = () => {
    let totalItems = 0, doneItems = 0;
    Object.values(checks).forEach(arr => {
      totalItems += arr.length;
      doneItems += arr.filter(Boolean).length;
    });
    return totalItems ? Math.round(doneItems / totalItems * 100) : 0;
  };

  const handleCheck = (stageId: string, idx: number) => {
    setChecks(prev => ({
      ...prev,
      [stageId]: prev[stageId].map((val, i) => i === idx ? !val : val)
    }));
  };

  const addGapRow = () => {
    setGapRegister([...gapRegister, { id: Date.now(), desc: '', severity: '', owner: '', targetDate: '' }]);
  };

  const handleSave = () => {
    if (!form.engineer) { alert('Enter Engineer Name'); return; }
    const eff = getEffectiveness();
    const now = new Date();
    const ts = now.toLocaleString('en-IN', { day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' });
    
    const record: KTRecord = {
      ...form,
      id: Date.now(),
      timestamp: ts,
      type: 'kt',
      num: form.engineer,
      desc: form.topic || 'KT Session',
      status: form.readiness,
      assignee: form.engineer,
      effectivenessScore: eff,
      checklistScore: eff,
      stagesDone: Object.values(checks).filter(arr => arr.every(Boolean)).length,
      openGapCount: gapRegister.length,
      stages: Object.keys(checks).map(id => ({ stageId: id, done: checks[id].filter(Boolean).length, total: checks[id].length })),
      assessment: { scenarios, ratings, demoMarks, rteachClarity, proofChecks, gapRegister }
    };
    
    onSave(record);
    setSaveFlash(true);
    setTimeout(() => setSaveFlash(false), 2500);
  };

  const effectiveness = getEffectiveness();

  return (
    <div className="animate-in fade-in duration-500">
      <div className="section-header">
        <div className="section-icon kt">🎓</div>
        <div>
          <div className="section-title">Part E — Knowledge Transition (KT) Tracker</div>
          <div className="section-desc">Exhaustive 6-stage tracker with interactive assessments and GenAI gates.</div>
        </div>
      </div>

      <div className="kt-score-banner">
        <div>
          <div className={cn("kt-score-big", effectiveness >= 80 ? 'score-green' : effectiveness >= 50 ? 'score-amber' : 'score-red')}>
            {effectiveness}%
          </div>
          <div className="text-[12px] font-bold text-[#d97706] mt-1 uppercase tracking-widest">KT Effectiveness Score</div>
        </div>
        <div className="kt-effectiveness-bar">
          <div className="text-[13px] font-semibold text-text2">
            {effectiveness >= 80 ? '✅ Ready for sign-off' : '⚠️ Transition in progress'}
          </div>
          <div className="kt-eff-bar-bg">
            <div className={cn("kt-eff-bar-fill", effectiveness >= 80 && 'green')} style={{width: `${effectiveness}%`}}></div>
          </div>
        </div>
      </div>

      <div className="notepad-panel">
        <div className="notepad-header">
          <div className="notepad-header-left">
            <span style={{fontSize:'20px'}}>🎓</span>
            <span className="notepad-title" style={{color:'#d97706'}}>KT Session Log</span>
          </div>
          {saveFlash && <span className="save-feedback show">✓ Session saved!</span>}
        </div>
        <div className="notepad-body">
          <div className="ticket-form three-col">
            <div className="form-field">
              <label className="form-label">Engineer Name *</label>
              <input className="form-input" value={form.engineer} onChange={e => setForm({...form, engineer: e.target.value})} placeholder="e.g. Ravi Shankar" />
            </div>
            <div className="form-field">
              <label className="form-label">Trainer / Reviewer</label>
              <input className="form-input" value={form.trainer} onChange={e => setForm({...form, trainer: e.target.value})} placeholder="e.g. Priya Nair" />
            </div>
            <div className="form-field">
              <label className="form-label">Topic</label>
              <input className="form-input" value={form.topic} onChange={e => setForm({...form, topic: e.target.value})} placeholder="e.g. Incident Lifecycle" />
            </div>
            <div className="form-field">
              <label className="form-label">KT Stage Reached</label>
              <select className="form-select" value={form.stageReached} onChange={e => setForm({...form, stageReached: e.target.value})}>
                <option value="">— Select —</option>
                <option>Stage 1 — Foundation</option>
                <option>Stage 2 — Shadowing</option>
                <option>Stage 3 — Guided Practice</option>
                <option>Stage 4 — Process Mastery</option>
                <option>Stage 5 — Independent Operation</option>
                <option>Stage 6 — Sign-Off</option>
              </select>
            </div>
            <div className="form-field">
              <label className="form-label">Readiness</label>
              <select className="form-select" value={form.readiness} onChange={e => setForm({...form, readiness: e.target.value})}>
                <option>In Progress</option><option>On Track</option><option>At Risk</option><option>Ready</option><option>Signed Off</option>
              </select>
            </div>
          </div>

          <div className="kt-assess-block">
            <div className="kt-assess-header" onClick={() => setOpenStages(prev => prev.includes('panel-ratings') ? prev.filter(x => x !== 'panel-ratings') : [...prev, 'panel-ratings'])}>
              <div className="kt-assess-icon">⭐</div>
              <div className="flex-1">
                <div className="kt-assess-title">1 · Concept Comprehension — Trainer Rating</div>
                <div className="kt-assess-sub">Rate the engineer on each AMS domain (1–5 stars).</div>
              </div>
              <span className="kt-assess-badge">{Object.keys(ratings).length} / 8 rated</span>
            </div>
            {openStages.includes('panel-ratings') && (
              <div className="kt-assess-body block">
                <div className="kt-rating-grid">
                  {['SLA Matrix', 'Incident Lifecycle', 'Service Request Workflow', 'Problem Management', 'Client Systems', 'Client Communication', 'ITSM Tooling', 'Daily Ops Routine'].map((topic) => (
                    <div key={topic} className="kt-rating-row">
                      <div className="kt-rating-label">{topic}</div>
                      <div className="kt-stars">
                        {[1, 2, 3, 4, 5].map((val) => (
                          <button 
                            key={val} 
                            className={cn("kt-star", ratings[topic] >= val && "sel", ratings[topic] === 5 && val <= 5 && "sel-5")}
                            onClick={() => setRatings({...ratings, [topic]: val})}
                          >
                            {val}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="kt-assess-block">
            <div className="kt-assess-header" onClick={() => setOpenStages(prev => prev.includes('panel-scenarios') ? prev.filter(x => x !== 'panel-scenarios') : [...prev, 'panel-scenarios'])}>
              <div className="kt-assess-icon">🧩</div>
              <div className="flex-1">
                <div className="kt-assess-title">2 · AI Scenario Walk-Through</div>
                <div className="kt-assess-sub">Detailed responses to operational logic tests.</div>
              </div>
              <span className="kt-assess-badge">GenAI Powered</span>
            </div>
            {openStages.includes('panel-scenarios') && (
              <div className="kt-assess-body block">
                {['scn1', 'scn2', 'scn3', 'scn4', 'scn5'].map((key) => (
                  <div key={key} className="kt-scenario">
                    <div className="kt-scenario-q">{SCENARIO_QUESTIONS[key]}</div>
                    <textarea
                      className="kt-scenario-answer"
                      value={scenarios[key] || ''}
                      onChange={e => setScenarios({...scenarios, [key]: e.target.value})}
                      placeholder="Write your step-by-step response..."
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="kt-assess-block">
            <div className="kt-assess-header" onClick={() => setOpenStages(prev => prev.includes('panel-demo') ? prev.filter(x => x !== 'panel-demo') : [...prev, 'panel-demo'])}>
              <div className="kt-assess-icon">🖥</div>
              <div className="flex-1">
                <div className="kt-assess-title">3 · Live Demonstration Log</div>
                <div className="kt-assess-sub">Trainer witnessed performance of system tasks.</div>
              </div>
              <span className="kt-assess-badge">{Object.keys(demoMarks).length} / 10 assessed</span>
            </div>
            {openStages.includes('panel-demo') && (
              <div className="kt-assess-body block">
                {['Log P2 Incident', 'Escalate P1', 'Resolve & Close', 'Raise SR', 'Create Problem Ticket'].map((task) => (
                  <div key={task} className="kt-demo-row">
                    <span className="kt-demo-label">{task}</span>
                    <div className="kt-demo-btns">
                      <button className={cn("kt-demo-btn", demoMarks[task] === 'pass' && "pass")} onClick={() => setDemoMarks({...demoMarks, [task]: 'pass'})}>Pass</button>
                      <button className={cn("kt-demo-btn", demoMarks[task] === 'partial' && "partial")} onClick={() => setDemoMarks({...demoMarks, [task]: 'partial'})}>Partial</button>
                      <button className={cn("kt-demo-btn", demoMarks[task] === 'fail' && "fail")} onClick={() => setDemoMarks({...demoMarks, [task]: 'fail'})}>Fail</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="kt-assess-block">
            <div className="kt-assess-header" onClick={() => setOpenStages(prev => prev.includes('panel-rteach') ? prev.filter(x => x !== 'panel-rteach') : [...prev, 'panel-rteach'])}>
              <div className="kt-assess-icon">🎤</div>
              <div className="flex-1">
                <div className="kt-assess-title">4 · Reverse Teaching Test</div>
                <div className="kt-assess-sub">Engineer explains concepts back to the trainer.</div>
              </div>
              <span className="kt-assess-badge">{Object.keys(rteachClarity).length} / 5 rated</span>
            </div>
            {openStages.includes('panel-rteach') && (
              <div className="kt-assess-body block">
                {['P1 handling workflow', 'Incident vs SR vs Problem', 'Escalation chain', 'KEDB importance', 'Morning routine'].map((topic) => (
                    <div key={topic} className="kt-rteach-row">
                    <div className="kt-rteach-topic">Explain: &quot;{topic}&quot;</div>
                    <div className="kt-clarity-bar">
                      {[1, 2, 3, 4].map((val) => (
                        <button 
                          key={val} 
                          className={cn("kt-clarity-btn", rteachClarity[topic] === val && "active-" + val)}
                          onClick={() => setRteachClarity({...rteachClarity, [topic]: val})}
                        >
                          {val === 1 ? 'Poor' : val === 2 ? 'Fair' : val === 3 ? 'Good' : 'Expert'}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="kt-assess-block">
            <div className="kt-assess-header" onClick={() => setOpenStages(prev => prev.includes('panel-gaps') ? prev.filter(x => x !== 'panel-gaps') : [...prev, 'panel-gaps'])}>
              <div className="kt-assess-icon">⚠️</div>
              <div className="flex-1">
                <div className="kt-assess-title">6 · Risk & Gap Register</div>
                <div className="kt-assess-sub">Open items for manager review.</div>
              </div>
              <span className="kt-assess-badge">{gapRegister.length} gaps</span>
            </div>
            {openStages.includes('panel-gaps') && (
              <div className="kt-assess-body block">
                {gapRegister.map((gap, i) => (
                  <div key={gap.id} className="kt-gap-row">
                    <input className="kt-gap-input" value={gap.desc} onChange={e => {
                      const n = [...gapRegister]; n[i].desc = e.target.value; setGapRegister(n);
                    }} placeholder="Knowledge gap..." />
                    <select className="kt-gap-select" value={gap.severity} onChange={e => {
                      const n = [...gapRegister]; n[i].severity = e.target.value; setGapRegister(n);
                    }}>
                      <option value="">Severity</option>
                      <option value="Critical">🔴 Critical</option>
                      <option value="High">🟠 High</option>
                      <option value="Medium">🟡 Medium</option>
                      <option value="Low">🟢 Low</option>
                    </select>
                    <input className="kt-gap-input" value={gap.owner} onChange={e => {
                      const n = [...gapRegister]; n[i].owner = e.target.value; setGapRegister(n);
                    }} placeholder="Owner" />
                    <button className="kt-gap-del" onClick={() => setGapRegister(gapRegister.filter(g => g.id !== gap.id))}>✕</button>
                  </div>
                ))}
                <button className="kt-add-gap-btn" onClick={addGapRow}>＋ Add Knowledge Gap</button>
              </div>
            )}
          </div>

          <button className="save-btn mt-6" onClick={handleSave}>💾 Save KT Session</button>
        </div>
      </div>
    </div>
  );
}
