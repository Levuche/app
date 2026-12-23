// The sale card's Put on sale (#189, SaleCardFlow version B): a selling
// section's one recorded press, written to sale_confirmations through
// sellingRecords().recordSaleConfirmation with the dashboard's Actor. An
// AI agent's call is refused with 403 first (#193, plan D10), then anyone
// on the team who can't change what's on sale (#438: the owner and admins
// can; editors lay out a selling section but don't put it on sale).
//
// The body says what the card showed (`shown`) and that "I confirm the
// above" was ticked (`confirmed: true`). The card is worked out again here
// from the saved section, Buildbase, the fee rule and the terms version in
// effect, and a press that doesn't match it is refused with 409: nothing
// is written for a price, fee or terms version the creator wasn't shown.
import { refuseCrossSiteAuthPost } from '@buildbase/sdk';
import { type NextRequest, NextResponse } from 'next/server';
import { currentSessionId } from '@/lib/buildbase';
import { buildbase } from '@/lib/buildbase-config';
import { isSellingBlock } from '@/lib/blocks';
import { siteStore } from '@/lib/db';
import { emailFirst } from '@/lib/guest';
import { WHO_CAN } from '@/lib/permissions';
import { sellingSources } from '@/lib/selling';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { refuseAgentRequest } from '@/lib/selling/person-only';
import { sellingRecords } from '@/lib/selling/records';
import { pressHolds, readShown } from '@/lib/selling/sale-card';
import { loadSaleCard } from '@/lib/selling/sale-card-load';
import { sellingVisible } from '@/lib/selling/switches';
import { database, getSite } from '@/lib/sites';

export const dynamic = 'force-dynamic';

const WORDS = CREATOR_SELLING_WORDS.saleCard.press;
const answer = (status: number, body: Record<string, unknown>) =>
  NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ workspaceId: string }> }
) {
  const agent = refuseAgentRequest(request);
  if (agent) return agent;
  const refused = refuseCrossSiteAuthPost(request);
  if (refused) return refused;
  const access = await getSite((await params).workspaceId);
  const { site, allows, userId } = access;
  if (!allows('sell'))
    return answer(403, { error: 'not_allowed', message: WHO_CAN.sell });
  // A guest gives an email before anything goes on sale (#1275).
  const email = emailFirst(access, 'sell');
  if (email) return answer(403, { error: 'email_needed', message: email });
  if (!sellingVisible(site, process.env))
    return answer(409, { error: 'not_offered', message: WORDS.notOffered });

  const body: unknown = await request.json().catch(() => null);
  const given =
    typeof body === 'object' && body !== null
      ? (body as Record<string, unknown>)
      : {};
  if (given.confirmed !== true)
    return answer(400, { error: 'not_confirmed', message: WORDS.tickTheBox });
  const shown = readShown(given.shown);
  const blockId = typeof given.blockId === 'string' ? given.blockId : '';
  if (!shown || !blockId)
    return answer(400, { error: 'invalid', message: WORDS.reload });

  const db = await database();
  const store = siteStore(db, { workspaceId: site.workspaceId });
  const page = await store.blockPage(blockId);
  const block = page
    ? (await store.blocks(page)).find((b) => b.id === blockId)
    : undefined;
  if (!block || !isSellingBlock(block.type))
    return answer(404, { error: 'gone', message: WORDS.reload });

  const loaded = await loadSaleCard({
    db,
    workspaceId: site.workspaceId,
    siteId: site.id,
    block,
    sources: sellingSources({
      serverUrl: buildbase.serverUrl,
      sessionId: await currentSessionId(),
    }),
    env: process.env,
  });
  if ('missing' in loaded)
    return answer(loaded.missing === 'cant-check' ? 503 : 409, {
      error: loaded.missing,
      message: loaded.missing === 'cant-check' ? WORDS.cantCheck : WORDS.reload,
    });
  if (!pressHolds(shown, loaded.ok.shown))
    return answer(409, {
      error: 'changed',
      message: WORDS.changed,
      card: loaded.ok,
    });

  const id = await sellingRecords(db, site.workspaceId).recordSaleConfirmation(
    { userId, via: 'dashboard' },
    site.id,
    { blockId, ...loaded.ok.shown }
  );
  if (!id) return answer(409, { error: 'gone', message: WORDS.reload });
  return answer(200, {
    ok: true,
    card: { ...loaded.ok, state: 'confirmed' },
  });
}
