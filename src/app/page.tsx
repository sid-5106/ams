
"use client";

import React, { useState } from 'react';
import { AppStore, TicketType, IncidentRecord, SRRecord, ProblemRecord, DailyRecord, KTRecord } from '@/lib/types';
import { IncidentManagement } from '@/components/IncidentManagement';
import { SRManagement } from '@/components/SRManagement';
import { ProblemManagement } from '@/components/ProblemManagement';
import { DailyOps } from '@/components/DailyOps';
import { KTTracker } from '@/components/KTTracker';
import { QuickReference } from '@/components/QuickReference';
import { StatsDashboard } from '@/components/StatsDashboard';

export default function AMSOpsFlow() {
  const [activeTab, setActiveTab] = useState<TicketType | 'ref' | 'stats'>('incident');
  const [store, setStore] = useState<AppStore>({ incident: [], sr: [], problem: [], daily: [], kt: [] });
  const [deviations, setDeviations] = useState<{ id: number; msg: string }[]>([]);

  const handleSave = (type: keyof AppStore, record: any) => {
    setStore(prev => ({ ...prev, [type]: [...prev[type], record] }));
  };

  const showDeviation = (msg: string) => {
    const id = Date.now();
    setDeviations(prev => [...prev, { id, msg }]);
    setTimeout(() => {
      setDeviations(prev => prev.filter(d => d.id !== id));
    }, 7000);
  };

  return (
    <>
      <div className="hero">
        <div className="hero-badge">🔵 Live Workflow System</div>
        <h1>AMS OpsFlow</h1>
        <p>Exhaustive Procedure Guide — Interactive Workflow with GenAI Assessment Gates</p>
        <div className="hero-meta">
          <span>Version 1.1 · March 2026</span>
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
        {activeTab === 'incident' && <IncidentManagement onSave={(r) => handleSave('incident', r)} onDeviation={showDeviation} />}
        {activeTab === 'sr' && <SRManagement onSave={(r) => handleSave('sr', r)} onDeviation={showDeviation} />}
        {activeTab === 'problem' && <ProblemManagement onSave={(r) => handleSave('problem', r)} onDeviation={showDeviation} />}
        {activeTab === 'daily' && <DailyOps onSave={(r) => handleSave('daily', r)} />}
        {activeTab === 'kt' && <KTTracker onSave={(r) => handleSave('kt', r)} />}
        {activeTab === 'ref' && <QuickReference />}
        {activeTab === 'stats' && <StatsDashboard store={store} />}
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
