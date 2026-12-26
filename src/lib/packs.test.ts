// Section packs (#196): owned packs read with strictAbsent and failing
// closed, each pack's offer found by the feature it grants, the lock's
// words with the offer's price, and what Settings says after a checkout.
// Amounts here are made up, not prices. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IAddOnOffer, IWorkspace } from '@buildbase/sdk';
import { formatPrice, priceWords } from './billing.ts';
import { ownedPacks } from './owned-packs.ts';
import {
  isAddOnFeature,
  packFeature,
  packLockLine,
  packNote,
  packOfFeature,
  packOutcome,
  PACKS,
  packsPath,
  packsOnShow,
  packsRowShown,
  packsShown,
} from './packs.ts';

/** A made-up amount, not a price. */
const MADE_UP = { currency: 'usd', amount: 4321 };

const offer = (
  feature: string,
  over: Partial<IAddOnOffer> = {}
): IAddOnOffer => ({
  id: `o-${feature}`,
  slug: `anything-${feature}`,
  name: 'Whatever the console calls it',
  shape: 'lifetime',
  items: [{ itemSlug: feature, itemKind: 'feature', quantityPerUnit: 1 }],
  maxPerSubject: 1,
  price: MADE_UP,
  held: [],
  purchasable: true,
  ...over,
});

const entitlement = (over: object) => over as IWorkspace['entitlement'];

test('each pack has its own feature, and only the page and packs are sold', () => {
  assert.deepEqual(PACKS.map(packFeature), [
    'pack-growth',
    'pack-media',
    'pack-feeds',
    'pack-developer',
  ]);
  for (const pack of PACKS)
    assert.equal(packOfFeature(packFeature(pack)), pack);
  assert.equal(packOfFeature('pack-core'), null);
  assert.equal(packOfFeature('site'), null);
  assert.equal(isAddOnFeature('site'), true);
  assert.equal(isAddOnFeature('pack-media'), true);
  for (const other of ['pack-core', 'pack-', 'levuche', '', 7, null])
    assert.equal(isAddOnFeature(other), false, String(other));
});

test('owned packs are read with strictAbsent and fail closed', () => {
  // Only an explicit yes owns a pack; a pack the answer doesn't name is
  // locked, not "unknown".
  const some = ownedPacks(
    entitlement({
      planSlug: null,
      standing: 'none',
      features: { site: true, 'pack-media': true, 'pack-growth': false },
    })
  );
  assert.equal(some.known, true);
  assert.deepEqual(some.known && [...some.owned], ['media']);

  const none = ownedPacks(
    entitlement({ planSlug: 'grow', standing: 'entitled', features: {} })
  );
  assert.deepEqual(none.known && [...none.owned], []);

  // No answer Buildbase composed (no standing, no plan) or none at all:
  // not known, so nothing is owned and nothing is sold.
  assert.deepEqual(
    ownedPacks(entitlement({ features: { 'pack-media': true } })),
    { known: false }
  );
  assert.deepEqual(ownedPacks(undefined), { known: false });
});

