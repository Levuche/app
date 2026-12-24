// Calls and sessions (#369): the item's times as Buildbase gives them, a
// booking's length, the defaults a new call starts with, and the Booking
// section, which sells only once it has a call. Every amount is made up.
// Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../../test/load-ui.ts';
import {
  callMinutes,
  callOf,
  allZones,
  isZone,
  zoneNow,
  lengthWords,
  newCallTimes,
  readCallTimes,
  spanWords,
  withCallPrice,
} from './calls.ts';
import type { LiveItem } from './gates.ts';

const {
  blockPanel,
  blockProblems,
  isSellingBlock,
  panelSettings,
  savedProps,
  keepAppOwned,
  sellsHere,
  settingsProblems,
  takesProduct,
} = await import('../blocks.ts');
const { sellingGates, sellingSections } = await import('./gates.ts');
const { pageProduct, pickedMinutes, pickRefusal, productItem, sectionTakes } =
  await import('./products.ts');
const { cardOf, readShown, saleCardState } = await import('./sale-card.ts');
const { readyBlocks } = await import('../page-overlays.ts');
const { CREATOR_SELLING_WORDS } = await import('../selling-copy.ts');
const { copiedBlocks } = await import('../showcase-copy.ts');
const { CALL, clear, draftOf, sell, sellingBlock, WORKSPACE } =
  await import('../../test/selling-gates.ts');

const BOOKING = {
  timeZone: 'Europe/London',
  slotMinutes: 45,
  bufferMinutes: 15,
  weekly: { mon: [{ from: '09:00', to: '17:00' }] },
  buyerCancel: { minutesBefore: 1440, refund: 'full' },
  buyerReschedule: { minutesBefore: 120, maxTimes: 1 },
};

const callItem = (over: Partial<LiveItem> = {}): LiveItem => ({
  id: 'item1',
  title: 'Portfolio review',
  typeKey: 'call',
  seller: { type: 'workspace', id: WORKSPACE },
  call: { ...CALL },
  variants: [
    { id: 'v1', prices: [{ id: 'p1', currency: 'usd', amount: 4321 }] },
  ],
  ...over,
});

test('an item’s times are read as Buildbase gives them, or not at all', () => {
  assert.deepEqual(readCallTimes(BOOKING), {
    timeZone: 'Europe/London',
    slotMinutes: 45,
    gapMinutes: 15,
    seats: 1,
    daysAhead: 60,
    cancel: { minutesBefore: 1440, refund: 'full' },
    move: { minutesBefore: 120, maxTimes: 1 },
  });
  // Rules left out mean buyers can't, never that they can.
  const bare = readCallTimes({ timeZone: 'UTC', slotMinutes: 30 });
  assert.equal(bare?.cancel, null);
  assert.equal(bare?.move, null);
  for (const bad of [
    null,
    {},
    { timeZone: 'Nowhere/Land', slotMinutes: 30 },
    { timeZone: 'UTC', slotMinutes: 0 },
    { timeZone: 'UTC' },
  ])
    assert.equal(readCallTimes(bad), null);
  // Only a call has times: a download with a stray calendar has none.
  assert.ok(callOf({ typeKey: 'call', booking: BOOKING }));
  assert.equal(callOf({ typeKey: 'download', booking: BOOKING }), null);
});

test('a booking’s length counts its slots and the gaps between them', () => {
  const times = { slotMinutes: 45, gapMinutes: 15 };
  assert.equal(callMinutes(times), 45);
  // Buildbase's own example: two 45-minute slots, 15 apart, is 105.
  assert.equal(callMinutes(times, 2), 105);
  assert.equal(lengthWords(30), '30 min');
  assert.equal(lengthWords(60), '1 hr');
  assert.equal(lengthWords(105), '1 hr 45 min');
  assert.equal(spanWords(1440), '24 hours');
  assert.equal(spanWords(2880), '2 days');
  assert.equal(spanWords(60), '1 hour');
  assert.equal(spanWords(45), '45 minutes');
});

test('a new call is saved with the price typed, and 0 makes it free', () => {
  // Buildbase's empty draft: a fixed price with no amount, which it refuses.
  const empty: {
    id: string;
    prices: { id: string; currency: string; mode: string; amount?: number }[];
  }[] = [
    { id: 'one', prices: [{ id: 'usd', currency: 'usd', mode: 'fixed' }] },
  ];
  assert.deepEqual(withCallPrice(empty, 4200), [
    {
      id: 'one',
      prices: [{ id: 'usd', currency: 'usd', mode: 'fixed', amount: 4200 }],
    },
  ]);
  assert.deepEqual(withCallPrice(withCallPrice(empty, 4200), 0), [
    { id: 'one', prices: [{ id: 'usd', currency: 'usd', mode: 'free' }] },
  ]);
});

