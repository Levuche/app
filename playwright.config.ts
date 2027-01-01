import { defineConfig, devices } from '@playwright/test';
import { designGroupsOpen } from './e2e/design-folds';

/**
 * End-to-end tests (e2e/). Two ways to run them:
 *
 * - Against a local production build: `npm run e2e:build`, then `npm run e2e`.
 *   Playwright starts `next start` on port 3100 itself, with sign-in pointed
 *   at a stand-in Buildbase server on port 3101 (e2e/mock-buildbase.mjs and
 *   e2e/e2e.env) and the local D1 database migrated first, so signed-in
 *   pages and sites are tested without real accounts. The levuche.page
 *   Worker (sites/) runs too, with wrangler dev on port 3102, sharing the
 *   app's local D1 database and taking the handle from the path
 *   (localhost:3102/<handle>), so live pages are read as visitors get them.
 * - Against a deployed site, such as a pull request's preview link:
 *   `E2E_BASE_URL=https://pr-12-levuche-app-dev.levuche-com.workers.dev npm run e2e`.
 *   Nothing is started locally then, and the tests that need the stand-in
 *   server are skipped. Preview links are behind Cloudflare Access, so the
 *   specs that run there import `test` from e2e/fixtures.ts, which sends the
 *   Access service token (CF_ACCESS_CLIENT_ID and CF_ACCESS_CLIENT_SECRET).
 */
const baseURL = process.env.E2E_BASE_URL?.replace(/\/+$/, '');
const port = 3100;
/** The sites Worker's port (e2e/live-page.ts has the same). */
const sitesPort = 3102;
/** Buying (#185) runs in every engine, against local servers only. */
const BUY = /buy\.spec\.ts$/;
/** With it, a creator page's one script: its tools (docs/SITES.md). */
const EVERY_ENGINE = /(buy|page-tools-visitors)\.spec\.ts$/;
/**
 * The read-only checks that also run after each deploy and every night
 * against the real hosts (e2e/deployed/, deploy.yml, nightly.yml): their
 * own projects, on a desktop and a phone, so a deploy can run just them.
 */
const DEPLOYED = /(^|\/)deployed\/[^/]+\.spec\.ts$/;
/**
 * The app's own screens start with the Design tab's groups open, as a
 * creator who opened them has them kept (#706); e2e/design-folds.ts says
 * why. Only the projects that open the editor get it, never every browser:
 * Playwright sets it by running a script on the app's address, so a Firefox
 * context with JavaScript off (the buyer in buy.spec.ts) would wait on it
 * for ever, and the deployed checks only read.
 */
