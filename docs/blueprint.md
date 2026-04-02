# **App Name**: AMS OpsFlow

## Core Features:

- Interactive Workflow Guidance: Step-by-step interactive checklists for Incident, Service Request, Problem, and Daily Operations, tracking progress.
- Dynamic Ticket Logging & Management: Allow users to input and save detailed records for Incidents, Service Requests, and Problems. Records are stored locally.
- Real-time SLA Monitoring: Display progress and trigger gate checks to monitor Service Level Agreement (SLA) compliance based on entered data.
- Knowledge Transition (KT) Effectiveness Scoring: Track engineer's knowledge acquisition across stages with interactive assessments and an overall effectiveness score.
- AI-Powered Scenario Response Evaluation: An AI tool that analyzes written responses to operational scenarios in the KT Tracker, providing feedback on correctness and adherence to guidelines.
- Consolidated Performance Dashboard: Offer a dynamic dashboard visualizing all logged records and KT sessions, with filtering, export options, and SLA KPIs.
- Quick Reference Hub: A dedicated section providing essential reference materials like SLA matrices, escalation paths, and 'golden rules' for rapid lookups.

## Style Guidelines:

- Color palette will embody professionalism and clarity, suitable for a structured workflow application. The primary color will be a deep, vibrant blue (#2262DB), representing reliability and trust. The background will be a soft, highly desaturated variant of this blue (#DDE6F0), ensuring a clean, focused environment. An energetic, analogous purple (#664AD4) will serve as an accent, drawing attention to critical actions and highlights.
- The application will utilize 'Sora' (sans-serif) for all headings and body text, providing a clean, modern, and readable aesthetic. For technical information, code snippets, and meta-data, 'JetBrains Mono' (monospace) will be employed for its distinct clarity. Note: currently only Google Fonts are supported.
- Leverage a set of simple, intuitive emoji-style icons (🚨, 📋, 🔬, ✅, 🎓, ⭐, 📊) consistently across sections for quick visual identification of content categories and status indicators. These icons should maintain their distinct color or form when active or in focus, providing clear visual cues.
- The layout is structured around a central, responsive content area with sticky navigation tabs at the top. Sections are clearly delineated by a header with a distinct icon. Content within sections utilizes a card-based system (e.g., `step-card`, `kt-stage-card`) to offer clean separation and hierarchy, complemented by grid-based forms for structured data entry and consistent spacing throughout. Interactive elements like checklists and gates are intuitively embedded within these cards.
- Subtle, deliberate animations will enhance user experience without causing distraction. This includes smooth transitions for collapsing and expanding content areas (e.g., workflow steps, KT assessment panels), soft fade-in/slide-in effects for notifications (e.g., deviation alerts), and minor visual feedback on button hovers or checklist item selections to provide a responsive feel and acknowledge user actions.