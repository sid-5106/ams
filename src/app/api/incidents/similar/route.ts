import { NextResponse } from 'next/server';

import { createIncidentSearchText } from '@/lib/incident';
import { findSimilarIncidents } from '@/lib/ai/incident-agent';
import type { IncidentDraft } from '@/lib/types';

export async function POST(request: Request) {
  const body = (await request.json()) as { draft?: Partial<IncidentDraft>; query?: string };
  const query =
    body.query?.trim() ||
    createIncidentSearchText({
      num: body.draft?.num ?? 'new incident',
      priority: body.draft?.priority ?? 'P3',
      system: body.draft?.system ?? '',
      status: body.draft?.status ?? 'Open',
      assignee: body.draft?.assignee ?? '',
      desc: body.draft?.desc ?? '',
      rootcause: body.draft?.rootcause ?? '',
      resolution: body.draft?.resolution ?? '',
      reminderNote: body.draft?.reminder?.note ?? '',
      checks: body.draft?.checks ?? {
        'inc-s1': [false, false, false, false, false, false],
        'inc-s2': [false, false, false, false, false, false],
        'inc-s3': [false, false, false, false, false, false],
        'inc-s4': [false, false, false, false, false, false],
        'inc-s5': [false, false, false, false, false, false],
      },
    });

  if (!query.trim() || query.trim().length < 10) {
    return NextResponse.json({ similarIncidents: [] });
  }

  try {
    const similarIncidents = await findSimilarIncidents(query, 5);
    return NextResponse.json({ similarIncidents });
  } catch (error: any) {
    return NextResponse.json({ error: error.message ?? 'Unable to search incidents.' }, { status: 500 });
  }
}