const DESIGN_GROUPS_OPEN = designGroupsOpen(
  new URL(baseURL ?? `http://localhost:${port}`).origin
);

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : undefined,
  // In CI the HTML report is kept as an artifact when a run fails
  // (ci.yml, deploy.yml, nightly.yml), with each failed test's trace,
  // screenshot and video.
  reporter: process.env.CI
    ? [['github'], ['list'], ['html', { open: 'never' }]]
    : 'list',
  timeout: 30_000,
  use: {
    baseURL: baseURL ?? `http://localhost:${port}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], storageState: DESIGN_GROUPS_OPEN },
      testIgnore: [BUY, DEPLOYED],
    },
    {
      name: 'phone',
      use: { ...devices['Pixel 7'], storageState: DESIGN_GROUPS_OPEN },
      testIgnore: [
        BUY,
        DEPLOYED,
        /(^|\/)(sites-worker|selling|tips)\.spec\.ts$/,
      ],
    },
    {
      name: 'deployed',
      use: { ...devices['Desktop Chrome'] },
      testMatch: DEPLOYED,
    },
    {
      name: 'deployed-phone',
      use: { ...devices['Pixel 7'] },
      testMatch: DEPLOYED,
    },
    // A tablet held upright (#25): touch, and the editor's narrow layout
    // at 810 px. In Chromium, the one browser CI installs. Only the
    // screens creators use most, so the run stays inside CI's time.
    {
      name: 'tablet',
      use: {
        ...devices['iPad (gen 7)'],
        defaultBrowserType: 'chromium',
        storageState: DESIGN_GROUPS_OPEN,
      },
      testMatch: /(sites|editor|publish|policies)\.spec\.ts$/,
      testIgnore: DEPLOYED,
    },
    // The buyer's way through a creator page, in Chromium, Firefox and
    // WebKit (CI installs all three for these). Local runs only: a deployed
    // preview has no stand-in Buildbase server or sites Worker.
    ...(baseURL
      ? []
      : [
          {
            name: 'buy-chromium',
            use: { ...devices['Desktop Chrome'] },
            testMatch: BUY,
          },
          {
            name: 'buy-firefox',
            use: { ...devices['Desktop Firefox'] },
            testMatch: EVERY_ENGINE,
          },
          {
            name: 'buy-webkit',
            use: { ...devices['Desktop Safari'] },
            testMatch: EVERY_ENGINE,
          },
        ]),
  ],
  webServer: baseURL
    ? undefined
    : [
        {
          command: 'node e2e/mock-buildbase.mjs',
          url: 'http://localhost:3101/health',
          stdout: 'pipe',
          reuseExistingServer: !process.env.CI,
        },
        {
          // The app's D1 waits while the Worker below or a test writes to
          // the file they share (e2e/patient-d1.mjs), and the made-up sites
          // live sections are read from are answered in it
          // (e2e/app-stand-in-web.mjs).
          command: `export CI=1 && npx wrangler d1 migrations apply DB --local && npx wrangler d1 migrations apply LEARNING_DB --local && set -a && . ./e2e/e2e.env && MUX_SIGNING_KEY="$(node e2e/made-up-key.mjs)" && set +a && node --import ./e2e/app-patient-d1.mjs --import ./e2e/app-stand-in-web.mjs node_modules/next/dist/bin/next start -p ${port}`,
          url: `http://localhost:${port}/api/health`,
          reuseExistingServer: !process.env.CI,
          timeout: 120_000,
        },
        {
          // The levuche.page Worker, on the same local D1 as the app (the
          // top-level config in sites/wrangler.jsonc has the app's
          // database id, and --persist-to is the app's .wrangler/state).
          // The handle is the first part of the path, as on the dev Worker.
          // It runs from e2e/sites-patient-d1.ts, which is the Worker with
          // a D1 that waits its turn.
          command: [
            'npm run sites:css && npm run sites:og && npm run sites:player && cd sites &&',
            // --local-upstream: without it wrangler dev hands the Worker
            // the first route's host (levuche.page), which is the intro.
            `npx wrangler dev ../e2e/sites-patient-d1.ts --config wrangler.jsonc`,
            `--port ${sitesPort} --persist-to ../.wrangler/state`,
            `--local-upstream localhost:${sitesPort}`,
            '--var SITES_PATH_HOST:localhost --var SITES_NOINDEX:true',
            `--var APP_URL:http://localhost:${port}`,
            // Pictures uploaded to the app are kept on its own address
            // (src/lib/pictures.ts), so the Worker has to know it too.
            `--var NEXT_PUBLIC_APP_URL:http://localhost:${port}`,
            // Buying on /buy (#190), against the stand-in Buildbase server
            // with e2e/e2e.env's made-up org key; items read fresh each time.
            '--var SELLING:on --var BUILDBASE_SERVER_URL:http://localhost:3101',
            // Where the buyer is: EU and UK buyers can't buy, and the
            // machine's own country could be either.
            '--var TEST_BUYER_COUNTRY:US',
            '--var BUILDBASE_API_TOKEN:000000000000000000000e2e:e2e-not-a-key',
            '--var CHECKOUT_HOSTS:localhost --var BUY_ITEM_CACHE_SECONDS:0',
            // Buyers are asked about the seller's emails (#279).
            '--var BUYER_EMAILS:on',
            '--var DISCOUNT_CODES:on',
            // Buyers sign in on creators' pages (#381), with a made-up secret.
            '--var BUYER_ACCOUNTS:on',
            '--var BUYER_ACCESS_SECRET:e2e-not-a-secret-e2e-not-a-secret',
            // The lesson player: the app's made-up secret, and the made-up
            // video host (e2e/e2e.env).
            '--var COURSE_SECRET_1:e2e-not-a-secret-e2e-not-a-secret',
            '--var MUX_TOKEN_ID:e2e-not-a-token',
            '--var MUX_TOKEN_SECRET:e2e-not-a-token-secret',
            '--var MUX_SIGNING_KEY_ID:e2e-not-a-key',
            '--var MUX_SIGNING_KEY:$(node ../e2e/made-up-key.mjs)',
            '--var MUX_STAND_IN:http://localhost:3101/mux',
          ].join(' '),
          // The icons answer at the root of every host, whatever its state.
          url: `http://localhost:${sitesPort}/favicon.ico`,
          reuseExistingServer: !process.env.CI,
          timeout: 120_000,
        },
      ],
});
