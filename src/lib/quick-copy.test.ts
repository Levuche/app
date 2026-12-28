import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isHandle } from './handle.ts';
import {
  cameToCopy,
  quickCopyHref,
  quickHandle,
  quickHandles,
  wantsQuick,
} from './quick-copy.ts';

const bytes =
  (...values: number[]) =>
  () =>
    new Uint8Array(values);

test('a quick address is the showcase handle and four letters (#1110)', () => {
  assert.equal(quickHandle('mom', bytes(0, 1, 2, 3)), 'mom-abcd');
  for (let i = 0; i < 200; i++) {
    const handle = quickHandle('for-mom-christmas');
    assert.match(handle, /^for-mom-christmas-[a-z2-9]{4}$/);
    assert.ok(isHandle(handle));
  }
});

test('a long showcase handle is cut so the address still fits', () => {
  const handle = quickHandle(
    'a-very-long-showcase-handle-for-mom',
    bytes(0, 0, 0, 0)
  );
  assert.ok(isHandle(handle), handle);
  assert.ok(handle.length <= 30);
  assert.ok(handle.endsWith('-aaaa'));
});

test('a kept or empty base falls back to page-', () => {
  assert.equal(quickHandle('', bytes(0, 0, 0, 0)), 'page-aaaa');
  assert.equal(quickHandle('levuche', bytes(0, 0, 0, 0)), 'page-aaaa');
});

test('several addresses to try are all different', () => {
  const handles = quickHandles('mom', 5);
  assert.equal(new Set(handles).size, 5);
});

test('only quick=1 asks for a quick copy', () => {
  assert.equal(wantsQuick('1'), true);
  for (const value of [undefined, '', '0', 'true', ['1']])
    assert.equal(wantsQuick(value), false);
});

test('the quick copy link keeps utm tags and ref, nothing else', () => {
  const href = quickCopyHref('tok123', {
    utm_source: 'facebook',
    utm_campaign: 'xmas',
    ref: 'MAYA',
    remove: '1',
    email: 'someone@example.com',
    utm_bad: ['a', 'b'],
  });
  const url = new URL(href, 'https://app.example');
  assert.equal(url.pathname, '/new');
  assert.equal(url.searchParams.get('showcase'), 'tok123');
  assert.equal(url.searchParams.get('quick'), '1');
  assert.equal(url.searchParams.get('utm_source'), 'facebook');
  assert.equal(url.searchParams.get('utm_campaign'), 'xmas');
  assert.equal(url.searchParams.get('ref'), 'MAYA');
  assert.equal(url.searchParams.get('remove'), null);
  assert.equal(url.searchParams.get('email'), null);
  assert.equal(url.searchParams.get('utm_bad'), null);
});

test('the quick copy link keeps Meta’s click id, and only a plain one', () => {
  const id = `IwAR${'x'.repeat(200)}_a-b`;
  const kept = new URL(
    quickCopyHref('tok123', { fbclid: id }),
    'https://app.example'
  );
  assert.equal(kept.searchParams.get('fbclid'), id);
  for (const bad of ['', 'a b', '<script>', 'x'.repeat(501), ['a', 'b']]) {
    const url = new URL(
      quickCopyHref('tok123', { fbclid: bad }),
      'https://app.example'
    );
    assert.equal(url.searchParams.get('fbclid'), null);
  }
});

test('a signed-out visitor with an example’s link came to copy it', () => {
  const at = (address: string) => {
    const url = new URL(address, 'https://app.example');
    return cameToCopy(url.pathname, url.searchParams);
  };
  assert.equal(at(quickCopyHref('abc', { utm_campaign: 'xmas26' })), true);
  // The example's own "Make yours" link has no quick=1.
  assert.equal(at('/new?showcase=abc'), true);
  assert.equal(at('/new'), false);
  assert.equal(at('/new?showcase='), false);
  assert.equal(at('/?showcase=abc'), false);
  assert.equal(at('/sites/abc/edit?showcase=abc'), false);
});

test('a name they typed on the home page is tried as it is first', () => {
  const [first, second] = quickHandles('anas-cafe', 5, { exact: true });
  assert.equal(first, 'anas-cafe');
  assert.match(second, /^anas-cafe-[a-z2-9]{4}$/);
  // A kept name, or one too short, is never given.
  assert.notEqual(quickHandles('admin', 5, { exact: true })[0], 'admin');
  assert.notEqual(quickHandles('a', 5, { exact: true })[0], 'a');
  // Nothing in it an address can hold.
  assert.match(quickHandles('日本', 1, { exact: true })[0], /^page-/);
});

test('someone who made a page on the home page may start as a guest too', () => {
  const search = new URLSearchParams('quick=1&made=1');
  assert.equal(cameToCopy('/new', search), true);
  assert.equal(cameToCopy('/', search), false);
});
