// A creator's own footer (C13): kept with the policy links, checked, and
// drawn on every page by SiteFooter. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { checkFooter, footerProps, footerSummary, readFooter, withFooter } =
  await import('./footer.ts');
const { readLegal, withLegalLink } = await import('./legal.ts');

test('the footer is read from the policy links, cleaned', () => {
  assert.deepEqual(readFooter(null), {});
  assert.deepEqual(readFooter({ privacy: 'https://a.example/p' }), {});
  assert.deepEqual(
    readFooter({
      footer: {
        menu: [
          { label: 'Shop', href: '/shop' },
          { label: 'Bad', href: 'javascript:alert(1)' },
        ],
        copyright: '© {year} Maya',
        layout: 'center',
      },
    }),
    {
      menu: [{ label: 'Shop', href: '/shop' }],
      copyright: '© {year} Maya',
      layout: 'center',
    }
  );
});

test('saving a footer keeps the policy links, and a policy link keeps the footer', () => {
  const links = { privacy: 'https://a.example/p' };
  const saved = withFooter(links, { credits: 'Photos by Ana' });
  assert.deepEqual(saved, {
    privacy: 'https://a.example/p',
    footer: { credits: 'Photos by Ana' },
  });
  // readLegal (the policy links) never shows the footer.
  assert.deepEqual(
    readLegal(saved, () => true),
    { privacy: 'https://a.example/p' }
  );
  const relinked = withLegalLink(saved, 'terms', 'https://a.example/t');
  assert.deepEqual(relinked?.footer, { credits: 'Photos by Ana' });
  // An empty footer comes off.
  assert.deepEqual(withFooter(saved, {}), { privacy: 'https://a.example/p' });
});

test('checkFooter says what to fix, by field, and saves only what it can draw', () => {
  assert.deepEqual(
    checkFooter({
      menu: [
        { label: '  All  guides ', href: '/guides' },
        { label: 'Mail', href: 'mailto:maya@example.com' },
      ],
      copyright: ' © {year} Maya ',
      credits: '',
      layout: 'spread',
    }),
    {
      footer: {
        menu: [
          { label: 'All guides', href: '/guides' },
          { label: 'Mail', href: 'mailto:maya@example.com' },
        ],
        copyright: '© {year} Maya',
      },
    }
  );
  const bad = checkFooter({
    menu: [
      { label: '', href: 'javascript:alert(1)' },
      { label: 'x'.repeat(41), href: '' },
    ],
    copyright: 'x'.repeat(161),
    credits: 4,
    layout: 'diagonal',
  });
  assert.deepEqual(Object.keys(bad.errors ?? {}).sort(), [
    'copyright',
    'credits',
    'layout',
    'menu.0.href',
    'menu.0.label',
    'menu.1.href',
    'menu.1.label',
  ]);
  const many = Array.from({ length: 9 }, (_, i) => ({
    label: `Link ${i}`,
    href: `/p${i}`,
  }));
  assert.ok(checkFooter({ menu: many }).errors?.menu);
  assert.ok(checkFooter('footer').errors);
  assert.deepEqual(checkFooter({}), { footer: {} });
});

test('the page gets the footer with its own pages under the site’s address', () => {
  assert.deepEqual(footerProps({}), {});
  assert.deepEqual(
    footerProps(
      {
        menu: [
          { label: 'Guides', href: '/guides' },
          { label: 'Work', href: 'https://maya.example/work' },
          { label: 'Top', href: '#top' },
        ],
        copyright: '© {year} Maya',
        credits: 'Photos by Ana',
        layout: 'center',
      },
      '/draft/abc'
    ),
    {
      menu: [
        { label: 'Guides', href: '/draft/abc/guides' },
        { label: 'Work', href: 'https://maya.example/work' },
        { label: 'Top', href: '#top' },
      ],
      copyright: '© {year} Maya',
      credits: 'Photos by Ana',
      align: 'center',
    }
  );
  assert.deepEqual(footerProps({ layout: 'spread' }), {});
});

test('the line above the footer stays unless it is turned off (#784)', () => {
  // A footer saved before the switch keeps its line: nothing new is passed.
  const before = readFooter({ footer: { credits: 'Photos by Ana' } });
  assert.deepEqual(footerProps(before), { credits: 'Photos by Ana' });
  assert.deepEqual(checkFooter({ credits: 'Photos by Ana', divider: true }), {
    footer: { credits: 'Photos by Ana' },
  });
  // Off is saved, read back and passed to the page.
  const off = checkFooter({ divider: false });
  assert.deepEqual(off, { footer: { divider: false } });
  const saved = withFooter({}, off.footer ?? {});
  assert.deepEqual(readFooter(saved), { divider: false });
  assert.deepEqual(footerProps(readFooter(saved)), { divider: false });
  assert.ok(checkFooter({ divider: 'no' }).errors?.divider);
});

test('the Settings row says what the footer shows', () => {
  assert.equal(footerSummary({}), 'Only your policies and Made with Levuche');
  // Hidden with the badge (#659).
  assert.equal(footerSummary({}, false), 'Only your policies');
  assert.equal(
    footerSummary({ menu: [{ label: 'a', href: '/a' }] }),
    '1 small link'
  );
  assert.equal(
    footerSummary({
      menu: [
        { label: 'a', href: '/a' },
        { label: 'b', href: '/b' },
      ],
      copyright: '©',
      credits: 'x',
    }),
    '2 small links, copyright and credits'
  );
});
