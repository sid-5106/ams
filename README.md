# AMS OpsFlow

AMS OpsFlow is a Next.js application for incident-centric AMS workflow demos.

## Setup Overview

This project uses a single primary runtime:

- Node.js for running the application
- Next.js for the web framework
- React for the UI
- TypeScript for typed application code

The current AI stack is JavaScript/TypeScript based:

- LangChain JS
- Cohere
- Mistral
- Supabase + pgvector

## Project Files

- `package.json`: Node scripts and dependency declarations
- `package-lock.json`: exact resolved Node dependency versions
- `node_modules/`: installed Node packages
- `.env`: local secrets and environment variables
- `.env.example`: safe template for required environment variables

## Requirements

- Node.js 20 or newer
- npm 10 or newer

## Install

```powershell
npm install
```

Copy `.env.example` into `.env` and fill the required values.

Required values for the current incident AI flow:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `COHERE_API_KEY`
- `COHERE_CHAT_MODEL`
- `MISTRAL_API_KEY`
- `MISTRAL_EMBEDDING_MODEL`

## Run

Default dev server:

```powershell
npm run dev
```

Alternate dev port:

```powershell
npm run dev:3002
```

Production build:

```powershell
npm run build
```

Start production server:

```powershell
npm run start
```

## Validation

Typecheck:

```powershell
npm run typecheck
```

Lint:

```powershell
npm run lint
```

Run both:

```powershell
npm run check
```

## AI Stack

Current incident-page AI setup:

- Chat/reasoning: Cohere
- Embeddings: Mistral
- Retrieval/store: Supabase + pgvector
- Orchestration: LangChain JS

Legacy KT scenario evaluation still uses Genkit, so Genkit packages are intentionally kept for now.

## Useful Checks

See installed Node packages:

```powershell
npm ls --depth=0
```

Check global tools on your machine:

```powershell
where node
where npm
```
