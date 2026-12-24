import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  accessCookie,
  buyerAccountsSecret,
  buyerEmail,
  LINK_MINUTES,
  openAccess,
  sealAccess,
  setAccessCookie,
  SIGNED_IN_DAYS,
} from './buyer-access.ts';

const SECRET = 'a-made-up-secret-of-32-characters!';
const NOW = Date.parse('2026-12-24T06:00:00Z');
const MINUTE = 60_000;

test('signing in is there only with all three settings', () => {
  const on = {
    SELLING: 'on',
    BUYER_ACCOUNTS: 'on',
    BUYER_ACCESS_SECRET: SECRET,
  };
  assert.equal(buyerAccountsSecret(on), SECRET);
  assert.equal(buyerAccountsSecret({ ...on, SELLING: undefined }), null);
  assert.equal(buyerAccountsSecret({ ...on, BUYER_ACCOUNTS: 'true' }), null);
  assert.equal(
    buyerAccountsSecret({ ...on, BUYER_ACCESS_SECRET: undefined }),
    null
  );
  assert.equal(
    buyerAccountsSecret({ ...on, BUYER_ACCESS_SECRET: 'too short' }),
    null
  );
});

test('an email is read as people type it, and nothing else passes', () => {
  assert.equal(buyerEmail('  Fan@Example.COM '), 'fan@example.com');
  for (const bad of [
    null,
    '',
    'fan',
    'fan@example',
    'a@b.co, c@d.co',
    'Fan <fan@example.com>',
    'fan@example.com\nBcc: x@y.co',
    `${'a'.repeat(250)}@example.com`,
  ])
    assert.equal(buyerEmail(bad), null, String(bad));
});

test('a link opens for its own page, as a link, until it ends', async () => {
  const link = await sealAccess(SECRET, 'link', 's1', 'fan@example.com', NOW);
  // Lower case only: that is how a page's addresses are read.
  assert.match(link, /^[0-9a-f]+$/);
  assert.ok(!link.includes('fan'));
  const said = await openAccess(SECRET, 'link', 's1', link, NOW);
  assert.deepEqual(said, {
    email: 'fan@example.com',
    until: NOW + LINK_MINUTES * MINUTE,
  });
  const none = async (...args: Parameters<typeof openAccess>) =>
    assert.equal(await openAccess(...args), null);
  await none(SECRET, 'link', 's2', link, NOW);
  await none(SECRET, 'cookie', 's1', link, NOW);
  await none(`${SECRET}2`, 'link', 's1', link, NOW);
  await none(SECRET, 'link', 's1', link, NOW + LINK_MINUTES * MINUTE);
  const changed = link.slice(0, -2) + (link.endsWith('aa') ? 'bb' : 'aa');
  await none(SECRET, 'link', 's1', changed, NOW);
  await none(SECRET, 'link', 's1', 'a'.repeat(160), NOW);
  await none(SECRET, 'link', 's1', '../../etc', NOW);
});

test('two links for one person differ', async () => {
  const one = await sealAccess(SECRET, 'link', 's1', 'fan@example.com', NOW);
  const two = await sealAccess(SECRET, 'link', 's1', 'fan@example.com', NOW);
  assert.notEqual(one, two);
});

test('the cookie is locked to the address, or the path on the dev host', () => {
  const own = setAccessCookie('v', 'https://maya.levuche.page');
  assert.equal(
    own,
    `__Host-levuche_buyer=v; Path=/; Max-Age=${SIGNED_IN_DAYS * 86400}; Secure; HttpOnly; SameSite=Lax`
  );
  const dev = 'https://sites-dev.levuche.com/maya';
  assert.match(
    setAccessCookie('v', dev),
    /^levuche_buyer=v; Path=\/maya; .*Secure; HttpOnly/
  );
  assert.match(setAccessCookie(null, dev), /^levuche_buyer=; .*Max-Age=0/);
  assert.equal(accessCookie('a=1; levuche_buyer=x; b=2', dev), 'x');
  // A name without the prefix can be set by another address: not read here.
  assert.equal(
    accessCookie('levuche_buyer=x', 'https://maya.levuche.page'),
    null
  );
  assert.equal(
    accessCookie('__Host-levuche_buyer=y', 'https://maya.levuche.page'),
    'y'
  );
  assert.equal(accessCookie(null, dev), null);
});
