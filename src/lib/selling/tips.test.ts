// Tips and pay what you want (#361): a Tip jar's amounts against its
// product's least and most, ?amount= as a prefill only, the fan's message
// (its length, where it's kept and who may read it), and the order page's
// words. Against a local D1 with the real migrations for the store. Every
// amount and id here is made up. Run with `npm test`.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import '../../test/load-ui.ts';
import { siteStore } from '../db.ts';
import { pageProduct, SECTION_ITEM_TYPES } from './products.ts';
import {
  cleanTipMessage,
  DEFAULT_TIP_AMOUNTS,
  livePresets,
  presetFromTyped,
  presetTyped,
  prefilledAmount,
  presetAmounts,
  presetsFit,
  TIP_MESSAGE_MAX,
  tipMessageStore,
  tipMessagesShown,
} from './tips.ts';
import { clear, draftOf, sell } from '../../test/selling-gates.ts';

// gates.ts reads ui's registry, which load-ui.ts makes loadable.
const { sellingGates, sellingSections } = await import('./gates.ts');

/** Made up: a tip's least, suggested and most, in minor units. */
const PWYW = {
  priceMode: 'pwyw' as const,
  amount: 300,
  minimum: 300,
  suggested: 500,
  maximum: 5000,
};

test('a tip jar’s amounts must all fit its pay what you want price', () => {
  assert.deepEqual(presetAmounts({}), DEFAULT_TIP_AMOUNTS);
  assert.deepEqual(presetAmounts({ amounts: [500] }), [500]);
  assert.equal(presetsFit([300, 500, 5000], PWYW), true);
  assert.equal(presetsFit([], PWYW), true, 'only Other amount');
  assert.equal(presetsFit([299], PWYW), false, 'under the least');
  assert.equal(presetsFit([5001], PWYW), false, 'over the most');
  assert.equal(presetsFit([2.5], PWYW), false, 'not whole minor units');
  assert.equal(presetsFit(['500'], PWYW), false, 'not a number');
  assert.equal(presetsFit([0], PWYW), false);
  // A fixed price never sells a tip jar, nor does no price.
  assert.equal(presetsFit([300], { priceMode: 'fixed', amount: 300 }), false);
  assert.equal(presetsFit([300], null), false);
  // With no most, any amount from the least fits.
  assert.equal(
    presetsFit([99_999], { ...PWYW, maximum: null }),
    true,
    'no most'
  );
  // The live page links only the ones that fit.
  assert.deepEqual(livePresets([200, 500, 'x', 6000, 1000], PWYW), [500, 1000]);
});

test('?amount= only prefills, in the currency’s own minor units', () => {
  const usd = { ...PWYW, currency: 'usd' };
  assert.equal(prefilledAmount('500', usd), '5.00');
  assert.equal(prefilledAmount('200', usd), undefined, 'under the least');
  assert.equal(prefilledAmount('6000', usd), undefined, 'over the most');
  assert.equal(prefilledAmount('5.00', usd), undefined, 'not minor units');
  assert.equal(prefilledAmount('-500', usd), undefined);
  assert.equal(prefilledAmount('', usd), undefined);
  assert.equal(prefilledAmount(null, usd), undefined);
  assert.equal(prefilledAmount('1'.repeat(30), usd), undefined);
  // INR has two digits after the point, JPY none.
  assert.equal(
    prefilledAmount('25000', { ...PWYW, maximum: null, currency: 'inr' }),
    '250.00'
  );
  assert.equal(
    prefilledAmount('500', { ...PWYW, maximum: null, currency: 'jpy' }),
    '500'
  );
  // A fixed price takes no amount from the address.
  assert.equal(
    prefilledAmount('300', {
      priceMode: 'fixed',
      amount: 300,
      currency: 'usd',
    }),
    undefined
  );
});

