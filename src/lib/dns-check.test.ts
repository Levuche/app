// The nightly DNS and domain-name check (#1537). Run with `npm test`. No
// network: fetch is stood in, and the script runs for real with a stand-in
// fetch loaded first.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, test } from 'node:test';
import {
  CLOUDFLARE_IPS_URL,
  daysLeft,
  DNS_RECORDS,
  DOMAINS,
  expiryDate,
  expiryLevel,
  type ExpectedRecord,
  inRanges,
  lookup,
  normalizeAnswer,
  RDAP_BOOTSTRAP_URL,
  rdapBase,
  recordProblem,
  reportLines,
  RESOLVERS,
  runDnsCheck,
  WILDCARD_PROBE,
} from './dns-check.ts';

const RANGES = ['104.16.0.0/13', '172.64.0.0/13', '2606:4700::/32'];
const NOW = new Date('2027-01-01T00:00:00Z');
const BOOTSTRAP = {
  services: [
    [['com', 'net'], ['https://rdap.example-com.test/com/v1/']],
    [['page', 'app'], ['https://rdap.example-page.test/rdap']],
  ],
};

interface Answer {
  status?: number;
  body?: unknown;
  throws?: boolean;
}

/** A stand-in fetch: `answers(url)` says what each address gives back. */
function fakeFetch(answers: (url: string) => Answer | undefined) {
  const calls: string[] = [];
  const fetchImpl = async (url: string) => {
    calls.push(url);
    const answer = answers(url);
    if (!answer || answer.throws) throw new TypeError('fetch failed');
    const status = answer.status ?? 200;
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => answer.body,
    };
  };
  return { fetchImpl, calls };
}

const doh = (
  Status: number,
  Answer: { type: number; data: string }[] = []
) => ({
  body: { Status, Answer },
});

const record = (over: Partial<ExpectedRecord>): ExpectedRecord => ({
  name: 'app.levuche.com',
  type: 'A',
  expect: 'cloudflare',
  why: 'the app',
  ...over,
});

test('answers are written the way the list writes them', () => {
  assert.equal(
    normalizeAnswer('CNAME', 'Host.Example.TEST.'),
    'host.example.test'
  );
  assert.equal(
    normalizeAnswer('MX', '10 MX.example.test.'),
    '10 mx.example.test'
  );
  assert.equal(
    normalizeAnswer('NS', 'ada.ns.cloudflare.com.'),
    'ada.ns.cloudflare.com'
  );
  assert.equal(normalizeAnswer('A', ' 104.16.1.1 '), '104.16.1.1');
  // A TXT answer comes quoted, a long one in several strings.
  assert.equal(normalizeAnswer('TXT', '"v=spf1 -all"'), 'v=spf1 -all');
  assert.equal(
    normalizeAnswer('TXT', '"v=spf1 include:a.test " "~all"'),
    'v=spf1 include:a.test ~all'
  );
  assert.equal(
    normalizeAnswer('TXT', 'v=DMARC1; p=reject'),
    'v=DMARC1; p=reject'
  );
});

test('an address is matched against v4 and v6 ranges', () => {
  assert.equal(inRanges('104.21.5.6', RANGES), true);
  assert.equal(inRanges('172.67.200.1', RANGES), true);
  assert.equal(inRanges('104.24.0.1', RANGES), false);
  assert.equal(inRanges('8.8.8.8', RANGES), false);
  assert.equal(inRanges('2606:4700:3030::ac43:c8ab', RANGES), true);
  assert.equal(inRanges('2606:4701::1', RANGES), false);
  // A v4 address never matches a v6 range, and nonsense matches nothing.
  assert.equal(inRanges('38.70.0.0', ['2606:4700::/32']), false);
  assert.equal(inRanges('999.1.1.1', RANGES), false);
  assert.equal(inRanges('not-an-address', RANGES), false);
  assert.equal(inRanges('100::', ['100::/64']), true);
});

