// Policies a creator writes (#10): fields, addresses and where each stands.
// Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  checkPolicyFields,
  freeSlug,
  hintsLeft,
  hintsLeftWords,
  isPolicyKind,
  MAX_POLICY_TEXT,
  MAX_POLICY_TITLE,
  POLICY_KINDS,
  POLICY_SUGGESTIONS,
  policyNote,
  policyStanding,
  policyState,
  RESERVED_POLICY_SLUGS,
  slugError,
  slugFrom,
  STARTING_TEXT,
  SUGGESTED_KINDS,
} from './policies.ts';
import { pagePathError } from './site-pages.ts';

test('a title makes an address of small letters, numbers and dashes', () => {
  assert.equal(slugFrom('Shipping & Returns!'), 'shipping-returns');
  assert.equal(slugFrom('  Política de privacidad '), 'politica-de-privacidad');
  assert.equal(slugFrom('Über uns 2026'), 'uber-uns-2026');
  assert.equal(slugFrom('!!!'), '');
  assert.equal(slugFrom('a'.repeat(60)).length, 40);
  assert.equal(slugFrom(`${'a'.repeat(39)} b`), 'a'.repeat(39));
});

test('an address has to be free and well formed', () => {
  assert.equal(slugError('privacy'), null);
  assert.equal(slugError('shipping-and-returns'), null);
  assert.match(slugError('') ?? '', /address/);
  assert.match(slugError('Privacy') ?? '', /small letters/);
  assert.match(slugError('robots.txt') ?? '', /small letters/);
  assert.match(slugError('-privacy') ?? '', /small letters/);
  assert.match(slugError('a--b') ?? '', /small letters/);
  assert.match(slugError('a'.repeat(41)) ?? '', /40/);
  assert.match(slugError('report') ?? '', /kept for Levuche/);
  // Selling's addresses on every creator page (#259).
  for (const slug of [
    'buy',
    'order',
    'checkout',
    'download',
    'affiliates',
    'account',
    'access',
  ])
    assert.match(slugError(slug) ?? '', /kept for Levuche/, slug);
  // A policy titled "Order" or "Buy" gets the next free address instead.
  assert.equal(freeSlug('order', new Set()), 'order-2');
  assert.equal(freeSlug('buy', new Set(['buy-2'])), 'buy-3');
  assert.match(slugError('shop', new Set(['shop'])) ?? '', /Another/);
  for (const slug of RESERVED_POLICY_SLUGS)
    assert.notEqual(slugError(slug), null);
});

test("the addresses of Levuche's buyer and seller pages are kept back", () => {
  const kept = `accounts cancel claim closed downloads earnings files inbox invoice
    invoices logout messages orders payment payments payouts purchases
    receipt receipts request requests sign-in sign-out signin signout
    stop-emails`;
  for (const slug of kept.split(/\s+/)) {
    assert.match(slugError(slug) ?? '', /kept for Levuche/, slug);
    assert.match(pagePathError(slug) ?? '', /kept for Levuche/, slug);
  }
  // A creator may well want one of these.
  for (const slug of ['courses', 'tickets', 'membership', 'support', 'shop'])
    assert.equal(slugError(slug), null, slug);
});

test('a policy keeps the address it has, kept for Levuche since or not', () => {
  const form = { title: 'Messages', slug: 'messages', body: 'Write to us.' };
  const own = new Set(['messages']);
  assert.equal(checkPolicyFields(form, new Set(), own).errors, undefined);
  assert.match(checkPolicyFields(form).errors?.slug ?? '', /kept for Levuche/);
  // Its own is still refused when another policy or page has it.
  assert.match(slugError('messages', own, own) ?? '', /Another/);
});

