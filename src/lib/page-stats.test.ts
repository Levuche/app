// Reading page stats (#460): the SQL the reader writes, its refusals, and
// a report read from a stand-in SQL API. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { standInFetch } from '../test/analytics-engine.mjs';
import {
  dailySql,
  dimensionSql,
  isRange,
  isSiteId,
  mergeBlankChannels,
  query,
  readRecent,
  reportCsv,
  selfSql,
  statsZone,
  visitsOf,
  utcDay,
} from './page-stats.ts';

const SITE = '5b0c3e1a-1111-4222-8333-944455556666';
const OTHER_SITE = '9c0c3e1a-1111-4222-8333-944455556666';
const NOW = new Date('2026-12-06T10:00:00Z');

/** A v2 point: kind, path, country, device, referrer, utm…, app, channel, … */
function point(
  day: string,
  fields: Partial<{
    kind: string;
    path: string;
    country: string;
    device: string;
    referrer: string;
    source: string;
    medium: string;
    campaign: string;
    channel: string;
    key: string;
    block: string;
    host: string;
    target: string;
    label: string;
    site: string;
    si: number;
  }> = {}
) {
  const f = {
    kind: 'view',
    path: '/',
    country: 'GB',
    device: 'phone',
    channel: 'direct',
    ...fields,
  };
  const blobs = [
    f.kind,
    f.path,
    f.country,
    f.device,
    f.referrer ?? '',
    f.source ?? '',
    f.medium ?? '',
    f.campaign ?? '',
    '',
    '',
    '',
    f.channel,
    '',
    f.key ?? '',
    f.block ?? '',
    f.host ?? '',
    f.target ?? '',
    f.label ?? '',
    f.kind === 'link' ? 'ping' : f.kind === 'click' ? 'redirect' : 'get',
    '2',
  ];
  return {
    timestamp: `${day}T12:00:00Z`,
    index1: f.site ?? SITE,
    blobs,
    sampleInterval: f.si ?? 1,
    dataset: 'levuche_page_stats',
  };
}

const config = (points: ReturnType<typeof point>[], extra = {}) => ({
  token: 'test-token',
  dataset: 'levuche_page_stats',
  fetch: standInFetch(points) as unknown as typeof fetch,
  ...extra,
});

test('site ids, ranges and days are checked before any SQL', () => {
  assert.ok(isSiteId(SITE));
  for (const bad of ["x' OR 1=1 --", '', SITE.toUpperCase(), `${SITE}'`])
    assert.equal(isSiteId(bad), false, bad);
  assert.throws(() =>
    dailySql(
      'levuche_page_stats',
      ["5b0c3e1a' OR '1'='1"],
      '2026-12-01',
      '2026-12-02'
    )
  );
  assert.throws(() => dailySql('x; DROP', [SITE], '2026-12-01', '2026-12-02'));
  assert.throws(() =>
    dailySql('levuche_page_stats', [SITE], "2026-12-01' OR", '2026-12-02')
  );
  assert.throws(() =>
    dailySql('levuche_page_stats', [], '2026-12-01', '2026-12-02')
  );
  assert.ok(isRange(7) && isRange('30') && isRange(365));
  assert.ok(!isRange(14) && !isRange('all'));
  assert.equal(utcDay(NOW), '2026-12-06');
  assert.equal(utcDay(NOW, 6), '2026-11-30');
  assert.equal(utcDay(NOW, -1), '2026-12-07');
});

