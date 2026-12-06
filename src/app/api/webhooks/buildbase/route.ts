import { environmentId } from '@buildbase/sdk';
import {
  type CatalogAddOn,
  handleBuildbaseWebhook,
  WEBHOOK_MAX_BYTES,
} from '@/lib/billing-events';
import { buildbase } from '@/lib/buildbase-config';
import { database } from '@/lib/sites';

/**
 * POST /api/webhooks/buildbase: Buildbase's signed events (#282), one
 * endpoint for every Buildbase event the app takes (the buyer receipt,
 * #199, comes here too). The endpoint and its signing secret are added in
 * the Buildbase console (development first) and the secret is the Worker
 * secret BUILDBASE_WEBHOOK_SECRET (docs/DEPLOY.md). Without it every
 * delivery answers 503 and nothing is read. The work is in
 * src/lib/billing-events.ts.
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
  const answer = await handleBuildbaseWebhook({
    body: await request.text(),
    headers: request.headers,
    secret,
    db: await database(),
    catalog,
  });
  return json(answer.body, answer.status);
}
