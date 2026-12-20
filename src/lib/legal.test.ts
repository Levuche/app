// A creator's policy links (#10). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';
import {
  checkLegalHref,
  checkoutLinks,
  customLinks,
  detailsKindOf,
  ENGLISH_FOOTER_WORDS,
  formLinks,
  hasCheckoutPolicies,
  inPageLanguage,
  isLegalHref,
  isLegalKind,
  type LegalLinks,
  legalLinks,
  levucheLegal,
  MAX_CUSTOM_LINKS,
  MAX_LEGAL_HREF,
  policyCount,
  privacyReminder,
  readLegal,
  withLegalLink,
} from './legal.ts';

// Stands in for @levuche/ui's isSafeHref (which plain Node can't load): the
// same schemes and same-site paths pass.
const safe = (href: string) =>
  /^(https?:\/\/|mailto:|tel:|sms:)/i.test(href) || /^\/(?![/\\])/.test(href);
const refuseAll = () => false;

test('only a full https link to another site is a policy link', () => {
  assert.equal(isLegalHref('https://sam.example/privacy', safe), true);
  assert.equal(isLegalHref('  https://sam.example/terms  ', safe), true);
  for (const href of [
    'http://sam.example/privacy',
    'sam.example/privacy',
    '/privacy',
    'mailto:sam@example.com',
    'javascript:alert(1)',
    'https://localhost/privacy',
    'https://user:pass@sam.example/',
    'https://sam .example/privacy',
    'https://',
    '',
    `https://sam.example/${'a'.repeat(MAX_LEGAL_HREF)}`,
    42,
    null,
  ])
    assert.equal(isLegalHref(href, safe), false, String(href));
  // The page's own link check has the last word.
  assert.equal(isLegalHref('https://sam.example/privacy', refuseAll), false);
});

test('reading saved links keeps known kinds with links that pass', () => {
  assert.deepEqual(
    readLegal(
      {
        privacy: ' https://sam.example/privacy ',
        terms: 'javascript:alert(1)',
        refund: 'https://sam.example/refunds',
        cookies: 'https://sam.example/cookies',
      },
      safe
    ),
    {
      privacy: 'https://sam.example/privacy',
      refund: 'https://sam.example/refunds',
    }
  );
  assert.deepEqual(readLegal(null, safe), {});
  assert.deepEqual(readLegal(['https://sam.example'], safe), {});
  assert.deepEqual(readLegal(undefined, safe), {});
});

test('the footer lists the creator’s links in a fixed order, with their names', () => {
  const legal = {
    notice: 'https://sam.example/imprint',
    terms: 'https://sam.example/terms',
    privacy: 'https://sam.example/privacy',
  };
  assert.deepEqual(legalLinks(legal, safe), [
    {
      kind: 'privacy',
      label: 'Privacy policy',
      href: 'https://sam.example/privacy',
    },
    { kind: 'terms', label: 'Terms', href: 'https://sam.example/terms' },
    {
      kind: 'notice',
      label: 'Legal notice',
      href: 'https://sam.example/imprint',
    },
  ]);
  assert.deepEqual(legalLinks({}, safe), []);
});

test('checkout gets the Terms and Refund policy; forms get the Privacy policy', () => {
  const legal = {
    privacy: 'https://sam.example/privacy',
    terms: 'https://sam.example/terms',
    refund: 'https://sam.example/refunds',
    notice: 'https://sam.example/imprint',
  };
  assert.deepEqual(
    checkoutLinks(legal, safe).map((link) => link.label),
    ['Terms', 'Refund policy']
  );
  assert.deepEqual(
    formLinks(legal, safe).map((link) => link.label),
    ['Privacy policy']
  );
  assert.deepEqual(checkoutLinks({ privacy: legal.privacy }, safe), []);
  assert.deepEqual(formLinks({ terms: legal.terms }, safe), []);
});

test('Levuche’s own links point at the website’s terms, privacy and cookies', () => {
  assert.deepEqual(
    levucheLegal('https://levuche.com').map((link) => link.href),
    [
      'https://levuche.com/terms',
      'https://levuche.com/privacy',
      'https://levuche.com/cookies',
    ]
  );
  // A dev page links to the dev website's copies (#292).
  assert.deepEqual(
    levucheLegal('https://dev.levuche.com').map((link) => link.href),
    [
      'https://dev.levuche.com/terms',
      'https://dev.levuche.com/privacy',
      'https://dev.levuche.com/cookies',
    ]
  );
});