test('a fan’s message: optional, trimmed, up to 300 characters as read', () => {
  assert.equal(TIP_MESSAGE_MAX, 300);
  assert.deepEqual(cleanTipMessage(undefined), { message: null });
  assert.deepEqual(cleanTipMessage('   '), { message: null });
  assert.deepEqual(cleanTipMessage('  Thank you!\r\nMore songs  '), {
    message: 'Thank you!\nMore songs',
  });
  assert.deepEqual(cleanTipMessage('a\u0000b\u0007c'), { message: 'abc' });
  assert.deepEqual(cleanTipMessage('x'.repeat(300)), {
    message: 'x'.repeat(300),
  });
  assert.deepEqual(cleanTipMessage('x'.repeat(301)), { invalid: 'too-long' });
  // Counted as a person reads them: 300 emoji fit, though more bytes.
  assert.deepEqual(cleanTipMessage('🎵'.repeat(300)), {
    message: '🎵'.repeat(300),
  });
});

test('a message shows only beside an order that is paid now', () => {
  const kept = new Map([
    ['a'.repeat(24), 'paid one'],
    ['b'.repeat(24), 'refunded one'],
    ['c'.repeat(24), 'disputed one'],
    ['d'.repeat(24), 'partly refunded one'],
  ]);
  assert.deepEqual(
    tipMessagesShown(
      [
        { id: 'a'.repeat(24), standing: 'paid' },
        { id: 'b'.repeat(24), standing: 'refunded' },
        { id: 'c'.repeat(24), standing: 'disputed' },
        { id: 'd'.repeat(24), standing: 'partly-refunded' },
        { id: 'e'.repeat(24), standing: 'paid' },
      ],
      kept
    ),
    { ['a'.repeat(24)]: 'paid one' }
  );
});

test('a Tip jar sells only tips, at a pay what you want price', () => {
  assert.deepEqual(SECTION_ITEM_TYPES['tip-jar'], ['tip']);
  const tip = (prices: unknown[]) => ({
    id: 'item1',
    title: 'Made-up tips',
    typeKey: 'tip',
    seller: { type: 'workspace', id: 'w'.repeat(24) },
    variants: [{ id: 'v1', prices }],
  });
  const pwyw = {
    id: 'p1',
    currency: 'usd',
    amount: null,
    mode: 'pwyw',
    minimum: 300,
    suggested: null,
    maximum: null,
  };
  const fixed = { id: 'p2', currency: 'usd', amount: 300 };
  assert.equal(
    pageProduct(tip([pwyw]) as never, 'w'.repeat(24), ['tip'])?.priceMode,
    'pwyw'
  );
  assert.equal(
    pageProduct(tip([fixed]) as never, 'w'.repeat(24), ['tip']),
    null
  );
  // A download is never a tip jar's.
  assert.equal(
    pageProduct(
      { ...tip([pwyw]), typeKey: 'download' } as never,
      'w'.repeat(24),
      ['tip']
    ),
    null
  );
});

test('a Tip jar is a selling section, and its amounts are a publish gate', () => {
  const jar = { id: 'b1', type: 'tip-jar', props: { sell, amounts: [1] } };
  assert.deepEqual(
    sellingSections(draftOf(jar)).map((one) => one.type),
    ['tip-jar']
  );
  // An unpicked one still needs its sale details confirmed.
  assert.deepEqual(
    sellingSections(draftOf({ id: 'b2', type: 'tip-jar', props: {} })).map(
      (one) => one.sell
    ),
    [undefined]
  );
  const context = clear();
  const item = context.items.item1!;
  item.typeKey = 'tip';
  item.variants[0].prices[0] = {
    id: 'p1',
    currency: 'usd',
    amount: null,
    mode: 'pwyw',
    minimum: 300,
    suggested: null,
    maximum: 5000,
  };
  const check = sellingGates(draftOf(jar), context);
  assert.equal(check.state, 'checked');
  if (check.state === 'checked')
    assert.deepEqual(
      check.gates.map((gate) => gate.code),
      ['tip-amounts']
    );
});

