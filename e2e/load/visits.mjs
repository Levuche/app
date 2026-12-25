// Thousands of visitors on creators' pages at once, on the local sites
// Worker only (e2e/sites-patient-d1.ts, which keeps every point it is
// given). Each visitor's steps are decided first and written in a ledger;
// afterwards the points and the short links' own counters are held against
// it: one view for each page a person opened, one press for each link, one
// click for each short link, each with the device, channel and tags it came
// with, and nothing for robots, prefetches and people who opted out.
//
// Usage: node e2e/load/visits.mjs <handles, comma separated> [visitors] [at once]
import { execFileSync } from 'node:child_process';

const SITES = 'http://localhost:3102';
const [list, visitors = 2000, atOnce = 200] = process.argv
  .slice(2)
  .map((one, at) => (at ? Number(one) : one));
const handles = list.split(',');

const PHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const DESKTOP =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
const TABLET =
  'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const KINDS = [
  { ua: PHONE, device: 'phone', channel: 'direct' },
  { ua: DESKTOP, device: 'desktop', channel: 'direct' },
  { ua: TABLET, device: 'tablet', channel: 'direct' },
  { ua: `${PHONE} Instagram 350.0.0.0`, device: 'phone', channel: 'instagram' },
  {
    ua: DESKTOP,
    device: 'desktop',
    channel: 'search',
    from: 'https://www.google.com/search?q=private',
  },
  { ua: PHONE, device: 'phone', channel: 'qr', query: 'lv=qr' },
  {
    ua: PHONE,
    device: 'phone',
    channel: 'email',
    query: 'utm_source=Newsletter&utm_medium=email&utm_campaign=Spring%20Sale',
    tags: { utm_source: 'newsletter', utm_medium: 'email' },
  },
  {
    ua: DESKTOP,
    device: 'desktop',
    channel: 'facebook',
    query: 'utm_source=fb&fbclid=abc123',
    tags: { utm_source: 'fb', click_id: 'meta' },
  },
  // Never counted.
  {
    ua: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    none: true,
  },
  { ua: DESKTOP, none: true, headers: { 'Sec-Purpose': 'prefetch;prerender' } },
  { ua: DESKTOP, none: true, opted: true, headers: { DNT: '1' } },
  { ua: DESKTOP, none: true, opted: true, headers: { 'Sec-GPC': '1' } },
];

const ledger = new Map();
const expect = (key) => ledger.set(key, (ledger.get(key) ?? 0) + 1);
let clicks = 0;
const failures = new Map();
const failed = (what) => failures.set(what, (failures.get(what) ?? 0) + 1);
const took = { page: [], short: [], press: [] };

async function ask(kind, address, init) {
  const from = performance.now();
  try {
    const answer = await fetch(address, { redirect: 'manual', ...init });
    const body = await answer.text();
    took[kind].push(performance.now() - from);
    return { status: answer.status, body, headers: answer.headers };
  } catch (error) {
    failed(`${kind}: ${error.cause?.code ?? error}`);
    return null;
  }
}

/** The pages of each site and the pings on them, read once before starting. */
const plan = [];
const robot = { 'User-Agent': 'Googlebot/2.1' };
for (const handle of handles) {
  const home = await ask('page', `${SITES}/${handle}`, { headers: robot });
  const paths = new Set([`/${handle}`]);
  for (const [, href] of home.body.matchAll(/<a [^>]*href="([^"]+)"/g))
    if (new URL(href, SITES).pathname.startsWith(`/${handle}/`))
      paths.add(new URL(href, SITES).pathname);
  for (const path of paths) {
    const page = await ask('page', SITES + path, { headers: robot });
    if (page.status !== 200) continue;
    const pings = [...page.body.matchAll(/ ping="([^"]+)"/g)].map((m) => m[1]);
    plan.push({ handle, path, pings, bytes: page.body.length });
  }
}
for (const all of Object.values(took)) all.length = 0;

const siteIds = new Set(
  local(
    `SELECT site_id AS id FROM handles WHERE handle IN (${handles.map((one) => `'${one}'`).join(',')})`
  ).map((row) => row.id)
);

