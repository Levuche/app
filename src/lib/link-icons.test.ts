// Link icons on a page (#685): a platform, email or video site keeps its own
// mark, a link whose site icon the app keeps shows that icon, and a social
// icon that would be a bare globe shows its name beside it, so two sites can
// be told apart. Nothing is loaded from another site. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const ui = await import('@levuche/ui');
const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { appUrl } = await import('./site.ts');
const { isKeptPicture, linkIconKind, namedSocialLinks, withIcons, NAMED_LINK } =
  await import('./link-icons.ts');

// Made up: any id of the right shape.
const ID = '0b7c6f0e-1a2b-4c3d-8e9f-0123456789ab';
const KEPT = `${appUrl}/files/${ID}`;

test('only a picture kept in the app counts as a site icon', () => {
  assert.equal(isKeptPicture(KEPT), true);
  assert.equal(isKeptPicture(`https://app-dev.levuche.com/files/${ID}`), true);
  for (const other of [
    // The site's own icon, on its own server: never loaded by the page.
    'https://example.com/favicon.ico',
    `https://example.com/files/${ID}`,
    `https://levuche.com.example.com/files/${ID}`,
    `http://app.levuche.com/files/${ID}`,
    `${KEPT}?size=64`,
    `${appUrl}/files/not-an-id`,
    `${appUrl}/files/${ID}/more`,
    '',
    undefined,
    42,
  ])
    assert.equal(isKeptPicture(other), false, String(other));
});

test('each link gets the icon its address calls for', () => {
  assert.equal(linkIconKind('mailto:hi@example.com'), 'email');
  assert.equal(linkIconKind('https://www.instagram.com/example'), 'platform');
  assert.equal(linkIconKind('https://vimeo.com/123'), 'video');
  assert.equal(linkIconKind('https://example.com', KEPT), 'favicon');
  // A platform keeps its own mark, whatever icon is kept.
  assert.equal(linkIconKind('https://www.tiktok.com/@x', KEPT), 'platform');
  assert.equal(linkIconKind('https://example.com'), 'globe');
  assert.equal(
    linkIconKind('https://example.com', 'https://example.com/favicon.ico'),
    'globe'
  );
});

const LINKS = [
  { label: 'Instagram', href: 'https://www.instagram.com/example' },
  { label: 'Site', href: 'https://example.com' },
  { label: 'BBA', href: 'https://bba.example.org' },
  { label: 'Email', href: 'mailto:hi@example.com' },
];

const social = (links: { label: string; href: string }[]) =>
  renderToStaticMarkup(
    createElement(ui.SocialIcons, { links: namedSocialLinks(links) })
  );

test('a social icon that would be a bare globe shows its name (#685)', () => {
  const named = namedSocialLinks(LINKS);
  assert.deepEqual(
    named.map((link) => NAMED_LINK in link),
    [false, true, true, false]
  );
  const html = social(LINKS);
  // Each globe link shows its name on the page, not only to screen readers.
  for (const name of ['Site', 'BBA'])
    assert.match(html, new RegExp(`data-link-name=""[^>]*>${name}</span>`));
  // The platforms and email keep their own mark alone.
  for (const name of ['Instagram', 'Email'])
    assert.doesNotMatch(html, new RegExp(`data-link-name=""[^>]*>${name}<`));
  assert.equal(html.match(/data-link-named=""/g)?.length, 2);
  // Every link is still named for screen readers, as before.
  for (const { label } of LINKS)
    assert.match(html, new RegExp(`aria-label="${label}"`));
});

test('a link with no name keeps its globe alone', () => {
  const [link] = namedSocialLinks([
    { label: ' ', href: 'https://example.com' },
  ]);
  assert.equal(NAMED_LINK in link, false);
});

test('a link row shows its kept site icon, never one from the site', () => {
  const row = (favicon?: string) =>
    renderToStaticMarkup(
      createElement(ui.LinkList, {
        links: withIcons([
          { label: 'Blog', href: 'https://example.com', favicon },
        ]),
      })
    );
  assert.match(row(KEPT), new RegExp(`<img[^>]*src="${KEPT}"`));
  // Not kept in the app: the globe, and nothing loaded from the site.
  const outside = row('https://example.com/favicon.ico');
  assert.doesNotMatch(outside, /<img/);
  assert.doesNotMatch(outside, /example\.com\/favicon/);
  assert.doesNotMatch(row(), /<img/);
});
