import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from '@playwright/test';
import {
  NO_SOURCE,
  pointBlobs,
  sourceOf,
  targetParts,
  type StatKind,
} from '../sites/src/stats';
import { expectNoA11yViolations } from './a11y';
import { d1 } from './database';
import { APP, livePage, MOCK, newCreator, signInAs } from './live-page';
import { pagePlace } from './shell';

// The Stats tab and Home's summary (#461), read from the stand-in
// Analytics Engine SQL API in e2e/mock-buildbase.mjs (CF_API_BASE in
// e2e/e2e.env). The points are made by the sites Worker's own pointBlobs
// from real requests, so they are what the Worker writes. Skipped on a
// deployed preview, which has no stand-in.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server and a local database'
);

const DATASET = 'levuche_page_stats_e2e';

/** The page's own id (a uuid), which stats are kept under. */
const siteIdOf = (workspaceId: string) =>
  d1<{ id: string }>(
    `SELECT id FROM sites WHERE workspace_id = '${workspaceId}'`
  )[0].id;

const dayAgo = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

/** The day the Stats tab counts a moment that many days ago on. */
async function shownDay(page: Page, daysAgo: number) {
  const zone = await page
    .locator('[data-stats-zone]')
    .getAttribute('data-stats-zone');
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: zone ?? 'UTC',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(Date.now() - daysAgo * 86_400_000);
}

/** One point, as the Worker writes it for this request. */
function point(
  siteId: string,
  kind: StatKind,
  daysAgo: number,
  {
    url = 'https://t.levuche.page/',
    headers = {},
    link,
    sampleInterval = 1,
  }: {
    url?: string;
    headers?: Record<string, string>;
    link?: { key: string; blockType: string; label: string; href: string };
    sampleInterval?: number;
  } = {}
) {
  const request = new Request(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (iPhone) Mobile', ...headers },
  });
  return {
    // This moment, that many days ago: that day in every time zone, as the
    // screen's days are in the one this computer is in (#689).
    timestamp: new Date(Date.now() - daysAgo * 86_400_000).toISOString(),
    index1: siteId,
    dataset: DATASET,
    sampleInterval,
    blobs: pointBlobs(
      kind,
      request,
      { path: new URL(url).pathname.slice(1) },
      {
        by: kind === 'click' ? 'redirect' : kind === 'link' ? 'ping' : 'get',
        source: kind === 'link' ? NO_SOURCE : sourceOf(request),
        link: link && {
          key: link.key,
          blockType: link.blockType,
          label: link.label,
          ...targetParts(link.href),
        },
      }
    ),
  };
}

async function loadStats(
  request: APIRequestContext,
  body: { points?: unknown[]; down?: string[]; up?: string[] }
) {
  expect((await request.post(`${MOCK}/e2e/stats`, { data: body })).ok()).toBe(
    true
  );
}

const top = (page: Page, id: string) =>
  page.locator(`[data-stats-top] [data-stat="${id}"]`);
const list = (page: Page, id: string) =>
  page.locator(`[data-stats-list="${id}"]`);

