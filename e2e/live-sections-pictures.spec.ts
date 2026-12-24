import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mintAgentToken } from '@buildbase/sdk/mcp';
import {
  type APIRequestContext,
  chromium,
  expect,
  type Page,
  test,
} from '@playwright/test';
import { d1 } from './database';
import { liveSections } from './live-sections';
import { APP, livePage, newCreator, signInAs, SITES } from './live-page';

// Pictures of the six live sections (#253) for their UI review, taken by CI on this throwaway branch only. Never merged.

const OUT = join('test-results', 'help-pictures');
const ENDPOINT = `${APP}/mcp`;
// The test signing secret from e2e/e2e.env, as e2e/agent.spec.ts uses it.
const SECRET = 'e2e-agent-signing-secret-not-a-real-one-0000000000';

const NAMES = [
  'Latest videos',
  'Latest posts',
  'Podcast episodes',
  'Repository',
  'Repositories',
  'Package stats',
];
const PHOTO = 'e2e/live-photo.jpg';

let callId = 0;
async function tool(
  request: APIRequestContext,
  token: string,
  name: string,
  args: Record<string, unknown>
) {
  const answer = await request.post(ENDPOINT, {
    headers: {
      Accept: 'application/json, text/event-stream',
      'Content-Type': 'application/json',
      'MCP-Protocol-Version': '2025-11-25',
      Authorization: `Bearer ${token}`,
    },
    data: {
      jsonrpc: '2.0',
      id: ++callId,
      method: 'tools/call',
      params: { name, arguments: args },
    },
  });
  const { result } = await answer.json();
  expect(result.isError ?? false, JSON.stringify(result.content)).toBe(false);
  return result.structuredContent;
}

/** A page with the six live sections, as if each had been read. */
async function pageWithSections(page: Page, request: APIRequestContext) {
  const session = newCreator();
  await signInAs(page, session);
  const { id, handle } = await livePage(page, request, 'Clay and code');
  const { token } = await mintAgentToken({
    claims: {
      id: createHash('sha256').update(session).digest('hex').slice(0, 24),
      email: 'creator@example.com',
      clientId: 'e2e-agent',
      scope: ['sites:read', 'sites:edit'],
      resource: [ENDPOINT],
      sessionId: session,
    },
    secret: SECRET,
  });
  const {
    picture: { address },
  } = await tool(request, token, 'upload_picture', {
    site_id: id,
    request_key: `live-${id}`,
    data: `data:image/jpeg;base64,${readFileSync(join(__dirname, '..', PHOTO)).toString('base64')}`,
  });
  const sections = liveSections(address);
  const LINKS = ['channel', 'feed', 'repo', 'profile', 'package'];
  for (const [type, all] of Object.entries(sections)) {
    const settings = Object.fromEntries(
      Object.entries(all).filter(([key]) => LINKS.includes(key))
    );
    await tool(request, token, 'add_section', { site_id: id, type, settings });
    // Only the app writes what it read, so it goes in by hand here.
    d1(
      `UPDATE blocks SET props = '${JSON.stringify(all).replaceAll("'", "''")}'
       WHERE type = '${type}' AND page_id IN
         (SELECT p.id FROM pages p JOIN sites s ON s.id = p.site_id
          WHERE s.workspace_id = '${id}');`
    );
  }
  return { id, handle };
}

const shoot = async (page: Page, name: string, fullPage = true) => {
  await page.waitForLoadState('networkidle');
  await page.screenshot({
    path: join(OUT, `six-${name}.png`),
    animations: 'disabled',
    fullPage,
  });
};

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

for (const width of [320, 390, 1024, 1440]) {
  const height = width < 1000 ? 844 : 900;

  test(`the live page at ${width}`, async ({ page, request }, info) => {
    test.skip(info.project.name !== 'desktop', 'Once is enough');
    test.setTimeout(150_000);
    const { id, handle } = await pageWithSections(page, request);
    await page.goto(`${APP}/sites/${id}/publish`);
    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    await expect(page.getByRole('status').first()).toHaveText(
      'Version 2 is live.'
    );
    await page.setViewportSize({ width, height });
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await page.goto(`${SITES}/${handle}`);
      await shoot(page, `live-${width}-${colorScheme}`);
      expect.soft(await sideways(page)).toBeLessThanOrEqual(0);
    }
  });

  test(`the editor at ${width}`, async ({ page, request }, info) => {
    test.skip(info.project.name !== 'desktop', 'Once is enough');
    test.setTimeout(150_000);
    const { id } = await pageWithSections(page, request);
    await page.setViewportSize({ width, height });
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      for (const name of NAMES) {
        await page.goto(`${APP}/sites/${id}/edit`);
        await page.getByRole('button', { name, exact: true }).first().click();
        const slug = name.toLowerCase().replaceAll(' ', '-');
        await shoot(page, `editor-${width}-${colorScheme}-${slug}`);
        expect.soft(await sideways(page)).toBeLessThanOrEqual(0);
      }
      await page.goto(`${APP}/sites/${id}/edit`);
      await page
        .getByRole('button', { name: 'Add a section', exact: true })
        .click();
      const sheet = page.getByRole('dialog', {
        name: 'Add a section',
        exact: true,
      });
      await expect(sheet).toBeVisible();
      await shoot(page, `add-${width}-${colorScheme}`, false);
    }
  });
}

