import { expect, test } from './fixtures';
import { expectNoA11yViolations } from './a11y';
import { WEBSITE } from './website';

test.describe('home, signed out', () => {
  test('asks to sign in, with a way back to the website', async ({ page }) => {
    // The home page answers 200, so agents can read it and its Link
    // header (a rewrite to /sign-in in next.config.ts); every other page
    // still answers a signed-out visitor with a 401, below.
    const response = await page.goto('/');
    expect(response?.status()).toBe(200);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Sign in to Levuche' })
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: `Go to ${new URL(WEBSITE).host}` })
    ).toHaveAttribute('href', WEBSITE);
  });

  for (const scheme of ['light', 'dark'] as const) {
    test(`has no accessibility problems in ${scheme} mode`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto('/');
      await expect(page.locator('html')).toHaveAttribute('data-lv', scheme);
      // The button stays off until the browser has asked
      // Buildbase whether there is a session. On a preview that answer comes
      // over the network, sometimes just as axe runs, and axe skips a
      // disabled button. Check the settled page, with the button on.
      await expect(
        page.getByRole('button', { name: 'Sign in', exact: true })
      ).toBeEnabled();
      await expectNoA11yViolations(page);
    });
  }
});

test('any other page asks a signed-out visitor to sign in, with a 401', async ({
  page,
}) => {
  const response = await page.goto('/new');
  expect(response?.status()).toBe(401);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Sign in to Levuche' })
  ).toBeVisible();
});

test('the app can be added to a phone’s home screen (#695)', async ({
  page,
  request,
}) => {
  // Read signed out: a browser asks for the manifest with no cookies.
  await page.goto('/');
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    'href',
    '/site.webmanifest'
  );
  const manifest = await request.get('/site.webmanifest');
  expect(manifest.status()).toBe(200);
  const { name, icons } = (await manifest.json()) as {
    name: string;
    icons: { src: string }[];
  };
  expect(name).toBe('Levuche');
  expect(icons).toHaveLength(4);
  for (const icon of icons) {
    const picture = await request.get(icon.src);
    expect(picture.status(), icon.src).toBe(200);
    expect(picture.headers()['content-type']).toBe('image/png');
  }
});

test('a browser takes the push notification script, for the whole app', async ({
  page,
}) => {
  // A preview is behind team sign-in, which a browser's own request for the
  // script can't pass; e2e/deployed/app.spec.ts reads the script there.
  test.skip(Boolean(process.env.E2E_BASE_URL), 'Needs the local app.');
  await page.goto('/');
  // As Buildbase's Enable button does, short of asking for permission.
  const worker = await page.evaluate(async () => {
    const { scope } = await navigator.serviceWorker.register('/push-sw.js');
    const ready = await navigator.serviceWorker.ready;
    return { scope, script: ready.active?.scriptURL };
  });
  const { origin } = new URL(page.url());
  expect(worker).toEqual({
    scope: `${origin}/`,
    script: `${origin}/push-sw.js`,
  });
});

test('an unknown page shows the 404 page', async ({ page }) => {
  const response = await page.goto('/no-such-page');
  expect(response?.status()).toBe(404);
  await expect(
    page.getByRole('heading', { name: 'Page not found' })
  ).toBeVisible();
  await expectNoA11yViolations(page);
});

test('stays out of search engines and sends the security headers', async ({
  request,
}) => {
  const response = await request.get('/');
  const headers = response.headers();
  // Cloudflare puts its own `X-Robots-Tag: noindex` on workers.dev preview
  // links in place of the app's, so a pull request preview shows only that.
  // Every other host must send the app's own header.
  if (new URL(response.url()).hostname.endsWith('.workers.dev')) {
    expect(headers['x-robots-tag']).toContain('noindex');
  } else {
    expect(headers['x-robots-tag']).toBe('noindex, nofollow');
  }
  expect(headers['x-frame-options']).toBe('DENY');
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['x-powered-by']).toBeUndefined();
  expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');

  const robots = await request.get('/robots.txt');
  expect(await robots.text()).toMatch(/Disallow: \/\s*$/m);
});

test('sends the security policy, report-only off app.levuche.com', async ({
  request,
}) => {
  const headers = (await request.get('/')).headers();
  // Previews, app-dev and the local test build only report.
  expect(headers['content-security-policy']).toBeUndefined();
  const policy = headers['content-security-policy-report-only'] ?? '';
  expect(policy).toContain("default-src 'self'");
  expect(policy).toContain("frame-ancestors 'none'");
  expect(policy).toContain("object-src 'none'");
  expect(policy).toContain('report-uri /api/csp-report');
  // New Relic (#161) and Crisp (#203) load from and talk to their own hosts.
  expect(policy).toContain('https://js-agent.newrelic.com');
  expect(policy).toContain('https://bam.nr-data.net');
  expect(policy).toContain('https://client.crisp.chat');
  expect(policy).toContain('wss://*.crisp.chat');
  // Buildbase's API, and its live connection for the notification bell.
  expect(policy).toMatch(/connect-src 'self' http(s?:\/\/\S+) ws\1 /);
  expect(headers['reporting-endpoints']).toBe('csp="/api/csp-report"');
});

test('the policy report endpoint takes both report shapes', async ({
  request,
}) => {
  const older = await request.post('/api/csp-report', {
    headers: { 'Content-Type': 'application/csp-report' },
    data: JSON.stringify({
      'csp-report': {
        'document-uri': 'https://app-dev.levuche.com/new?x=1',
        'effective-directive': 'script-src-elem',
        'blocked-uri': 'https://evil.example/a.js',
      },
    }),
  });
  expect(older.status()).toBe(204);
  const newer = await request.post('/api/csp-report', {
    headers: { 'Content-Type': 'application/reports+json' },
    data: JSON.stringify([
      {
        type: 'csp-violation',
        body: { effectiveDirective: 'img-src', blockedURL: 'data' },
      },
    ]),
  });
  expect(newer.status()).toBe(204);
  const junk = await request.post('/api/csp-report', { data: 'not json' });
  expect(junk.status()).toBe(204);
});

test('the health check answers', async ({ request }) => {
  const response = await request.get('/api/health');
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ status: 'ok' });
  expect(response.headers()['cache-control']).toContain('no-store');
});
