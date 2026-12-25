// The selling records and switches (#186) against a local D1 with the
// real migrations: insert and read only, no update or delete by any route,
// agents refused with 403, one workspace's records out of another's reach,
// and the kill switch and the pilot switch logged. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { siteStore } from '../db.ts';
import { purgeDeletedSites } from '../delete-site.ts';
import { modeOf, type SaleCard } from './current.ts';
import { AgentRefused, buyerConsents, recordBuyerConsent } from './records.ts';
import {
  readKillSwitch,
  sellingOpen,
  sellingOffPages,
  sellingSwitchLog,
  setKillSwitch,
  setSellingAllowed,
  siteIdByHandle,
} from './switches.ts';
import { madeUpService } from '../../test/selling-gates.ts';
import { serviceText } from './services.ts';
import { migratedD1 } from '../../test/d1.ts';
import { groupedD1 } from '../../test/selling-groups.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-selling-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

const MINE = 'a'.repeat(24);
const OTHERS = 'b'.repeat(24);
let siteId = '';
let othersId = '';

const person = { userId: 'u1', via: 'dashboard' } as const;
const agent = { userId: 'u1', via: 'agent' } as const;
const hash = (c: string) => c.repeat(64);
const card: SaleCard = {
  itemId: '64b000000000000000000001',
  variantId: 'default',
  priceId: 'usd-1200',
  amount: 1200,
  currency: 'USD',
  typeKey: 'download',
};

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = groupedD1(proxy.env.DB);
  const mine = await siteStore(db, { workspaceId: MINE }).create('seller');
  const others = await siteStore(db, { workspaceId: OTHERS }).create('other');
  assert.ok(mine && others);
  siteId = mine.id;
  othersId = others.id;
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

test('a new page may sell, with no seller yet, and selling is off', async () => {
  const site = await siteStore(db, { workspaceId: MINE }).get(siteId);
  assert.equal(site?.sellingAllowed, true);
  assert.equal(site?.sellerRef, null);
  assert.equal(await readKillSwitch(db), false);
});

test('the creator accepts the Seller terms; it reads back, with no IP', async () => {
  const store = siteStore(db, { workspaceId: MINE });
  const id = await store.selling.recordConsent(person, siteId, {
    kind: 'seller-terms',
    version: '2026-12-01',
    textHash: hash('1'),
    country: 'DE',
  });
  assert.ok(id);
  const [row] = await store.selling.consents(siteId);
  assert.equal(row.id, id);
  assert.equal(row.userId, 'u1');
  assert.equal(row.kind, 'seller-terms');
  assert.equal(row.docSlug, 'seller-terms');
  assert.equal(row.country, 'DE');
  assert.equal(row.via, 'dashboard');
  assert.deepEqual(await store.selling.acceptance(siteId, 'seller-terms'), {
    version: '2026-12-01',
    textHash: hash('1'),
  });

  // Input that doesn't fit writes nothing.
  assert.equal(
    await store.selling.recordConsent(person, siteId, {
      kind: 'seller-terms',
      version: '1',
      textHash: 'not a hash',
    }),
    null
  );
});

test('a new version’s Agree keeps the fee rule shown with it, and only a real one (#198)', async () => {
  const store = siteStore(db, { workspaceId: MINE });
  // MADE UP: a rule's text as fees.ts keeps it, not Levuche's fee.
  const rule = '{"percentBps":1,"fixed":[],"minimum":[],"maximum":[]}';
  const id = await store.selling.recordConsent(person, siteId, {
    kind: 'seller-terms',
    version: '2027-02-01',
    textHash: hash('2'),
    fee: { hash: hash('e'), rule },
  });
  assert.ok(id);
  const row = (await store.selling.consents(siteId)).find(
    (one) => one.id === id
  );
  assert.equal(row?.feeRuleHash, hash('e'));
  assert.equal(row?.feeRule, rule);
  // One row for the page: the latest acceptance is this version.
  assert.deepEqual(await store.selling.acceptance(siteId, 'seller-terms'), {
    version: '2027-02-01',
    textHash: hash('2'),
  });
  // Without a fee, both stay empty; a hash that isn't one writes nothing.
  const plain = (await store.selling.consents(siteId))[0];
  assert.equal(plain.feeRuleHash, null);
  assert.equal(plain.feeRule, null);
  assert.equal(
    await store.selling.recordConsent(person, siteId, {
      kind: 'seller-terms',
      version: '2027-02-01',
      textHash: hash('2'),
      fee: { hash: 'not a hash', rule },
    }),
    null
  );
  // The database itself refuses a rule that isn't JSON.
  await assert.rejects(
    store.selling.recordConsent(person, siteId, {
      kind: 'seller-terms',
      version: '2027-02-01',
      textHash: hash('2'),
      fee: { hash: hash('e'), rule: 'not json' },
    }),
    /CHECK/
  );
});

