// Paying for a site (#19): who counts as paid, which add-on sells a site,
// and how its price reads. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IAddOnOffer } from '@buildbase/sdk';
import {
  addOnOffer,
  buyStep,
  checkoutRefusal,
  formatPrice,
  hasPages,
  isPaid,
  mustBuyFor,
  PAGES_FEATURE,
  priceValue,
  paidWords,
  paymentHref,
  priceWords,
  shownPrice,
  refusalTag,
  siteOffer,
  whyNoCheckout,
  whyNotForSale,
} from './billing.ts';

const offer = (over: Partial<IAddOnOffer>): IAddOnOffer => ({
  id: 'o1',
  slug: 'page',
  name: 'Page',
  shape: 'lifetime',
  items: [{ itemSlug: 'site', itemKind: 'feature', quantityPerUnit: 1 }],
  maxPerSubject: 1,
  price: { currency: 'usd', amount: 900 },
  held: [],
  purchasable: true,
  ...over,
});

test('only an explicit site feature counts as paid', () => {
  const entitlement = (features: Record<string, boolean>) => ({
    entitlement: { features } as never,
  });
  assert.equal(isPaid(entitlement({ site: true })), true);
  assert.equal(isPaid(entitlement({ site: false })), false);
  assert.equal(isPaid(entitlement({ other: true })), false);
  assert.equal(isPaid({}), false);
  assert.equal(isPaid({ entitlement: undefined }), false);
});

test('the site add-on is found by what it grants, preferring one on sale', () => {
  const unrelated = offer({
    slug: 'extra',
    items: [{ itemSlug: 'stats', itemKind: 'feature', quantityPerUnit: 1 }],
  });
  const held = offer({ slug: 'old', purchasable: false });
  const onSale = offer({ slug: 'page-2' });
  assert.equal(siteOffer([unrelated, held, onSale])?.slug, 'page-2');
  assert.equal(siteOffer([unrelated, held])?.slug, 'old');
  assert.equal(siteOffer([unrelated]), null);
  assert.equal(
    siteOffer([
      offer({
        items: [{ itemSlug: 'site', itemKind: 'limit', quantityPerUnit: 1 }],
      }),
    ]),
    null
  );
});

const granting = (slug: string, price: number, ...features: string[]) =>
  offer({
    slug,
    price: { currency: 'usd', amount: price },
    items: features.map((itemSlug) => ({
      itemSlug,
      itemKind: 'feature' as const,
      quantityPerUnit: 1,
    })),
  });
const ONE = granting('one', 900, 'site');
const SEVERAL = granting('several', 2900, 'site', 'pages');
const MORE = granting('more', 2000, 'pages');

test('one page’s button never sells several, whatever the order (#6)', () => {
  assert.equal(siteOffer([SEVERAL, ONE])?.slug, 'one');
  assert.equal(siteOffer([ONE, SEVERAL])?.slug, 'one');
  // With only the add-on for several on sale, one page isn't.
  assert.equal(siteOffer([SEVERAL]), null);
});

test('several pages are bought with the site, or beside it once it’s bought', () => {
  const pages = (offers: IAddOnOffer[], paid: boolean) =>
    addOnOffer(offers, PAGES_FEATURE, { paid })?.slug ?? null;
  assert.equal(pages([ONE, MORE, SEVERAL], false), 'several');
  // More pages alone would leave a new site unable to go live.
  assert.equal(pages([ONE, MORE], false), null);
  assert.equal(pages([ONE, SEVERAL, MORE], true), 'more');
  // With no add-on of its own, a bought page takes the one for several.
  assert.equal(pages([ONE, SEVERAL], true), 'several');
});

test('what a site has to buy follows how many pages it goes live with', () => {
  const none = { paid: false, pagesOwned: false };
  const page = { paid: true, pagesOwned: false };
  const both = { paid: true, pagesOwned: true };
  assert.deepEqual(
    [none, page, both].map((has) => mustBuyFor(has, 1)),
    ['site', null, null]
  );
  assert.deepEqual(
    [none, page, both].map((has) => mustBuyFor(has, 2)),
    ['pages', 'pages', null]
  );
  // More pages kept, the page itself refunded: one page's price brings it
  // all back, not the price of both.
  const more = { paid: false, pagesOwned: true };
  assert.deepEqual(
    [1, 2].map((pages) => mustBuyFor(more, pages)),
    ['site', 'site']
  );
  assert.equal(hasPages({}), false);
  assert.equal(
    hasPages({ entitlement: { features: { pages: true } } as never }),
    true
  );
});

test('prices read in the currency’s own units', () => {
  assert.equal(formatPrice({ amount: 900, currency: 'usd' }), '$9');
  assert.equal(formatPrice({ amount: 1250, currency: 'EUR' }), '€12.50');
  assert.equal(formatPrice({ amount: 900, currency: 'jpy' }), '¥900');
});