test('a new call starts with rules the app can read, in the zone given', () => {
  const times = readCallTimes(newCallTimes('Asia/Kolkata'));
  assert.equal(times?.timeZone, 'Asia/Kolkata');
  assert.equal(
    CREATOR_SELLING_WORDS.saleCard.call.rules(times!),
    'Buyers can cancel until 24 hours before and get all their money back. They can move it until 2 hours before, twice.'
  );
  assert.equal(
    CREATOR_SELLING_WORDS.saleCard.call.rules(times!, true),
    'Buyers can cancel until 24 hours before. They can move it until 2 hours before, twice.'
  );
  assert.equal(
    CREATOR_SELLING_WORDS.saleCard.call.rules({ cancel: null, move: null }),
    'Buyers can’t cancel on their own. They can’t move it to another time.'
  );
  assert.equal(isZone(''), false);
});

test('zones are offered once each, by the name in use now', () => {
  assert.equal(zoneNow('Asia/Calcutta'), 'Asia/Kolkata');
  assert.equal(zoneNow('Europe/Kiev'), 'Europe/Kyiv');
  assert.equal(zoneNow('Europe/London'), 'Europe/London');
  assert.equal(zoneNow('toString'), 'toString');
  const zones = allZones();
  for (const zone of ['Asia/Kolkata', 'Europe/London', 'UTC'])
    assert.ok(zones.includes(zone), zone);
  assert.ok(!zones.includes('Asia/Calcutta'));
  assert.equal(new Set(zones).size, zones.length);
  assert.ok(zones.every(isZone));
});

test('a Booking section is a plain card until it has a call', () => {
  const link = {
    type: 'booking-card',
    props: { title: 'Talk', price: 'Free', href: 'https://example.com/book' },
  };
  assert.equal(isSellingBlock('booking-card'), false);
  assert.equal(takesProduct('booking-card'), true);
  assert.equal(sellsHere(link), false);
  assert.deepEqual(sellingSections(draftOf({ id: 'b1', ...link })), []);
  assert.deepEqual(sellingGates(draftOf({ id: 'b1', ...link }), null), {
    state: 'free',
  });
  assert.deepEqual(blockProblems(link.type, link.props), []);
  // It draws for visitors with its own link, as before.
  const drawn = readyBlocks([{ id: 'b1', ...link }], false);
  assert.equal(drawn.length, 1);
  assert.equal(drawn[0].sells, undefined);

  // With a call it sells: off the live page unless it's on sale.
  const sells = { type: 'booking-card', props: { ...link.props, sell } };
  assert.equal(sellsHere(sells), true);
  assert.equal(sellingSections(draftOf({ id: 'b1', ...sells })).length, 1);
  assert.deepEqual(readyBlocks([{ id: 'b1', ...sells }], false), []);
  const onSale = readyBlocks([{ id: 'b1', ...sells }], false, new Set(['b1']));
  assert.equal(onSale[0].sells, true);
});

test('a price with no link and no call needs a fix, and a call clears it', () => {
  const props = { title: 'Talk', price: 'Made-up price' };
  assert.deepEqual(blockProblems('booking-card', props), [
    'Add a link where people can book, or remove the price.',
  ]);
  assert.deepEqual(blockProblems('booking-card', { ...props, sell }), []);
});

test('with a call, the panel leaves out what the call brings', () => {
  const { settings } = blockPanel('booking-card')!;
  const names = (props: unknown) =>
    panelSettings(settings, { type: 'booking-card', props }).map((f) => f.name);
  assert.deepEqual(
    names({}),
    settings.map((f) => f.name)
  );
  const left = names({ sell });
  for (const gone of ['price', 'duration', 'href'])
    assert.equal(left.includes(gone), false, gone);
  assert.ok(left.includes('title') && left.includes('buttonLabel'));
});