test('a Put on sale press reads back as the card that was shown', async () => {
  const store = siteStore(db, { workspaceId: MINE });
  const id = await store.selling.recordSaleConfirmation(person, siteId, {
    blockId: 'block-1',
    card,
    feeRuleHash: hash('f'),
    termsVersion: '2026-12-01',
  });
  assert.ok(id);
  const latest = await store.selling.latestConfirmation(siteId, 'block-1');
  assert.ok(latest);
  assert.equal(latest.currency, 'usd');
  assert.equal(latest.amount, 1200);
  assert.equal(latest.feeRuleHash, hash('f'));
  assert.equal(await store.selling.latestConfirmation(siteId, 'block-2'), null);
});

test('a free card is kept as a fixed 0 and reads back as free (#365)', async () => {
  const store = siteStore(db, { workspaceId: MINE });
  const free: SaleCard = { ...card, amount: 0, priceMode: 'free' };
  assert.ok(
    await store.selling.recordSaleConfirmation(person, siteId, {
      blockId: 'free-1',
      card: free,
      feeRuleHash: hash('f'),
      termsVersion: '2026-12-01',
    })
  );
  const row = await db
    .prepare(
      `SELECT price_mode, amount FROM sale_confirmations WHERE block_id = 'free-1'`
    )
    .first<{ price_mode: string; amount: number }>();
  assert.deepEqual({ ...row }, { price_mode: 'fixed', amount: 0 });
  const latest = await store.selling.latestConfirmation(siteId, 'free-1');
  assert.ok(latest);
  assert.equal(modeOf(latest), 'free');
  // A free card with an amount is refused.
  assert.equal(
    await store.selling.recordSaleConfirmation(person, siteId, {
      blockId: 'free-2',
      card: { ...free, amount: 100 },
      feeRuleHash: hash('f'),
      termsVersion: '2026-12-01',
    }),
    null
  );
});

test('a service’s press keeps its details, and only a service has any (#348)', async () => {
  const store = siteStore(db, { workspaceId: MINE });
  const service = serviceText(madeUpService(7));
  const given = {
    feeRuleHash: hash('f'),
    termsVersion: '2026-12-01',
  };
  assert.ok(
    await store.selling.recordSaleConfirmation(person, siteId, {
      ...given,
      blockId: 'service-1',
      card: { ...card, typeKey: 'service', service },
    })
  );
  const latest = await store.selling.latestConfirmation(siteId, 'service-1');
  assert.equal(latest?.service, service);
  for (const [why, wrong] of Object.entries({
    'no details': { ...card, typeKey: 'service' },
    'details that don’t read': { ...card, typeKey: 'service', service: '{}' },
    'a download with details': { ...card, service },
  }))
    assert.equal(
      await store.selling.recordSaleConfirmation(person, siteId, {
        ...given,
        blockId: 'service-2',
        card: wrong,
      }),
      null,
      why
    );
});

test('a record confirmed from an agent’s request names it and the agent (#786)', async () => {
  const store = siteStore(db, { workspaceId: MINE });
  const requestId = 'c'.repeat(32);
  const consent = await store.selling.recordConsent(person, siteId, {
    kind: 'seller-terms',
    version: '2027-03-01',
    textHash: hash('3'),
    from: { requestId, agentName: 'Claude' },
  });
  const row = (await store.selling.consents(siteId)).find(
    (one) => one.id === consent
  );
  assert.equal(row?.requestId, requestId);
  assert.equal(row?.agentName, 'Claude');
  const sale = await store.selling.recordSaleConfirmation(person, siteId, {
    blockId: 'block-agent',
    card,
    feeRuleHash: hash('f'),
    termsVersion: '2027-03-01',
    from: { requestId, agentName: null },
  });
  assert.ok(sale);
  const latest = await store.selling.latestConfirmation(siteId, 'block-agent');
  assert.equal(latest?.requestId, requestId);
  assert.equal(latest?.agentName, null);
  // A record the person made themselves, or with an id that isn't one,
  // names no request.
  const own = await store.selling.recordConsent(person, siteId, {
    kind: 'seller-terms',
    version: '2027-03-02',
    textHash: hash('4'),
    from: { requestId: 'not-an-id', agentName: 'Claude' },
  });
  const plain = (await store.selling.consents(siteId)).find(
    (one) => one.id === own
  );
  assert.equal(plain?.requestId, null);
  assert.equal(plain?.agentName, null);
});

test('an agent writes no record: 403', async () => {
  const store = siteStore(db, { workspaceId: MINE });
  const before = (await store.selling.consents(siteId)).length;
  await assert.rejects(
    store.selling.recordConsent(agent, siteId, {
      kind: 'seller-terms',
      version: '2026-12-01',
      textHash: hash('1'),
    }),
    (error: unknown) => error instanceof AgentRefused && error.status === 403
  );
  await assert.rejects(
    store.selling.recordSaleConfirmation(agent, siteId, {
      blockId: 'block-1',
      card,
      feeRuleHash: hash('f'),
      termsVersion: '2026-12-01',
    }),
    (error: unknown) => error instanceof AgentRefused && error.status === 403
  );
  assert.equal((await store.selling.consents(siteId)).length, before);
});

test('siteStore offers no way to change or remove a record', () => {
  const methods = Object.keys(siteStore(db, { workspaceId: MINE }).selling);
  assert.deepEqual(methods.sort(), [
    'acceptance',
    'consents',
    'latestConfirmation',
    'pinnedSales',
    'recordConsent',
    'recordSaleConfirmation',
    'saleConfirmations',
  ]);
});