test('a bought page is never offered for sale again', () => {
  const known = true;
  assert.equal(buyStep({ paid: true, known, done: undefined }), null);
  assert.equal(buyStep({ paid: true, known, done: 'paid' }), null);
  assert.equal(buyStep({ paid: false, known, done: undefined }), 'buy');
  assert.equal(buyStep({ paid: false, known, done: 'not-paid' }), 'buy');
});

test('right after paying, before Buildbase switches the page on, nothing more is sold', () => {
  assert.equal(
    buyStep({ paid: false, known: true, done: 'paid' }),
    'confirming'
  );
});

test('with no answer from Buildbase about the page, it isn’t sold', () => {
  assert.equal(
    buyStep({ paid: false, known: false, done: undefined }),
    'cant-check'
  );
  assert.equal(
    buyStep({ paid: false, known: false, done: 'paid' }),
    'cant-check'
  );
});

test('a reason it can’t be bought says what to do', () => {
  assert.match(
    whyNotForSale({ reason: 'max_per_subject_reached' }),
    /already been bought/
  );
  assert.match(whyNotForSale(null), /isn’t open right now/);
});

test('the price says how long it lasts', () => {
  const base = { price: { amount: 900, currency: 'usd' } };
  assert.equal(priceWords({ ...base, shape: 'lifetime' }), '$9, paid once');
  assert.equal(
    priceWords({ ...base, shape: 'one_time', validityDays: 30 }),
    '$9 for 30 days'
  );
  // A year, as the own-domain extra is sold (#590).
  assert.equal(
    priceWords({ ...base, shape: 'one_time', validityDays: 365 }),
    '$9 a year'
  );
  assert.equal(
    priceWords({
      price: { amount: 900, currency: 'usd', interval: 'yearly' },
      shape: 'recurring',
    }),
    '$9 a year'
  );
  assert.equal(priceWords({ price: null, shape: 'lifetime' }), null);
});

test('a refused checkout keeps what Buildbase said', () => {
  const error = Object.assign(new Error('Payments are not set up'), {
    status: 409,
    code: 'STRIPE_NOT_CONNECTED',
  });
  assert.deepEqual(checkoutRefusal(error), {
    status: 409,
    code: 'STRIPE_NOT_CONNECTED',
    reason: null,
    message: 'Payments are not set up',
  });
  assert.equal(checkoutRefusal(null).message, 'unknown');
  assert.equal(checkoutRefusal('boom').message, 'boom');
});

test('only a code or a status goes in the address', () => {
  assert.equal(
    refusalTag({ status: 409, code: 'STRIPE_NOT_CONNECTED' }),
    'STRIPE_NOT_CONNECTED'
  );
  assert.equal(refusalTag({ status: 502, code: null }), '502');
  assert.equal(refusalTag({ status: 400, code: 'not a code <b>' }), '400');
  assert.equal(refusalTag({ status: null, code: null }), null);
});

test('the page says why the checkout did not open', () => {
  assert.equal(
    whyNoCheckout(undefined),
    'The checkout didn’t open. Reload the page and try again.'
  );
  assert.match(whyNoCheckout('STRIPE_NOT_CONNECTED'), /aren’t set up/);
  assert.match(
    whyNoCheckout('STRIPE_NOT_CONNECTED'),
    /Buildbase said STRIPE_NOT_CONNECTED/
  );
  assert.match(whyNoCheckout('SOME_NEW_CODE'), /Buildbase said SOME_NEW_CODE/);
  assert.match(whyNoCheckout('500'), /error 500/);
  assert.equal(
    whyNoCheckout('<script>'),
    'The checkout didn’t open. Reload the page and try again.'
  );
});

test('a button sends the price it shows, amount and currency', () => {
  assert.equal(shownPrice({ amount: 900, currency: 'usd' }), 'usd 900');
  assert.equal(shownPrice({ amount: 90000, currency: 'INR' }), 'inr 90000');
});

test('priceValue gives major units for analytics', () => {
  assert.equal(priceValue({ amount: 900, currency: 'usd' }), 9);
  assert.equal(priceValue({ amount: 900, currency: 'JPY' }), 900);
  assert.equal(priceValue({ amount: 1250, currency: 'not-a-code' }), 12.5);
});

test('Home and Settings say whether a page is bought in the same words', () => {
  assert.equal(paidWords(true), 'Bought');
  assert.equal(paidWords(false), 'Not bought yet');
  // Home's words open Payment in Settings, already open (#699).
  assert.equal(
    paymentHref('ws_1'),
    '/sites/ws_1/settings?open=payment#payment'
  );
});
