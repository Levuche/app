import assert from 'node:assert/strict';
import { test } from 'node:test';
import { carryRef, visitRef, withRef } from './owner-affiliates.ts';

const at = (query: string) => new URL(`https://maya.levuche.page/${query}`);

test('a code counts only while switched on, and only when it can be one', () => {
  const on = { OWNER_AFFILIATES: 'on' };
  assert.equal(visitRef(on, at('?ref=fan10')), 'FAN10');
  assert.equal(visitRef(on, at('')), null);
  assert.equal(visitRef(on, at('?ref=')), null);
  assert.equal(visitRef(on, at('?ref=a%22%3E%3Cb')), null);
  assert.equal(visitRef(on, at(`?ref=${'A'.repeat(33)}`)), null);
  assert.equal(visitRef({}, at('?ref=fan10')), null);
  assert.equal(visitRef({ OWNER_AFFILIATES: 'true' }, at('?ref=fan10')), null);
});

test('the code joins an address that has a query or none', () => {
  assert.equal(withRef('/buy/b1', 'FAN10'), '/buy/b1?ref=FAN10');
  assert.equal(
    withRef('/buy/b1?amount=5', 'FAN10'),
    '/buy/b1?amount=5&ref=FAN10'
  );
  assert.equal(withRef('/buy/b1', null), '/buy/b1');
});

test("only the site's own links carry the code", () => {
  const link = (href: string, base = 'https://maya.levuche.page') =>
    /href="([^"]*)"/.exec(
      carryRef(`<a class="x" href="${href}" data-k="1">x</a>`, 'FAN10', base)
    )![1];
  assert.equal(link('/buy/b1'), '/buy/b1?ref=FAN10');
  // A tip's amount and a place on the page stay.
  assert.equal(
    link('/buy/b1?amount=500&amp;x=1#go'),
    '/buy/b1?amount=500&amp;x=1&amp;ref=FAN10#go'
  );
  assert.equal(
    link('https://maya.levuche.page/shop'),
    'https://maya.levuche.page/shop?ref=FAN10'
  );
  // Another creator's code on the link gives way to the visit's.
  assert.equal(link('/shop?ref=OLD'), '/shop?ref=FAN10');
  // Left alone: down the page, away from the site, mail, and a link that
  // isn't an address.
  for (const other of [
    '#about',
    'https://levuche.com/?ref=OWNER',
    'https://shop.example/buy/b1',
    '//evil.example/buy/b1',
    'mailto:maya@example.com',
    'http://[',
  ])
    assert.equal(link(other), other);

  // Under a path (local and preview servers), a neighbour isn't this site.
  const local = 'http://localhost:8788/maya';
  assert.equal(link('/maya/buy/b1', local), '/maya/buy/b1?ref=FAN10');
  assert.equal(link('/mayabel/buy/b1', local), '/mayabel/buy/b1');
});