test('a creator sees where visitors came from and what they pressed', async ({
  page,
  request,
}, testInfo) => {
  await signInAs(page, newCreator());
  const { id } = await livePage(page, request, 'Counted page');
  const site = siteIdOf(id);
  const instagram = { Referer: 'https://l.instagram.com/' };
  await loadStats(request, {
    points: [
      // This week: 4 from Instagram, 2 from search, 1 from a newsletter
      // campaign, 1 typed; and one of the creator's own.
      ...[0, 0, 1, 2].map((ago) =>
        point(site, 'view', ago, { headers: instagram })
      ),
      ...[0, 3].map((ago) =>
        point(site, 'view', ago, {
          headers: { Referer: 'https://www.google.com/' },
        })
      ),
      point(site, 'view', 1, {
        url: 'https://t.levuche.page/?utm_source=news&utm_medium=email&utm_campaign=spring',
      }),
      point(site, 'view', 2, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/130' },
      }),
      point(site, 'view', 0, { url: 'https://t.levuche.page/?lv=self' }),
      // Presses: the shop link 3 times, email once, a short link twice.
      ...[0, 0, 1].map((ago) =>
        point(site, 'link', ago, {
          link: {
            key: 'b1.0',
            blockType: 'link-list',
            label: 'My shop',
            href: 'https://shop.example/hat',
          },
        })
      ),
      point(site, 'link', 2, {
        link: {
          key: 'b1.1',
          blockType: 'link-list',
          label: 'Write to me',
          href: 'mailto:someone@example.com',
        },
      }),
      ...[0, 1].map((ago) =>
        point(site, 'click', ago, {
          url: 'https://t.levuche.page/go/spring',
          headers: instagram,
          link: {
            key: 'spring',
            blockType: '',
            label: 'spring',
            href: 'https://shop.example/sale',
          },
        })
      ),
      // The 7 days before: 4 views, so this week's 8 is +100%.
      ...[8, 9, 10, 11].map((ago) => point(site, 'view', ago)),
    ],
  });

  // Home's card: the last 7 days at a glance.
  await page.goto(`${APP}/sites/${id}`);
  // The one on the screen: the card comes in after the rest of Home, and for
  // a moment React keeps the hidden copy it came in.
  const summary = page
    .locator('[data-stats-summary]')
    .filter({ visible: true });
  await expect(summary.locator('[data-stat="views"] dd')).toHaveText('8');
  await expect(summary.locator('[data-stat="clicks"] dd')).toHaveText('6');
  await expect(summary.locator('[data-stat="rate"] dd')).toHaveText('75%');
  await expect(summary.locator('[data-top-channel]')).toContainText(
    'Instagram'
  );
  await expect(summary.locator('[data-top-link]')).toContainText('My shop');
  await expectNoA11yViolations(page);
  await summary.getByRole('link', { name: 'See all stats' }).click();

  // The Stats tab, on the last 7 days.
  await expect(page).toHaveURL(/\/stats\?range=7$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Stats');
  await expect(
    page.locator('[data-stats-range] [aria-current="page"]')
  ).toHaveText('Last 7 days');
  await expect(top(page, 'views').locator('[data-value]')).toHaveText('8');
  await expect(top(page, 'views').locator('[data-change]')).toHaveText(
    'up 100% from the 7 days before'
  );
  await expect(top(page, 'clicks').locator('[data-value]')).toHaveText('6');
  await expect(top(page, 'clicks').locator('[data-change]')).toHaveText(
    'none in the 7 days before'
  );
  await expect(top(page, 'rate').locator('[data-value]')).toHaveText('75%');

  // Seven bars, one a day, today's with 3 views.
  const chart = page.locator('[data-stats-chart="day"]');
  await expect(chart.locator('[data-bar]')).toHaveCount(7);
  const today = await shownDay(page, 0);
  await expect(chart.locator(`[data-bar="${today}"]`)).toHaveAttribute(
    'data-views',
    '3'
  );
  // Published today, so today has the dot.
  await expect(chart.locator(`[data-published="${today}"]`)).toHaveCount(1);
  await chart.getByText('Show as a table').click();
  await expect(chart.getByRole('table')).toContainText('(new version)');

  // Where they came from, most first, with each one's share.
  const channels = list(page, 'channels').locator('[data-row]');
  await expect(channels.first()).toHaveAttribute('data-row', 'instagram');
  await expect(channels.first()).toContainText('Instagram');
  await expect(channels.first()).toContainText('4 · 50%');
  await expect(
    list(page, 'channels').locator('[data-row="search"]')
  ).toContainText('Search engines');
  await expect(
    list(page, 'referrers').locator('[data-row="www.google.com"]')
  ).toContainText('2');
  await expect(list(page, 'campaigns')).toContainText('news / email / spring');
  await expect(
    list(page, 'devices').locator('[data-row="phone"]')
  ).toContainText('Phones');

  // What they pressed: the page's links and the short link, in one list.
  const links = list(page, 'links');
  await expect(links.locator('[data-link-row="b1.0"]')).toContainText(
    'My shop'
  );
  await expect(links.locator('[data-link-row="b1.0"]')).toContainText(
    'shop.example/hat'
  );
  await expect(links.locator('[data-link-row="b1.0"]')).toContainText('50%');
  // An email link says only that it's email, never the address.
  await expect(links.locator('[data-link-row="b1.1"]')).toContainText('Email');
  await expect(links).not.toContainText('someone@example.com');
  const short = links.locator('[data-link-row="go/spring"]');
  await expect(short).toContainText('Short link');
  await expect(short).toContainText('From Instagram 2');

  // The creator's own visit is apart, not in the numbers.
  await expect(page.locator('[data-stats-self]')).toContainText('1 view');
  await expect(page.locator('[data-stats-explainer]')).toContainText(
    'no cookies'
  );

  // The CSV has every section, the same numbers.
  const csv = decodeURIComponent(
    ((await page.locator('[data-stats-csv]').getAttribute('href')) ?? '')
      .split(',')
      .slice(1)
      .join(',')
  );
  expect(csv).toContain('instagram');
  expect(csv).toContain('My shop');
  await expect(page.locator('[data-stats-csv]')).toHaveAttribute(
    'download',
    /-stats-.*\.csv$/
  );
  await expectNoA11yViolations(page);
  await page.screenshot({
    path: testInfo.outputPath('stats.png'),
    fullPage: true,
  });

  // 30 days: the same visits, and the 7 days before are in it too.
  await page.locator('[data-range="30"]').click();
  await expect(page).toHaveURL(/range=30$/);
  await expect(top(page, 'views').locator('[data-value]')).toHaveText('12');
  await expect(chart.locator('[data-bar]')).toHaveCount(30);
});

