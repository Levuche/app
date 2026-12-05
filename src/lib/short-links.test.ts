// The short link rules (#30): names, targets, tags, where a visitor goes and
// which visits count. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  checkShortLink,
  clicksText,
  isCountedVisit,
  linkNameFrom,
  MAX_LINK_NAME,
  MAX_LINK_TAG,
  shortLinkAddress,
  shortLinkName,
  shortLinkTarget,
} from './short-links.ts';

// Stands in for @levuche/ui's isSafeHref: http(s) and mailto only.
const isSafeHref = (href: string) => /^(https?:|mailto:)/i.test(href);

test('a short link sits under the page’s address at /go/', () => {
  assert.equal(
    shortLinkAddress('maya.levuche.page', 'spring'),
    'https://maya.levuche.page/go/spring'
  );
  assert.equal(shortLinkName('go/spring'), 'spring');
  assert.equal(shortLinkName('go/spring-sale-2'), 'spring-sale-2');
  for (const path of ['go', 'go/', 'go/Spring', 'go/a/b', 'privacy', 'go/-a'])
    assert.equal(shortLinkName(path), null, path);
  assert.equal(shortLinkName(`go/${'a'.repeat(MAX_LINK_NAME + 1)}`), null);
});

test('a name to start from is made from any text', () => {
  assert.equal(linkNameFrom('Spring Sale!'), 'spring-sale');
  assert.equal(linkNameFrom('Café crème'), 'cafe-creme');
  assert.equal(linkNameFrom('  --  '), '');
});

test('a short link needs a name and an https target', () => {
  const made = checkShortLink(
    {
      name: ' Spring-Sale ',
      target: ' https://shop.example.com/sale ',
      source: ' instagram ',
      medium: 'bio',
      campaign: '',
    },
    { isSafeHref }
  );
  assert.deepEqual(made.fields, {
    name: 'spring-sale',
    target: 'https://shop.example.com/sale',
    source: 'instagram',
    medium: 'bio',
    campaign: '',
  });

  const bad = checkShortLink(
    { name: 'spring sale', target: 'http://shop.example.com' },
    { isSafeHref }
  );
  assert.match(bad.errors?.name ?? '', /small letters/);
  assert.match(bad.errors?.target ?? '', /https:\/\//);

  for (const target of [
    '',
    'shop.example.com',
    'javascript:alert(1)',
    'mailto:me@example.com',
    'https://me:secret@shop.example.com',
  ])
    assert.ok(
      checkShortLink({ name: 'a', target }, { isSafeHref }).errors?.target,
      target
    );
});

test('a name another link has is taken, and a name can be left as it is', () => {
  const taken = new Set(['spring']);
  const form = { name: 'spring', target: 'https://example.com' };
  assert.match(
    checkShortLink(form, { isSafeHref, taken }).errors?.name ?? '',
    /Another/
  );
  assert.ok(
    checkShortLink(form, { isSafeHref, taken, withName: false }).fields
  );
});

test('a short link can’t point at another short link on levuche.page', () => {
  for (const target of [
    'https://maya.levuche.page/go/other',
    'https://levuche.page/go/x',
    // A dev page's short link, where the handle comes first (#292).
    'https://sites-dev.levuche.com/maya/go/other',
  ])
    assert.match(
      checkShortLink({ name: 'a', target }, { isSafeHref }).errors?.target ??
        '',
      /not at another short link/
    );
  for (const target of [
    'https://maya.levuche.page/privacy',
    'https://sites-dev.levuche.com/maya/privacy',
    // A dev page whose handle is "go" is a page, not a short link.
    'https://sites-dev.levuche.com/go/privacy',
  ])
    assert.ok(checkShortLink({ name: 'a', target }, { isSafeHref }).fields);
});

test('tags are kept to one short line', () => {
  const checked = checkShortLink(
    {
      name: 'a',
      target: 'https://example.com',
      source: 'in\nsta‮gram',
      medium: 'x'.repeat(MAX_LINK_TAG + 1),
    },
    { isSafeHref }
  );
  assert.match(checked.errors?.medium ?? '', /up to/);
  const ok = checkShortLink(
    { name: 'a', target: 'https://example.com', source: 'in\nsta‮gram' },
    { isSafeHref }
  );
  assert.equal(ok.fields?.source, 'in sta gram');
});

test('the visitor goes to the target with its tags', () => {
  assert.equal(
    shortLinkTarget({
      target: 'https://shop.example.com/sale?size=m&utm_source=old#top',
      source: 'instagram',
      medium: 'bio',
      campaign: 'spring sale',
    }),
    'https://shop.example.com/sale?size=m&utm_source=instagram&utm_medium=bio&utm_campaign=spring+sale#top'
  );
  assert.equal(
    shortLinkTarget({
      target: 'https://shop.example.com/',
      source: '',
      medium: '',
      campaign: '',
    }),
    'https://shop.example.com/'
  );
  for (const target of [
    'http://a.example',
    'not a link',
    'https://u:p@a.example',
  ])
    assert.equal(
      shortLinkTarget({ target, source: '', medium: '', campaign: '' }),
      null,
      target
    );
});

test('robots that read a link before anyone opens it aren’t counted', () => {
  assert.equal(
    isCountedVisit(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 300.0'
    ),
    true
  );
  for (const agent of [
    'facebookexternalhit/1.1',
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    'Slackbot-LinkExpanding 1.0',
    'WhatsApp/2.23.20.0',
    'Mozilla/5.0 HeadlessChrome/120.0',
    '',
    null,
  ])
    assert.equal(isCountedVisit(agent), false, String(agent));
});

test('clicks are counted in words', () => {
  assert.equal(clicksText(0), '0 clicks');
  assert.equal(clicksText(1), '1 click');
  assert.equal(clicksText(1204), '1,204 clicks');
});
