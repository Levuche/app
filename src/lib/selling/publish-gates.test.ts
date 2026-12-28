// The selling publish checks' contract (#192, levuche-selling "Publish
// gates"): for every code in SELLING_GATES, the Publish sheet's line, the
// publishSite refusal and the agent's publish_site output all say the same,
// from one loader over a local D1 with the real migrations. Also: a page of
// free sections reads nothing and publishes as before, publish pins the
// sales it put on sale, and an agent can't publish a page that sells.
// Buildbase is stubbed through the loader's sources; every amount, id and
// version here is made up. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { IWorkspace, ScopedActions } from '@buildbase/sdk';
import { McpToolError } from '@buildbase/sdk/mcp';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import '../../test/load-ui.ts';
import { siteStore } from '../db.ts';
import type { SellingSources } from '../selling.ts';
import type { LiveItem } from './gates.ts';
import type { SellerTermsVersion } from './decisions.ts';
import { migratedD1 } from '../../test/d1.ts';
import {
  CALL,
  madeUpMembership,
  madeUpRate,
  madeUpService,
} from '../../test/selling-gates.ts';
import { membershipText } from './memberships.ts';
import { serviceText } from './services.ts';
import type { Shipping } from './shipped.ts';

const { loadSellingContext } = await import('../selling.ts');
const {
  gateLine,
  salesSeen,
  sellingPaths,
  sellingRefusal,
  sellingRefusalWords,
} = await import('./gates.ts');
const { CREATOR_SELLING_WORDS, SELLING_GATES } =
  await import('../selling-copy.ts');
const { publishSite } = await import('../agent/publish-tool.ts');
const { liveTools } = await import('../agent/live-actions.ts');
const { policyStore } = await import('../policy-store.ts');
const { sellingRecords } = await import('./records.ts');
const { setKillSwitch, setSellingAllowed } = await import('./switches.ts');
const { formatPrice } = await import('../billing.ts');

