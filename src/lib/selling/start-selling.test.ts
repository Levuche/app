// Start selling (#187): the checklist's steps and the step to do now, the
// reads behind them, and Agree and continue, which records one consents
// row for the text shown and refuses anything that moved since. Every
// version, hash and rule here is MADE UP. Run with `npm test`.
import '../../test/load-ui.ts';
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { StartFacts, StartSelling } from './start-selling.ts';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import type { SellerTermsVersion } from './decisions.ts';
import type { StartSellingSources } from './start-selling.ts';
import { migratedD1 } from '../../test/d1.ts';

const { AgentRefused } = await import('./records.ts');
const { agreeOnStartSelling } = await import('./start-agree.ts');
const { buildbaseStartSelling, startSellingSteps, startStepWords } =
  await import('./start-selling.ts');
const { readSeller } = await import('../selling.ts');

const NOTHING: StartFacts = {
  paid: false,
  termsAgreed: false,
  canSell: false,
  contact: false,
  policies: { terms: false, refund: false, privacy: false },
  products: 0,
};
const ALL: StartFacts = {
  paid: true,
  termsAgreed: true,
  canSell: true,
  contact: true,
  policies: { terms: true, refund: true, privacy: true },
  products: 1,
};

test('the steps come in order, buying the page first', () => {
  const none = startSellingSteps(NOTHING);
  assert.deepEqual(
    none.steps.map((one) => one.step),
    [
      'buyPage',
      'sellerTerms',
      'payments',
      'contact',
      'policies',
      'firstProduct',
    ]
  );
  assert.equal(none.current, 'buyPage');
  assert.ok(none.steps.every((one) => !one.done));
  assert.equal(
    startSellingSteps({ ...NOTHING, paid: true }).current,
    'sellerTerms'
  );
  assert.equal(
    startSellingSteps({ ...NOTHING, paid: true, termsAgreed: true }).current,
    'payments'
  );
  // Policies written early are ticked, but payments is still the one to do.
  const early = startSellingSteps({
    ...NOTHING,
    paid: true,
    termsAgreed: true,
    policies: ALL.policies,
  });
  assert.equal(early.current, 'payments');
  assert.equal(early.steps.find((one) => one.step === 'policies')?.done, true);
  // Publish refuses a page that sells with no email buyers can write to, so
  // it isn't ready until there's one (#1516).
  assert.equal(
    startSellingSteps({ ...ALL, contact: false }).current,
    'contact'
  );
  // Two of three policies isn't the step done.
  assert.equal(
    startSellingSteps({
      ...ALL,
      policies: { terms: true, refund: false, privacy: true },
    }).current,
    'policies'
  );
  assert.equal(
    startSellingSteps({ ...ALL, products: 0 }).current,
    'firstProduct'
  );
  assert.equal(startSellingSteps(ALL).current, null);
});

test('a seller who sold before and is stopped says why', () => {
  const read = (seller: Record<string, unknown>) => readSeller({ seller });
  const off = { canSell: false };
  // Paused by the team, however Buildbase says it.
  assert.equal(read({ status: 'paused', abilities: off })?.stopped, 'team');
  assert.equal(
    read({
      status: 'restricted',
      abilities: off,
      pausedByOrg: { at: '2026-01-03T00:00:00.000Z' },
    })?.stopped,
    'team'
  );
  // Its account needs something, or closed, after it had sold.
  const sold = { firstActiveAt: '2026-01-02T00:00:00.000Z' };
  for (const status of ['restricted', 'closed'])
    assert.equal(read({ status, abilities: off, ...sold })?.stopped, 'account');
  // Never set up yet, or selling now: nothing stopped it.
  assert.equal(
    read({ status: 'onboarding', abilities: off, firstActiveAt: null })
      ?.stopped,
    undefined
  );
  assert.equal(
    read({ status: 'active', abilities: { canSell: true }, ...sold })?.stopped,
    undefined
  );
});

test("the team's pause isn't a step for the creator", () => {
  const paused = { ...ALL, canSell: false, stopped: 'team' as const };
  assert.equal(startSellingSteps(paused).current, null);
  // An account that needs something is: payments is where it's fixed.
  assert.equal(
    startSellingSteps({ ...paused, stopped: 'account' }).current,
    'payments'
  );
});