test('every suggested policy has a free address and starting text', () => {
  assert.deepEqual(SUGGESTED_KINDS, [
    'privacy',
    'terms',
    'refund',
    'notice',
    'shipping',
  ]);
  for (const kind of SUGGESTED_KINDS) {
    const suggestion = POLICY_SUGGESTIONS[kind];
    assert.equal(slugError(suggestion.slug), null, kind);
    assert.ok(
      checkPolicyFields({ ...suggestion, body: STARTING_TEXT[kind] }).fields
    );
  }
  for (const kind of POLICY_KINDS) {
    assert.equal(isPolicyKind(kind), true);
    // Headings and hints, never legal wording or HTML.
    assert.match(STARTING_TEXT[kind], /^## /);
    assert.doesNotMatch(STARTING_TEXT[kind], /<|compliant/i);
  }
  assert.equal(isPolicyKind('cookies'), false);
});

test('the form keeps tidy fields, or says what to fix', () => {
  const ok = checkPolicyFields({
    title: '  Shipping   and returns ',
    description: ' Where it goes\n and when. ',
    slug: ' Shipping ',
    body: '## Where\r\nEverywhere.\n\n\n',
  });
  assert.deepEqual(ok.fields, {
    title: 'Shipping and returns',
    description: 'Where it goes and when.',
    slug: 'shipping',
    body: '## Where\nEverywhere.',
  });
  const bad = checkPolicyFields(
    {
      title: 'x'.repeat(MAX_POLICY_TITLE + 1),
      description: 'x'.repeat(301),
      slug: 'terms',
      body: 'x'.repeat(MAX_POLICY_TEXT + 1),
    },
    new Set(['terms'])
  );
  assert.deepEqual(Object.keys(bad.errors ?? {}).sort(), [
    'body',
    'description',
    'slug',
    'title',
  ]);
  assert.match(checkPolicyFields({ slug: 'a' }).errors?.title ?? '', /title/);
  // Anything that isn't text reads as empty.
  assert.ok(checkPolicyFields({ title: 3, slug: 'a' }).errors?.title);
});

test('a note is one line, or none', () => {
  assert.equal(policyNote('  Added\nEU visitors '), 'Added EU visitors');
  assert.equal(policyNote('   '), null);
  assert.equal(policyNote(undefined), null);
  assert.equal(policyNote('x'.repeat(300))?.length, 200);
});

test('the list says what the page shows and what is newer', () => {
  const v1 = { number: 1, publishedAt: '2026-12-01T10:00:00.000Z' };
  const v2 = { number: 2, publishedAt: '2026-12-12T23:30:00.000Z' };
  assert.deepEqual(policyStanding({ draft: true, newest: null, live: null }), {
    live: 'Not on your page yet',
    newer: 'Draft',
  });
  assert.deepEqual(policyStanding({ draft: false, newest: v1, live: null }), {
    live: 'Not on your page yet',
    newer: 'Version 1, published 1 Dec 2026',
  });
  assert.deepEqual(policyStanding({ draft: false, newest: v1, live: v1 }), {
    live: 'Version 1, from 1 Dec 2026',
    newer: null,
  });
  assert.deepEqual(policyStanding({ draft: true, newest: v2, live: v1 }), {
    live: 'Version 1, from 1 Dec 2026',
    newer: 'Version 2, published 12 Dec 2026, not on your page yet · Draft',
  });
});

test('a written policy’s card says where it stands in one line', () => {
  const v = (number: number) => ({
    number,
    publishedAt: '2026-12-02T10:00:00Z',
  });
  assert.equal(
    policyState({ draft: true, newest: null, live: null }),
    'Draft, not on your page yet.'
  );
  assert.equal(
    policyState({ draft: true, newest: null, live: null }, true),
    'Draft, not on your page yet. Until it is, your page shows your link instead.'
  );
  assert.equal(
    policyState({ draft: false, newest: v(1), live: v(1) }),
    'On your page: version 1.'
  );
  assert.equal(
    policyState({ draft: false, newest: v(1), live: null }),
    'Version 1 is published, not on your page yet.'
  );
  assert.equal(
    policyState({ draft: true, newest: v(3), live: v(2) }, true),
    'On your page: version 2. Version 3 is published, not on your page yet. You’re writing a new draft.'
  );
});

test('a policy with the starting hints left names their headings (#517)', () => {
  assert.deepEqual(hintsLeft(STARTING_TEXT.refund), [
    'When I give refunds',
    'How to ask',
    'How long it takes',
  ]);
  const half = STARTING_TEXT.refund.replace(
    'Say how buyers ask for a refund and what to include.',
    'Email me with your order number.'
  );
  assert.deepEqual(hintsLeft(half), [
    'When I give refunds',
    'How long it takes',
  ]);
  assert.match(
    hintsLeftWords(hintsLeft(half)),
    /“When I give refunds” and “How long it takes”\.$/
  );
  for (const text of Object.values(STARTING_TEXT))
    assert.ok(hintsLeft(text).length > 0);
  assert.deepEqual(hintsLeft('## Refunds\nWithin 30 days.'), []);
});