test('on a site with several pages, a pressed link says its page, and a long list folds (#1502)', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const { id } = await livePage(page, request, 'Two pages');
  const site = siteIdOf(id);
  const press = (at: number, path: string) =>
    point(site, 'link', 0, {
      url: `https://t.levuche.page${path}`,
      link: {
        key: `b${at}.0`,
        blockType: 'link-list',
        label: 'Shop',
        href: 'https://shop.example/hat',
      },
    });
  await loadStats(request, {
    points: [
      point(site, 'view', 0),
      point(site, 'view', 0, { url: 'https://t.levuche.page/tour' }),
      press(0, '/'),
      press(0, '/'),
      ...Array.from({ length: 12 }, (_, at) => press(at + 1, '/tour')),
    ],
  });
  await page.goto(`/sites/${id}/stats?range=7`);
  const links = list(page, 'links');
  await expect(
    links.locator('[data-link-row="b0.0"] [data-link-page]')
  ).toHaveText('on Home');
  await expect(
    links.locator('[data-link-row="b1.0"] [data-link-page]')
  ).toHaveText('on /tour');
  // Ten rows, then the rest, under the same columns.
  const rows = links.locator('[data-link-row]');
  await expect(rows.filter({ visible: true })).toHaveCount(10);
  await expectNoA11yViolations(page);
  await links.getByText('Show all 13').click();
  await expect(rows.filter({ visible: true })).toHaveCount(13);
  const left = async (at: number) =>
    (await rows.nth(at).locator('td').first().boundingBox())?.x;
  expect(await left(12)).toBeCloseTo((await left(0)) ?? -1, 0);
  await expectNoA11yViolations(page);
  const csv = decodeURIComponent(
    (await page.locator('[data-stats-csv]').getAttribute('href')) ?? ''
  );
  expect(csv).toContain(',/tour\n');
});

test('a new page says how to get visits; 12 months come from the daily totals', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const { id } = await livePage(page, request, 'Quiet page');
  await page.goto(`${APP}/sites/${id}`);
  await expect(
    page.locator('[data-stats-summary] [data-stats-empty]').filter({
      visible: true,
    })
  ).toBeVisible();

  await page.goto(`${APP}/sites/${id}/stats`);
  // 30 days unless asked.
  await expect(
    page.locator('[data-stats-range] [aria-current="page"]')
  ).toHaveText('Last 30 days');
  const empty = page.locator('[data-stats-empty]');
  await expect(empty).toContainText('No visits yet');
  await expect(
    empty.getByRole('link', { name: 'Short links and QR codes' })
  ).toHaveAttribute('href', `/sites/${id}/settings?open=links#links`);
  await expect(
    empty.getByRole('link', { name: 'Links for your bios' })
  ).toHaveAttribute('href', `/sites/${id}/settings?open=bio-links#bio-links`);
  await expect(page.locator('[data-stats-csv]')).toHaveCount(0);
  await expectNoA11yViolations(page);

  // Last 12 months read the nightly totals in D1, by month.
  const site = siteIdOf(id);
  d1(
    `INSERT INTO page_stats_daily (site_id, day, kind, dim, value, count) VALUES ('${site}', '${dayAgo(2)}', 'view', 'total', '', 40), ('${site}', '${dayAgo(2)}', 'view', 'channel', 'tiktok', 40)`
  );
  await page.locator('[data-range="365"]').click();
  await expect(page).toHaveURL(/range=365$/);
  await expect(page.locator('[data-stats-chart="month"]')).toBeVisible();
  await expect(top(page, 'views').locator('[data-value]')).toHaveText('40');
  await expect(
    list(page, 'channels').locator('[data-row="tiktok"]')
  ).toContainText('TikTok');
  await expectNoA11yViolations(page);
});

