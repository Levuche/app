import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  adTagSites,
  carriedAdTags,
  carryAdTags,
  levucheHosts,
  pageName,
} from './ad-tags.ts';

const AD =
  'https://christmas.levuche.page/mom?utm_source=facebook&utm_medium=paid_social&utm_campaign=christmas26&fbclid=IwAR0abc_DEF-1';

test('only listed sites carry tags', () => {
  assert.deepEqual(
    [...adTagSites(' Christmas, levuche ,bad handle!,')],
    ['christmas', 'levuche']
  );
  assert.equal(carriedAdTags(undefined, 'christmas', new URL(AD)), null);
  assert.equal(carriedAdTags('', 'christmas', new URL(AD)), null);
  assert.equal(carriedAdTags('levuche', 'maya', new URL(AD)), null);
});

test('a visit with no tags carries nothing', () => {
  assert.equal(
    carriedAdTags(
      'christmas',
      'christmas',
      new URL('https://christmas.levuche.page/mom')
    ),
    null
  );
  assert.equal(
    carriedAdTags(
      'christmas',
      'christmas',
      new URL('https://christmas.levuche.page/mom?q=1')
    ),
    null
  );
});

test('utm tags in any case and click ids are carried, others are not', () => {
  const tags = carriedAdTags(
    'christmas',
    'Christmas',
    new URL(
      'https://christmas.levuche.page/?UTM_Source=YouTube&gclid=Cj0K.x~y&email=a%40b.c&fbclid=bad%20id'
    )
  );
  assert.deepEqual(Object.fromEntries(tags!), {
    utm_source: 'YouTube',
    gclid: 'Cj0K.x~y',
  });
});

test('utm values are cleaned and capped', () => {
  const tags = carriedAdTags(
    'christmas',
    'christmas',
    new URL(
      `https://christmas.levuche.page/?utm_campaign=%3Cb%3E%22x%22${'a'.repeat(300)}`
    )
  );
  assert.equal(tags!.get('utm_campaign'), `bx${'a'.repeat(98)}`);
});

test('page name', () => {
  assert.equal(pageName(''), 'home');
  assert.equal(pageName('mom'), 'mom');
  assert.equal(pageName('/gifts/mom/'), 'gifts/mom');
});

test('levuche hosts include www both ways', () => {
  assert.deepEqual(
    levucheHosts(
      'https://app.levuche.com',
      'https://levuche.com/',
      'nope'
    ).sort(),
    ['app.levuche.com', 'levuche.com', 'www.app.levuche.com', 'www.levuche.com']
  );
});

const HOSTS = levucheHosts('https://app.levuche.com', 'https://levuche.com');

test('links to Levuche get the tags and the page name', () => {
  const tags = carriedAdTags('christmas', 'christmas', new URL(AD))!;
  const html = [
    '<div data-page-block="b_1">',
    '<a class="cta" href="https://app.levuche.com/new?look=fresh&amp;utm_campaign=old">Make yours for $9</a>',
    '<a href="https://www.levuche.com/pricing">Prices</a>',
    '<a href="https://shop.example/hat">Hat</a>',
    '<a href="mailto:hi@levuche.com">Mail</a>',
    '<a href="#faq">FAQ</a>',
    '</div>',
    '<footer data-page-footer=""><a href="https://levuche.com/?utm_source=levuche_page&amp;utm_medium=creator_page&amp;utm_campaign=made_with">Made with Levuche</a></footer>',
  ].join('');
  const out = carryAdTags(html, { tags, hosts: HOSTS, path: 'mom' });
  assert.ok(
    out.includes(
      'href="https://app.levuche.com/new?look=fresh&amp;utm_campaign=christmas26&amp;utm_source=facebook&amp;utm_medium=paid_social&amp;fbclid=IwAR0abc_DEF-1&amp;utm_content=mom"'
    ),
    out
  );
  assert.ok(
    out.includes(
      'href="https://www.levuche.com/pricing?utm_source=facebook&amp;utm_medium=paid_social&amp;utm_campaign=christmas26&amp;fbclid=IwAR0abc_DEF-1&amp;utm_content=mom"'
    ),
    out
  );
  // Everything else is left as it was.
  assert.ok(out.includes('<a href="https://shop.example/hat">'));
  assert.ok(out.includes('<a href="mailto:hi@levuche.com">'));
  assert.ok(out.includes('<a href="#faq">'));
  assert.ok(
    out.includes(
      'href="https://levuche.com/?utm_source=levuche_page&amp;utm_medium=creator_page&amp;utm_campaign=made_with"'
    )
  );
  assert.ok(out.includes('class="cta"'));
});

test("the ad's own utm_content wins over the page name", () => {
  const tags = carriedAdTags(
    'christmas',
    'christmas',
    new URL('https://christmas.levuche.page/mom?utm_content=reel_2')
  )!;
  const out = carryAdTags('<a href="https://app.levuche.com/new">x</a>', {
    tags,
    hosts: HOSTS,
    path: 'mom',
  });
  assert.equal(
    out,
    '<a href="https://app.levuche.com/new?utm_content=reel_2">x</a>'
  );
});

test('a quote or angle bracket in a value never breaks out of the attribute', () => {
  const tags = new Map([['utm_term', 'a"b<c>d']]);
  const out = carryAdTags('<a href="https://levuche.com/">x</a>', {
    tags,
    hosts: HOSTS,
    path: '',
  });
  assert.equal((out.match(/"/g) ?? []).length, 2, out);
  assert.ok(!/<c>/.test(out));
});
