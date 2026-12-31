// A stand-in for Buildbase's API in the end-to-end tests, so sign-in and
// workspaces can be tested without real accounts:
//
// - POST /api/v1/auth/request (the Sign in button) answers this server's own
//   /hosted page, which sends the browser straight back to the app with the
//   test code, as Buildbase's hosted page does once someone signs in.
// - POST /api/v1/auth/token with that code answers session "e2e-session".
// - GET .../profile answers the creator behind x-session-id. Any session
//   that starts "e2e-" is a creator of its own, so each test can start with
//   no sites; any other session gets 401, as Buildbase does for an ended one.
//   One that starts "e2e-guest-" is a guest (isAnonymous, #1109).
// - POST .../guest/upgrade { email } and .../guest/upgrade/confirm { code }
//   make a guest an account (#1111): code 123456 is taken, 000000 has
//   expired, taken@example.com already has an account and an address at
//   throwaway.example is disposable.
// - POST .../logout ends the session behind x-session-id: from then on it
//   gets 401, as an ended session does on Buildbase and so on levuche.com.
//   The SDK calls it from the browser and /api/auth/signout from the server.
// - GET .../<org>/settings answers the organization's settings as the
//   Buildbase development environment has them. The SDK's workspace switcher
//   waits for these: without them it keeps asking and never opens.
// - .../workspaces: list, create (409 for a name the creator already has),
//   get, permissions/me and delete, for members only (403 otherwise), with
//   the roles and permission set up in the Buildbase development environment.
//   DELETE .../workspaces/<id>/users/<own id> leaves, except for the owner.
// - POST /e2e/members { workspaceId, session, role } adds a teammate, as an
//   accepted invitation would, or changes their role. DELETE /e2e/members
//   { workspaceId, session } takes them off the team (#437). Test only.
// - POST /e2e/invitation { workspaceId, session, role } invites the person
//   behind a session (#435). Test only. GET .../invitations lists theirs,
//   and PATCH .../invitations/<id>/accept or /reject answers one.
// - .../notifications is the signed-in person's own inbox, behind the bell:
//   the list (newest first, `page` and `limit`), /unread-count, /read-all,
//   /seen, and /<id>/read, /unread and /archive. POST /e2e/notifications
//   { session, items } adds some, as sending them would; anything an item
//   leaves out is filled in. There is no live connection. Test only.
// - POST .../workspaces/<id>/notifications/send { event, userId, data } puts
//   one in a teammate's inbox, or in the whole team's without a userId.
// - .../workspaces/<id>/billing/offers lists the one add-on that sells a
//   site (#19): $9.00, paid once, switching the `site` feature on. Its
//   checkout (POST .../billing/checkout, admins only) answers this server's
//   /checkout page, whose Pay and Cancel buttons send the browser back as
//   Stripe's page does; paying switches the feature on.
// - POST /e2e/paid { workspaceId } switches it on without paying. With
//   daysAgo it was paid that many days ago (its startsAt). Test only.
// - POST /e2e/unpaid { workspaceId, feature } switches it off again, as a
//   refund does (#282). Test only.
// - GET /api/v1/public/<org>/add-ons is the public add-on catalog (no
//   session): every offer with what it grants, which the billing webhook
//   reads to tell which feature a revoked offer was for (#282).
// - POST /api/v1/server/emails/send queues a transactional email (the
//   report alert, src/lib/report-alert.ts, and the creator's billing email,
//   src/lib/billing-email.ts) for the org API key in e2e.env,
//   keeping each Idempotency-Key once as Buildbase does. GET /e2e/emails
//   lists what was sent. Test only.
// - GET /api/workspaces/<id> is the organization API's workspace read for
//   the same key: its owner (createdBy) and users with their emails, which
//   the billing webhook's creator email reads (#282).
// - Selling (#185): sellers, items, guest item checkout, orders by token,
//   Pause seller and their test helpers (/e2e/seller, /e2e/item,
//   /e2e/selling-off, /e2e/rate-limit, /e2e/calls) are in
//   e2e/stand-in-selling.mjs, which says what each one answers. Its
//   /item-checkout page stands in for Stripe's. The paid packs' add-ons
//   (pack-<name>) are listed with the site's offer, at a made-up test
//   amount; POST /e2e/paid { workspaceId, feature } switches one on without
//   paying. POST /e2e/entitlement { workspaceId, known: false } makes the
//   workspace's entitlement one Buildbase couldn't compose (no standing and
//   no plan), so the app must fail closed on packs; known: true brings it
//   back. Test only.
// - The own-domain year (#590) is listed with them too: time-boxed, 365
//   days, at most two held, with each held year's expiresAt. Buying (or
//   POST /e2e/paid with feature domain) adds a year after the last one.
//   POST /e2e/domain-ended { workspaceId } ends every year now. Test only.
//
// Answers have Buildbase's shapes: the auth routes and permissions/me in its
// { success, data } wrapper, the rest bare. Anything else answers 404. Every request is logged, so the
// test output shows what the app asked for.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { runSql } from '../src/test/analytics-engine.mjs';
import { createAffiliates } from './stand-in-affiliates.mjs';
import { standInMux } from './stand-in-mux.mjs';
import { createSelling } from './stand-in-selling.mjs';

// The same values are in e2e/auth.spec.ts.
const CODE = 'E2EsignInCode0000000000000000000';
const SESSION = 'e2e-session';
/** How the sign-in code of someone who goes on as a guest starts. */
const GUEST_SIGN_IN = 'E2EguestCode';
const CREATOR = {
  id: 'e2e0000000000000000000c1',
  name: 'Sam Rivera',
  email: 'sam@example.com',
  role: 'user',
};

// The org API key in e2e/e2e.env (a made-up value).
const API_TOKEN = '000000000000000000000e2e:e2e-not-a-key';
const selling = createSelling({ apiToken: API_TOKEN });
const affiliates = createAffiliates();
/** Transactional emails sent, by Idempotency-Key. */
const emails = new Map();