test('lookup asks the first resolver, and the second only when it fails', async () => {
  const one = fakeFetch((url) =>
    url.startsWith(RESOLVERS[0])
      ? doh(0, [
          { type: 5, data: 'app.levuche.com.cdn.test.' },
          { type: 1, data: '104.21.5.6' },
          { type: 1, data: '172.67.200.1' },
          { type: 1, data: '104.21.5.6' },
        ])
      : undefined
  );
  assert.deepEqual(await lookup(record({}), one.fetchImpl), {
    ok: true,
    answers: ['104.21.5.6', '172.67.200.1'],
  });
  assert.equal(one.calls.length, 1);
  assert.match(one.calls[0], /\?name=app\.levuche\.com&type=A$/);

  const second = fakeFetch((url) =>
    url.startsWith(RESOLVERS[0])
      ? { throws: true }
      : doh(0, [{ type: 1, data: '104.21.5.6' }])
  );
  assert.deepEqual(await lookup(record({}), second.fetchImpl), {
    ok: true,
    answers: ['104.21.5.6'],
  });
  assert.equal(second.calls.length, 2);

  const none = fakeFetch(() => ({ status: 503 }));
  assert.deepEqual(await lookup(record({}), none.fetchImpl), {
    ok: false,
    reason: 'the resolver answered HTTP 503',
  });
  const down = fakeFetch(() => ({ throws: true }));
  assert.deepEqual(await lookup(record({}), down.fetchImpl), {
    ok: false,
    reason: 'no resolver answered',
  });
});

test('NXDOMAIN is no answers, SERVFAIL is a problem of its own', async () => {
  const gone = fakeFetch(() => doh(3));
  assert.deepEqual(await lookup(record({}), gone.fetchImpl), {
    ok: true,
    answers: [],
  });
  const broken = fakeFetch(() => doh(2));
  const found = await lookup(record({}), broken.fetchImpl);
  assert.deepEqual(found, {
    ok: false,
    reason: 'the resolver could not get an answer (SERVFAIL)',
  });
  assert.equal(
    recordProblem(record({}), found, RANGES),
    'app.levuche.com A: the resolver could not get an answer (SERVFAIL).'
  );
});

test('a TXT row reads only the lines with its prefix, never a token', async () => {
  const { fetchImpl } = fakeFetch(() =>
    doh(0, [
      { type: 16, data: '"some-site-verification=abc123"' },
      { type: 16, data: '"v=spf1 include:mail.test " "-all"' },
    ])
  );
  const found = await lookup(
    { name: 'levuche.com', type: 'TXT', prefix: 'v=spf1' },
    fetchImpl
  );
  assert.deepEqual(found, {
    ok: true,
    answers: ['v=spf1 include:mail.test -all'],
  });
});

test('each kind of row fails red only when it should', () => {
  const ok = (answers: string[]) => ({ ok: true as const, answers });
  // Proxied names: every address in Cloudflare's ranges.
  assert.equal(recordProblem(record({}), ok(['104.21.5.6']), RANGES), null);
  assert.equal(
    recordProblem(record({}), ok([]), RANGES),
    'app.levuche.com A is missing (the app).'
  );
  assert.equal(
    recordProblem(record({}), ok(['104.21.5.6', '203.0.113.9']), RANGES),
    'app.levuche.com A points outside Cloudflare: 203.0.113.9 (the app; it should be proxied).'
  );
  assert.equal(
    recordProblem(record({}), ok(['104.21.5.6']), null),
    "app.levuche.com A: couldn't read Cloudflare's address ranges."
  );

  // Name servers: every one ends the same way.
  const ns = record({
    name: 'levuche.page',
    type: 'NS',
    expect: { endsWith: '.ns.cloudflare.com' },
    why: 'who answers',
  });
  assert.equal(
    recordProblem(
      ns,
      ok(['ada.ns.cloudflare.com', 'bob.ns.cloudflare.com']),
      null
    ),
    null
  );
  assert.equal(
    recordProblem(
      ns,
      ok(['ada.ns.cloudflare.com', 'ns1.elsewhere.test']),
      null
    ),
    "levuche.page NS changed: ns1.elsewhere.test doesn't end with .ns.cloudflare.com (who answers)."
  );

  // Pinned values: exactly these, in any order, written either way.
  const mx = record({
    name: 'levuche.com',
    type: 'MX',
    expect: ['20 b.mail.test.', '10 A.mail.test'],
    why: 'mail',
  });
  assert.equal(
    recordProblem(mx, ok(['10 a.mail.test', '20 b.mail.test']), null),
    null
  );
  assert.equal(
    recordProblem(mx, ok(['10 a.mail.test', '30 c.mail.test']), null),
    'levuche.com MX changed: expected 20 b.mail.test; found 30 c.mail.test (mail).'
  );

  // Not pinned yet: only missing fails. Unconfirmed: never fails.
  const status = record({
    name: 'status.levuche.com',
    type: 'CNAME',
    expect: 'present',
    why: 'the status page',
  });
  assert.equal(recordProblem(status, ok(['anything.test']), null), null);
  assert.equal(
    recordProblem(status, ok([]), null),
    'status.levuche.com CNAME is missing (the status page).'
  );
  const dmarc = record({
    name: '_dmarc.levuche.com',
    type: 'TXT',
    prefix: 'v=DMARC1',
    expect: 'unconfirmed',
    why: 'dmarc',
  });
  assert.equal(recordProblem(dmarc, ok([]), null), null);
  assert.equal(
    recordProblem(dmarc, { ok: false, reason: 'no resolver answered' }, null),
    null
  );
});

