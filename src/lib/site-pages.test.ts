// The rules of several pages on one site (#22). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';
import {
  copyTitle,
  freePagePath,
  MAX_PAGE_TITLE,
  PAGE_KINDS,
  pagePathError,
  pageStart,
  pageState,
  pageTitle,
  pageTitleError,
  sitePagesOn,
} from './site-pages.ts';

const { blockProblems } = await import('./blocks.ts');

test('adding pages is off unless the deploy says on', () => {
  assert.equal(sitePagesOn({}), false);
  assert.equal(sitePagesOn({ SITE_PAGES: 'yes' }), false);
  assert.equal(sitePagesOn({ SITE_PAGES: 'on' }), true);
});

test('an address is small letters, digits and dashes, and free', () => {
  assert.equal(pagePathError('my-classes'), null);
  for (const path of ['', 'Shop', 'my shop', '-shop', 'shop-', 'a--b', 'é'])
    assert.ok(pagePathError(path), path);
  assert.ok(pagePathError('a'.repeat(41)));
  assert.match(pagePathError('buy') ?? '', /kept for Levuche/);
  assert.match(pagePathError('hi') ?? '', /languages/);
  assert.match(pagePathError('shop', new Set(['shop'])) ?? '', /Another/);
});

test('a name becomes a free address, always one a page can take', () => {
  assert.equal(freePagePath('My Classes!', new Set()), 'my-classes');
  assert.equal(freePagePath('Shop', new Set(['shop', 'shop-2'])), 'shop-3');
  for (const title of ['दुकान', 'Hi', 'Order', 'x'.repeat(60), '—']) {
    const taken = new Set<string>();
    for (let n = 0; n < 3; n++) {
      const path = freePagePath(title, taken);
      assert.equal(pagePathError(path, taken), null, `${title}: ${path}`);
      taken.add(path);
    }
  }
});

test('a name is one tidy line that fits a menu', () => {
  assert.equal(pageTitle('  My \n shop '), 'My shop');
  assert.equal(pageTitle(undefined), '');
  assert.ok(pageTitleError(''));
  assert.ok(pageTitleError('x'.repeat(MAX_PAGE_TITLE + 1)));
  assert.equal(pageTitleError('Shop'), null);
});

test('every copy of a page has a name of its own that fits', () => {
  assert.equal(copyTitle('Shop', new Set(['Shop'])), 'Shop copy');
  assert.equal(copyTitle('Shop copy', new Set(['Shop copy'])), 'Shop copy 2');
  for (const title of [
    'Shop',
    'Handmade sourdough and gift boxes',
    'Handmade sourdough bread and gift boxes!',
    'x'.repeat(MAX_PAGE_TITLE),
  ]) {
    const names = new Set([title]);
    let last = title;
    for (let n = 0; n < 9; n++) {
      last = copyTitle(last, names);
      assert.equal(pageTitleError(last), null, last);
      assert.ok(!names.has(last), last);
      names.add(last);
    }
    if (title.includes(' ')) assert.match(last, / copy 9$/);
  }
  assert.equal(
    copyTitle('Handmade sourdough bread and gift boxes!', new Set()),
    'Handmade sourdough bread and gift copy'
  );
});

test('a new page never holds back a publish', () => {
  for (const { id } of PAGE_KINDS)
    for (const { type, props } of pageStart(id, 'Shop'))
      assert.deepEqual(blockProblems(type, props), [], `${id}: ${type}`);
});

test('a page’s state says what visitors get', () => {
  const page = { hidden: false, removed: false, live: true };
  assert.equal(pageState(page), 'Live');
  assert.equal(pageState({ ...page, live: false }), 'Draft');
  assert.equal(pageState({ ...page, hidden: true }), 'Hidden');
  assert.equal(pageState({ ...page, removed: true }), 'Goes at next publish');
});