// The real sites, which this computer can reach: a link pasted into the
// editor is read from its own site and shown.
const REAL: [string, string, string][] = [
  ['repository', 'https://github.com/facebook/react', 'Repository'],
  ['package', 'https://www.npmjs.com/package/react', 'Package stats'],
  ['videos', 'https://www.youtube.com/@YouTube', 'Latest videos'],
  ['posts', 'https://github.blog/feed/', 'Latest posts'],
  ['episodes', 'https://changelog.com/podcast/feed', 'Podcast episodes'],
];
for (const [slug, link, label] of REAL)
  test(`really read: ${slug}`, async ({ page, request }, info) => {
    test.skip(info.project.name !== 'desktop', 'Once is enough');
    test.setTimeout(120_000);
    await signInAs(page, newCreator());
    const { id } = await livePage(page, request, `Real ${slug}`);
    await page.goto(`${APP}/sites/${id}/edit`);
    await page
      .getByRole('button', { name: 'Add a section', exact: true })
      .waitFor();
    const answered = page.waitForResponse(
      (r) => r.url().endsWith('/read-section'),
      {
        timeout: 60_000,
      }
    );
    await page.evaluate((text) => {
      const data = new DataTransfer();
      data.setData('text/plain', text);
      document.body.dispatchEvent(
        new ClipboardEvent('paste', {
          clipboardData: data,
          bubbles: true,
          cancelable: true,
        })
      );
    }, link);
    const choice = page
      .getByRole('menuitem', { name: new RegExp(`^${label}`) })
      .or(page.getByRole('button', { name: new RegExp(`^${label}`) }));
    await choice.first().click();
    const answer = await (await answered).json();
    console.log(`REAL ${slug}: ${JSON.stringify(answer).slice(0, 1500)}`);
    await shoot(page, `real-${slug}`, false);
    expect.soft(answer.ok, slug).toBeTruthy();
  });

// levuche.com's own pages for the six sections, from its branch: the
// share pictures its script makes, and the pages as people see them.
test('the website pages', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Once is enough');
  test.setTimeout(900_000);
  const dir = mkdtempSync(join(tmpdir(), 'website-'));
  const run = (command: string, args: string[], env = {}) =>
    execFileSync(command, args, {
      cwd: dir,
      env: { ...process.env, ...env },
      stdio: 'inherit',
    });
  run('git', [
    'clone',
    '-q',
    '--depth=1',
    '--branch=feature/live-section-pages',
    'https://github.com/Levuche/website.git',
    '.',
  ]);
  run('npm', [
    'install',
    'github:Levuche/ui#v0.32.2',
    '--no-audit',
    '--no-fund',
  ]);
  const base = 'http://localhost:3200';
  const site = spawn('npx', ['next', 'dev', '--turbopack', '-p', '3200'], {
    cwd: dir,
    stdio: 'inherit',
    detached: true,
  });
  try {
    await expect
      .poll(
        () =>
          fetch(`${base}/components.json`).then(
            (answer) => answer.status,
            () => 0
          ),
        { timeout: 120_000 }
      )
      .toBe(200);
    const types = Object.keys(liveSections());
    run('node', ['scripts/share-images/sections.mjs', base, ...types], {
      CHROME: chromium.executablePath(),
    });
    mkdirSync(OUT, { recursive: true });
    for (const type of types)
      copyFileSync(
        join(dir, `public/og/components/${type}.png`),
        join(OUT, `share-${type}.png`)
      );
    for (const width of [320, 390, 1024, 1440])
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.setViewportSize({ width, height: width < 1000 ? 844 : 900 });
        await page.emulateMedia({ colorScheme });
        for (const type of types) {
          await page.goto(`${base}/components/${type}`);
          await shoot(page, `site-${width}-${colorScheme}-${type}`);
          expect.soft(await sideways(page), type).toBeLessThanOrEqual(0);
        }
      }
  } finally {
    process.kill(-site.pid!);
  }
});
