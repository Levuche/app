// The "Get your own page" badge (#8) and the no-badge add-on: what Settings
// offers, who may hide it, and what it says after the checkout. Run with
// `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IAddOnOffer } from '@buildbase/sdk';
import { badgeOutcome, badgePath, badgeShown, mayHideBadge } from './badge.ts';
import { isSoldFeature } from './packs.ts';

const offer = (over: Partial<IAddOnOffer> = {}) =>
  ({
    id: 'offer-no-badge',
    slug: 'whatever-the-console-calls-it',
    name: 'No badge',
    shape: 'recurring',
    items: [{ itemSlug: 'no-badge', itemKind: 'feature', quantityPerUnit: 1 }],
    price: { currency: 'usd', amount: 100, interval: 'yearly' },
    purchasable: true,
    ...over,
  }) as unknown as IAddOnOffer;

test('the add-on is found by what it grants, and priced while it can be bought', () => {
  assert.deepEqual(badgeShown(false, [offer()]), {
    owned: false,
    price: '$1 a year',
    asked: 'usd 100',
    until: null,
  });
  // Unknown: nothing is priced or sold.
  assert.deepEqual(badgeShown(null, [offer()]), {
    owned: null,
    price: null,
    asked: null,
    until: null,
  });
  // Not on sale, or not listed.
  assert.equal(badgeShown(false, [offer({ purchasable: false })]).price, null);
  assert.equal(badgeShown(false, null).price, null);
  assert.equal(badgeShown(false, []).price, null);
});

test('a page holding a year sees when it ends, and can renew up to the cap', () => {
  const row = (expiresAt: string, status = 'active') => ({
    id: `g-${expiresAt}`,
    itemSlug: 'no-badge',
    itemKind: 'feature',
    status,
    expiresAt,
  });
  const yearly = (held: unknown[], purchasable = true) =>
    offer({
      shape: 'one_time',
      validityDays: 365,
      price: { currency: 'usd', amount: 100 },
      held,
      purchasable,
    } as unknown as Partial<IAddOnOffer>);
  // One year held: the next can be bought now, and it says when this ends.
  assert.deepEqual(
    badgeShown(true, [yearly([row('2027-12-08T00:00:00.000Z')])]),
    {
      owned: true,
      price: '$1 a year',
      asked: 'usd 100',
      until: '2027-12-08T00:00:00.000Z',
    }
  );
  // Two held: Buildbase sells no third; the latest end counts, and a row
  // still being paid doesn't.
  assert.deepEqual(
    badgeShown(true, [
      yearly(
        [
          row('2027-12-08T00:00:00.000Z'),
          row('2028-12-07T00:00:00.000Z'),
          row('2029-12-07T00:00:00.000Z', 'pending'),
        ],
        false
      ),
    ]),
    { owned: true, price: null, asked: null, until: '2028-12-07T00:00:00.000Z' }
  );
});

test('showing the badge is always allowed; hiding needs the add-on', () => {
  assert.equal(mayHideBadge(true, null), true);
  assert.equal(mayHideBadge(true, false), true);
  assert.equal(mayHideBadge(false, true), true);
  // Fail closed: not held, or not known.
  assert.equal(mayHideBadge(false, false), false);
  assert.equal(mayHideBadge(false, null), false);
});

test('no-badge is an add-on the app sells', () => {
  assert.equal(isSoldFeature('no-badge'), true);
  assert.equal(isSoldFeature('no-badges'), false);
});

test('the buy comes back to Settings > Footer, saying what happened', () => {
  assert.equal(
    badgePath('ws1', 'paid'),
    '/sites/ws1/settings?open=footer&done=badge-paid#footer'
  );
  assert.equal(badgePath('ws1'), '/sites/ws1/settings?open=footer#footer');
  assert.match(
    badgeOutcome('badge-paid', true, undefined)!,
    /hide the badge and “Made with Levuche” now/
  );
  assert.match(badgeOutcome('badge-paid', false, undefined)!, /confirmed/);
  assert.match(badgeOutcome('badge-not-paid', false)!, /nothing was charged/);
  assert.match(
    badgeOutcome('badge-not-bought', false, 'CARD_DECLINED')!,
    /CARD_DECLINED/
  );
  // A tag that isn't a code is never shown.
  assert.doesNotMatch(
    badgeOutcome('badge-not-bought', false, '<b>x</b>')!,
    /<b>/
  );
  assert.match(
    badgeOutcome('badge-not-sold-here', false)!,
    /doesn’t sell in your country or region/
  );
  assert.equal(badgeOutcome('paid', true), null);
  assert.equal(badgeOutcome(undefined, true), null);
});
