import assert from 'node:assert/strict';
import test from 'node:test';

type Site = typeof import('./site.ts');

/**
 * site.ts as a copy of the app built with this NEXT_PUBLIC_APP_URL sees it.
 * The address is read when the module loads, so each one gets its own copy.
 */
async function built(appUrl?: string): Promise<Site> {
  const before = process.env.NEXT_PUBLIC_APP_URL;
  if (appUrl === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
  else process.env.NEXT_PUBLIC_APP_URL = appUrl;
  try {
    return (await import(
      `./site.ts?app=${encodeURIComponent(appUrl ?? 'production')}`
    )) as Site;
  } finally {
    if (before === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
    else process.env.NEXT_PUBLIC_APP_URL = before;
  }
}

test('the production app links to levuche.com', async () => {
  for (const app of [undefined, 'https://app.levuche.com']) {
    const site = await built(app);
    assert.equal(site.websiteUrl, 'https://levuche.com');
    assert.equal(site.site.websiteUrl, 'https://levuche.com');
    assert.equal(site.galleryUrl, 'https://levuche.com/components');
    assert.equal(site.examplesOrigin, 'https://levuche.com');
    assert.equal(site.examplePicturesOrigin, 'https://levuche.com');
    assert.equal(site.termsUrl, 'https://levuche.com/terms');
    assert.equal(site.privacyUrl, 'https://levuche.com/privacy');
    assert.equal(
      site.onOurWebsite('https://levuche.com/components'),
      'https://levuche.com/components'
    );
  }
});

test('every other copy of the app links to the dev website (#292)', async () => {
  for (const app of [
    'https://app-dev.levuche.com',
    'https://pr-295-levuche-app-dev.levuche-com.workers.dev',
  ]) {
    const site = await built(app);
    assert.equal(site.websiteUrl, 'https://dev.levuche.com');
    assert.equal(site.site.websiteUrl, 'https://dev.levuche.com');
    assert.equal(site.galleryUrl, 'https://dev.levuche.com/components');
    assert.equal(site.examplesOrigin, 'https://dev.levuche.com');
    // Behind team sign-in there, so the pictures come from levuche.com (#1507).
    assert.equal(site.examplePicturesOrigin, 'https://levuche.com');
    assert.equal(site.termsUrl, 'https://dev.levuche.com/terms');
    assert.equal(site.privacyUrl, 'https://dev.levuche.com/privacy');
    assert.equal(
      site.onOurWebsite('https://levuche.com/components'),
      'https://dev.levuche.com/components'
    );
    assert.equal(
      site.onOurWebsite('https://levuche.com'),
      'https://dev.levuche.com'
    );
    // Only levuche.com itself moves; other sites stay as written.
    for (const other of [
      'https://levuche.company/x',
      'https://example.com/levuche.com',
      'https://app.levuche.com/help',
    ])
      assert.equal(site.onOurWebsite(other), other);
  }
});