test('who sells comes before payments while Buildbase asks for it (#1554)', () => {
  const asks = { ...NOTHING, needsDetails: true };
  assert.deepEqual(
    startSellingSteps(asks).steps.map((one) => one.step),
    [
      'buyPage',
      'sellerTerms',
      'contact',
      'payments',
      'policies',
      'firstProduct',
    ]
  );
  assert.equal(
    startSellingSteps({ ...asks, paid: true, termsAgreed: true }).current,
    'contact'
  );
  // The email alone isn't the step then: the legal name is asked too.
  assert.equal(
    startSellingSteps({ ...asks, paid: true, termsAgreed: true, contact: true })
      .current,
    'contact'
  );
  assert.equal(
    startSellingSteps({
      ...asks,
      paid: true,
      termsAgreed: true,
      contact: true,
      whoSells: true,
    }).current,
    'payments'
  );
  // Who sells already, and on sale, but never asked: asked once here,
  // and nothing else moves back.
  const selling = startSellingSteps({ ...ALL, needsDetails: true });
  assert.equal(selling.current, 'contact');
  assert.ok(
    selling.steps
      .filter((one) => one.step !== 'contact')
      .every((one) => one.done)
  );
  assert.equal(
    startSellingSteps({ ...ALL, needsDetails: true, whoSells: true }).current,
    null
  );
  // An older Buildbase asks nothing: the steps are as before, and a legal
  // name isn't needed.
  assert.equal(startSellingSteps({ ...ALL, whoSells: false }).current, null);
  assert.equal(startStepWords('contact', true), 'whoSells');
  assert.equal(startStepWords('contact', false), 'contact');
  assert.equal(startStepWords('payments', true), 'payments');
});

test("Buildbase's seller, fee and products are read as the creator, once each", async () => {
  const asked: string[] = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    asked.push(url);
    assert.equal(
      (init.headers as Record<string, string>)['x-session-id'],
      'session-1'
    );
    if (url.endsWith('/selling'))
      return Response.json({
        seller: {
          _id: 'seller-1',
          status: 'active',
          abilities: { canSell: true },
        },
        selling: { feeRule: { percentBps: 400 } },
      });
    return Response.json({
      counts: { published: 1, unlisted: 2, draft: 5 },
      docs: [],
    });
  }) as unknown as typeof fetch;
  const read = buildbaseStartSelling({
    serverUrl: 'https://bb.example/',
    sessionId: 'session-1',
    fetchFn,
  });
  assert.deepEqual(await read.seller('w1'), {
    canSell: true,
    payoutsPaused: false,
    id: 'seller-1',
  });
  assert.equal((await read.feeRule('w1'))?.percentBps, 400);
  // An older Buildbase sends no needsSellerDetails: never asked (#1554).
  assert.equal(await read.needsDetails?.('w1'), false);
  assert.equal(await read.products('w1'), 3);
  assert.deepEqual(asked, [
    'https://bb.example/api/v1/public/workspaces/w1/selling',
    'https://bb.example/api/v1/public/workspaces/w1/items?limit=1',
  ]);
  // Nor a yearly limit on the fee: none is shown.
  assert.deepEqual(await read.feeYear?.('w1'), { limit: null, year: null });
  const refused = buildbaseStartSelling({
    serverUrl: 'https://bb.example',
    sessionId: 'session-1',
    fetchFn: (async () =>
      new Response('Unauthorized', { status: 401 })) as unknown as typeof fetch,
  });
  await assert.rejects(refused.products('w1'));
  await assert.rejects(
    buildbaseStartSelling({
      serverUrl: 'https://bb.example',
      sessionId: null,
    }).seller('w1')
  );
});

