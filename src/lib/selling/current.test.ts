// Whether a creator's Put on sale press and Seller terms still hold
// (current.ts, #186), and the three switches (switches.ts). Pure, so no
// database. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  type AgreementVersion,
  CARD_KEYS,
  cardCurrent,
  pageTermsCurrent,
  type SaleCard,
} from './current.ts';
import { sellingOpen, sellingVisible } from './switches.ts';

const card: SaleCard = {
  itemId: '64b000000000000000000001',
  variantId: 'default',
  priceId: 'usd-1200',
  amount: 1200,
  currency: 'usd',
  typeKey: 'download',
};

const changed: { [K in keyof SaleCard]: SaleCard[K] } = {
  itemId: '64b000000000000000000002',
  variantId: 'large',
  priceId: 'usd-1500',
  amount: 1500,
  currency: 'eur',
  typeKey: 'course',
};

test('a press holds while the section sells the same thing at the same price', () => {
  assert.equal(cardCurrent(card, { ...card }), true);
  // Currencies are compared without case.
  assert.equal(cardCurrent(card, { ...card, currency: 'USD' }), true);
});

test('changing any one key of the card makes the press stale', () => {
  assert.deepEqual(
    [...CARD_KEYS],
    ['itemId', 'variantId', 'priceId', 'amount', 'currency', 'typeKey']
  );
  for (const key of CARD_KEYS)
    assert.equal(
      cardCurrent(card, { ...card, [key]: changed[key] }),
      false,
      `${key} changed`
    );
});

test('a press never made, or a section with nothing on sale, is not current', () => {
  assert.equal(cardCurrent(null, card), false);
  assert.equal(cardCurrent(card, null), false);
  assert.equal(cardCurrent(undefined, undefined), false);
});

test('nothing but the six keys counts: extra fields change nothing', () => {
  const pressed = { ...card, feeRuleHash: 'a'.repeat(64), termsVersion: '1' };
  const now = { ...card, feeRuleHash: 'b'.repeat(64), termsVersion: '2' };
  assert.equal(cardCurrent(pressed, now), true);
});

const hash = (n: number) => String(n).repeat(64).slice(0, 64);
const versions: AgreementVersion[] = [
  {
    version: '2026-12-01',
    effectiveAt: '2026-12-01T00:00:00.000Z',
    textHash: hash(1),
  },
  {
    version: '2027-02-01',
    effectiveAt: '2027-02-01T00:00:00.000Z',
    textHash: hash(2),
  },
];
const before = new Date('2027-01-15T00:00:00.000Z');
const after = new Date('2027-03-01T00:00:00.000Z');

test('the accepted version in effect, with the text shown, is current', () => {
  assert.deepEqual(
    pageTermsCurrent(
      { version: '2026-12-01', textHash: hash(1) },
      versions,
      before
    ),
    { current: true, version: '2026-12-01' }
  );
});

test('a version not yet in effect does not count until its day', () => {
  // Accepting the next one early doesn't make the page current before it.
  assert.deepEqual(
    pageTermsCurrent(
      { version: '2027-02-01', textHash: hash(2) },
      versions,
      before
    ),
    { current: false, reason: 'new-version', version: '2026-12-01' }
  );
  assert.deepEqual(
    pageTermsCurrent(
      { version: '2027-02-01', textHash: hash(2) },
      versions,
      after
    ),
    { current: true, version: '2027-02-01' }
  );
});

test('a new version in effect, no acceptance or no version is stale', () => {
  assert.deepEqual(
    pageTermsCurrent(
      { version: '2026-12-01', textHash: hash(1) },
      versions,
      after
    ),
    { current: false, reason: 'new-version', version: '2027-02-01' }
  );
  assert.deepEqual(pageTermsCurrent(null, versions, after), {
    current: false,
    reason: 'not-accepted',
    version: '2027-02-01',
  });
  assert.deepEqual(
    pageTermsCurrent(null, versions, new Date('2026-01-01T00:00:00.000Z')),
    { current: false, reason: 'no-version', version: null }
  );
});

test('a known version whose text changed fails closed', () => {
  assert.deepEqual(
    pageTermsCurrent(
      { version: '2026-12-01', textHash: hash(3) },
      versions,
      before
    ),
    { current: false, reason: 'text-changed', version: '2026-12-01' }
  );
});

test('a terms bump leaves every card current and only the terms stale', () => {
  const accepted = { version: '2026-12-01', textHash: hash(1) };
  const cards = [card, { ...card, itemId: changed.itemId }];
  assert.ok(cards.every((one) => cardCurrent(one, { ...one })));
  assert.equal(pageTermsCurrent(accepted, versions, before).current, true);
  // The bump takes effect: the presses still hold, the page's terms don't.
  assert.ok(cards.every((one) => cardCurrent(one, { ...one })));
  assert.equal(pageTermsCurrent(accepted, versions, after).current, false);
});

test('a page takes orders only with every switch on, and shows sections without the kill switch', () => {
  for (const built of [true, false])
    for (const killSwitchOn of [true, false])
      for (const sellingAllowed of [true, false]) {
        const env = built ? { SELLING: 'on' } : {};
        assert.equal(
          sellingOpen({ sellingAllowed }, { env, killSwitchOn }),
          built && killSwitchOn && sellingAllowed,
          JSON.stringify({ built, killSwitchOn, sellingAllowed })
        );
        assert.equal(
          sellingVisible({ sellingAllowed }, env),
          built && sellingAllowed
        );
      }
  // Only the exact word turns the deploy's setting on.
  assert.equal(
    sellingVisible({ sellingAllowed: true }, { SELLING: 'yes' }),
    false
  );
});