test('a save keeps the picked call, and only the creator picks one', () => {
  const stored = { title: 'Talk', sell };
  const typed = savedProps('booking-card', { title: 'Talk now' });
  assert.deepEqual(keepAppOwned('booking-card', typed!, stored), {
    title: 'Talk now',
    sell,
  });
  // A save that brings its own product never puts one on the page.
  const sent = savedProps('booking-card', { title: 'Talk', sell });
  assert.equal(keepAppOwned('booking-card', sent!, {}).sell, undefined);
  // An agent's `sell` is refused, and so is the price of a picked call.
  assert.equal(settingsProblems('booking-card', { sell }).length, 1);
  assert.equal(settingsProblems('booking-card', { price: '$1' }).length, 0);
  for (const name of ['price', 'duration', 'href'])
    assert.equal(
      settingsProblems('booking-card', { [name]: 'x' }, { sell }).length,
      1,
      name
    );
});

test('a Booking section lists only this page’s own calls', () => {
  const { types, modes } = sectionTakes('booking-card');
  const pick = (item: LiveItem) => pageProduct(item, WORKSPACE, types, modes);
  const product = pick(callItem());
  assert.equal(product?.title, 'Portfolio review');
  assert.equal(product?.call?.slotMinutes, 30);
  assert.equal(pickedMinutes({ sell }, productItem(product!, WORKSPACE)), 30);
  assert.equal(pick(callItem({ typeKey: 'download' })), null);
  assert.equal(pick(callItem({ call: null })), null);
  assert.equal(
    pick(callItem({ seller: { type: 'workspace', id: 'b'.repeat(24) } })),
    null
  );
  // A free call is one too; pay what you want isn't, and a paid call may
  // be limited to some countries where a free one can't.
  const priced = (price: LiveItem['variants'][number]['prices'][number]) =>
    callItem({ variants: [{ id: 'v1', prices: [price] }] });
  const free = priced({
    id: 'p1',
    currency: 'usd',
    amount: null,
    mode: 'free',
  });
  assert.equal(pick(free)?.priceMode, 'free');
  assert.equal(
    pick(
      priced({
        id: 'p1',
        currency: 'usd',
        amount: null,
        mode: 'pwyw',
        minimum: 100,
      })
    ),
    null
  );
  assert.equal(
    pickRefusal({ ...callItem(), buyerCountries: ['US'] }, modes),
    null
  );
  assert.equal(
    pickRefusal({ ...free, buyerCountries: ['US'] }, modes),
    'free-countries'
  );
});

test('sell-kind refuses a download on a Booking section, and a call elsewhere', () => {
  const codes = (type: string, typeKey: string) => {
    const context = clear();
    const item = context.items.item1!;
    item.typeKey = typeKey;
    if (typeKey !== 'call') delete item.call;
    const check = sellingGates(
      draftOf({ id: 'b1', type, props: { sell } }),
      context
    );
    return check.state === 'checked' ? check.gates.map((one) => one.code) : [];
  };
  assert.deepEqual(codes('booking-card', 'download'), ['sell-kind']);
  assert.deepEqual(codes('featured-pack', 'call'), ['sell-kind']);
  assert.deepEqual(codes('booking-card', 'call'), []);
  // A call whose times Buildbase didn't give can't be sold.
  const context = clear();
  context.items.item1!.call = null;
  const check = sellingGates(draftOf(sellingBlock()), context);
  assert.equal(check.state === 'checked' && check.gates[0].code, 'sell-kind');
});

test('the sale card holds a call to its length', () => {
  const { modes } = sectionTakes('booking-card');
  const now = cardOf(sell, callItem(), modes)!;
  assert.equal(now.minutes, 30);
  assert.equal(saleCardState(now, now), 'confirmed');
  const longer = cardOf(
    sell,
    callItem({ call: { ...CALL, slotMinutes: 45 } }),
    modes
  )!;
  assert.equal(saleCardState(now, longer), 'stale');
  // The press carries it back, and nothing but a whole length.
  const shown = { card: now, feeRuleHash: 'a'.repeat(64), termsVersion: '1' };
  assert.equal(readShown(shown)?.card.minutes, 30);
  assert.equal(readShown({ ...shown, card: { ...now, minutes: 1.5 } }), null);
});

test('a copied page keeps the card and never another page’s call', () => {
  const draft = {
    pages: [
      {
        path: '',
        isHome: true,
        blocks: [
          { id: 'b1', type: 'booking-card', props: { title: 'T', sell } },
        ],
      },
    ],
  } as never;
  assert.deepEqual(
    copiedBlocks(draft).map((block) => block.props),
    [{ title: 'T' }]
  );
});
