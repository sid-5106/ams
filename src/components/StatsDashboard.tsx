
"use client";

import React from 'react';
import { AppStore } from '@/lib/types';

interface StatsDashboardProps {
  store: AppStore;
}

export function StatsDashboard({ store }: StatsDashboardProps) {
  const statusClass = (s: string) => {
    const m: any = { 
      'Open':'open','In Progress':'progress','Resolved':'resolved','Closed':'closed',
      'Fulfilled':'resolved','Pending Approval':'progress','Under Investigation':'progress',
      'Root Cause Identified':'progress','Fix in Progress':'progress' 
    };
    return m[s] || 'open';
  };

  const allRecords = [...store.incident, ...store.sr, ...store.problem];

  return (
    <div className="animate-in fade-in duration-500">
      <div className="section-header">
        <div className="section-icon daily">📊</div>
        <div>
          <div className="section-title">Part G — Dashboard</div>
          <div className="section-desc">Consolidated overview of all records.</div>
        </div>
      </div>
      <div className="stats-grid">
        <div className="stat-card inc">
          <div className="stat-num inc">{store.incident.length}</div>
          <div className="stat-label">Incidents</div>
        </div>
        <div className="stat-card sr">
          <div className="stat-num sr">{store.sr.length}</div>
          <div className="stat-label">Requests</div>
        </div>
        <div className="stat-card prob">
          <div className="stat-num prob">{store.problem.length}</div>
          <div className="stat-label">Problems</div>
        </div>
        <div className="stat-card daily">
          <div className="stat-num daily">{store.daily.length}</div>
          <div className="stat-label">Ops Logs</div>
        </div>
      </div>

      <div className="stats-all-records">
        <table className="stats-table">
          <thead>
            <tr><th>No.</th><th>Type</th><th>Description</th><th>Status</th><th>Logged At</th></tr>
          </thead>
          <tbody>
            {allRecords.map(r => (
              <tr key={r.id}>
                <td><span className={`record-num ${r.type.substring(0,3)}`}>{r.num}</span></td>
                <td>{r.type.toUpperCase()}</td>
                <td>{r.desc.substring(0,50)}...</td>
                <td><span className={`pbadge pbadge-${statusClass(r.status)}`}>{r.status}</span></td>
                <td>{r.timestamp}</td>
              </tr>
            ))}
            {allRecords.length === 0 && (
              <tr className="no-data-row"><td colSpan={5}>No data available</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