test('the SQL: sample-weighted sums, a lower time bound, the site, never self in totals', () => {
  assert.equal(
    dailySql('levuche_page_stats', [SITE], '2026-11-30', '2026-12-07'),
    `SELECT formatDateTime(timestamp, '%Y-%m-%d') AS day, blob1 AS kind, SUM(_sample_interval) AS n, MAX(_sample_interval) AS si FROM levuche_page_stats WHERE timestamp >= toDateTime('2026-11-30 00:00:00') AND timestamp < toDateTime('2026-12-07 00:00:00') AND index1 IN ('${SITE}') AND blob12 != 'self' GROUP BY day, kind ORDER BY day`
  );
  assert.equal(
    selfSql('levuche_page_stats', [SITE], '2026-11-30', '2026-12-07'),
    `SELECT SUM(_sample_interval) AS n FROM levuche_page_stats WHERE timestamp >= toDateTime('2026-11-30 00:00:00') AND timestamp < toDateTime('2026-12-07 00:00:00') AND index1 IN ('${SITE}') AND blob1 = 'view' AND blob12 = 'self'`
  );
  assert.equal(
    dimensionSql(
      'levuche_page_stats',
      'campaign',
      [SITE],
      '2026-11-30',
      '2026-12-07'
    ),
    `SELECT blob6 AS v0, blob7 AS v1, blob8 AS v2, SUM(_sample_interval) AS n FROM levuche_page_stats WHERE timestamp >= toDateTime('2026-11-30 00:00:00') AND timestamp < toDateTime('2026-12-07 00:00:00') AND index1 IN ('${SITE}') AND blob1 = 'view' AND blob12 != 'self' GROUP BY v0, v1, v2 ORDER BY n DESC LIMIT 50`
  );
  assert.equal(
    dimensionSql(
      'levuche_page_stats',
      'link',
      'all',
      '2026-12-05',
      '2026-12-06',
      { bySite: true }
    ),
    `SELECT index1 AS site, blob14 AS v0, blob15 AS v1, blob16 AS v2, blob17 AS v3, blob18 AS v4, blob2 AS v5, SUM(_sample_interval) AS n FROM levuche_page_stats WHERE timestamp >= toDateTime('2026-12-05 00:00:00') AND timestamp < toDateTime('2026-12-06 00:00:00') AND blob1 = 'link' AND blob12 != 'self' GROUP BY site, v0, v1, v2, v3, v4, v5 ORDER BY n DESC`
  );
  // Every query counts with SUM(_sample_interval), never COUNT().
  for (const sql of [
    dailySql('levuche_page_stats', 'all', '2026-12-01', '2026-12-02'),
    dimensionSql(
      'levuche_page_stats',
      'short_link',
      'all',
      '2026-12-01',
      '2026-12-02'
    ),
  ]) {
    assert.match(sql, /SUM\(_sample_interval\)/);
    assert.doesNotMatch(sql, /COUNT\(/i);
    assert.match(sql, /timestamp >= toDateTime/);
  }
});

test('with no token, a 429 or a 5xx the reader is unavailable, never thrown', async () => {
  const error = console.error;
  console.error = () => undefined;
  try {
    assert.deepEqual(
      await query({ dataset: 'levuche_page_stats' }, 'SELECT 1'),
      {
        ok: false,
        reason: 'no-token',
      }
    );
    for (const [status, reason] of [
      [429, 'rate-limited'],
      [500, 'failed'],
      [403, 'failed'],
    ] as const) {
      const answer = await query(
        {
          token: `t-${status}`,
          accountId: 'b'.repeat(32),
          dataset: 'levuche_page_stats',
          fetch: standInFetch([], { status }) as unknown as typeof fetch,
        },
        'SELECT 1'
      );
      assert.deepEqual(answer, { ok: false, reason }, String(status));
    }
    const thrown = await query(
      {
        token: 'boom',
        accountId: 'b'.repeat(32),
        dataset: 'levuche_page_stats',
        fetch: (async () => {
          throw new Error('network down');
        }) as unknown as typeof fetch,
      },
      'SELECT 1'
    );
    assert.deepEqual(thrown, { ok: false, reason: 'failed' });
  } finally {
    console.error = error;
  }
});

test('the account is found from the token once, and answers are kept 5 minutes', async () => {
  const fetcher = standInFetch([point('2026-12-06')]);
  const kept = new Map<string, Response>();
  const cache = {
    async match(key: Request) {
      return kept.get(key.url)?.clone();
    },
    async put(key: Request, response: Response) {
      kept.set(key.url, response.clone());
    },
  } as unknown as Cache;
  const cfg = {
    token: 'cached-token',
    dataset: 'levuche_page_stats',
    fetch: fetcher as unknown as typeof fetch,
    cache,
  };
  const sql = dailySql(
    'levuche_page_stats',
    [SITE],
    '2026-12-06',
    '2026-12-07'
  );
  const first = await query(cfg, sql);
  const second = await query(cfg, sql);
  assert.deepEqual(first, second);
  assert.equal(
    fetcher.calls.filter((c) => c.url.endsWith('/accounts?per_page=5')).length,
    1
  );
  assert.equal(
    fetcher.calls.filter((c) => c.url.endsWith('/analytics_engine/sql')).length,
    1
  );
  assert.match(String(fetcher.calls[1].body), / FORMAT JSON$/);
});

test('a site’s last 7 days: totals, change, sources, links and short links', async () => {
  const points = [
    // This week: 3 views from Instagram (one tagged), 1 direct, 1 self.
    point('2026-12-06', { channel: 'instagram', referrer: 'l.instagram.com' }),
    point('2026-12-05', {
      channel: 'instagram',
      source: 'ig',
      medium: 'bio',
      campaign: 'spring',
      si: 2,
    }),
    point('2026-12-01', {
      channel: 'direct',
      path: '/shop',
      country: 'US',
      device: 'desktop',
    }),
    point('2026-12-06', { channel: 'self' }),
    // Two presses of one link, one of another.
    point('2026-12-06', {
      kind: 'link',
      key: 'b_7Kq2.0',
      block: 'link-list',
      host: 'shop.example',
      target: '/hat',
      label: 'Shop my hats',
    }),
    point('2026-12-05', {
      kind: 'link',
      key: 'b_7Kq2.0',
      block: 'link-list',
      host: 'shop.example',
      target: '/hat',
      label: 'Shop my hats',
    }),
    point('2026-12-05', {
      kind: 'link',
      key: 'footer.made_with',
      block: 'footer',
      host: 'levuche.com',
      target: '/',
      label: 'Made with Levuche',
    }),
    // A short link, scanned once and from TikTok once.
    point('2026-12-04', {
      kind: 'click',
      path: '/go/spring',
      key: 'spring',
      channel: 'qr',
    }),
    point('2026-12-04', {
      kind: 'click',
      path: '/go/spring',
      key: 'spring',
      channel: 'tiktok',
    }),
    // The week before: 2 views.
    point('2026-11-29', {}),
    point('2026-11-25', {}),
    // Another site, and a day out of range: never in this report.
    point('2026-12-06', { site: OTHER_SITE }),
    point('2026-11-20', {}),
  ];
  const answer = await readRecent(config(points), SITE, 7, NOW);
  assert.ok(answer.ok);
  const r = answer.report;
  assert.equal(r.from, '2026-11-30');
  assert.equal(r.to, '2026-12-07');
  assert.equal(r.days.length, 7);
  assert.deepEqual(r.totals, { views: 4, links: 3, clicks: 2 });
  assert.deepEqual(r.previous, { views: 2, links: 0, clicks: 0 });
  assert.equal(r.self, 1);
  assert.deepEqual(r.days.at(-1), {
    day: '2026-12-06',
    views: 1,
    links: 1,
    clicks: 0,
  });
  assert.deepEqual(r.channels, [
    { value: 'instagram', count: 3 },
    { value: 'direct', count: 1 },
  ]);
  assert.deepEqual(r.referrers, [{ value: 'l.instagram.com', count: 1 }]);
  assert.deepEqual(r.campaigns, [
    { source: 'ig', medium: 'bio', campaign: 'spring', count: 2 },
  ]);
  assert.deepEqual(r.pages, [
    { value: '/', count: 3 },
    { value: '/shop', count: 1 },
  ]);
  assert.deepEqual(r.devices[0], { value: 'phone', count: 3 });
  assert.deepEqual(r.links[0], {
    key: 'b_7Kq2.0',
    blockType: 'link-list',
    targetHost: 'shop.example',
    targetPath: '/hat',
    label: 'Shop my hats',
    page: '/',
    count: 2,
  });
  assert.deepEqual(r.shortLinks, [
    {
      name: 'spring',
      count: 2,
      channels: [
        { value: 'qr', count: 1 },
        { value: 'tiktok', count: 1 },
      ],
    },
  ]);
  // A point sampled 1 in 2 makes the report an estimate.
  assert.equal(r.sampled, true);

  const csv = reportCsv(r);
  assert.match(
    csv,
    /^section,day or value,views,link clicks,short link clicks,page\n/
  );
  assert.match(csv, /\nday,2026-12-06,1,1,0\n/);
  assert.match(csv, /\nchannel,instagram,3,,\n/);
  assert.match(csv, /\nlink,Shop my hats \(shop\.example\/hat\),,2,,\/\n/);
  assert.match(csv, /\nshort link,spring,,,2\n/);
  assert.match(csv, /\nyour own visits,,1,,\n/);
});

test('a link says which page it is on, and the footer’s are one link on every page (#1502)', async () => {
  const link = { kind: 'link', host: 'shop.example', target: '/hat' } as const;
  const shop = { ...link, block: 'link-list', label: 'Shop' };
  const footer = {
    ...link,
    block: 'footer',
    key: 'footer.link.0',
    label: 'Shop',
  };
  const points = [
    point('2026-12-06', { ...shop, key: 'home.0', path: '/' }),
    point('2026-12-06', { ...shop, key: 'tour.0', path: '/tour' }),
    point('2026-12-05', { ...shop, key: 'tour.0', path: '/tour' }),
    // The page's address was /gigs until today.
    point('2026-12-01', { ...shop, key: 'tour.0', path: '/gigs' }),
    point('2026-12-06', { ...footer, path: '/' }),
    point('2026-12-06', { ...footer, path: '/tour' }),
  ];
  const answer = await readRecent(config(points), SITE, 7, NOW);
  assert.ok(answer.ok);
  assert.deepEqual(
    answer.report.links.map(({ key, page, count }) => ({ key, page, count })),
    [
      { key: 'tour.0', page: '/tour', count: 3 },
      { key: 'footer.link.0', page: '', count: 2 },
      { key: 'home.0', page: '/', count: 1 },
    ]
  );
  assert.match(reportCsv(answer.report), /\nlink,Shop [^\n]+,,3,,\/tour\n/);
});

test('Home’s card asks for its totals and three lists, not the whole report', async () => {
  const fetcher = standInFetch([
    point('2026-12-06', {}),
    point('2026-12-06', { channel: 'self' }),
    point('2026-11-29', {}),
  ]);
  const cfg = {
    ...config([]),
    fetch: fetcher as unknown as typeof fetch,
  };
  const lists = ['channel', 'link', 'short_link'] as const;
  const answer = await readRecent(cfg, SITE, 7, NOW, lists);
  assert.ok(answer.ok);
  // The same totals and lists as the Stats tab reads, in 4 questions.
  const whole = await readRecent(cfg, SITE, 7, NOW);
  assert.ok(whole.ok);
  assert.equal(answer.report.totals.views, 1);
  assert.deepEqual(answer.report.totals, whole.report.totals);
  assert.deepEqual(answer.report.channels, whole.report.channels);
  assert.deepEqual(answer.report.links, whole.report.links);
  assert.deepEqual(answer.report.shortLinks, whole.report.shortLinks);
  const asked = fetcher.calls.filter((c) =>
    c.url.endsWith('/analytics_engine/sql')
  ).length;
  assert.equal(asked, 4 + 13);
});

test('going from page to page is a page opened, not another visit (#22)', async () => {
  const answer = await readRecent(
    config([
      point('2026-12-06', { channel: 'instagram' }),
      point('2026-12-06', { channel: 'internal', path: '/shop' }),
      point('2026-12-06', { channel: 'internal', path: '/about' }),
      point('2026-11-29', { channel: 'direct' }),
      point('2026-11-29', { channel: 'internal', path: '/shop' }),
    ]),
    SITE,
    7,
    NOW
  );
  assert.ok(answer.ok);
  assert.equal(answer.report.totals.views, 3);
  assert.equal(answer.report.previous.views, 2);
  assert.deepEqual(visitsOf(answer.report), { now: 1, before: 1 });
  assert.match(reportCsv(answer.report), /\nvisits,,1,,\n/);
});

test('a question Cloudflare takes too long over is given up on', async () => {
  const error = console.error;
  console.error = () => undefined;
  try {
    const answer = await query(
      {
        token: 'slow',
        accountId: 'b'.repeat(32),
        dataset: 'levuche_page_stats',
        timeoutMs: 20,
        // Answers only when it is told to stop, as fetch does.
        fetch: ((_url: string, init: RequestInit) =>
          new Promise((_, reject) => {
            const alive = setTimeout(() => undefined, 5_000);
            init.signal!.addEventListener('abort', () => {
              clearTimeout(alive);
              reject(init.signal!.reason);
            });
          })) as unknown as typeof fetch,
      },
      'SELECT 1'
    );
    assert.deepEqual(answer, { ok: false, reason: 'failed' });
  } finally {
    console.error = error;
  }
});

test('a CSV cell a spreadsheet would run is kept as text', async () => {
  const points = [
    point('2026-12-06', {
      kind: 'link',
      key: 'a.0',
      label: '=HYPERLINK("x")',
      host: 'x.example',
      target: '/',
    }),
  ];
  const answer = await readRecent(config(points), SITE, 7, NOW);
  assert.ok(answer.ok);
  assert.match(
    reportCsv(answer.report),
    /"'=HYPERLINK\(""x""\) \(x\.example\/\)"/
  );
});

test('an empty site reads as zeros on every day, not an error', async () => {
  const answer = await readRecent(config([]), SITE, 30, NOW);
  assert.ok(answer.ok);
  assert.equal(answer.report.days.length, 30);
  assert.deepEqual(answer.report.totals, { views: 0, links: 0, clicks: 0 });
  assert.equal(answer.report.sampled, false);
  assert.deepEqual(answer.report.channels, []);
});

test('blank and direct channels are one row (#689)', () => {
  assert.deepEqual(
    mergeBlankChannels([
      { value: 'direct', count: 5 },
      { value: 'instagram', count: 6 },
      { value: '', count: 171 },
      { value: ' ', count: 1 },
    ]),
    [
      { value: 'direct', count: 177 },
      { value: 'instagram', count: 6 },
    ]
  );
});

test('days are in the time zone asked for: its midnights, its days (#689)', async () => {
  assert.equal(statsZone('Asia/Kolkata', 'Europe/London'), 'Asia/Kolkata');
  // The name an older engine gives is the same place.
  assert.equal(statsZone(undefined, 'Asia/Calcutta'), 'Asia/Kolkata');
  assert.equal(statsZone("x' OR 1=1", undefined), 'UTC');
  assert.match(
    dailySql('levuche_page_stats', [SITE], '2026-11-30', '2026-12-07', {
      zone: 'Asia/Kolkata',
    }),
    /^SELECT formatDateTime\(timestamp, '%Y-%m-%d', 'Asia\/Kolkata'\) AS day.*timestamp >= toDateTime\('2026-11-29 18:30:00'\) AND timestamp < toDateTime\('2026-12-06 18:30:00'\)/
  );
  assert.throws(() =>
    dailySql('levuche_page_stats', [SITE], '2026-11-30', '2026-12-07', {
      zone: "UTC') OR (1=1",
    })
  );
  const at = (timestamp: string) => ({ ...point('2026-12-06'), timestamp });
  const points = [
    // 6 Dec in India, though still 5 Dec in UTC.
    at('2026-12-05T18:30:00Z'),
    at('2026-12-05T23:59:59Z'),
    // The last minute of 5 Dec there.
    at('2026-12-05T18:29:59Z'),
    // The first of the seven days, and the last moment before them.
    at('2026-11-29T18:30:00Z'),
    at('2026-11-29T18:29:59Z'),
  ];
  const read = async (zone?: string) => {
    const answer = await readRecent(
      config(points),
      SITE,
      7,
      NOW,
      undefined,
      zone
    );
    assert.ok(answer.ok);
    return answer.report;
  };
  const india = await read('Asia/Kolkata');
  assert.equal(india.zone, 'Asia/Kolkata');
  assert.equal(india.days.at(-1)?.day, '2026-12-06');
  assert.equal(india.days.at(-1)?.views, 2);
  assert.equal(india.days.at(-2)?.views, 1);
  assert.equal(india.days[0].views, 1);
  assert.equal(india.totals.views, 4);
  assert.equal(india.previous.views, 1);
  assert.match(reportCsv(india), /time zone of the days,Asia\/Kolkata/);
  const utc = await read();
  assert.equal(utc.zone, 'UTC');
  assert.equal(utc.days.at(-1)?.views, 0);
  assert.equal(utc.totals.views, 3);
});

test('today is the zone’s own day, over a clock change too (#689)', async () => {
  // Late on 6 Dec in UTC is already 7 Dec in Auckland.
  const late = new Date('2026-12-06T22:00:00Z');
  const auckland = await readRecent(
    config([]),
    SITE,
    7,
    late,
    undefined,
    'Pacific/Auckland'
  );
  assert.ok(auckland.ok);
  assert.equal(auckland.report.days.at(-1)?.day, '2026-12-07');
  // London's clocks go back on 25 Oct 2026: 23 h and 24 h from UTC's day.
  assert.match(
    dailySql('levuche_page_stats', [SITE], '2026-10-25', '2026-10-26', {
      zone: 'Europe/London',
    }),
    /toDateTime\('2026-10-24 23:00:00'\) AND timestamp < toDateTime\('2026-10-26 00:00:00'\)/
  );
});