/** Takes someone off a held workspace: their role and their place in users. */
function unlist(held, userId) {
  held.roles.delete(userId);
  held.workspace.users = held.workspace.users.filter(
    (one) => one.id !== userId
  );
}

/** Sessions signed out through .../logout, which Buildbase no longer knows. */
const ended = new Set();

/**
 * A guest's email upgrade (#1111): the address a code went to, by session,
 * and the guests who became accounts with it (same id, that address).
 */
const upgradeSent = new Map();
const upgraded = new Map();
/** The one code the stand-in accepts; GUEST_CODE_EXPIRED answers expired. */
const GUEST_CODE = '123456';
const GUEST_CODE_EXPIRED = '000000';

/** The creator behind a session, or undefined for an ended one. */
function creator(session) {
  if (ended.has(session)) return undefined;
  if (session === SESSION) return CREATOR;
  if (!session?.startsWith('e2e-')) return undefined;
  const id = createHash('sha256').update(session).digest('hex').slice(0, 24);
  // `e2e-guest-…`: a guest (#1109), as Continue as guest makes one: named
  // Guest, with a placeholder address that is never shown.
  if (session.startsWith('e2e-guest-') && upgraded.has(session))
    return {
      ...CREATOR,
      id,
      name: '',
      email: upgraded.get(session),
      emailVerified: true,
      isAnonymous: false,
    };
  if (session.startsWith('e2e-guest-'))
    return {
      ...CREATOR,
      id,
      name: 'Guest',
      email: `${id}@anonymous.invalid`,
      emailVerified: false,
      isAnonymous: true,
    };
  // `e2e-domain-ok-…` and `e2e-domain-no-…`: an address at the team's test
  // domain (STAFF_EMAIL_DOMAINS in e2e/e2e.env), verified or not.
  if (session.startsWith('e2e-domain-'))
    return {
      ...CREATOR,
      id,
      email: `${id}@team.example`,
      emailVerified: session.startsWith('e2e-domain-ok-'),
    };
  return { ...CREATOR, id, email: `${id}@example.com` };
}

// The development environment's settings (Settings > Workspaces), with what
// each role may do as set up for team roles (#432, src/lib/permissions.ts
// ROLE_GRANTS; the app:* permissions are the app's own).
const SETTINGS = {
  billing: { onboarding: { mode: 'none' } },
  workspace: {
    mode: 'platform',
    roles: ['admin', 'editor', 'viewer'],
    defaultRole: 'viewer',
    autoCreateFirst: false,
    canCreateWorkspace: true,
    canInviteMembers: true,
    showSwitcher: true,
    maxWorkspaces: 20,
    maxWorkspacesPerUser: 5,
    maxWorkspaceUsers: 10,
    customPermissions: [
      { key: 'app:site:edit', label: 'Edit the site', group: 'Site' },
      { key: 'app:site:publish', label: 'Publish the site', group: 'Site' },
      {
        key: 'app:site:manage',
        label: 'Manage the address and taking the page down',
        group: 'Site',
      },
      {
        key: 'app:audience:view',
        label: 'See the inbox and subscribers',
        group: 'Audience',
      },
      {
        key: 'app:audience:manage',
        label: 'Export, email and send on subscribers',
        group: 'Audience',
      },
    ],
    permissions: {
      admin: [
        'workspace:settings:view',
        'workspace:settings:edit',
        'workspace:members:view',
        'workspace:members:invite',
        'workspace:members:remove',
        'workspace:members:role-change',
        'workspace:features:view',
        'workspace:features:edit',
        'workspace:billing:view',
        'workspace:billing:manage',
        'workspace:usage:view',
        'workspace:usage:record',
        'workspace:selling:view',
        'workspace:selling:manage',
        'app:site:edit',
        'app:site:publish',
        'app:site:manage',
        'app:audience:view',
        'app:audience:manage',
      ],
      editor: [
        'workspace:settings:view',
        'workspace:members:view',
        'workspace:features:view',
        'workspace:usage:view',
        'app:site:edit',
        'app:site:publish',
      ],
      viewer: [
        'workspace:settings:view',
        'workspace:members:view',
        'workspace:features:view',
      ],
    },
  },
};
const PERMISSIONS = SETTINGS.workspace.permissions;

/** Workspace id -> { workspace, roles: Map of user id -> role }. */
const workspaces = new Map();
/** Invitation id -> a pending invitation, as the invitee's list shows it. */
const invitations = new Map();
/** User id -> their notifications, newest first, as the SDK reads them. */
const inboxes = new Map();
const inboxOf = (user) => inboxes.get(user.id) ?? [];
const role = (id, user) => workspaces.get(id)?.roles.get(user.id);
const mine = (user) =>
  [...workspaces.values()]
    .filter(({ roles }) => roles.has(user.id))
    .map(({ workspace }) => workspace);

