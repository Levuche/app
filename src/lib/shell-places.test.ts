import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  isHere,
  screenTitle,
  siteInPath,
  sitePlace,
  TEAM_PLACES,
} from './shell-places.ts';

const id = '0123456789abcdef01234567';

test("a page's Home is its own address only", () => {
  const home = sitePlace(id, 'home');
  assert.equal(isHere(`/sites/${id}`, home), true);
  assert.equal(isHere(`/sites/${id}/`, home), true);
  assert.equal(isHere(`/sites/${id}/selling`, home), false);
  assert.equal(isHere(`/sites/${id}/stats`, home), false);
});

test('Selling holds its screens, Start selling and the old Sales address', () => {
  const selling = sitePlace(id, 'sales');
  for (const path of ['selling', 'selling/orders', 'selling/setup', 'sales'])
    assert.equal(isHere(`/sites/${id}/${path}`, selling), true, path);
  assert.equal(isHere(`/sites/${id}/settings`, selling), false);
});

test('Page holds the editor, buyers and publishing', () => {
  const page = sitePlace(id, 'page');
  assert.equal(isHere(`/sites/${id}/edit`, page), true);
  assert.equal(isHere(`/sites/${id}/buyers/abc`, page), true);
  assert.equal(isHere(`/sites/${id}/publish`, page), true);
  assert.equal(isHere(`/sites/${id}`, page), false);
});

test('Settings holds the domain and policies screens', () => {
  const settings = sitePlace(id, 'settings');
  for (const path of ['settings', 'domain', 'policies', 'policies/new'])
    assert.equal(isHere(`/sites/${id}/${path}`, settings), true, path);
  assert.equal(isHere(`/sites/${id}/settingsx`, settings), false);
});

test('Reports and pauses is /staff and a report, not the other team screens', () => {
  const reports = TEAM_PLACES.find((one) => one.key === 'reports')!;
  assert.equal(isHere('/staff', reports), true);
  assert.equal(isHere('/staff/reports/9', reports), true);
  assert.equal(isHere('/staff/leads', reports), false);
});

test("the top bar names the screens that aren't a page's", () => {
  assert.equal(screenTitle('/'), 'Your pages');
  assert.equal(screenTitle('/new'), 'Make a page');
  assert.equal(screenTitle('/agents/requests/4'), 'AI agents');
  assert.equal(screenTitle('/staff/leads/new'), 'Leads');
  assert.equal(screenTitle('/staff'), 'Reports and pauses');
  assert.equal(screenTitle(`/sites/${id}`), '');
});

test('the page is read from its address', () => {
  assert.equal(siteInPath(`/sites/${id}/edit`), id);
  assert.equal(siteInPath(`/sites/${id}`), id);
  assert.equal(siteInPath('/sites/nope'), null);
  assert.equal(siteInPath('/'), null);
});