test('the database refuses any UPDATE or DELETE of a record', async () => {
  await recordBuyerConsent(
    { DB: db },
    {
      orderId: '64b0000000000000000000aa',
      siteId,
      sellerId: null,
      blockId: 'block-1',
      itemId: card.itemId,
      kind: 'digital-content-waiver',
      wordingVersion: '1',
      text: 'Yes, please.',
    }
  );
  for (const table of ['consents', 'sale_confirmations', 'buyer_consents']) {
    await assert.rejects(
      db.prepare(`UPDATE ${table} SET site_id = site_id`).run(),
      /insert-only/,
      `${table} update`
    );
    await assert.rejects(
      db.prepare(`DELETE FROM ${table}`).run(),
      /insert-only/,
      `${table} delete`
    );
  }
});

test('another workspace can neither write nor read this page’s records', async () => {
  const others = siteStore(db, { workspaceId: OTHERS });
  assert.equal(
    await others.selling.recordConsent(person, siteId, {
      kind: 'seller-terms',
      version: '2026-12-01',
      textHash: hash('1'),
    }),
    null
  );
  assert.deepEqual(await others.selling.consents(siteId), []);
  assert.deepEqual(await others.selling.saleConfirmations(siteId), []);
  assert.deepEqual(await buyerConsents({ DB: db }, OTHERS, siteId), []);
  assert.equal(
    await others.selling.recordSaleConfirmation(person, siteId, {
      blockId: 'block-1',
      card,
      feeRuleHash: hash('f'),
      termsVersion: '1',
    }),
    null
  );
  assert.deepEqual(await others.selling.consents(othersId), []);
});

test('a buyer consent keeps no buyer details, once per order', async () => {
  const given = {
    orderId: '64b0000000000000000000bb',
    siteId,
    sellerId: null,
    blockId: 'block-1',
    itemId: card.itemId,
    kind: 'digital-content-waiver' as const,
    wordingVersion: '1',
    text: 'Yes, please.',
  };
  assert.equal(await recordBuyerConsent({ DB: db }, given), true);
  assert.equal(await recordBuyerConsent({ DB: db }, given), false);
  const rows = await buyerConsents({ DB: db }, MINE, siteId);
  assert.ok(rows.some((row) => row.orderId === given.orderId));
  const columns = (
    await db
      .prepare('PRAGMA table_info(buyer_consents)')
      .all<{ name: string }>()
  ).results.map((column) => column.name);
  assert.ok(columns.every((name) => !/email|ip|name|address/.test(name)));
});

test('the kill switch and a page’s switch are flipped and logged', async () => {
  await setKillSwitch(db, true, 'staff-1');
  assert.equal(await readKillSwitch(db), true);
  assert.equal(await setSellingAllowed(db, siteId, true, 'staff-1'), true);
  assert.equal(await siteIdByHandle(db, 'Seller'), siteId);
  const site = await siteStore(db, { workspaceId: MINE }).get(siteId);
  assert.ok(site?.sellingAllowed);
  assert.equal(
    sellingOpen(site, { env: { SELLING: 'on' }, killSwitchOn: true }),
    true
  );
  assert.ok(
    !(await sellingOffPages(db)).some((page) => page.handle === 'seller')
  );

  await setKillSwitch(db, false, 'staff-2');
  assert.equal(await readKillSwitch(db), false);
  const log = await sellingSwitchLog(db);
  assert.deepEqual(
    log.slice(0, 3).map((flip) => [flip.switch, flip.value, flip.actor]),
    [
      ['ops_flags.selling', 0, 'staff-2'],
      ['sites.selling_allowed', 1, 'staff-1'],
      ['ops_flags.selling', 1, 'staff-1'],
    ]
  );
  await assert.rejects(
    db.prepare('DELETE FROM selling_switches').run(),
    /insert-only/
  );
  assert.equal(
    await setSellingAllowed(db, 'no-such-site', true, 'staff-1'),
    false
  );
});

test('staff turn selling off for one page and back on', async () => {
  assert.equal(await setSellingAllowed(db, siteId, false, 'staff-3'), true);
  assert.ok(
    (await sellingOffPages(db)).some((page) => page.handle === 'seller')
  );
  assert.equal(await setSellingAllowed(db, siteId, true, 'staff-3'), true);
  assert.ok(
    !(await sellingOffPages(db)).some((page) => page.handle === 'seller')
  );
});

test('purging a deleted page keeps its records', async () => {
  const store = siteStore(db, { workspaceId: MINE });
  assert.ok(await store.deleteSite(siteId));
  const later = new Date(Date.now() + 400 * 24 * 60 * 60 * 1000);
  const bucket = { delete: async () => {} };
  await purgeDeletedSites({ DB: db }, bucket as never, later);
  const left = await db
    .prepare('SELECT count(*) AS n FROM consents WHERE site_id = ?1')
    .bind(siteId)
    .first<{ n: number }>();
  assert.ok((left?.n ?? 0) > 0);
});
