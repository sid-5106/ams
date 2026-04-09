"use client";

import React, { useCallback, useEffect, useMemo, useState } from 'react';

import { CHECKLIST_MAP } from '@/lib/constants';
import {
  createDefaultChecks,
  createDefaultGates,
  createEmptyIncidentDraft,
} from '@/lib/incident';
import type {
  IncidentChatMessage,
  IncidentDraft,
  IncidentRecord,
  SimilarIncident,
} from '@/lib/types';
import { cn } from '@/lib/utils';

interface IncidentManagementProps {
  onSave: (record: IncidentRecord) => void;
  onDeviation: (msg: string) => void;
}

interface CloudIncidentRow {
  id: string;
  incident_number: string;
  priority: string;
  status: string;
  affected_system: string;
  reported_by: string;
  assigned_to: string;
  description: string;
  root_cause: string;
  resolution: string;
  reminder_at: string | null;
  reminder_note: string | null;
  checklist_state: IncidentDraft['checks'] | null;
  gate_state: IncidentDraft['gates'] | null;
  created_at: string;
  updated_at: string;
}

interface AssistantApiPayload {
  answer?: string;
  metadata?: {
    intent?: string;
    mode?: 'live_realtime' | 'knowledge_guidance';
    toolsCalled?: string[];
    cacheHit?: boolean;
    cacheProvider?: 'redis' | 'memory' | 'none';
  };
  error?: string;
}

const initialAssistantMessage: IncidentChatMessage = {
  id: 'welcome',
  role: 'assistant',
  content:
    'I can help with incident triage, checklist guidance, reminder follow-ups, and similar-ticket resolution suggestions for the current incident draft.',
  createdAt: new Date().toISOString(),
};

async function readApiPayload(response: Response) {
  const rawText = await response.text();

  if (!rawText) {
    return {};
  }

  try {
    return JSON.parse(rawText);
  } catch {
    return {
      error: rawText,
    };
  }
}

function formatAssistantBadge(meta?: IncidentChatMessage['assistantMeta']) {
  if (!meta) return null;
  const cacheText = meta.cacheHit ? 'Cache HIT' : 'Cache MISS';
  const modeText = meta.mode === 'live_realtime' ? 'Live' : 'Guidance';
  const toolsCount = meta.toolsCalled?.length ?? 0;
  return `${cacheText} | ${modeText} | Tools: ${toolsCount}`;
}

