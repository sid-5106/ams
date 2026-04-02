
"use client";

import React, { useState, useEffect } from 'react';
import { KTRecord } from '@/lib/types';
import { SCENARIO_QUESTIONS, SCENARIO_GUIDELINES } from '@/lib/constants';
import { evaluateScenarioResponse, EvaluateScenarioResponseOutput } from '@/ai/flows/scenario-response-evaluation';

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
  const [openStages, setOpenStages] = useState<string[]>(['kt-s1']);
  const [scenarios, setScenarios] = useState<Record<string, string>>({});
  const [aiLoading, setAiLoading] = useState<Record<string, boolean>>({});
  const [aiFeedback, setAiFeedback] = useState<Record<string, EvaluateScenarioResponseOutput>>({});
  const [gaps, setGaps] = useState<{ id: number; desc: string; severity: string; owner: string; targetDate: string }[]>([]);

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

  const runAiEvaluation = async (scenarioKey: string) => {
    const response = scenarios[scenarioKey];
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
      alert("AI Evaluation failed.");
    } finally {
      setAiLoading(prev => ({ ...prev, [scenarioKey]: false }));
    }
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
      openGapCount: gaps.length,
      stages: Object.keys(checks).map(id => ({ stageId: id, done: checks[id].filter(Boolean).length, total: checks[id].length })),
      assessment: { scenarios }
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
          <div className="section-desc">Track transition readiness through interactive checklists and GenAI scenario analysis.</div>
        </div>
      </div>

      <div className="kt-score-banner">
        <div>
          <div className={`kt-score-big ${effectiveness >= 80 ? 'score-green' : effectiveness >= 50 ? 'score-amber' : 'score-red'}`}>
            {effectiveness}%
          </div>
          <div style={{fontSize:'12px',fontWeight:700,color:'#d97706',marginTop:'4px',textTransform:'uppercase',letterSpacing:'.06em'}}>KT Effectiveness Score</div>
        </div>
        <div className="kt-effectiveness-bar">
          <div style={{fontSize:'13px',fontWeight:600,color:'var(--text2)'}}>
            {effectiveness >= 80 ? '✅ Ready for sign-off' : '⚠️ Transition in progress'}
          </div>
          <div className="kt-eff-bar-bg">
            <div className={`kt-eff-bar-fill ${effectiveness >= 80 ? 'green' : ''}`} style={{width: `${effectiveness}%`}}></div>
          </div>
        </div>
      </div>

      <div className="notepad-panel">
        <div className="notepad-header">
          <div className="notepad-header-left">
            <span style={{fontSize:'20px'}}>🎓</span>
            <span className="notepad-title" style={{color:'#d97706'}}>KT Session Log</span>
          </div>
          {saveFlash && <span className="save-feedback">✓ Session saved!</span>}
        </div>
        <div className="notepad-body">
          <div className="ticket-form three-col">
            <div className="form-field">
              <label className="form-label">Engineer Name *</label>
              <input className="form-input" value={form.engineer} onChange={e => setForm({...form, engineer: e.target.value})} placeholder="Ravi Shankar" />
            </div>
            <div className="form-field">
              <label className="form-label">Topic</label>
              <input className="form-input" value={form.topic} onChange={e => setForm({...form, topic: e.target.value})} placeholder="Incident Lifecycle" />
            </div>
            <div className="form-field">
              <label className="form-label">Readiness</label>
              <select className="form-select" value={form.readiness} onChange={e => setForm({...form, readiness: e.target.value})}>
                <option>In Progress</option><option>On Track</option><option>At Risk</option><option>Ready</option><option>Signed Off</option>
              </select>
            </div>
          </div>

          <div className="kt-assess-block">
            <div className="kt-assess-header" onClick={() => setOpenStages(prev => prev.includes('panel-scenarios') ? prev.filter(x => x !== 'panel-scenarios') : [...prev, 'panel-scenarios'])}>
              <div className="kt-assess-icon">🧩</div>
              <div style={{flex:1}}>
                <div className="kt-assess-title">AI Scenario Walk-Through</div>
                <div className="kt-assess-sub">Submit detailed responses. AI will evaluate your operational logic.</div>
              </div>
              <span className="kt-assess-badge">GenAI Powered</span>
            </div>
            {openStages.includes('panel-scenarios') && (
              <div className="kt-assess-body">
                {['scn1', 'scn2', 'scn3', 'scn4', 'scn5'].map((key) => (
                  <div key={key} className="kt-scenario">
                    <div className="kt-scenario-q">{SCENARIO_QUESTIONS[key]}</div>
                    <textarea
                      className="kt-scenario-answer"
                      value={scenarios[key] || ''}
                      onChange={e => setScenarios({...scenarios, [key]: e.target.value})}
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

          <button className="save-btn mt-6" onClick={handleSave}>💾 Save KT Session</button>
        </div>
      </div>
    </div>
  );
}
