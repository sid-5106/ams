"use client";

import React, { useEffect, useState } from 'react';

import { DailyOps } from '@/components/DailyOps';
import { IncidentManagement } from '@/components/IncidentManagement';
import { KTTracker } from '@/components/KTTracker';
import { ProblemManagement } from '@/components/ProblemManagement';
import { QuickReference } from '@/components/QuickReference';
import { SRManagement } from '@/components/SRManagement';
import { StatsDashboard } from '@/components/StatsDashboard';
import type { AppStore, TicketType } from '@/lib/types';

type ThemeMode = 'light' | 'dark';

export default function AMSOpsFlow() {
  const [activeTab, setActiveTab] = useState<TicketType | 'ref' | 'stats'>('incident');
  const [store, setStore] = useState<AppStore>({ incident: [], sr: [], problem: [], daily: [], kt: [] });
  const [deviations, setDeviations] = useState<{ id: number; msg: string }[]>([]);
  const [theme, setTheme] = useState<ThemeMode>('light');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const storedTheme = window.localStorage.getItem('ams-theme');
    const initialTheme: ThemeMode =
      storedTheme === 'dark' || storedTheme === 'light'
        ? storedTheme
        : window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light';

    setTheme(initialTheme);
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;

    const root = document.documentElement;
    root.classList.remove('light', 'dark');
    root.classList.add(theme);
    window.localStorage.setItem('ams-theme', theme);
  }, [mounted, theme]);

  const handleSave = (type: keyof AppStore, record: any) => {
    setStore((prev) => ({ ...prev, [type]: [...prev[type], record] }));
  };

  const showDeviation = (msg: string) => {
    const id = Date.now();
    setDeviations((prev) => [...prev, { id, msg }]);
    setTimeout(() => {
      setDeviations((prev) => prev.filter((item) => item.id !== id));
    }, 7000);
  };

  const nextTheme = theme === 'dark' ? 'light' : 'dark';

  return (
    <>
      <div className="hero">
        <div className="hero-badge">Live Workflow System</div>
        <h1>AMS OpsFlow</h1>
        <p>Procedure guidance, ticket handling, and incident RAG support for the client demo.</p>
        <div className="hero-meta">
          <span>Version 1.2 | April 2026</span>
          <span>Deloitte AMS Delivery Team</span>
          <span>L1 / L2 / L3 / Account Manager</span>
          <span>Review: Quarterly</span>
        </div>
      </div>

      <div className="nav-wrap">
        <div className="nav-shell">
          <div className="nav-tabs">
            <button className={`nav-tab ${activeTab === 'incident' ? 'active' : ''}`} onClick={() => setActiveTab('incident')}>
              A | Incident
            </button>
            <button className={`nav-tab ${activeTab === 'sr' ? 'active' : ''}`} onClick={() => setActiveTab('sr')}>
              B | Service Request
            </button>
            <button className={`nav-tab ${activeTab === 'problem' ? 'active' : ''}`} onClick={() => setActiveTab('problem')}>
              C | Problem
            </button>
            <button className={`nav-tab ${activeTab === 'daily' ? 'active' : ''}`} onClick={() => setActiveTab('daily')}>
              D | Daily Ops
            </button>
            <button className={`nav-tab ${activeTab === 'kt' ? 'active' : ''}`} onClick={() => setActiveTab('kt')}>
              E | KT Tracker
            </button>
            <button className={`nav-tab ${activeTab === 'ref' ? 'active' : ''}`} onClick={() => setActiveTab('ref')}>
              F | Reference
            </button>
            <button className={`nav-tab ${activeTab === 'stats' ? 'active' : ''}`} onClick={() => setActiveTab('stats')}>
              G | Stats Dashboard
            </button>
          </div>
          <button
            type="button"
            className="theme-toggle"
            onClick={() => setTheme(nextTheme)}
            aria-label={`Switch to ${nextTheme} mode`}
            aria-pressed={theme === 'dark'}
          >
            {mounted ? `${nextTheme === 'dark' ? 'Dark' : 'Light'} Mode` : 'Dark Mode'}
          </button>
        </div>
      </div>

      <div className="container">
        {activeTab === 'incident' && <IncidentManagement onSave={(record) => handleSave('incident', record)} onDeviation={showDeviation} />}
        {activeTab === 'sr' && <SRManagement onSave={(record) => handleSave('sr', record)} onDeviation={showDeviation} />}
        {activeTab === 'problem' && <ProblemManagement onSave={(record) => handleSave('problem', record)} onDeviation={showDeviation} />}
        {activeTab === 'daily' && <DailyOps onSave={(record) => handleSave('daily', record)} />}
        {activeTab === 'kt' && <KTTracker onSave={(record) => handleSave('kt', record)} />}
        {activeTab === 'ref' && <QuickReference />}
        {activeTab === 'stats' && <StatsDashboard store={store} />}
      </div>

      <div className="deviation-zone">
        {deviations.map((deviation) => (
          <div key={deviation.id} className="deviation-toast">
            <span className="toast-close" onClick={() => setDeviations((prev) => prev.filter((item) => item.id !== deviation.id))}>
              x
            </span>
            <div className="toast-title">Deviation Detected</div>
            <div className="toast-msg">{deviation.msg}</div>
          </div>
        ))}
      </div>
    </>
  );
}