test('the yearly limit and the page’s year come with the seller, in one read', async () => {
  let reads = 0;
  const year = {
    currency: 'usd',
    limit: 7000,
    paid: 1234,
    startsAt: '2027-02-03T10:00:00.000Z',
    endsAt: '2028-02-03T10:00:00.000Z',
  };
  const read = buildbaseStartSelling({
    serverUrl: 'https://bb.example',
    sessionId: 'session-1',
    fetchFn: (async () => {
      reads += 1;
      return Response.json({
        seller: { feeYear: year },
        selling: { feeYearlyLimit: { currency: 'usd', amount: 7000 } },
      });
    }) as unknown as typeof fetch,
  });
  assert.deepEqual(await read.feeYear?.('w1'), {
    limit: { currency: 'usd', amount: 7000 },
    year,
  });
  await read.feeRule('w1');
  assert.equal(reads, 1);
});

const HASH = 'a'.repeat(64);
const FEE = { rule: null, hash: 'b'.repeat(64), text: '{}' };
const READY: StartSelling = {
  ...startSellingSteps({ ...NOTHING, paid: true }),
  open: true,
  facts: { ...NOTHING, paid: true },
  terms: { state: 'ready', version: 't-1', textHash: HASH, body: 'Terms.' },
  fee: FEE,
  feeYear: { limit: null, year: null },
};
const PERSON = { userId: 'u1', via: 'dashboard' } as const;
const GIVEN = {
  ticked: true,
  version: 't-1',
  textHash: HASH,
  feeRuleHash: FEE.hash,
};

async function agree(
  given = GIVEN,
  now: StartSelling | null = READY,
  actor: { userId: string; via: string } = PERSON,
  archive = true
) {
  const rows: unknown[] = [];
  const kept: unknown[] = [];
  let holders = 0;
  const outcome = await agreeOnStartSelling({
    actor: actor as typeof PERSON,
    given,
    load: async () => now,
    country: 'GB',
    record: async (row) => {
      rows.push(row);
      return 'row-1';
    },
    holder: async () => {
      holders += 1;
    },
    keep: async (entries) => {
      kept.push(...entries);
      return archive;
    },
  });
  return { outcome, rows, holders, kept };
}

test('agreeing writes one row with the text shown, and the holder', async () => {
  const { outcome, rows, holders } = await agree();
  assert.equal(outcome, 'agreed');
  assert.deepEqual(rows, [
    {
      kind: 'seller-terms',
      version: 't-1',
      textHash: HASH,
      country: 'GB',
      fee: { hash: FEE.hash, rule: FEE.text },
    },
  ]);
  assert.equal(holders, 1);
});

test('the terms shown and the fee rule are kept in the archive first (#1550)', async () => {
  const { kept } = await agree();
  assert.deepEqual(kept, [
    {
      kind: 'legal',
      slug: 'seller-terms',
      version: 't-1',
      text: 'Terms.',
      hash: HASH,
    },
    {
      kind: 'fee-rule',
      slug: 'fee-rule',
      version: FEE.hash,
      text: FEE.text,
      hash: FEE.hash,
    },
  ]);
  // The archive can't keep them: nothing is agreed, nobody becomes holder.
  const refused = await agree(GIVEN, READY, PERSON, false);
  assert.equal(refused.outcome, 'failed');
  assert.deepEqual(refused.rows, []);
  assert.equal(refused.holders, 0);
});

test('nothing is recorded unless everything shown still holds', async () => {
  const cases: [string, Parameters<typeof agree>][] = [
    ['unticked', [{ ...GIVEN, ticked: false }]],
    ['changed', [{ ...GIVEN, version: 't-0' }]],
    ['changed', [{ ...GIVEN, textHash: 'c'.repeat(64) }]],
    ['changed', [{ ...GIVEN, feeRuleHash: '' }]],
    ['changed', [GIVEN, null]],
    ['changed', [GIVEN, { ...READY, open: false }]],
    ['changed', [GIVEN, { ...READY, facts: NOTHING }]],
    [
      'changed',
      [
        GIVEN,
        {
          ...READY,
          terms: { state: 'text-changed', version: 't-1', textHash: HASH },
        },
      ],
    ],
    // The fee shown with the terms couldn't be read: nothing to agree to.
    [
      'failed',
      [
        { ...GIVEN, feeRuleHash: '' },
        { ...READY, fee: null },
      ],
    ],
    // Already agreed (a second press): no second row.
    [
      'agreed',
      [GIVEN, { ...READY, facts: { ...READY.facts, termsAgreed: true } }],
    ],
  ];
  for (const [want, args] of cases) {
    const { outcome, rows, holders } = await agree(...args);
    assert.equal(outcome, want, JSON.stringify(args));
    assert.equal(rows.length, 0);
    assert.equal(holders, 0);
  }
});

