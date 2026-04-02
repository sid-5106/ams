
export const INC_SLA_HOURS: Record<string, number> = { P1: 4, P2: 8, P3: 24, P4: 72 };
export const SR_SLA_HOURS: Record<string, number> = {
  'Access Management': 8, 'Reporting': 8, 'Configuration': 24,
  'Data Management': 8, 'default': 24
};
export const PROB_SLA_HOURS = 120;

export const SCENARIO_GUIDELINES: Record<string, string> = {
  scn1: "Immediately raise a P1 incident, notify L2 and Account Manager via phone, alert the client within 15 minutes, check recent changes, and ensure the SLA resolution clock is being monitored.",
  scn2: "Acknowledge the delay, log the SLA breach, escalate to the Account Manager, follow up with the approver by phone instead of email, and provide a revised ETA to the requestor.",
  scn3: "Raise a reactive 'Trend' problem ticket, link all occurrences, perform a thorough 5-Whys RCA, and document a permanent fix alongside a KEDB entry to empower L1 response.",
  scn4: "Immediate escalation to L3/SME is required. Notify the client of the ongoing investigation, update the ticket with every finding, and prepare a status update for the Account Manager.",
  scn5: "Politely decline the verbal request, explain the mandatory process for audit compliance, guide them to the self-service portal or email the service desk to raise a proper SR."
};

export const SCENARIO_QUESTIONS: Record<string, string> = {
  scn1: "It is 9:15 AM. The client calls — Oracle EBS is completely inaccessible to all 200 users since 9:00 AM. No prior incident is open. What are your first 5 actions in exact order?",
  scn2: "A new-user access SR was raised 6 days ago. The SLA is 5 business days. The approver has not responded to two chase emails. What do you do now?",
  scn3: "The same Oracle payroll batch job has failed every Monday for 4 weeks at 06:30. Each time a separate incident is raised and closed. What do you raise now and what process do you follow?",
  scn4: "It's 8:30 AM. You find a P2 incident opened at 2:00 AM with no update in 6 hours. SLA resolution target is 8 hours. You have 2 hours left. What do you do right now?",
  scn5: "The client's Account Manager calls you directly and asks you to urgently change a user's system role — no SR raised. What do you say and do?"
};

export const CHECKLIST_MAP: any = {
  incident: {
    steps: ['inc-s1','inc-s2','inc-s3','inc-s4','inc-s5'],
    stepNames: ['Detect & Log','Triage & Classify','Investigate & Diagnose','Resolve & Verify','Close & Document'],
    lists: ['inc-s1-list','inc-s2-list','inc-s3-list','inc-s4-list','inc-s5-list'],
    items: [
      ['Incident detected via monitoring or alert','Open ticketing tool immediately','Fill mandatory fields','Assign ticket to self','Notify AM if P1/P2','Acknowledge user'],
      ['Verify priority impact','Search KEDB for workarounds','Check recent changes','Confirm affected components','Update ticket with triage','Upgrade priority if needed'],
      ['Check app logs','Verify user permissions','Test connectivity','Reproduce in non-prod','Document every finding','Escalate to L2 if 60m+'],
      ['Apply identified fix','Test the fix manually','Ask user to verify','Update ticket with fix details','Record resolution time','Mark as Resolved'],
      ['Send closure communication','Close ticket formally','Raise Problem ticket if P1/P2','Update KEDB','Complete post-incident checklist','Share in Weekly Ops'],
    ]
  },
  sr: {
    steps: ['sr-s1','sr-s2','sr-s3','sr-s4','sr-s5'],
    stepNames: ['Receive & Log','Categorise & Validate','Seek Approval','Fulfil','Verify & Close'],
    items: [
      ['Receive via ticketing tool','Fill title, requestor, category','Acknowledge receipt','Do not start until logged'],
      ['Match to SR Matrix','Validate if Incident instead','Check if approval needed','Assign to L1/L2','Confirm SLA timeframe'],
      ['Send approval request','Set follow-up reminder','Escalate if no response','Document written approval'],
      ['Confirm exact scope','Screenshot current config','Apply change in non-prod','Verify in prod','Update progress every 4h','Document implementation'],
      ['Notify requestor','Obtain confirmation','Close formally','Check if KB update needed','Summarize time taken'],
    ]
  },
  problem: {
    steps: ['prob-s1','prob-s2','prob-s3','prob-s4','prob-s5'],
    stepNames: ['Log Problem','Investigation & RCA','Workaround','Permanent Fix','Report & Closure'],
    items: [
      ['Raise PRB ticket','Link related incidents','Assign Problem Owner','Set RCA target date','Fill business impact'],
      ['Gather all log evidence','Interview handling team','Use 5-Whys methodology','Distinguish cause vs factors','Document findings','Share draft RCA with AM'],
      ['Document in KEDB','Brief L1 team','Update status to Known Error','Ensure step-by-step instructions'],
      ['Raise Change Request','Develop in non-prod','Test regression','Obtain L3 sign-off','Deploy in window','Monitor post-fix for 5 days'],
      ['Prepare final RCA report','Account Manager review','Send to Client Lead','Close Problem ticket','Mark KEDB as resolved','Present learnings'],
    ]
  }
};