test('the end date comes from the registry the bootstrap names', () => {
  assert.equal(
    rdapBase(BOOTSTRAP, 'levuche.com'),
    'https://rdap.example-com.test/com/v1/'
  );
  assert.equal(
    rdapBase(BOOTSTRAP, 'levuche.PAGE'),
    'https://rdap.example-page.test/rdap/'
  );
  assert.equal(rdapBase(BOOTSTRAP, 'levuche.org'), null);
  assert.equal(rdapBase(null, 'levuche.com'), null);

  assert.deepEqual(
    expiryDate({
      events: [
        { eventAction: 'registration', eventDate: '2025-03-01T10:00:00Z' },
        { eventAction: 'expiration', eventDate: '2027-03-01T10:00:00Z' },
      ],
    }),
    new Date('2027-03-01T10:00:00Z')
  );
  assert.equal(expiryDate({ events: [{ eventAction: 'registration' }] }), null);
  assert.equal(
    expiryDate({ events: [{ eventAction: 'expiration', eventDate: 'soon' }] }),
    null
  );
  assert.equal(expiryDate('nonsense'), null);
});

test('red at 30 days or fewer, a warning at 60 or fewer', () => {
  const day = (n: number) => new Date(NOW.getTime() + n * 86_400_000);
  assert.equal(daysLeft(day(31), NOW), 31);
  assert.equal(daysLeft(new Date(day(31).getTime() - 1), NOW), 30);
  assert.equal(daysLeft(day(-2), NOW), -2);
  assert.equal(expiryLevel(-2), 'fail');
  assert.equal(expiryLevel(0), 'fail');
  assert.equal(expiryLevel(30), 'fail');
  assert.equal(expiryLevel(31), 'warn');
  assert.equal(expiryLevel(60), 'warn');
  assert.equal(expiryLevel(61), 'ok');
});

/** A whole night that passes: every list row answered as it should be. */
function goodNight(ends: Record<string, string>) {
  return (url: string): Answer | undefined => {
    if (url === CLOUDFLARE_IPS_URL)
      return {
        body: {
          result: {
            ipv4_cidrs: RANGES.slice(0, 2),
            ipv6_cidrs: RANGES.slice(2),
          },
        },
      };
    if (url === RDAP_BOOTSTRAP_URL) return { body: BOOTSTRAP };
    const rdap = /\/domain\/([\w.]+)$/.exec(url)?.[1];
    if (rdap)
      return ends[rdap]
        ? {
            body: {
              events: [{ eventAction: 'expiration', eventDate: ends[rdap] }],
            },
          }
        : { status: 404 };
    const query = new URL(url).searchParams;
    const type = query.get('type');
    if (type === 'A') return doh(0, [{ type: 1, data: '104.21.5.6' }]);
    if (type === 'NS')
      return doh(0, [
        { type: 2, data: 'ada.ns.cloudflare.com.' },
        { type: 2, data: 'bob.ns.cloudflare.com.' },
      ]);
    if (type === 'CNAME')
      return doh(0, [{ type: 5, data: 'pages.status.test.' }]);
    if (type === 'MX') return doh(0, [{ type: 15, data: '10 mx.mail.test.' }]);
    if (type === 'TXT')
      return doh(0, [
        { type: 16, data: '"v=spf1 include:mail.test -all"' },
        { type: 16, data: '"v=DMARC1; p=reject"' },
      ]);
    return doh(3);
  };
}

