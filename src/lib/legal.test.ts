// A creator's policy links (#10). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  checkLegalForm,
  checkoutLinks,
  detailsKindOf,
  emptyLegalForm,
  formLinks,
  isLegalHref,
  LEGAL_KINDS,
  legalLinks,
  LEVUCHE_LEGAL,
  MAX_LEGAL_HREF,
  policyCount,
  privacyReminder,
  readLegal,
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

test('Levuche’s own links point at levuche.com’s terms, privacy and cookies', () => {
  assert.deepEqual(
    LEVUCHE_LEGAL.map((link) => link.href),
    [
      'https://levuche.com/terms',
      'https://levuche.com/privacy',
      'https://levuche.com/cookies',
    ]
  );
});

test('the form keeps good links, drops empty boxes and says what to fix', () => {
  assert.deepEqual(
    checkLegalForm(
      {
        privacy: ' https://sam.example/privacy ',
        terms: '',
        refund: '   ',
        notice: 'https://sam.example/imprint',
      },
      safe
    ),
    {
      links: {
        privacy: 'https://sam.example/privacy',
        notice: 'https://sam.example/imprint',
      },
    }
  );

  const checked = checkLegalForm(
    {
      privacy: 'http://sam.example/privacy',
      terms: `https://sam.example/${'a'.repeat(MAX_LEGAL_HREF)}`,
      refund: 'https://sam.example/refunds',
    },
    safe
  );
  assert.equal(checked.links, undefined);
  assert.deepEqual(Object.keys(checked.errors ?? {}), ['privacy', 'terms']);
  assert.match(checked.errors?.privacy ?? '', /https:\/\//);
  assert.match(checked.errors?.terms ?? '', /too long/);

  // Nothing sent takes every link off.
  assert.deepEqual(checkLegalForm({}, safe), { links: {} });
  assert.deepEqual(Object.keys(emptyLegalForm()), [...LEGAL_KINDS]);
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

test('the reminder asks for a Privacy policy only where a page needs one', () => {
  const kinds: Record<string, 'sells' | 'collects' | null> = {
    'newsletter-band': 'collects',
    'pack-checkout': 'sells',
    'link-list': null,
  };
  const kindOf = (type: string) => kinds[type] ?? null;
  const privacy = { privacy: 'https://sam.example/privacy' };

  assert.equal(privacyReminder(['link-list'], {}, kindOf, safe), null);
  assert.equal(
    privacyReminder(['link-list', 'newsletter-band'], {}, kindOf, safe),
    'collects'
  );
  assert.equal(
    privacyReminder(['newsletter-band', 'pack-checkout'], {}, kindOf, safe),
    'sells'
  );
  assert.equal(privacyReminder(['pack-checkout'], privacy, kindOf, safe), null);
  // A link that wouldn't show doesn't count.
  assert.equal(
    privacyReminder(
      ['newsletter-band'],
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
    privacyReminder(['form'], {}, kindOf, safe, [
      { kind: 'privacy', newest: null },
    ]),
    'collects'
  );
  // Other kinds don't count.
  assert.equal(
    privacyReminder(['form'], {}, kindOf, safe, [
      { kind: 'terms', newest: stamp },
      { kind: 'other', newest: stamp },
    ]),
    'collects'
  );
  assert.equal(
    privacyReminder(['form'], {}, kindOf, safe, [
      { kind: 'privacy', newest: stamp },
    ]),
    null
  );
});

test('policies count each kind once, written before linked', () => {
  const links = {
    privacy: 'https://sam.example/privacy',
    terms: 'https://sam.example/terms',
  };
  assert.equal(policyCount({}, safe), 0);
  assert.equal(policyCount(links, safe), 2);
  // A written Privacy policy stands in for the link, as in the footer.
  assert.equal(policyCount(links, safe, [{ kind: 'privacy' }]), 2);
  assert.equal(
    policyCount(links, safe, [{ kind: 'privacy' }, { kind: 'other' }]),
    3
  );
  assert.equal(policyCount(links, refuseAll, [{ kind: 'other' }]), 1);
});
