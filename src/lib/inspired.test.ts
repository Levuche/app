// Starting a page from a live page's badge (#8): which page, what of its
// look comes across, and where sign-in sends the visitor. Run with
// `npm test`; reading a live page from D1 is in db.test.ts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  inspiredName,
  inspiredStartFrom,
  likeFrom,
  newPageAddress,
} from './inspired.ts';

test('like= takes a page address only', () => {
  assert.equal(likeFrom('Maya'), 'maya');
  assert.equal(likeFrom(' maya-k '), 'maya-k');
  assert.equal(likeFrom('../staff'), undefined);
  assert.equal(likeFrom(['maya']), undefined);
  assert.equal(likeFrom(undefined), undefined);
  assert.equal(inspiredStartFrom('fresh'), 'fresh');
  assert.equal(inspiredStartFrom('anything'), 'look');
});

test('the page is named by its profile, else its handle', () => {
  const header = (name: unknown) => ({
    blocks: [{ id: 'a', type: 'creator-header', props: { name } }],
  });
  assert.equal(inspiredName(header(' Maya K '), 'maya'), 'Maya K');
  assert.equal(inspiredName(header(''), 'maya'), '@maya');
  assert.equal(inspiredName({ blocks: [] }, 'maya'), '@maya');
});

test('sign-in comes back to Make a page with the tags, the page and the name', () => {
  const search =
    '?like=maya&utm_source=levuche_page&utm_medium=creator_page&utm_campaign=badge&utm_content=maya&ref=PARTNER&other=x';
  const to = new URL(
    newPageAddress(search, { like: 'maya', name: ' Sam ' }),
    'https://app.test'
  );
  assert.equal(to.pathname, '/new');
  assert.deepEqual(Object.fromEntries(to.searchParams), {
    utm_source: 'levuche_page',
    utm_medium: 'creator_page',
    utm_campaign: 'badge',
    utm_content: 'maya',
    ref: 'PARTNER',
    like: 'maya',
    name: 'Sam',
  });
  // Fresh keeps the page it came from, so it still counts.
  assert.equal(
    newPageAddress('', { like: 'maya', fresh: true }),
    '/new?like=maya&look=fresh'
  );
  assert.equal(newPageAddress('', { like: '../x' }), '/new');
});
