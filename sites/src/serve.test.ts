// The sites Worker's answers (#23), against a local D1 with the app's real
// migrations, with a stand-in renderer (the real one draws React, which
// these tests can't load). Run with `npm test`.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { siteStore } from '../../src/lib/db.ts';
import { policyStore } from '../../src/lib/policy-store.ts';
import { shortLinkStore } from '../../src/lib/short-link-store.ts';
import { starterBlocks } from '../../src/lib/starter.ts';
import { sellingRecords } from '../../src/lib/selling/records.ts';
import {
  allowedCheckout,
  buyBlockId,
  type BuyItem,
  type BuySources,
  checkoutOrigins,
  forgetBuySession,
  buildbaseBuy,
} from './buy.ts';
import { locate, movedTo } from './locate.ts';
import { failed, type Renderer, serve, type SitesEnv } from './serve.ts';
import { deviceClass, referrerHost, type StatsDataset } from './stats.ts';
import {
  androidOpenUrl,
  finish,
  inAppBrowser,
  pickEncoding,
  sitemapXml,
} from './visitor.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-sites-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let env: SitesEnv;

before(async () => {
  execFileSync(
    'npx',
    [
      'wrangler',
      'd1',
      'migrations',
      'apply',
      'DB',
      '--local',
      '--persist-to',
      dir,
    ],
    { env: { ...process.env, CI: '1' }, stdio: 'pipe' }
  );
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  env = { DB: proxy.env.DB, BUILD_ID: 'test' };
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

/**
 * Draws a page as its path, block count, noindex and sharing picture, a
 * missing page as why, and a sharing picture as the name it shows.
 */
const renderer: Renderer & { drawn: number; pictures: number } = {
  drawn: 0,
  pictures: 0,
  page({ site, page, inApp, noindex, sharePicture, policies }) {
    renderer.drawn += 1;
    return `page ${site.handle}/${page.path} blocks=${page.blocks.length} noindex=${noindex} picture=${sharePicture} inApp=${inApp} policies=${policies.map((one) => `${one.slug}@${one.number}`).join(',')}`;
  },
  policy({ site, policy, noindex, policies }) {
    renderer.drawn += 1;
    return `policy ${site.handle}/${policy.slug} v${policy.number} ${policy.title}: ${policy.body} noindex=${noindex} footer=${policies.map((one) => one.slug).join(',')}`;
  },
  async share({ card }) {
    renderer.pictures += 1;
    return new TextEncoder().encode(`picture of ${card.name}`)
      .buffer as ArrayBuffer;
  },
  intro({ url }) {
    return `intro ${url}`;
  },
  icon(name) {
    return `icon ${name}`;
  },
  missing({ why }) {
    return `missing ${why}`;
  },
  buy({ view }) {
    return `buy ${view.state} ${view.title} sold-by=${view.seller} price=${view.price ? `${view.price.amount} ${view.price.currency}` : '-'} waiver=${view.waiver} invalid=${JSON.stringify(view.invalid ?? {})} action=${view.action} back=${view.back} terms=${view.policies.terms ?? '-'}`;
  },
};

/** A Cache API stand-in, kept in memory. */
function memoryCache() {
  const kept = new Map<string, Response>();
  return {
    async match(key: Request) {
      return kept.get(key.url)?.clone();
    },
    async put(key: Request, response: Response) {
      kept.set(key.url, response.clone());
    },
  } as unknown as Cache;
}

const get = (url: string, init: RequestInit = {}, cache?: Cache) =>
  serve(new Request(url, init), env, renderer, cache);

async function liveSite(workspaceId: string, handle: string) {
  const store = siteStore(env.DB, { workspaceId });
  const site = await store.create(handle, starterBlocks(handle));
  assert.ok(site);
  assert.equal(await store.publish(site.id, 'user-1', null), 1);
  return { store, site };
}

test('addresses: a handle per subdomain, or per path on the dev host', () => {
  const config = {
    SITES_DOMAIN: 'levuche.page',
    SITES_PATH_HOST: 'sites-dev.levuche.com',
  };
  assert.deepEqual(locate(new URL('https://sam.levuche.page/'), config), {
    handle: 'sam',
    path: '',
    base: 'https://sam.levuche.page',
  });
  assert.equal(
    locate(new URL('https://SAM.levuche.page/Shop/'), config)?.path,
    'shop'
  );
  assert.equal(locate(new URL('https://a.b.levuche.page/'), config), null);
  assert.equal(locate(new URL('https://sa.levuche.page/'), config), null);
  assert.equal(locate(new URL('https://sam.example.com/'), config), null);
  assert.deepEqual(
    locate(new URL('https://sites-dev.levuche.com/sam/shop'), config),
    {
      handle: 'sam',
      path: 'shop',
      base: 'https://sites-dev.levuche.com/sam',
    }
  );
  assert.equal(locate(new URL('https://sites-dev.levuche.com/'), config), null);

  // An old handle's page at the new one, with its query (#31).
  const old = new URL('https://sam.levuche.page/Shop/?utm_source=x');
  assert.equal(
    movedTo(locate(old, config)!, 'sam-rivera', old),
    'https://sam-rivera.levuche.page/shop?utm_source=x'
  );
  const dev = new URL('https://sites-dev.levuche.com/sam/go/spring');
  assert.equal(
    movedTo(locate(dev, config)!, 'sam-rivera', dev),
    'https://sites-dev.levuche.com/sam-rivera/go/spring'
  );
});

test('a live site serves its published home page, cached by version', async () => {
  const { store, site } = await liveSite('ws-live', 'live-one');
  const cache = memoryCache();
  const first = await get('https://live-one.levuche.page/', {}, cache);
  assert.equal(first.status, 200);
  assert.match(await first.text(), /^page live-one\/ blocks=3/);
  assert.equal(first.headers.get('X-Levuche-Cache'), 'miss');
  assert.match(
    first.headers.get('Content-Security-Policy') ?? '',
    /default-src 'none'/
  );
  assert.equal(first.headers.get('Set-Cookie'), null);
  assert.equal(first.headers.get('X-Robots-Tag'), null);

  const drawn = renderer.drawn;
  const second = await get('https://live-one.levuche.page/', {}, cache);
  assert.equal(second.headers.get('X-Levuche-Cache'), 'hit');
  assert.equal(renderer.drawn, drawn);

  // The browser's copy is still good until the next publish.
  const etag = first.headers.get('ETag') ?? '';
  const unchanged = await get('https://live-one.levuche.page/', {
    headers: { 'If-None-Match': etag },
  });
  assert.equal(unchanged.status, 304);

  // A publish changes the version, so the page is drawn again.
  const [home] = await store.pages(site.id);
  const [header] = await store.blocks(home.id);
  assert.ok(header);
  assert.ok(await store.removeBlock(header.id));
  assert.equal(await store.publish(site.id, 'user-1', null), 2);
  const after = await get(
    'https://live-one.levuche.page/',
    {
      headers: { 'If-None-Match': etag },
    },
    cache
  );
  assert.equal(after.status, 200);
  assert.equal(after.headers.get('X-Levuche-Cache'), 'miss');
  assert.match(await after.text(), /blocks=2/);

  // A rollback does too.
  assert.ok(await store.rollback(site.id, 1));
  assert.match(
    await (await get('https://live-one.levuche.page/', {}, cache)).text(),
    /blocks=3/
  );
});

test('a site that isn’t live says why, and is never indexed', async () => {
  const unpublished = siteStore(env.DB, { workspaceId: 'ws-draft' });
  assert.ok(await unpublished.create('not-yet'));
  const { store: offStore, site: off } = await liveSite('ws-off', 'gone-quiet');
  await offStore.setOffline(off.id, true);
  const { site: paused } = await liveSite('ws-paused', 'on-hold');
  await env.DB.prepare(`UPDATE sites SET status = 'paused' WHERE id = ?1`)
    .bind(paused.id)
    .run();
  const { site: deleted } = await liveSite('ws-deleted', 'was-here');
  await env.DB.prepare(`UPDATE handles SET kind = 'held' WHERE site_id = ?1`)
    .bind(deleted.id)
    .run();
  await env.DB.prepare(
    `INSERT INTO handles (handle, site_id, kind) VALUES ('kept-back', NULL, 'reserved')`
  ).run();

  for (const [handle, why, status] of [
    ['nobody-yet', 'free', 404],
    ['kept-back', 'none', 404],
    // Kept for Levuche in code, with no row: not free to claim.
    ['test', 'none', 404],
    ['not-yet', 'not-live', 404],
    ['gone-quiet', 'offline', 404],
    ['on-hold', 'paused', 404],
    ['was-here', 'removed', 410],
  ] as const) {
    const response = await get(`https://${handle}.levuche.page/`);
    assert.equal(response.status, status, handle);
    assert.equal(await response.text(), `missing ${why}`, handle);
    assert.equal(response.headers.get('X-Robots-Tag'), 'noindex, nofollow');
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    const robots = await (
      await get(`https://${handle}.levuche.page/robots.txt`)
    ).text();
    assert.match(robots, /Disallow: \//, handle);
  }
});

test('an address no handle could have gets a page, not bare text', async () => {
  for (const address of [
    'https://sa.levuche.page/',
    'https://a.b.levuche.page/shop',
  ]) {
    const response = await get(address);
    assert.equal(response.status, 404, address);
    assert.equal(await response.text(), 'missing none', address);
    assert.equal(
      response.headers.get('Content-Type'),
      'text/html; charset=utf-8'
    );
    assert.equal(response.headers.get('X-Robots-Tag'), 'noindex, nofollow');
  }
});

test('every host has Levuche’s icons at its root, whatever its site’s state', async () => {
  await liveSite('ws-icons', 'icon-look');
  const dev: SitesEnv = {
    ...env,
    SITES_PATH_HOST: 'sites-dev.levuche.com',
    SITES_NOINDEX: 'true',
  };
  for (const [name, type] of [
    ['favicon.ico', 'image/x-icon'],
    ['favicon.svg', 'image/svg+xml'],
    ['apple-touch-icon.png', 'image/png'],
  ]) {
    for (const host of [
      'https://icon-look.levuche.page',
      'https://not-taken-yet.levuche.page',
      'https://sa.levuche.page',
      'https://levuche.page',
      'https://www.levuche.page',
    ]) {
      const response = await get(`${host}/${name}`);
      assert.equal(response.status, 200, `${host}/${name}`);
      assert.equal(await response.text(), `icon ${name}`);
      assert.equal(response.headers.get('Content-Type'), type);
      assert.equal(
        response.headers.get('Cache-Control'),
        'public, max-age=86400'
      );
    }
    const onDev = await serve(
      new Request(`https://sites-dev.levuche.com/${name}`),
      dev,
      renderer
    );
    assert.equal(onDev.status, 200);
    assert.equal(onDev.headers.get('X-Robots-Tag'), 'noindex, nofollow');
  }
  // Only at the root: a page's own address under a site is still its own.
  assert.equal(
    (await get('https://icon-look.levuche.page/shop/favicon.ico')).status,
    404
  );
});

test('answers carry no-transform, and text is compressed by the Worker', async () => {
  assert.equal(pickEncoding('gzip, deflate, br, zstd'), 'br');
  assert.equal(pickEncoding('gzip;q=1.0, br;q=0'), 'gzip');
  assert.equal(pickEncoding('*'), 'gzip');
  assert.equal(pickEncoding('identity'), null);
  assert.equal(pickEncoding(null), null);

  const browser = { method: 'GET', acceptEncoding: 'gzip, br' };
  const page = finish(
    new Response('<p>hi</p>', {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'public, max-age=0, must-revalidate',
        Vary: 'User-Agent',
      },
    }),
    browser
  );
  assert.equal(
    page.headers.get('Cache-Control'),
    'public, max-age=0, must-revalidate, no-transform'
  );
  assert.equal(page.headers.get('Content-Encoding'), 'br');
  assert.equal(page.headers.get('Vary'), 'User-Agent, Accept-Encoding');
  assert.equal(await page.text(), '<p>hi</p>');

  // A page with no caching says so, and a browser that takes no
  // compression gets the page as it is.
  const missing = finish(
    new Response('<p>gone</p>', {
      status: 404,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    }),
    { method: 'GET', acceptEncoding: null }
  );
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get('Cache-Control'), 'no-store, no-transform');
  assert.equal(missing.headers.get('Content-Encoding'), null);
  assert.equal(missing.headers.get('Vary'), 'Accept-Encoding');

  // Pictures aren't compressed again; redirects and 304s have no body to.
  const png = finish(
    new Response(new Uint8Array([1, 2]), {
      headers: { 'Content-Type': 'image/png' },
    }),
    browser
  );
  assert.equal(png.headers.get('Cache-Control'), 'no-transform');
  assert.equal(png.headers.get('Content-Encoding'), null);
  const moved = finish(
    Response.redirect('https://levuche.page/', 301),
    browser
  );
  assert.equal(moved.status, 301);
  assert.equal(moved.headers.get('Location'), 'https://levuche.page/');
  assert.equal(moved.headers.get('Content-Encoding'), null);
  const same = finish(
    new Response(null, {
      status: 304,
      headers: { 'Content-Type': 'text/html; charset=utf-8', ETag: 'W/"v1"' },
    }),
    browser
  );
  assert.equal(same.status, 304);
  assert.equal(same.headers.get('Content-Encoding'), null);

  // A HEAD answer says what the GET would send.
  const head = finish(
    new Response(null, {
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    }),
    { method: 'HEAD', acceptEncoding: 'gzip' }
  );
  assert.equal(head.headers.get('Content-Encoding'), 'gzip');
});

test('when answering fails, the visitor gets the error page', async () => {
  const response = await failed(
    new Request('https://sam.levuche.page/shop'),
    env,
    renderer
  );
  assert.equal(response.status, 500);
  assert.equal(await response.text(), 'missing error');
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.match(
    response.headers.get('Content-Security-Policy') ?? '',
    /default-src 'none'/
  );

  // And plain text if even that page can't be drawn.
  const broken: Renderer = {
    page: () => '',
    policy: () => '',
    share: async () => new ArrayBuffer(0),
    intro: () => '',
    icon: () => '',
    buy: () => '',
    missing: () => {
      throw new Error('no');
    },
  };
  const plain = await failed(
    new Request('https://sam.levuche.page/'),
    env,
    broken
  );
  assert.equal(plain.status, 500);
  assert.match(await plain.text(), /Something went wrong/);
});

test('a live site has robots.txt, a sitemap and a not-found page', async () => {
  await liveSite('ws-crawl', 'crawl-me');
  const robots = await (
    await get('https://crawl-me.levuche.page/robots.txt')
  ).text();
  assert.match(robots, /Allow: \//);
  assert.match(
    robots,
    /Sitemap: https:\/\/crawl-me\.levuche\.page\/sitemap\.xml/
  );
  const sitemap = await get('https://crawl-me.levuche.page/sitemap.xml');
  assert.equal(
    sitemap.headers.get('Content-Type'),
    'application/xml; charset=utf-8'
  );
  assert.match(
    await sitemap.text(),
    /<loc>https:\/\/crawl-me\.levuche\.page\/<\/loc>/
  );

  const missing = await get('https://crawl-me.levuche.page/nothing-here');
  assert.equal(missing.status, 404);
  assert.equal(await missing.text(), 'missing no-page');
});

test('the dev host is never indexed, and only GET and HEAD are answered', async () => {
  await liveSite('ws-dev', 'dev-look');
  const dev: SitesEnv = {
    ...env,
    SITES_PATH_HOST: 'sites-dev.levuche.com',
    SITES_NOINDEX: 'true',
  };
  const page = await serve(
    new Request('https://sites-dev.levuche.com/dev-look'),
    dev,
    renderer
  );
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('X-Robots-Tag'), 'noindex, nofollow');
  const robots = await serve(
    new Request('https://sites-dev.levuche.com/robots.txt'),
    dev,
    renderer
  );
  assert.match(await robots.text(), /Disallow: \//);

  const head = await get('https://dev-look.levuche.page/', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  assert.equal(
    (await get('https://dev-look.levuche.page/', { method: 'POST' })).status,
    405
  );
  // levuche.page itself introduces Levuche; www and other paths go there.
  const apex = await get('https://levuche.page/?utm_source=bio');
  assert.equal(apex.status, 200);
  assert.equal(await apex.text(), 'intro https://levuche.page/');
  for (const other of [
    'https://www.levuche.page/',
    'https://levuche.page/shop',
  ]) {
    const moved = await get(other);
    assert.equal(moved.status, 301, other);
    assert.equal(moved.headers.get('Location'), 'https://levuche.page/');
  }
  const devHome = await serve(
    new Request('https://sites-dev.levuche.com/'),
    dev,
    renderer
  );
  assert.equal(await devHome.text(), 'intro https://sites-dev.levuche.com/');
});

test('a social app’s own browser is told apart, and gets its own copy', async () => {
  const instagram =
    'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36 Instagram 312.0.0';
  assert.equal(inAppBrowser(instagram), 'android');
  assert.equal(
    inAppBrowser(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 [FBAN/FBIOS;FBAV/440.0]'
    ),
    'ios'
  );
  assert.equal(
    inAppBrowser(
      'Mozilla/5.0 (iPhone) Version/17.0 Mobile/15E148 Safari/604.1'
    ),
    null
  );
  assert.equal(inAppBrowser(null), null);
  assert.equal(
    androidOpenUrl('https://sam.levuche.page/shop'),
    'intent://sam.levuche.page/shop#Intent;scheme=https;S.browser_fallback_url=https%3A%2F%2Fsam.levuche.page%2Fshop;end'
  );

  await liveSite('ws-inapp', 'in-app');
  const page = await get('https://in-app.levuche.page/', {
    headers: { 'User-Agent': instagram },
  });
  assert.match(await page.text(), /inApp=android policies=$/);
  assert.match(page.headers.get('ETag') ?? '', /-android-/);
});

test('the sitemap leaves out pages kept to their link, and escapes addresses', () => {
  const xml = sitemapXml(
    'https://sam.levuche.page',
    [
      { path: '', hidden: false },
      { path: 'secret', hidden: true },
      { path: 'a&b', hidden: false },
    ],
    '2026-11-26T10:00:00.000Z'
  );
  assert.match(xml, /<loc>https:\/\/sam\.levuche\.page\/<\/loc>/);
  assert.doesNotMatch(xml, /secret/);
  assert.match(xml, /a&#38;b/);
});

test('a live site has a sharing picture, at an address that changes with it', async () => {
  const { store, site } = await liveSite('ws-share', 'share-me');
  const cache = memoryCache();
  const page = await (
    await get('https://share-me.levuche.page/', {}, cache)
  ).text();
  const picture =
    /picture=(https:\/\/share-me\.levuche\.page\/share-([0-9a-f]{16})\.png)/.exec(
      page
    );
  assert.ok(picture, page);
  const [, address, hash] = picture;

  const drawn = renderer.pictures;
  const first = await get(address, {}, cache);
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('Content-Type'), 'image/png');
  assert.equal(
    first.headers.get('Cache-Control'),
    'public, max-age=31536000, immutable'
  );
  assert.equal(
    first.headers.get('Cross-Origin-Resource-Policy'),
    'cross-origin'
  );
  assert.equal(await first.text(), 'picture of share-me');
  assert.equal(first.headers.get('X-Levuche-Cache'), 'miss');
  const again = await get(address, {}, cache);
  assert.equal(again.headers.get('X-Levuche-Cache'), 'hit');
  assert.equal(renderer.pictures, drawn + 1);

  // A publish that changes nothing the picture shows keeps its address.
  assert.equal(await store.publish(site.id, 'user-1', null), 2);
  assert.match(
    await (await get('https://share-me.levuche.page/', {}, cache)).text(),
    new RegExp(`share-${hash}\\.png`)
  );

  // A new name is a new picture, and the old address leads to it.
  const [home] = await store.pages(site.id);
  const [header] = await store.blocks(home.id);
  assert.ok(await store.updateBlock(header.id, { name: 'Sam Rivers' }));
  assert.equal(await store.publish(site.id, 'user-1', null), 3);
  const moved = await get(address, {}, cache);
  assert.equal(moved.status, 302);
  const now = moved.headers.get('Location') ?? '';
  assert.match(
    now,
    /^https:\/\/share-me\.levuche\.page\/share-[0-9a-f]{16}\.png$/
  );
  assert.notEqual(now, address);
  assert.equal(
    await (await get(now, {}, cache)).text(),
    'picture of Sam Rivers'
  );

  // A site that isn't live has none.
  await store.setOffline(site.id, true);
  assert.equal((await get(now)).status, 404);
});

test('a site hidden from search says noindex at once, with no sitemap', async () => {
  const { store, site } = await liveSite('ws-hide', 'hide-me');
  const cache = memoryCache();
  const listed = await get('https://hide-me.levuche.page/', {}, cache);
  assert.equal(listed.headers.get('X-Robots-Tag'), null);
  assert.match(await listed.text(), /noindex=false/);

  // No publish needed: the next visit is told not to list the page.
  assert.ok(await store.setHiddenFromSearch(site.id, true));
  const hidden = await get('https://hide-me.levuche.page/', {}, cache);
  assert.equal(hidden.headers.get('X-Robots-Tag'), 'noindex');
  assert.equal(hidden.headers.get('X-Levuche-Cache'), 'miss');
  assert.match(await hidden.text(), /noindex=true/);
  assert.notEqual(hidden.headers.get('ETag'), listed.headers.get('ETag'));
  const kept = await get('https://hide-me.levuche.page/', {}, cache);
  assert.equal(kept.headers.get('X-Levuche-Cache'), 'hit');
  assert.equal(kept.headers.get('X-Robots-Tag'), 'noindex');

  // Search engines may still crawl it, to read the noindex, but get no sitemap.
  const robots = await (
    await get('https://hide-me.levuche.page/robots.txt')
  ).text();
  assert.match(robots, /Allow: \//);
  assert.doesNotMatch(robots, /Sitemap/);
  assert.equal(
    (await get('https://hide-me.levuche.page/sitemap.xml')).status,
    404
  );

  // Shown again, the listed copy comes back.
  assert.ok(await store.setHiddenFromSearch(site.id, false));
  const back = await get('https://hide-me.levuche.page/', {}, cache);
  assert.equal(back.headers.get('X-Robots-Tag'), null);
  assert.equal(back.headers.get('X-Levuche-Cache'), 'hit');
});

/** A written policy on `siteId`, published once with `body`. */
async function writtenPolicy(
  workspaceId: string,
  siteId: string,
  slug: string,
  body: string
) {
  const policies = policyStore(env.DB, { workspaceId });
  const made = await policies.create(siteId, 'privacy', {
    title: 'Privacy policy',
    description: 'How I use your details',
    slug,
    body,
  });
  assert.ok(made && typeof made === 'object');
  assert.equal(
    await policies.publish(siteId, made.id, { note: null, by: 'user-1' }),
    1
  );
  return { policies, id: made.id };
}

test('a live site shows the policies its page version pins, at their own addresses', async () => {
  const { store, site } = await liveSite('ws-pol', 'pol-one');
  const { policies, id } = await writtenPolicy(
    'ws-pol',
    site.id,
    'privacy',
    'First words'
  );
  const cache = memoryCache();

  // Published, but not on the live page until a page publish pins it.
  assert.equal(
    (await get('https://pol-one.levuche.page/privacy', {}, cache)).status,
    404
  );
  assert.equal(await store.publish(site.id, 'user-1', null), 2);

  const shown = await get('https://pol-one.levuche.page/privacy', {}, cache);
  assert.equal(shown.status, 200);
  assert.equal(
    await shown.text(),
    'policy pol-one/privacy v1 Privacy policy: First words noindex=false footer=privacy'
  );
  assert.equal(shown.headers.get('X-Levuche-Cache'), 'miss');
  assert.equal(
    (await get('https://pol-one.levuche.page/privacy', {}, cache)).headers.get(
      'X-Levuche-Cache'
    ),
    'hit'
  );
  // Every page's footer lists it.
  assert.match(
    await (await get('https://pol-one.levuche.page/', {}, cache)).text(),
    /policies=privacy@1$/
  );
  // And the sitemap.
  assert.match(
    await (await get('https://pol-one.levuche.page/sitemap.xml')).text(),
    /<loc>https:\/\/pol-one\.levuche\.page\/privacy<\/loc>/
  );

  // A new version with a new address reaches visitors only with the next
  // page publish; the old address then sends them on.
  assert.ok(await policies.startDraft(site.id, id));
  assert.ok(
    await policies.saveDraft(site.id, id, {
      title: 'Privacy policy',
      description: '',
      slug: 'privacy-policy',
      body: 'Second words',
    })
  );
  assert.equal(
    await policies.publish(site.id, id, { note: null, by: 'user-1' }),
    2
  );
  assert.match(
    await (await get('https://pol-one.levuche.page/privacy', {}, cache)).text(),
    /First words/
  );
  assert.equal(await store.publish(site.id, 'user-1', null), 3);
  const moved = await get('https://pol-one.levuche.page/privacy', {}, cache);
  assert.equal(moved.status, 301);
  assert.equal(
    moved.headers.get('Location'),
    'https://pol-one.levuche.page/privacy-policy'
  );
  assert.match(
    await (
      await get('https://pol-one.levuche.page/privacy-policy', {}, cache)
    ).text(),
    /^policy pol-one\/privacy-policy v2 Privacy policy: Second words/
  );
  assert.equal(
    (await get('https://pol-one.levuche.page/terms', {}, cache)).status,
    404
  );

  // Going back to version 2 brings back the first words at the first address.
  assert.ok(await store.rollback(site.id, 2));
  assert.match(
    await (await get('https://pol-one.levuche.page/privacy', {}, cache)).text(),
    /First words/
  );

  // A site hidden from search hides its policies too; one taken offline
  // takes them down.
  assert.ok(await store.setHiddenFromSearch(site.id, true));
  assert.match(
    await (await get('https://pol-one.levuche.page/privacy', {}, cache)).text(),
    /noindex=true/
  );
  await store.setOffline(site.id, true);
  assert.equal(
    (await get('https://pol-one.levuche.page/privacy', {}, cache)).status,
    404
  );
});

test('an old handle sends visitors to the same page at the new one, then is freed', async () => {
  const { store, site } = await liveSite('ws-renamed', 'first-name');
  assert.equal(await store.changeHandle(site.id, 'second-name'), true);

  const moved = await get('https://first-name.levuche.page/privacy?ref=bio');
  assert.equal(moved.status, 301);
  assert.equal(
    moved.headers.get('Location'),
    'https://second-name.levuche.page/privacy?ref=bio'
  );
  assert.equal(moved.headers.get('Cache-Control'), 'public, max-age=3600');
  assert.equal((await get('https://second-name.levuche.page/')).status, 200);

  // Once its time is past, the old name says it's free.
  await env.DB.prepare(
    `UPDATE handles SET free_at = '2000-01-01T00:00:00.000Z' WHERE handle = 'first-name'`
  ).run();
  const freed = await get('https://first-name.levuche.page/');
  assert.equal(freed.status, 404);
  assert.equal(await freed.text(), 'missing free');
});

test('a short link sends the visitor straight on, tagged, and counts it', async () => {
  const { store, site } = await liveSite('ws-go', 'goes-places');
  const links = shortLinkStore(env.DB, { workspaceId: 'ws-go' });
  const made = await links.create(
    site.id,
    {
      name: 'spring',
      target: 'https://shop.example.com/sale?size=m',
      source: 'instagram',
      medium: 'bio',
      campaign: '',
    },
    'user-1'
  );
  assert.ok(made && typeof made === 'object');
  const phone = {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148',
    },
  };

  const response = await get(
    'https://goes-places.levuche.page/go/spring',
    phone
  );
  assert.equal(response.status, 302);
  assert.equal(
    response.headers.get('Location'),
    'https://shop.example.com/sale?size=m&utm_source=instagram&utm_medium=bio'
  );
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.equal(response.headers.get('X-Robots-Tag'), 'noindex');

  // A link preview's robot and a HEAD go on too, but aren't counted.
  await get('https://goes-places.levuche.page/go/spring', {
    headers: { 'User-Agent': 'facebookexternalhit/1.1' },
  });
  await get('https://goes-places.levuche.page/go/spring', {
    ...phone,
    method: 'HEAD',
  });
  assert.equal((await links.list(site.id))[0]?.clicks, 1);

  // A name with no link, or a deeper address, is the page's not-found.
  for (const path of ['go/autumn', 'go/spring/more', 'go'])
    assert.equal(
      (await get(`https://goes-places.levuche.page/${path}`)).status,
      404,
      path
    );

  // On the dev host the handle comes first.
  const dev = await serve(
    new Request('https://sites-dev.levuche.com/goes-places/go/spring', phone),
    { ...env, SITES_PATH_HOST: 'sites-dev.levuche.com' },
    renderer
  );
  assert.equal(dev.status, 302);

  // Taken down, the link stops with the page.
  await store.setOffline(site.id, true);
  const off = await get('https://goes-places.levuche.page/go/spring', phone);
  assert.equal(off.status, 404);
  assert.equal(await off.text(), 'missing offline');
  assert.equal((await links.list(site.id))[0]?.clicks, 2);
});

/** An Analytics Engine stand-in that keeps every point written. */
function statsDataset() {
  const points: Parameters<StatsDataset['writeDataPoint']>[0][] = [];
  const dataset: StatsDataset & { points: typeof points } = {
    points,
    writeDataPoint(point) {
      points.push(point);
    },
  };
  return dataset;
}

/** A request as Cloudflare hands it over, with the visitor's country. */
function visitor(url: string, init: RequestInit = {}, country = 'NL') {
  const request = new Request(url, init);
  Object.defineProperty(request, 'cf', { value: { country } });
  return request;
}

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148';

test('a person’s view writes one point with only the counted fields', async () => {
  const { site } = await liveSite('ws-stats', 'counted-one');
  const stats = statsDataset();
  const withStats = { ...env, PAGE_STATS: stats };
  const response = await serve(
    visitor('https://counted-one.levuche.page/?utm_source=x&email=a', {
      headers: {
        'User-Agent': IPHONE,
        Referer: 'https://www.instagram.com/some/profile?igsh=secret',
        'CF-Connecting-IP': '203.0.113.9',
        Cookie: 'id=1',
      },
    }),
    withStats,
    renderer,
    memoryCache()
  );
  assert.equal(response.status, 200);
  assert.deepEqual(stats.points, [
    {
      indexes: [site.id],
      blobs: ['view', '/', 'NL', 'phone', 'www.instagram.com'],
      doubles: [1],
    },
  ]);
  // Nothing of the visitor's address, query, cookie or full user agent.
  const written = JSON.stringify(stats.points);
  for (const kept of [
    '203.0.113.9',
    'utm_source',
    'email',
    'id=1',
    'igsh',
    'profile',
    'Mozilla',
  ])
    assert.ok(!written.includes(kept), kept);

  // A cached copy and a browser's still-good copy are views too.
  const cache = memoryCache();
  const desk = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' };
  const first = await serve(
    visitor('https://counted-one.levuche.page/', { headers: desk }, 'XX'),
    withStats,
    renderer,
    cache
  );
  await serve(
    visitor('https://counted-one.levuche.page/', { headers: desk }, 'DE'),
    withStats,
    renderer,
    cache
  );
  const unchanged = await serve(
    visitor('https://counted-one.levuche.page/', {
      headers: { ...desk, 'If-None-Match': first.headers.get('ETag') ?? '' },
    }),
    withStats,
    renderer
  );
  assert.equal(unchanged.status, 304);
  assert.deepEqual(
    stats.points.slice(1).map((point) => point.blobs),
    [
      ['view', '/', 'XX', 'desktop', ''],
      ['view', '/', 'DE', 'desktop', ''],
      ['view', '/', 'NL', 'desktop', ''],
    ]
  );
});

test('robots, HEAD, other addresses and a missing binding write no point', async () => {
  await liveSite('ws-stats-none', 'not-counted');
  const stats = statsDataset();
  const withStats = { ...env, PAGE_STATS: stats };
  const at = (path: string, init: RequestInit = {}) =>
    serve(
      visitor(`https://not-counted.levuche.page/${path}`, init),
      withStats,
      renderer
    );
  const phone = { headers: { 'User-Agent': IPHONE } };

  for (const agent of [
    'facebookexternalhit/1.1',
    'Mozilla/5.0 (compatible; Googlebot/2.1)',
    'Slackbot-LinkExpanding 1.0',
  ])
    assert.equal(
      (await at('', { headers: { 'User-Agent': agent } })).status,
      200
    );
  // No user agent at all, and a HEAD from a phone.
  assert.equal((await at('')).status, 200);
  assert.equal((await at('', { ...phone, method: 'HEAD' })).status, 200);
  for (const path of ['robots.txt', 'sitemap.xml', 'favicon.ico', 'nothing'])
    await at(path, phone);
  assert.equal(stats.points.length, 0);

  // A site that isn't live counts nothing either.
  const { store, site } = await liveSite('ws-stats-off', 'counted-off');
  await store.setOffline(site.id, true);
  await serve(
    visitor('https://counted-off.levuche.page/', phone),
    withStats,
    renderer
  );
  assert.equal(stats.points.length, 0);

  // With no binding (local dev, tests) the page is served as ever.
  const plain = await serve(
    visitor('https://not-counted.levuche.page/', phone),
    env,
    renderer
  );
  assert.equal(plain.status, 200);

  // A binding that fails never stops the page.
  const broken: StatsDataset = {
    writeDataPoint() {
      throw new Error('Analytics Engine is down');
    },
  };
  const error = console.error;
  console.error = () => undefined;
  try {
    const served = await serve(
      visitor('https://not-counted.levuche.page/', phone),
      { ...env, PAGE_STATS: broken },
      renderer
    );
    assert.equal(served.status, 200);
  } finally {
    console.error = error;
  }
});

test('a short link writes a click point, beside its count', async () => {
  const { site } = await liveSite('ws-stats-go', 'clicks-here');
  const links = shortLinkStore(env.DB, { workspaceId: 'ws-stats-go' });
  assert.ok(
    await links.create(
      site.id,
      {
        name: 'spring',
        target: 'https://shop.example.com/sale',
        source: '',
        medium: '',
        campaign: '',
      },
      'user-1'
    )
  );
  const stats = statsDataset();
  const withStats = { ...env, PAGE_STATS: stats };
  const go = (init: RequestInit) =>
    serve(
      visitor('https://clicks-here.levuche.page/go/spring?ref=bio', init, 'US'),
      withStats,
      renderer
    );
  const tablet = {
    headers: {
      'User-Agent': 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)',
      Referer: 'https://clicks-here.levuche.page/',
    },
  };
  assert.equal((await go(tablet)).status, 302);
  await go({ headers: { 'User-Agent': 'facebookexternalhit/1.1' } });
  await go({ ...tablet, method: 'HEAD' });
  assert.deepEqual(stats.points, [
    {
      indexes: [site.id],
      blobs: [
        'click',
        '/go/spring',
        'US',
        'tablet',
        'clicks-here.levuche.page',
      ],
      doubles: [1],
    },
  ]);
  assert.equal((await links.list(site.id))[0]?.clicks, 1);
});

test('stats keep only a rough device and the referrer’s host', () => {
  assert.equal(deviceClass(IPHONE), 'phone');
  assert.equal(
    deviceClass(
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Mobile Safari/537.36'
    ),
    'phone'
  );
  assert.equal(
    deviceClass(
      'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 Safari/537.36'
    ),
    'tablet'
  );
  assert.equal(deviceClass('Mozilla/5.0 (iPad; CPU OS 17_0)'), 'tablet');
  assert.equal(
    deviceClass('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)'),
    'desktop'
  );
  assert.equal(deviceClass(null), 'desktop');
  assert.equal(
    referrerHost('https://L.Instagram.com/?u=x#y'),
    'l.instagram.com'
  );
  assert.equal(referrerHost('android-app://com.google.android.gm/'), '');
  assert.equal(referrerHost('not an address'), '');
  assert.equal(referrerHost(null), '');
});

// The checkout summary at /buy/<blockId> (#190). Buildbase is a stand-in
// (BuySources) that counts its calls; every id and amount is made up.

const ITEM = 'a'.repeat(24);
const MADE_UP_AMOUNT = 1234;
const CHECKOUT = 'https://checkout.example';

const buyEnv = (): SitesEnv => ({
  ...env,
  SELLING: 'on',
  BUILDBASE_ORG_ID: '0'.repeat(24),
  BUILDBASE_API_TOKEN: `${'0'.repeat(24)}:not-a-key`,
  BUY_CHECKOUT_ORIGINS: CHECKOUT,
});

/** A live item as Buildbase answers it, trimmed, for the made-up workspace. */
function buyItem(
  workspaceId: string,
  change: { amount?: number; available?: number } = {}
): BuyItem {
  return {
    id: ITEM,
    title: 'Made-up guide',
    typeKey: 'download',
    seller: { type: 'workspace', id: workspaceId, displayName: 'Test seller' },
    refundPolicy: 'Made-up refund words.',
    variants: [
      {
        id: 'default',
        available: change.available ?? 10,
        prices: [
          {
            id: 'usd-1',
            currency: 'usd',
            amount: change.amount ?? MADE_UP_AMOUNT,
          },
        ],
      },
    ],
  };
}

/** A stand-in Buildbase that counts what /buy asks it. */
function standIn(workspaceId: string) {
  const asked = {
    items: 0,
    fresh: 0,
    sellers: 0,
    checkouts: [] as Record<string, unknown>[],
  };
  const state = {
    item: buyItem(workspaceId) as BuyItem | null,
    canSell: true,
    answer: {
      status: 200,
      body: {
        order: { _id: 'b'.repeat(24) },
        url: `${CHECKOUT}/pay/1`,
        token: 't',
      },
    } as { status: number; body: unknown },
  };
  const sources: BuySources = {
    async item(_id, fresh) {
      asked.items += 1;
      if (fresh) asked.fresh += 1;
      return state.item;
    },
    async seller() {
      asked.sellers += 1;
      return { canSell: state.canSell };
    },
    async checkout(_id, body) {
      asked.checkouts.push(body);
      return state.answer;
    },
  };
  return { asked, state, sources };
}

/** A live page with one section on sale, put on sale and published. */
async function sellingPage(workspaceId: string, handle: string) {
  const store = siteStore(env.DB, { workspaceId });
  const site = await store.create(handle, starterBlocks(handle));
  assert.ok(site);
  const [home] = await store.pages(site.id);
  const block = await store.addBlock(home.id, 'featured-pack', {
    title: 'Made-up guide',
    sell: { itemId: ITEM, variantId: 'default', priceId: 'usd-1' },
  });
  assert.ok(block);
  await env.DB.prepare(
    `UPDATE sites SET selling_allowed = 1, seller_ref = ?2, legal = ?3
     WHERE id = ?1`
  )
    .bind(
      site.id,
      'c'.repeat(24),
      JSON.stringify({
        terms: 'https://example.com/terms',
        refund: 'https://example.com/refunds',
        privacy: 'https://example.com/privacy',
      })
    )
    .run();
  await env.DB.prepare(
    `UPDATE ops_flags SET value = 1 WHERE name = 'selling'`
  ).run();
  const confirmation = await sellingRecords(
    env.DB,
    workspaceId
  ).recordSaleConfirmation({ userId: 'user-1', via: 'dashboard' }, site.id, {
    blockId: block.id,
    card: {
      itemId: ITEM,
      variantId: 'default',
      priceId: 'usd-1',
      amount: MADE_UP_AMOUNT,
      currency: 'usd',
      typeKey: 'download',
    },
    feeRuleHash: 'f'.repeat(64),
    termsVersion: 'made-up-1',
  });
  assert.ok(confirmation);
  assert.equal(
    await store.publish(site.id, 'user-1', null, undefined, [confirmation]),
    1
  );
  const address = `https://${handle}.levuche.page/buy/${block.id}`;
  return { store, site, home, blockId: block.id, address };
}

const buyAt = (
  address: string,
  sources: BuySources,
  init: RequestInit = {},
  given: SitesEnv = buyEnv()
) =>
  serve(new Request(address, init), given, renderer, undefined, {
    buy: sources,
  });

/** A form posted from the page's own address. */
const posted = (address: string, body: string): RequestInit => ({
  method: 'POST',
  headers: {
    Origin: new URL(address).origin,
    'Content-Type': 'application/x-www-form-urlencoded',
  },
  body,
});

const BUYER = 'name=Test+Buyer&email=buyer%40example.com';

test('/buy sends its own form policy, never cached; other pages keep none', async () => {
  const { address } = await sellingPage('ws-buy-headers', 'buy-headers');
  const { asked, sources } = standIn('ws-buy-headers');
  const summary = await buyAt(address, sources);
  assert.equal(summary.status, 200);
  assert.match(
    await summary.text(),
    /^buy open Made-up guide sold-by=Test seller price=1234 usd waiver=false/
  );
  const policy = summary.headers.get('Content-Security-Policy') ?? '';
  assert.match(policy, new RegExp(`form-action 'self' ${CHECKOUT}(;|$)`));
  assert.match(policy, /default-src 'none'/);
  assert.doesNotMatch(policy, /script-src/);
  assert.equal(summary.headers.get('Cache-Control'), 'no-store');
  assert.equal(summary.headers.get('Referrer-Policy'), 'no-referrer');
  // GET reads the item, never the seller, and starts nothing.
  assert.deepEqual(
    [asked.items, asked.sellers, asked.checkouts.length],
    [1, 0, 0]
  );

  // A page of the same site keeps the live pages' policy.
  const page = await get('https://buy-headers.levuche.page/');
  assert.match(
    page.headers.get('Content-Security-Policy') ?? '',
    /form-action 'none'/
  );
  assert.notEqual(page.headers.get('Referrer-Policy'), 'no-referrer');
  assert.notEqual(page.headers.get('Cache-Control'), 'no-store');

  // A form posts nowhere else: POST elsewhere is refused.
  const elsewhere = await get('https://buy-headers.levuche.page/', {
    method: 'POST',
  });
  assert.equal(elsewhere.status, 405);
  assert.equal(elsewhere.headers.get('Allow'), 'GET, HEAD');
  const put = await buyAt(address, sources, { method: 'PUT' });
  assert.equal(put.status, 405);
  assert.equal(put.headers.get('Allow'), 'GET, HEAD, POST');
});

test('/buy answers 404 for a section only in the draft, or that sells nothing', async () => {
  const { store, home, address } = await sellingPage(
    'ws-buy-draft',
    'buy-draft'
  );
  const draftOnly = await store.addBlock(home.id, 'featured-pack', {
    title: 'Not published',
    sell: { itemId: ITEM, variantId: 'default', priceId: 'usd-1' },
  });
  assert.ok(draftOnly);
  const { asked, sources } = standIn('ws-buy-draft');
  const site = new URL(address).origin;
  for (const path of [
    `/buy/${draftOnly.id}`,
    `/buy/${(await store.blocks(home.id))[0].id}`,
    '/buy/nothing-here',
  ]) {
    const answer = await buyAt(`${site}${path}`, sources);
    assert.equal(answer.status, 404, path);
    assert.equal(await answer.text(), 'missing no-page');
    assert.equal(answer.headers.get('Cache-Control'), 'no-store');
    assert.equal(answer.headers.get('Referrer-Policy'), 'no-referrer');
  }
  const posted404 = await buyAt(
    `${site}/buy/${draftOnly.id}`,
    sources,
    posted(address, BUYER)
  );
  assert.equal(posted404.status, 404);
  assert.deepEqual([asked.items, asked.checkouts.length], [0, 0]);
  assert.equal(buyBlockId('buy/Not-A-Block!'), null);
  assert.equal(buyBlockId('buy/a/b'), null);
});

test('POST ignores a price or item in the body, and a changed price starts nothing', async () => {
  const { address } = await sellingPage('ws-buy-price', 'buy-price');
  const { asked, state, sources } = standIn('ws-buy-price');
  const sent = await buyAt(
    address,
    sources,
    posted(
      address,
      `${BUYER}&amount=1&price=1&priceId=cheap&itemId=${'e'.repeat(24)}&quantity=9`
    )
  );
  assert.equal(sent.status, 303);
  assert.equal(sent.headers.get('Location'), `${CHECKOUT}/pay/1`);
  assert.equal(sent.headers.get('Cache-Control'), 'no-store');
  // The confirmed sale, read again: nothing from the body but the buyer.
  assert.deepEqual(asked.checkouts, [
    {
      variantId: 'default',
      priceId: 'usd-1',
      quantity: 1,
      amount: MADE_UP_AMOUNT,
      successUrl: 'https://buy-price.levuche.page/order',
      cancelUrl: address,
      name: 'Test Buyer',
      email: 'buyer@example.com',
    },
  ]);
  assert.equal(asked.fresh, 1);
  assert.equal(asked.sellers, 1);

  // The product's price changed in Buildbase after it was put on sale.
  state.item = buyItem('ws-buy-price', { amount: MADE_UP_AMOUNT + 100 });
  const refused = await buyAt(address, sources, posted(address, BUYER));
  assert.equal(refused.status, 409);
  assert.match(await refused.text(), /^buy not-on-sale/);
  assert.equal(asked.checkouts.length, 1);
  const shown = await buyAt(address, sources);
  assert.match(await shown.text(), /^buy not-on-sale .* price=-/);
});

test('POST checks Origin and our own limit before asking Buildbase anything', async () => {
  const { address } = await sellingPage('ws-buy-origin', 'buy-origin');
  const { asked, sources } = standIn('ws-buy-origin');
  // /buy's own no-referrer policy makes browsers post `Origin: null`: that
  // counts only with Sec-Fetch-Site: same-origin, which a page can't set.
  for (const [origin, site] of [
    [null, null],
    [null, 'same-origin'],
    ['https://elsewhere.example', null],
    ['https://elsewhere.example', 'same-origin'],
    ['null', null],
    ['null', 'cross-site'],
    ['null', 'same-site'],
  ]) {
    const init = posted(address, BUYER);
    const headers = new Headers(init.headers);
    if (origin) headers.set('Origin', origin);
    else headers.delete('Origin');
    if (site) headers.set('Sec-Fetch-Site', site);
    const answer = await buyAt(address, sources, { ...init, headers });
    assert.equal(answer.status, 403, `${origin} ${site}`);
  }
  assert.equal(asked.items + asked.sellers + asked.checkouts.length, 0);
  {
    const init = posted(address, BUYER);
    const headers = new Headers(init.headers);
    headers.set('Origin', 'null');
    headers.set('Sec-Fetch-Site', 'same-origin');
    const answer = await buyAt(address, sources, { ...init, headers });
    assert.equal(answer.status, 303);
  }
  const limited = {
    ...buyEnv(),
    BUY_LIMITER: { limit: async () => ({ success: false }) },
  };
  const busy = await buyAt(address, sources, posted(address, BUYER), limited);
  assert.equal(busy.status, 429);
  assert.equal(busy.headers.get('Retry-After'), '60');
  assert.match(await busy.text(), /^buy busy/);
  const keys: string[] = [];
  const counting = {
    ...buyEnv(),
    BUY_LIMITER: {
      limit: async ({ key }: { key: string }) => {
        keys.push(key);
        return { success: true };
      },
    },
  };
  const init = posted(address, BUYER);
  const headers = new Headers(init.headers);
  headers.set('CF-Connecting-IP', '203.0.113.9');
  assert.equal(
    (await buyAt(address, sources, { ...init, headers }, counting)).status,
    303
  );
  assert.deepEqual(keys, ['buy:buy-origin:203.0.113.9']);
  assert.deepEqual(
    [asked.items, asked.sellers, asked.checkouts.length],
    [2, 2, 2]
  );
});

test('/buy says each state with its code, and never starts a checkout it can’t', async () => {
  const { address, site } = await sellingPage('ws-buy-states', 'buy-states');
  const { asked, state, sources } = standIn('ws-buy-states');
  const expect = async (
    code: number,
    words: RegExp,
    init: RequestInit = {},
    given?: SitesEnv
  ) => {
    const answer = await buyAt(address, sources, init, given);
    assert.equal(answer.status, code, String(words));
    assert.match(await answer.text(), words);
  };

  state.item = buyItem('ws-buy-states', { available: 0 });
  await expect(409, /^buy sold-out/);
  state.item = null;
  await expect(409, /^buy not-on-sale/);
  state.item = {
    ...buyItem('ws-buy-states'),
    seller: { type: 'workspace', id: 'someone-else', displayName: '' },
  };
  await expect(409, /^buy not-on-sale/);
  state.item = buyItem('ws-buy-states');

  // The seller paused or restricted: POST says so at once.
  state.canSell = false;
  await expect(503, /^buy not-taking-orders/, posted(address, BUYER));
  state.canSell = true;

  // Selling switched off in the deploy, by the kill switch or for the page.
  await expect(
    503,
    /^buy not-taking-orders/,
    {},
    { ...buyEnv(), SELLING: 'off' }
  );
  await env.DB.prepare(
    `UPDATE ops_flags SET value = 0 WHERE name = 'selling'`
  ).run();
  await expect(503, /^buy not-taking-orders/, posted(address, BUYER));
  await env.DB.prepare(
    `UPDATE ops_flags SET value = 1 WHERE name = 'selling'`
  ).run();
  // No allowed checkout address set: nothing is ever started.
  await expect(503, /^buy not-taking-orders/, posted(address, BUYER), {
    ...buyEnv(),
    BUY_CHECKOUT_ORIGINS: '',
  });
  await env.DB.prepare('UPDATE sites SET selling_allowed = 0 WHERE id = ?1')
    .bind(site.id)
    .run();
  await expect(503, /^buy not-taking-orders/);
  await env.DB.prepare('UPDATE sites SET selling_allowed = 1 WHERE id = ?1')
    .bind(site.id)
    .run();

  // Buildbase's own refusals.
  const refuse = (status: number, code: string) => {
    state.answer = { status, body: { error: true, message: 'x', code } };
  };
  refuse(429, 'GUEST_CHECKOUT_LIMITED');
  await expect(429, /^buy busy/, posted(address, BUYER));
  refuse(409, 'OUT_OF_STOCK');
  await expect(409, /^buy sold-out/, posted(address, BUYER));
  refuse(409, 'SELLER_CANNOT_SELL');
  await expect(503, /^buy not-taking-orders/, posted(address, BUYER));
  refuse(503, 'SELLING_UNAVAILABLE');
  await expect(503, /^buy not-taking-orders/, posted(address, BUYER));
  refuse(404, 'ITEM_NOT_FOUND');
  await expect(409, /^buy not-on-sale/, posted(address, BUYER));

  // A form that doesn't check out is drawn again, with nothing asked.
  const before = asked.checkouts.length;
  await expect(
    422,
    /invalid=\{"name":true,"email":true,"euConsent":false\}/,
    posted(address, 'name=&email=nope')
  );
  assert.equal(asked.checkouts.length, before);

  // A paused page takes no orders; a removed one is gone.
  await env.DB.prepare(`UPDATE sites SET status = 'paused' WHERE id = ?1`)
    .bind(site.id)
    .run();
  await expect(503, /^buy not-taking-orders/);
  await env.DB.prepare(`UPDATE sites SET status = 'live' WHERE id = ?1`)
    .bind(site.id)
    .run();
});

test('POST sends the buyer on only to an allowed checkout address', async () => {
  const { address } = await sellingPage('ws-buy-hosts', 'buy-hosts');
  const { state, sources } = standIn('ws-buy-hosts');
  for (const url of [
    'https://checkout.example.evil.example/pay',
    'http://checkout.example/pay',
    'javascript:alert(1)',
    'https://elsewhere.example/pay',
  ]) {
    state.answer = {
      status: 200,
      body: { order: { _id: 'b'.repeat(24) }, url, token: 't' },
    };
    const answer = await buyAt(address, sources, posted(address, BUYER));
    assert.equal(answer.status, 500, url);
    assert.equal(answer.headers.get('Location'), null);
  }
  assert.deepEqual(
    checkoutOrigins({
      BUY_CHECKOUT_ORIGINS:
        'https://checkout.example, http://pay.example, https://x.example/path, http://localhost:3101, nonsense',
    }),
    ['https://checkout.example', 'http://localhost:3101']
  );
  assert.equal(
    allowedCheckout('https://checkout.example/c/1', [CHECKOUT]),
    true
  );
  assert.equal(
    allowedCheckout('https://checkout.example:8443/c', [CHECKOUT]),
    false
  );
  assert.equal(allowedCheckout(null, [CHECKOUT]), false);
});

test('the EU box is drawn only when on, and a tick is recorded with the order alone', async () => {
  const { address, site, blockId } = await sellingPage('ws-buy-eu', 'buy-eu');
  const { sources } = standIn('ws-buy-eu');
  assert.match(await (await buyAt(address, sources)).text(), /waiver=false/);
  const on = { ...buyEnv(), BUY_EU_WAIVER: 'on' };
  assert.match(
    await (await buyAt(address, sources, {}, on)).text(),
    /waiver=true/
  );
  const unticked = await buyAt(address, sources, posted(address, BUYER), on);
  assert.equal(unticked.status, 422);
  const ticked = await buyAt(
    address,
    sources,
    posted(address, `${BUYER}&euConsent=yes`),
    on
  );
  assert.equal(ticked.status, 303);
  const rows = await sellingRecords(env.DB, 'ws-buy-eu').buyerConsents(site.id);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].orderId, 'b'.repeat(24));
  assert.equal(rows[0].blockId, blockId);
  assert.equal(rows[0].kind, 'digital-content-waiver');
  assert.doesNotMatch(JSON.stringify(rows), /buyer@example\.com|Test Buyer/);
});