// The add-on that sells a site (#19), as set up in the development
// environment's billing.
const OFFER = {
  id: 'offer-site',
  slug: 'levuche-page',
  name: 'Levuche page',
  shape: 'lifetime',
  items: [{ itemSlug: 'site', itemKind: 'feature', quantityPerUnit: 1 }],
  maxPerSubject: 1,
  price: { currency: 'usd', amount: 900 },
};
// A site with several pages (#6): one add-on that grants both features, for
// a page not bought yet.
const PAGES_OFFER = {
  id: 'offer-pages',
  slug: 'levuche-pages',
  name: 'Levuche site with several pages',
  shape: 'lifetime',
  items: ['site', 'pages'].map((itemSlug) => ({
    itemSlug,
    itemKind: 'feature',
    quantityPerUnit: 1,
  })),
  maxPerSubject: 1,
  price: { currency: 'usd', amount: 2900 },
};
// More pages for a page that's bought already (#6), at the difference. It
// grants `pages` alone, and Buildbase would sell it to anyone: which of the
// two a site is offered is the app's to get right.
const MORE_PAGES_OFFER = {
  id: 'offer-more-pages',
  slug: 'levuche-more-pages',
  name: 'More pages for a Levuche page',
  shape: 'lifetime',
  items: [{ itemSlug: 'pages', itemKind: 'feature', quantityPerUnit: 1 }],
  maxPerSubject: 1,
  price: { currency: 'usd', amount: 2000 },
};
// The paid packs' add-ons (pack-growth and so on), each switching its
// pack-<name> feature on. The amount is a made-up test amount, not a price.
const PACK_OFFERS = ['growth', 'media', 'feeds', 'developer'].map((pack) => ({
  id: `offer-pack-${pack}`,
  slug: `pack-${pack}`,
  name: `${pack[0].toUpperCase()}${pack.slice(1)} pack`,
  shape: 'lifetime',
  items: [
    { itemSlug: `pack-${pack}`, itemKind: 'feature', quantityPerUnit: 1 },
  ],
  maxPerSubject: 1,
  price: { currency: 'usd', amount: 100 },
}));
// Hiding the "Get your own page" badge (#8): like the domain year, a
// time-boxed add-on, 365 days, at most two held, so a page can renew early.
// A made-up test amount, not the price.
const NO_BADGE_OFFER = {
  id: 'offer-no-badge',
  slug: 'no-badge',
  name: 'No badge',
  shape: 'one_time',
  validityDays: 365,
  items: [{ itemSlug: 'no-badge', itemKind: 'feature', quantityPerUnit: 1 }],
  maxPerSubject: 2,
  price: { currency: 'usd', amount: 100 },
};
// The own-domain year (#590): a time-boxed add-on, 365 days, at most two
// held, so a page can renew before its year ends. Made-up test amount.
const DOMAIN_OFFER = {
  id: 'offer-domain',
  slug: 'own-domain',
  name: 'Own domain',
  shape: 'one_time',
  validityDays: 365,
  items: [{ itemSlug: 'domain', itemKind: 'feature', quantityPerUnit: 1 }],
  maxPerSubject: 2,
  price: { currency: 'usd', amount: 1200 },
};
const ALL_OFFERS = [
  OFFER,
  PAGES_OFFER,
  MORE_PAGES_OFFER,
  ...PACK_OFFERS,
  DOMAIN_OFFER,
  NO_BADGE_OFFER,
];
/**
 * What each add-on costs in rupees, a hundred times its dollars: made-up
 * test amounts. No other currency has a price.
 */
const priceIn = (offer, currency) =>
  currency === 'usd'
    ? offer.price
    : currency === 'inr'
      ? { currency, amount: offer.price.amount * 100 }
      : null;
/** Workspace id -> the currency of its first payment, which it keeps. */
const paidIn = new Map();
/**
 * As Buildbase chooses: the workspace's own, else the one asked for, else
 * the first by letter, rupees here, so a call that names none is caught.
 */
const currencyFor = (id, asked) =>
  paidIn.get(id) ?? (asked ? asked.toLowerCase() : 'inr');
/** What tells an offer apart: the last feature it grants. */
const featureOf = (offer) => offer.items.at(-1).itemSlug;
const isPaid = (id, feature = 'site') =>
  workspaces.get(id)?.workspace.entitlement.features[feature] === true;
/** Workspace id -> the end of each domain year it holds, oldest first. */
const domainYears = new Map();
const DAY = 86_400_000;
/** `<feature>:<workspace id>` -> when it was paid, for a held row. */
const paidAt = new Map();
/** /e2e/paid's `pages` is the add-on for a new site, with the page in it. */
function pay(id, feature = 'site', daysAgo = 0) {
  if (feature === 'pages') grant(id, 'site', daysAgo);
  grant(id, feature, daysAgo);
}
function grant(id, feature, daysAgo = 0) {
  paidAt.set(`${feature}:${id}`, Date.now() - daysAgo * DAY);
  workspaces.get(id).workspace.entitlement.features[feature] = true;
  if (YEARLY.has(feature)) {
    // A second year starts when the first ends.
    const key = `${feature}:${id}`;
    const years = (domainYears.get(key) ?? []).filter((at) => at > Date.now());
    const from = years.length ? years[years.length - 1] : Date.now();
    domainYears.set(key, [...years, from + 365 * DAY]);
  }
}
// The add-ons bought a year at a time, up to two held (own domain, no badge).
const YEARLY = new Map([
  ['domain', DOMAIN_OFFER],
  ['no-badge', NO_BADGE_OFFER],
]);
const yearlyOffer = (id, feature) => {
  const offer = YEARLY.get(feature);
  const years = (domainYears.get(`${feature}:${id}`) ?? []).filter(
    (at) => at > Date.now()
  );
  const held = years.map((at, i) => ({
    id: `grant-${offer.slug}-${i}`,
    itemSlug: feature,
    itemKind: 'feature',
    quantity: 1,
    status: 'active',
    startsAt: new Date(at - 365 * DAY).toISOString(),
    expiresAt: new Date(at).toISOString(),
  }));
  return held.length >= 2
    ? { ...offer, held, purchasable: false, reason: 'max_per_subject_reached' }
    : { ...offer, held, purchasable: true };
};
const domainOffer = (id) => yearlyOffer(id, 'domain');
const offers = (id, asked) => {
  const currency = currencyFor(id, asked);
  return {
    currency,
    locked: paidIn.has(id),
    offers: offersOf(id).map((offer) => {
      const price = priceIn(offer, currency);
      return price
        ? { ...offer, price }
        : {
            ...offer,
            price,
            purchasable: false,
            reason: offer.reason ?? 'currency_unpriced',
          };
    }),
  };
};
const offersOf = (id) =>
  ALL_OFFERS.map((offer) =>
    YEARLY.has(featureOf(offer))
      ? yearlyOffer(id, featureOf(offer))
      : isPaid(id, featureOf(offer))
        ? {
            ...offer,
            held: [
              {
                id: `grant-${offer.slug}`,
                itemSlug: featureOf(offer),
                itemKind: 'feature',
                quantity: 1,
                status: 'active',
                startsAt: new Date(
                  paidAt.get(`${featureOf(offer)}:${id}`) ?? Date.now()
                ).toISOString(),
                purchaseId: `purchase-${offer.slug}`,
              },
            ],
            purchasable: false,
            reason: 'max_per_subject_reached',
          }
        : { ...offer, held: [], purchasable: true }
  );