test('a pack’s offer is found by the feature it grants, with its price', () => {
  const known = { known: true as const, owned: new Set(['growth'] as const) };
  const shown = packsShown(known, [
    offer('site', { price: { currency: 'usd', amount: 1 } }),
    offer('pack-growth'),
    offer('pack-media', { purchasable: false }),
    offer('pack-media'),
    offer('pack-feeds', { price: null }),
  ]);
  const by = Object.fromEntries(shown.map((one) => [one.pack, one]));
  assert.equal(by.growth.owned, true);
  assert.equal(by.growth.price, null);
  assert.equal(by.media.owned, false);
  assert.equal(by.media.price, formatPrice(MADE_UP));
  assert.equal(by.feeds.price, null);
  assert.equal(by.feeds.notForSale, true);
  assert.equal(by.developer.price, null);
  assert.equal(by.developer.notForSale, true);

  // A pack sold another way says so in its price.
  const monthly = offer('pack-media', {
    shape: 'recurring',
    price: { ...MADE_UP, interval: 'monthly' },
  });
  const [, media] = packsShown({ known: true, owned: new Set() }, [monthly]);
  assert.equal(media.price, priceWords(monthly));

  // Only the pack it owns and the one it can buy are on show (#660).
  assert.deepEqual(
    packsOnShow(shown).map((one) => one.pack),
    ['growth', 'media']
  );
  assert.deepEqual(
    packsOnShow(packsShown({ known: true, owned: new Set() }, null)),
    []
  );
  assert.deepEqual(packsOnShow(packsShown({ known: false }, [])), []);
  // Settings has its row for those, or when it can't tell; never for
  // packs nobody can buy yet (#667).
  assert.equal(packsRowShown(shown), true);
  assert.equal(packsRowShown(packsShown({ known: false }, [])), true);
  assert.equal(
    packsRowShown(packsShown({ known: true, owned: new Set() }, null)),
    false
  );

  // Offers that couldn't be listed: no price, nothing for sale.
  assert.ok(
    packsShown({ known: true, owned: new Set() }, null).every(
      (one) => one.price === null && one.notForSale
    )
  );
  // Packs that can't be read: none owned, none priced.
  assert.ok(
    packsShown({ known: false }, [offer('pack-media')]).every(
      (one) => one.owned === null && one.price === null
    )
  );
});

test('the lock reads “[Pack] pack · [price] for this page”', () => {
  const price = formatPrice(MADE_UP);
  assert.equal(
    packLockLine({ name: 'Media pack', owned: false, price }),
    `Media pack · ${price} for this page`
  );
  assert.equal(
    packLockLine({ name: 'Media pack', owned: false, price: null }),
    'Media pack'
  );
  assert.equal(
    packLockLine({ name: 'Media pack', owned: null, price: null }),
    'Media pack'
  );
  assert.equal(
    packLockLine({ name: 'Media pack', owned: true, price: null }),
    'Media pack · on this page'
  );
  assert.match(
    packNote({ name: 'Media pack', owned: false, price }),
    /Settings, under Section packs/
  );
  assert.match(
    packNote({ name: 'Media pack', owned: null, price: null }),
    /can’t be checked/
  );
});

test('coming back from a pack’s checkout', () => {
  const owns = { known: true as const, owned: new Set(['media'] as const) };
  const not = { known: true as const, owned: new Set<never>() };
  assert.equal(
    packOutcome('pack-paid', 'media', owns),
    'Thanks, the Media pack is yours for this page.'
  );
  // Not owned yet: never "yours".
  assert.match(String(packOutcome('pack-paid', 'media', not)), /confirmed/);
  assert.match(
    String(packOutcome('pack-paid', 'media', { known: false })),
    /confirmed/
  );
  assert.match(String(packOutcome('pack-not-paid', 'media', not)), /nothing/);
  assert.match(String(packOutcome('pack-not-allowed', 'media', not)), /admins/);
  assert.match(
    String(packOutcome('pack-not-sold-here', 'media', not)),
    /country or region/
  );
  assert.match(String(packOutcome('pack-unknown', 'media', not)), /checked/);
  assert.match(
    String(packOutcome('pack-not-bought', 'media', not, 'STRIPE_X')),
    /STRIPE_X/
  );
  // A link can't make the page say anything else.
  assert.doesNotMatch(
    String(packOutcome('pack-not-bought', 'media', not, '<b>hi</b>')),
    /<b>/
  );
  assert.equal(packOutcome('pack-paid', 'core', owns), null);
  assert.equal(packOutcome('paid', 'media', owns), null);
  assert.equal(packOutcome(undefined, undefined, owns), null);
});

test('a pack’s checkout comes back to Settings > Section packs', () => {
  assert.equal(
    packsPath('a'.repeat(24), 'paid', 'media'),
    `/sites/${'a'.repeat(24)}/settings?open=packs&done=pack-paid&pack=media#packs`
  );
  assert.equal(
    packsPath('a'.repeat(24)),
    `/sites/${'a'.repeat(24)}/settings?open=packs#packs`
  );
});