export function IncidentManagement({ onSave, onDeviation }: IncidentManagementProps) {
  const [draft, setDraft] = useState<IncidentDraft>(createEmptyIncidentDraft());
  const [saveFlash, setSaveFlash] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [records, setRecords] = useState<CloudIncidentRow[]>([]);
  const [similarIncidents, setSimilarIncidents] = useState<SimilarIncident[]>([]);
  const [similarLoading, setSimilarLoading] = useState(false);
  const [openSteps, setOpenSteps] = useState<string[]>(['inc-s1']);
  const [chatMessages, setChatMessages] = useState<IncidentChatMessage[]>([initialAssistantMessage]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);

  const isEditing = Boolean(draft.id);

  const fetchSimilarIncidents = useCallback(async () => {
    setSimilarLoading(true);

    try {
      const response = await fetch('/api/incidents/similar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ draft }),
      });
      const payload = await readApiPayload(response);

      if (!response.ok) {
        throw new Error(payload.error || 'Unable to fetch similar incidents.');
      }

      const filtered = (payload.similarIncidents || []).filter(
        (item: SimilarIncident) => item.incidentNumber !== draft.num
      );
      setSimilarIncidents(filtered);
    } catch (error) {
      console.error(error);
      setSimilarIncidents([]);
    } finally {
      setSimilarLoading(false);
    }
  }, [draft]);

  useEffect(() => {
    fetchIncidents().catch((error) => {
      console.error(error);
    });
  }, []);

  useEffect(() => {
    const query = [draft.desc, draft.system, draft.rootcause, draft.resolution]
      .filter(Boolean)
      .join(' ')
      .trim();

    if (query.length < 12) {
      setSimilarIncidents([]);
      return;
    }

    const timeout = window.setTimeout(() => {
      void fetchSimilarIncidents();
    }, 450);

    return () => window.clearTimeout(timeout);
  }, [draft.desc, draft.system, draft.rootcause, draft.resolution, draft.priority, draft.status, fetchSimilarIncidents]);

  async function fetchIncidents() {
    const response = await fetch('/api/incidents', { cache: 'no-store' });
    const payload = await readApiPayload(response);

    if (!response.ok) {
      throw new Error(payload.error || 'Unable to fetch incidents.');
    }

    setRecords(payload.rows || []);
  }

  function resetDraft() {
    setDraft(createEmptyIncidentDraft());
    setOpenSteps(['inc-s1']);
  }

  function toggleStep(stepId: string) {
    setOpenSteps((prev) => (prev.includes(stepId) ? prev.filter((item) => item !== stepId) : [...prev, stepId]));
  }

  function handleCheck(stepId: string, index: number) {
    setDraft((prev) => ({
      ...prev,
      checks: {
        ...prev.checks,
        [stepId]: prev.checks[stepId].map((value, itemIndex) => (itemIndex === index ? !value : value)),
      },
    }));
  }

  function handleGate(stepId: string, gateId: string, type: 'ok' | 'warn' | 'block', msg: string) {
    setDraft((prev) => ({
      ...prev,
      gates: {
        ...prev.gates,
        [gateId]: { text: msg, className: cn('gate-result', type), visible: true },
      },
    }));

    if (type === 'warn' || type === 'block') {
      onDeviation(`${CHECKLIST_MAP.incident.stepNames[CHECKLIST_MAP.incident.steps.indexOf(stepId)]}: ${msg}`);
    }
  }

  function handleEdit(row: CloudIncidentRow) {
    setDraft({
      id: row.id,
      num: row.incident_number || '',
      priority: row.priority || 'P3',
      status: row.status || 'Open',
      system: row.affected_system || '',
      reporter: row.reported_by || '',
      assignee: row.assigned_to || 'L1',
      desc: row.description || '',
      rootcause: row.root_cause || '',
      resolution: row.resolution || '',
      reminder: {
        at: row.reminder_at || '',
        note: row.reminder_note || '',
      },
      checks: row.checklist_state || createDefaultChecks(),
      gates: row.gate_state || createDefaultGates(),
    });

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleSave() {
    if (!draft.num.trim()) {
      alert('Incident Number is mandatory.');
      return;
    }

    if (!draft.reporter.trim()) {
      alert('Reported By is mandatory.');
      return;
    }

    if (!draft.desc.trim()) {
      alert('Incident Description is mandatory.');
      return;
    }

    setIsLoading(true);

    try {
      const response = await fetch('/api/incidents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ draft }),
      });
      const payload = await readApiPayload(response);

      if (!response.ok) {
        throw new Error(payload.error || 'Unable to save incident.');
      }

      onSave(payload.incident);
      await fetchIncidents();
      if (payload.warning) {
        onDeviation(payload.warning);
      }
      setSaveFlash(true);
      setTimeout(() => setSaveFlash(false), 2500);
      resetDraft();
      setSimilarIncidents([]);
    } catch (error: any) {
      alert(error.message || 'Unable to save incident.');
    } finally {
      setIsLoading(false);
    }
  }

  async function handleChatSubmit() {
    if (!chatInput.trim()) {
      return;
    }

    const userMessage: IncidentChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: chatInput.trim(),
      createdAt: new Date().toISOString(),
    };

    const nextMessages = [...chatMessages, userMessage];
    setChatMessages(nextMessages);
    setChatInput('');
    setChatLoading(true);

    try {
      const response = await fetch('/api/incidents/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: userMessage.content,
          draft,
          history: nextMessages,
        }),
      });
      const payload = await readApiPayload(response);

      if (!response.ok) {
        throw new Error(payload.error || 'Unable to contact assistant.');
      }

      setChatMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: payload.answer || 'Assistant returned an empty response.',
          createdAt: new Date().toISOString(),
          assistantMeta: payload.metadata,
        },
      ]);
    } catch (error: any) {
      setChatMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: error.message || 'Assistant is not available right now.',
          createdAt: new Date().toISOString(),
        },
      ]);
    } finally {
      setChatLoading(false);
    }
  }

  const totalChecks = Object.values(draft.checks).flat().length;
  const completionCount = Object.values(draft.checks).flat().filter(Boolean).length;

  const openIncidents = useMemo(
    () => records.filter((record) => record.status === 'Open' || record.status === 'In Progress'),
    [records]
  );

  const reminderIncidents = useMemo(
    () =>
      records
        .filter((record) => record.reminder_at)
        .sort((left, right) => new Date(left.reminder_at || 0).getTime() - new Date(right.reminder_at || 0).getTime()),
    [records]
  );

  return (
    <div className="animate-in fade-in duration-500">
      <div className="section-header">
        <div className="section-icon incident">!</div>
        <div>
          <div className="section-title">Incident Management</div>
          <div className="section-desc">
            Incident-only demo flow with reminder tracking, checklist state, similar ticket recall, and a RAG chatbot.
          </div>
        </div>
      </div>

      <div className="incident-grid">
        <div className={cn("notepad-panel transition-all", isEditing && "ring-2 ring-warning ring-offset-2")}>
          <div className="notepad-header">
            <div className="notepad-header-left">
              <span style={{ fontSize: '18px' }}>{isEditing ? 'Edit' : 'New'}</span>
              <span className="notepad-title incident-color">
                {isEditing ? `Editing Incident ${draft.num}` : 'Incident Intake and Resolution Workspace'}
              </span>
            </div>
            {saveFlash && <span className="save-feedback show">Saved</span>}
          </div>
          <div className="notepad-body">
            <div className="ticket-form three-col">
              <div className="form-field">
                <label className="form-label">Incident Number *</label>
                <input
                  className="form-input"
                  value={draft.num}
                  onChange={(event) => setDraft((prev) => ({ ...prev, num: event.target.value }))}
                  placeholder="INC-0001234"
                  disabled={isEditing}
                />
              </div>
              <div className="form-field">
                <label className="form-label">Priority</label>
                <select
                  className="form-select"
                  value={draft.priority}
                  onChange={(event) => setDraft((prev) => ({ ...prev, priority: event.target.value }))}
                >
                  <option value="P1">P1 - Critical</option>
                  <option value="P2">P2 - High</option>
                  <option value="P3">P3 - Medium</option>
                  <option value="P4">P4 - Low</option>
                </select>
              </div>
              <div className="form-field">
                <label className="form-label">Status</label>
                <select
                  className="form-select"
                  value={draft.status}
                  onChange={(event) => setDraft((prev) => ({ ...prev, status: event.target.value }))}
                >
                  <option value="Open">Open</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Resolved">Resolved</option>
                  <option value="Closed">Closed</option>
                </select>
              </div>
              <div className="form-field">
                <label className="form-label">Affected System</label>
                <input
                  className="form-input"
                  value={draft.system}
                  onChange={(event) => setDraft((prev) => ({ ...prev, system: event.target.value }))}
                  placeholder="Oracle EBS, portal, payroll API"
                />
              </div>
              <div className="form-field">
                <label className="form-label">Reported By *</label>
                <input
                  className="form-input"
                  value={draft.reporter}
                  onChange={(event) => setDraft((prev) => ({ ...prev, reporter: event.target.value }))}
                  placeholder="User or team name"
                />
              </div>
              <div className="form-field">
                <label className="form-label">Assigned To</label>
                <select
                  className="form-select"
                  value={draft.assignee}
                  onChange={(event) => setDraft((prev) => ({ ...prev, assignee: event.target.value }))}
                >
                  <option value="L1">L1</option>
                  <option value="L2">L2</option>
                  <option value="L3">L3</option>
                </select>
              </div>
              <div className="form-field full-width">
                <label className="form-label">Incident Description *</label>
                <textarea
                  className="form-textarea"
                  value={draft.desc}
                  onChange={(event) => setDraft((prev) => ({ ...prev, desc: event.target.value }))}
                  placeholder="Describe symptoms, impact, and timeline clearly."
                />
              </div>
              <div className="form-field full-width">
                <label className="form-label">Root Cause</label>
                <textarea
                  className="form-textarea"
                  value={draft.rootcause}
                  onChange={(event) => setDraft((prev) => ({ ...prev, rootcause: event.target.value }))}
                  placeholder="Known or suspected root cause."
                />
              </div>
              <div className="form-field full-width">
                <label className="form-label">Resolution Steps</label>
                <textarea
                  className="form-textarea"
                  value={draft.resolution}
                  onChange={(event) => setDraft((prev) => ({ ...prev, resolution: event.target.value }))}
                  placeholder="Write the actual fix, workarounds, validation, and closure notes."
                />
              </div>
            </div>

            <div className="incident-subgrid">
              <div className="incident-mini-card">
                <div className="incident-mini-title">Reminder</div>
                <div className="ticket-form">
                  <div className="form-field">
                    <label className="form-label">Reminder At</label>
                    <input
                      className="form-input"
                      type="datetime-local"
                      value={draft.reminder.at}
                      onChange={(event) =>
                        setDraft((prev) => ({
                          ...prev,
                          reminder: { ...prev.reminder, at: event.target.value },
                        }))
                      }
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Reminder Note</label>
                    <input
                      className="form-input"
                      value={draft.reminder.note}
                      onChange={(event) =>
                        setDraft((prev) => ({
                          ...prev,
                          reminder: { ...prev.reminder, note: event.target.value },
                        }))
                      }
                      placeholder="Follow up with client, chase logs, verify fix"
                    />
                  </div>
                </div>
              </div>

              <div className="incident-mini-card">
                <div className="incident-mini-title">RAG Similar Incidents</div>
                {similarLoading ? (
                  <div className="incident-helper-text">Searching incident memory...</div>
                ) : similarIncidents.length === 0 ? (
                  <div className="incident-helper-text">
                    Similar incidents will appear here once the description has enough detail.
                  </div>
                ) : (
                  <div className="incident-similar-list">
                    {similarIncidents.map((item) => (
                      <div key={item.id} className="incident-similar-card">
                        <div className="incident-similar-head">
                          <span className="record-num inc">{item.incidentNumber}</span>
                          <span className="incident-score">{Math.round(item.similarity * 100)}% match</span>
                        </div>
                        <div className="record-title-text">{item.description}</div>
                        <div className="record-meta">
                          <span className="record-meta-item">{item.priority}</span>
                          <span className="record-meta-item">{item.status}</span>
                          <span className="record-meta-item">{item.assignedTo || 'Unassigned'}</span>
                        </div>
                        <div className="incident-resolution-blurb">
                          <strong>Resolution:</strong> {item.resolution || 'No resolution captured yet.'}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex gap-3">
              <button className="save-btn disabled:opacity-50" onClick={handleSave} disabled={isLoading}>
                {isLoading ? 'Saving...' : isEditing ? 'Update Incident' : 'Save Incident'}
              </button>
              {isEditing && (
                <button className="save-btn" style={{ background: 'var(--text3)' }} onClick={resetDraft}>
                  Cancel Edit
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="incident-side-stack">
          <div className="incident-mini-card">
            <div className="incident-mini-title">Assigned and Open Incidents</div>
            {openIncidents.length === 0 ? (
              <div className="incident-helper-text">No open incidents yet.</div>
            ) : (
              <div className="incident-compact-list">
                {openIncidents.map((record) => (
                  <button key={record.id} className="incident-compact-item" onClick={() => handleEdit(record)}>
                    <div className="incident-compact-top">
                      <span className="record-num inc">{record.incident_number}</span>
                      <span className={cn("pbadge", `pbadge-${record.priority.toLowerCase()}`)}>{record.priority}</span>
                    </div>
                    <div className="incident-compact-title">{record.description}</div>
                    <div className="incident-compact-meta">
                      <span>{record.status}</span>
                      <span>{record.assigned_to || 'Unassigned'}</span>
                      <span>{record.affected_system || 'System pending'}</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="incident-mini-card">
            <div className="incident-mini-title">Reminder Queue</div>
            {reminderIncidents.length === 0 ? (
              <div className="incident-helper-text">No reminders configured yet.</div>
            ) : (
              <div className="incident-compact-list">
                {reminderIncidents.map((record) => {
                  const reminderTime = record.reminder_at ? new Date(record.reminder_at) : null;
                  const overdue = reminderTime ? reminderTime.getTime() < Date.now() : false;

                  return (
                    <button
                      key={`reminder-${record.id}`}
                      className={cn("incident-compact-item", overdue && "incident-overdue")}
                      onClick={() => handleEdit(record)}
                    >
                      <div className="incident-compact-top">
                        <span className="record-num inc">{record.incident_number}</span>
                        <span className={cn("incident-reminder-badge", overdue && "incident-reminder-badge-overdue")}>
                          {overdue ? 'Overdue' : 'Upcoming'}
                        </span>
                      </div>
                      <div className="incident-compact-title">{record.reminder_note || 'Reminder note not added.'}</div>
                      <div className="incident-compact-meta">
                        <span>{record.assigned_to || 'No assignee'}</span>
                        <span>{reminderTime ? reminderTime.toLocaleString() : 'No reminder time'}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="progress-bar-wrap">
        <div className="progress-label">
          <span>Incident Checklist Progress</span>
          <span>
            {completionCount} / {totalChecks} items
          </span>
        </div>
        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${(completionCount / totalChecks) * 100}%` }}></div>
        </div>
      </div>

      <div className="steps-track">
        {CHECKLIST_MAP.incident.steps.map((stepId: string, stepIndex: number) => (
          <div
            key={stepId}
            className={cn("step-card", openSteps.includes(stepId) && "open", completionCount === totalChecks && "completed")}
          >
            <div className="step-header" onClick={() => toggleStep(stepId)}>
              <div className="step-num">{stepIndex + 1}</div>
              <div className="step-info">
                <div className="step-title">{CHECKLIST_MAP.incident.stepNames[stepIndex]}</div>
                <div className="step-subtitle">Checklist state is stored in JSON for this incident.</div>
              </div>
              <div className="step-arrow">&gt;</div>
            </div>
            <div className="step-body">
              <ul className="checklist">
                {CHECKLIST_MAP.incident.items[stepIndex].map((text: string, itemIndex: number) => (
                  <li
                    key={itemIndex}
                    className={cn(draft.checks[stepId][itemIndex] && "checked")}
                    onClick={() => handleCheck(stepId, itemIndex)}
                  >
                    <div className={cn("check-box", draft.checks[stepId][itemIndex] && "checked")}></div>
                    {text}
                  </li>
                ))}
              </ul>
              <div className="gate-panel">
                <div className="gate-panel-header">Gate Check - Step {stepIndex + 1}</div>
                <div className="gate-panel-body">
                  <div className="gate-question">Was this step followed correctly?</div>
                  <div className="gate-buttons">
                    <button
                      className="gate-btn gate-btn-yes"
                      onClick={() => handleGate(stepId, `gate-inc-s${stepIndex + 1}`, 'ok', 'Step validated.')}
                    >
                      Yes
                    </button>
                    <button
                      className="gate-btn gate-btn-no"
                      onClick={() => handleGate(stepId, `gate-inc-s${stepIndex + 1}`, 'warn', 'Deviation tracked for review.')}
                    >
                      No
                    </button>
                  </div>
                  {draft.gates[`gate-inc-s${stepIndex + 1}`]?.visible && (
                    <div className={cn("gate-result", draft.gates[`gate-inc-s${stepIndex + 1}`].className)}>
                      {draft.gates[`gate-inc-s${stepIndex + 1}`].text}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="incident-chat-card">
        <div className="incident-mini-title">Incident Chatbot</div>
        <div className="incident-helper-text">
          Powered by Cohere for reasoning and Mistral embeddings for retrieval. Ask for triage help, similar resolutions, or next checklist actions.
        </div>
        <div className="incident-suggested-prompts">
          {[
            'Show similar tickets for this incident and summarize likely fixes.',
            'What should L1 do next based on the current checklist state?',
            'Summarize open incidents and tell me which reminder is most urgent.',
          ].map((prompt) => (
            <button key={prompt} className="incident-prompt-chip" onClick={() => setChatInput(prompt)}>
              {prompt}
            </button>
          ))}
        </div>
        <div className="incident-chat-log">
          {chatMessages.map((message) => (
            <div key={message.id} className={cn("incident-chat-message", message.role === 'assistant' && "assistant")}>
              <div className="incident-chat-role">{message.role === 'assistant' ? 'Assistant' : 'You'}</div>
              {message.role === 'assistant' && message.assistantMeta && (
                <div
                  className={cn(
                    'incident-chat-badge',
                    message.assistantMeta.cacheHit ? 'cache-hit' : 'cache-miss'
                  )}
                >
                  {formatAssistantBadge(message.assistantMeta)}
                </div>
              )}
              <div className="incident-chat-content">{message.content}</div>
            </div>
          ))}
          {chatLoading && <div className="incident-helper-text">Thinking through incident context...</div>}
        </div>
        <div className="incident-chat-compose">
          <textarea
            className="form-textarea"
            value={chatInput}
            onChange={(event) => setChatInput(event.target.value)}
            placeholder="Ask about similar incidents, next steps, reminders, or resolution guidance."
          />
          <button className="save-btn disabled:opacity-50" onClick={handleChatSubmit} disabled={chatLoading}>
            {chatLoading ? 'Working...' : 'Ask Assistant'}
          </button>
        </div>
      </div>
    </div>
  );
}
