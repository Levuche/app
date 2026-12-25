import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from '@playwright/test';
import { agentTool } from './agent-call';
import { d1 } from './database';
import { findLayoutProblems } from './layout';
import { fullSiteSql, WORDS } from './load/every-section.mjs';
import { APP, livePage, MOCK, newCreator, signInAs, SITES } from './live-page';

// A site as full as one may be: ten pages of sixty sections each, one of
// nearly every section, in six kinds of words (long ones, Hindi, Gujarati,
// Arabic, and marks typed to break things). It has to publish, hold its
// layout on every screen, and open fast enough on a slow phone. Then small
// runs of the load tests (e2e/load/), which take bigger numbers by hand.

test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server, a local database and the sites Worker'
);
test.beforeEach(({}, info) => {
  test.skip(info.project.name !== 'desktop', 'sets its own screens: runs once');
});

/** A published site with ten full pages. */
async function fullSite(page: Page, request: APIRequestContext, look: string) {
  const session = newCreator();
  await signInAs(page, session);
  const { id, handle } = await livePage(page, request, 'Full to the brim');
  const paid = await request.post(`${MOCK}/e2e/paid`, {
    data: { workspaceId: id, feature: 'pages' },
  });
  expect(paid.ok()).toBe(true);
  const kept = (await agentTool(request, session, 'upload_picture', {
    site_id: id,
    data: readFileSync('public/icon-192.png').toString('base64'),
  })) as { picture: { address: string } };
  d1(
    `${fullSiteSql(id, kept.picture.address)}
     UPDATE sites SET theme = json_set(theme, '$.menu', '${look}') WHERE workspace_id = '${id}';`
  );
  await page.goto(`${APP}/sites/${id}/publish`);
  const from = Date.now();
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByRole('status').first()).toContainText(
    'Version 2 is live.',
    { timeout: 30_000 }
  );
  console.log(`published 10 pages of 60 sections in ${Date.now() - from} ms`);
  return { id, handle };
}

const PATHS = ['', ...Array.from({ length: 9 }, (_, n) => `/full-${n + 1}`)];