const dir = mkdtempSync(join(tmpdir(), 'levuche-selling-gates-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

/** A page that sells one section, every check clear unless a test says. */
const SELLS = 'a'.repeat(24);
/** A page of free sections only. */
const FREE = 'f'.repeat(24);
const HOLDER = 'u1';
/** Made up: no real price or fee is ever written down. */
const MADE_UP_AMOUNT = 4321;
const MADE_UP_NEW_AMOUNT = 5432;
const TERMS: SellerTermsVersion = {
  version: 'made-up-1',
  effectiveAt: '2026-01-01T00:00:00.000Z',
  textHash: 'e'.repeat(64),
  announcedAt: '2025-12-01T00:00:00.000Z',
  changes: ['seller-terms'],
};
const SELL = { itemId: 'item1', variantId: 'v1', priceId: 'p1' };
/** A booking card that sells, its other settings filled in. */
const BOOKING = {
  title: 'Book a call',
  duration: '30 min',
  price: 'Made-up price',
};

let siteId = '';
let homeId = '';
let sellingBlockId = '';
let confirmationId = '';
const savedEnv = process.env.SELLING;

/** What Buildbase and the seams answer now; each test puts it back. */
const world = {
  paid: true,
  members: [HOLDER],
  seller: { canSell: true, payoutsPaused: false } as {
    canSell: boolean;
    payoutsPaused: boolean;
  } | null,
  items: {} as Record<string, LiveItem | null>,
  /** Each item's variants that give buyers something, by item id. */
  contents: {} as Record<string, Record<string, boolean>>,
  terms: [TERMS] as (typeof TERMS)[],
  /** Whether the creator's setting gives every call a link (#265). */
  callLinks: false,
  /** Where shipped products go and for how much (#349). */
  shipping: null as Shipping | null,
  /** Every source call, to prove a free page makes none. */
  calls: [] as string[],
};

const liveItem = (id: string, amount = MADE_UP_AMOUNT): LiveItem => ({
  id,
  title: 'Made-up call',
  typeKey: 'call',
  call: { ...CALL },
  seller: { type: 'workspace', id: SELLS },
  variants: [{ id: 'v1', prices: [{ id: 'p1', currency: 'usd', amount }] }],
});

function reset() {
  world.paid = true;
  world.members = [HOLDER];
  world.seller = { canSell: true, payoutsPaused: false };
  world.items = { item1: liveItem('item1'), item2: liveItem('item2') };
  world.contents = { item1: { v1: true }, item2: { v1: true } };
  world.terms = [TERMS];
  world.callLinks = false;
  world.shipping = {
    countries: ['US', 'CA'],
    packagingGrams: 0,
    rates: [madeUpRate()],
  };
  world.calls = [];
  process.env.SELLING = 'on';
}

const sources: SellingSources = {
  seller: async (workspaceId) => {
    world.calls.push(`seller:${workspaceId}`);
    return world.seller;
  },
  item: async (itemId) => {
    world.calls.push(`item:${itemId}`);
    if (!Object.hasOwn(world.items, itemId)) throw new Error('no answer');
    return world.items[itemId];
  },
  items: async (workspaceId) => {
    world.calls.push(`items:${workspaceId}`);
    return [];
  },
  contents: async (workspaceId, itemId) => {
    world.calls.push(`contents:${itemId}`);
    const given = world.contents[itemId];
    if (!given) throw new Error('no answer');
    return given;
  },
  callLinks: async (workspaceId) => {
    world.calls.push(`callLinks:${workspaceId}`);
    return world.callLinks;
  },
  shipping: async (workspaceId) => {
    world.calls.push(`shipping:${workspaceId}`);
    return world.shipping;
  },
  termsVersions: () => {
    world.calls.push('terms');
    return world.terms;
  },
  // The publish checks never read the fee (#198): Agree does.
  feeRule: async () => {
    throw new Error('the publish checks read no fee');
  },
};

const workspace = {
  get: async (id: string) =>
    ({
      _id: id,
      name: id,
      entitlement: { features: { site: world.paid } },
      users: world.members.map((user) => ({ _id: user })),
    }) as unknown as IWorkspace,
  permissions: async () => ({
    role: 'admin',
    isOwner: true,
    permissions: ['app:site:edit', 'app:site:publish'],
  }),
} as unknown as ScopedActions['workspace'];

const ctx = () =>
  ({
    bb: { workspace } as unknown as ScopedActions,
    auth: {
      sessionId: 'made-up-session',
      userId: HOLDER,
      scopes: ['sites:read', 'sites:edit', 'sites:live'],
      claims: { client_id: 'c1' },
    },
    custom: { db, selling: sources },
  }) as never;

type Tool = { execute: (input: never, ctx: never) => unknown };
const agentCheck = async (workspaceId = SELLS) =>
  (await (publishSite as unknown as Tool).execute(
    { site_id: workspaceId } as never,
    ctx()
  )) as Record<string, unknown> & {
    selling?: {
      state: string;
      gates: { code: string; section_id: string | null; line: string }[];
      payouts_paused?: boolean;
      goes_on_sale?: number;
      line?: string;
    };
  };

/** The check publishSite runs: the same loader, as the server does. */
async function serverCheck(workspaceId = SELLS) {
  const store = siteStore(db, { workspaceId });
  const site = await store.current();
  assert.ok(site);
  const draft = await store.draft(site.id);
  assert.ok(draft);
  return loadSellingContext({
    db,
    workspaceId,
    site,
    draft,
    legal: draft.legal,
    policies: await policyStore(db, { workspaceId }).list(site.id),
    paid: world.paid,
    members: new Set(world.members),
    env: process.env,
    sources,
  });
}

const store = () => siteStore(db, { workspaceId: SELLS });

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = proxy.env.DB;
  reset();

  const site = await store().create('sells');
  assert.ok(site);
  siteId = site.id;
  const home = (await store().pages(site.id)).find((page) => page.isHome);
  assert.ok(home);
  homeId = home.id;
  const block = await store().addBlock(home.id, 'booking-card', {
    ...BOOKING,
    sell: SELL,
  });
  assert.ok(block);
  sellingBlockId = block.id;
  assert.ok(
    await store().setLegal(site.id, {
      terms: 'https://example.com/terms',
      refund: 'https://example.com/refund',
      privacy: 'https://example.com/privacy',
      contact: { email: 'seller@example.com' },
    })
  );
  await setKillSwitch(db, true, 'staff');
  assert.ok(await setSellingAllowed(db, site.id, true, 'staff'));
  await db
    .prepare('UPDATE sites SET selling_holder = ?2 WHERE id = ?1')
    .bind(site.id, HOLDER)
    .run();
  const records = sellingRecords(db, SELLS);
  const person = { userId: HOLDER, via: 'dashboard' } as const;
  assert.ok(
    await records.recordConsent(person, site.id, {
      kind: 'seller-terms',
      version: TERMS.version,
      textHash: TERMS.textHash,
    })
  );
  const confirmed = await records.recordSaleConfirmation(person, site.id, {
    blockId: block.id,
    card: {
      ...SELL,
      amount: MADE_UP_AMOUNT,
      currency: 'usd',
      typeKey: 'call',
      minutes: CALL.slotMinutes,
    },
    feeRuleHash: 'f'.repeat(64),
    termsVersion: TERMS.version,
  });
  assert.ok(confirmed);
  confirmationId = confirmed;

  const free = siteStore(db, { workspaceId: FREE });
  const freeSite = await free.create('free');
  assert.ok(freeSite);
  // New pages may sell; staff turned selling off for this one.
  assert.ok(await setSellingAllowed(db, freeSite.id, false, 'staff'));
  const freeHome = (await free.pages(freeSite.id)).find((page) => page.isHome);
  assert.ok(freeHome);
  assert.ok(await free.addBlock(freeHome.id, 'text-block', { text: 'Hi' }));
  // The players a pasted link adds stay free (rule 15).
  assert.ok(
    await free.addBlock(freeHome.id, 'spotify-embed', {
      url: 'https://open.spotify.com/track/0000000000000000000000',
    })
  );
});