const start = performance.now();
let next = 0;
async function visitor() {
  for (let n = next++; n < visitors; n = next++) {
    const kind = KINDS[n % KINDS.length];
    const { handle, path, pings } = plan[(n * 7) % plan.length];
    const headers = {
      'User-Agent': kind.ua,
      ...(kind.from ? { Referer: kind.from } : {}),
      ...kind.headers,
    };
    const page = await ask(
      'page',
      `${SITES}${path}${kind.query ? `?${kind.query}` : ''}`,
      { headers }
    );
    if (page && page.status !== 200) failed(`page ${page.status}`);
    if (page && !kind.none) {
      expect('view');
      expect(`view|device=${kind.device}`);
      expect(`view|channel=${kind.channel}`);
      for (const [name, value] of Object.entries(kind.tags ?? {}))
        expect(`view|${name}=${value}`);
    }
    if (n % 2 === 0 && pings.length) {
      const press = await ask(
        'press',
        new URL(pings[n % pings.length], SITES),
        {
          method: 'POST',
          headers: {
            ...headers,
            'Content-Type': 'text/ping',
            'Ping-From': SITES + path,
            'Ping-To': 'https://example.com/',
          },
          body: 'PING',
        }
      );
      if (press && press.status !== 204) failed(`press ${press.status}`);
      if (press && !kind.none) expect('link');
    }
    if (n % 3 === 0) {
      const short = await ask('short', `${SITES}/${handle}/go/spring`, {
        headers,
      });
      if (short && ![301, 302, 303, 307].includes(short.status))
        failed(`short link ${short.status}`);
      else if (short) {
        const to = new URL(short.headers.get('Location'));
        if (to.searchParams.get('utm_source') !== 'instagram')
          failed('short link without its tags');
        // A person who opted out still moves the link's own counter.
        if (!kind.none || kind.opted) clicks += 1;
        if (!kind.none) expect('click');
      }
    }
  }
}
const before = shortClicks();
const earlier = await points();
await Promise.all(Array.from({ length: atOnce }, visitor));
const seconds = (performance.now() - start) / 1000;

/** Points these sites have had so far, added up over all of them. */
async function points() {
  const all = await (await fetch(`${SITES}/_load/counts`)).json();
  const sum = {};
  for (const [key, n] of Object.entries(all)) {
    const [site, ...rest] = key.split('|');
    if (!siteIds.has(site)) continue;
    sum[rest.join('|')] = (sum[rest.join('|')] ?? 0) + n;
  }
  return sum;
}

function shortClicks() {
  return (
    local(
      `SELECT sum(l.clicks) AS n FROM short_links l JOIN handles h ON h.site_id = l.site_id WHERE h.handle IN (${handles.map((one) => `'${one}'`).join(',')})`
    )[0]?.n ?? 0
  );
}

/** Rows from the local D1 the sites Worker reads. */
function local(sql) {
  const out = execFileSync(
    'npx',
    ['wrangler', 'd1', 'execute', 'DB', '--local', '--json', '--command', sql],
    { env: { ...process.env, CI: '1' }, stdio: 'pipe' }
  );
  return JSON.parse(out)[0].results;
}

// Counters are written after the answer has gone: give the last ones a moment.
await new Promise((done) => setTimeout(done, 2000));
const counted = await points();
for (const [key, n] of Object.entries(earlier)) counted[key] -= n;
const requests = Object.values(took).flat().length;
console.log(
  `${visitors} visitors on ${plan.length} pages of ${handles.length} sites, ${atOnce} at once: ${requests} requests in ${seconds.toFixed(1)} s, ${(requests / seconds).toFixed(0)} a second`
);
console.log(
  `pages of ${Math.min(...plan.map((p) => p.bytes))} to ${Math.max(...plan.map((p) => p.bytes))} bytes`
);
for (const [name, all] of Object.entries(took)) {
  all.sort((a, b) => a - b);
  const at = (share) =>
    all[Math.min(all.length - 1, Math.floor(all.length * share))] ?? 0;
  console.log(
    `${name.padEnd(6)} median ${at(0.5).toFixed(0)} ms  95% ${at(0.95).toFixed(0)} ms  worst ${at(1).toFixed(0)} ms`
  );
}
const wrong = [];
for (const [key, n] of ledger)
  if (counted[key] !== n)
    wrong.push(`${key}: ${n} happened, ${counted[key] ?? 0} counted`);
for (const kind of ['view', 'click', 'link'])
  if (!ledger.has(kind) && counted[kind])
    wrong.push(`${kind}: none happened, ${counted[kind]} counted`);
const moved = shortClicks() - before;
if (moved !== clicks)
  wrong.push(`short links' own counters: ${clicks} clicks, ${moved} counted`);
for (const [what, n] of failures) wrong.push(`${n} x ${what}`);
if (wrong.length) {
  console.error(`FAULT\n${wrong.join('\n')}`);
  process.exitCode = 1;
} else
  console.log(
    `Every one counted: ${ledger.get('view')} views, ${ledger.get('link') ?? 0} presses, ${clicks} short link clicks.`
  );
