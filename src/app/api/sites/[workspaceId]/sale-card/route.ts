// The sale card's Put on sale (#189): where a selling section's one
// recorded press per section is written (sale_confirmations, through
// sellingRecords().recordSaleConfirmation with the dashboard's Actor). An
// AI agent's call is refused with 403 first (#193, plan D10), then anyone
// on the team who can't change what's on sale (#438: the owner and admins
// can; editors lay out a selling section but don't put it on sale). Until the
// sale card is built, a person's press answers that putting things on sale
// comes next, and nothing is written; #189 fills that branch in.
import { refuseCrossSiteAuthPost } from '@buildbase/sdk';
import { type NextRequest, NextResponse } from 'next/server';
import { WHO_CAN } from '@/lib/permissions';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { refuseAgentRequest } from '@/lib/selling/person-only';
import { getSite } from '@/lib/sites';

export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ workspaceId: string }> }
) {
  const agent = refuseAgentRequest(request);
  if (agent) return agent;
  const refused = refuseCrossSiteAuthPost(request);
  if (refused) return refused;
  const { allows } = await getSite((await params).workspaceId);
  if (!allows('sell'))
    return NextResponse.json(
      { error: 'not_allowed', message: WHO_CAN.sell },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  return NextResponse.json(
    {
      error: 'not_yet',
      message: CREATOR_SELLING_WORDS.section.comesNext,
    },
    { status: 409, headers: { 'Cache-Control': 'no-store' } }
  );
}