test('Buildbase from the Worker: one session from the org key, items kept up to 60 s', async () => {
  forgetBuySession();
  const calls: string[] = [];
  let now = 1_000_000;
  const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push(`${init?.method ?? 'GET'} ${new URL(url).pathname}`);
    if (url.endsWith('/token/exchange'))
      return Response.json({ sessionId: 's-1', expiresIn: 3600 });
    if (url.includes('/items/'))
      return Response.json({
        _id: ITEM,
        title: 'Made-up guide',
        status: 'published',
        typeKey: 'download',
        seller: {
          id: 'x',
          subject: { type: 'workspace', id: 'ws' },
          displayName: '',
        },
        variants: [
          {
            id: 'default',
            stock: { mode: 'counted', available: 3 },
            prices: [
              { id: 'usd-1', currency: 'usd', mode: 'fixed', amount: 5 },
            ],
          },
        ],
      });
    if (url.includes('/marketplace/sellers/'))
      return Response.json({
        status: 'paused',
        abilities: { canSell: false },
        history: [],
      });
    return Response.json({ order: { _id: 'o' }, url: null, token: 't' });
  }) as typeof fetch;
  const cache = memoryCache();
  const sources = buildbaseBuy(
    {
      ...buyEnv(),
      BUILDBASE_SERVER_URL: 'https://bb.example',
      BUILDBASE_ENVIRONMENT: 'abcdefgh',
    },
    { fetchFn, cache, now: () => now }
  );
  const item = await sources.item(ITEM, false);
  assert.equal(item?.variants[0].available, 3);
  await sources.item(ITEM, false);
  now += 61_000;
  await sources.item(ITEM, false);
  await sources.item(ITEM, true);
  assert.deepEqual(await sources.seller('c'.repeat(24)), { canSell: false });
  await sources.checkout(ITEM, {});
  assert.deepEqual(calls, [
    'POST /api/v1/public/token/exchange',
    `GET /api/v1/public/items/${ITEM}`,
    `GET /api/v1/public/items/${ITEM}`,
    `GET /api/v1/public/items/${ITEM}`,
    `GET /api/marketplace/sellers/${'c'.repeat(24)}`,
    `POST /api/v1/guest/${'0'.repeat(24)}-abcdefgh/items/${ITEM}/checkout`,
  ]);
  forgetBuySession();
});