test('a good night has no problems, and the log shows every row', async () => {
  const { fetchImpl, calls } = fakeFetch(
    goodNight({
      'levuche.com': '2027-12-01T00:00:00Z',
      'levuche.page': '2027-06-01T00:00:00Z',
    })
  );
  const report = await runDnsCheck({ fetchImpl, now: NOW });
  assert.deepEqual(report.problems, []);
  assert.deepEqual(report.warnings, []);
  assert.equal(report.seen.length, DNS_RECORDS.length);
  // Cloudflare's ranges are read once, not for every row.
  assert.equal(calls.filter((url) => url === CLOUDFLARE_IPS_URL).length, 1);
  const lines = reportLines(report);
  assert.ok(
    lines.includes(
      'status.levuche.com CNAME: pages.status.test [not pinned yet]'
    )
  );
  assert.ok(lines.includes(`${WILDCARD_PROBE} A: 104.21.5.6`));
  assert.ok(lines.includes('levuche.com MX: 10 mx.mail.test [not pinned yet]'));
  assert.ok(
    lines.includes(
      '_dmarc.levuche.page TXT (v=DMARC1): v=DMARC1; p=reject [not pinned yet]'
    )
  );
  assert.ok(lines.includes('levuche.page ends on 2027-06-01 (151 days)'));
});

test('the list keeps to public records and covers what matters', () => {
  const names = new Set(DNS_RECORDS.map((one) => one.name));
  for (const name of [
    'levuche.com',
    'www.levuche.com',
    'app.levuche.com',
    'dev.levuche.com',
    'app-dev.levuche.com',
    'sites-dev.levuche.com',
    'status.levuche.com',
    'levuche.page',
    WILDCARD_PROBE,
  ])
    assert.ok(names.has(name), name);
  assert.deepEqual([...DOMAINS], ['levuche.com', 'levuche.page']);
  for (const one of DNS_RECORDS) {
    // A TXT row always names its prefix, so no other line on the name is read.
    if (one.type === 'TXT') assert.ok(one.prefix, one.name);
    assert.match(one.name, /(^|\.)levuche\.(com|page)$/);
  }
});

test('a missing record, a near end date and an unread registry', async () => {
  const night = goodNight({
    'levuche.com': '2027-01-20T00:00:00Z',
    'levuche.page': '2027-02-15T00:00:00Z',
  });
  const { fetchImpl } = fakeFetch((url) =>
    url.includes('name=app-dev.levuche.com') ? doh(3) : night(url)
  );
  const report = await runDnsCheck({ fetchImpl, now: NOW });
  assert.deepEqual(report.problems, [
    'app-dev.levuche.com A is missing (the dev app).',
    'levuche.com ends on 2027-01-20, in 19 days: renew it now.',
  ]);
  assert.deepEqual(report.warnings, [
    'levuche.page ends on 2027-02-15, in 45 days: check that it renews.',
  ]);

  const quiet = fakeFetch((url) =>
    url === RDAP_BOOTSTRAP_URL ? { throws: true } : night(url)
  );
  const unread = await runDnsCheck({ fetchImpl: quiet.fetchImpl, now: NOW });
  assert.deepEqual(unread.problems, [
    "levuche.com: couldn't read IANA's list of RDAP servers.",
    "levuche.page: couldn't read IANA's list of RDAP servers.",
  ]);
  // A registry that drops the first connection is asked again.
  let dropped = false;
  const flaky = fakeFetch((url) => {
    if (url.includes('/domain/levuche.page') && !dropped) {
      dropped = true;
      return { throws: true };
    }
    return night(url);
  });
  const again = await runDnsCheck({ fetchImpl: flaky.fetchImpl, now: NOW });
  assert.equal(dropped, true);
  assert.equal(again.ends[1].ok, true);
  assert.equal(
    flaky.calls.filter((url) => url.includes('/domain/levuche.page')).length,
    2
  );
});

const temp = mkdtempSync(join(tmpdir(), 'dns-check-'));
after(() => rmSync(temp, { recursive: true, force: true }));