const cors = {
  'Access-Control-Allow-Origin': 'http://localhost:3100',
  'Access-Control-Allow-Credentials': 'true',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
};

function send(res, status, body, type) {
  if (type) {
    // A file Buildbase answers, such as an invoice's PDF.
    res.writeHead(status, { ...cors, 'Content-Type': type });
    return res.end(body);
  }
  if (typeof body === 'string') {
    // Buildbase's plain-text answers, such as 401 Unauthorized.
    res.writeHead(status, { ...cors, 'Content-Type': 'text/plain' });
    return res.end(body);
  }
  res.writeHead(status, { ...cors, 'Content-Type': 'application/json' });
  res.end(body === undefined ? undefined : JSON.stringify(body));
}

async function readJson(req) {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

// Cloudflare's Analytics Engine SQL API (#461), which the app's page stats
// reader calls at CF_API_BASE (e2e/e2e.env): points the tests load through
// /e2e/stats, answered by the same stand-in the node tests use. A site in
// `statsDown` gets a 500, as when Cloudflare can't answer.
const ANALYTICS_TOKEN = 'e2e-analytics-token-not-a-real-one';
const ANALYTICS_ACCOUNT = 'e2e0'.repeat(8);
const statsPoints = [];
const statsDown = new Set();

const EXAMPLE_PICTURE =
  '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="#c9b8a8"/></svg>';

/** The video host of courses, under /mux (MUX_STAND_IN in e2e.env). */
const mux = standInMux({ base: 'http://localhost:3101/mux' });

async function readText(req) {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  return raw;
}

createServer(async (req, res) => {
  const path = new URL(req.url ?? '/', 'http://localhost').pathname;
  res.on('finish', () =>
    console.log(`[mock-buildbase] ${req.method} ${path} ${res.statusCode}`)
  );
  if (path.startsWith('/mux/') && (await mux.handle(req, res, path.slice(4))))
    return;
  if (req.method === 'OPTIONS') {
    // A wildcard isn't honoured on requests that carry credentials, so the
    // headers the browser asks about are allowed by name.
    const asked = req.headers['access-control-request-headers'];
    if (asked) res.setHeader('Access-Control-Allow-Headers', asked);
    return send(res, 204);
  }
  if (path === '/health') return send(res, 200, { status: 'ok' });
  // An example drawing's picture (NEXT_PUBLIC_EXAMPLE_PICTURES_ORIGIN in
  // e2e.env): a plain one for any name (#1507).
  if (req.method === 'GET' && path.startsWith('/examples/')) {
    res.writeHead(200, {
      'Content-Type': 'image/svg+xml',
      'Cache-Control': 'public, max-age=3600',
    });
    res.end(EXAMPLE_PICTURE);
    return;
  }

  if (req.method === 'POST' && path === '/api/v1/auth/request') {
    const { state = '', redirect, method } = await readJson(req);
    const hosted = new URL('/hosted', 'http://localhost:3101');
    hosted.search = new URLSearchParams({
      to: redirect?.success,
      state,
      // Straight on as a guest, with no tap (SDK 1.20, `method: 'guest'`).
      ...(method === 'guest' ? { method } : {}),
    }).toString();
    return send(res, 200, {
      success: true,
      data: { redirectUrl: hosted.href },
    });
  }
  if (req.method === 'GET' && path === '/hosted') {
    const { searchParams } = new URL(req.url, 'http://localhost');
    const back = new URL(searchParams.get('to') ?? 'http://localhost:3100/');
    back.searchParams.set(
      'code',
      searchParams.get('method') === 'guest'
        ? `${GUEST_SIGN_IN}${randomUUID().replaceAll('-', '')}`
        : CODE
    );
    back.searchParams.set('state', searchParams.get('state') ?? '');
    res.writeHead(302, { Location: back.href });
    return res.end();
  }
  if (req.method === 'POST' && path === '/api/v1/auth/token') {
    const { code } = await readJson(req);
    // Each guest is a new person, as on Buildbase.
    if (code?.startsWith(GUEST_SIGN_IN))
      return send(res, 200, {
        success: true,
        data: { sessionId: `e2e-guest-${code.slice(GUEST_SIGN_IN.length)}` },
      });
    return code === CODE
      ? send(res, 200, { success: true, data: { sessionId: SESSION } })
      : send(res, 400, { message: 'That sign-in code has expired' });
  }
  if (req.method === 'POST' && path === '/api/v1/server/emails/send') {
    if (req.headers.authorization !== `Bearer ${API_TOKEN}`)
      return send(res, 401, { message: 'Unauthorized' });
    const body = await readJson(req);
    if (!body.to?.email || !body.subject) return send(res, 400, {});
    const key = req.headers['idempotency-key'] ?? `none-${emails.size}`;
    const first = !emails.has(key);
    if (first) emails.set(key, body);
    return send(res, first ? 202 : 200, {
      id: String(emails.size).padStart(24, '0'),
      status: 'queued',
      replayed: !first,
    });
  }
  if (
    req.method === 'POST' &&
    path === `/client/v4/accounts/${ANALYTICS_ACCOUNT}/analytics_engine/sql`
  ) {
    if (req.headers.authorization !== `Bearer ${ANALYTICS_TOKEN}`)
      return send(res, 401, { success: false });
    const sql = await readText(req);
    if ([...statsDown].some((site) => sql.includes(`'${site}'`)))
      return send(res, 500, { success: false });
    try {
      return send(res, 200, runSql(statsPoints, sql));
    } catch (error) {
      console.error('[mock-buildbase] SQL', error);
      return send(res, 422, { success: false });
    }
  }
  // Cloudflare's GraphQL Analytics API, for the staff running cost view
  // (#549, src/lib/cloudflare-usage.ts): the same small month for every
  // query, by the dataset the query names.
  if (req.method === 'POST' && path === '/client/v4/graphql') {
    if (req.headers.authorization !== `Bearer ${ANALYTICS_TOKEN}`)
      return send(res, 401, { success: false });
    const { query = '' } = await readJson(req);
    const groups = {
      workersInvocationsAdaptive: [
        {
          sum: { requests: 12_000_000 },
          quantiles: { cpuTimeP50: 1000 },
          dimensions: { scriptName: 'levuche-sites' },
        },
      ],
      d1AnalyticsAdaptiveGroups: [{ sum: { rowsRead: 9000, rowsWritten: 90 } }],
      d1StorageAdaptiveGroups: [
        {
          max: { databaseSizeBytes: 4_000_000 },
          dimensions: { databaseId: 'e2e' },
        },
      ],
      r2StorageAdaptiveGroups: [
        {
          max: { payloadSize: 2_000_000_000, metadataSize: 0 },
          dimensions: { bucketName: 'levuche-files' },
        },
      ],
      r2OperationsAdaptiveGroups: [
        { sum: { requests: 40 }, dimensions: { actionType: 'GetObject' } },
      ],
    };
    const dataset = Object.keys(groups).find((name) => query.includes(name));
    if (!dataset)
      return send(res, 200, { data: null, errors: [{ message: 'unknown' }] });
    return send(res, 200, {
      data: { viewer: { accounts: [{ [dataset]: groups[dataset] }] } },
    });
  }
  if (req.method === 'POST' && path === '/e2e/stats') {
    const { points = [], down = [], up = [] } = await readJson(req);
    statsPoints.push(...points);
    for (const site of down) statsDown.add(site);
    for (const site of up) statsDown.delete(site);
    return send(res, 200, { success: true });
  }
  if (req.method === 'GET' && path === '/e2e/emails')
    return send(res, 200, [...emails.values()]);
  // The organization API's workspace read, with the org API key: the
  // billing webhook's creator email reads the owner's address here (#282).
  const orgWorkspace = path.match(/^\/api\/workspaces\/([0-9a-f]{24})$/);
  if (req.method === 'GET' && orgWorkspace) {
    if (req.headers.authorization !== `Bearer ${API_TOKEN}`)
      return send(res, 401, 'Unauthorized');
    const held = workspaces.get(orgWorkspace[1]);
    if (!held) return send(res, 404, {});
    const person = (one) => ({ _id: one.id, email: one.email, name: one.name });
    const { workspace, roles } = held;
    const owner = workspace.users.find((one) => one.id === workspace.createdBy);
    return send(res, 200, {
      ...workspace,
      createdBy: owner ? person(owner) : workspace.createdBy,
      users: workspace.users.map((one) => ({
        ...person(one),
        role: roles.get(one.id),
      })),
    });
  }
  if (req.method === 'POST' && path === '/e2e/paid') {
    const { workspaceId, feature = 'site', daysAgo } = await readJson(req);
    if (!workspaces.has(workspaceId)) return send(res, 404, {});
    pay(workspaceId, feature, daysAgo);
    return send(res, 200, { success: true });
  }
  if (req.method === 'POST' && path === '/e2e/domain-ended') {
    // Every domain year the page holds ends now (#590).
    const { workspaceId } = await readJson(req);
    if (!workspaces.has(workspaceId)) return send(res, 404, {});
    domainYears.delete(`domain:${workspaceId}`);
    delete workspaces.get(workspaceId).workspace.entitlement.features.domain;
    return send(res, 200, { success: true });
  }
  if (req.method === 'POST' && path === '/e2e/unpaid') {
    const { workspaceId, feature = 'site' } = await readJson(req);
    const entitlement = workspaces.get(workspaceId)?.workspace.entitlement;
    if (!entitlement) return send(res, 404, {});
    delete entitlement.features[feature];
    return send(res, 200, { success: true });
  }
  if (req.method === 'GET' && /^\/api\/v1\/public\/[^/]+\/add-ons$/.test(path))
    return send(res, 200, {
      addOns: ALL_OFFERS.map(({ id, slug, name, shape, items }) => ({
        id,
        slug,
        name,
        shape,
        payerType: 'workspace',
        items: items.map((item) => ({ ...item, mode: 'add' })),
        pricingVariants: [],
      })),
    });
  if (req.method === 'POST' && path === '/e2e/entitlement') {
    const { workspaceId, known = true } = await readJson(req);
    const entitlement = workspaces.get(workspaceId)?.workspace.entitlement;
    if (!entitlement) return send(res, 404, {});
    if (known) entitlement.standing = 'none';
    else delete entitlement.standing;
    return send(res, 200, { success: true });
  }
  if (req.method === 'GET' && path === '/checkout') {
    // Stripe's checkout page, as far as the tests need it.
    const { searchParams } = new URL(req.url, 'http://localhost');
    const done = new URL('/checkout/done', 'http://localhost:3101');
    done.search = searchParams.toString();
    const cancel = searchParams.get('cancel') ?? '';
    const offer = ALL_OFFERS.find(
      (one) => one.slug === searchParams.get('offer')
    );
    const rupees = searchParams.get('currency') === 'inr';
    const asked = offer && priceIn(offer, rupees ? 'inr' : 'usd').amount;
    const amount = `${rupees ? '₹' : '$'}${((asked ?? 0) / 100).toFixed(2)}`;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(
      `<!doctype html><html lang="en"><title>Test checkout</title><main><h1>Pay ${amount}</h1>` +
        `<form method="post" action="${done.href.replace(/&/g, '&amp;')}"><button>Pay</button></form>` +
        `<a href="${cancel.replace(/&/g, '&amp;')}">Cancel</a></main></html>`
    );
  }
  if (req.method === 'POST' && path === '/checkout/done') {
    const { searchParams } = new URL(req.url, 'http://localhost');
    const workspaceId = searchParams.get('workspace') ?? '';
    const bought = ALL_OFFERS.find(
      (one) => one.slug === searchParams.get('offer')
    );
    if (workspaces.has(workspaceId) && bought) {
      for (const { itemSlug } of bought.items) grant(workspaceId, itemSlug);
      if (!paidIn.has(workspaceId))
        paidIn.set(workspaceId, searchParams.get('currency') ?? 'usd');
    }
    res.writeHead(303, { Location: searchParams.get('success') ?? '/' });
    return res.end();
  }
  if (req.method === 'GET' && path === '/item-checkout') {
    // Stripe's page for a guest's item checkout, as far as the tests need it.
    const { searchParams } = new URL(req.url, 'http://localhost');
    const orderId = searchParams.get('order') ?? '';
    const shown = selling.checkoutPage(orderId);
    if (!shown) return send(res, 404, { message: 'No open checkout' });
    const done = new URL('/item-checkout/done', 'http://localhost:3101');
    done.searchParams.set('order', orderId);
    const cancel = new URL(done);
    cancel.searchParams.set('cancel', '1');
    const total = `${(shown.total / 100).toFixed(2)} ${shown.currency.toUpperCase()}`;
    const escape = (text) =>
      text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(
      `<!doctype html><html lang="en"><title>Test checkout</title><main>` +
        `<h1>Pay ${escape(total)}</h1><p>${escape(shown.title)}</p>` +
        `<form method="post" action="${escape(done.href)}"><button>Pay</button></form>` +
        `<form method="post" action="${escape(cancel.href)}"><button>Cancel</button></form>` +
        `</main></html>`
    );
  }
  if (req.method === 'POST' && path === '/item-checkout/done') {
    const { searchParams } = new URL(req.url, 'http://localhost');
    const back = selling.finishCheckout(
      searchParams.get('order') ?? '',
      searchParams.get('cancel') !== '1'
    );
    if (!back) return send(res, 404, { message: 'No open checkout' });
    res.writeHead(303, { Location: back });
    return res.end();
  }
  if (req.method === 'POST' && path === '/e2e/members') {
    const { workspaceId, session, role: given } = await readJson(req);
    const user = creator(session);
    if (!user || !workspaces.has(workspaceId)) return send(res, 404, {});
    const held = workspaces.get(workspaceId);
    held.roles.set(user.id, given);
    // Listed among the workspace's users too, as Buildbase lists members,
    // so the app can name them (#437).
    if (!held.workspace.users.some((one) => one.id === user.id))
      held.workspace.users.push(user);
    return send(res, 200, { success: true });
  }
  if (req.method === 'DELETE' && path === '/e2e/members') {
    const { workspaceId, session } = await readJson(req);
    const user = creator(session);
    if (!user || !workspaces.has(workspaceId)) return send(res, 404, {});
    unlist(workspaces.get(workspaceId), user.id);
    return send(res, 200, { success: true });
  }
  if (req.method === 'POST' && path === '/e2e/notifications') {
    const { session, items } = await readJson(req);
    const user = creator(session);
    if (!user) return send(res, 404, {});
    const added = items.map((item) => ({
      id: randomBytes(12).toString('hex'),
      workspaceId: null,
      event: 'e2e',
      source: 'system',
      title: 'A notification',
      body: '',
      url: item.link ?? null,
      link: null,
      icon: null,
      createdAt: new Date().toISOString(),
      seenAt: null,
      readAt: null,
      readVia: null,
      archivedAt: null,
      ...item,
      channels: {
        email: { status: 'none', openedAt: null, clickedAt: null },
        push: { status: 'none', clickedAt: null },
        ...item.channels,
      },
    }));
    inboxes.set(user.id, [...added, ...inboxOf(user)]);
    return send(res, 200, { ids: added.map(({ id }) => id) });
  }
  if (req.method === 'POST' && path === '/e2e/invitation') {
    const { workspaceId, session, role: given } = await readJson(req);
    const user = creator(session);
    const site = workspaces.get(workspaceId);
    if (!user || !site) return send(res, 404, {});
    const id = `inv-${invitations.size + 1}`;
    invitations.set(id, {
      _id: id,
      workspace: {
        _id: site.workspace._id,
        name: site.workspace.name,
        image: site.workspace.image,
      },
      email: user.email,
      role: given,
      status: 'invited',
      invitedAt: new Date().toISOString(),
      invitedBy: { _id: CREATOR.id, name: CREATOR.name, email: CREATOR.email },
      validTill: new Date(Date.now() + 7 * 864e5).toISOString(),
    });
    return send(res, 200, { success: true, id });
  }

  const user = creator(req.headers['x-session-id']);
  const member = (workspaceId) => {
    if (!user) return { status: 401, body: { message: 'Session expired' } };
    const given = role(workspaceId, user);
    if (!given || !PERMISSIONS[given].includes('workspace:selling:view'))
      return { status: 403, body: { message: 'Not allowed' } };
    return undefined;
  };
  /**
   * As `member`, for a change (a receipt sent again #1553, the seller's
   * details #1554): Buildbase checks workspace:selling:manage.
   */
  const manager = (workspaceId) => {
    if (!user) return { status: 401, body: { message: 'Session expired' } };
    const given = role(workspaceId, user);
    if (!given || !PERMISSIONS[given].includes('workspace:selling:manage'))
      return { status: 403, body: { message: 'Not allowed' } };
    return undefined;
  };
  // A page owner's affiliate programs and their fans (app#1022).
  const shared = await affiliates.route(req.method, path, {
    body: () => readJson(req),
    member,
    user,
    query: new URL(req.url, 'http://localhost').searchParams,
  });
  if (shared) return send(res, shared.status, shared.body);
  const sold = await selling.route(req.method, path, {
    headers: req.headers,
    query: new URL(req.url, 'http://localhost').searchParams,
    body: () => readJson(req),
    member,
    manager,
  });
  if (sold) {
    for (const [name, value] of Object.entries(sold.headers ?? {}))
      res.setHeader(name, value);
    return send(res, sold.status, sold.body, sold.type);
  }
  if (
    req.method === 'GET' &&
    /^\/api\/v1\/public\/(?!workspaces\/)[\w-]+\/settings$/.test(path)
  ) {
    return send(res, 200, SETTINGS);
  }
  // A guest adds an email (#1111). taken@example.com has an account
  // already; an address at throwaway.example is disposable. Any other
  // address gets GUEST_CODE, which makes the guest an account.
  if (req.method === 'POST' && path.endsWith('/guest/upgrade')) {
    const session = req.headers['x-session-id'];
    if (!user) return send(res, 401, { message: 'Session expired' });
    if (!user.isAnonymous)
      return send(res, 409, { code: 'not_a_guest', message: 'Not a guest' });
    const { email = '' } = await readJson(req);
    if (email === 'taken@example.com')
      return send(res, 409, {
        code: 'email_unavailable',
        message: 'That email belongs to an account',
      });
    if (email.endsWith('@throwaway.example'))
      return send(res, 400, {
        code: 'disposable_email',
        message: 'Disposable address',
      });
    upgradeSent.set(session, email);
    return send(res, 200, { retryAfter: 30 });
  }
  if (req.method === 'POST' && path.endsWith('/guest/upgrade/confirm')) {
    const session = req.headers['x-session-id'];
    if (!user) return send(res, 401, { message: 'Session expired' });
    const { code } = await readJson(req);
    if (!upgradeSent.has(session) || code === GUEST_CODE_EXPIRED)
      return send(res, 410, { code: 'code_expired', message: 'Expired' });
    if (code !== GUEST_CODE)
      return send(res, 400, { code: 'invalid_code', message: 'Wrong code' });
    upgraded.set(session, upgradeSent.get(session));
    upgradeSent.delete(session);
    return send(res, 200, creator(session));
  }
  if (req.method === 'GET' && path.endsWith('/profile')) {
    return user
      ? send(res, 200, user)
      : send(res, 401, { message: 'Session expired' });
  }
  if (req.method === 'POST' && path.endsWith('/logout')) {
    // The shared test session stays, so other tests can keep using it.
    const session = req.headers['x-session-id'];
    if (session && session !== SESSION) ended.add(session);
    return send(res, 200, { success: true });
  }

  const [, billingId, billing] =
    path.match(/\/workspaces\/([0-9a-f]{24})\/billing\/(offers|checkout)$/) ??
    [];
  if (billingId) {
    if (!user) return send(res, 401, { message: 'Session expired' });
    const given = role(billingId, user);
    if (!given) return send(res, 403, { message: 'Not a member' });
    if (billing === 'offers' && req.method === 'GET')
      return send(
        res,
        200,
        offers(
          billingId,
          new URL(req.url, 'http://localhost').searchParams.get('currency')
        )
      );
    if (billing === 'checkout' && req.method === 'POST') {
      if (!PERMISSIONS[given].includes('workspace:billing:manage'))
        return send(res, 403, { message: 'Not allowed' });
      const { offerSlug, currency, successUrl, cancelUrl } =
        await readJson(req);
      const offer = ALL_OFFERS.find((one) => one.slug === offerSlug);
      const full =
        offer && YEARLY.has(featureOf(offer))
          ? !yearlyOffer(billingId, featureOf(offer)).purchasable
          : isPaid(billingId, featureOf(offer));
      if (!offer || full)
        return send(res, 409, { reason: 'max_per_subject_reached' });
      const paysIn = currencyFor(billingId, currency);
      if (currency && currency.toLowerCase() !== paysIn)
        return send(res, 400, { code: 'SUBSCRIPTION_CURRENCY_MISMATCH' });
      if (!priceIn(offer, paysIn))
        return send(res, 400, { reason: 'currency_unpriced' });
      const page = new URL('/checkout', 'http://localhost:3101');
      page.search = new URLSearchParams({
        workspace: billingId,
        offer: offer.slug,
        currency: paysIn,
        success: successUrl,
        cancel: cancelUrl,
      }).toString();
      return send(res, 200, {
        kind: 'checkout',
        sessionId: `cs_test_${billingId}`,
        url: page.href,
      });
    }
    return send(res, 404, { message: 'Not in the test server' });
  }

  // The invitations waiting for the signed-in person (#435), and accepting
  // or declining one. Accepting adds them with the role they were given.
  if (
    req.method === 'GET' &&
    path.endsWith('/invitations') &&
    !path.includes('/workspaces/')
  ) {
    if (!user) return send(res, 401, { message: 'Session expired' });
    return send(
      res,
      200,
      [...invitations.values()].filter(
        (one) => one.email === user.email && one.status === 'invited'
      )
    );
  }
  const [, invitationId, answer] =
    path.match(/\/invitations\/([\w-]+)\/(accept|reject)$/) ?? [];
  if (req.method === 'PATCH' && invitationId) {
    if (!user) return send(res, 401, { message: 'Session expired' });
    const invitation = invitations.get(invitationId);
    if (
      !invitation ||
      invitation.email !== user.email ||
      invitation.status !== 'invited'
    )
      return send(res, 404, { message: 'No such invitation' });
    if (answer === 'reject') {
      invitation.status = 'rejected';
      return send(res, 200, { success: true });
    }
    invitation.status = 'accepted';
    const joined = workspaces.get(invitation.workspace._id);
    joined.roles.set(user.id, invitation.role);
    if (!joined.workspace.users.some((one) => one.id === user.id))
      joined.workspace.users.push(user);
    return send(res, 200, { workspace: joined.workspace });
  }

  // Leaving: a member removes themselves (#434, #441). The owner can't.
  const [, leftId, leaverId] =
    path.match(/\/workspaces\/([0-9a-f]{24})\/users\/([^/]+)$/) ?? [];
  if (req.method === 'DELETE' && leftId) {
    if (!user) return send(res, 401, { message: 'Session expired' });
    const site = workspaces.get(leftId);
    if (!site || !role(leftId, user))
      return send(res, 403, { message: 'Not a member' });
    if (leaverId !== user.id) return send(res, 403, { message: 'Not allowed' });
    if (site.workspace.createdBy === user.id)
      return send(res, 409, {
        code: 'WORKSPACE_OWNER_CANNOT_LEAVE',
        message: 'The owner cannot leave',
      });
    unlist(site, user.id);
    return send(res, 200, { userId: user.id, workspace: site.workspace });
  }

  const inbox = path.match(
    /\/notifications(?:\/(unread-count|read-all|seen)|\/([0-9a-f]{24})\/(read|unread|archive))?$/
  );
  if (inbox) {
    if (!user) return send(res, 401, { message: 'Session expired' });
    const [, whole, itemId, change] = inbox;
    const query = new URL(req.url, 'http://localhost').searchParams;
    const items = inboxOf(user).filter((item) => !item.archivedAt);
    const now = new Date().toISOString();
    if (whole === 'unread-count')
      return send(res, 200, {
        unread: items.filter((item) => !item.readAt).length,
        unseen: items.filter((item) => !item.readAt && !item.seenAt).length,
      });
    if (whole) {
      for (const item of items) {
        item.seenAt ??= now;
        if (whole === 'read-all') item.readAt ??= now;
      }
      return send(res, 200, { success: true });
    }
    if (itemId) {
      const item = inboxOf(user).find(({ id }) => id === itemId);
      if (!item) return send(res, 404, { message: 'Not found' });
      if (change === 'read') item.readAt ??= now;
      if (change === 'unread') item.readAt = null;
      if (change === 'archive')
        item.archivedAt = req.method === 'DELETE' ? null : now;
      return send(res, 200, item);
    }
    const page = Number(query.get('page') ?? 1);
    const limit = Number(query.get('limit') ?? 20);
    return send(res, 200, {
      notifications: items.slice((page - 1) * limit, page * limit),
      page,
      limit,
      total: items.length,
      hasNextPage: page * limit < items.length,
    });
  }

  // One notice to a teammate, or with no userId to the whole team, as a
  // signed-in member. The words are kept as sent, link and all.
  const notice = path.match(
    /\/workspaces\/([0-9a-f]{24})\/notifications\/send$/
  );
  if (notice && req.method === 'POST') {
    if (!user) return send(res, 401, { message: 'Session expired' });
    const [, on] = notice;
    if (!role(on, user)) return send(res, 403, { message: 'Not a member' });
    const { event, userId, data = {} } = await readJson(req);
    const team = [...workspaces.get(on).roles.keys()];
    if (userId && !team.includes(userId))
      return send(res, 404, { message: 'Not a member' });
    const told = userId ? [userId] : team;
    for (const each of told)
      inboxes.set(each, [
        {
          id: randomBytes(12).toString('hex'),
          workspaceId: on,
          event,
          source: 'custom',
          title: data.title ?? event,
          body: data.message ?? '',
          url: data.url ?? null,
          link: data.url ?? null,
          icon: null,
          createdAt: new Date().toISOString(),
          seenAt: null,
          readAt: null,
          readVia: null,
          archivedAt: null,
          channels: {
            email: { status: 'sent', openedAt: null, clickedAt: null },
            push: { status: 'sent', clickedAt: null },
          },
        },
        ...(inboxes.get(each) ?? []),
      ]);
    return send(res, 200, {
      sent: true,
      channels: { email: true, push: true },
      notifiedCount: told.length,
    });
  }

  const [, id, rest = ''] =
    path.match(/\/workspaces(?:\/([0-9a-f]{24}))?(\/permissions\/me)?$/) ?? [];
  if (path.endsWith('/workspaces') || id) {
    if (!user) return send(res, 401, { message: 'Session expired' });
    if (!id && req.method === 'GET') return send(res, 200, mine(user));
    if (!id && req.method === 'POST') {
      const { name } = await readJson(req);
      if (mine(user).some((w) => w.name === name))
        return send(res, 409, { message: 'You already have that name' });
      const _id = randomBytes(12).toString('hex');
      const workspace = {
        _id,
        workspaceId: _id,
        name,
        users: [user],
        roles: SETTINGS.workspace.roles,
        createdBy: user.id,
        features: {},
        // As Buildbase composes it for a workspace with no plan: `standing`
        // says the answer is known, so features it doesn't name are locked
        // when read with strictAbsent (section packs, #196).
        entitlement: { planSlug: null, standing: 'none', features: {} },
      };
      workspaces.set(_id, { workspace, roles: new Map([[user.id, 'admin']]) });
      return send(res, 200, workspace);
    }
    const given = role(id, user);
    if (!given) return send(res, 403, { message: 'Not a member' });
    if (rest && req.method === 'GET') {
      const isOwner = workspaces.get(id).workspace.createdBy === user.id;
      return send(res, 200, {
        success: true,
        data: { role: given, isOwner, permissions: PERMISSIONS[given] },
      });
    }
    if (req.method === 'GET')
      return send(res, 200, workspaces.get(id).workspace);
    if (req.method === 'DELETE' && given === 'admin') {
      workspaces.delete(id);
      return send(res, 200, { deleted: true });
    }
    return send(res, 403, { message: 'Not allowed' });
  }

  send(res, 404, { message: 'Not in the test server' });
}).listen(3101);
