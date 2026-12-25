// The handle rules the new-site form and createSite share. Run with
// `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  handleProblem,
  handleSuggestions,
  isHandle,
  RESERVED_HANDLES,
  siteAddress,
  addressAround,
} from './handle.ts';

test('handles are 3 to 30 lowercase letters and numbers, hyphens between', () => {
  for (const handle of [
    'sam',
    'sam-rivera',
    'studio-42',
    'a1b',
    'x'.repeat(30),
  ])
    assert.equal(isHandle(handle), true, handle);
  for (const handle of [
    'ab',
    'x'.repeat(31),
    'Sam',
    '-sam',
    'sam-',
    'sam--rivera',
    'sam rivera',
    'sam_rivera',
    'sam.rivera',
    'sám',
  ])
    assert.equal(isHandle(handle), false, handle);
});

test('a handle is a levuche.page address', () => {
  assert.equal(siteAddress('sam'), 'sam.levuche.page');
  assert.deepEqual(addressAround(), { before: '', after: '.levuche.page' });
});

test('on dev a handle is a path on the one sites host (#292)', (t) => {
  process.env.NEXT_PUBLIC_SITES_PATH_HOST = ' Sites-Dev.levuche.com ';
  t.after(() => delete process.env.NEXT_PUBLIC_SITES_PATH_HOST);
  assert.equal(siteAddress('sam'), 'sites-dev.levuche.com/sam');
  assert.deepEqual(addressAround(), {
    before: 'sites-dev.levuche.com/',
    after: '',
  });
});

test("Levuche's own words and well-known brands are kept back", () => {
  for (const handle of ['levuche', 'admin', 'help', 'www', 'instagram'])
    assert.match(handleProblem(handle) ?? '', /kept for Levuche/, handle);
  assert.equal(handleProblem('sam-rivera'), null);
  assert.match(handleProblem('Sam') ?? '', /lowercase/);
  for (const handle of RESERVED_HANDLES)
    assert.equal(isHandle(handle), true, `${handle} is a handle at all`);
});

test("the names of Levuche's buying and selling pages are kept back", () => {
  const kept = `access affiliate affiliate-program affiliates app-dev bank booking
    bookings buy buyer buyer-dev buyers cancel claim claims closed
    course courses customer customers dispute disputes domains download
    downloads earnings fan fans fonts gift gifts inbox library
    marketplace member members membership memberships message messages
    partner partners payout payouts policies purchase purchases receipt
    receipts refund refunds request requests return returns seller
    sellers selling sites-dev stop-emails subscription subscriptions tax
    taxes ticket tickets unsubscribe wallet`;
  for (const handle of kept.split(/\s+/))
    assert.match(handleProblem(handle) ?? '', /kept for Levuche\.$/, handle);
  // Too short to be a handle at all.
  for (const handle of ['me', 'my'])
    assert.match(handleProblem(handle) ?? '', /3 to 30/, handle);
  // A name with one of them in it is anyone's.
  for (const handle of ['fan-club', 'gifts-by-sam'])
    assert.equal(handleProblem(handle), null, handle);
});

test('suggestions are valid, unreserved and different', () => {
  const names = handleSuggestions('sam');
  assert.ok(names.length >= 4);
  assert.equal(new Set(names).size, names.length);
  for (const name of names) assert.equal(handleProblem(name), null, name);
  for (const name of handleSuggestions('a-very-long-name-that-fills-it'))
    assert.equal(handleProblem(name), null, name);
  assert.deepEqual(handleSuggestions('--'), []);
});