test('ten pages of sixty sections hold their layout on every screen', async ({
  page,
  request,
}) => {
  test.setTimeout(240_000);
  const { handle } = await fullSite(page, request, 'side');
  const found = new Map<string, Set<string>>();
  // One page in each kind of words: the others hold the same, turned.
  const words = Object.keys(WORDS);
  for (const [at, path] of PATHS.slice(0, words.length).entries())
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${SITES}/${handle}${path}`);
      await expect(page.locator('[data-block]').first()).toBeVisible();
      for (const problem of await findLayoutProblems(page)) {
        const line = `${problem.kind} ${problem.where} "${problem.text}" (${problem.detail})`;
        found.set(
          line,
          (found.get(line) ?? new Set()).add(`${words[at]} ${width}`)
        );
      }
    }
  const report = [...found].map(
    ([line, on]) => `${line} on ${[...on].join(', ')}`
  );
  console.log(`LAYOUT ${report.length}\n${report.join('\n')}`);
  expect(report).toEqual([]);
});

/** Times for one opening of a page, as the browser measured them. */
const timings = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<Record<string, number>>((done) => {
        let largest = 0;
        let moved = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) largest = entry.startTime;
        }).observe({ type: 'largest-contentful-paint', buffered: true });
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as (PerformanceEntry & {
            value: number;
          })[])
            moved += entry.value;
        }).observe({ type: 'layout-shift', buffered: true });
        setTimeout(() => {
          const [open] = performance.getEntriesByType(
            'navigation'
          ) as PerformanceNavigationTiming[];
          done({
            answer: Math.round(open.responseStart),
            words: Math.round(
              performance.getEntriesByName('first-contentful-paint')[0]
                ?.startTime ?? 0
            ),
            largest: Math.round(largest),
            ready: Math.round(open.domContentLoadedEventEnd),
            loaded: Math.round(open.loadEventEnd),
            shift: Math.round(moved * 1000) / 1000,
            kilobytes: Math.round(open.transferSize / 1024),
          });
        }, 500);
      })
  );

const SPEEDS = [
  { name: 'fast', cpu: 1, down: 50_000, wait: 10, words: 1500 },
  { name: 'phone on 4G', cpu: 4, down: 9_000, wait: 85, words: 2500 },
  { name: 'old phone on slow 4G', cpu: 6, down: 1_600, wait: 150, words: 4000 },
  { name: 'old phone on 3G', cpu: 6, down: 400, wait: 400, words: 9000 },
];

test('the fullest page and its menu open in time on slow phones and networks', async ({
  page,
  request,
  browser,
}) => {
  test.setTimeout(240_000);
  const { handle } = await fullSite(page, request, 'index');
  for (const speed of SPEEDS) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    const visitor = await context.newPage();
    const chrome = await context.newCDPSession(visitor);
    await chrome.send('Network.enable');
    await chrome.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: speed.wait,
      downloadThroughput: (speed.down * 1024) / 8,
      uploadThroughput: (speed.down * 1024) / 16,
    });
    await chrome.send('Emulation.setCPUThrottlingRate', { rate: speed.cpu });
    await visitor.goto(`${SITES}/${handle}`, {
      waitUntil: 'load',
      timeout: 60_000,
    });
    const first = await timings(visitor);
    // The menu, from the press to every name on screen.
    const menu = await visitor.evaluate(
      () =>
        new Promise<number>((done) => {
          const opener = [...document.querySelectorAll('button')].find(
            (one) => one.offsetParent && /pages/i.test(one.textContent ?? '')
          )!;
          const from = performance.now();
          opener.click();
          requestAnimationFrame(() =>
            requestAnimationFrame(() => done(performance.now() - from))
          );
        })
    );
    const sheet = visitor.getByRole('dialog', { name: 'Pages' });
    await expect(sheet).toBeVisible();
    const from = Date.now();
    await sheet.getByRole('link').nth(3).click();
    await visitor.waitForURL(`**/${handle}/full-3`);
    await expect(visitor.locator('[data-block]').first()).toBeVisible();
    const next = Date.now() - from;
    console.log(
      `SPEED ${speed.name}: ${JSON.stringify({ ...first, menu: Math.round(menu), next })}`
    );
    expect
      .soft(first.words, `${speed.name}: first words`)
      .toBeLessThan(speed.words);
    expect.soft(first.shift, `${speed.name}: things moving`).toBeLessThan(0.1);
    expect.soft(menu, `${speed.name}: the menu`).toBeLessThan(500);
    await context.close();
  }
});

/** Runs one of e2e/load's scripts, which exits badly when a count is off. */
const load = (script: string, ...args: (string | number)[]) =>
  execFileSync('node', [`e2e/load/${script}`, ...args.map(String)], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });

test('agents building many pages at once lose, mix up and show nothing', () => {
  test.setTimeout(120_000);
  const said = load('agents.mjs', 8, 6, 8);
  console.log(said);
  expect(said).toContain('No fault.');
});

test('every visit, link press and short link of a crowd is counted', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const session = newCreator();
  await signInAs(page, session);
  const { id, handle } = await livePage(page, request, 'A crowd');
  d1(
    `INSERT INTO short_links (id, site_id, name, target, source, medium, campaign, created_by)
     SELECT lower(hex(randomblob(16))), id, 'spring', 'https://example.com/', 'instagram', 'bio', 'spring', 'e2e'
     FROM sites WHERE workspace_id = '${id}';`
  );
  const said = load('visits.mjs', handle, 480, 40);
  console.log(said);
  expect(said).toContain('Every one counted');
});

test('changes an agent sends at the same moment all stay', async ({
  page,
  request,
}) => {
  const session = newCreator();
  await signInAs(page, session);
  const { site_id: site } = await agentTool(request, session, 'create_site', {
    name: 'Two at once',
    handle: `two-${randomUUID().slice(0, 8)}`,
    request_key: randomUUID(),
  });
  // Sections: eight are added at once, and all eight are there.
  const before = await agentTool(request, session, 'get_page', {
    site_id: site,
  });
  await Promise.all(
    Array.from({ length: 8 }, (_, n) =>
      agentTool(request, session, 'add_section', {
        site_id: site,
        type: 'section-heading',
        settings: { title: `At once ${n}` },
      })
    )
  );
  const after = await agentTool(request, session, 'get_page', {
    site_id: site,
  });
  expect((after.sections as unknown[]).length).toBe(
    (before.sections as unknown[]).length + 8
  );
});

test('two design changes an agent sends at the same moment both stay', async ({
  page,
  request,
}) => {
  // Known fault (#1504): both say saved, and one is lost. Take this line out
  // with the fix; the test then says so by itself.
  test.fail();
  const session = newCreator();
  await signInAs(page, session);
  const { site_id: site } = await agentTool(request, session, 'create_site', {
    name: 'Two designs',
    handle: `design-${randomUUID().slice(0, 8)}`,
    request_key: randomUUID(),
  });
  for (let n = 0; n < 5; n++) {
    const sizes = { section_gap: 20 + n, page_width: 600 + n };
    await Promise.all(
      Object.entries(sizes).map(([key, size]) =>
        agentTool(request, session, 'set_design', {
          site_id: site,
          [key]: size,
        })
      )
    );
    const { design } = await agentTool(request, session, 'get_design', {
      site_id: site,
    });
    expect((design as { sizing: object }).sizing).toMatchObject(sizes);
  }
});
