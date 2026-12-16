// POST /api/conversions/sign-up { eventId, url }: a new creator's sign-up,
// sent on to Meta's Conversions API with the browser's event id, so Meta
// counts it once even when an ad blocker or Safari stopped the pixel
// (src/lib/meta-conversions.ts, docs/DEPLOY.md "Meta ads").
//
// Answers 204 whatever happens after the checks: the browser fires it and
// forgets it. Sends nothing without the visitor's yes to marketing cookies,
// without META_PIXEL_ID and META_CAPI_TOKEN, or a second time for the same
// person (D1 meta_sign_ups, migration 0048).
import { refuseCrossSiteAuthPost } from '@buildbase/sdk';
import { after, type NextRequest, NextResponse } from 'next/server';
import { getUser } from '@/lib/buildbase';
import {
  CONSENT_COOKIE,
  eventSourceUrl,
  marketingConsent,
  metaConfig,
  sendCompleteRegistration,
  validEventId,
} from '@/lib/meta-conversions';
import { authRateLimited } from '@/lib/rate-limit';
import { appUrl } from '@/lib/site';
import { database } from '@/lib/sites';

export const dynamic = 'force-dynamic';

const done = () =>
  new NextResponse(null, {
    status: 204,
    headers: { 'Cache-Control': 'no-store' },
  });

export async function POST(request: NextRequest) {
  const refused =
    refuseCrossSiteAuthPost(request) ??
    (await authRateLimited(request, 'sign-up-conversion'));
  if (refused) return refused;

  const config = metaConfig();
  if (!config) return done();
  if (!marketingConsent(request.cookies.get(CONSENT_COOKIE)?.value))
    return done();

  const body = (await request.json().catch(() => null)) as {
    eventId?: unknown;
    url?: unknown;
  } | null;
  const eventId = validEventId(body?.eventId);
  if (!eventId) return done();

  // Only the person who just signed in, checked with Buildbase.
  const user = await getUser();
  if (!user) return NextResponse.json({ error: 'signed-out' }, { status: 401 });

  // Once per person, ever: a reload or a second tab sends nothing more.
  const db = await database();
  const first = await db
    .prepare('INSERT OR IGNORE INTO meta_sign_ups (user_id) VALUES (?)')
    .bind(user.id)
    .run();
  if (!first.meta.changes) return done();

  const facts = {
    eventId,
    eventTime: Math.floor(Date.now() / 1000),
    url: eventSourceUrl(body?.url, new URL(appUrl).origin),
    userId: user.id,
    email: user.email,
    fbp: request.cookies.get('_fbp')?.value,
    fbc: request.cookies.get('_fbc')?.value,
    userAgent: request.headers.get('user-agent') ?? undefined,
    ip: request.headers.get('cf-connecting-ip') ?? undefined,
  };
  // After the answer, so the browser never waits on Meta.
  after(() => sendCompleteRegistration(config, facts));
  return done();
}