test('when stats can’t be read, the kept daily totals show and say so', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const { id } = await livePage(page, request, 'Unread page');
  const site = siteIdOf(id);
  d1(
    `INSERT INTO page_stats_daily (site_id, day, kind, dim, value, count) VALUES ('${site}', '${dayAgo(1)}', 'view', 'total', '', 5)`
  );
  await loadStats(request, {
    points: [point(site, 'view', 0, { sampleInterval: 20 })],
    down: [site],
  });
  await page.goto(`${APP}/sites/${id}/stats?range=7`);
  await expect(page.locator('[data-stats-history]')).toContainText(
    'up to yesterday'
  );
  await expect(top(page, 'views').locator('[data-value]')).toHaveText('5');
  await expectNoA11yViolations(page);

  // Back up: today's sampled point counts 20 and says it's an estimate.
  await loadStats(request, { up: [site] });
  await page.reload();
  await expect(page.locator('[data-stats-history]')).toHaveCount(0);
  await expect(top(page, 'views').locator('[data-value]')).toHaveText('20');
  await expect(page.locator('[data-stats-sampled]')).toContainText('estimates');
});

test('a site with several pages counts each page, and going round them as one visit (#6)', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const { id } = await livePage(page, request, 'Counted pages');
  const site = siteIdOf(id);
  const inside = { Referer: 'https://t.levuche.page/' };
  await loadStats(request, {
    points: [
      // One visitor opens Home, then Shop twice and About from the menu;
      // another comes straight to Shop.
      point(site, 'view', 0, { headers: { Referer: 'https://google.com/' } }),
      ...['shop', 'shop', 'about'].map((path) =>
        point(site, 'view', 0, {
          url: `https://t.levuche.page/${path}`,
          headers: inside,
        })
      ),
      point(site, 'view', 0, {
        url: 'https://t.levuche.page/shop',
        headers: { Referer: 'https://l.instagram.com/' },
      }),
    ],
  });
  await page.goto(`${APP}/sites/${id}/stats?range=7`);
  await expect(top(page, 'views').locator('[data-value]')).toHaveText('5');
  await expect(top(page, 'visits').locator('[data-value]')).toHaveText('2');
  const pages = list(page, 'pages');
  await expect(pages).toContainText(/shop\D*3/i);
  await expect(pages).toContainText(/about\D*1/i);
  await expectNoA11yViolations(page);
});

test('everyone on the team sees stats; anyone else gets not found', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const { id } = await livePage(page, request, 'Team stats');
  await loadStats(request, { points: [point(siteIdOf(id), 'view', 0)] });

  const viewer = newCreator();
  expect(
    (
      await request.post(`${MOCK}/e2e/members`, {
        data: { workspaceId: id, session: viewer, role: 'viewer' },
      })
    ).ok()
  ).toBe(true);
  await signInAs(page, viewer);
  await page.goto(`${APP}/sites/${id}`);
  await (await pagePlace(page, 'Stats')).click();
  await expect(page).toHaveURL(/\/stats$/);
  await expect(top(page, 'views').locator('[data-value]')).toHaveText('1');
  await expect(page.locator('[data-stats-csv]')).toBeVisible();

  await signInAs(page, newCreator());
  const response = await page.goto(`${APP}/sites/${id}/stats`);
  expect(response?.status()).toBe(404);
});

test('days are in the creator’s own time zone, and the page says which (#689)', async ({
  browser,
  request,
}) => {
  // A device 14 hours ahead of UTC: its day changes at 10:00 UTC.
  const zone = 'Pacific/Kiritimati';
  const context = await browser.newContext({ timezoneId: zone });
  const page = await context.newPage();
  await signInAs(page, newCreator());
  const { id } = await livePage(page, request, 'Far east page');
  await loadStats(request, { points: [point(siteIdOf(id), 'view', 0)] });

  // It starts where the server thinks the person is (UTC, or wherever this
  // computer is), and offers the device's own zone.
  await page.goto(`${APP}/sites/${id}/stats?range=7`);
  await expect(page.locator('[data-stats-zone]')).toContainText('Days are in');
  await expect(page.locator('[data-stats-zone]')).not.toContainText(zone);
  await page.locator('[data-stats-zone-switch] a').click();
  await expect(page).toHaveURL(/tz=Pacific/);
  await expect(page.locator('[data-stats-zone]')).toHaveText(
    `Days are in your time zone, ${zone}.`
  );
  await expect(page.locator('[data-stats-zone-switch]')).toHaveCount(0);
  const today = await shownDay(page, 0);
  await expect(
    page.locator(`[data-stats-chart="day"] [data-bar="${today}"]`)
  ).toHaveAttribute('data-views', '1');
  await expect(
    page.locator(`[data-stats-chart="day"] [data-published="${today}"]`)
  ).toHaveCount(1);
  await expectNoA11yViolations(page);

  // The other ranges keep the zone; 12 months say they are in UTC.
  await page.locator('[data-range="365"]').click();
  await expect(page).toHaveURL(/range=365&tz=Pacific/);
  await expect(page.locator('[data-stats-zone]')).toContainText(
    'London’s winter time'
  );
  await expect(page.locator('[data-stats-zone-switch]')).toHaveCount(0);
  await context.close();
});
