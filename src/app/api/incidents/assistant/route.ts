import { NextResponse } from 'next/server';
import { z } from 'zod';

import { runIncidentAssistant } from '@/lib/ai/incident-agent';
import type { IncidentChatMessage, IncidentDraft } from '@/lib/types';

export const runtime = 'nodejs';

const assistantRequestSchema = z.object({
  question: z.string().trim().min(1, 'Question is required.'),
  draft: z.any().optional(),
  history: z
    .array(
      z.object({
        id: z.string().optional(),
        role: z.enum(['user', 'assistant']),
        content: z.string().min(1).max(5000),
        createdAt: z.string().optional(),
      })
    )
    .max(20)
    .optional(),
});

export async function POST(request: Request) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON.' }, { status: 400 });
  }

  const parsed = assistantRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message || 'Invalid request payload.',
      },
      { status: 400 }
    );
  }

  const safeHistory = (parsed.data.history ?? []).slice(-6) as IncidentChatMessage[];

  try {
    const result = await runIncidentAssistant({
      question: parsed.data.question,
      draft: parsed.data.draft as IncidentDraft | undefined,
      history: safeHistory,
    });

    return NextResponse.json(result);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unable to generate assistant response.';
    return NextResponse.json(
      { error: message },
      { status: 500 }
    );
  }
}
