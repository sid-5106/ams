import { NextResponse } from 'next/server';

import { createIncidentSimilarityText } from '@/lib/incident';
import { keywordSearchSimilarIncidents, vectorSearchSimilarIncidents } from '@/lib/ai/incident-agent';
import type { IncidentDraft } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VECTOR_MATCH_THRESHOLD = 0.9;

export async function POST(request: Request) {
  const body = (await request.json()) as { draft?: Partial<IncidentDraft>; query?: string };
  const query =
    body.query?.trim() ||
    createIncidentSimilarityText({
      system: body.draft?.system ?? '',
      reporter: body.draft?.reporter ?? '',
      desc: body.draft?.desc ?? '',
    });

  if (!query.trim() || query.trim().length < 10) {
    return NextResponse.json({ similarIncidents: [], matchSource: 'none' });
  }

  try {
    try {
      const vectorMatches = await vectorSearchSimilarIncidents(query, 2);
      const qualifiedVectorMatches = vectorMatches.filter(
        (incident) => Number(incident.similarity || 0) >= VECTOR_MATCH_THRESHOLD
      );

      if (qualifiedVectorMatches.length > 0) {
        return NextResponse.json({
          similarIncidents: qualifiedVectorMatches,
          matchSource: 'vector',
        });
      }
    } catch {
      // Fall back to keyword search below.
    }

    const keywordMatches = await keywordSearchSimilarIncidents(query, 2);
    return NextResponse.json({
      similarIncidents: keywordMatches,
      matchSource: 'keyword',
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        similarIncidents: [],
        matchSource: 'none',
        error: error.message ?? 'Unable to search incidents.',
      },
      { status: 200 }
    );
  }
}
