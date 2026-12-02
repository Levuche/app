// The sale card's Put on sale (#189): where a selling section's one
// recorded press per section is written (sale_confirmations, through
// sellingRecords().recordSaleConfirmation with the dashboard's Actor). An
// AI agent's call is refused with 403 first (#193, plan D10). Until the
// sale card is built, a person's press answers that putting things on sale
// comes next, and nothing is written; #189 fills that branch in.
import { refuseCrossSiteAuthPost } from '@buildbase/sdk';
import { type NextRequest, NextResponse } from 'next/server';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { refuseAgentRequest } from '@/lib/selling/person-only';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const agent = refuseAgentRequest(request);
  if (agent) return agent;
  const refused = refuseCrossSiteAuthPost(request);
  if (refused) return refused;
  return NextResponse.json(
    {
      error: 'not_yet',
      message: CREATOR_SELLING_WORDS.section.comesNext,
    },
    { status: 409, headers: { 'Cache-Control': 'no-store' } }
  );
}
