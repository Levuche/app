import { environmentId } from '@buildbase/sdk';
import { after } from 'next/server';
import { tellCreatorOffline } from '@/lib/billing-email';
import {
  type CatalogAddOn,
  handleBuildbaseWebhook,
  WEBHOOK_MAX_BYTES,
} from '@/lib/billing-events';
import { buildbase } from '@/lib/buildbase-config';
import { purgeDeletedSites } from '@/lib/delete-site';
import { tellFanWaiting } from '@/lib/selling/fan-waiting';
import { takeMemberEvent } from '@/lib/selling/member-notices';
import { serviceMail } from '@/lib/selling/service-mail-settings';
import { servicePaid } from '@/lib/selling/service-paid';
import { eventSendsOn, sendEvent } from '@/lib/event-sends';
import { sellingSend } from '@/lib/event-sources';
import { appUrl } from '@/lib/site';
import { databases, fileBucket } from '@/lib/sites';
import { emailConfig } from '@/lib/transactional-email';

/**
 * POST /api/webhooks/buildbase: Buildbase's signed events (#282), one
 * endpoint for every Buildbase event the app takes: billing and account
 * events, and the selling events (#351, src/lib/selling-events.ts,
 * docs/SELLING.md); the buyer receipt (#199) comes here too. The endpoint and its signing secret are added in
 * the Buildbase console (development first) and the secret is the Worker
 * secret BUILDBASE_WEBHOOK_SECRET (docs/DEPLOY.md). Without it every
 * delivery answers 503 and nothing is read. The work is in
 * src/lib/billing-events.ts; a page taken offline emails its creator after
 * the answer (src/lib/billing-email.ts, off without BUILDBASE_API_TOKEN).
 * An idle guest Buildbase removed (#1113) has their unpublished pages
 * removed for good after the answer too (src/lib/guest-cleanup.ts). What the
 * app kept about an erased buyer's orders goes before the answer
 * (src/lib/selling/erase-orders.ts).
 */
export const dynamic = 'force-dynamic';

const json = (body: object, status: number) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

/**
 * Buildbase's public add-on catalog (no session, no key), to tell which
 * feature an add-on named only by its slug grants. Null when it can't be
 * read, so the delivery is refused and Buildbase sends it again.
 */
async function catalog(): Promise<readonly CatalogAddOn[] | null> {
  try {
    const org = environmentId(buildbase.orgId, buildbase.environment);
    const res = await fetch(
      `${buildbase.serverUrl.replace(/\/$/, '')}/api/v1/public/${org}/add-ons`,
      { signal: AbortSignal.timeout(5000) }
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = (await res.json()) as { addOns?: CatalogAddOn[] };
    return Array.isArray(body.addOns) ? body.addOns : null;
  } catch (error) {
    console.error(
      JSON.stringify({
        message: 'Could not read the Buildbase add-on catalog',
        error: error instanceof Error ? error.message : 'unknown',
      })
    );
    return null;
  }
}

export async function POST(request: Request) {
  const secret = process.env.BUILDBASE_WEBHOOK_SECRET;
  // Nothing is read or processed until the secret is set.
  if (!secret?.trim()) return json({ error: 'not-configured' }, 503);
  if (Number(request.headers.get('content-length') ?? 0) > WEBHOOK_MAX_BYTES)
    return json({ error: 'too-large' }, 413);
  const env = await databases();
  const db = env.DB;
  const answer = await handleBuildbaseWebhook({
    body: await request.text(),
    headers: request.headers,
    secret,
    env,
    catalog,
    files: fileBucket,
    // After the answer, so Buildbase never waits on (or retries for) it.
    onTakenOffline: async (takedown) =>
      after(() =>
        tellCreatorOffline(db, takedown, { config: emailConfig(), appUrl })
      ),
    onFreed: async () =>
      after(async () => {
        try {
          await purgeDeletedSites(env, await fileBucket());
        } catch (error) {
          // The next purge while creators use the app removes them instead.
          console.error(
            JSON.stringify({
              message: 'Could not remove an idle guest’s pages',
              error: error instanceof Error ? error.message : 'unknown',
            })
          );
        }
      }),
    onOrderPaid: async ({ orderId, at }) =>
      after(() =>
        servicePaid(env, serviceMail(), orderId, new Date(at ?? Date.now()))
      ),
    onMemberEvent: async (parsed) =>
      after(() => takeMemberEvent(env, serviceMail(), parsed)),
    // To the page's owner's other apps (src/lib/event-sends.ts).
    onSellingEvent: async (siteId, event) => {
      const send = sellingSend(event);
      if (send && eventSendsOn())
        after(() =>
          sendEvent(db, { appUrl }, siteId, send.event, event.id, send.data)
        );
    },
    onFanWaiting: async (waiting) =>
      after(() =>
        tellFanWaiting(db, waiting, { config: emailConfig(), appUrl })
      ),
  });
  return json(answer.body, answer.status);
}