test('an agent is refused before anything is read', async () => {
  await assert.rejects(
    agree(GIVEN, READY, { userId: 'u1', via: 'agent' }),
    (error: unknown) => error instanceof AgentRefused
  );
});

// loadStartSelling against a local D1, with Buildbase's answers made up.
const { siteStore } = await import('../db.ts');
const { sellingRecords } = await import('./records.ts');
const { loadStartSelling } = await import('./start-selling.ts');

const dir = mkdtempSync(join(tmpdir(), 'levuche-start-selling-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = proxy.env.DB;
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

const TERMS = 'Made-up Seller terms.';
const TERMS_HASH = createHash('sha256').update(TERMS).digest('hex');
const VERSIONS: SellerTermsVersion[] = [
  {
    version: 't-1',
    effectiveAt: '2026-01-01T00:00:00.000Z',
    announcedAt: '2026-01-01T00:00:00.000Z',
    textHash: TERMS_HASH,
    changes: ['seller-terms'],
  },
];
const doc = (body: string) =>
  `---\nversion: t-1\neffective: 2026-01-01\n---\n\n${body}\n`;

function sources(over: Partial<StartSellingSources> = {}): StartSellingSources {
  return {
    seller: async () => null,
    feeRule: async () => ({ percentBps: 400 }),
    products: async () => 0,
    termsVersions: () => VERSIONS,
    termsDoc: async () => doc(TERMS),
    ...over,
  };
}

test('Start selling reads the page, fails closed and tells staff of changed text', async () => {
  const workspaceId = 'c'.repeat(24);
  assert.ok(await siteStore(db, { workspaceId }).create('startselling'));
  const site = await siteStore(db, { workspaceId }).current();
  assert.ok(site);
  const page = {
    id: site.id,
    sellingAllowed: true,
    sellingHolder: null as string | null,
  };
  const load = (over: Partial<Parameters<typeof loadStartSelling>[0]> = {}) =>
    loadStartSelling({
      db,
      workspaceId,
      site: page,
      paid: true,
      members: new Set(['u1']),
      legal: null,
      written: [],
      env: { SELLING: 'on' },
      sources: sources(),
      now: new Date('2026-06-01T00:00:00.000Z'),
      ...over,
    });

  const first = await load();
  assert.ok(first);
  assert.equal(first.current, 'sellerTerms');
  assert.equal(first.terms?.state, 'ready');
  assert.equal(first.terms?.textHash, TERMS_HASH);
  assert.ok(first.fee?.hash.match(/^[0-9a-f]{64}$/));

  // The fee can't be read: the terms still show, the example doesn't.
  const noFee = await load({
    sources: sources({
      feeRule: async () => {
        throw new Error('down');
      },
    }),
  });
  assert.equal(noFee?.fee, null);
  assert.equal(noFee?.terms?.state, 'ready');

  // The text changed under t-1: nothing to agree to, and staff are told.
  const told: unknown[] = [];
  const changed = await load({
    sources: sources({ termsDoc: async () => doc('Other words.') }),
    onTermsChanged: (terms) => {
      told.push(terms);
    },
  });
  assert.equal(changed?.terms?.state, 'text-changed');
  assert.equal(told.length, 1);

  // The seller can't be read: can't check, nothing ticked.
  assert.equal(
    await load({
      sources: sources({
        seller: async () => {
          throw new Error('down');
        },
      }),
    }),
    null
  );

  // Agreed, with its holder on the team: the terms step is done.
  await sellingRecords(db, workspaceId).recordConsent(
    { userId: 'u1', via: 'dashboard' },
    site.id,
    { kind: 'seller-terms', version: 't-1', textHash: TERMS_HASH }
  );
  page.sellingHolder = 'u1';
  const sellers: string[] = [];
  const agreed = await load({
    sources: sources({
      seller: async () => ({
        canSell: true,
        payoutsPaused: false,
        id: 'seller-1',
      }),
      products: async () => 2,
    }),
    onSeller: (id) => sellers.push(id),
  });
  // Who sells here is told, to be kept with the page.
  assert.deepEqual(sellers, ['seller-1']);
  assert.equal(agreed?.facts.termsAgreed, true);
  assert.equal(agreed?.terms, null);
  assert.equal(agreed?.current, 'contact');
  assert.equal(agreed?.facts.products, 2);

  // An email buyers can write to: the contact step is done (#1516). An
  // address alone, or an email no mail app opens to, isn't one.
  const ready = sources({
    seller: async () => ({ canSell: true, payoutsPaused: false }),
  });
  for (const contact of [
    { address: '1 Example Street' },
    { email: 'not an email' },
  ])
    assert.equal(
      (await load({ sources: ready, legal: { contact } }))?.current,
      'contact'
    );
  const reachable = await load({
    sources: ready,
    legal: { contact: { email: 'hello@example.com' } },
  });
  assert.equal(reachable?.facts.contact, true);
  assert.equal(reachable?.current, 'policies');

  // Buildbase asks who sells (#1554): the email alone doesn't do, and the
  // step comes before payments; a legal name with it does.
  const asking = sources({
    seller: async () => ({ canSell: true, payoutsPaused: false }),
    needsDetails: async () => true,
  });
  const askedOnce = await load({
    sources: asking,
    legal: { contact: { email: 'hello@example.com' } },
  });
  assert.equal(askedOnce?.facts.needsDetails, true);
  assert.equal(askedOnce?.facts.whoSells, false);
  assert.equal(askedOnce?.current, 'contact');
  const named = await load({
    sources: asking,
    legal: {
      contact: { email: 'hello@example.com', legalName: 'Made Up Studio' },
    },
  });
  assert.equal(named?.facts.whoSells, true);
  assert.equal(named?.current, 'policies');
  // Its answer can't be read: can't check, nothing ticked.
  assert.equal(
    await load({
      sources: sources({
        needsDetails: async () => {
          throw new Error('down');
        },
      }),
    }),
    null
  );

  // The holder left the team: agree again.
  const left = await load({ members: new Set(['u2']) });
  assert.equal(left?.current, 'sellerTerms');

  // Dev only: the skip ticks the terms and the policies, never in a
  // production build (switches.ts).
  const saved = {
    environment: process.env.NEXT_PUBLIC_BUILDBASE_ENVIRONMENT,
    appUrl: process.env.NEXT_PUBLIC_APP_URL,
  };
  try {
    process.env.NEXT_PUBLIC_BUILDBASE_ENVIRONMENT = 'devenvir';
    process.env.NEXT_PUBLIC_APP_URL = 'https://app-dev.example.com';
    const skip = { SELLING: 'on', SELLING_SKIP_AGREEMENTS: 'on' };
    const skipped = await load({
      members: new Set(['u2']),
      env: skip,
      // The skip is for agreements: the email is still asked for.
      legal: { contact: { email: 'hello@example.com' } },
      sources: sources({
        seller: async () => ({ canSell: true, payoutsPaused: false }),
        products: async () => 1,
      }),
    });
    assert.equal(skipped?.facts.termsAgreed, true);
    assert.deepEqual(skipped?.facts.policies, {
      terms: true,
      refund: true,
      privacy: true,
    });
    assert.equal(skipped?.current, null);
    process.env.NEXT_PUBLIC_BUILDBASE_ENVIRONMENT = '';
    const production = await load({ members: new Set(['u2']), env: skip });
    assert.equal(production?.current, 'sellerTerms');
  } finally {
    for (const [name, value] of [
      ['NEXT_PUBLIC_BUILDBASE_ENVIRONMENT', saved.environment],
      ['NEXT_PUBLIC_APP_URL', saved.appUrl],
    ] as const)
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
  }

  // Out of the pilot: nothing is asked of Buildbase.
  let asked = false;
  const closed = await load({
    site: { ...page, sellingAllowed: false },
    sources: sources({
      seller: async () => {
        asked = true;
        return null;
      },
    }),
  });
  assert.equal(closed?.open, false);
  assert.equal(asked, false);
});