after(async () => {
  if (savedEnv === undefined) delete process.env.SELLING;
  else process.env.SELLING = savedEnv;
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

test('with every check clear, the page goes on sale and the agent hands over', async () => {
  reset();
  const { check } = await serverCheck();
  assert.equal(check.state, 'checked');
  assert.equal(sellingRefusal(check), null);
  assert.equal(salesSeen(check), confirmationId);
  if (check.state === 'checked')
    assert.equal(
      check.sales[0].price,
      formatPrice({ amount: MADE_UP_AMOUNT, currency: 'usd' })
    );
  const answer = await agentCheck();
  assert.deepEqual(answer.needs_fixing, []);
  assert.deepEqual(answer.selling, {
    state: 'checked',
    gates: [],
    payouts_paused: false,
    goes_on_sale: 1,
  });
});

const SHIRT_CHOICES = `v1:p1:${MADE_UP_AMOUNT},v2:p2:${MADE_UP_NEW_AMOUNT}`;

/**
 * A shipped product (#349) in two sizes, in a section of its own, put on
 * sale, with the page's Shipping and returns policy: every check clear.
 * Answers how to take both off again, and the policy's id.
 */
async function addShirt({ policy = true } = {}) {
  world.items.shirt = {
    id: 'shirt',
    title: 'Made-up shirt',
    typeKey: 'physical',
    seller: { type: 'workspace', id: SELLS },
    ships: { countries: [], packagingGrams: 0 },
    variants: [
      {
        id: 'v1',
        prices: [{ id: 'p1', currency: 'usd', amount: MADE_UP_AMOUNT }],
      },
      {
        id: 'v2',
        prices: [{ id: 'p2', currency: 'usd', amount: MADE_UP_NEW_AMOUNT }],
      },
    ],
  };
  const ref = { itemId: 'shirt', variantId: 'v1', priceId: 'p1' };
  const block = await store().addBlock(homeId, 'featured-pack', {
    title: 'Made-up shirt',
    sell: ref,
  });
  assert.ok(block);
  assert.ok(
    await sellingRecords(db, SELLS).recordSaleConfirmation(
      { userId: HOLDER, via: 'dashboard' },
      siteId,
      {
        blockId: block.id,
        card: {
          ...ref,
          amount: MADE_UP_AMOUNT,
          currency: 'usd',
          typeKey: 'physical',
          choices: SHIRT_CHOICES,
        },
        feeRuleHash: 'f'.repeat(64),
        termsVersion: TERMS.version,
      }
    )
  );
  const policies = policyStore(db, { workspaceId: SELLS });
  let policyId: string | null = null;
  if (policy) {
    const made = await policies.create(siteId, 'shipping', {
      title: 'Shipping and returns',
      description: '',
      slug: 'shipping-and-returns',
      body: 'Made-up words.',
    });
    assert.ok(made && typeof made === 'object');
    policyId = made.id;
    assert.equal(
      await policies.publish(siteId, made.id, { note: null, by: HOLDER }),
      1
    );
  }
  return async () => {
    await store().removeBlock(block.id);
    if (policyId) await policies.remove(siteId, policyId);
  };
}

/**
 * One way to turn on each code alone, through the same records, switches
 * and sources the server reads. Each returns how to put it back.
 */
const TURN_ON: Record<
  (typeof SELLING_GATES)[number],
  () => Promise<(() => Promise<unknown>) | void>
> = {
  'page-not-paid': async () => {
    world.paid = false;
  },
  'selling-off': async () => {
    await setKillSwitch(db, false, 'staff');
    return () => setKillSwitch(db, true, 'staff');
  },
  'seller-not-ready': async () => {
    world.seller = null;
  },
  'holder-missing': async () => {
    world.members = ['someone-else'];
  },
  'terms-stale': async () => {
    world.terms = [
      TERMS,
      {
        ...TERMS,
        version: 'made-up-2',
        effectiveAt: '2026-06-01T00:00:00.000Z',
      },
    ];
  },
  'section-unconfirmed': async () => {
    // Another product than the one put on sale.
    await store().updateBlock(sellingBlockId, {
      ...BOOKING,
      sell: { ...SELL, itemId: 'item2' },
    });
    return () =>
      store().updateBlock(sellingBlockId, { ...BOOKING, sell: SELL });
  },
  'price-changed': async () => {
    world.items.item1 = liveItem('item1', MADE_UP_NEW_AMOUNT);
  },
  'choices-changed': async () => {
    // A shipped product (#349): its second size's price changed.
    const off = await addShirt();
    world.items.shirt!.variants[1].prices[0].amount = MADE_UP_NEW_AMOUNT + 1;
    return off;
  },
  'shipping-missing': async () => {
    // A shipped product and no rate in its currency.
    const off = await addShirt();
    world.shipping!.rates = [madeUpRate({ currency: 'eur' })];
    return off;
  },
  'product-gone': async () => {
    world.items.item1 = null;
  },
  'product-empty': async () => {
    // A download whose file is still a draft: nothing for buyers yet.
    const { call: _call, ...guide } = liveItem('item4');
    world.items.item4 = { ...guide, typeKey: 'download' };
    world.contents.item4 = { v1: false };
    const block = await store().addBlock(homeId, 'featured-pack', {
      title: 'Made-up guide',
      sell: { ...SELL, itemId: 'item4' },
    });
    assert.ok(block);
    return () => store().removeBlock(block.id);
  },
  'length-changed': async () => {
    world.items.item1 = {
      ...liveItem('item1'),
      call: { ...CALL, slotMinutes: 45 },
    };
  },
  'call-place': async () => {
    // A call with no meeting link or place yet (#369).
    world.contents.item1 = { v1: false };
  },
  'free-countries': async () => {
    // A Free download (#365) whose free item is limited to some countries.
    const { call: _call, ...freebie } = liveItem('item3');
    world.items.item3 = {
      ...freebie,
      typeKey: 'free-download',
      buyerCountries: ['US'],
      variants: [
        {
          id: 'v1',
          prices: [{ id: 'p1', currency: 'usd', amount: null, mode: 'free' }],
        },
      ],
    };
    world.contents.item3 = { v1: true };
    const block = await store().addBlock(homeId, 'lead-magnet', {
      title: 'Made-up freebie',
      sell: { ...SELL, itemId: 'item3' },
    });
    assert.ok(block);
    return () => store().removeBlock(block.id);
  },
  'tip-amounts': async () => {
    // A Tip jar (#361) whose amount is below its tip's least: a section of
    // its own, so the press on the first one stays clear.
    world.items.tip1 = {
      id: 'tip1',
      title: 'Made-up tip',
      typeKey: 'tip',
      seller: { type: 'workspace', id: SELLS },
      variants: [
        {
          id: 'v1',
          prices: [
            {
              id: 'p1',
              currency: 'usd',
              amount: null,
              mode: 'pwyw',
              minimum: MADE_UP_AMOUNT,
              suggested: null,
              maximum: null,
            },
          ],
        },
      ],
    };
    world.contents.tip1 = { v1: true };
    const block = await store().addBlock(homeId, 'tip-jar', {
      sell: { itemId: 'tip1', variantId: 'v1', priceId: 'p1' },
      amounts: [MADE_UP_AMOUNT - 1],
    });
    assert.ok(block);
    return () => store().removeBlock(block.id);
  },
  'service-setup': async () => {
    // A Service (#348) with no delivery time: a section of its own.
    world.items.service1 = {
      ...liveItem('service1'),
      typeKey: 'service',
      call: null,
      service: null,
    };
    world.contents.service1 = { v1: true };
    const block = await store().addBlock(homeId, 'service-card', {
      title: 'Made-up service',
      sell: { ...SELL, itemId: 'service1' },
    });
    assert.ok(block);
    return () => store().removeBlock(block.id);
  },
  'service-changed': async () => {
    // Put on sale at 7 days, and its delivery time is 9 now.
    world.items.service2 = {
      ...liveItem('service2'),
      typeKey: 'service',
      call: null,
      service: madeUpService(9),
    };
    world.contents.service2 = { v1: true };
    const block = await store().addBlock(homeId, 'service-card', {
      title: 'Made-up service',
      sell: { ...SELL, itemId: 'service2' },
    });
    assert.ok(block);
    const pressed = await sellingRecords(db, SELLS).recordSaleConfirmation(
      { userId: HOLDER, via: 'dashboard' },
      siteId,
      {
        blockId: block.id,
        card: {
          ...SELL,
          itemId: 'service2',
          amount: MADE_UP_AMOUNT,
          currency: 'usd',
          typeKey: 'service',
          service: serviceText(madeUpService(7)),
        },
        feeRuleHash: 'f'.repeat(64),
        termsVersion: TERMS.version,
      }
    );
    assert.ok(pressed);
    return () => store().removeBlock(block.id);
  },
  'membership-setup': async () => {
    // A Membership (#346) a page can't sell yet: a section of its own.
    world.items.membership1 = {
      ...liveItem('membership1'),
      typeKey: 'membership',
      call: null,
      membership: null,
    };
    world.contents.membership1 = { v1: true };
    const block = await store().addBlock(homeId, 'pricing-table', {
      sell: { ...SELL, itemId: 'membership1' },
    });
    assert.ok(block);
    return () => store().removeBlock(block.id);
  },
  'membership-changed': async () => {
    // Put on sale with a 7 day trial, and it has 14 days now.
    world.items.membership2 = {
      ...liveItem('membership2'),
      typeKey: 'membership',
      call: null,
      membership: madeUpMembership(14),
    };
    world.contents.membership2 = { v1: true };
    const block = await store().addBlock(homeId, 'pricing-table', {
      sell: { ...SELL, itemId: 'membership2' },
    });
    assert.ok(block);
    const pressed = await sellingRecords(db, SELLS).recordSaleConfirmation(
      { userId: HOLDER, via: 'dashboard' },
      siteId,
      {
        blockId: block.id,
        card: {
          ...SELL,
          itemId: 'membership2',
          amount: MADE_UP_AMOUNT,
          currency: 'usd',
          typeKey: 'membership',
          membership: membershipText(madeUpMembership(7)),
        },
        feeRuleHash: 'f'.repeat(64),
        termsVersion: TERMS.version,
      }
    );
    assert.ok(pressed);
    return () => store().removeBlock(block.id);
  },
  'policies-missing': async () => {
    await store().setLegal(siteId, {
      terms: 'https://example.com/terms',
      privacy: 'https://example.com/privacy',
      contact: { email: 'seller@example.com' },
    });
    return () =>
      store().setLegal(siteId, {
        terms: 'https://example.com/terms',
        refund: 'https://example.com/refund',
        privacy: 'https://example.com/privacy',
        contact: { email: 'seller@example.com' },
      });
  },
  'seller-contact-missing': async () => {
    await store().setLegal(siteId, {
      terms: 'https://example.com/terms',
      refund: 'https://example.com/refund',
      privacy: 'https://example.com/privacy',
    });
    return () =>
      store().setLegal(siteId, {
        terms: 'https://example.com/terms',
        refund: 'https://example.com/refund',
        privacy: 'https://example.com/privacy',
        contact: { email: 'seller@example.com' },
      });
  },
  'sell-kind': async () => {
    await store().updateBlock(sellingBlockId, {
      ...BOOKING,
      sell: { planVersionId: 'plan1' },
    });
    return () =>
      store().updateBlock(sellingBlockId, { ...BOOKING, sell: SELL });
  },
  'not-offered': async () => {
    const block = await store().addBlock(homeId, 'review-summary', {});
    assert.ok(block);
    return () => store().removeBlock(block.id);
  },
};

/** The Needs a fix words for a code, from selling-copy.ts alone. */
function copyFor(code: (typeof SELLING_GATES)[number], section: string) {
  const words = CREATOR_SELLING_WORDS.publish.needsAFix[code];
  const newPrice =
    code === 'price-changed'
      ? formatPrice({ amount: MADE_UP_NEW_AMOUNT, currency: 'usd' })
      : code === 'length-changed'
        ? '45 min'
        : '';
  return {
    line: words.line(section, newPrice),
    fix:
      code === 'page-not-paid'
        ? CREATOR_SELLING_WORDS.publish.buyPage
        : (words.fix?.() ?? ''),
  };
}

test('every code: the sheet’s line, the server’s refusal and the agent’s output agree', async () => {
  for (const code of SELLING_GATES) {
    reset();
    const putBack = await TURN_ON[code]();
    try {
      // The server: publishSite refuses with selling-<code>, and the
      // publish screen says nothing was published.
      const { check, context } = await serverCheck();
      assert.equal(check.state, 'checked', code);
      if (check.state !== 'checked') continue;
      assert.deepEqual(
        check.gates.map((gate) => gate.code),
        [code],
        code
      );
      assert.equal(sellingRefusal(check), `selling-${code}`, code);
      assert.equal(
        sellingRefusalWords(`selling-${code}`),
        CREATOR_SELLING_WORDS.publish.refused,
        code
      );

      // The sheet: the line and the one fix, in selling-copy.ts's words.
      const [gate] = check.gates;
      const shown = gateLine(gate, {
        workspaceId: SELLS,
        prices: context?.prices,
      });
      const words = copyFor(code, gate.section ?? '');
      assert.equal(shown.line, words.line, code);
      assert.equal(shown.fix, words.fix, code);
      assert.ok(shown.fix, code);
      const paths = sellingPaths(SELLS);
      assert.ok(
        [
          paths.buy,
          paths.startSelling,
          paths.sellingSettings,
          paths.sellingProducts,
          paths.sellingPayments,
          paths.sellerDetails,
          paths.sellingShipping,
          paths.policies,
          gate.blockId ? paths.section(gate.blockId) : '',
        ].includes(shown.href),
        code
      );

      // The agent: publish_site reports the same code and line.
      const answer = await agentCheck();
      assert.equal(answer.selling?.state, 'checked', code);
      assert.deepEqual(
        answer.selling?.gates.map((one) => [one.code, one.line]),
        [[code, words.line]],
        code
      );
      assert.equal(answer.selling?.goes_on_sale, 0, code);
      if (!(answer.needs_fixing as unknown[]).length)
        assert.equal(
          answer.next,
          CREATOR_SELLING_WORDS.publish.agentFixFirst,
          code
        );
    } finally {
      await putBack?.();
    }
  }
});

test('a call with no link of its own can go on sale with the creator’s link for every call (#265)', async () => {
  reset();
  const codes = async () => {
    const { check } = await serverCheck();
    return check.state === 'checked'
      ? check.gates.map((one) => one.code)
      : check.state;
  };
  // Every call has its own link: the setting is never asked.
  assert.deepEqual(await codes(), []);
  assert.ok(!world.calls.some((one) => one.startsWith('callLinks')));

  world.contents.item1 = { v1: false };
  assert.deepEqual(await codes(), ['call-place']);
  assert.ok(world.calls.includes(`callLinks:${SELLS}`));
  world.callLinks = true;
  assert.deepEqual(await codes(), []);

  // It gives a call its link, never a download its file.
  const { call: _call, ...download } = liveItem('item1');
  world.items.item1 = { ...download, typeKey: 'download' };
  world.calls = [];
  assert.notDeepEqual(await codes(), []);
  assert.ok(!world.calls.some((one) => one.startsWith('callLinks')));
  reset();
});

test('a shipped product: every size’s price is pinned, and shipping is read only for it (#349)', async () => {
  reset();
  assert.equal((await serverCheck()).check.state, 'checked');
  assert.ok(!world.calls.some((one) => one.startsWith('shipping')));

  const off = await addShirt();
  try {
    world.calls = [];
    const { check } = await serverCheck();
    assert.ok(check.state === 'checked');
    assert.deepEqual(check.gates, []);
    // It has no files to give, so its contents are never asked.
    assert.ok(!world.calls.includes('contents:shirt'));
    assert.ok(world.calls.includes(`shipping:${SELLS}`));
    const shirt = check.sales.find((one) => one.product === 'Made-up shirt');
    assert.equal(
      shirt?.price,
      CREATOR_SELLING_WORDS.price.from(
        formatPrice({ amount: MADE_UP_AMOUNT, currency: 'usd' })
      )
    );
    // The press kept every price, and reads back as it was written.
    const latest = (
      await sellingRecords(db, SELLS).saleConfirmations(siteId)
    ).at(-1);
    assert.equal(latest?.choices, SHIRT_CHOICES);

    // A size taken off, or one more added, is a change too.
    const { variants } = world.items.shirt!;
    const large = variants.pop()!;
    const codes = async () => {
      const { check: now } = await serverCheck();
      return now.state === 'checked' ? now.gates.map((g) => g.code) : now.state;
    };
    assert.deepEqual(await codes(), ['choices-changed']);
    variants.push(large, { ...large, id: 'v3' });
    assert.deepEqual(await codes(), ['choices-changed']);
    variants.pop();
    assert.deepEqual(await codes(), []);

    // A type that ships nowhere holds it back.
    world.shipping = null;
    assert.deepEqual(await codes(), ['shipping-missing']);
  } finally {
    await off();
  }
});

test('a page that ships what it sells needs a Shipping and returns policy (#349)', async () => {
  reset();
  const off = await addShirt({ policy: false });
  try {
    const { check, context } = await serverCheck();
    assert.ok(check.state === 'checked');
    assert.deepEqual(
      check.gates.map((gate) => gate.code),
      ['policies-missing']
    );
    const { line } = gateLine(check.gates[0], {
      workspaceId: SELLS,
      prices: context?.prices,
    });
    assert.match(line, /Shipping and returns policy/);
    const answer = await agentCheck();
    assert.equal(answer.selling?.gates[0].line, line);
  } finally {
    await off();
  }
});

test('dev’s skip never covers the Shipping and returns policy, which the buy page needs (#349)', async () => {
  reset();
  const saved = { ...process.env };
  const off = await addShirt({ policy: false });
  process.env.SELLING_SKIP_AGREEMENTS = 'on';
  process.env.NEXT_PUBLIC_BUILDBASE_ENVIRONMENT = 'devenvir';
  process.env.NEXT_PUBLIC_APP_URL = 'https://app-dev.example.com';
  try {
    const { check } = await serverCheck();
    assert.ok(check.state === 'checked');
    assert.deepEqual(
      check.gates.map((gate) => gate.code),
      ['policies-missing']
    );
  } finally {
    for (const name of [
      'SELLING_SKIP_AGREEMENTS',
      'NEXT_PUBLIC_BUILDBASE_ENVIRONMENT',
      'NEXT_PUBLIC_APP_URL',
    ])
      if (saved[name] === undefined) delete process.env[name];
      else process.env[name] = saved[name];
    await off();
  }
});

test('payouts paused only warns, everywhere', async () => {
  reset();
  world.seller = { canSell: true, payoutsPaused: true };
  const { check } = await serverCheck();
  assert.equal(sellingRefusal(check), null);
  assert.equal(check.state === 'checked' && check.payoutsPaused, true);
  const answer = await agentCheck();
  assert.equal(answer.selling?.payouts_paused, true);
  assert.deepEqual(answer.selling?.gates, []);
});

test('Buildbase not answering fails closed, everywhere', async () => {
  reset();
  world.items = {};
  const { check, context } = await serverCheck();
  assert.deepEqual(check, { state: 'cant-check' });
  assert.equal(context, null);
  assert.equal(sellingRefusal(check), 'selling-cant-check');
  assert.equal(
    sellingRefusalWords('selling-cant-check'),
    `${CREATOR_SELLING_WORDS.publish.cantCheck.line}. ${CREATOR_SELLING_WORDS.publish.cantCheck.nothingPublished}`
  );
  const answer = await agentCheck();
  assert.deepEqual(answer.selling, {
    state: 'cant-check',
    gates: [],
    line: CREATOR_SELLING_WORDS.publish.cantCheck.line,
  });
  assert.equal(answer.next, `${CREATOR_SELLING_WORDS.publish.cantCheck.line}.`);
});

test('a page of free sections reads nothing and answers as before', async () => {
  reset();
  const { check, context } = await serverCheck(FREE);
  assert.deepEqual(check, { state: 'free' });
  assert.equal(context, null);
  const answer = await agentCheck(FREE);
  assert.equal('selling' in answer, false);
  assert.deepEqual(Object.keys(answer).sort(), [
    'has_unpublished_changes',
    'needs_fixing',
    'next',
    'publish_url',
    'site_id',
  ]);
  // No Buildbase selling call, no seam asked.
  assert.deepEqual(world.calls, []);
});

test('publish pins the sales it put on sale, and only this page’s', async () => {
  reset();
  const pages = siteStore(db, { workspaceId: SELLS });
  const records = sellingRecords(db, SELLS);
  const version = await pages.publish(siteId, HOLDER, null, undefined, [
    confirmationId,
    // Not this page's: never pinned.
    'not-a-confirmation',
  ]);
  assert.ok(version);
  assert.deepEqual(
    (await records.pinnedSales(siteId, version)).map((sale) => sale.id),
    [confirmationId]
  );
  // A free publish pins nothing.
  const free = siteStore(db, { workspaceId: FREE });
  const freeSite = await free.current();
  assert.ok(freeSite);
  const freeVersion = await free.publish(freeSite.id, 'u9', null);
  assert.ok(freeVersion);
  assert.deepEqual(
    await sellingRecords(db, FREE).pinnedSales(freeSite.id, freeVersion),
    []
  );
});

test('the Home card for a new Seller terms version (#198): a free page reads nothing, a selling page gets its live section’s nets', async () => {
  reset();
  const { loadTermsChange } = await import('../selling.ts');
  const { feeRuleHash, readFeeRule } = await import('./fees.ts');
  // MADE UP: a rule and Stripe's estimate, not Levuche's or Stripe's fee.
  const rule = readFeeRule({ percentBps: 600 });
  const next: SellerTermsVersion = {
    version: 'made-up-2',
    effectiveAt: '2099-01-01T00:00:00.000Z',
    announcedAt: '2026-01-01T00:00:00.000Z',
    textHash: 'f'.repeat(64),
    changes: ['fee-rise'],
    feeRuleHash: await feeRuleHash(rule),
  };
  world.terms = [TERMS, next];
  const reads: string[] = [];
  const termsSources = {
    termsVersions: () => world.terms,
    feeRule: async (workspaceId: string) => {
      reads.push(workspaceId);
      return rule;
    },
  };
  const env = {
    STRIPE_FEE_ESTIMATE: JSON.stringify({
      percentBps: 100,
      fixedMinor: 0,
      currency: 'usd',
    }),
  };
  const now = new Date('2026-12-15T00:00:00.000Z');

  // The draft is the page's biggest read: only a card to show needs it.
  let drafts = 0;
  const readDraft =
    (from: ReturnType<typeof siteStore>, id: string) => async () => {
      drafts += 1;
      return from.draft(id);
    };

  // A page that never agreed to the Seller terms: no card, no Buildbase read.
  const free = siteStore(db, { workspaceId: FREE });
  const freeSite = await free.current();
  assert.ok(freeSite);
  assert.equal(
    await loadTermsChange({
      db,
      workspaceId: FREE,
      site: freeSite,
      draft: readDraft(free, freeSite.id),
      sources: termsSources,
      env,
      now,
    }),
    null
  );
  assert.deepEqual(reads, []);
  assert.equal(drafts, 0);

  // The selling page, live with its section pinned.
  const site = await store().current();
  assert.ok(site);
  const version = await store().publish(siteId, HOLDER, null, undefined, [
    confirmationId,
  ]);
  assert.ok(version);
  const card = await loadTermsChange({
    db,
    workspaceId: SELLS,
    site: { id: siteId, liveVersion: version },
    draft: readDraft(store(), siteId),
    sources: termsSources,
    env,
    now,
  });
  assert.deepEqual(reads, [SELLS]);
  assert.ok(card);
  assert.equal(card.version, 'made-up-2');
  assert.equal(card.ready, true);
  // The agreement kept no fee (as one recorded before 0018), and
  // Buildbase's rule is already the new one: "before" is unknown, so no
  // amount is made up.
  assert.equal(card.sections, null);

  // An agreement that kept the fee shown: the live section's net before
  // and after.
  const { feeRuleText } = await import('./fees.ts');
  const old = readFeeRule({ percentBps: 300 });
  assert.ok(
    await sellingRecords(db, SELLS).recordConsent(
      { userId: HOLDER, via: 'dashboard' },
      siteId,
      {
        kind: 'seller-terms',
        version: TERMS.version,
        textHash: TERMS.textHash,
        fee: { hash: await feeRuleHash(old), rule: feeRuleText(old) },
      }
    )
  );
  const nets = await loadTermsChange({
    db,
    workspaceId: SELLS,
    site: { id: siteId, liveVersion: version },
    draft: readDraft(store(), siteId),
    sources: termsSources,
    env,
    now,
  });
  assert.deepEqual(
    nets?.sections?.map((one) => one.blockId),
    [sellingBlockId]
  );
  assert.match(
    nets?.sections?.[0].line ?? '',
    /^You get about .+, from 1 Jan 2099 .+$/
  );

  // Once agreed for the page, nothing more is read or shown.
  assert.ok(
    await sellingRecords(db, SELLS).recordConsent(
      { userId: HOLDER, via: 'dashboard' },
      siteId,
      { kind: 'seller-terms', version: next.version, textHash: next.textHash }
    )
  );
  reads.length = 0;
  drafts = 0;
  assert.equal(
    await loadTermsChange({
      db,
      workspaceId: SELLS,
      site: { id: siteId, liveVersion: version },
      draft: readDraft(store(), siteId),
      sources: termsSources,
      env,
      now,
    }),
    null
  );
  assert.deepEqual(reads, []);
  assert.equal(drafts, 0);
  // Agreeing early to the version still to come keeps publishing open.
  const { check } = await serverCheck();
  assert.equal(check.state, 'checked');
  assert.equal(sellingRefusal(check), null);
});

test('an agent can’t publish a page that sells, even when asked to', async () => {
  reset();
  const publishDraft = liveTools.find(
    (tool) => tool.name === 'publish_draft'
  ) as unknown as Tool;
  await assert.rejects(
    async () =>
      publishDraft.execute(
        { site_id: SELLS, request_key: 'made-up-key' } as never,
        ctx()
      ),
    (error: unknown) =>
      error instanceof McpToolError &&
      error.code === 'selling_needs_creator' &&
      error.message === CREATOR_SELLING_WORDS.publish.agentRefused
  );
});

test('an agent can’t publish a page with a selling section it added, not on sale (D10)', async () => {
  reset();
  const publishDraft = liveTools.find(
    (tool) => tool.name === 'publish_draft'
  ) as unknown as Tool;
  const free = siteStore(db, { workspaceId: FREE });
  const freeSite = await free.current();
  assert.ok(freeSite);
  const home = (await free.pages(freeSite.id)).find((page) => page.isHome);
  assert.ok(home);
  for (const type of ['featured-pack', 'pack-row']) {
    const block = await free.addBlock(home.id, type, { title: 'Made-up' });
    assert.ok(block, type);
    await assert.rejects(
      async () =>
        publishDraft.execute(
          { site_id: FREE, request_key: `made-up-${type}` } as never,
          ctx()
        ),
      (error: unknown) =>
        error instanceof McpToolError &&
        error.code === 'selling_needs_creator' &&
        error.message === CREATOR_SELLING_WORDS.publish.agentRefused,
      type
    );
    assert.equal((await free.current())?.liveVersion, freeSite.liveVersion);
    await free.removeBlock(block.id);
  }
});

// #193: what an agent may read about selling, and the live versions it
// may not publish over or go back to.
const { getSellingStatus, FEE_RULE_SHAPE } =
  await import('../agent/selling-tools.ts');

type Status = Record<string, unknown> & {
  draft_sections?: { section_id: string; state: string }[];
  live?: { sections_on_sale: { section_id: string }[] };
};
const status = async (workspaceId = SELLS) =>
  (await (getSellingStatus as unknown as Tool).execute(
    { site_id: workspaceId } as never,
    ctx()
  )) as Status;

test('get_selling_status reads where selling stands, and changes nothing', async () => {
  reset();
  const before = await store().current();
  const answer = await status();
  assert.equal(answer.selling, 'checked');
  assert.equal(answer.takes_orders, true);
  assert.equal(answer.seller, 'ready');
  assert.equal(answer.account_holder, true);
  assert.deepEqual(answer.terms, { current: true, version: TERMS.version });
  assert.deepEqual(answer.draft_sections, [
    {
      section_id: sellingBlockId,
      name: 'Booking',
      state: 'goes-on-sale',
      added_by_assistant: false,
    },
  ]);
  // Published with its Put on sale press pinned, above.
  assert.deepEqual(answer.live?.sections_on_sale, [
    { section_id: sellingBlockId, name: 'Booking' },
  ]);
  // The fee by its parts only: no number anywhere in the answer.
  assert.deepEqual(answer.fee_rule, FEE_RULE_SHAPE);
  assert.doesNotMatch(JSON.stringify(answer.fee_rule), /\d/);
  assert.equal(answer.next, CREATOR_SELLING_WORDS.agent.status.next);
  assert.deepEqual(await store().current(), before);
  assert.equal(getSellingStatus.annotations?.readOnlyHint, true);
  assert.deepEqual(getSellingStatus.requiredScopes, ['sites:read']);

  // Not ready, terms out of date, a section that needs a fix: each said.
  world.seller = { canSell: false, payoutsPaused: false };
  // A newer version in effect, as #198 announces one (the old one stays).
  // made-up-3: the Seller terms tests above already agreed to a made-up-2,
  // and consents are insert-only.
  world.terms = [
    TERMS,
    { ...TERMS, version: 'made-up-3', effectiveAt: '2026-06-01T00:00:00.000Z' },
  ];
  world.items = { item1: liveItem('item1', MADE_UP_NEW_AMOUNT) };
  const held = await status();
  assert.equal(held.seller, 'not-ready');
  assert.deepEqual(held.terms, {
    current: false,
    reason: 'new-version',
    version: 'made-up-3',
  });
  assert.deepEqual(
    held.draft_sections?.map((one) => one.state),
    ['needs-fix']
  );
});

test('get_selling_status asks nothing for a page whose selling staff turned off, and fails closed', async () => {
  reset();
  const free = await status(FREE);
  assert.deepEqual(free, {
    site_id: FREE,
    selling: 'not-in-pilot',
    line: CREATOR_SELLING_WORDS.agent.status.notInPilot,
    fee_rule: FEE_RULE_SHAPE,
  });
  assert.deepEqual(world.calls, []);
  sources.seller = async () => {
    throw new Error('no answer');
  };
  try {
    const answer = await status();
    assert.equal(answer.selling, 'cant-check');
    assert.equal(answer.line, CREATOR_SELLING_WORDS.publish.cantCheck.line);
  } finally {
    sources.seller = async (workspaceId) => {
      world.calls.push(`seller:${workspaceId}`);
      return world.seller;
    };
  }
});

test('an agent can’t publish over, or go back to, a version that sells', async () => {
  reset();
  const tool = (name: string) =>
    liveTools.find((one) => one.name === name) as unknown as Tool;
  const refusedForSelling = (error: unknown) =>
    error instanceof McpToolError &&
    error.code === 'selling_needs_creator' &&
    error.message === CREATOR_SELLING_WORDS.agent.liveSells;
  const pages = store();
  const live = (await pages.current())?.liveVersion;
  assert.ok(live);
  // The draft no longer sells, but the live page does: publishing would
  // take it off sale.
  const block = (await pages.blocks(homeId)).find(
    (one) => one.id === sellingBlockId
  );
  assert.ok(block);
  assert.ok(await pages.removeBlock(sellingBlockId));
  try {
    await assert.rejects(
      async () =>
        tool('publish_draft').execute(
          { site_id: SELLS, request_key: 'made-up-key-2' } as never,
          ctx()
        ),
      refusedForSelling
    );
  } finally {
    const back = await pages.addBlock(homeId, block.type, block.props);
    assert.ok(back);
    sellingBlockId = back.id;
  }
  // A later version that sells nothing can't go back to one that sells.
  const later = await pages.publish(siteId, HOLDER, null);
  assert.ok(later);
  await assert.rejects(
    async () =>
      tool('rollback_version').execute(
        { site_id: SELLS, number: live, request_key: 'made-up-key-3' } as never,
        ctx()
      ),
    refusedForSelling
  );
});