test('the footer names the creator’s policies and Levuche’s in the page’s words (#10)', async () => {
  const { WORDS_EN, loadPageWords } = await import('@levuche/ui');
  // The English fallback is ui's own English, word for word.
  for (const [key, word] of Object.entries(ENGLISH_FOOTER_WORDS)) {
    assert.equal(WORDS_EN.props[key as keyof typeof WORDS_EN.props], word, key);
  }
  const german = (await loadPageWords('de')).props;
  const legal = {
    privacy: 'https://example.com/privacy',
    notice: 'https://example.com/imprint',
  };
  assert.deepEqual(
    inPageLanguage(legalLinks(legal, safe), german).map((link) => link.label),
    [german.privacyPolicy, german.legalNotice]
  );
  assert.equal(german.legalNotice, 'Impressum');
  assert.deepEqual(
    levucheLegal('https://levuche.com', german).map((link) => link.label),
    [german.levucheTerms, german.levuchePrivacy, german.cookiePolicy]
  );
  // Without the page's words, Levuche's links stay in English.
  assert.deepEqual(
    levucheLegal('https://levuche.com').map((link) => link.label),
    ['Levuche Terms', 'Levuche Privacy', 'Cookie policy']
  );
});

test('a pasted link has to be a full https link, and an empty one says what to do', () => {
  assert.deepEqual(checkLegalHref(' https://sam.example/privacy ', safe), {
    href: 'https://sam.example/privacy',
  });
  assert.match(checkLegalHref('', safe).error ?? '', /Write one here/);
  assert.match(checkLegalHref('   ', safe).error ?? '', /https:\/\//);
  assert.match(
    checkLegalHref('http://sam.example/privacy', safe).error ?? '',
    /starting with https:\/\//
  );
  assert.match(
    checkLegalHref(`https://sam.example/${'a'.repeat(MAX_LEGAL_HREF)}`, safe)
      .error ?? '',
    /too long/
  );
  assert.ok(checkLegalHref('https://sam.example/p', refuseAll).error);
  assert.equal(checkLegalHref(42, safe).href, undefined);
});

test('one link changes at a time, kinds by name and other pages by id', () => {
  const start = { terms: 'https://sam.example/terms' };
  assert.deepEqual(
    withLegalLink(start, 'privacy', 'https://sam.example/privacy'),
    {
      terms: 'https://sam.example/terms',
      privacy: 'https://sam.example/privacy',
    }
  );
  assert.deepEqual(withLegalLink(start, 'terms', null), {});
  // The links it was given stay as they were.
  assert.deepEqual(start, { terms: 'https://sam.example/terms' });

  const one = withLegalLink(
    start,
    { id: 'ship1', title: 'Shipping' },
    'https://sam.example/shipping'
  );
  assert.deepEqual(one?.custom, [
    { id: 'ship1', title: 'Shipping', href: 'https://sam.example/shipping' },
  ]);
  const renamed = withLegalLink(
    one!,
    { id: 'ship1', title: 'Shipping and returns' },
    'https://sam.example/ship'
  );
  assert.deepEqual(renamed?.custom, [
    {
      id: 'ship1',
      title: 'Shipping and returns',
      href: 'https://sam.example/ship',
    },
  ]);
  // Removing the last other page leaves no empty list behind.
  assert.deepEqual(withLegalLink(renamed!, { id: 'ship1' }, null), start);
  // A page that isn't there can't be removed, and a new one needs a title.
  assert.equal(withLegalLink(start, { id: 'gone' }, null), null);
  assert.equal(withLegalLink(start, { id: 'new1' }, 'https://a.example'), null);

  let full: LegalLinks = {};
  for (let i = 0; i < MAX_CUSTOM_LINKS; i++)
    full = withLegalLink(
      full,
      { id: `p${i}`, title: `Page ${i}` },
      `https://sam.example/${i}`
    )!;
  assert.equal(full.custom?.length, MAX_CUSTOM_LINKS);
  assert.equal(
    withLegalLink(full, { id: 'more', title: 'More' }, 'https://a.example'),
    null
  );
});

test('links to other pages are read with their titles, and bad ones left out', () => {
  const legal = {
    terms: 'https://sam.example/terms',
    custom: [
      {
        id: 'ship1',
        title: ' Shipping  and returns ',
        href: 'https://sam.example/ship',
      },
      { id: 'ship1', title: 'Again', href: 'https://sam.example/again' },
      { id: 'Bad id', title: 'Bad', href: 'https://sam.example/bad' },
      { id: 'notitle', title: '', href: 'https://sam.example/x' },
      { id: 'http', title: 'Plain', href: 'http://sam.example/x' },
      { id: 'long', title: 'a'.repeat(81), href: 'https://sam.example/x' },
      'not a link',
      { id: 'rules', title: 'House rules', href: 'https://sam.example/rules' },
    ],
  };
  assert.deepEqual(customLinks(legal, safe), [
    {
      id: 'ship1',
      title: 'Shipping and returns',
      href: 'https://sam.example/ship',
    },
    { id: 'rules', title: 'House rules', href: 'https://sam.example/rules' },
  ]);
  assert.deepEqual(readLegal(legal, safe), {
    terms: 'https://sam.example/terms',
    custom: customLinks(legal, safe),
  });
  // The four kinds' lists never carry other pages.
  assert.deepEqual(
    legalLinks(legal, safe).map((one) => one.kind),
    ['terms']
  );
  assert.deepEqual(customLinks({ custom: 'no' }, safe), []);
  assert.deepEqual(customLinks(null, safe), []);
  assert.deepEqual(customLinks(legal, refuseAll), []);
  const many = {
    custom: Array.from({ length: 12 }, (_, i) => ({
      id: `p${i}`,
      title: `Page ${i}`,
      href: `https://sam.example/${i}`,
    })),
  };
  assert.equal(customLinks(many, safe).length, MAX_CUSTOM_LINKS);
  assert.ok(isLegalKind('privacy'));
  assert.ok(!isLegalKind('other'));
});

test('blocks that sell or collect details are told apart by their app props', () => {
  const FORM = ['status', 'onSubmit', 'action'];
  assert.equal(
    detailsKindOf({ group: 'selling', appOnly: ['sellState', 'renderBuy'] }),
    'sells'
  );
  assert.equal(
    detailsKindOf({ group: 'offers', appOnly: ['sellState', 'headingAs'] }),
    'sells'
  );
  // A checkout form is a sale; a newsletter or contact form collects details.
  assert.equal(detailsKindOf({ group: 'selling', appOnly: FORM }), 'sells');
  assert.equal(
    detailsKindOf({ group: 'forms', appOnly: [...FORM, 'headingAs'] }),
    'collects'
  );
  assert.equal(detailsKindOf({ group: 'links', appOnly: [] }), null);
  assert.equal(
    detailsKindOf({ group: 'selling', appOnly: ['headingAs'] }),
    null
  );
  assert.equal(detailsKindOf(undefined), null);
});

test('a block that can sell sells only once it is linked to a product', () => {
  const CARD = { group: 'offers', appOnly: ['sellState', 'headingAs'] };
  const CHECKOUT = { group: 'selling', appOnly: ['status', 'onSubmit'] };
  const NEWSLETTER = { group: 'forms', appOnly: ['status', 'onSubmit'] };
  // Linked, or not known either way (as before): it sells.
  assert.equal(detailsKindOf(CARD, true), 'sells');
  assert.equal(detailsKindOf(CARD, undefined), 'sells');
  // A booking or membership card with no product takes no payment (B4).
  assert.equal(detailsKindOf(CARD, false), null);
  // A checkout form with nothing to sell asks for nothing either.
  assert.equal(detailsKindOf(CHECKOUT, false), null);
  assert.equal(detailsKindOf(CHECKOUT, true), 'sells');
  // Forms that collect details aren't about products at all.
  assert.equal(detailsKindOf(NEWSLETTER, false), 'collects');
});

test('a Tip jar with a tip product sells (#361)', async () => {
  // ui's registry entry as it is, not a copy: its app props and group.
  const { blockInfo } = await import('@levuche/ui');
  const jar = blockInfo('tip-jar');
  assert.ok(jar);
  const info = { group: jar.group, appOnly: jar.appOnly ?? [] };
  assert.equal(detailsKindOf(info, true), 'sells');
  assert.equal(detailsKindOf(info, false), null);
});

test('the reminder asks for a Privacy policy only where a page needs one', () => {
  const kinds: Record<string, 'sells' | 'collects' | null> = {
    'newsletter-band': 'collects',
    'pack-checkout': 'sells',
    'link-list': null,
  };
  const kindOf = ({ type }: { type: string }) => kinds[type] ?? null;
  const privacy = { privacy: 'https://sam.example/privacy' };
  const blocks = (...types: string[]) => types.map((type) => ({ type }));

  assert.equal(privacyReminder(blocks('link-list'), {}, kindOf, safe), null);
  assert.equal(
    privacyReminder(blocks('link-list', 'newsletter-band'), {}, kindOf, safe),
    'collects'
  );
  assert.equal(
    privacyReminder(
      blocks('newsletter-band', 'pack-checkout'),
      {},
      kindOf,
      safe
    ),
    'sells'
  );
  assert.equal(
    privacyReminder(blocks('pack-checkout'), privacy, kindOf, safe),
    null
  );
  // A link that wouldn't show doesn't count.
  assert.equal(
    privacyReminder(
      blocks('newsletter-band'),
      { privacy: 'http://sam.example/privacy' },
      kindOf,
      safe
    ),
    'collects'
  );
});

test('a written Privacy policy ends the reminder once it has a published version', () => {
  const kindOf = () => 'collects' as const;
  const stamp = { number: 1, publishedAt: '2026-11-30T09:00:00.000Z' };
  // Only a draft: it doesn't go out with the page yet.
  assert.equal(
    privacyReminder([{ type: 'form' }], {}, kindOf, safe, [
      { kind: 'privacy', newest: null },
    ]),
    'collects'
  );
  // Other kinds don't count.
  assert.equal(
    privacyReminder([{ type: 'form' }], {}, kindOf, safe, [
      { kind: 'terms', newest: stamp },
      { kind: 'other', newest: stamp },
    ]),
    'collects'
  );
  assert.equal(
    privacyReminder([{ type: 'form' }], {}, kindOf, safe, [
      { kind: 'privacy', newest: stamp },
    ]),
    null
  );
});

test('policies count each kind once, as the footer shows them once published', () => {
  const stamp = { number: 1 };
  const links = {
    privacy: 'https://sam.example/privacy',
    terms: 'https://sam.example/terms',
  };
  assert.equal(policyCount({}, safe), 0);
  assert.equal(policyCount(links, safe), 2);
  // A published written Privacy policy stands in for the link.
  assert.equal(
    policyCount(links, safe, [{ kind: 'privacy', newest: stamp }]),
    2
  );
  assert.equal(
    policyCount(links, safe, [
      { kind: 'privacy', newest: stamp },
      { kind: 'other', newest: stamp },
    ]),
    3
  );
  assert.equal(
    policyCount(links, refuseAll, [{ kind: 'other', newest: stamp }]),
    1
  );
  // A draft never goes out, so it counts for nothing yet.
  assert.equal(policyCount({}, safe, [{ kind: 'other', newest: null }]), 0);
  assert.equal(
    policyCount(links, safe, [{ kind: 'privacy', newest: null }]),
    2
  );
  // Links to other pages count too.
  assert.equal(
    policyCount(
      {
        custom: [
          { id: 'a1', title: 'Shipping', href: 'https://sam.example/ship' },
        ],
      },
      safe
    ),
    1
  );
});

test('a page takes orders only with both a Terms and a Refund policy (app#815)', () => {
  const terms = 'https://sam.example/terms';
  const refund = 'https://sam.example/refund';
  assert.equal(hasCheckoutPolicies({ terms, refund }, [], safe), true);
  assert.equal(hasCheckoutPolicies({ terms }, ['refund'], safe), true);
  assert.equal(hasCheckoutPolicies({}, ['terms', 'refund'], safe), true);
  // A Privacy policy alone, or one of the two, isn't enough.
  assert.equal(hasCheckoutPolicies({}, ['privacy'], safe), false);
  assert.equal(hasCheckoutPolicies({ terms }, [], safe), false);
  // A link that isn't https doesn't count.
  assert.equal(
    hasCheckoutPolicies({ terms, refund: 'http://sam.example/r' }, [], safe),
    false
  );
});
