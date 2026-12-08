// Own domains' checks (#591, #593). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  daysUntil,
  domainPaid,
  domainProblem,
  domainState,
  type DomainRow,
  lapsedTarget,
  looksBare,
  makeVerifyCode,
  paidUntilFrom,
  typedDomain,
  verifyName,
  verifyValue,
  wantsCheck,
} from './domains.ts';

const NOW = new Date('2026-12-08T00:00:00.000Z');

const row = (over: Partial<DomainRow> = {}): DomainRow => ({
  siteId: 's1',
  hostname: 'www.example.com',
  verifyCode: 'a'.repeat(24),
  verifiedAt: '2026-12-07T00:00:00.000Z',
  cloudflareId: 'cf1',
  hostnameStatus: 'active',
  sslStatus: 'active',
  problem: null,
  checkedAt: null,
  liveAt: null,
  paidUntil: '2027-12-07T00:00:00.000Z',
  createdAt: '2026-12-07T00:00:00.000Z',
  ...over,
});

test('a typed domain is cleaned up before it is checked', () => {
  assert.equal(
    typedDomain('  HTTPS://WWW.Example.com/about?x=1 '),
    'www.example.com'
  );
  assert.equal(typedDomain('links.example.com.'), 'links.example.com');
  assert.equal(typedDomain('www.example.com:443'), 'www.example.com');
});

test('only real domains that are not Levuche’s are taken', () => {
  assert.equal(domainProblem('www.example.com'), null);
  assert.equal(domainProblem('example.co.uk'), null);
  assert.equal(domainProblem('xn--bcher-kva.example'), null);
  assert.match(domainProblem('') ?? '', /Type the domain/);
  assert.match(domainProblem('localhost') ?? '', /dot/);
  assert.match(domainProblem('192.168.0.1') ?? '', /IP address/);
  assert.match(domainProblem('-bad.example.com') ?? '', /isn’t a domain/);
  assert.match(domainProblem('ex ample.com') ?? '', /isn’t a domain/);
  assert.match(domainProblem('example.c0m') ?? '', /ending/);
  assert.match(domainProblem('sam.levuche.page') ?? '', /belongs to Levuche/);
  assert.match(domainProblem('levuche.com') ?? '', /belongs to Levuche/);
  assert.match(domainProblem(`${'a'.repeat(250)}.com`) ?? '', /too long/);
});

test('the records the creator adds', () => {
  assert.equal(verifyName('www.example.com'), '_levuche.www.example.com');
  assert.equal(verifyValue('abc'), 'levuche-verify=abc');
  assert.match(makeVerifyCode(), /^[0-9a-f]{24}$/);
  assert.notEqual(makeVerifyCode(), makeVerifyCode());
  assert.equal(looksBare('example.com'), true);
  assert.equal(looksBare('www.example.com'), false);
});

test('a domain is checking, pointing, live or lapsed', () => {
  assert.equal(domainState(row({ verifiedAt: null }), NOW), 'checking');
  assert.equal(
    domainState(row({ sslStatus: 'pending_validation' }), NOW),
    'pointing'
  );
  assert.equal(domainState(row(), NOW), 'live');
  assert.equal(
    domainState(row({ paidUntil: '2026-12-01T00:00:00.000Z' }), NOW),
    'lapsed'
  );
  assert.equal(domainState(row({ paidUntil: null }), NOW), 'lapsed');
  assert.equal(
    domainPaid({ paidUntil: '2026-12-08T00:00:00.001Z' }, NOW),
    true
  );
  assert.equal(
    domainPaid({ paidUntil: '2026-12-08T00:00:00.000Z' }, NOW),
    false
  );
});

test('only a domain still setting up, in its first days, is re-checked', () => {
  const setting = row({ hostnameStatus: 'pending', sslStatus: 'initializing' });
  assert.equal(wantsCheck(setting, NOW), true);
  assert.equal(wantsCheck(row(), NOW), false);
  assert.equal(wantsCheck(row({ ...setting, verifiedAt: null }), NOW), false);
  assert.equal(
    wantsCheck({ ...setting, createdAt: '2026-12-01T00:00:00.000Z' }, NOW),
    false
  );
});

test('the paid year is the latest active domain row Buildbase holds', () => {
  const held = [
    {
      itemSlug: 'domain',
      itemKind: 'feature',
      status: 'active',
      expiresAt: '2027-12-07T00:00:00.000Z',
    },
    {
      itemSlug: 'domain',
      itemKind: 'feature',
      status: 'active',
      expiresAt: '2028-12-06T00:00:00.000Z',
    },
    {
      itemSlug: 'domain',
      itemKind: 'feature',
      status: 'pending',
      expiresAt: '2029-12-06T00:00:00.000Z',
    },
    {
      itemSlug: 'site',
      itemKind: 'feature',
      status: 'active',
      expiresAt: '2030-01-01T00:00:00.000Z',
    },
  ];
  assert.equal(paidUntilFrom(held), '2028-12-06T00:00:00.000Z');
  assert.equal(paidUntilFrom([]), null);
  assert.equal(daysUntil('2026-12-15T00:00:00.000Z', NOW), 7);
});

test('a lapsed domain sends visitors to the same page on levuche.page', () => {
  const at = (path: string) => new URL(`https://www.example.com${path}`);
  assert.equal(
    lapsedTarget('https://sam.levuche.page', at('/')),
    'https://sam.levuche.page/'
  );
  assert.equal(
    lapsedTarget('https://sam.levuche.page', at('/shop?ref=ig')),
    'https://sam.levuche.page/shop?ref=ig'
  );
});