/** Runs scripts/dns-check.mjs with `answers` standing in for the network. */
function runScript(ends: Record<string, string>, failName?: string) {
  const stub = join(temp, `stub-${Math.random().toString(36).slice(2)}.mjs`);
  writeFileSync(
    stub,
    `const ends = ${JSON.stringify(ends)};
const failName = ${JSON.stringify(failName ?? null)};
const answer = (body, status = 200) => ({ ok: status < 300, status, json: async () => body });
globalThis.fetch = async (url) => {
  if (url === ${JSON.stringify(CLOUDFLARE_IPS_URL)})
    return answer({ result: { ipv4_cidrs: ['104.16.0.0/13'], ipv6_cidrs: [] } });
  if (url === ${JSON.stringify(RDAP_BOOTSTRAP_URL)})
    return answer(${JSON.stringify(BOOTSTRAP)});
  const rdap = /\\/domain\\/([\\w.]+)$/.exec(url)?.[1];
  if (rdap) return answer({ events: [{ eventAction: 'expiration', eventDate: ends[rdap] }] });
  const query = new URL(url).searchParams;
  if (query.get('name') === failName) return answer({ Status: 3 });
  const type = query.get('type');
  if (type === 'A') return answer({ Status: 0, Answer: [{ type: 1, data: '104.21.5.6' }] });
  if (type === 'NS') return answer({ Status: 0, Answer: [{ type: 2, data: 'ada.ns.cloudflare.com.' }] });
  if (type === 'CNAME') return answer({ Status: 0, Answer: [{ type: 5, data: 'pages.status.test.' }] });
  if (type === 'MX') return answer({ Status: 0, Answer: [{ type: 15, data: '10 mx.mail.test.' }] });
  if (type === 'TXT') return answer({ Status: 0, Answer: [{ type: 16, data: '"v=spf1 -all"' }, { type: 16, data: '"v=DMARC1; p=reject"' }] });
  return answer({ Status: 3 });
};
`
  );
  const output = join(temp, `output-${Math.random().toString(36).slice(2)}`);
  const summary = `${output}-summary`;
  writeFileSync(output, '');
  writeFileSync(summary, '');
  const run = spawnSync(
    process.execPath,
    [
      '--import',
      stub,
      resolve(import.meta.dirname, '../../scripts/dns-check.mjs'),
    ],
    {
      encoding: 'utf8',
      env: {
        ...process.env,
        GITHUB_OUTPUT: output,
        GITHUB_STEP_SUMMARY: summary,
      },
    }
  );
  return {
    run,
    output: readFileSync(output, 'utf8'),
    summary: readFileSync(summary, 'utf8'),
  };
}

test('the script passes a good night and fails a bad one', () => {
  const far = new Date(Date.now() + 400 * 86_400_000).toISOString();
  const soon = new Date(Date.now() + 45.5 * 86_400_000).toISOString();
  const good = runScript({ 'levuche.com': far, 'levuche.page': soon });
  assert.equal(good.run.status, 0, good.run.stdout + good.run.stderr);
  assert.match(
    good.run.stdout,
    /status\.levuche\.com CNAME: pages\.status\.test \[not pinned yet\]/
  );
  assert.match(
    good.run.stdout,
    /::warning::levuche\.page ends on .+ in 45 days/
  );
  assert.match(
    good.output,
    /^warning=levuche\.page ends on .+ in 45 days: check that it renews\.\n$/
  );
  assert.match(good.summary, /## DNS and domain names/);

  const bad = runScript(
    { 'levuche.com': far, 'levuche.page': far },
    'app.levuche.com'
  );
  assert.equal(bad.run.status, 1);
  assert.match(
    bad.run.stdout,
    /::error::app\.levuche\.com A is missing \(the app\)\./
  );
  assert.equal(bad.output, '');
});

test('a mail record that goes missing fails, whatever its value was', () => {
  const mx = DNS_RECORDS.find((one) => one.type === 'MX');
  assert.ok(mx);
  assert.equal(mx.expect, 'present');
  assert.equal(
    recordProblem(mx, { ok: true, answers: [] }, null),
    'levuche.com MX is missing (mail to levuche.com).'
  );
  assert.equal(
    recordProblem(mx, { ok: true, answers: ['10 mx.other.test'] }, null),
    null
  );
  for (const one of DNS_RECORDS) assert.notEqual(one.expect, 'unconfirmed');
});
