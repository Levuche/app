// The Membership section (#346) as a live page draws it, with ui's own
// pricing table: every Join is a link, the switch needs no script, and what
// it says comes from the confirmed terms. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import '../../test/load-ui.ts';
import { joinHref, membershipPlans, planPrice } from './membership-words.ts';
import { type MembershipTerms, plansOf } from './memberships.ts';

const { PricingTable } = await import('@levuche/ui');
const {
  keepAppOwned,
  readyProps,
  savedProps,
  sellsProduct,
  settingsProblems,
  takesMembersOnly,
} = await import('../blocks.ts');
const { noScriptProblems } = await import('../../test/no-script.ts');
const { BUYER_SELLING_WORDS, CREATOR_SELLING_WORDS } =
  await import('../selling-copy.ts');
const { productPriceWords } = await import('./service-words.ts');
const WORDS = BUYER_SELLING_WORDS.membership;

const TERMS: MembershipTerms = {
  trialDays: 7,
  tiers: [
    {
      id: 't1',
      name: 'Fan',
      perks: ['A post a week'],
      month: { variantId: 'v1', priceId: 'p1', amount: 500 },
      year: { variantId: 'v2', priceId: 'p2', amount: 5000 },
    },
    {
      id: 't2',
      name: 'Friend',
      perks: [],
      month: { variantId: 'v3', priceId: 'p3', amount: 1250 },
    },
  ],
};
const SELL = { itemId: 'a', variantId: 'b', priceId: 'c' };
const draw = (terms: MembershipTerms, buyHref?: string) =>
  renderToStaticMarkup(
    createElement(PricingTable, {
      plans: membershipPlans(terms, 'usd', WORDS, buyHref).map((plan) => ({
        ...plan,
        sell: SELL,
        ...(plan.yearlyPrice ? { yearlySell: SELL } : {}),
        ...(buyHref ? {} : { sellState: 'unavailable' as const }),
      })),
    })
  );

test('on a live page each tier and period links to its own buy page', () => {
  const html = draw(TERMS, '/buy/b1');
  assert.deepEqual(noScriptProblems(html), []);
  for (const { variantId } of plansOf(TERMS))
    assert.match(html, new RegExp(`href="/buy/b1\\?plan=${variantId}"`));
  for (const words of ['Fan', 'A post a week', '$5', '$50', '$12.50'])
    assert.ok(html.includes(words), words);
  assert.ok(html.includes(WORDS.trial(7)));
  assert.ok(html.includes(WORDS.renews.month));
  assert.ok(html.includes(WORDS.renews.year));
  assert.match(html, /data-period-switch/);
});

test('with one monthly tier there is no switch and no trial line', () => {
  const html = draw({ trialDays: 0, tiers: [TERMS.tiers[1]] }, '/buy/b1');
  assert.deepEqual(noScriptProblems(html), []);
  assert.doesNotMatch(html, /data-period-switch/);
  assert.doesNotMatch(html, /Free for/);
});

test('before it is on sale nothing on it can be joined', () => {
  assert.doesNotMatch(draw(TERMS), /href=/);
});

test('a save keeps the picked membership, as it does any product', () => {
  const type = 'pricing-table';
  const stored = { title: 'Join', sell: SELL };
  assert.deepEqual(savedProps(type, stored), stored);
  assert.equal(sellsProduct(type, stored), true);
  assert.equal(sellsProduct(type, { title: 'Join' }), false);
  // The panel never sends it, and can't change it.
  const next = savedProps(type, { title: 'Join us' });
  assert.ok(next);
  assert.deepEqual(keepAppOwned(type, next, stored), {
    title: 'Join us',
    sell: SELL,
  });
});

test('a section meant for members stays so through a save', () => {
  const type = 'text-block';
  const stored = { text: 'Hello', membersOnly: 'all' };
  assert.deepEqual(savedProps(type, stored), stored);
  // Everyone again is the setting left out; a value that says nobody knows
  // whom is refused, never saved as everyone.
  assert.deepEqual(savedProps(type, { text: 'Hello', membersOnly: null }), {
    text: 'Hello',
  });
  assert.equal(savedProps(type, { text: 'Hello', membersOnly: '' }), null);
  assert.equal(savedProps(type, { text: 'Hello', membersOnly: {} }), null);
  // An agent can't set it: who sees a section is the creator's to say.
  assert.equal(settingsProblems(type, { membersOnly: 'all' }).length, 1);
  assert.equal(takesMembersOnly(type), true);
  for (const other of [
    'creator-header',
    'form-section',
    'locked-link',
    'booking-card',
    'pricing-table',
    'pack-row',
  ])
    assert.equal(takesMembersOnly(other), false, other);
  // Nothing drawn gets the setting.
  assert.deepEqual(readyProps(type, stored).props, { text: 'Hello' });
});

test('how a membership’s price reads', () => {
  const [month, year] = plansOf(TERMS);
  assert.equal(planPrice(month, 'usd', WORDS), '$5 a month');
  assert.equal(planPrice(year, 'usd', WORDS), '$50 a year');
  const words = (membership: MembershipTerms) =>
    productPriceWords(
      { amount: 500, currency: 'usd', membership },
      CREATOR_SELLING_WORDS.price
    );
  assert.equal(words(TERMS), 'From $5 a month');
  assert.equal(
    words({ trialDays: 0, tiers: [TERMS.tiers[1]] }),
    '$12.50 a month'
  );
  assert.equal(joinHref('/buy/b1?ref=x', 'v1'), '/buy/b1?ref=x&plan=v1');
});