test('no AI agent tool reads fans’ messages', () => {
  const agent = join(import.meta.dirname, '..', 'agent');
  for (const file of readdirSync(agent).filter((one) => one.endsWith('.ts'))) {
    const source = readFileSync(join(agent, file), 'utf8');
    assert.doesNotMatch(source, /tip_messages|tipMessageStore/, file);
  }
});

// The store, against a local D1.
const dir = mkdtempSync(join(tmpdir(), 'levuche-tips-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

before(async () => {
  execFileSync(
    'npx',
    [
      'wrangler',
      'd1',
      'migrations',
      'apply',
      'DB',
      '--local',
      '--persist-to',
      dir,
    ],
    { env: { ...process.env, CI: '1' }, stdio: 'pipe' }
  );
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = proxy.env.DB;
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

test('the store keeps one message an order, by page, and reads its own', async () => {
  const mine = await siteStore(db, { workspaceId: '1'.repeat(24) }).create(
    'tips-mine'
  );
  const theirs = await siteStore(db, { workspaceId: '2'.repeat(24) }).create(
    'tips-theirs'
  );
  assert.ok(mine && theirs, 'both pages made');
  const store = tipMessageStore(db);
  const order = 'a'.repeat(24);
  assert.equal(await store.save(mine.id, order, '  Thank you!  '), true);
  // One an order: a second is dropped, never replaces the first.
  assert.equal(await store.save(mine.id, order, 'Another'), false);
  // Not an order id, empty or too long: nothing kept.
  assert.equal(await store.save(mine.id, 'not-an-order', 'Hi'), false);
  assert.equal(await store.save(mine.id, 'b'.repeat(24), '   '), false);
  assert.equal(
    await store.save(mine.id, 'c'.repeat(24), 'x'.repeat(301)),
    false
  );
  assert.equal(await store.save(theirs.id, 'd'.repeat(24), 'Theirs'), true);

  const read = await store.read(mine.id, [
    order,
    'd'.repeat(24),
    'nope',
    order,
  ]);
  assert.deepEqual([...read], [[order, 'Thank you!']]);
  // More orders than one statement binds.
  const many = Array.from({ length: 200 }, (_, i) =>
    i.toString(16).padStart(24, '0')
  );
  assert.equal((await store.read(mine.id, [...many, order])).size, 1);

  // Only the order id, the page, the message and when: no name or email.
  const { results } = await db
    .prepare('SELECT * FROM tip_messages WHERE site_id = ?1')
    .bind(mine.id)
    .all<Record<string, unknown>>();
  assert.deepEqual(Object.keys(results[0]).sort(), [
    'created_at',
    'message',
    'order_id',
    'site_id',
  ]);
});

test('a creator types a tip jar’s amounts as fans read them (#1280)', () => {
  // Saved in minor units, typed in the currency's own.
  assert.equal(presetTyped(300, 'usd'), '3');
  assert.equal(presetTyped(250, 'usd'), '2.50');
  assert.equal(presetTyped(500, 'jpy'), '500');
  assert.equal(presetTyped(undefined, 'usd'), '');
  assert.equal(presetTyped('', 'usd'), '');
  assert.equal(presetFromTyped('3', 'usd'), 300);
  assert.equal(presetFromTyped('2.50', 'usd'), 250);
  assert.equal(presetFromTyped('2.5', 'usd'), 250);
  assert.equal(presetFromTyped('$3', 'usd'), 300);
  assert.equal(presetFromTyped('500', 'jpy'), 500);
  // Not an amount of that currency.
  assert.equal(presetFromTyped('2.505', 'usd'), null);
  assert.equal(presetFromTyped('5.5', 'jpy'), null);
  assert.equal(presetFromTyped('three', 'usd'), null);
  // Typed back the way it shows.
  for (const amount of DEFAULT_TIP_AMOUNTS)
    assert.equal(presetFromTyped(presetTyped(amount, 'usd'), 'usd'), amount);
});
