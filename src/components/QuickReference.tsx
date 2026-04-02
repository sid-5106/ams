
"use client";

import React from 'react';

export function QuickReference() {
  return (
    <div className="animate-in fade-in duration-500">
      <div className="section-header">
        <div className="section-icon ref">⭐</div>
        <div>
          <div className="section-title">Part F — Quick Reference</div>
          <div className="section-desc">Key SLAs and Golden Rules.</div>
        </div>
      </div>
      <div className="sla-table-wrap">
        <h3>🎯 Priority Decision Tree</h3>
        <table>
          <thead><tr><th>P1</th><th>P2</th><th>P3</th><th>P4</th></tr></thead>
          <tbody>
            <tr>
              <td>Full service down</td><td>Major impact, workaround exists</td><td>Minor function</td><td>Cosmetic / informational</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="golden-rules">
        <div className="golden-rule"><div className="rule-num">1</div>ALWAYS log before you investigate.</div>
        <div className="golden-rule"><div className="rule-num">2</div>NEVER downgrade to avoid SLA pressure.</div>
        <div className="golden-rule"><div className="rule-num">3</div>ALWAYS notify client within response time.</div>
      </div>
    </div>
  );
}
