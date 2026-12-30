// The sites Worker's answers (#23), against a local D1 with the app's real
// migrations, with a stand-in renderer (the real one draws React, which
// these tests can't load). Run with `npm test`.
import assert from 'node:assert/strict';
import { emailTools } from '../../src/lib/email-tools.ts';
import {
  isEmailToolHost,
  standInEmailTools,
} from '../../src/test/email-tool-stand-in.mjs';
import { eventAddresses } from '../../src/lib/event-sends.ts';
import { emailKeyOf } from '../../src/lib/selling/buyer-emails.ts';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, mock, test } from 'node:test';
// Registers the hooks that let a form send load @levuche/ui (C7).
import '../../src/test/load-ui.ts';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { setBadgeRefs, siteStore } from '../../src/lib/db.ts';
import { pageStore } from '../../src/lib/page-store.ts';
import { domainStore } from '../../src/lib/domain-store.ts';
import { pageTools, toolStops } from '../../src/lib/page-tools.ts';
import { policyStore } from '../../src/lib/policy-store.ts';
import { shortLinkStore } from '../../src/lib/short-link-store.ts';
import { newNonce, NONCE_FIELD } from '../../src/lib/selling/buy-nonce.ts';
import { starterBlocks } from '../../src/lib/starter.ts';
import { forgetBuyReads } from './buy.ts';
import { locate, movedTo } from './locate.ts';
import { legalTextHash } from '../../src/lib/selling/seller-terms-text.ts';
import {
  keepOwnerPrograms,
  type OwnerProgram,
} from '../../src/lib/selling/owner-affiliates.ts';
import { INDEXNOW_KEY } from './search-engines.ts';
import { failed, type Renderer, serve, type SitesEnv } from './serve.ts';
import { deviceClass, referrerHost, type StatsDataset } from './stats.ts';
import {
  androidOpenUrl,
  finish,
  inAppBrowser,
  pickEncoding,
  PLAYER_ORIGINS,
  SECURITY_HEADERS,
  securityHeaders,
  sitemapXml,
} from './visitor.ts';
import { migratedD1 } from '../../src/test/d1.ts';
import { groupedD1 } from '../../src/test/selling-groups.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-sites-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let env: SitesEnv;

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  env = { DB: groupedD1(proxy.env.DB), BUILD_ID: 'test' };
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
  page({
    site,
    page,
    inApp,
    noindex,
    sharePicture,
    drawnAt,
    policies,
    look,
    form,
    refresh,
    states,
    sales,
    badge,
    example,
    affiliate,
    program,
    preview,
    madeWith,
    searchConsoleCode,
  }) {
    renderer.drawn += 1;
    const sent = form
      ? ` form=${form.blockId}:${form.status}${form.problems ? ` problems=${JSON.stringify(form.problems)}` : ''}${form.values ? ` values=${JSON.stringify(form.values)}` : ''}${form.confirm ? ' confirm' : ''}`
      : '';
    return `page ${site.handle}/${page.path} blocks=${page.blocks.length} noindex=${noindex} picture=${sharePicture} bar=${look?.barColor ?? 'none'} icon=${look?.icon ?? 'none'} inApp=${inApp} policies=${policies.map((one) => `${one.slug}@${one.number}`).join(',')}${sent}${refresh ? ` refresh=${refresh}` : ''}${states?.length ? ` states=${states.join('.')}` : ''}${sales && Object.keys(sales).length ? ` sales=${JSON.stringify(sales)}` : ''}${affiliate ? ` ref=${affiliate}` : ''}${program ? ` program=${program}` : ''}${badge === false ? ' nobadge' : ''}${madeWith === false ? ' nocredit' : ''}${example ? ' example' : ''}${searchConsoleCode ? ` google=${searchConsoleCode}` : ''}${drawnAt ? ' --page-age:0' : ''}${preview ? ` preview-of=${preview.address} ends=${preview.endsAt}${preview.startOver ? ` start-over=${preview.startOver}` : ''}` : ''}`;
  },
  buy({ site, view, madeWith }) {
    renderer.drawn += 1;
    return `buy ${site.handle} ${JSON.stringify(view)}${madeWith === false ? ' nocredit' : ''}`;
  },
  order({ site, url, order, consent, policies, fileNote, summary, madeWith }) {
    renderer.drawn += 1;
    return `order ${site?.handle ?? '-'} ${JSON.stringify({
      url,
      order,
      consent,
      footer: policies.length,
      summary,
      fileNote,
    })}${madeWith === false ? ' nocredit' : ''}`;
  },
  policy({
    site,
    policy,
    noindex,
    policies,
    badge,
    affiliate,
    preview,
    madeWith,
  }) {
    renderer.drawn += 1;
    return `policy ${site.handle}/${policy.slug} v${policy.number} ${policy.title}: ${policy.body} noindex=${noindex} footer=${policies.map((one) => one.slug).join(',')}${affiliate ? ` ref=${affiliate}` : ''}${badge === false ? ' nobadge' : ''}${madeWith === false ? ' nocredit' : ''}${preview ? ' preview' : ''}`;
  },
  account({ site, view, madeWith }) {
    renderer.drawn += 1;
    return `account ${site.handle} ${JSON.stringify(view)}${madeWith === false ? ' nocredit' : ''}`;
  },
  program({ site, noindex, programs, termsHref, joinHref, terms, program }) {
    renderer.drawn += 1;
    return `program ${site.handle} ${JSON.stringify({ at: program, programs, termsHref, join: programs?.map((one) => joinHref(one.id)), terms, noindex })} <a href="/buy/b1">Buy</a>`;
  },
  async share({ card }) {
    renderer.pictures += 1;
    return new TextEncoder().encode(`picture of ${card.name}`)
      .buffer as ArrayBuffer;
  },
  // A picture whose address says "broken" can't be read.
  async picture({ src, width, height, format }) {
    renderer.pictures += 1;
    if (src.includes('broken')) return null;
    return {
      bytes: new TextEncoder().encode(
        `${src} cut to ${width}x${height} ${format}`
      ).buffer as ArrayBuffer,
      type: `image/${format}`,
    };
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

/** `serve`, once its work after the answer (waitUntil) is done too. */
async function served(
  request: Request,
  env: SitesEnv,
  render: Renderer,
  cache?: Cache
) {
  const work: Promise<unknown>[] = [];
  const response = await serve(request, env, render, cache, (one) =>
    work.push(one)
  );
  await Promise.all(work);
  return response;
}

async function liveSite(workspaceId: string, handle: string) {
  const store = siteStore(env.DB, { workspaceId });
  const site = await store.create(handle, starterBlocks(handle));
  assert.ok(site);
  assert.equal(await store.publish(site.id, 'user-1', null), 1);
  return { store, site };
}

/** A page that was made and never published. */
async function draftSite(workspaceId: string, handle: string) {
  const store = siteStore(env.DB, { workspaceId });
  const site = await store.create(handle, starterBlocks(handle));
  assert.ok(site);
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

test('the last copy answers while the database is out of reach', async () => {
  await liveSite('ws-down', 'still-up');
  const cache = memoryCache();
  const work: Promise<unknown>[] = [];
  const first = await serve(
    new Request('https://still-up.levuche.page/'),
    env,
    renderer,
    cache,
    (one) => work.push(one)
  );
  assert.equal(first.status, 200);
  const page = await first.text();
  // The copies are kept after the answer, not before it.
  assert.ok(work.length > 0);
  await Promise.all(work);

  const down = {
    ...env,
    DB: {
      prepare() {
        throw new Error('D1 is down');
      },
    } as unknown as D1Database,
  };
  const fallback = await serve(
    new Request('https://still-up.levuche.page/'),
    down,
    renderer,
    cache
  );
  assert.equal(fallback.status, 200);
  assert.equal(fallback.headers.get('X-Levuche-Cache'), 'fallback');
  assert.equal(fallback.headers.get('Cache-Control'), 'no-store');
  assert.equal(await fallback.text(), page);

  // With no copy in this data centre, the error still reaches the Worker.
  await assert.rejects(
    serve(
      new Request('https://still-up.levuche.page/'),
      down,
      renderer,
      memoryCache()
    ),
    /D1 is down/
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
  // Uploaded fonts load from the app, and from nowhere else (C11).
  assert.match(
    first.headers.get('Content-Security-Policy') ?? '',
    /; font-src https:\/\/app\.levuche\.com https:\/\/fonts\.levuche\.page;/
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

test('a live section shows what was read since the publish, and only then is the page drawn again (#253)', async () => {
  const { store, site } = await liveSite('ws-newest', 'newest-one');
  const [home] = await store.pages(site.id);
  const repo = 'https://github.com/riya/bread-timer';
  const kept = (stars: number) => ({
    of: 'riya/bread-timer',
    shown: { name: 'bread-timer', owner: 'riya', stars, forks: 0 },
  });
  const block = await store.addBlock(home.id, 'repo-card', { repo });
  assert.ok(block);
  const saved = await store.updateBlockIf(
    block.id,
    { repo, data: kept(1), updatedAt: '2026-12-01T10:00:00.000Z' },
    block.updatedAt
  );
  assert.ok(saved.ok);
  assert.ok(await store.publish(site.id, 'user-1', null));

  // What the page is drawn with, from the renderer's own input.
  let stars: unknown;
  const looking: Renderer = {
    ...renderer,
    page(input) {
      const one = input.page.blocks.find((b) => b.type === 'repo-card');
      const props = one?.props as { data?: ReturnType<typeof kept> };
      stars = props.data?.shown.stars;
      return renderer.page(input);
    },
  };
  const cache = memoryCache();
  const visit = (etag = '') =>
    serve(
      new Request('https://newest-one.levuche.page/', {
        headers: etag ? { 'If-None-Match': etag } : {},
      }),
      env,
      looking,
      cache
    );
  const first = await visit();
  assert.equal(stars, 1);
  const etag = first.headers.get('ETag') ?? '';

  await env.DB.prepare(
    `INSERT INTO live_reads
       (site_id, block_id, type, source, data, read_at, changed_at, next_at)
     VALUES (?1, ?2, 'repo-card', 'riya/bread-timer', ?3, ?4, ?4, ?4)`
  )
    .bind(
      site.id,
      block.id,
      JSON.stringify(kept(2)),
      '2026-12-02T10:00:00.000Z'
    )
    .run();
  const newer = await visit(etag);
  assert.equal(newer.status, 200);
  assert.equal(newer.headers.get('X-Levuche-Cache'), 'miss');
  assert.equal(stars, 2);

  // Read again with nothing new: the same copy, for the browser too.
  await env.DB.prepare(
    `UPDATE live_reads SET read_at = '2026-12-02T13:00:00.000Z' WHERE site_id = ?1`
  )
    .bind(site.id)
    .run();
  assert.equal((await visit()).headers.get('X-Levuche-Cache'), 'hit');
  assert.equal((await visit(newer.headers.get('ETag') ?? '')).status, 304);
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
    // Read as "levuche", which the app refuses too: not free either.
    ['levuchee', 'none', 404],
    ['my-levuche-shop', 'none', 404],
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
      // Google shows an icon only when it may read it.
      assert.equal(response.headers.get('X-Robots-Tag'), null);
    }
    const onDev = await serve(
      new Request(`https://sites-dev.levuche.com/${name}`),
      dev,
      renderer
    );
    assert.equal(onDev.status, 200);
    assert.equal(onDev.headers.get('X-Robots-Tag'), 'noindex, nofollow');
  }
  // The key search engines check a notice with, on every address too.
  for (const host of ['icon-look.levuche.page', 'not-taken-yet.levuche.page']) {
    const key = await get(`https://${host}/${INDEXNOW_KEY}.txt`);
    assert.equal(key.status, 200, host);
    assert.equal(await key.text(), INDEXNOW_KEY);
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
    buy: () => '',
    order: () => '',
    account: () => '',
    program: () => '',
    share: async () => new ArrayBuffer(0),
    picture: async () => null,
    intro: () => '',
    icon: () => '',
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

test('each Worker sends its links to its own website and app (#292)', async () => {
  await liveSite('ws-links', 'links-look');
  const seen: string[] = [];
  const noting: Renderer = {
    ...renderer,
    page({ app, website }) {
      seen.push(`page ${app} ${website}`);
      return 'page';
    },
    intro({ app, website }) {
      seen.push(`intro ${app} ${website}`);
      return 'intro';
    },
    missing({ why, app, website }) {
      seen.push(`missing ${why} ${app} ${website}`);
      return 'missing';
    },
  };
  const dev: SitesEnv = {
    ...env,
    SITES_PATH_HOST: 'sites-dev.levuche.com',
    APP_URL: 'https://app-dev.levuche.com',
    WEBSITE_URL: 'https://dev.levuche.com/',
  };
  for (const address of [
    'https://sites-dev.levuche.com/links-look',
    'https://sites-dev.levuche.com/',
    'https://sites-dev.levuche.com/nobody-has-this',
  ])
    await serve(new Request(address), dev, noting);
  // With nothing set, the production addresses.
  await serve(new Request('https://links-look.levuche.page/'), env, noting);
  assert.deepEqual(seen, [
    'page https://app-dev.levuche.com https://dev.levuche.com',
    'intro https://app-dev.levuche.com https://dev.levuche.com',
    'missing free https://app-dev.levuche.com https://dev.levuche.com',
    'page https://app.levuche.com https://levuche.com',
  ]);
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
  const at = '2026-11-26T10:00:00.000Z';
  const xml = sitemapXml('https://sam.levuche.page', [
    { path: '', hidden: false, changed: at },
    { path: 'secret', hidden: true, changed: at },
    { path: 'a&b', hidden: false },
  ]);
  assert.match(
    xml,
    /<loc>https:\/\/sam\.levuche\.page\/<\/loc><lastmod>2026-11-26T10:00:00\.000Z<\/lastmod>/
  );
  assert.doesNotMatch(xml, /secret/);
  // No date is better than a wrong one.
  assert.match(xml, /a&#38;b<\/loc><\/url>/);
});

test('levuche.page lists the sitemap of every page search engines may show', async () => {
  const cache = memoryCache();
  const filled = async (handle: string) => {
    const live = await liveSite(`ws-${handle}`, handle);
    const [home] = await live.store.pages(live.site.id);
    assert.ok(
      await live.store.addBlock(home.id, 'section-heading', { title: 'Hello' })
    );
    assert.equal(await live.store.publish(live.site.id, 'user-1', null), 2);
    return live;
  };
  await filled('listed-one');
  await liveSite('ws-listed-bare', 'listed-bare');
  const hidden = await filled('listed-hidden');
  assert.ok(await hidden.store.setHiddenFromSearch(hidden.site.id, true));
  const offline = await filled('listed-offline');
  await offline.store.setOffline(offline.site.id, true);
  const own = await filled('listed-own');
  assert.equal(
    await domainStore(env.DB, own.site.id).connect(
      'www.listed-own.example',
      'e'.repeat(24),
      '2999-01-01T00:00:00.000Z'
    ),
    true
  );
  const list = async (kept?: Cache) => {
    const response = await get('https://levuche.page/sitemap.xml', {}, kept);
    assert.equal(response.status, 200);
    assert.equal(
      response.headers.get('Content-Type'),
      'application/xml; charset=utf-8'
    );
    return response.text();
  };
  const before = await list();
  assert.match(before, /<sitemapindex /);
  assert.match(
    before,
    /<loc>https:\/\/listed-one\.levuche\.page\/sitemap\.xml<\/loc><lastmod>20\d\d-/
  );
  // Not one with only a name on it, hidden from search, or offline.
  assert.doesNotMatch(before, /listed-(bare|hidden|offline)/);
  // Until its own domain works, it's here; then it's on that domain.
  assert.match(before, /listed-own/);
  await env.DB.prepare(
    `UPDATE site_domains SET hostname_status = 'active', ssl_status = 'active'
     WHERE site_id = ?1`
  )
    .bind(own.site.id)
    .run();
  assert.doesNotMatch(await list(), /listed-own/);

  // Kept for an hour, so a crawler can't keep the database busy.
  const first = await list(cache);
  await filled('listed-later');
  assert.equal(await list(cache), first);
  assert.match(await list(), /listed-later/);

  const robots = await (await get('https://levuche.page/robots.txt')).text();
  assert.match(robots, /^Allow: \/sitemap\.xml\$$/m);
  assert.match(robots, /^Disallow: \/$/m);
  assert.match(robots, /^Sitemap: https:\/\/levuche\.page\/sitemap\.xml$/m);
  // www goes to the one address, and dev has no list.
  assert.equal((await get('https://www.levuche.page/sitemap.xml')).status, 301);
  const dev = await serve(
    new Request('https://levuche.page/sitemap.xml'),
    { ...env, SITES_NOINDEX: 'true' },
    renderer
  );
  assert.equal(dev.status, 301);
});

test('each page in the sitemap has the date its own words last changed', async () => {
  const workspaceId = 'ws-dates';
  const store = siteStore(env.DB, { workspaceId });
  const pages = pageStore(env.DB, { workspaceId });
  const site = await store.create('page-dates', starterBlocks('page-dates'));
  assert.ok(site);
  await pages.add(site.id, { title: 'Shop', path: 'shop' }, [
    { type: 'section-heading', props: { title: 'Shop' } },
  ]);
  // A new page is hidden until its creator shows it.
  await env.DB.prepare('UPDATE pages SET hidden = 0 WHERE site_id = ?1')
    .bind(site.id)
    .run();
  assert.equal(await store.publish(site.id, 'sam', null), 1);
  const [, shop] = await store.pages(site.id);
  const [heading] = await store.blocks(shop.id);
  assert.ok(await store.updateBlock(heading.id, { title: 'My shop' }));
  assert.equal(await store.publish(site.id, 'sam', null), 2);
  // Published again with no words changed: every page keeps its date.
  assert.equal(await store.publish(site.id, 'sam', null), 3);
  const days = ['2026-12-01', '2026-12-05', '2026-12-09'];
  for (const [index, day] of days.entries())
    await env.DB.prepare(
      'UPDATE versions SET published_at = ?3 WHERE site_id = ?1 AND number = ?2'
    )
      .bind(site.id, index + 1, `${day}T10:00:00.000Z`)
      .run();
  const xml = await (
    await get('https://page-dates.levuche.page/sitemap.xml')
  ).text();
  assert.match(xml, /levuche\.page\/<\/loc><lastmod>2026-12-01T/);
  assert.match(xml, /levuche\.page\/shop<\/loc><lastmod>2026-12-05T/);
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

test('a site’s own sharing picture, bar colour and icon (C17)', async () => {
  const { store, site } = await liveSite('ws-own-look', 'own-look');
  const cache = memoryCache();
  const before = await (
    await get('https://own-look.levuche.page/', {}, cache)
  ).text();
  // None set: the page is as it was, with the drawn picture.
  assert.match(before, /share-[0-9a-f]{16}\.png bar=none icon=none/);

  assert.ok(
    await store.setSharingLook(site.id, {
      picture: 'https://pictures.test/wide.jpg',
      barColor: '#f6f0e6',
      icon: 'https://pictures.test/square.png',
    })
  );
  // Draft only until it's published.
  assert.match(
    await (await get('https://own-look.levuche.page/', {}, cache)).text(),
    /bar=none icon=none/
  );
  assert.equal(await store.publish(site.id, 'user-1', null), 2);
  const page = await (
    await get('https://own-look.levuche.page/', {}, cache)
  ).text();
  const found =
    /picture=(\S+share-[0-9a-f]{16}\.jpg) bar=#f6f0e6 icon=(\S+icon-[0-9a-f]{16}\.png) /.exec(
      page
    );
  assert.ok(found, page);
  const [, pictureAt, iconAt] = found;

  // The picture is sent as a photo, cut to what apps show, and kept.
  const picture = await get(pictureAt, {}, cache);
  assert.equal(picture.status, 200);
  assert.equal(picture.headers.get('Content-Type'), 'image/jpeg');
  assert.equal(
    await picture.text(),
    'https://pictures.test/wide.jpg cut to 1200x630 jpeg'
  );
  const again = await get(pictureAt, {}, cache);
  assert.equal(again.headers.get('X-Levuche-Cache'), 'hit');
  assert.equal(again.headers.get('Content-Type'), 'image/jpeg');
  // The old drawn picture's address goes on to it.
  const old = await get(/picture=(\S+)/.exec(before)![1], {}, cache);
  assert.equal(old.status, 302);
  assert.equal(old.headers.get('Location'), pictureAt);

  // The icon, a square PNG.
  const icon = await get(iconAt, {}, cache);
  assert.equal(icon.status, 200);
  assert.equal(icon.headers.get('Content-Type'), 'image/png');
  assert.equal(icon.headers.get('X-Robots-Tag'), null);
  assert.equal(
    await icon.text(),
    'https://pictures.test/square.png cut to 180x180 png'
  );

  // A picture that can't be read: the drawn card stands in, and an icon
  // that can't be cut is sent on as it is.
  assert.ok(
    await store.setSharingLook(site.id, {
      picture: 'https://pictures.test/broken.jpg',
      barColor: null,
      icon: 'https://pictures.test/broken.png',
    })
  );
  assert.equal(await store.publish(site.id, 'user-1', null), 3);
  const next = await (
    await get('https://own-look.levuche.page/', {}, cache)
  ).text();
  assert.match(next, /bar=none/);
  const brokenAt = /picture=(\S+share-[0-9a-f]{16}\.jpg)/.exec(next)![1];
  assert.notEqual(brokenAt, pictureAt);
  const drawn = await get(brokenAt, {}, cache);
  assert.equal(drawn.headers.get('Content-Type'), 'image/png');
  assert.equal(await drawn.text(), 'picture of own-look');
  const newIcon = /icon=(\S+)/.exec(next)![1];
  const sentOn = await get(newIcon, {}, cache);
  assert.equal(sentOn.status, 302);
  assert.equal(
    sentOn.headers.get('Location'),
    'https://pictures.test/broken.png'
  );
  // The old icon's address goes on to the new one.
  const movedIcon = await get(iconAt, {}, cache);
  assert.equal(movedIcon.status, 302);
  assert.equal(movedIcon.headers.get('Location'), newIcon);

  // Taken away, the site has Levuche's icon and no icon address.
  assert.ok(
    await store.setSharingLook(site.id, {
      picture: null,
      barColor: null,
      icon: null,
    })
  );
  assert.equal(await store.publish(site.id, 'user-1', null), 4);
  const plain = await (
    await get('https://own-look.levuche.page/', {}, cache)
  ).text();
  assert.match(plain, /share-[0-9a-f]{16}\.png bar=none icon=none/);
  assert.equal((await get(newIcon, {}, cache)).status, 404);
});

test('Google’s code is on Home alone, at once, and gone when it’s taken off', async () => {
  const workspaceId = 'ws-google';
  const store = siteStore(env.DB, { workspaceId });
  const site = await store.create('google-me', starterBlocks('google-me'));
  assert.ok(site);
  await pageStore(env.DB, { workspaceId }).add(
    site.id,
    { title: 'Shop', path: 'shop' },
    [{ type: 'section-heading', props: { title: 'Shop' } }]
  );
  assert.equal(await store.publish(site.id, 'user-1', null), 1);
  const cache = memoryCache();
  const at = (path = '') =>
    get(`https://google-me.levuche.page/${path}`, {}, cache);
  const before = await at();
  assert.doesNotMatch(await before.text(), /google=/);

  // No publish: the kept copy and the browser's own are both left behind.
  const code = 'made-up_code-0123456789';
  assert.ok(await store.setSearchConsoleCode(site.id, code));
  const after = await at();
  assert.match(await after.text(), new RegExp(` google=${code}$`));
  assert.notEqual(after.headers.get('ETag'), before.headers.get('ETag'));
  assert.doesNotMatch(await (await at('shop')).text(), /google=/);

  assert.ok(await store.setSearchConsoleCode(site.id, null));
  assert.doesNotMatch(await (await at()).text(), /google=/);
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

test('the badge (#8) shows on live pages and hides at once, in its own copy', async () => {
  const { store, site } = await liveSite('ws-badge-live', 'badge-live');
  const cache = memoryCache();
  const shown = await get('https://badge-live.levuche.page/', {}, cache);
  assert.doesNotMatch(await shown.text(), /nobadge/);

  // No publish needed: the next visit has no badge, from a copy of its own.
  assert.ok(await store.setShowBadge(site.id, false));
  const hidden = await get('https://badge-live.levuche.page/', {}, cache);
  assert.equal(hidden.headers.get('X-Levuche-Cache'), 'miss');
  // "Made with Levuche" goes with it (#659).
  assert.match(await hidden.text(), / nobadge nocredit$/);
  assert.notEqual(hidden.headers.get('ETag'), shown.headers.get('ETag'));

  // Back on, the shown copy is kept still.
  assert.ok(await store.setShowBadge(site.id, true));
  const back = await get('https://badge-live.levuche.page/', {}, cache);
  assert.equal(back.headers.get('X-Levuche-Cache'), 'hit');
  assert.doesNotMatch(await back.text(), /nobadge|nocredit/);
});

test('the owner’s affiliate code rides on the badge at once, in the page’s own copy', async () => {
  const { store, site } = await liveSite('ws-badge-ref', 'badge-ref');
  const cache = memoryCache();
  const plain = await get('https://badge-ref.levuche.page/', {}, cache);
  assert.doesNotMatch(await plain.text(), /ref=/);

  // The owner joined: no publish needed, and every visitor gets the same
  // copy with the code (never one per visitor).
  await setBadgeRefs(env.DB, ['ws-badge-ref'], 'MAYA_K');
  const coded = await get('https://badge-ref.levuche.page/', {}, cache);
  assert.equal(coded.headers.get('X-Levuche-Cache'), 'miss');
  assert.match(await coded.text(), / ref=MAYA_K$/);
  assert.match(coded.headers.get('ETag') ?? '', /-rMAYA_K-/);
  assert.notEqual(coded.headers.get('ETag'), plain.headers.get('ETag'));
  assert.equal(
    coded.headers.get('Cache-Control'),
    'public, max-age=0, must-revalidate'
  );
  const again = await get('https://badge-ref.levuche.page/', {}, cache);
  assert.equal(again.headers.get('X-Levuche-Cache'), 'hit');
  assert.match(await again.text(), / ref=MAYA_K$/);

  // With the badge hidden, neither link shows, so nothing carries it (#659).
  assert.ok(await store.setShowBadge(site.id, false));
  const hidden = await get('https://badge-ref.levuche.page/', {}, cache);
  assert.match(await hidden.text(), / ref=MAYA_K nobadge nocredit$/);
  assert.ok(await store.setShowBadge(site.id, true));

  // They left the program: the plain copy comes back.
  await setBadgeRefs(env.DB, ['ws-badge-ref'], null);
  const left = await get('https://badge-ref.levuche.page/', {}, cache);
  assert.equal(left.headers.get('X-Levuche-Cache'), 'hit');
  assert.equal(left.headers.get('ETag'), plain.headers.get('ETag'));
  assert.doesNotMatch(await left.text(), /ref=/);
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

test('an own domain shows the page while paid and ready, else sends visitors on', async () => {
  const { site } = await liveSite('ws-domain', 'own-domain');
  const domains = domainStore(env.DB, site.id);
  const year = new Date(Date.now() + 86_400_000 * 300).toISOString();
  assert.equal(
    await domains.connect('www.own-example.com', 'c'.repeat(24), year),
    true
  );
  // Another page can't take the same domain.
  const other = await liveSite('ws-domain-2', 'own-domain-2');
  assert.equal(
    await domainStore(env.DB, other.site.id).connect(
      'www.own-example.com',
      'd'.repeat(24),
      year
    ),
    'taken'
  );

  // Not ready yet: the domain sends visitors on, the handle shows the page.
  const early = await get('https://www.own-example.com/about?ref=ig');
  assert.equal(early.status, 302);
  assert.equal(
    early.headers.get('Location'),
    'https://own-domain.levuche.page/about?ref=ig'
  );
  assert.equal((await get('https://own-domain.levuche.page/')).status, 200);

  // Ready and paid: the domain shows the page, the handle sends visitors there.
  await domains.verified();
  await domains.cloudflare({
    id: 'cf1',
    status: 'active',
    sslStatus: 'active',
    problem: null,
  });
  const shown = await get('https://www.own-example.com/');
  assert.equal(shown.status, 200);
  assert.match(await shown.text(), /^page own-domain\//);
  const sent = await get('https://own-domain.levuche.page/?ref=bio');
  assert.equal(sent.status, 301);
  assert.equal(
    sent.headers.get('Location'),
    'https://www.own-example.com/?ref=bio'
  );
  assert.equal(sent.headers.get('Cache-Control'), 'public, max-age=3600');
  // Its sitemap and robots name the domain.
  assert.match(
    await (await get('https://www.own-example.com/robots.txt')).text(),
    /www\.own-example\.com/
  );

  // The year ends: the domain stays and sends visitors to levuche.page.
  await env.DB.prepare(
    `UPDATE site_domains SET paid_until = '2000-01-01T00:00:00.000Z' WHERE site_id = ?1`
  )
    .bind(site.id)
    .run();
  const lapsed = await get('https://www.own-example.com/shop');
  assert.equal(lapsed.status, 302);
  assert.equal(
    lapsed.headers.get('Location'),
    'https://own-domain.levuche.page/shop'
  );
  assert.equal((await get('https://own-domain.levuche.page/')).status, 200);

  // A host nobody connected is no page.
  assert.equal((await get('https://nobody-example.org/')).status, 404);
});

test('production hands a domain it does not know to the dev Worker', async () => {
  const { site } = await liveSite('ws-domain-dev', 'own-domain-prod');
  const year = new Date(Date.now() + 86_400_000 * 300).toISOString();
  await domainStore(env.DB, site.id).connect(
    'www.prod-example.com',
    'e'.repeat(24),
    year
  );
  const handed: string[] = [];
  const prod = {
    ...env,
    DEV_SITES: {
      async fetch(request: Request) {
        handed.push(request.url);
        return new Response('from dev', { status: 200 });
      },
    },
  };
  const at = (url: string) => serve(new Request(url), prod, renderer);
  // Unknown here: dev answers, with the same address and path.
  const dev = await at('https://www.dev-only.example/about?x=1');
  assert.equal(await dev.text(), 'from dev');
  assert.deepEqual(handed, ['https://www.dev-only.example/about?x=1']);
  // Production's own domains and levuche.page never go to dev.
  assert.equal((await at('https://www.prod-example.com/')).status, 302);
  assert.equal((await at('https://own-domain-prod.levuche.page/')).status, 200);
  assert.equal(handed.length, 1);
});

test('the owner’s Privacy policy tells what runs and who gets sign-ups by itself', async () => {
  const { store, site } = await liveSite('ws-told', 'told');
  await writtenPolicy('ws-told', site.id, 'privacy', 'My own words');
  assert.equal(await store.publish(site.id, 'user-1', null), 2);
  await readyDomain(site.id, 'www.told-example.com');
  const cache = memoryCache();
  const read = async () =>
    (await get('https://www.told-example.com/privacy', {}, cache)).text();
  const before = await read();
  assert.match(before, /My own words noindex/);

  // Straight away, though its copy was kept without them.
  await env.DB.prepare(
    `INSERT INTO email_tools (id, site_id, tool, key_sealed, key_end, key_at,
       list_id, made_by, made_at, connected_at)
     VALUES (?2, ?1, 'kit', ?3, 'abcd', ?4, '101', 'u1', ?4, ?4)`
  )
    .bind(site.id, crypto.randomUUID(), 's'.repeat(60), '2026-12-30T00:00:00Z')
    .run();
  assert.match(
    await read(),
    /My own words\s+## Where newsletter sign-ups go\s+[^#]*Kit Inc\./
  );
  await pageTools(env.DB, site.id).save('clarity', 'ab12cd34ef', 'u1');
  assert.match(
    await read(),
    /Kit Inc\.[^#]*## Cookies and tools on this page[^#]*### Microsoft Clarity/
  );
  // Gone again with them, and never in the kept version.
  await pageTools(env.DB, site.id).remove('clarity', 'u1');
  await env.DB.prepare('DELETE FROM email_tools WHERE site_id = ?1')
    .bind(site.id)
    .run();
  assert.equal(await read(), before);
});

/** Connects `hostname` to a site, ready and paid for most of a year. */
async function readyDomain(siteId: string, hostname: string) {
  const domains = domainStore(env.DB, siteId);
  const year = new Date(Date.now() + 86_400_000 * 300).toISOString();
  assert.equal(await domains.connect(hostname, 'f'.repeat(24), year), true);
  await domains.verified();
  await domains.cloudflare({
    id: `cf-${hostname}`,
    status: 'active',
    sslStatus: 'active',
    problem: null,
  });
}

test('tools run on the own domain only, and stop at once', async () => {
  const { site } = await liveSite('ws-tools', 'with-tools');
  await readyDomain(site.id, 'www.tools-example.com');
  const at = (url: string, init = {}) =>
    serve(new Request(url, init), env, {
      ...renderer,
      page: async (view) =>
        `<!DOCTYPE html><html lang="en"><body>${await renderer.page(view)}</body></html>`,
      policy: async ({ policy }) =>
        `<!DOCTYPE html><html lang="en"><body>${policy.title}: ${policy.body}</body></html>`,
    });
  const page = 'https://www.tools-example.com/';
  const plain = await at(page);
  const before = await plain.text();
  assert.doesNotMatch(plain.headers.get('Content-Security-Policy')!, /script/);
  assert.equal((await at(`${page}levuche/tools.js`)).status, 404);
  assert.equal((await at(`${page}levuche/cookies`)).status, 404);

  const tools = pageTools(env.DB, site.id);
  assert.equal(
    await tools.save('google-analytics', 'G-AB12CD34EF', 'u1'),
    'added'
  );
  const shown = await at(page);
  const html = await shown.text();
  assert.match(html, /id="lv-ask"/);
  assert.match(
    shown.headers.get('Content-Security-Policy')!,
    /script-src https:\/\/www\.tools-example\.com\/levuche\/tools\.js https:\/\/www\.googletagmanager\.com\/gtag\//
  );
  // A browser's copy from before isn't good any more, and a 304 carries the
  // same policy as the page.
  assert.notEqual(shown.headers.get('ETag'), plain.headers.get('ETag'));
  const same = await at(page, {
    headers: { 'If-None-Match': shown.headers.get('ETag')! },
  });
  assert.equal(same.status, 304);
  assert.equal(
    same.headers.get('Content-Security-Policy'),
    shown.headers.get('Content-Security-Policy')
  );
  const script = await at(`${page}levuche/tools.js`);
  assert.equal(script.status, 200);
  assert.match(script.headers.get('Content-Type')!, /^text\/javascript/);
  const about = await at(`${page}levuche/cookies`);
  assert.equal(about.status, 200);
  const words = await about.text();
  assert.match(words, /Google Analytics/);
  assert.match(words, /"manage":true/);
  assert.match(about.headers.get('X-Robots-Tag')!, /noindex/);

  // The team stops it, then starts it; the owner turns it off.
  const stops = toolStops(env.DB);
  await stops.stop('tool:google-analytics', 'a test', 'staff');
  assert.equal(await (await at(page)).text(), before);
  assert.equal((await at(`${page}levuche/tools.js`)).status, 404);
  assert.equal(await stops.start('tool:google-analytics'), true);
  assert.match(await (await at(page)).text(), /id="lv-ask"/);
  assert.equal(await tools.turn('google-analytics', false, 'u1'), true);
  assert.equal(await (await at(page)).text(), before);

  // An ID changed while it's off stays off.
  assert.equal(
    await tools.save('google-analytics', 'G-ZZ12CD34EF', 'u1'),
    'changed'
  );
  assert.equal(await (await at(page)).text(), before);

  // A page shows, without tools, when they can't be read.
  await tools.turn('google-analytics', true, 'u1');
  const missing = {
    ...env,
    DB: {
      prepare(sql: string) {
        if (sql.includes('FROM page_tools'))
          throw new Error('D1_ERROR: no such table: page_tools');
        return env.DB.prepare(sql);
      },
      batch: env.DB.batch.bind(env.DB),
    } as unknown as D1Database,
  };
  assert.equal((await serve(new Request(page), missing, renderer)).status, 200);

  // Never at the levuche.page address, even when the domain's year ends.
  await env.DB.prepare(
    `UPDATE site_domains SET paid_until = '2000-01-01T00:00:00.000Z' WHERE site_id = ?1`
  )
    .bind(site.id)
    .run();
  const handle = await at('https://with-tools.levuche.page/');
  assert.equal(handle.status, 200);
  assert.doesNotMatch(await handle.text(), /lv-ask|tools\.js/);
  assert.doesNotMatch(handle.headers.get('Content-Security-Policy')!, /script/);
});

test('a test link runs a page’s tools on its draft, for whoever has it', async () => {
  // Never bought or published: that's who it's for.
  const { site } = await draftSite('ws-try', 'try-tools');
  const tools = pageTools(env.DB, site.id);
  await tools.save('google-analytics', 'G-AB12CD34EF', 'u1');
  await tools.save('crisp', '1a2b3c4d-1234-4abc-9def-1234567890ab', 'u1');
  const { code } = await tools.makeTest('u1');
  const home = 'https://try-tools.levuche.page/';
  const at = (url: string, cookie = '', method = 'GET') =>
    serve(
      new Request(url, { method, headers: cookie ? { Cookie: cookie } : {} }),
      env,
      {
        ...renderer,
        page: async (view) =>
          `<!DOCTYPE html><html lang="en"><body>${await renderer.page(view)}</body></html>`,
        policy: async ({ policy }) =>
          `<!DOCTYPE html><html lang="en"><body><h1>${policy.title}</h1>${policy.body}</body></html>`,
      }
    );
  assert.equal((await at(home)).status, 404);

  // The code leaves the address before any tool can read it.
  const first = await at(`${home}?utm_source=ig&try-tools=${code}`);
  assert.equal(first.status, 303);
  assert.equal(first.headers.get('Location'), `${home}?utm_source=ig`);
  const set = first.headers.get('Set-Cookie')!;
  assert.match(set, /HttpOnly/);
  assert.match(set, /Secure/);
  const cookie = set.split(';')[0];

  const shown = await at(home, cookie);
  assert.equal(shown.status, 200);
  const html = await shown.text();
  assert.match(html, /Test page for your tools/);
  assert.match(html, /id="lv-ask"/);
  assert.match(html, /id="lv-chat"/);
  assert.doesNotMatch(html, new RegExp(code));
  const policy = shown.headers.get('Content-Security-Policy')!;
  assert.match(policy, /form-action 'none'/);
  assert.match(
    policy,
    /script-src https:\/\/try-tools\.levuche\.page\/levuche\/tools\.js/
  );
  assert.equal(shown.headers.get('Cache-Control'), 'no-store');
  assert.match(shown.headers.get('X-Robots-Tag')!, /noindex/);
  assert.equal((await at(`${home}levuche/tools.js`, cookie)).status, 200);
  assert.match(
    await (await at(`${home}levuche/cookies`, cookie)).text(),
    /Google Analytics/
  );

  // Nobody else's page, no tool the team stopped, nothing once it's left.
  const other = await draftSite('ws-try-2', 'try-other');
  assert.ok(other);
  assert.equal(
    (await at(`https://try-other.levuche.page/?try-tools=${code}`)).status,
    410
  );
  const stops = toolStops(env.DB);
  await stops.stop(`site:${site.id}`, 'a test', 'staff');
  assert.match(await (await at(home, cookie)).text(), /No tool is on/);
  await stops.start(`site:${site.id}`);
  const left = await at(`${home}?try-tools=end`, cookie);
  assert.equal(left.status, 303);
  assert.match(left.headers.get('Set-Cookie')!, /Max-Age=0/);

  // A new link ends the one before; stopping it ends both.
  const next = await tools.makeTest('u1');
  const gone = await at(home, cookie);
  assert.equal(gone.status, 410);
  assert.match(gone.headers.get('Set-Cookie')!, /Max-Age=0/);
  assert.equal((await at(`${home}?try-tools=${next.code}`)).status, 303);
  await tools.endTest();
  assert.equal((await at(`${home}?try-tools=${next.code}`)).status, 410);
  assert.equal((await at(home)).status, 404);
});

test('a test link ends after a day', async () => {
  const { site } = await draftSite('ws-try-day', 'try-day');
  const tools = pageTools(env.DB, site.id);
  const { code } = await tools.makeTest('u1', new Date(Date.now() - 864e5));
  assert.equal(await tools.test(), null);
  assert.equal(
    (await get(`https://try-day.levuche.page/?try-tools=${code}`)).status,
    410
  );
});

test('an own domain is looked up once, and its last copy answers while the database is out of reach', async () => {
  const { site } = await liveSite('ws-domain-once', 'own-once');
  await readyDomain(site.id, 'www.once-example.com');
  const cache = memoryCache();
  const work: Promise<unknown>[] = [];
  let lookups = 0;
  const handed: string[] = [];
  // As production is set up: a host it doesn't know goes to dev.
  const prod = {
    ...env,
    DB: {
      prepare(sql: string) {
        if (sql.includes('WHERE d.hostname = ?1')) lookups += 1;
        return env.DB.prepare(sql);
      },
      batch: env.DB.batch.bind(env.DB),
    } as unknown as D1Database,
    DEV_SITES: {
      async fetch(request: Request) {
        handed.push(request.url);
        return new Response('from dev');
      },
    },
  };
  const at = (url: string, over: Partial<SitesEnv> = {}, init = {}) =>
    serve(
      new Request(url, init),
      { ...prod, ...over },
      renderer,
      cache,
      (one) => work.push(one)
    );
  const first = await at('https://www.once-example.com/');
  assert.equal(first.status, 200);
  const page = await first.text();
  assert.match(page, /^page own-once\//);
  assert.equal(lookups, 1);
  await Promise.all(work);

  const down = {
    DB: {
      prepare() {
        throw new Error('D1 is down');
      },
    } as unknown as D1Database,
  };
  const fallback = await at('https://www.once-example.com/?ref=bio', down);
  assert.equal(fallback.status, 200);
  assert.equal(fallback.headers.get('X-Levuche-Cache'), 'fallback');
  assert.equal(fallback.headers.get('Cache-Control'), 'no-store');
  assert.equal(await fallback.text(), page);
  // Another domain gets no other page's copy, a form is never taken, and
  // nobody is handed to dev: the error reaches the Worker as before.
  await assert.rejects(
    at('https://www.other-example.com/', down),
    /D1 is down/
  );
  await assert.rejects(
    at('https://www.once-example.com/?form=f1', down, { method: 'POST' }),
    /D1 is down/
  );
  assert.deepEqual(handed, []);
  // A link's ping is still answered 204, never an error.
  const ping = await at('https://www.once-example.com/_c/1/links.0', down, {
    method: 'POST',
    body: 'PING',
  });
  assert.equal(ping.status, 204);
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

  const visit = (init: RequestInit) =>
    served(
      new Request('https://goes-places.levuche.page/go/spring', init),
      env,
      renderer
    );
  const response = await visit(phone);
  assert.equal(response.status, 302);
  assert.equal(
    response.headers.get('Location'),
    'https://shop.example.com/sale?size=m&utm_source=instagram&utm_medium=bio'
  );
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.equal(response.headers.get('X-Robots-Tag'), 'noindex');

  // A link preview's robot and a HEAD go on too, but aren't counted.
  await visit({ headers: { 'User-Agent': 'facebookexternalhit/1.1' } });
  await visit({ ...phone, method: 'HEAD' });
  assert.equal((await links.list(site.id))[0]?.clicks, 1);

  // A name with no link, or a deeper address, is the page's not-found.
  for (const path of ['go/autumn', 'go/spring/more', 'go'])
    assert.equal(
      (await get(`https://goes-places.levuche.page/${path}`)).status,
      404,
      path
    );

  // On the dev host the handle comes first.
  const dev = await served(
    new Request('https://sites-dev.levuche.com/goes-places/go/spring', phone),
    { ...env, SITES_PATH_HOST: 'sites-dev.levuche.com' },
    renderer
  );
  assert.equal(dev.status, 302);

  // Taken down, the link stops with the page.
  await store.setOffline(site.id, true);
  const off = await visit(phone);
  assert.equal(off.status, 404);
  assert.equal(await off.text(), 'missing offline');
  assert.equal((await links.list(site.id))[0]?.clicks, 2);
});

test('a short link sends the visitor on before its count is written, and when that fails (#30)', async () => {
  const { site } = await liveSite('ws-go-wait', 'goes-at-once');
  const links = shortLinkStore(env.DB, { workspaceId: 'ws-go-wait' });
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
  );
  // A database whose count waits until it's let go, then does as told.
  let write: (ok: boolean) => void = () => undefined;
  const slow = {
    ...env,
    DB: {
      prepare(sql: string) {
        if (!sql.includes('UPDATE short_links')) return env.DB.prepare(sql);
        return {
          bind: (...values: unknown[]) => ({
            run: () =>
              new Promise((done, fail) => {
                write = (ok) =>
                  ok
                    ? done(
                        env.DB.prepare(sql)
                          .bind(...values)
                          .run()
                      )
                    : fail(new Error('D1 is down'));
              }),
          }),
        };
      },
      batch: env.DB.batch.bind(env.DB),
    } as unknown as D1Database,
  };
  for (const [ok, clicks] of [
    [true, 1],
    [false, 1],
  ] as const) {
    const work: Promise<unknown>[] = [];
    // Answered while the count still waits.
    const response = await serve(
      new Request('https://goes-at-once.levuche.page/go/spring', {
        headers: { 'User-Agent': 'Mozilla/5.0 (iPhone) Mobile/15E148' },
      }),
      slow,
      renderer,
      undefined,
      (one) => work.push(one)
    );
    assert.equal(response.status, 302);
    assert.equal(work.length, 1);
    write(ok);
    await Promise.all(work);
    assert.equal((await links.list(site.id))[0]?.clicks, clicks);
  }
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
const INSTAGRAM =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 357.0.0.25.101 (iPhone15,3; iOS 18_1; en_US; en; scale=3.00; 1290x2796; 653462011)';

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
      blobs: [
        'view',
        '/',
        'NL',
        'phone',
        'www.instagram.com',
        'x',
        '',
        '',
        '',
        '',
        '',
        // utm_source=x is X (Twitter), whatever the referrer.
        'x',
        '',
        '',
        '',
        '',
        '',
        '',
        'get',
        '2',
      ],
      doubles: [1, 0],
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
    stats.points.slice(1).map((point) => point.blobs?.slice(0, 5)),
    [
      ['view', '/', 'XX', 'desktop', ''],
      ['view', '/', 'DE', 'desktop', ''],
      ['view', '/', 'NL', 'desktop', ''],
    ]
  );
  assert.ok(
    stats.points.slice(1).every((point) => point.blobs?.[11] === 'direct')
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
    served(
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
        '',
        '',
        '',
        '',
        '',
        '',
        'internal',
        '',
        'spring',
        '',
        'shop.example.com',
        '/sale',
        'spring',
        'redirect',
        '2',
      ],
      doubles: [1, 0],
    },
  ]);
  assert.equal((await links.list(site.id))[0]?.clicks, 1);
});

test('a short link click that can’t be saved is logged and counted for the team, and the visitor still goes on (#1506)', async () => {
  const { site } = await liveSite('ws-go-missed', 'busy-day');
  const links = shortLinkStore(env.DB, { workspaceId: 'ws-go-missed' });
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
  const busy = new Proxy(env.DB, {
    get(target, key) {
      if (key === 'prepare')
        return (sql: string) => {
          if (sql.startsWith('UPDATE short_links SET clicks'))
            throw new Error('D1_ERROR: D1 DB is overloaded');
          return target.prepare(sql);
        };
      const value = Reflect.get(target, key);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  const logged: string[] = [];
  const error = console.error;
  console.error = (...parts: unknown[]) => void logged.push(parts.join(' '));
  try {
    const response = await served(
      visitor(
        'https://busy-day.levuche.page/go/spring?ref=secret-tag',
        { headers: { 'User-Agent': 'Mozilla/5.0 (iPhone) Mobile' } },
        'US'
      ),
      { ...env, DB: busy, PAGE_STATS: stats },
      renderer
    );
    assert.equal(response.status, 302);
  } finally {
    console.error = error;
  }
  assert.equal(logged.length, 1);
  assert.match(
    logged[0],
    new RegExp(`site ${site.id}, link spring .*overloaded`)
  );
  assert.doesNotMatch(logged[0], /secret-tag|iPhone|US\b/);
  assert.deepEqual(
    stats.points.filter((one) => one.indexes?.[0] !== site.id),
    [{ indexes: ['missed-click'], blobs: ['missed-click'], doubles: [0, 0] }]
  );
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

test('a view says where it came from: tags, app, click id, channel (#456)', async () => {
  const { site } = await liveSite('ws-stats-v2', 'sources-v2');
  const stats = statsDataset();
  const withStats = { ...env, PAGE_STATS: stats };
  const cache = memoryCache();
  const response = await serve(
    visitor(
      'https://sources-v2.levuche.page/?UTM_Source=IG&utm_medium=bio&fbclid=IwAR0xyz',
      {
        headers: {
          'User-Agent': INSTAGRAM,
          Referer: 'https://l.instagram.com/',
        },
      },
      'GB'
    ),
    withStats,
    renderer,
    cache
  );
  assert.equal(response.status, 200);
  assert.deepEqual(stats.points, [
    {
      indexes: [site.id],
      blobs: [
        'view',
        '/',
        'GB',
        'phone',
        'l.instagram.com',
        'ig',
        'bio',
        '',
        '',
        '',
        'instagram',
        'instagram',
        'meta',
        '',
        '',
        '',
        '',
        '',
        'get',
        '2',
      ],
      doubles: [1, 0],
    },
  ]);
  assert.ok(!JSON.stringify(stats.points).includes('IwAR0xyz'));

  // Tags don't split the cache: the same copy serves an untagged visit.
  const again = await serve(
    visitor('https://sources-v2.levuche.page/', {
      headers: { 'User-Agent': INSTAGRAM },
    }),
    withStats,
    renderer,
    cache
  );
  assert.equal(again.headers.get('X-Levuche-Cache'), 'hit');

  // An email or an id in a tag is never kept.
  await serve(
    visitor('https://sources-v2.levuche.page/?utm_content=maya@example.com', {
      headers: { 'User-Agent': IPHONE },
    }),
    withStats,
    renderer,
    cache
  );
  assert.equal(stats.points.at(-1)?.blobs?.[8], '(id)');
  assert.ok(!JSON.stringify(stats.points).includes('maya@example.com'));

  // The creator's own visit from the app is marked self.
  await serve(
    visitor('https://sources-v2.levuche.page/?lv=self', {
      headers: { 'User-Agent': IPHONE, Referer: 'https://app.levuche.com/' },
    }),
    withStats,
    renderer,
    cache
  );
  assert.equal(stats.points.at(-1)?.blobs?.[11], 'self');
});

test('prefetches, scripts and opted-out visitors write no point, and get the same page', async () => {
  await liveSite('ws-stats-filter', 'filtered-v2');
  const stats = statsDataset();
  const withStats = { ...env, PAGE_STATS: stats };
  const page = (headers: Record<string, string>) =>
    serve(
      visitor('https://filtered-v2.levuche.page/?utm_source=ig', { headers }),
      withStats,
      renderer
    );
  assert.equal((await page({ 'User-Agent': INSTAGRAM })).status, 200);
  assert.equal(stats.points.length, 1);
  const filtered: Record<string, string>[] = [
    { 'User-Agent': INSTAGRAM, 'Sec-Purpose': 'prefetch' },
    { 'User-Agent': INSTAGRAM, 'Sec-Purpose': 'prefetch;prerender' },
    { 'User-Agent': IPHONE, Purpose: 'prefetch' },
    { 'User-Agent': IPHONE, 'X-Purpose': 'preview' },
    { 'User-Agent': 'curl/8.7.1' },
    { 'User-Agent': 'python-requests/2.32.3' },
    { 'User-Agent': INSTAGRAM, 'Sec-GPC': '1' },
    { 'User-Agent': INSTAGRAM, DNT: '1' },
  ];
  for (const headers of filtered) {
    const response = await page(headers);
    assert.equal(response.status, 200, JSON.stringify(headers));
    assert.match(await response.text(), /^page filtered-v2\//);
  }
  assert.equal(stats.points.length, 1);
  // DNT: 0 is no opt-out.
  await page({ 'User-Agent': IPHONE, DNT: '0' });
  assert.equal(stats.points.length, 2);
});

test('a short link says where its click came from, and a QR scan is told apart (#458)', async () => {
  const { site } = await liveSite('ws-stats-qr', 'qr-here');
  const links = shortLinkStore(env.DB, { workspaceId: 'ws-stats-qr' });
  assert.ok(
    await links.create(
      site.id,
      {
        name: 'spring',
        target: 'https://shop.example.com/sale?id=9',
        source: 'levuche',
        medium: 'bio',
        campaign: 'spring',
      },
      'user-1'
    )
  );
  const stats = statsDataset();
  const withStats = { ...env, PAGE_STATS: stats };
  const go = (query: string, headers: Record<string, string>) =>
    served(
      visitor(`https://qr-here.levuche.page/go/spring${query}`, { headers }),
      withStats,
      renderer
    );

  // A scan: on to the target with the link's tags, and no lv.
  const scan = await go('?lv=qr', { 'User-Agent': IPHONE });
  assert.equal(scan.status, 302);
  const target = new URL(scan.headers.get('Location')!);
  assert.equal(target.searchParams.get('lv'), null);
  assert.equal(target.searchParams.get('utm_source'), 'levuche');
  assert.equal(target.searchParams.get('utm_campaign'), 'spring');
  assert.equal(stats.points.at(-1)?.blobs?.[11], 'qr');
  assert.equal(stats.points.at(-1)?.blobs?.[16], '/sale');
  assert.ok(!JSON.stringify(stats.points).includes('id=9'));

  // From TikTok.
  await go('', { 'User-Agent': IPHONE, Referer: 'https://www.tiktok.com/' });
  assert.equal(stats.points.at(-1)?.blobs?.[11], 'tiktok');

  // An old QR code (no lv) still works, as a direct visit.
  assert.equal((await go('', { 'User-Agent': IPHONE })).status, 302);
  assert.equal(stats.points.at(-1)?.blobs?.[11], 'direct');
  assert.equal(stats.points.length, 3);

  // Opted out: still sent on and in the total, but no point (D5).
  const optOut = await go('', { 'User-Agent': IPHONE, 'Sec-GPC': '1' });
  assert.equal(optOut.status, 302);
  assert.equal(stats.points.length, 3);
  assert.equal((await links.list(site.id))[0]?.clicks, 4);

  // A prefetch of the short link is neither.
  await go('', { 'User-Agent': IPHONE, 'Sec-Purpose': 'prefetch' });
  assert.equal(stats.points.length, 3);
  assert.equal((await links.list(site.id))[0]?.clicks, 4);
});

/** A renderer that draws each block as a section with one link, and a footer. */
const linking: Renderer & { drawn: number } = {
  ...renderer,
  drawn: 0,
  page({ page, site }) {
    linking.drawn += 1;
    return `<main>${page.blocks
      .map(
        (block) =>
          `<div data-page-block="${block.id}"><a href="https://shop.example/${block.id}?q=1">Go ${block.type}</a></div>`
      )
      .join(
        ''
      )}</main><div data-page-footer=""><a href="${site.base}/privacy">Privacy</a></div>`;
  },
};

test('a drawn page has a ping on each section’s links, and the CSP lets it go home (#457)', async () => {
  const { store, site } = await liveSite('ws-pings', 'pings-here');
  const blocks = (await store.get(site.id))!;
  const cache = memoryCache();
  const response = await serve(
    visitor('https://pings-here.levuche.page/', {
      headers: { 'User-Agent': IPHONE },
    }),
    env,
    linking,
    cache
  );
  const html = await response.text();
  const pings = [...html.matchAll(/ping="([^"]*)"/g)].map((m) => m[1]);
  assert.ok(pings.length >= 2);
  assert.ok(
    pings.every((one) => /^\/_c\/1\/[\w-]+\.\d+$|^\/_c\/1\/footer\./.test(one))
  );
  assert.ok(pings.includes('/_c/1/footer.policy.privacy'));
  assert.ok(blocks);

  const csp = response.headers.get('Content-Security-Policy') ?? '';
  assert.match(csp, /connect-src 'self'/);
  assert.match(csp, /default-src 'none'/);
  assert.doesNotMatch(csp, /script-src/);
  assert.equal(response.headers.get('Set-Cookie'), null);
});

test('a ping is counted once, with the link’s fields, and always answered 204', async () => {
  const { site } = await liveSite('ws-ping-count', 'press-here');
  const stats = statsDataset();
  const withStats = { ...env, PAGE_STATS: stats };
  const cache = memoryCache();
  const home = 'https://press-here.levuche.page/';
  // Draw the page once, so the link table is kept beside it.
  const html = await (
    await serve(
      visitor(home, { headers: { 'User-Agent': IPHONE } }),
      withStats,
      linking,
      cache
    )
  ).text();
  const first = /ping="([^"]*)"/.exec(html)![1];
  const key = first.split('/').at(-1)!;
  stats.points.length = 0;

  const ping = (
    path: string,
    init: {
      method?: string;
      body?: string;
      headers?: Record<string, string>;
    } = {},
    country = 'GB',
    over: Partial<SitesEnv> = {}
  ) =>
    serve(
      visitor(
        `https://press-here.levuche.page${path}`,
        {
          method: init.method ?? 'POST',
          body: init.method === 'GET' ? undefined : (init.body ?? 'PING'),
          headers: {
            'User-Agent': IPHONE,
            'Ping-From': home,
            'Ping-To': 'https://shop.example/x',
            ...init.headers,
          },
        },
        country
      ),
      { ...withStats, ...over },
      linking,
      cache
    );

  const good = await ping(first);
  assert.equal(good.status, 204);
  assert.equal(good.headers.get('Cache-Control'), 'no-store');
  assert.equal(stats.points.length, 1);
  const blobs = stats.points[0].blobs!;
  assert.deepEqual(stats.points[0].indexes, [site.id]);
  assert.equal(blobs[0], 'link');
  assert.equal(blobs[1], '/');
  assert.equal(blobs[2], 'GB');
  assert.equal(blobs[3], 'phone');
  assert.equal(blobs[13], key);
  assert.equal(blobs[15], 'shop.example');
  assert.equal(blobs[16], `/${key.split('.')[0]}`);
  assert.match(blobs[17], /^Go /);
  assert.equal(blobs[18], 'ping');
  assert.equal(blobs[19], '2');
  assert.deepEqual(stats.points[0].doubles, [1, 0]);
  assert.ok(!JSON.stringify(stats.points).includes('q=1'));

  // Nothing counted, and still 204, for each of these.
  const nothing: [string, Parameters<typeof ping>][] = [
    ['wrong body', [first, { body: 'HELLO' }]],
    ['no Ping-From', [first, { headers: { 'Ping-From': '' } }]],
    [
      'another host',
      [first, { headers: { 'Ping-From': 'https://evil.example/' } }],
    ],
    [
      'another Levuche page',
      [first, { headers: { 'Ping-From': 'https://other.levuche.page/' } }],
    ],
    ['unknown key', ['/_c/1/nothing.9']],
    ['a key that isn’t one', ['/_c/1/bad']],
    ['a version not published', ['/_c/9/' + key]],
    [
      'a robot',
      [
        first,
        {
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Googlebot/2.1)' },
        },
      ],
    ],
    ['a prefetch', [first, { headers: { 'Sec-Purpose': 'prefetch' } }]],
    ['a script', [first, { headers: { 'User-Agent': 'curl/8.7.1' } }]],
    ['GPC', [first, { headers: { 'Sec-GPC': '1' } }]],
    ['DNT', [first, { headers: { DNT: '1' } }]],
    ['pings off for DE', [first, {}, 'DE', { STATS_PING_OFF: 'DE, AT' }]],
  ];
  for (const [why, args] of nothing) {
    const answer = await ping(...args);
    assert.equal(answer.status, 204, why);
    assert.equal(stats.points.length, 1, why);
  }
  // A GET of a ping address is no ping: it's a page the site doesn't have.
  const get = await ping(first, { method: 'GET', body: undefined });
  assert.notEqual(get.status, 200);
  assert.equal(stats.points.length, 1);

  // A data centre with no table draws it, then counts.
  const drawnBefore = linking.drawn;
  const fresh = await serve(
    visitor(`https://press-here.levuche.page${first}`, {
      method: 'POST',
      body: 'PING',
      headers: { 'User-Agent': IPHONE, 'Ping-From': home },
    }),
    withStats,
    linking,
    memoryCache()
  );
  assert.equal(fresh.status, 204);
  assert.equal(linking.drawn, drawnBefore + 1);
  assert.equal(stats.points.length, 2);
});

test('a ping on an own domain counts for the page it shows, and only while it shows it', async () => {
  const { store, site } = await liveSite('ws-ping-own', 'press-own');
  await readyDomain(site.id, 'www.press-example.com');
  const other = await liveSite('ws-ping-own-2', 'press-other');
  await readyDomain(other.site.id, 'www.press-other.com');
  const stats = statsDataset();
  const withStats = { ...env, PAGE_STATS: stats };
  const cache = memoryCache();
  const home = 'https://www.press-example.com/';
  const html = await (
    await serve(
      visitor(home, { headers: { 'User-Agent': IPHONE } }),
      withStats,
      linking,
      cache
    )
  ).text();
  const first = /ping="([^"]*)"/.exec(html)![1];
  assert.match(first, /^\/_c\/1\//);
  stats.points.length = 0;
  const ping = (at: string, from: string) =>
    serve(
      visitor(new URL(first, at).href, {
        method: 'POST',
        body: 'PING',
        headers: { 'User-Agent': IPHONE, 'Ping-From': from },
      }),
      withStats,
      linking,
      cache
    );

  assert.equal((await ping(home, home)).status, 204);
  assert.equal(stats.points.length, 1);
  assert.deepEqual(stats.points[0].indexes, [site.id]);
  assert.equal(stats.points[0].blobs![1], '/');
  assert.equal(stats.points[0].blobs![13], first.split('/').at(-1));

  // From any other address, even one of Levuche's or another own domain,
  // to another page's domain, or at a host nobody connected: nothing.
  for (const [at, from] of [
    [home, 'https://evil.example/'],
    [home, 'https://press-own.levuche.page/'],
    [home, 'https://www.press-other.com/'],
    ['https://press-own.levuche.page/', home],
    ['https://www.press-other.com/', 'https://www.press-other.com/'],
    ['https://nobody-example.org/', 'https://nobody-example.org/'],
  ]) {
    assert.equal((await ping(at, from)).status, 204, `${at} from ${from}`);
    assert.equal(stats.points.length, 1, `${at} from ${from}`);
  }

  // The year ends, or the page is taken offline: the domain shows nothing.
  await env.DB.prepare(
    `UPDATE site_domains SET paid_until = '2000-01-01T00:00:00.000Z' WHERE site_id = ?1`
  )
    .bind(site.id)
    .run();
  await ping(home, home);
  assert.equal(stats.points.length, 1);
  await env.DB.prepare(
    `UPDATE site_domains SET paid_until = '2999-01-01T00:00:00.000Z' WHERE site_id = ?1`
  )
    .bind(site.id)
    .run();
  await ping(home, home);
  assert.equal(stats.points.length, 2);
  await store.setOffline(site.id, true);
  await ping(home, home);
  assert.equal(stats.points.length, 2);
});

test('a page taken offline counts no ping', async () => {
  const { store, site } = await liveSite('ws-ping-off', 'press-off');
  const stats = statsDataset();
  await store.setOffline(site.id, true);
  const answer = await serve(
    visitor('https://press-off.levuche.page/_c/1/links.0', {
      method: 'POST',
      body: 'PING',
      headers: {
        'User-Agent': IPHONE,
        'Ping-From': 'https://press-off.levuche.page/',
      },
    }),
    { ...env, PAGE_STATS: stats },
    linking
  );
  assert.equal(answer.status, 204);
  assert.equal(stats.points.length, 0);
});

test('a visitor from a country with pings off gets a page with none, kept apart (D9)', async () => {
  await liveSite('ws-ping-country', 'no-pings-de');
  const cache = memoryCache();
  const withVar = { ...env, STATS_PING_OFF: 'DE' };
  const at = (country: string) =>
    serve(
      visitor(
        'https://no-pings-de.levuche.page/',
        { headers: { 'User-Agent': IPHONE } },
        country
      ),
      withVar,
      linking,
      cache
    );
  const de = await at('DE');
  assert.doesNotMatch(await de.text(), /ping=/);
  const gb = await at('GB');
  assert.match(await gb.text(), /ping=/);
  // Each from its own copy, both kept.
  assert.equal((await at('DE')).headers.get('X-Levuche-Cache'), 'hit');
  const again = await at('DE');
  assert.doesNotMatch(await again.text(), /ping=/);
  assert.notEqual(de.headers.get('ETag'), gb.headers.get('ETag'));
});

const toLevuche: Renderer & { drawn: number } = {
  ...renderer,
  drawn: 0,
  page({ page }) {
    toLevuche.drawn += 1;
    return `<main>${page.blocks
      .map(
        (block) =>
          `<div data-page-block="${block.id}"><a href="https://app.levuche.com/new?look=fresh">Make yours</a><a href="https://shop.example/${block.id}">Shop</a></div>`
      )
      .join('')}</main>`;
  },
};

test('an ad’s tags ride on to Levuche’s links on Levuche’s own listed pages only (app#269)', async () => {
  await liveSite('ws-ad-tags', 'xmas-ads');
  await liveSite('ws-ad-tags-other', 'not-listed');
  const cache = memoryCache();
  const listed = { ...env, AD_TAGS_SITES: 'xmas-ads' };
  const at = (url: string, headers: Record<string, string> = {}) =>
    serve(
      visitor(url, { headers: { 'User-Agent': IPHONE, ...headers } }),
      listed,
      toLevuche,
      cache
    );

  // A plain visit is the kept page, untouched.
  const plain = await at('https://xmas-ads.levuche.page/');
  assert.doesNotMatch(await plain.text(), /fbclid|utm_/);
  const etag = plain.headers.get('ETag');
  assert.ok(etag);

  // A visit from an ad gets its tags on the app link, from the kept copy,
  // never kept itself and never answered with a 304.
  const ad = await at(
    'https://xmas-ads.levuche.page/?utm_source=facebook&utm_campaign=christmas26&fbclid=IwAR0abc',
    { 'If-None-Match': etag! }
  );
  assert.equal(ad.status, 200);
  assert.equal(ad.headers.get('X-Levuche-Cache'), 'hit');
  assert.equal(ad.headers.get('Cache-Control'), 'private, no-store');
  assert.equal(ad.headers.get('ETag'), null);
  const adHtml = await ad.text();
  assert.ok(
    adHtml.includes(
      'href="https://app.levuche.com/new?look=fresh&amp;utm_source=facebook&amp;utm_campaign=christmas26&amp;fbclid=IwAR0abc&amp;utm_content=home"'
    ),
    adHtml
  );
  assert.doesNotMatch(adHtml, /shop\.example[^"]*(fbclid|utm_)/);

  // The kept copy stays clean for the next visitor.
  const later = await at('https://xmas-ads.levuche.page/');
  assert.doesNotMatch(await later.text(), /fbclid|utm_/);

  // A site that isn't listed never carries anything.
  const other = await serve(
    visitor(
      'https://not-listed.levuche.page/?fbclid=IwAR0abc&utm_source=facebook',
      { headers: { 'User-Agent': IPHONE } }
    ),
    listed,
    toLevuche,
    cache
  );
  assert.doesNotMatch(await other.text(), /fbclid|utm_/);
  assert.ok(other.headers.get('ETag'));
});

/** A live site whose home page has a form section, and that section's id. */
async function formSite(
  handle: string,
  props: Record<string, unknown>,
  type = 'form-section'
) {
  const store = siteStore(env.DB, { workspaceId: `ws-${handle}` });
  const site = await store.create(handle, [
    ...starterBlocks(handle),
    { type, props },
  ]);
  assert.ok(site);
  assert.equal(await store.publish(site.id, 'user-1', null), 1);
  const row = await env.DB.prepare(
    `SELECT b.id FROM blocks b JOIN pages p ON p.id = b.page_id
     WHERE p.site_id = ?1 AND b.type = ?2`
  )
    .bind(site.id, type)
    .first<{ id: string }>();
  assert.ok(row);
  return { siteId: site.id, blockId: row.id };
}

const QUESTIONS = {
  title: 'Book a call',
  fields: [
    { label: 'Your name', required: true, key: 'name' },
    { label: 'Email', type: 'email', required: true, key: 'email' },
    {
      label: 'What do you need?',
      type: 'choice',
      options: [{ label: 'A website' }, { label: 'A shop' }],
    },
  ],
};

const send = (
  url: string,
  fields: Record<string, string | string[]>,
  headers: Record<string, string> = {},
  later?: (work: Promise<unknown>) => void
) => {
  const body = new URLSearchParams();
  for (const [name, value] of Object.entries(fields))
    for (const one of [value].flat()) body.append(name, one);
  return serve(
    new Request(url, {
      method: 'POST',
      body,
      headers: { Origin: new URL(url).origin, ...headers },
    }),
    env,
    renderer,
    memoryCache(),
    later
  );
};

const answersOf = async (siteId: string) =>
  (
    await env.DB.prepare(
      'SELECT block_id AS blockId, answers FROM form_answers WHERE site_id = ?1'
    )
      .bind(siteId)
      .all<{ blockId: string; answers: string }>()
  ).results;

test('a form send is checked, kept and sent on to the thank-you', async () => {
  const { siteId, blockId } = await formSite('formsam', QUESTIONS);
  const at = `https://formsam.levuche.page/?form=${blockId}`;
  const work: Promise<unknown>[] = [];
  const response = await send(
    at,
    { q0: 'Asha', q1: 'asha@example.com', q2: 'A shop', website: '' },
    {},
    (one) => work.push(one)
  );
  assert.equal(response.status, 303);
  assert.equal(
    response.headers.get('Location'),
    `https://formsam.levuche.page/?sent=${blockId}`
  );
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  await Promise.all(work);
  const kept = await answersOf(siteId);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].blockId, blockId);
  assert.deepEqual(JSON.parse(kept[0].answers), [
    { label: 'Your name', type: 'text', key: 'name', value: 'Asha' },
    { label: 'Email', type: 'email', key: 'email', value: 'asha@example.com' },
    { label: 'What do you need?', type: 'choice', value: 'A shop' },
  ]);

  // The thank-you is drawn for this visitor, never kept or listed.
  const cache = memoryCache();
  const thanks = await get(
    `https://formsam.levuche.page/?sent=${blockId}`,
    {},
    cache
  );
  assert.equal(thanks.status, 200);
  assert.equal(thanks.headers.get('Cache-Control'), 'no-store');
  assert.match(await thanks.text(), new RegExp(`form=${blockId}:sent`));
  const plain = await get('https://formsam.levuche.page/', {}, cache);
  assert.doesNotMatch(await plain.text(), /form=/);
});

test('a contact form and a newsletter sign-up post like a form (#513)', async () => {
  const contact = await formSite('contactsam', {}, 'contact-form');
  const sent = await send(
    `https://contactsam.levuche.page/?form=${contact.blockId}`,
    {
      name: ' Asha ',
      email: 'asha@example.com',
      message: 'Can we talk?',
      website: '',
    }
  );
  assert.equal(sent.status, 303);
  assert.equal(
    sent.headers.get('Location'),
    `https://contactsam.levuche.page/?sent=${contact.blockId}`
  );
  assert.deepEqual(JSON.parse((await answersOf(contact.siteId))[0].answers), [
    { label: 'Name', type: 'text', value: 'Asha' },
    { label: 'Email', type: 'email', value: 'asha@example.com' },
    { label: 'Message', type: 'longText', value: 'Can we talk?' },
  ]);

  // A wrong email or a message over its length is drawn again, with only
  // how it went: these sections draw no line beside each box.
  const bad = await send(
    `https://contactsam.levuche.page/?form=${contact.blockId}`,
    { name: 'Asha', email: 'asha@', message: 'x'.repeat(2001) }
  );
  assert.equal(bad.status, 422);
  const again = await bad.text();
  assert.match(again, new RegExp(`form=${contact.blockId}:error`));
  assert.doesNotMatch(again, /values=|problems=/);
  assert.equal((await answersOf(contact.siteId)).length, 1);

  const band = await formSite(
    'newssam',
    { title: 'My letter' },
    'newsletter-band'
  );
  const joined = await send(
    `https://newssam.levuche.page/?form=${band.blockId}`,
    { email: 'Asha@Example.com' }
  );
  assert.equal(joined.status, 303);
  const [kept] = await answersOf(band.siteId);
  assert.equal(JSON.parse(kept.answers)[0].label, 'Newsletter sign-up');
  assert.equal(JSON.parse(kept.answers)[0].type, 'email');
});

test('answers and sign-ups go to the page’s other apps', async () => {
  const form = await formSite('eventsam', QUESTIONS);
  const band = await formSite(
    'eventnews',
    { title: 'Mine' },
    'newsletter-band'
  );
  for (const { siteId } of [form, band])
    await eventAddresses(env.DB, siteId).add(
      'https://hooks.example.com/catch',
      ['form.answered', 'subscriber.added'],
      'u1'
    );
  const got: {
    event: string;
    page: string;
    data: { email: string; fields: Record<string, unknown> };
  }[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    assert.equal(String(input), 'https://hooks.example.com/catch');
    got.push(JSON.parse(String(init?.body)));
    return new Response('ok');
  }) as typeof fetch;
  const press = async (settings: SitesEnv) => {
    const work: Promise<unknown>[] = [];
    for (const [handle, blockId, fields] of [
      [
        'eventsam',
        form.blockId,
        { q0: 'Asha', q1: 'asha@example.com', q2: 'A shop' },
      ],
      ['eventnews', band.blockId, { email: 'asha@example.com' }],
    ] as const) {
      const url = `https://${handle}.levuche.page/?form=${blockId}`;
      const body = new FormData();
      for (const [name, value] of Object.entries(fields))
        body.append(name, value);
      const answer = await serve(
        new Request(url, {
          method: 'POST',
          body,
          headers: { Origin: new URL(url).origin },
        }),
        settings,
        renderer,
        memoryCache(),
        (one) => work.push(one)
      );
      assert.equal(answer.status, 303);
    }
    await Promise.all(work);
  };
  try {
    await press(env);
  } finally {
    globalThis.fetch = real;
  }
  assert.deepEqual(got.map(({ event, page }) => [event, page]).sort(), [
    ['form.answered', 'eventsam.levuche.page'],
    ['subscriber.added', 'eventnews.levuche.page'],
  ]);
  const answer = got.find(({ event }) => event === 'form.answered')!;
  assert.equal(answer.data.fields['What do you need?'], 'A shop');
  assert.equal(answer.data.email, 'asha@example.com');
});

test('only a newsletter sign-up goes on to the page’s email tool, after the thank-you', async () => {
  const token = 'org:made-up-token';
  const settings: SitesEnv = { ...env, BUILDBASE_API_TOKEN: token };
  const tools = standInEmailTools();
  const real = globalThis.fetch;
  // Emails to the team go through Buildbase, which isn't what's tested here.
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) =>
    isEmailToolHost(new URL(String(input)).host)
      ? tools.fetchFn(input, init)
      : new Response('{}')) as typeof fetch;
  const connect = async (siteId: string) => {
    const store = emailTools(env.DB, siteId, { secret: token });
    const saved = await store.saveKey('kit', 'good-made-up-key', 'u1');
    assert.ok(saved.ok);
    assert.ok((await store.pickList(saved.id, '101', false)).ok);
    return store;
  };
  /** Sends a page's form, and gives what it asked the email tool. */
  const press = async (
    handle: string,
    blockId: string,
    fields: Record<string, string>
  ) => {
    tools.calls.length = 0;
    const work: Promise<unknown>[] = [];
    const url = `https://${handle}.levuche.page/?form=${blockId}`;
    const body = new FormData();
    for (const [name, value] of Object.entries(fields))
      body.append(name, value);
    const answer = await serve(
      new Request(url, {
        method: 'POST',
        body,
        headers: { Origin: new URL(url).origin },
      }),
      settings,
      renderer,
      memoryCache(),
      (one) => work.push(one)
    );
    assert.equal(answer.status, 303);
    await Promise.all(work);
    return tools.calls.map(({ body }) => body?.email_address);
  };
  try {
    const band = await formSite(
      'toolnews',
      { title: 'Mine' },
      'newsletter-band'
    );
    const store = await connect(band.siteId);
    assert.deepEqual(
      await press('toolnews', band.blockId, { email: 'asha@example.com' }),
      ['asha@example.com', 'asha@example.com']
    );
    assert.deepEqual(
      (await store.sends()).map(({ state }) => state),
      ['sent']
    );
    // A tool that's down never stops the thank-you, and the sign-up waits.
    await store.saveKey('kit', 'good-made-up-key', 'u1');
    tools.settings.gone = true;
    await press('toolnews', band.blockId, { email: 'leo@example.com' });
    assert.equal((await store.list())[0].waiting, 1);
    tools.settings.gone = false;

    // An answer to a form is no yes to a newsletter, whatever it asked.
    const form = await formSite('toolform', QUESTIONS);
    await connect(form.siteId);
    assert.deepEqual(
      await press('toolform', form.blockId, {
        q0: 'Asha',
        q1: 'asha@example.com',
        q2: 'A shop',
      }),
      []
    );
    const contact = await formSite(
      'toolcontact',
      { title: 'Write to me' },
      'contact-form'
    );
    await connect(contact.siteId);
    assert.deepEqual(
      await press('toolcontact', contact.blockId, {
        name: 'Asha',
        email: 'asha@example.com',
        message: 'Hello',
      }),
      []
    );
  } finally {
    globalThis.fetch = real;
  }
});

test('a newsletter sign-up is asked to confirm, only where its creator can write to people (#279)', async () => {
  const { siteId, blockId } = await formSite(
    'newsasks',
    { title: 'My letter' },
    'newsletter-band'
  );
  const legal = JSON.stringify({
    contact: { email: 'seller@example.com', address: '1 Test Street' },
  });
  await env.DB.batch([
    env.DB.prepare(
      'UPDATE sites SET selling_allowed = 1, legal = ?2 WHERE id = ?1'
    ).bind(siteId, legal),
    env.DB.prepare(
      `UPDATE versions SET snapshot = json_set(snapshot, '$.legal', json(?2))
       WHERE site_id = ?1`
    ).bind(siteId, legal),
  ]);
  const on: SitesEnv = {
    ...env,
    SELLING: 'on',
    BUYER_EMAILS: 'on',
    BUILDBASE_API_TOKEN: 'org:secret',
    BUILDBASE_SERVER_URL: 'https://api.example',
  };
  const mails: { to: { email: string }; subject: string }[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).endsWith('/emails/send'))
      mails.push(JSON.parse(String(init?.body)));
    return Response.json([]);
  }) as typeof fetch;
  const signUp = async (email: string, worker: SitesEnv) => {
    const work: Promise<unknown>[] = [];
    const response = await serve(
      new Request(`https://newsasks.levuche.page/?form=${blockId}`, {
        method: 'POST',
        body: new URLSearchParams({ email }),
        headers: { Origin: 'https://newsasks.levuche.page' },
      }),
      worker,
      renderer,
      memoryCache(),
      (one) => void work.push(one)
    );
    assert.equal(response.status, 303);
    await Promise.all(work);
    const asked = mails.filter((mail) => mail.subject.startsWith('Confirm'));
    mails.length = 0;
    return asked.map((mail) => mail.to.email);
  };
  // An email tool hears of a sign-up only once it's confirmed.
  await env.DB.prepare(
    `INSERT INTO email_tools (id, site_id, tool, key_sealed, key_end, key_at,
       list_id, made_by, made_at, connected_at)
     VALUES (?1, ?2, 'kit', ?3, 'made', ?4, '101', 'u1', ?4, ?4)`
  )
    .bind(crypto.randomUUID(), siteId, 'x'.repeat(40), '2026-12-30')
    .run();
  const toTool = async () =>
    (
      await env.DB.prepare(
        'SELECT COUNT(*) AS n FROM email_tool_sends WHERE site_id = ?1'
      )
        .bind(siteId)
        .first<{ n: number }>()
    )?.n;
  const thanks = async (worker: SitesEnv) =>
    (
      await serve(
        new Request(`https://newsasks.levuche.page/?sent=${blockId}`),
        worker,
        renderer,
        memoryCache()
      )
    ).text();
  await killSwitch(true);
  try {
    const off = { ...on, BUYER_EMAILS: undefined };
    assert.deepEqual(await signUp('a@example.com', off), []);
    assert.doesNotMatch(await thanks(off), /:sent confirm/);
    assert.equal(await toTool(), 1);
    assert.deepEqual(await signUp('b@example.com', on), ['b@example.com']);
    assert.equal(await toTool(), 1);
    assert.match(await thanks(on), /:sent confirm/);
    // Both are in the creator's answers either way.
    assert.equal((await answersOf(siteId)).length, 2);
    // Asked and not confirmed yet: typing it again changes nothing.
    assert.deepEqual(await signUp('b@example.com', on), []);
    assert.equal(await toTool(), 1);
    // Once confirmed, a sign-up reaches a tool connected since then.
    await env.DB.prepare(
      `UPDATE news_signups SET confirmed_at = asked_at WHERE site_id = ?1`
    )
      .bind(siteId)
      .run();
    assert.deepEqual(await signUp('b@example.com', on), []);
    assert.equal(await toTool(), 2);
    // Not after they stopped the page's emails: they're asked again.
    await env.DB.prepare(
      `INSERT INTO buyer_email_stops (site_id, email_key, stopped_at)
       VALUES (?1, ?2, '2099-01-01T00:00:00.000Z')`
    )
      .bind(siteId, await emailKeyOf(siteId, 'b@example.com'))
      .run();
    assert.deepEqual(await signUp('b@example.com', on), ['b@example.com']);
    assert.equal(await toTool(), 2);
  } finally {
    globalThis.fetch = real;
    await killSwitch(false);
  }
});

test('a locked link’s right code sends the visitor on, a wrong one asks again (#513)', async () => {
  const lock = {
    label: 'Early access',
    mode: 'code',
    href: 'https://example.com/early',
    code: 'Clay 10',
  };
  const { blockId } = await formSite('locksam', lock, 'locked-link');
  const at = `https://locksam.levuche.page/?unlock=${blockId}`;

  const wrong = await send(at, { code: 'clay' });
  assert.equal(wrong.status, 422);
  assert.equal(wrong.headers.get('Cache-Control'), 'no-store');
  const again = await wrong.text();
  assert.match(again, new RegExp(`form=${blockId}:error`));
  assert.doesNotMatch(again, /example\.com|refresh=/);

  const right = await send(at, { code: ' CLAY 10 ' });
  assert.equal(right.status, 200);
  assert.equal(right.headers.get('Cache-Control'), 'no-store');
  // Tagged like the page's other links (#459).
  assert.match(
    await right.text(),
    /refresh=https:\/\/example\.com\/early\?utm_source=levuche/
  );

  // Not from this site, not a lock with a code, not a section on the page.
  assert.equal(
    (await send(at, { code: 'Clay 10' }, { Origin: 'https://evil.example' }))
      .status,
    403
  );
  const warning = await formSite(
    'lockwarn',
    { ...lock, mode: 'warning' },
    'locked-link'
  );
  for (const url of [
    `https://lockwarn.levuche.page/?unlock=${warning.blockId}`,
    'https://locksam.levuche.page/?unlock=nope',
  ])
    assert.equal((await send(url, { code: 'Clay 10' })).status, 404, url);

  // Too many tries from one visitor: refused before the code is looked at.
  const keys: string[] = [];
  const slow = await serve(
    new Request(at, {
      method: 'POST',
      body: new URLSearchParams({ code: 'Clay 10' }),
      headers: {
        Origin: 'https://locksam.levuche.page',
        'CF-Connecting-IP': '203.0.113.9',
      },
    }),
    {
      ...env,
      FORM_LIMITER: {
        limit: async ({ key }: { key: string }) => {
          keys.push(key);
          return { success: false };
        },
      },
    },
    renderer,
    memoryCache()
  );
  assert.equal(slow.status, 429);
  assert.doesNotMatch(await slow.text(), /example\.com/);
  assert.match(keys[0], /^unlock:.+:203\.0\.113\.9$/);
});

test('a send with problems draws the form again, and keeps nothing', async () => {
  const { siteId, blockId } = await formSite('formbad', QUESTIONS);
  const response = await send(`https://formbad.levuche.page/?form=${blockId}`, {
    q0: 'Asha',
    q1: 'asha@',
    q2: 'A boat',
  });
  assert.equal(response.status, 422);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  const html = await response.text();
  assert.match(html, /problems=\{"q1":"email","q2":"choice"\}/);
  assert.match(html, /values=\{"q0":"Asha","q1":"asha@","q2":"A boat"\}/);
  assert.deepEqual(await answersOf(siteId), []);
});

test('a bot that fills the hidden box is thanked, and nothing is kept', async () => {
  const { siteId, blockId } = await formSite('formbot', QUESTIONS);
  const response = await send(`https://formbot.levuche.page/?form=${blockId}`, {
    q0: 'Bot',
    q1: 'bot@example.com',
    website: 'https://spam.example',
  });
  assert.equal(response.status, 303);
  assert.deepEqual(await answersOf(siteId), []);
});

test('a send from another site, to no form, or not a form is refused', async () => {
  const { siteId, blockId } = await formSite('formguard', QUESTIONS);
  const at = `https://formguard.levuche.page/?form=${blockId}`;
  const good = { q0: 'Asha', q1: 'asha@example.com' };
  assert.equal(
    (await send(at, good, { Origin: 'https://evil.example' })).status,
    403
  );
  assert.equal(
    (await send(at, good, { 'Sec-Fetch-Site': 'cross-site' })).status,
    403
  );
  assert.equal(
    (await send('https://formguard.levuche.page/?form=nope', good)).status,
    404
  );
  const json = await serve(
    new Request(at, {
      method: 'POST',
      body: '{}',
      headers: { 'Content-Type': 'application/json' },
    }),
    env,
    renderer
  );
  assert.equal(json.status, 400);
  // A POST that names no form is still not allowed.
  const bare = await serve(
    new Request('https://formguard.levuche.page/', { method: 'POST' }),
    env,
    renderer
  );
  assert.equal(bare.status, 405);
  assert.deepEqual(await answersOf(siteId), []);
});

test('a form with a next link goes on there, with the answers it passes', async () => {
  const { blockId } = await formSite('formnext', {
    ...QUESTIONS,
    next: 'https://cal.example.com/me',
    passAnswers: true,
  });
  const response = await send(
    `https://formnext.levuche.page/?form=${blockId}`,
    { q0: 'Asha', q1: 'asha@example.com' }
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  const html = await response.text();
  assert.match(html, new RegExp(`form=${blockId}:sent`));
  assert.match(
    html,
    /refresh=https:\/\/cal\.example\.com\/me\?name=Asha&email=asha%40example\.com/
  );
});

test('a form that turns on a page state keeps it for the visitor (C14)', async () => {
  const { blockId } = await formSite('statesam', {
    ...QUESTIONS,
    setsState: 'Answered',
  });
  const response = await send(
    `https://statesam.levuche.page/?form=${blockId}`,
    { q0: 'Asha', q1: 'asha@example.com' }
  );
  assert.equal(response.status, 303);
  assert.equal(
    response.headers.get('Set-Cookie'),
    'page_state=answered; Path=/; Max-Age=15552000; Secure; HttpOnly; SameSite=Lax'
  );

  // A form that turns on no state sets no cookie.
  const plain = await formSite('stateplain', QUESTIONS);
  const none = await send(
    `https://stateplain.levuche.page/?form=${plain.blockId}`,
    { q0: 'Asha', q1: 'asha@example.com' }
  );
  assert.equal(none.status, 303);
  assert.equal(none.headers.get('Set-Cookie'), null);

  // A send with problems turns nothing on.
  const bad = await send(`https://statesam.levuche.page/?form=${blockId}`, {
    q0: '',
  });
  assert.equal(bad.headers.get('Set-Cookie'), null);
});

test('a visitor’s page states draw their own copy, never shared (C14)', async () => {
  await formSite('statepage', { ...QUESTIONS, setsState: 'answered' });
  const cache = memoryCache();
  const at = 'https://statepage.levuche.page/';
  const fresh = await get(at, {}, cache);
  const etag = fresh.headers.get('ETag')!;
  assert.equal(
    fresh.headers.get('Cache-Control'),
    'public, max-age=0, must-revalidate'
  );
  assert.equal(fresh.headers.get('Vary'), 'User-Agent');
  assert.doesNotMatch(etag, /-s/);
  assert.doesNotMatch(await fresh.text(), /states=/);

  const cookie = { Cookie: 'page_state=answered' };
  const stated = await get(at, { headers: cookie }, cache);
  assert.equal(stated.status, 200);
  assert.match(await stated.text(), /states=answered/);
  assert.equal(
    stated.headers.get('Cache-Control'),
    'private, max-age=0, must-revalidate'
  );
  assert.equal(stated.headers.get('Vary'), 'User-Agent, Cookie');
  assert.equal(stated.headers.get('ETag'), etag.replace(/"$/, '-sanswered"'));
  // Kept apart from everyone else's copy.
  const again = await get(at, { headers: cookie }, cache);
  assert.equal(again.headers.get('X-Levuche-Cache'), 'hit');
  assert.match(await again.text(), /states=answered/);
  const other = await get(at, {}, cache);
  assert.doesNotMatch(await other.text(), /states=/);

  // A name the site doesn't use draws the page as everyone sees it.
  const unknown = await get(
    at,
    { headers: { Cookie: 'page_state=made-up' } },
    cache
  );
  assert.doesNotMatch(await unknown.text(), /states=/);
});

test('a state link turns a state on or off, then goes on to the page (C14)', async () => {
  await formSite('statelink', { ...QUESTIONS, setsState: 'answered' });
  const on = await get('https://statelink.levuche.page/?state=answered&x=1');
  assert.equal(on.status, 303);
  assert.equal(
    on.headers.get('Location'),
    'https://statelink.levuche.page/?x=1'
  );
  assert.equal(on.headers.get('Cache-Control'), 'no-store');
  assert.equal(on.headers.get('X-Robots-Tag'), 'noindex');
  assert.equal(
    on.headers.get('Set-Cookie'),
    'page_state=answered; Path=/; Max-Age=15552000; Secure; HttpOnly; SameSite=Lax'
  );

  // The way back clears it.
  const back = await get('https://statelink.levuche.page/?state=-answered', {
    headers: { Cookie: 'page_state=answered' },
  });
  assert.equal(back.status, 303);
  assert.equal(
    back.headers.get('Set-Cookie'),
    'page_state=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax'
  );

  // A state the site doesn't use, or a link preview's HEAD, keeps nothing.
  const made = await get('https://statelink.levuche.page/?state=made-up');
  assert.equal(made.status, 303);
  assert.equal(made.headers.get('Set-Cookie'), null);
  const peek = await get('https://statelink.levuche.page/?state=answered', {
    method: 'HEAD',
  });
  assert.equal(peek.status, 303);
  assert.equal(peek.headers.get('Set-Cookie'), null);
});

test('a site takes at most so many answers an hour', async () => {
  const { siteId, blockId } = await formSite('formcap', QUESTIONS);
  const { ANSWERS_PER_HOUR } = await import('../../src/lib/forms.ts');
  const insert = env.DB.prepare(
    `INSERT INTO form_answers (id, site_id, page_path, block_id, version, answers)
     VALUES (?1, ?2, '', ?3, 1, '[]')`
  );
  await env.DB.batch(
    Array.from({ length: ANSWERS_PER_HOUR }, (_, n) =>
      insert.bind(`cap-${n}`, siteId, blockId)
    )
  );
  const response = await send(`https://formcap.levuche.page/?form=${blockId}`, {
    q0: 'Asha',
    q1: 'asha@example.com',
  });
  assert.equal(response.status, 429);
  assert.match(await response.text(), new RegExp(`form=${blockId}:error`));
  assert.equal((await answersOf(siteId)).length, ANSWERS_PER_HOUR);
});

test('the page takes fonts from the app and the catalogue only, and nothing else changes', () => {
  const policy = (app: string) =>
    securityHeaders(app)['Content-Security-Policy'];
  assert.equal(
    policy('https://app-dev.levuche.com/somewhere'),
    SECURITY_HEADERS['Content-Security-Policy'].replace(
      "style-src 'unsafe-inline'",
      "style-src 'unsafe-inline'; font-src https://app-dev.levuche.com https://fonts.levuche.page"
    )
  );
  // An address that isn't one leaves fonts blocked, as before.
  for (const app of ['', 'not an address', 'javascript:alert(1)'])
    assert.equal(policy(app), SECURITY_HEADERS['Content-Security-Policy']);
  // Only an app on this computer over http drops the https upgrade, which
  // Safari would apply to the page's own links and forms.
  assert.doesNotMatch(policy('http://localhost:3100'), /upgrade-insecure/);
  assert.match(
    policy('http://localhost:3100'),
    /font-src http:\/\/localhost:3100 https:\/\/fonts\.levuche\.page;/
  );
  for (const app of ['https://localhost:3100', 'http://app.levuche.com'])
    assert.match(policy(app), /; upgrade-insecure-requests$/);
  const fonts = securityHeaders('https://app.levuche.com');
  for (const name of Object.keys(SECURITY_HEADERS))
    if (name !== 'Content-Security-Policy')
      assert.equal(fonts[name], SECURITY_HEADERS[name], name);
  assert.equal(Object.keys(fonts).length, Object.keys(SECURITY_HEADERS).length);
});

test('with pictures from the app only, a page loads no picture from another site', () => {
  const policy = (ownPictures: boolean) =>
    securityHeaders('https://app.levuche.com/x', { ownPictures })[
      'Content-Security-Policy'
    ];
  assert.match(policy(false), /img-src https: data:/);
  assert.match(
    policy(true),
    /(^|; )img-src 'self' https:\/\/app\.levuche\.com data:(;|$)/
  );
  assert.doesNotMatch(policy(true), /img-src[^;]*https:(;| )/);
  // Videos and everything else stay as they were.
  assert.equal(
    policy(true).replace(/img-src [^;]*/, ''),
    policy(false).replace(/img-src [^;]*/, '')
  );
});

// The buy page (#190): a published selling section with a Put on sale
// press, read against a stand-in Buildbase (fetch is swapped while each
// test runs).
const ITEM_ID = '0000000000000000000000b1';

async function sellingSite(
  handle: string,
  legal: Record<string, string> = {
    terms: 'https://sam.example/terms',
    refund: 'https://sam.example/refund',
  },
  type: 'featured-pack' | 'pack-row' = 'featured-pack'
) {
  const store = siteStore(env.DB, { workspaceId: `ws-${handle}` });
  const site = await store.create(handle, [
    ...starterBlocks(handle),
    {
      type,
      props: {
        title: 'Wallpapers',
        sell: { itemId: ITEM_ID, variantId: 'default', priceId: 'p1' },
      },
    },
  ]);
  assert.ok(site);
  const row = await env.DB.prepare(
    `SELECT b.id FROM blocks b JOIN pages p ON p.id = b.page_id
     WHERE p.site_id = ?1 AND b.type = ?2`
  )
    .bind(site.id, type)
    .first<{ id: string }>();
  assert.ok(row);
  const confirmation = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO sale_confirmations (id, site_id, block_id, item_id,
       variant_id, price_id, amount, currency, type_key, fee_rule_hash,
       terms_version, user_id)
       VALUES (?1, ?2, ?3, ?4, 'default', 'p1', 1200, 'usd', 'download',
       ?5, 't1', 'user-1')`
    ).bind(confirmation, site.id, row.id, ITEM_ID, 'a'.repeat(64)),
    // A page that sells names its Terms and Refund policy (app#815).
    env.DB.prepare(
      'UPDATE sites SET selling_allowed = 1, legal = ?2 WHERE id = ?1'
    ).bind(site.id, JSON.stringify(legal)),
  ]);
  assert.equal(
    await store.publish(site.id, 'user-1', null, undefined, [confirmation]),
    1
  );
  return { store, site, blockId: row.id };
}

/** Made up: a tip's least, suggested and most, in cents (#361). */
const TIP_PRICE = { minimum: 300, suggested: 500, maximum: 5000 };

/** A live page with a Tip jar on sale at TIP_PRICE (#361). */
async function tipSite(handle: string) {
  const store = siteStore(env.DB, { workspaceId: `ws-${handle}` });
  const site = await store.create(handle, [
    ...starterBlocks(handle),
    {
      type: 'tip-jar',
      props: {
        title: 'Support me',
        amounts: [500, 1000, 200],
        sell: { itemId: ITEM_ID, variantId: 'default', priceId: 'p1' },
      },
    },
  ]);
  assert.ok(site);
  const row = await env.DB.prepare(
    `SELECT b.id FROM blocks b JOIN pages p ON p.id = b.page_id
     WHERE p.site_id = ?1 AND b.type = 'tip-jar'`
  )
    .bind(site.id)
    .first<{ id: string }>();
  assert.ok(row);
  const confirmation = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO sale_confirmations (id, site_id, block_id, item_id,
       variant_id, price_id, amount, currency, type_key, fee_rule_hash,
       terms_version, user_id, price_mode, minimum, suggested, maximum)
       VALUES (?1, ?2, ?3, ?4, 'default', 'p1', ?6, 'usd', 'tip',
       ?5, 't1', 'user-1', 'pwyw', ?6, ?7, ?8)`
    ).bind(
      confirmation,
      site.id,
      row.id,
      ITEM_ID,
      'a'.repeat(64),
      TIP_PRICE.minimum,
      TIP_PRICE.suggested,
      TIP_PRICE.maximum
    ),
    env.DB.prepare(
      'UPDATE sites SET selling_allowed = 1, legal = ?2 WHERE id = ?1'
    ).bind(
      site.id,
      JSON.stringify({
        terms: 'https://sam.example/terms',
        refund: 'https://sam.example/refund',
      })
    ),
  ]);
  assert.equal(
    await store.publish(site.id, 'user-1', null, undefined, [confirmation]),
    1
  );
  return { site, blockId: row.id };
}

/** Buildbase as the buy page asks it: what it answers, and every call. */
function standInBuildbase() {
  const calls: { path: string; body: unknown; auth: string | null }[] = [];
  const now = {
    amount: 1200,
    /** A tip (#361): typeKey tip at a made-up pay what you want price. */
    tip: false,
    stock: 5 as number | null,
    /** What the key's exchange answers: 200, or a failure. */
    exchange: 200,
    /** What reading the item answers, in turn; then 200 for good. */
    itemStatuses: [] as number[],
    /** What an affiliate's click answers (app#1024): made up. */
    click: (): { status: number; body: unknown } => ({
      status: 200,
      body: { token: 'signed-click', code: 'FAN10' },
    }),
    checkout: (): { status: number; body: unknown } => ({
      status: 200,
      body: {
        order: { _id: 'o1' },
        url: 'https://checkout.stripe.com/c/pay/cs_test_1',
        token: 'tok',
      },
    }),
  };
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    const auth = new Headers(init?.headers).get('Authorization');
    calls.push({ path: url.pathname, body, auth });
    const json = (status: number, value: unknown) =>
      new Response(JSON.stringify(value), {
        status,
        headers: { 'Content-Type': 'application/json' },
      });
    if (url.pathname === '/api/v1/public/token/exchange')
      return now.exchange === 200
        ? json(200, { sessionId: 's1', expiresIn: 3600 })
        : json(now.exchange, { code: 'FAILED' });
    const itemStatus =
      url.pathname === `/api/v1/public/items/${ITEM_ID}`
        ? (now.itemStatuses.shift() ?? 200)
        : 200;
    if (itemStatus !== 200) return json(itemStatus, { code: 'FAILED' });
    if (url.pathname === `/api/v1/public/items/${ITEM_ID}`)
      return json(200, {
        _id: ITEM_ID,
        title: 'Wallpapers',
        typeKey: now.tip ? 'tip' : 'download',
        status: 'published',
        seller: {
          subject: { type: 'workspace', id: 'ws' },
          displayName: 'Sam',
        },
        refundPolicy: 'Within 14 days.',
        variants: [
          {
            id: 'default',
            prices: [
              now.tip
                ? {
                    id: 'p1',
                    currency: 'usd',
                    mode: 'pwyw',
                    minimum: TIP_PRICE.minimum,
                    suggested: TIP_PRICE.suggested,
                    maximum: TIP_PRICE.maximum,
                  }
                : {
                    id: 'p1',
                    currency: 'usd',
                    mode: 'fixed',
                    amount: now.amount,
                  },
            ],
            stock:
              now.stock === null
                ? { mode: 'unlimited' }
                : { mode: 'counted', available: now.stock },
          },
        ],
      });
    if (url.pathname === '/api/v1/server/commerce/guest/referrals/click') {
      const answer = now.click();
      return json(answer.status, answer.body);
    }
    if (
      url.pathname === `/api/v1/server/commerce/guest/items/${ITEM_ID}/checkout`
    ) {
      const answer = now.checkout();
      return json(answer.status, answer.body);
    }
    return json(404, { code: 'NOT_FOUND' });
  }) as typeof fetch;
  return {
    calls,
    now,
    checkouts: () => calls.filter((one) => one.path.endsWith('/checkout')),
    restore: () => {
      globalThis.fetch = real;
    },
  };
}

const buyEnv = (): SitesEnv => ({
  ...env,
  SELLING: 'on',
  BUILDBASE_API_TOKEN: 'org1:secret',
  BUILDBASE_SERVER_URL: 'https://bb.test',
  CHECKOUT_HOSTS: 'checkout.stripe.com',
  BUY_ITEM_CACHE_SECONDS: '0',
});

const killSwitch = (on: boolean) =>
  env.DB.prepare(`UPDATE ops_flags SET value = ?1 WHERE name = 'selling'`)
    .bind(on ? 1 : 0)
    .run();

const buyView = async (response: Response) => {
  const text = await response.text();
  assert.match(text, /^buy /);
  return JSON.parse(text.replace(/^buy \S+ /, '')) as {
    state: string;
    price: { amount: number } | null;
    seller: string;
    action: string;
    values?: Record<string, unknown>;
    invalid?: { email?: boolean };
  };
};

/** A buyer's visit to a buy page, from the US unless `country` says. */
const buyer = (address: string, init: RequestInit = {}, country = 'US') =>
  visitor(address, init, country);

const press = async (
  address: string,
  fields: Record<string, string>,
  origin = new URL(address).origin,
  country = 'US',
  ip: string | null = '203.0.113.9',
  worker: SitesEnv = buyEnv()
) =>
  serve(
    buyer(
      address,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Origin: origin,
          ...(ip ? { 'CF-Connecting-IP': ip } : {}),
        },
        body: new URLSearchParams({
          [NONCE_FIELD]: await newNonce('org1:secret'),
          ...fields,
        }).toString(),
      },
      country
    ),
    worker,
    renderer
  );

test('a published section on sale has a buy page, never kept (#190)', async () => {
  const { blockId } = await sellingSite('buysam');
  const bb = standInBuildbase();
  await killSwitch(true);
  try {
    const at = `https://buysam.levuche.page/buy/${blockId}`;
    const response = await serve(buyer(at), buyEnv(), renderer);
    assert.equal(response.status, 200);
    const view = await buyView(response);
    assert.equal(view.state, 'open');
    assert.equal(view.price?.amount, 1200);
    assert.equal(view.seller, 'Sam');
    assert.equal(view.action, `/buy/${blockId}`);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.equal(response.headers.get('Referrer-Policy'), 'same-origin');
    assert.match(response.headers.get('X-Robots-Tag') ?? '', /noindex/);
    assert.match(
      response.headers.get('Content-Security-Policy') ?? '',
      /form-action 'self' https:\/\/checkout\.stripe\.com;/
    );

    // The live page draws the section on sale, linking to its buy page.
    const live = await serve(
      new Request('https://buysam.levuche.page/'),
      buyEnv(),
      renderer
    );
    const page = await live.text();
    assert.match(page, new RegExp(`"buyHref":"/buy/${blockId}"`));
    assert.match(page, /"amount":1200/);
    // Every other page keeps posting only to itself.
    assert.match(
      live.headers.get('Content-Security-Policy') ?? '',
      /form-action 'self';/
    );

    // A section only in the draft, or not selling, has no buy page.
    assert.equal(
      (
        await serve(
          new Request('https://buysam.levuche.page/buy/nope'),
          buyEnv(),
          renderer
        )
      ).status,
      404
    );
    assert.equal(bb.checkouts().length, 0);
  } finally {
    bb.restore();
    await killSwitch(false);
  }
});

test('the press starts a checkout at the confirmed price only (#190)', async () => {
  const { blockId } = await sellingSite('buypress');
  const bb = standInBuildbase();
  await killSwitch(true);
  try {
    const at = `https://buypress.levuche.page/buy/${blockId}`;
    // A price or item in the form is never read.
    const sent = await press(at, {
      name: ' Asha ',
      email: 'asha@example.com',
      amount: '1',
      priceId: 'cheap',
      itemId: 'other',
    });
    assert.equal(sent.status, 303);
    assert.equal(
      sent.headers.get('Location'),
      'https://checkout.stripe.com/c/pay/cs_test_1'
    );
    assert.equal(sent.headers.get('Referrer-Policy'), 'same-origin');
    assert.deepEqual(bb.checkouts()[0].body, {
      variantId: 'default',
      priceId: 'p1',
      quantity: 1,
      amount: 1200,
      successUrl: 'https://buypress.levuche.page/order',
      // Back with the form as it was left (kept-form.ts).
      cancelUrl: `${at}?back=1`,
      name: 'Asha',
      email: 'asha@example.com',
      buyerCountry: 'US',
      // The buyer's own address and country, for Buildbase's per-buyer
      // guest limits (#350), on the server route with the org key.
      buyerIp: '203.0.113.9',
      buyerIpCountry: 'US',
    });
    assert.equal(bb.checkouts()[0].auth, 'Bearer org1:secret');

    // With no buyer address, nothing starts: never the Worker's own.
    const nowhere = await press(
      at,
      { name: 'A', email: 'a@example.com' },
      undefined,
      'US',
      null
    );
    assert.equal(nowhere.status, 503);
    assert.equal((await buyView(nowhere)).state, 'busy');
    assert.equal(bb.checkouts().length, 1);

    // A press from another site starts nothing.
    const other = await press(
      at,
      { name: 'A', email: 'a@example.com' },
      'https://evil.example'
    );
    assert.equal(other.status, 403);

    // A bad email is drawn again, with nothing sent.
    const bad = await press(at, { name: 'Asha', email: 'nope' });
    assert.equal(bad.status, 422);
    assert.equal((await buyView(bad)).invalid?.email, true);
    assert.equal(bb.checkouts().length, 1);

    // The price changed at Buildbase: not on sale, and no checkout starts.
    bb.now.amount = 1500;
    const moved = await serve(buyer(at), buyEnv(), renderer);
    assert.equal((await buyView(moved)).state, 'not-on-sale');
    const pressed = await press(at, { name: 'A', email: 'a@example.com' });
    assert.equal((await buyView(pressed)).state, 'not-on-sale');
    assert.equal(bb.checkouts().length, 1);
    bb.now.amount = 1200;

    // Sold out.
    bb.now.stock = 0;
    assert.equal(
      (await buyView(await serve(buyer(at), buyEnv(), renderer))).state,
      'sold-out'
    );
    bb.now.stock = null;

    // Buildbase's refusals, as the buyer's state.
    const refusedAs = async (status: number, body: unknown) => {
      bb.now.checkout = () => ({ status, body });
      return (
        await buyView(await press(at, { name: 'A', email: 'a@example.com' }))
      ).state;
    };
    assert.equal(
      await refusedAs(409, { code: 'SELLER_CANNOT_SELL' }),
      'not-taking-orders'
    );
    assert.equal(await refusedAs(409, { code: 'BUY_OWN_ITEM' }), 'own-product');
    assert.equal(
      await refusedAs(429, { code: 'GUEST_CHECKOUT_LIMITED' }),
      'busy'
    );
    assert.equal(
      await refusedAs(422, {
        code: 'CHECKOUT_REFUSED',
        problems: [{ code: 'buyer_country_outside', path: 'buyerCountry' }],
      }),
      'not-sold-here'
    );
    // A checkout address on a host it may not send buyers to.
    assert.equal(
      await refusedAs(200, {
        order: { _id: 'o' },
        url: 'https://evil.example/pay',
        token: 't',
      }),
      'not-taking-orders'
    );
  } finally {
    bb.restore();
    await killSwitch(false);
  }
});

test('each buyer is limited on their own, ours before Buildbase’s (#350)', async () => {
  const { blockId } = await sellingSite('buyeach');
  const bb = standInBuildbase();
  await killSwitch(true);
  const logged: string[] = [];
  const error = console.error;
  console.error = (...args: unknown[]) => void logged.push(args.join(' '));
  try {
    const at = `https://buyeach.levuche.page/buy/${blockId}`;
    // Our own limit (BUY_LIMITER) refuses one address: busy, and Buildbase
    // is never asked for it, while another address still reaches checkout.
    const keys: string[] = [];
    const limited = {
      ...buyEnv(),
      BUY_LIMITER: {
        limit: async ({ key }: { key: string }) => {
          keys.push(key);
          return { success: !key.endsWith(':198.51.100.1') };
        },
      },
    };
    const pressAs = async (ip: string) =>
      serve(
        buyer(at, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Origin: new URL(at).origin,
            'CF-Connecting-IP': ip,
          },
          body: new URLSearchParams({
            [NONCE_FIELD]: await newNonce('org1:secret'),
            name: 'A',
            email: 'a@example.com',
          }).toString(),
        }),
        limited,
        renderer
      );
    const first = await pressAs('198.51.100.1');
    assert.equal(first.status, 429);
    assert.equal((await buyView(first)).state, 'busy');
    assert.equal(bb.checkouts().length, 0);
    const second = await pressAs('198.51.100.2');
    assert.equal(second.status, 303);
    assert.equal(
      (bb.checkouts()[0].body as { buyerIp?: string }).buyerIp,
      '198.51.100.2'
    );
    assert.ok(keys.every((key) => /:198\.51\.100\.[12]$/.test(key)));

    // Buildbase's own limit, for this buyer's address only: busy.
    bb.now.checkout = () => ({
      status: 429,
      body: { code: 'GUEST_CHECKOUT_LIMITED', limit: 'address-minute' },
    });
    const third = await pressAs('198.51.100.3');
    assert.equal(third.status, 429);
    const shown = await third.text();
    assert.match(shown, /"state":"busy"/);
    // The org key and the buyer's address never show or reach a log line.
    for (const text of [shown, ...logged]) {
      assert.doesNotMatch(text, /secret/);
      assert.doesNotMatch(text, /198\.51\.100/);
    }
  } finally {
    console.error = error;
    bb.restore();
    await killSwitch(false);
  }
});

test('a download isn’t sold in a blocked country or to nowhere known', async () => {
  const { blockId } = await sellingSite('buywhere');
  const bb = standInBuildbase();
  await killSwitch(true);
  try {
    const at = `https://buywhere.levuche.page/buy/${blockId}`;
    // The item names no countries of its own: Levuche's list still holds.
    for (const country of [
      ...['GB', 'DE', 'FR', 'IE', 'NL'],
      ...['IN', 'BR', 'MX'],
      ...['CU', 'IR', 'KP', 'SY', 'RU', 'BY'],
      ...['XX', 'T1', ''],
    ]) {
      const view = await buyView(
        await serve(buyer(at, {}, country), buyEnv(), renderer)
      );
      assert.equal(view.state, 'not-sold-here', country);
      const pressed = await press(
        at,
        { name: 'A', email: 'a@example.com' },
        undefined,
        country
      );
      assert.equal((await buyView(pressed)).state, 'not-sold-here', country);
    }
    // No country at all, as a request with no cf has.
    assert.equal(
      (await buyView(await serve(new Request(at), buyEnv(), renderer))).state,
      'not-sold-here'
    );
    assert.equal(bb.checkouts().length, 0);
    // Elsewhere, it sells, and Buildbase is told where the buyer is.
    for (const country of ['US', 'CA', 'NO', 'CH']) {
      const view = await buyView(
        await serve(buyer(at, {}, country), buyEnv(), renderer)
      );
      assert.equal(view.state, 'open', country);
    }
    const sent = await press(
      at,
      { name: 'A', email: 'a@example.com' },
      undefined,
      'CA'
    );
    assert.equal(sent.status, 303);
    assert.equal(
      (bb.checkouts()[0].body as { buyerCountry?: string }).buyerCountry,
      'CA'
    );
  } finally {
    bb.restore();
    await killSwitch(false);
  }
});

test('a page without its Terms and Refund policy takes no orders (app#815)', async () => {
  // Only a Privacy policy: the buy page can't name what the buyer agrees to.
  const { blockId } = await sellingSite('buynopol', {
    privacy: 'https://sam.example/privacy',
  });
  const bb = standInBuildbase();
  await killSwitch(true);
  try {
    const at = `https://buynopol.levuche.page/buy/${blockId}`;
    const view = await buyView(await serve(buyer(at), buyEnv(), renderer));
    assert.equal(view.state, 'not-taking-orders');
    const pressed = await press(at, { name: 'A', email: 'a@example.com' });
    assert.equal((await buyView(pressed)).state, 'not-taking-orders');
    assert.equal(bb.checkouts().length, 0);
  } finally {
    bb.restore();
    await killSwitch(false);
  }
});

test('with selling switched off, the buy page asks Buildbase nothing (#190)', async () => {
  const { blockId } = await sellingSite('buyoff');
  const bb = standInBuildbase();
  try {
    const at = `https://buyoff.levuche.page/buy/${blockId}`;
    // The kill switch is off.
    assert.equal(
      (await buyView(await serve(buyer(at), buyEnv(), renderer))).state,
      'not-taking-orders'
    );
    const pressed = await press(at, { name: 'A', email: 'a@example.com' });
    assert.equal((await buyView(pressed)).state, 'not-taking-orders');
    // On, but with no checkout host to send a buyer to.
    await killSwitch(true);
    const noHosts = { ...buyEnv(), CHECKOUT_HOSTS: '' };
    assert.equal(
      (await buyView(await serve(buyer(at), noHosts, renderer))).state,
      'not-taking-orders'
    );
    assert.equal(bb.calls.length, 0);
  } finally {
    await killSwitch(false);
    bb.restore();
  }
});

test('the page’s own switch off: its buy page takes no orders and asks Buildbase nothing', async () => {
  const { blockId, site } = await sellingSite('buypageoff');
  const bb = standInBuildbase();
  await killSwitch(true);
  try {
    await env.DB.prepare('UPDATE sites SET selling_allowed = 0 WHERE id = ?1')
      .bind(site.id)
      .run();
    const at = `https://buypageoff.levuche.page/buy/${blockId}`;
    assert.equal(
      (await buyView(await serve(buyer(at), buyEnv(), renderer))).state,
      'not-taking-orders'
    );
    const pressed = await press(at, { name: 'A', email: 'a@example.com' });
    assert.equal((await buyView(pressed)).state, 'not-taking-orders');
    assert.equal(bb.calls.length, 0);
  } finally {
    bb.restore();
    await killSwitch(false);
  }
});

test('Buildbase failing: the buy page says busy, retries a lost session once, and a gone item is not on sale', async () => {
  const { blockId } = await sellingSite('buyfails');
  const bb = standInBuildbase();
  await killSwitch(true);
  forgetBuyReads();
  try {
    const at = `https://buyfails.levuche.page/buy/${blockId}`;
    const visit = () => serve(buyer(at), buyEnv(), renderer);

    // The key's exchange fails: busy, 503, never "not on sale".
    bb.now.exchange = 500;
    let answer = await visit();
    assert.equal(answer.status, 503);
    assert.equal((await buyView(answer)).state, 'busy');
    bb.now.exchange = 200;

    // Reading the item fails: busy too.
    bb.now.itemStatuses = [502];
    answer = await visit();
    assert.equal(answer.status, 503);
    assert.equal((await buyView(answer)).state, 'busy');

    // A session that ended early is exchanged again once, and the page opens.
    const exchangesBefore = bb.calls.filter((one) =>
      one.path.endsWith('/token/exchange')
    ).length;
    bb.now.itemStatuses = [401];
    answer = await visit();
    assert.equal(answer.status, 200);
    assert.equal((await buyView(answer)).state, 'open');
    assert.equal(
      bb.calls.filter((one) => one.path.endsWith('/token/exchange')).length,
      exchangesBefore + 1
    );

    // An item Buildbase no longer has is no longer on sale.
    bb.now.itemStatuses = [404];
    answer = await visit();
    assert.notEqual((await buyView(answer)).state, 'open');
    assert.equal(bb.checkouts().length, 0);
  } finally {
    bb.restore();
    forgetBuyReads();
    await killSwitch(false);
  }
});

test("a page's affiliate link reaches checkout, and never costs a sale (app#1024)", async () => {
  const { blockId } = await sellingSite('fanlink');
  const bb = standInBuildbase();
  await killSwitch(true);
  const on: SitesEnv = { ...buyEnv(), OWNER_AFFILIATES: 'on' };
  const home = 'https://fanlink.levuche.page/';
  const at = `${home}buy/${blockId}`;
  const details = { name: 'Asha', email: 'asha@example.com' };
  const pressed = (address: string, worker: SitesEnv) =>
    press(address, details, undefined, 'US', '203.0.113.9', worker);
  const clicks = () =>
    bb.calls.filter((one) => one.path.endsWith('/referrals/click'));
  const lastCheckout = () =>
    bb.checkouts().at(-1)!.body as { referral?: string; cancelUrl: string };
  try {
    // The buy page keeps the code on its form's own address, upper case.
    const view = await buyView(
      await serve(buyer(`${at}?ref=fan10`), on, renderer)
    );
    assert.equal(view.action, `/buy/${blockId}?ref=FAN10`);
    assert.equal(clicks().length, 0);

    // The press records the click with the buyer's own address, and the
    // signed referral goes with the checkout.
    const sent = await pressed(`${at}?ref=FAN10`, on);
    assert.equal(sent.status, 303);
    assert.deepEqual(clicks()[0].body, {
      code: 'FAN10',
      buyerIp: '203.0.113.9',
    });
    assert.equal(clicks()[0].auth, 'Bearer org1:secret');
    assert.equal(lastCheckout().referral, 'signed-click');
    assert.equal(lastCheckout().cancelUrl, `${at}?ref=FAN10&back=1`);

    // A code nobody has, too many clicks, Buildbase down or an answer that
    // makes no sense: the sale goes on, with no referral.
    for (const click of [
      () => ({ status: 404, body: { code: 'AFFILIATE_NOT_FOUND' } }),
      () => ({ status: 429, body: { code: 'RATE_LIMITED' } }),
      () => ({ status: 500, body: null }),
      () => ({ status: 200, body: { token: 7 } }),
      () => {
        throw new TypeError('fetch failed');
      },
    ]) {
      bb.now.click = click;
      const sold = await pressed(`${at}?ref=FAN10`, on);
      assert.equal(sold.status, 303);
      assert.equal(lastCheckout().referral, undefined);
    }

    // A code that can't be one is never sent, and neither is any code while
    // the switch is off.
    const before = clicks().length;
    assert.equal((await pressed(`${at}?ref=a%20b%3Cc`, on)).status, 303);
    assert.equal(lastCheckout().cancelUrl, `${at}?back=1`);
    assert.equal((await pressed(`${at}?ref=FAN10`, buyEnv())).status, 303);
    assert.equal(lastCheckout().cancelUrl, `${at}?back=1`);
    assert.equal(clicks().length, before);
  } finally {
    bb.restore();
    await killSwitch(false);
  }
});

test("an affiliate's visit gets its own copy of a page, never kept (app#1024)", async () => {
  await liveSite('ws-fanpage', 'fanpage');
  const cache = memoryCache();
  const on: SitesEnv = { ...env, OWNER_AFFILIATES: 'on' };
  const links: Renderer = {
    ...renderer,
    page: async () =>
      '<html><a href="/buy/b1">Buy</a><a href="https://other.example/">Out</a></html>',
  };
  const at = (address: string, worker = on) =>
    serve(
      visitor(address, { headers: { 'User-Agent': IPHONE } }),
      worker,
      links,
      cache
    );

  const plain = await at('https://fanpage.levuche.page/');
  assert.ok(plain.headers.get('ETag'));
  const fan = await at('https://fanpage.levuche.page/?ref=fan10');
  assert.equal(fan.headers.get('X-Levuche-Cache'), 'hit');
  assert.equal(fan.headers.get('Cache-Control'), 'private, no-store');
  assert.equal(fan.headers.get('ETag'), null);
  const html = await fan.text();
  assert.match(html, /href="\/buy\/b1\?ref=FAN10"/);
  assert.match(html, /href="https:\/\/other\.example\/"/);

  // The next visitor's copy is clean, and off is as before.
  const next = await at('https://fanpage.levuche.page/');
  assert.doesNotMatch(await next.text(), /[?&;]ref=/);
  const off = await at('https://fanpage.levuche.page/?ref=fan10', env);
  assert.ok(off.headers.get('ETag'));
  assert.doesNotMatch(await off.text(), /[?&;]ref=/);
});

const PROGRAM_ID = 'a1'.repeat(12);

/** Buildbase's public answer for a program, and its Docs, made up. */
function standInPrograms() {
  const real = globalThis.fetch;
  const asked: { path: string; auth: string | null }[] = [];
  const now = {
    program: (): { status: number; body: unknown } => ({
      status: 200,
      body: {
        _id: PROGRAM_ID,
        owner: { type: 'seller', sellerId: 's1' },
        name: 'Fans',
        description: null,
        kind: 'percent',
        percentBps: 2000,
        fixedAmount: null,
        currency: null,
        holdDays: 30,
        join: 'approval',
        payoutMethods: ['transfer'],
        active: true,
        tiers: [],
      },
    }),
    doc: '',
  };
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    asked.push({
      path: url.pathname,
      auth: new Headers(init?.headers).get('Authorization'),
    });
    if (url.pathname === '/api/docs/path')
      return Response.json({ content: now.doc });
    const { status, body } = now.program();
    return Response.json(body, { status });
  }) as typeof fetch;
  return { now, asked, restore: () => void (globalThis.fetch = real) };
}

test("a page's own affiliate program is public on its address (app#1018)", async () => {
  const { site } = await liveSite('ws-program', 'program-page');
  const bb = standInPrograms();
  const body = '## What you earn\n\nA share of each sale.';
  bb.now.doc = `---\nversion: 1.0\n---\n${body}`;
  const versions = JSON.stringify([
    {
      version: '1.0',
      effectiveAt: '2026-01-01T00:00:00.000Z',
      textHash: await legalTextHash(body),
    },
  ]);
  const on: SitesEnv = {
    ...buyEnv(),
    OWNER_AFFILIATES: 'on',
    FAN_TERMS_VERSIONS: versions,
  } as SitesEnv;
  const home = 'https://program-page.levuche.page';
  const at = (path: string, worker = on, cache?: Cache) =>
    serve(visitor(`${home}/${path}`), worker, renderer, cache);
  const cache = memoryCache();
  const keep = (over: Partial<OwnerProgram> = {}) =>
    keepOwnerPrograms(env.DB, site.id, [
      { id: PROGRAM_ID, name: 'Fans', active: true, open: true, ...over },
    ]);
  try {
    // No program: no page, and no link to one.
    assert.equal((await at('affiliates')).status, 404);
    const before = await at('', on, cache);
    assert.doesNotMatch(await before.text(), / program=/);

    // One open: linked from the page at once, kept copy or not.
    await keep();
    const linked = await at('', on, cache);
    assert.match(
      await linked.text(),
      new RegExp(` program=${home}/affiliates`)
    );
    assert.notEqual(linked.headers.get('ETag'), before.headers.get('ETag'));

    const answer = await at('affiliates');
    assert.equal(answer.status, 200);
    assert.equal(answer.headers.get('Cache-Control'), 'no-store');
    const html = await answer.text();
    assert.match(html, /"pays":"20% of each sale"/);
    assert.match(html, /"holdDays":30/);
    assert.ok(html.includes(`"termsHref":"${home}/affiliates/terms"`));
    assert.ok(html.includes(`/affiliates/join/${PROGRAM_ID}`));
    // Asked as anyone would, without the org key.
    assert.deepEqual(bb.asked.at(-1), {
      path: `/api/v1/guest/org1/affiliate-programs/${PROGRAM_ID}`,
      auth: null,
    });
    // An affiliate's visit keeps its code on the way back to the page.
    assert.match(
      await (await at('affiliates?ref=fan10')).text(),
      /href="\/buy\/b1\?ref=FAN10"/
    );
    assert.match(
      await (await at('sitemap.xml')).text(),
      /program-page\.levuche\.page\/affiliates</
    );

    // The terms, as published; changed text is never shown.
    const terms = await at('affiliates/terms');
    assert.equal(terms.status, 200);
    assert.match(await terms.text(), /"version":"1.0".*A share of each sale/);
    bb.now.doc += ' More.';
    const changed = await at('affiliates/terms');
    assert.equal(changed.status, 503);
    assert.doesNotMatch(await changed.text(), /More\./);

    // Paused a moment ago, another owner's, or Buildbase down.
    bb.now.program = () => ({ status: 404, body: { code: 'NOT_FOUND' } });
    assert.equal((await at('affiliates')).status, 404);
    const seller = { ...{ _id: PROGRAM_ID }, owner: { type: 'app' } };
    bb.now.program = () => ({ status: 200, body: seller });
    assert.equal((await at('affiliates')).status, 404);
    bb.now.program = () => ({ status: 500, body: null });
    const down = await at('affiliates');
    assert.equal(down.status, 503);
    assert.equal(down.headers.get('X-Robots-Tag'), 'noindex');
    assert.match(await down.text(), /"programs":null/);
    bb.now.program = () => {
      throw new TypeError('fetch failed');
    };
    assert.equal((await at('affiliates')).status, 503);

    // Off, or with no terms published: nothing, and Buildbase isn't asked.
    const asked = bb.asked.length;
    for (const worker of [
      { ...on, OWNER_AFFILIATES: undefined },
      { ...on, FAN_TERMS_VERSIONS: undefined },
      { ...on, FAN_TERMS_VERSIONS: 'not a list' },
      { ...on, FAN_TERMS_VERSIONS: undefined, SELLING_SKIP_AGREEMENTS: 'on' },
    ] as SitesEnv[]) {
      assert.equal((await at('affiliates', worker)).status, 404);
      assert.equal((await at('affiliates/terms', worker)).status, 404);
      assert.doesNotMatch(await (await at('', worker)).text(), / program=/);
    }
    assert.equal(bb.asked.length, asked);

    // Closed to new people: the link goes.
    await keep({ open: false });
    assert.equal((await at('affiliates')).status, 404);
    assert.doesNotMatch(await (await at('', on, cache)).text(), / program=/);
  } finally {
    bb.restore();
  }
});

test("a creator's own policy at /affiliates stays there (app#1018)", async () => {
  const { store, site } = await liveSite('ws-own-aff', 'own-affiliates');
  await writtenPolicy('ws-own-aff', site.id, 'affiliates', 'My own words');
  assert.equal(await store.publish(site.id, 'user-1', null), 2);
  await keepOwnerPrograms(env.DB, site.id, [
    { id: 'b2'.repeat(12), name: 'Fans', active: true, open: true },
  ]);
  const bb = standInPrograms();
  try {
    const answer = await serve(
      visitor('https://own-affiliates.levuche.page/affiliates'),
      {
        ...buyEnv(),
        OWNER_AFFILIATES: 'on',
        SELLING_SKIP_AGREEMENTS: 'on',
        BUILDBASE_ENVIRONMENT: 'dev',
      } as SitesEnv,
      renderer
    );
    assert.equal(answer.status, 200);
    assert.match(await answer.text(), /^policy own-affiliates\/affiliates/);
    assert.equal(bb.asked.length, 0);
  } finally {
    bb.restore();
  }
});

test('a product in a list sells like a featured product: buy link, page and checkout', async () => {
  const { blockId } = await sellingSite(
    'buyrow',
    {
      terms: 'https://sam.example/terms',
      refund: 'https://sam.example/refund',
    },
    'pack-row'
  );
  const bb = standInBuildbase();
  await killSwitch(true);
  try {
    const live = await serve(
      new Request('https://buyrow.levuche.page/'),
      buyEnv(),
      renderer
    );
    assert.match(await live.text(), new RegExp(`"buyHref":"/buy/${blockId}"`));
    const at = `https://buyrow.levuche.page/buy/${blockId}`;
    const view = await buyView(await serve(buyer(at), buyEnv(), renderer));
    assert.equal(view.state, 'open');
    assert.equal(view.price?.amount, 1200);
    const pressed = await press(at, { name: 'A', email: 'a@example.com' });
    assert.equal(pressed.status, 303);
    assert.match(
      pressed.headers.get('Location') ?? '',
      /^https:\/\/checkout\.stripe\.com\//
    );
    assert.equal(bb.checkouts().length, 1);
  } finally {
    bb.restore();
    await killSwitch(false);
  }
});

test('one reminder of an unpaid checkout (#279): asked where it can be sent, and only a tick is kept', async () => {
  const contact = { email: 'seller@example.com', address: '1 Test Street' };
  const { site, blockId } = await sellingSite('buyreminds');
  const bb = standInBuildbase();
  await killSwitch(true);
  const on = { ...buyEnv(), BUYER_EMAILS: 'on' };
  const at = `https://buyreminds.levuche.page/buy/${blockId}`;
  const asha = { name: 'Asha', email: 'asha@example.com' };
  const pressed = (id: string, fields: object, worker: SitesEnv) => {
    bb.now.checkout = () => ({
      status: 200,
      body: {
        order: { _id: id },
        url: 'https://checkout.stripe.com/c/pay/cs_test_remind',
        token: 'tok',
      },
    });
    return press(
      at,
      { ...asha, ...fields },
      undefined,
      undefined,
      undefined,
      worker
    );
  };
  const asks = async (worker: SitesEnv) =>
    (
      (await buyView(await serve(buyer(at), worker, renderer))) as {
        remind?: boolean;
      }
    ).remind;
  const kept = async () =>
    (
      await env.DB.prepare(
        `SELECT order_id AS id, wording_version AS words FROM buyer_consents
         WHERE site_id = ?1 AND kind = 'checkout-reminder'`
      )
        .bind(site.id)
        .all()
    ).results;
  try {
    // With no postal address, the email couldn't be sent: no box, no yes.
    assert.equal(await asks(on), undefined);
    await pressed('1a'.repeat(12), { remindMe: 'yes' }, on);
    await env.DB.prepare(
      `UPDATE versions SET snapshot = json_set(snapshot, '$.legal.contact',
         json(?2)) WHERE site_id = ?1`
    )
      .bind(site.id, JSON.stringify(contact))
      .run();
    assert.equal(await asks(on), true);
    assert.equal(await asks(buyEnv()), undefined);
    await pressed('2a'.repeat(12), { remindMe: 'yes' }, buyEnv());
    await pressed('3a'.repeat(12), {}, on);
    await pressed('4a'.repeat(12), { newsConsent: 'yes' }, on);
    assert.deepEqual(await kept(), []);
    assert.equal(
      (await pressed('5a'.repeat(12), { remindMe: 'yes' }, on)).status,
      303
    );
    assert.deepEqual(await kept(), [{ id: '5a'.repeat(12), words: '1' }]);
  } finally {
    bb.restore();
    await killSwitch(false);
  }
});

test('the box for the seller’s emails (#279): off unless switched on, unticked is a no, and a tick is kept by order only', async () => {
  const { site, blockId } = await sellingSite('buyasks');
  const bb = standInBuildbase();
  await killSwitch(true);
  const on = { ...buyEnv(), BUYER_EMAILS: 'on' };
  const order = (id: string) => {
    bb.now.checkout = () => ({
      status: 200,
      body: {
        order: { _id: id },
        url: 'https://checkout.stripe.com/c/pay/cs_test_news',
        token: 'tok',
      },
    });
  };
  const kept = async () =>
    (
      await env.DB.prepare(
        `SELECT * FROM buyer_consents WHERE site_id = ?1 AND kind = 'seller-news'`
      )
        .bind(site.id)
        .all<Record<string, string>>()
    ).results;
  const asha = { name: 'Asha', email: 'asha@example.com' };
  const pressed = (fields: Record<string, string>, worker: SitesEnv) =>
    press(at, fields, undefined, undefined, undefined, worker);
  const at = `https://buyasks.levuche.page/buy/${blockId}`;
  const drawn = async (worker: SitesEnv) =>
    (await buyView(await serve(buyer(at), worker, renderer))) as {
      news?: boolean;
    };
  try {
    // Off (production until the owner turns it on): no box, and a tick
    // posted anyway keeps nothing.
    assert.equal((await drawn(buyEnv())).news, undefined);
    assert.equal((await drawn({ ...on, BUYER_EMAILS: 'yes' })).news, undefined);
    order('a'.repeat(24));
    assert.equal(
      (await pressed({ ...asha, newsConsent: 'yes' }, buyEnv())).status,
      303
    );
    assert.deepEqual(await kept(), []);

    // On: the box shows. Left empty, or with any other value, it's a no.
    assert.equal((await drawn(on)).news, true);
    order('b'.repeat(24));
    assert.equal((await pressed(asha, on)).status, 303);
    order('c'.repeat(24));
    await pressed({ ...asha, newsConsent: 'on' }, on);
    // A tick on a form drawn again, or on a checkout that didn't start.
    await pressed({ name: 'Asha', email: 'nope', newsConsent: 'yes' }, on);
    bb.now.checkout = () => ({
      status: 409,
      body: { code: 'SELLER_CANNOT_SELL' },
    });
    await pressed({ ...asha, newsConsent: 'yes' }, on);
    assert.deepEqual(await kept(), []);

    // Ticked: kept by order, with the words' version and no buyer details;
    // Buildbase is told nothing about it.
    order('d'.repeat(24));
    assert.equal(
      (await pressed({ ...asha, newsConsent: 'yes' }, on)).status,
      303
    );
    const [row, ...more] = await kept();
    assert.equal(more.length, 0);
    assert.equal(row.order_id, 'd'.repeat(24));
    assert.equal(row.block_id, blockId);
    assert.equal(row.wording_version, '1');
    assert.doesNotMatch(JSON.stringify(row), /asha/i);
    assert.doesNotMatch(
      JSON.stringify(bb.checkouts().at(-1)?.body),
      /news|consent/i
    );

    // A yes that can't be kept never stops the sale.
    const error = console.error;
    const logged: string[] = [];
    console.error = (...args: unknown[]) => void logged.push(args.join(' '));
    const DB = new Proxy(env.DB, {
      get(target, key) {
        const value = Reflect.get(target, key) as unknown;
        if (key === 'prepare')
          return (sql: string) => {
            if (sql.includes('INTO buyer_consents'))
              throw new TypeError('down');
            return target.prepare(sql);
          };
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    order('e'.repeat(24));
    const through = await pressed(
      { ...asha, newsConsent: 'yes' },
      { ...on, DB }
    ).finally(() => {
      console.error = error;
    });
    assert.equal(through.status, 303);
    assert.equal((await kept()).length, 1);
    assert.ok(logged.some((line) => line.includes('was not kept (TypeError)')));
    assert.ok(logged.every((line) => !line.includes('asha')));
  } finally {
    bb.restore();
    await killSwitch(false);
  }
});

test('a tip is taken from everywhere but the closed places, by region too', async () => {
  const { blockId } = await tipSite('tipanywhere');
  const bb = standInBuildbase();
  bb.now.tip = true;
  await killSwitch(true);
  try {
    const at = `https://tipanywhere.levuche.page/buy/${blockId}`;
    const from = async (country: string, regionCode?: string) => {
      const request = new Request(at);
      Object.defineProperty(request, 'cf', { value: { country, regionCode } });
      return (await buyView(await serve(request, buyEnv(), renderer))).state;
    };
    for (const country of ['US', 'DE', 'GB', 'IN', 'BR', 'MX', 'UA'])
      assert.equal(await from(country), 'open', country);
    for (const country of ['CU', 'IR', 'KP', 'SY', 'RU', 'BY', 'XX'])
      assert.equal(await from(country), 'not-sold-here', country);
    // Crimea, Sevastopol, Donetsk and Luhansk; Kyiv is open.
    for (const region of ['43', '40', '14', '09'])
      assert.equal(await from('UA', region), 'not-sold-here', region);
    assert.equal(await from('UA', '30'), 'open');
  } finally {
    bb.restore();
    await killSwitch(false);
  }
});

test('a tip (#361): ?amount= only prefills, the press checks it again, and the message is kept once the checkout starts', async () => {
  const { site, blockId } = await tipSite('buytip');
  const bb = standInBuildbase();
  bb.now.tip = true;
  const order = 'e'.repeat(24);
  bb.now.checkout = () => ({
    status: 200,
    body: {
      order: { _id: order },
      url: 'https://checkout.stripe.com/c/pay/cs_test_tip',
      token: 'tok',
    },
  });
  await killSwitch(true);
  const kept = async () =>
    (
      await env.DB.prepare(
        'SELECT order_id AS orderId, message FROM tip_messages WHERE site_id = ?1'
      )
        .bind(site.id)
        .all<{ orderId: string; message: string }>()
    ).results;
  try {
    // The live page knows the most too, so it links only amounts within.
    const live = await serve(
      new Request('https://buytip.levuche.page/'),
      buyEnv(),
      renderer
    );
    assert.match(await live.text(), /"maximum":5000/);

    const at = `https://buytip.levuche.page/buy/${blockId}`;
    type TipView = {
      state: string;
      tip?: boolean;
      values?: { amount?: string; message?: string };
      invalid?: { amount?: string; message?: boolean };
    };
    const look = async (address: string) =>
      (await buyView(
        await serve(buyer(address), buyEnv(), renderer)
      )) as unknown as TipView;
    const prefilled = await look(`${at}?amount=500`);
    assert.equal(prefilled.state, 'open');
    assert.equal(prefilled.tip, true);
    assert.equal(prefilled.values?.amount, '5.00');
    // Under the least, or not minor units: the box starts empty.
    for (const asked of ['200', '5.00', 'x'])
      assert.equal(
        (await look(`${at}?amount=${asked}`)).values?.amount,
        undefined,
        asked
      );
    assert.equal(bb.checkouts().length, 0);

    // Under the least: the form again, nothing started, nothing kept.
    const low = await press(at, {
      name: 'Fan',
      email: 'fan@example.com',
      amount: '2.00',
      'q.message': 'Hi',
    });
    assert.equal(low.status, 422);
    const lowView = (await buyView(low)) as unknown as TipView;
    assert.equal(lowView.invalid?.amount, 'too-low');
    assert.equal(lowView.values?.message, 'Hi');
    // A message past 300 characters: the same.
    const long = await press(at, {
      name: 'Fan',
      email: 'fan@example.com',
      amount: '5.00',
      'q.message': 'x'.repeat(301),
    });
    assert.equal(long.status, 422);
    assert.equal(
      ((await buyView(long)) as unknown as TipView).invalid?.message,
      true
    );
    assert.equal(bb.checkouts().length, 0);
    assert.deepEqual(await kept(), []);
    // A refused press never reads the item afresh: with the cache on, the
    // look fills it and the empty press reads nothing more from Buildbase.
    const cached: SitesEnv = { ...buyEnv(), BUY_ITEM_CACHE_SECONDS: '60' };
    const itemReads = () =>
      bb.calls.filter((one) => one.path.startsWith('/api/v1/public/items/'))
        .length;
    await serve(buyer(at), cached, renderer);
    const readsBefore = itemReads();
    const empty = await press(
      at,
      { name: '', email: '', amount: '' },
      undefined,
      undefined,
      undefined,
      cached
    );
    assert.equal(empty.status, 422);
    assert.equal(itemReads(), readsBefore);

    // A checkout that answers an address buyers may not be sent to keeps
    // no message: the fan never reached a payment.
    bb.now.checkout = () => ({
      status: 200,
      body: {
        order: { _id: 'd'.repeat(24) },
        url: 'https://elsewhere.example/pay',
        token: 'tok',
      },
    });
    const stray = await press(at, {
      name: 'Fan',
      email: 'fan@example.com',
      amount: '5.00',
      'q.message': 'Hi',
    });
    assert.equal(stray.status, 502);
    assert.deepEqual(await kept(), []);
    bb.now.checkout = () => ({
      status: 200,
      body: {
        order: { _id: order },
        url: 'https://checkout.stripe.com/c/pay/cs_test_tip',
        token: 'tok',
      },
    });

    // A tip that fits: Buildbase gets the amount, never the message, which
    // is kept by order id once the checkout started.
    const sent = await press(at, {
      name: 'Fan',
      email: 'fan@example.com',
      amount: '5.00',
      'q.message': '  Thanks for the songs  ',
    });
    assert.equal(sent.status, 303);
    assert.equal(bb.checkouts().length, 2);
    const body = bb.checkouts()[1].body as Record<string, unknown>;
    assert.equal(body.amount, 500);
    assert.doesNotMatch(JSON.stringify(body), /songs/);
    assert.deepEqual(await kept(), [
      { orderId: order, message: 'Thanks for the songs' },
    ]);

    // Back from the payment page, the amount and the message are there.
    const Cookie = sent.headers
      .getSetCookie()
      .map((one) => one.split(';')[0])
      .join('; ');
    const back = await buyView(
      await serve(
        buyer(String(body.cancelUrl), { headers: { Cookie } }),
        buyEnv(),
        renderer
      )
    );
    assert.deepEqual(back.values, {
      name: 'Fan',
      email: 'fan@example.com',
      amount: '5.00',
      message: '  Thanks for the songs  ',
    });

    // A tip with no message keeps none.
    bb.now.checkout = () => ({
      status: 200,
      body: {
        order: { _id: 'f'.repeat(24) },
        url: 'https://checkout.stripe.com/c/pay/cs_test_tip2',
        token: 'tok',
      },
    });
    const quiet = await press(at, {
      name: 'Fan',
      email: 'fan@example.com',
      amount: '10.00',
    });
    assert.equal(quiet.status, 303);
    assert.equal((await kept()).length, 1);
  } finally {
    bb.restore();
    await killSwitch(false);
  }
});

test('the check after a deploy says whether selling is set up, as yes or no only (#772)', async () => {
  const health = async (
    worker: SitesEnv,
    address = 'https://levuche.page/_health'
  ) => {
    const response = await serve(new Request(address), worker, renderer);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    const text = await response.text();
    // Never a setting's value.
    assert.doesNotMatch(text, /secret|org1|stripe|bb\.test/);
    return JSON.parse(text) as Record<string, unknown>;
  };
  await killSwitch(true);
  try {
    assert.deepEqual(await health(buyEnv()), {
      selling: true,
      checkoutHosts: true,
      buildbaseKey: true,
      claimLimiter: false,
      killSwitch: true,
      ready: true,
    });
    // The dev host answers it too.
    assert.equal(
      (
        await health(
          { ...buyEnv(), SITES_PATH_HOST: 'sites-dev.levuche.com' },
          'https://sites-dev.levuche.com/_health'
        )
      ).ready,
      true
    );
  } finally {
    await killSwitch(false);
  }
  // Each missing setting is named, and the kill switch is only reported.
  assert.deepEqual(await health({ ...buyEnv(), CHECKOUT_HOSTS: '' }), {
    selling: true,
    checkoutHosts: false,
    buildbaseKey: true,
    claimLimiter: false,
    killSwitch: false,
    ready: false,
  });
  assert.equal(
    (await health({ ...buyEnv(), BUILDBASE_API_TOKEN: undefined }))
      .buildbaseKey,
    false
  );
  assert.equal(
    (await health({ ...buyEnv(), SELLING: undefined })).ready,
    false
  );
  // A creator's page keeps the address for itself.
  const own = await serve(
    new Request('https://buysam.levuche.page/_health'),
    buyEnv(),
    renderer
  );
  assert.doesNotMatch(own.headers.get('Content-Type') ?? '', /json/);
});

const ORDER_ID = 'a'.repeat(24);
const ORDER_TOKEN = 'tok_'.padEnd(32, 'x');
const GRANT_ID = 'b'.repeat(24);
const FILE_ID = 'c'.repeat(24);

/**
 * Buildbase as the order page asks it (#191): one guest order, read by its
 * token, and a download link for one of its files. MADE UP throughout.
 */
function standInOrders(workspaceId: string) {
  const calls: { method: string; path: string; token: string | null }[] = [];
  const now = {
    status: 200,
    order: (): Record<string, unknown> => ({
      _id: ORDER_ID,
      checkout: 'complete',
      paymentStatus: 'paid',
      buyer: { type: 'guest', id: null, email: 'buyer@example.com' },
      seller: {
        id: 'e'.repeat(24),
        subject: { type: 'workspace', id: workspaceId },
        displayName: 'Sam',
      },
      currency: 'USD',
      total: 1200,
      refunded: 0,
      dispute: null,
      lines: [{ itemId: ITEM_ID, itemTitle: 'Wallpapers' }],
      holdings: [
        {
          _id: GRANT_ID,
          kind: 'file',
          state: 'available',
          title: 'Files',
          content: {
            releases: [
              {
                version: '1',
                publishedAt: '2026-01-01T00:00:00Z',
                files: [{ _id: FILE_ID, name: 'wallpapers.zip' }],
              },
            ],
          },
        },
      ],
    }),
    download: 'https://bb.test/api/v1/downloads/org1?t=five-minutes',
    /** The invoice Buildbase gives, or null for none. MADE UP. */
    invoice: '%PDF-1.4\n%%EOF\n' as string | null,
    /** The product as it is now, or null when it's gone. MADE UP. */
    item: { summary: 'Twelve made-up wallpapers.' } as null | {
      summary?: string;
    },
    /** Buildbase's refusal of a download, when set. */
    refusal: null as null | { status: number; code: string },
    /** Buildbase's refusal to email the invoice, when set. */
    sending: null as null | { status: number; code: string },
  };
  // As Buildbase answers it: the order, with its holdings beside it (#794).
  const asBuildbase = ({ holdings, ...order }: Record<string, unknown>) => ({
    order,
    holdings,
    subscription: null,
  });
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const headers = new Headers(init?.headers);
    const token = headers.get('x-order-token');
    // The app's server asks for the same, by its key and for one visitor.
    const asServer = '/api/v1/server/commerce/guest/orders/';
    if (
      url.pathname.startsWith(asServer) &&
      headers.get('authorization') === 'Bearer org1:secret' &&
      headers.get('x-buyer-ip')
    )
      url.pathname = url.pathname.replace(
        asServer,
        '/api/v1/guest/org1/orders/'
      );
    calls.push({ method: init?.method ?? 'GET', path: url.pathname, token });
    const json = (status: number, value: unknown) =>
      new Response(JSON.stringify(value), {
        status,
        headers: { 'Content-Type': 'application/json' },
      });
    // The product itself is read as the buy page reads it, with no token.
    if (url.pathname === '/api/v1/public/token/exchange')
      return json(200, { sessionId: 'server-1', expiresIn: 600 });
    if (url.pathname === `/api/v1/public/items/${ITEM_ID}`)
      return now.item
        ? json(200, {
            _id: ITEM_ID,
            title: 'Wallpapers',
            status: 'published',
            typeKey: 'download',
            seller: { subject: { type: 'workspace', id: workspaceId } },
            variants: [],
            ...now.item,
          })
        : json(404, { code: 'NOT_FOUND' });
    if (token !== ORDER_TOKEN) return json(404, { code: 'ORDER_NOT_FOUND' });
    if (url.pathname === `/api/v1/guest/org1/orders/${ORDER_ID}`)
      return now.status === 200
        ? json(200, asBuildbase(now.order()))
        : json(now.status, { code: 'NO' });
    if (url.pathname === `/api/v1/guest/org1/orders/${ORDER_ID}/invoice/send`)
      return now.sending
        ? json(now.sending.status, { code: now.sending.code })
        : json(200, { sentTo: 's•••@example.com' });
    if (url.pathname === `/api/v1/guest/org1/orders/${ORDER_ID}/invoice.pdf`)
      return now.invoice === 'by-email'
        ? json(403, { code: 'INVOICE_BY_EMAIL', sentTo: 's•••@example.com' })
        : now.invoice === null
          ? json(404, { success: false, message: 'No invoice' })
          : now.invoice === 'no-issuer'
            ? json(409, {
                error: true,
                message: 'The seller has not set up invoices yet.',
                code: 'INVOICE_UNAVAILABLE',
                problems: [{ path: 'invoice', code: 'no_issuer', message: '' }],
              })
            : new Response(now.invoice, {
                status: 200,
                headers: { 'Content-Type': 'application/pdf' },
              });
    if (url.pathname === `/api/v1/guest/org1/orders/${ORDER_ID}/downloads`)
      return now.refusal
        ? json(now.refusal.status, { code: now.refusal.code })
        : json(200, { url: now.download, expiresAt: '2026-01-01' });
    return json(404, { code: 'NOT_FOUND' });
  }) as typeof fetch;
  return {
    calls,
    now,
    restore: () => {
      globalThis.fetch = real;
    },
  };
}

const orderQuery = (token = ORDER_TOKEN) => `?order=${ORDER_ID}&token=${token}`;

const orderOf = async (response: Response) => {
  const text = await response.text();
  assert.match(text, /^order /);
  return JSON.parse(text.replace(/^order \S+ /, '')) as {
    url: string;
    order: {
      standing: string;
      files: { name: string }[];
      seller: string;
      soldBy?: {
        name: string;
        legalName: string | null;
        address: string | null;
      } | null;
    } | null;
    consent: boolean;
    footer: number;
    summary?: string;
    fileNote?: string;
  };
};

test('the order page says what was bought in the product’s summary, and shows without it (#1038)', async () => {
  await sellingSite('aboutsam');
  const bb = standInOrders('ws-aboutsam');
  const at = `https://aboutsam.levuche.page/order${orderQuery()}`;
  const read = async () => {
    forgetBuyReads();
    const response = await serve(new Request(at), buyEnv(), renderer);
    assert.equal(response.status, 200);
    return orderOf(response);
  };
  const items = () =>
    bb.calls.filter((one) => one.path.startsWith('/api/v1/public/items/'));
  try {
    assert.equal((await read()).summary, 'Twelve made-up wallpapers.');
    // The order's token never goes with the product's read.
    assert.deepEqual(
      items().map((one) => one.token),
      [null]
    );
    // None written, or the product gone: the order shows all the same.
    bb.now.item = {};
    assert.equal((await read()).summary, undefined);
    bb.now.item = null;
    const gone = await read();
    assert.equal(gone.summary, undefined);
    assert.equal(gone.order?.standing, 'paid');
    // Not asked for a tip, whose page is a thank-you.
    const before = items().length;
    const order = bb.now.order;
    bb.now.order = () => ({
      ...order(),
      lines: [{ itemId: ITEM_ID, itemTitle: 'A tip', typeKey: 'tip' }],
    });
    bb.now.item = { summary: 'Not shown' };
    assert.equal((await read()).summary, undefined);
    assert.equal(items().length, before);
  } finally {
    forgetBuyReads();
    bb.restore();
  }
});

test('the order page says who sold it as they were that day, and an earlier order by its shown name (#1554)', async () => {
  await sellingSite('soldbysam');
  const bb = standInOrders('ws-soldbysam');
  const at = `https://soldbysam.levuche.page/order${orderQuery()}`;
  const read = async () => {
    forgetBuyReads();
    const response = await serve(new Request(at), buyEnv(), renderer);
    assert.equal(response.status, 200);
    return orderOf(response);
  };
  const logged: string[] = [];
  const was = { log: console.log, error: console.error };
  console.log = (...args: unknown[]) => logged.push(args.join(' '));
  console.error = (...args: unknown[]) => logged.push(args.join(' '));
  try {
    // An earlier order (or an older Buildbase): the shown name alone.
    const earlier = await read();
    assert.equal(earlier.order?.seller, 'Sam');
    assert.equal(earlier.order?.soldBy, null);
    // Paid while Buildbase asked who sells: the names and address of that
    // day, MADE UP, and never in a log.
    const order = bb.now.order;
    bb.now.order = () => ({
      ...order(),
      sellerAtSale: {
        displayName: 'Sam',
        legalName: 'Made Up Sam Person',
        address: '1 Made Up Road\nTown',
        country: 'US',
        region: null,
      },
    });
    const named = await read();
    assert.deepEqual(named.order?.soldBy, {
      name: 'Sam',
      legalName: 'Made Up Sam Person',
      address: '1 Made Up Road\nTown',
    });
    const said = logged.join('\n');
    assert.equal(said.includes('Made Up Sam Person'), false);
    assert.equal(said.includes('Made Up Road'), false);
  } finally {
    console.log = was.log;
    console.error = was.error;
    forgetBuyReads();
    bb.restore();
  }
});

test('the order page reads the order by its token, drawn for one buyer (#191)', async () => {
  await sellingSite('ordersam');
  const bb = standInOrders('ws-ordersam');
  try {
    const at = `https://ordersam.levuche.page/order${orderQuery()}`;
    const response = await serve(new Request(at), buyEnv(), renderer);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer');
    assert.match(response.headers.get('X-Robots-Tag') ?? '', /noindex/);
    // It posts only to itself (the download), runs no script and can't be
    // framed (#357).
    const policy = response.headers.get('Content-Security-Policy') ?? '';
    assert.match(policy, /form-action 'self';/);
    assert.match(policy, /frame-ancestors 'none'/);
    assert.doesNotMatch(policy, /script-src/);
    assert.equal(response.headers.get('Refresh'), null);
    const drawn = await orderOf(response);
    assert.equal(drawn.url, 'https://ordersam.levuche.page/order');
    assert.equal(drawn.order?.standing, 'paid');
    assert.equal(drawn.order?.seller, 'Sam');
    assert.deepEqual(
      drawn.order?.files.map((one) => one.name),
      ['wallpapers.zip']
    );
    assert.equal(drawn.consent, false);
    // The token went in a header, never in Buildbase's address.
    assert.equal(bb.calls[0].token, ORDER_TOKEN);
    assert.equal(bb.calls[0].path, `/api/v1/guest/org1/orders/${ORDER_ID}`);

    // A wrong token, or no order at all, is no order: Buildbase is asked
    // only when the link could be one.
    const wrong = await serve(
      new Request(
        `https://ordersam.levuche.page/order${orderQuery('nope-nope-nope')}`
      ),
      buyEnv(),
      renderer
    );
    assert.equal(wrong.status, 404);
    assert.equal((await orderOf(wrong)).order, null);
    const asked = bb.calls.length;
    const bare = await serve(
      new Request('https://ordersam.levuche.page/order'),
      buyEnv(),
      renderer
    );
    assert.equal(bare.status, 404);
    assert.equal(bb.calls.length, asked);

    // Still being paid: the page reloads itself.
    const paid = bb.now.order;
    bb.now.order = () => ({
      ...paid(),
      checkout: 'open',
      paymentStatus: 'unpaid',
    });
    const waiting = await serve(new Request(at), buyEnv(), renderer);
    assert.equal(waiting.headers.get('Refresh'), '3');
    const shown = await orderOf(waiting);
    assert.equal(shown.order?.standing, 'confirming');
    assert.deepEqual(shown.order?.files, []);
  } finally {
    bb.restore();
  }
});

test('an order another seller sold is no order on this page (#191)', async () => {
  await sellingSite('orderother');
  const bb = standInOrders('ws-someone-else');
  try {
    const response = await serve(
      new Request(`https://orderother.levuche.page/order${orderQuery()}`),
      buyEnv(),
      renderer
    );
    assert.equal(response.status, 404);
    assert.equal((await orderOf(response)).order, null);
    // Nor its files.
    const file = await serve(
      new Request(
        `https://orderother.levuche.page/order/file${orderQuery()}&grant=${GRANT_ID}&file=${FILE_ID}`
      ),
      buyEnv(),
      renderer
    );
    assert.equal(file.status, 404);
    assert.ok(!bb.calls.some((one) => one.path.endsWith('/downloads')));
  } finally {
    bb.restore();
  }
});

test('a download goes on to Buildbase’s five-minute link, and nowhere else (#191)', async () => {
  await sellingSite('orderfile');
  const bb = standInOrders('ws-orderfile');
  try {
    const at = (file = FILE_ID) =>
      new Request(
        `https://orderfile.levuche.page/order/file${orderQuery()}&grant=${GRANT_ID}&file=${file}`
      );
    const response = await serve(at(), buyEnv(), renderer);
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('Location'), bb.now.download);
    assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer');
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    const posted = bb.calls.find((one) => one.path.endsWith('/downloads'));
    assert.equal(posted?.method, 'POST');
    assert.equal(posted?.token, ORDER_TOKEN);

    // A file the order doesn't give asks Buildbase for nothing.
    const before = bb.calls.length;
    assert.equal(
      (await serve(at('d'.repeat(24)), buyEnv(), renderer)).status,
      404
    );
    assert.ok(
      !bb.calls.slice(before).some((one) => one.path.endsWith('/downloads'))
    );

    // A link that isn't Buildbase's own download address isn't followed.
    bb.now.download = 'https://evil.example/api/v1/downloads/x';
    assert.equal((await serve(at(), buyEnv(), renderer)).status, 404);
  } finally {
    bb.restore();
  }
});

test('a download comes from the order page only, counted, and its refusals are said (#357)', async () => {
  await sellingSite('orderguard');
  const bb = standInOrders('ws-orderguard');
  const downloads = () =>
    bb.calls.filter((one) => one.path.endsWith('/downloads')).length;
  try {
    const at = (headers: Record<string, string> = {}, token = ORDER_TOKEN) =>
      new Request(
        `https://orderguard.levuche.page/order/file${orderQuery(token)}&grant=${GRANT_ID}&file=${FILE_ID}`,
        { headers: { 'CF-Connecting-IP': '203.0.113.9', ...headers } }
      );

    // Sent from another site, by the browser's word or its Origin: refused
    // before Buildbase is asked anything.
    for (const headers of [
      { 'Sec-Fetch-Site': 'cross-site' },
      { Origin: 'https://evil.example' },
    ] as Record<string, string>[]) {
      const refused = await serve(at(headers), buyEnv(), renderer);
      assert.equal(refused.status, 403);
      assert.equal(refused.headers.get('Cache-Control'), 'no-store');
    }
    assert.equal(bb.calls.length, 0);

    // From the order page itself, or opened from the receipt: given.
    for (const headers of [
      { 'Sec-Fetch-Site': 'same-origin' },
      { 'Sec-Fetch-Site': 'none' },
      { Origin: 'https://orderguard.levuche.page' },
    ] as Record<string, string>[])
      assert.equal((await serve(at(headers), buyEnv(), renderer)).status, 303);

    // A wrong token makes no downloads call.
    const before = downloads();
    assert.equal(
      (await serve(at({}, 'nope-nope-nope'), buyEnv(), renderer)).status,
      404
    );
    assert.equal(downloads(), before);

    // Too many from one visitor: counted per page and address, before any
    // read.
    const keys: string[] = [];
    const limited = {
      ...buyEnv(),
      DOWNLOAD_LIMITER: {
        limit: async ({ key }: { key: string }) => {
          keys.push(key);
          return { success: false };
        },
      },
    };
    const asked = bb.calls.length;
    const slow = await serve(at(), limited, renderer);
    assert.equal(slow.status, 429);
    assert.equal(slow.headers.get('Retry-After'), '60');
    assert.equal(bb.calls.length, asked);
    assert.match(keys[0], /:203\.0\.113\.9$/);

    // Every download used, or the file gone: the order page says so, with
    // the order still there.
    bb.now.refusal = { status: 403, code: 'DOWNLOAD_LIMIT_REACHED' };
    const usedUp = await serve(at(), buyEnv(), renderer);
    assert.equal(usedUp.status, 403);
    const shown = await orderOf(usedUp);
    assert.equal(shown.fileNote, 'used-up');
    assert.equal(shown.order?.standing, 'paid');
    bb.now.refusal = { status: 404, code: 'FILE_NOT_FOUND' };
    const gone = await serve(at(), buyEnv(), renderer);
    assert.equal(gone.status, 410);
    assert.equal((await orderOf(gone)).fileNote, 'gone');
    // Any other refusal finds no order.
    bb.now.refusal = { status: 404, code: 'ORDER_NOT_FOUND' };
    const none = await serve(at(), buyEnv(), renderer);
    assert.equal(none.status, 404);
    assert.equal((await orderOf(none)).order, null);
  } finally {
    bb.restore();
  }
});

test('a while after paying, the invoice goes to the order’s own email', async () => {
  await sellingSite('orderbymail');
  const bb = standInOrders('ws-orderbymail');
  const order = bb.now.order;
  bb.now.order = () => ({
    ...order(),
    buyer: { email: 's•••@example.com', name: null },
  });
  const sends = () =>
    bb.calls.filter((one) => one.path.endsWith('/invoice/send'));
  const at = 'https://orderbymail.levuche.page/order';
  const press = (
    headers: Record<string, string> = {},
    form: Record<string, string> = { order: ORDER_ID, token: ORDER_TOKEN }
  ) =>
    serve(
      new Request(`${at}/invoice-email`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          ...headers,
        },
        body: new URLSearchParams(form).toString(),
      }),
      buyEnv(),
      renderer
    );
  try {
    // An old link to the download goes to the order.
    bb.now.invoice = 'by-email';
    const old = await serve(
      new Request(`${at}/invoice${orderQuery()}`),
      buyEnv(),
      renderer
    );
    assert.equal(old.status, 303);
    assert.equal(old.headers.get('Location'), `/order${orderQuery()}`);
    assert.equal(sends().length, 0);

    // The page's own form sends it, and goes back to the order.
    const sent = await press({ Origin: 'null' });
    assert.equal(sent.status, 303);
    assert.equal(
      sent.headers.get('Location'),
      `/order${orderQuery()}&done=invoice`
    );
    assert.equal(sends().length, 1);
    assert.equal(sends()[0].token, ORDER_TOKEN);
    const back = await orderOf(
      await serve(
        new Request(`${at}${orderQuery()}&done=invoice`),
        buyEnv(),
        renderer
      )
    );
    assert.equal(back.fileNote, 'invoice-sent');
    // Opening the order again sends nothing more.
    assert.equal(sends().length, 1);

    // Sent as often as it may be: said on the order.
    bb.now.sending = { status: 429, code: 'RECEIPT_LIMITED' };
    const often = await press();
    assert.equal(often.status, 429);
    assert.equal((await orderOf(often)).fileNote, 'invoice-limit');
    // Too many calls at once, or no answer: try again in a moment.
    bb.now.sending = { status: 429, code: 'GUEST_CHECKOUT_LIMITED' };
    assert.equal((await press()).status, 503);
    bb.now.sending = { status: 409, code: 'INVOICE_UNAVAILABLE' };
    const none = await press();
    assert.equal(none.status, 404);
    assert.equal((await orderOf(none)).fileNote, 'no-invoice');

    // Never by opening an address, from another site or by a wrong link.
    const before = sends().length;
    const opened = await serve(
      new Request(`${at}/invoice-email${orderQuery()}`),
      buyEnv(),
      renderer
    );
    assert.equal(opened.status, 405);
    assert.equal((await press({ Origin: 'https://evil.example' })).status, 403);
    assert.equal(
      (await press({}, { order: ORDER_ID, token: 'nope-nope-nope' })).status,
      404
    );
    assert.equal(sends().length, before);
  } finally {
    bb.restore();
  }
});

test('the invoice comes from the order page only, as a PDF, and a missing one is said (#357)', async () => {
  await sellingSite('orderbill');
  const bb = standInOrders('ws-orderbill');
  const invoices = () =>
    bb.calls.filter((one) => one.path.endsWith('/invoice.pdf'));
  try {
    const at = (headers: Record<string, string> = {}, token = ORDER_TOKEN) =>
      new Request(
        `https://orderbill.levuche.page/order/invoice${orderQuery(token)}`,
        { headers: { 'CF-Connecting-IP': '203.0.113.9', ...headers } }
      );

    // The order page links it, by the order's own path.
    const page = await orderOf(
      await serve(
        new Request(`https://orderbill.levuche.page/order${orderQuery()}`),
        buyEnv(),
        renderer
      )
    );
    assert.equal(page.order?.standing, 'paid');

    // Given as a PDF to save, read by the token in a header.
    const pdf = await serve(
      at({ 'Sec-Fetch-Site': 'same-origin' }),
      buyEnv(),
      renderer
    );
    assert.equal(pdf.status, 200);
    assert.equal(pdf.headers.get('Content-Type'), 'application/pdf');
    assert.equal(
      pdf.headers.get('Content-Disposition'),
      'attachment; filename="invoice.pdf"'
    );
    assert.equal(pdf.headers.get('Cache-Control'), 'no-store');
    assert.equal(pdf.headers.get('Referrer-Policy'), 'no-referrer');
    assert.equal(pdf.headers.get('X-Content-Type-Options'), 'nosniff');
    assert.match(await pdf.text(), /^%PDF-/);
    assert.equal(invoices().at(-1)?.token, ORDER_TOKEN);

    // From another site: refused before Buildbase is asked anything.
    const asked = bb.calls.length;
    for (const headers of [
      { 'Sec-Fetch-Site': 'cross-site' },
      { Origin: 'https://evil.example' },
    ] as Record<string, string>[])
      assert.equal((await serve(at(headers), buyEnv(), renderer)).status, 403);
    assert.equal(bb.calls.length, asked);

    // A wrong token asks for no invoice and finds no order.
    const before = invoices().length;
    const wrong = await serve(at({}, 'nope-nope-nope'), buyEnv(), renderer);
    assert.equal(wrong.status, 404);
    assert.equal((await orderOf(wrong)).order, null);
    assert.equal(invoices().length, before);

    // Not a PDF, none from Buildbase, or a seller with no invoice details
    // (409 INVOICE_UNAVAILABLE, #798): the order page says so.
    for (const invoice of ['<html>not a pdf</html>', null, 'no-issuer']) {
      bb.now.invoice = invoice;
      const none = await serve(at(), buyEnv(), renderer);
      assert.equal(none.status, 404);
      const shown = await orderOf(none);
      assert.equal(shown.fileNote, 'no-invoice');
      assert.equal(shown.order?.standing, 'paid');
    }

    // Refunded in full: no invoice is asked for.
    bb.now.invoice = '%PDF-1.4\n%%EOF\n';
    const order = bb.now.order;
    bb.now.order = () => ({
      ...order(),
      paymentStatus: 'refunded',
      refunded: 1200,
    });
    const refunded = invoices().length;
    const gone = await serve(at(), buyEnv(), renderer);
    assert.equal((await orderOf(gone)).fileNote, 'no-invoice');
    assert.equal(invoices().length, refunded);
  } finally {
    bb.restore();
  }
});

test('a paused page still gives its buyers their order; Buildbase down asks again (#191)', async () => {
  const { site } = await sellingSite('orderpaused');
  await env.DB.prepare(`UPDATE sites SET status = 'paused' WHERE id = ?1`)
    .bind(site.id)
    .run();
  const bb = standInOrders('ws-orderpaused');
  try {
    const at = `https://orderpaused.levuche.page/order${orderQuery()}`;
    // The page itself is paused.
    const page = await serve(
      new Request('https://orderpaused.levuche.page/'),
      buyEnv(),
      renderer
    );
    assert.equal(await page.text(), 'missing paused');
    const response = await serve(new Request(at), buyEnv(), renderer);
    assert.equal(response.status, 200);
    const drawn = await orderOf(response);
    assert.equal(drawn.order?.standing, 'paid');

    bb.now.status = 500;
    const busy = await serve(new Request(at), buyEnv(), renderer);
    assert.equal(busy.status, 503);
    assert.equal(busy.headers.get('Cache-Control'), 'no-store');
  } finally {
    bb.restore();
  }
});

test('levuche.page/order sends the buyer on to the page that sold it (#191)', async () => {
  await sellingSite('orderapex');
  const bb = standInOrders('ws-orderapex');
  try {
    const response = await serve(
      new Request(`https://levuche.page/order${orderQuery()}`),
      buyEnv(),
      renderer
    );
    assert.equal(response.status, 303);
    assert.equal(
      response.headers.get('Location'),
      `https://orderapex.levuche.page/order${orderQuery()}`
    );
    assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer');

    // On the dev Worker, at its root, to the page under its path.
    const dev = await serve(
      new Request(`https://sites-dev.example/order${orderQuery()}`),
      { ...buyEnv(), SITES_PATH_HOST: 'sites-dev.example' },
      renderer
    );
    assert.equal(
      dev.headers.get('Location'),
      `https://sites-dev.example/orderapex/order${orderQuery()}`
    );

    // A seller with no page found: the order on Levuche's own page.
    bb.restore();
    const lost = standInOrders('ws-nobody');
    const neutral = await serve(
      new Request(`https://levuche.page/order${orderQuery()}`),
      buyEnv(),
      renderer
    );
    assert.equal(neutral.status, 200);
    const drawn = await orderOf(neutral);
    assert.equal(drawn.order?.seller, 'Sam');
    assert.equal(drawn.url, 'https://levuche.page/order');
    lost.restore();
  } finally {
    bb.restore();
  }
});

test('a page inside another is served at its address, on both hosts (#22)', async () => {
  const workspaceId = 'ws-inside';
  const store = siteStore(env.DB, { workspaceId });
  const pages = pageStore(env.DB, { workspaceId });
  const site = await store.create('inside-page', starterBlocks('inside-page'));
  assert.ok(site);
  for (const path of ['shop', 'shop/cakes'])
    await pages.add(site.id, { title: path, path }, [
      { type: 'section-heading', props: { title: path } },
    ]);
  await store.publish(site.id, 'sam', null);
  const inner = await get('https://inside-page.levuche.page/shop/cakes');
  assert.equal(inner.status, 200);
  assert.match(await inner.text(), /page inside-page\/shop\/cakes blocks=1/);
  for (const path of ['shop/pies', 'cakes', 'shop/cakes/red'])
    assert.equal(
      (await get(`https://inside-page.levuche.page/${path}`)).status,
      404,
      path
    );
});

test('a page that becomes Home is at the site’s address, and its old one goes there (#22)', async () => {
  const workspaceId = 'ws-new-home';
  const store = siteStore(env.DB, { workspaceId });
  const pages = pageStore(env.DB, { workspaceId });
  const site = await store.create('new-home', starterBlocks('new-home'));
  assert.ok(site);
  const added = await pages.add(site.id, { title: 'Shop', path: 'shop' }, [
    { type: 'section-heading', props: { title: 'Shop' } },
  ]);
  assert.ok(added && typeof added === 'object');
  await store.publish(site.id, 'sam', null);
  assert.equal((await get('https://new-home.levuche.page/shop')).status, 200);
  await pages.makeHome(added.id);
  const old = (await store.pages(site.id))[1].path;
  await store.publish(site.id, 'sam', null);
  const home = await get('https://new-home.levuche.page/');
  assert.equal(home.status, 200);
  assert.match(await home.text(), /page new-home\/ blocks=1/);
  const moved = await get('https://new-home.levuche.page/shop');
  assert.equal(moved.status, 301);
  assert.equal(moved.headers.get('Location'), 'https://new-home.levuche.page');
  assert.equal((await get(`https://new-home.levuche.page/${old}`)).status, 200);
});

test('a permanent showcase shows its draft at its address as an example, never indexed', async () => {
  const store = siteStore(env.DB, { workspaceId: 'ws-example' });
  const site = await store.create('our-example', starterBlocks('our-example'));
  assert.ok(site);
  const home = (await store.pages(site.id)).find((one) => one.isHome)!;
  await store.addBlock(home.id, 'form-section', {});
  const blocks = (await store.blocks(home.id)).length;
  await env.DB.prepare(
    `UPDATE sites SET showcase_for = 'instagram:ours', showcase_by = 'staff',
     showcase_ends_at = '2000-01-01T00:00:00.000Z' WHERE id = ?1`
  )
    .bind(site.id)
    .run();
  // A showcase that isn't permanent shows nothing at its address.
  let response = await get('https://our-example.levuche.page/');
  assert.equal(response.status, 404);
  assert.equal(await response.text(), 'missing not-live');

  await env.DB.prepare('UPDATE sites SET showcase_permanent = 1 WHERE id = ?1')
    .bind(site.id)
    .run();
  response = await get('https://our-example.levuche.page/');
  assert.equal(response.status, 200);
  const text = await response.text();
  // The form is left out, as on the share link; never indexed, and never
  // kept by a browser.
  assert.match(text, new RegExp(`blocks=${blocks - 1} noindex=true`));
  assert.match(text, / nobadge example$/);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.match(response.headers.get('X-Robots-Tag') ?? '', /noindex/);
  // Its other pages too (#6), each without what a showcase leaves out.
  assert.equal(
    (await get('https://our-example.levuche.page/more')).status,
    404
  );
  assert.ok(
    'id' in
      ((await pageStore(env.DB, { workspaceId: 'ws-example' }).add(
        site.id,
        { title: 'More', path: 'more' },
        [
          { type: 'section-heading', props: { title: 'More' } },
          { type: 'form-section', props: {} },
        ]
      )) as object)
  );
  const more = await get('https://our-example.levuche.page/more');
  assert.equal(more.status, 200);
  const moreText = await more.text();
  assert.match(moreText, /page our-example\/more blocks=1 noindex=true/);
  assert.match(moreText, / nobadge example$/);
  // Removed by the creator before: shows nothing.
  await env.DB.prepare(
    `UPDATE sites SET showcase_removed_at = '2026-01-01T00:00:00.000Z' WHERE id = ?1`
  )
    .bind(site.id)
    .run();
  assert.equal((await get('https://our-example.levuche.page/')).status, 404);
});

test('a permanent showcase is drawn once for each state of its draft, then kept in the data centre', async () => {
  const store = siteStore(env.DB, { workspaceId: 'ws-kept-example' });
  const site = await store.create(
    'kept-example',
    starterBlocks('kept-example')
  );
  assert.ok(site);
  await env.DB.prepare(
    `UPDATE sites SET showcase_for = 'instagram:kept', showcase_by = 'staff',
     showcase_ends_at = '2000-01-01T00:00:00.000Z', showcase_permanent = 1
     WHERE id = ?1`
  )
    .bind(site.id)
    .run();
  // A database that counts its trips, so a kept copy is seen to need one.
  let trips = 0;
  const counting = (db: Pick<D1Database, 'prepare'>) => ({
    prepare(sql: string) {
      trips += 1;
      return db.prepare(sql);
    },
  });
  const counted = {
    ...env,
    DB: {
      ...counting(env.DB),
      batch: env.DB.batch.bind(env.DB),
      withSession: () => counting(env.DB),
    } as unknown as D1Database,
  };
  const cache = memoryCache();
  const ask = async (
    over: { build?: string; agent?: string; cache?: Cache } = {}
  ) => {
    const work: Promise<unknown>[] = [];
    trips = 0;
    const response = await serve(
      new Request('https://kept-example.levuche.page/', {
        headers: over.agent ? { 'User-Agent': over.agent } : {},
      }),
      { ...counted, BUILD_ID: over.build ?? 'test' },
      renderer,
      over.cache ?? cache,
      (one) => work.push(one)
    );
    await Promise.all(work);
    return {
      status: response.status,
      kept: response.headers.get('X-Levuche-Cache'),
      browser: response.headers.get('Cache-Control'),
      robots: response.headers.get('X-Robots-Tag'),
      text: await response.text(),
      trips,
    };
  };

  const first = await ask();
  assert.equal(first.kept, 'miss');
  const again = await ask();
  assert.equal(again.kept, 'hit');
  assert.equal(again.text, first.text);
  // The site's row, and nothing else.
  assert.equal(again.trips, 1);
  // What the visitor's browser and search engines are told is as before.
  assert.equal(again.browser, 'no-store');
  assert.equal(again.robots, 'noindex, nofollow, noarchive');

  // Each change to the draft shows at once: a section added, changed, moved
  // or taken off, and the look.
  const home = (await store.pages(site.id)).find((one) => one.isHome)!;
  const pause = () => new Promise((done) => setTimeout(done, 5));
  let added = '';
  const changes: [string, () => Promise<unknown>][] = [
    [
      'added',
      async () => {
        const block = await store.addBlock(home.id, 'text', { text: 'New' });
        added = block!.id;
      },
    ],
    ['changed', () => store.updateBlock(added, { text: 'Newer' })],
    ['moved', () => store.moveBlock(added, 0)],
    ['taken off', () => store.removeBlock(added)],
    ['look', () => store.setTheme(site.id, { accent: '#123456' })],
  ];
  for (const [what, change] of changes) {
    await pause();
    await change();
    assert.equal((await ask()).kept, 'miss', what);
    assert.equal((await ask()).kept, 'hit', what);
  }
  // So does a deploy, and an app's own browser has its own copy.
  assert.equal((await ask({ build: 'next' })).kept, 'miss');
  assert.equal((await ask({ agent: INSTAGRAM })).kept, 'miss');

  // No longer permanent, or removed: the kept copy is never shown.
  await env.DB.prepare('UPDATE sites SET showcase_permanent = 0 WHERE id = ?1')
    .bind(site.id)
    .run();
  const ended = await ask();
  assert.equal(ended.status, 404);
  assert.equal(ended.text, 'missing not-live');
  await env.DB.prepare(
    `UPDATE sites SET showcase_permanent = 1,
     showcase_removed_at = '2026-01-01T00:00:00.000Z' WHERE id = ?1`
  )
    .bind(site.id)
    .run();
  assert.equal((await ask()).status, 404);
});

test('a player in a sheet may load from the players’ own sites, and nowhere else (app#996)', async () => {
  const { IN_PAGE_PLAYER_ORIGINS } = await import('@levuche/ui');
  assert.deepEqual([...PLAYER_ORIGINS], [...IN_PAGE_PLAYER_ORIGINS]);
  const policy = securityHeaders('https://app.levuche.com')[
    'Content-Security-Policy'
  ];
  const rule = (name: string) =>
    policy
      .split('; ')
      .find((one) => one.startsWith(`${name} `))
      ?.split(' ')
      .slice(1);
  for (const name of ['object-src', 'frame-src']) {
    assert.deepEqual(rule(name), [...IN_PAGE_PLAYER_ORIGINS], name);
    for (const origin of rule(name) ?? [])
      assert.match(origin, /^https:\/\/[a-z0-9.-]+$/, name);
  }
  // Scripts stay off: nothing names a script source.
  assert.equal(rule('script-src'), undefined);
  assert.match(policy, /default-src 'none'/);
});

test('a preview link draws the draft at levuche.page/preview, uncounted and unsendable', async () => {
  const store = siteStore(env.DB, { workspaceId: 'ws-preview-link' });
  const site = await store.create('peek-at-me', starterBlocks('Peek'));
  assert.ok(site);
  const link = await store.makePreviewLink(site.id, { days: 1, by: 'u' });
  assert.ok(link);
  const address = `https://levuche.page/preview/peek-at-me/${link.code}`;
  const stats = statsDataset();
  const withStats = { ...env, PAGE_STATS: stats };

  const shown = await serve(
    visitor(address, { headers: { 'User-Agent': IPHONE } }),
    withStats,
    renderer
  );
  assert.equal(shown.status, 200);
  const body = await shown.text();
  // The draft, never published, at its own preview address: the badge
  // says where it will live, nothing is for sale and no picture unfurls.
  assert.match(
    body,
    new RegExp(
      `^page peek-at-me/ blocks=\\d+ noindex=true picture=null .* nobadge preview-of=peek-at-me\\.levuche\\.page ends=${link.endsAt}$`
    )
  );
  assert.doesNotMatch(body, /sales=/);
  // "Made with Levuche" shows here as it will on the live page (#659).
  assert.doesNotMatch(body, /nocredit/);
  assert.ok(await store.setShowBadge(site.id, false));
  const bare = await serve(visitor(address), withStats, renderer);
  assert.match(await bare.text(), / nobadge nocredit preview-of=/);
  assert.ok(await store.setShowBadge(site.id, true));
  // Not counted, kept, listed or sent on as a referrer; no form posts and
  // the page has an origin of its own.
  assert.equal(stats.points.length, 0);
  assert.equal(shown.headers.get('Cache-Control'), 'no-store');
  assert.match(shown.headers.get('X-Robots-Tag') ?? '', /noindex/);
  assert.equal(shown.headers.get('Referrer-Policy'), 'no-referrer');
  const csp = shown.headers.get('Content-Security-Policy') ?? '';
  assert.match(csp, /form-action 'none'/);
  assert.doesNotMatch(csp, /form-action 'self'/);
  assert.match(csp, /; sandbox allow-scripts allow-popups /);
  assert.doesNotMatch(csp, /allow-forms|allow-same-origin|script-src/);

  // A form's send to the preview is refused, whatever the path.
  const sent = await get(`${address}/_f/abc`, { method: 'POST' });
  assert.equal(sent.status, 405);
  assert.equal(stats.points.length, 0);

  // Its page's own address doesn't show it: it isn't live.
  assert.equal(
    await (await get('https://peek-at-me.levuche.page/')).text(),
    'missing not-live'
  );
  // A wrong code, or the right code under another page's name: no page.
  const wrong = await get(
    `https://levuche.page/preview/peek-at-me/${'0'.repeat(32)}`
  );
  assert.equal(wrong.status, 404);
  assert.equal(await wrong.text(), 'missing none');
  assert.equal(
    await (
      await get(`https://levuche.page/preview/someone-else/${link.code}`)
    ).text(),
    'missing none'
  );
  assert.equal(
    await (await get('https://levuche.page/preview/peek-at-me/short')).text(),
    'missing none'
  );
  // Only on levuche.page itself: a page's own address doesn't take it.
  assert.notEqual(
    await (
      await get(
        `https://peek-at-me.levuche.page/preview/peek-at-me/${link.code}`
      )
    ).text(),
    body
  );

  // A new link ends it: its address says so, and shows nothing of the page.
  const next = await store.makePreviewLink(site.id, { days: 7, by: 'u' });
  assert.ok(next);
  const ended = await get(address);
  assert.equal(ended.status, 410);
  assert.equal(await ended.text(), 'missing preview-ended');
  assert.equal(ended.headers.get('Cache-Control'), 'no-store');
  assert.equal(
    (await get(`https://levuche.page/preview/peek-at-me/${next.code}`)).status,
    200
  );
});

test('a preview link follows the page’s own state links, for that link alone (C14)', async () => {
  const store = siteStore(env.DB, { workspaceId: 'ws-preview-states' });
  const site = await store.create('tap-me', [
    ...starterBlocks('Tap me'),
    {
      type: 'form-section',
      props: { ...QUESTIONS, showWhen: { state: 'baker' }, setsState: 'sent' },
    },
  ]);
  assert.ok(site);
  const link = await store.makePreviewLink(site.id, { days: 1, by: 'u' });
  assert.ok(link);
  const address = `https://levuche.page/preview/tap-me/${link.code}`;
  // As a new visitor sees it: no states, nothing to start over from.
  const fresh = await (await get(address)).text();
  assert.doesNotMatch(fresh, /states=|start-over=/);

  // A tap keeps the state, for this preview's own address and no longer
  // than the link works, then goes on to the page.
  const tap = await get(`${address}?state=baker&x=1`);
  assert.equal(tap.status, 303);
  assert.equal(tap.headers.get('Location'), `${address}?x=1`);
  assert.equal(tap.headers.get('Cache-Control'), 'no-store');
  assert.match(tap.headers.get('X-Robots-Tag') ?? '', /noindex/);
  assert.equal(tap.headers.get('Referrer-Policy'), 'no-referrer');
  const cookie = tap.headers.get('Set-Cookie') ?? '';
  const kept =
    /^page_state=baker; Path=([^;]+); Max-Age=(\d+); Secure; HttpOnly; SameSite=Lax$/.exec(
      cookie
    );
  assert.ok(kept, cookie);
  assert.equal(kept[1], `/preview/tap-me/${link.code}`);
  assert.ok(Number(kept[2]) > 0 && Number(kept[2]) <= 24 * 60 * 60);

  const on = { headers: { Cookie: 'page_state=baker' } };
  const shown = await get(address, on);
  assert.equal(shown.headers.get('Cache-Control'), 'no-store');
  assert.match(
    await shown.text(),
    / states=baker .* start-over=\?state=-baker$/
  );
  // A second tap adds to the first; Start over clears every one.
  assert.match(
    (await get(`${address}?state=sent`, on)).headers.get('Set-Cookie') ?? '',
    /^page_state=baker\.sent;/
  );
  const over = await get(`${address}?state=-baker,-sent`, {
    headers: { Cookie: 'page_state=baker.sent' },
  });
  assert.equal(over.status, 303);
  assert.match(
    over.headers.get('Set-Cookie') ?? '',
    /^page_state=; Path=[^;]+; Max-Age=0;/
  );

  // A state the draft doesn't use, or a HEAD, keeps nothing, and a cookie
  // naming one draws the page as a new visitor sees it.
  const made = await get(`${address}?state=made-up`);
  assert.equal(made.status, 303);
  assert.equal(made.headers.get('Set-Cookie'), null);
  const peek = await get(`${address}?state=baker`, { method: 'HEAD' });
  assert.equal(peek.status, 303);
  assert.equal(peek.headers.get('Set-Cookie'), null);
  assert.equal(
    await (
      await get(address, { headers: { Cookie: 'page_state=made-up' } })
    ).text(),
    fresh
  );

  // A wrong or ended link says so, and keeps nothing.
  const wrong = await get(
    `https://levuche.page/preview/tap-me/${'0'.repeat(32)}?state=baker`
  );
  assert.equal(wrong.status, 404);
  assert.equal(wrong.headers.get('Set-Cookie'), null);
  await store.makePreviewLink(site.id, { days: 1, by: 'u' });
  const ended = await get(`${address}?state=baker`, on);
  assert.equal(ended.status, 410);
  assert.equal(ended.headers.get('Set-Cookie'), null);
});

test('a preview link works on the dev host the same way', async () => {
  const dev = { ...env, SITES_PATH_HOST: 'sites-dev.levuche.com' };
  const store = siteStore(env.DB, { workspaceId: 'ws-preview-dev' });
  const site = await store.create('dev-peek', starterBlocks('Dev'));
  assert.ok(site);
  const link = await store.makePreviewLink(site.id, { days: 1, by: 'u' });
  assert.ok(link);
  const base = `https://sites-dev.levuche.com/preview/dev-peek/${link.code}`;
  const shown = await serve(new Request(base), dev, renderer);
  assert.equal(shown.status, 200);
  assert.match(
    await shown.text(),
    /^page dev-peek\/ .* preview-of=sites-dev\.levuche\.com\/dev-peek /
  );
  // A page of the draft that isn't there.
  const none = await serve(new Request(`${base}/nowhere`), dev, renderer);
  assert.equal(none.status, 404);
  assert.equal(await none.text(), 'missing no-page');
  // The dev host's own pages are as before.
  assert.equal(
    await (
      await serve(
        new Request('https://sites-dev.levuche.com/dev-peek'),
        dev,
        renderer
      )
    ).text(),
    'missing not-live'
  );
});

test('a page beside Home has a sharing picture of its own', async () => {
  const workspaceId = 'ws-page-pictures';
  const store = siteStore(env.DB, { workspaceId });
  const site = await store.create(
    'page-pictures',
    starterBlocks('page-pictures')
  );
  assert.ok(site);
  await pageStore(env.DB, { workspaceId }).add(
    site.id,
    { title: 'Shop', path: 'shop' },
    [{ type: 'section-heading', props: { title: 'Shop' } }]
  );
  assert.equal(await store.publish(site.id, 'sam', null), 1);
  const at = 'https://page-pictures.levuche.page';
  const cache = memoryCache();
  const pictureOf = async (path: string) =>
    /picture=(\S+share-[0-9a-f]{16}\.png)/.exec(
      await (await get(`${at}${path}`, {}, cache)).text()
    )?.[1] ?? '';
  const home = await pictureOf('/');
  const shop = await pictureOf('/shop');
  assert.ok(home && shop);
  assert.notEqual(home, shop);
  assert.equal(
    await (await get(home, {}, cache)).text(),
    'picture of page-pictures'
  );
  const drawn = await get(shop, {}, cache);
  assert.equal(drawn.status, 200);
  assert.equal(await drawn.text(), 'picture of Shop');
});

test('a page with a clock says how old it is, and is drawn again in time', async () => {
  const workspaceId = 'ws-clock';
  const store = siteStore(env.DB, { workspaceId });
  const site = await store.create('clock-page', starterBlocks('clock-page'));
  assert.ok(site);
  const [home] = await store.pages(site.id);
  assert.ok(await store.addBlock(home.id, 'local-time', { city: 'mumbai' }));
  assert.equal(await store.publish(site.id, 'sam', null), 1);
  const at = 'https://clock-page.levuche.page/';
  const cache = memoryCache();
  const start = Date.UTC(2026, 11, 28, 15, 31);
  mock.timers.enable({ apis: ['Date'], now: start });
  try {
    const first = await get(at, {}, cache);
    assert.equal(first.headers.get('X-Levuche-Cache'), 'miss');
    // A browser's own copy would be behind, so it keeps none.
    assert.equal(first.headers.get('ETag'), null);
    assert.equal(first.headers.get('Cache-Control'), 'private, no-store');
    assert.match(await first.text(), /--page-age:0/);
    mock.timers.setTime(start + 90_500);
    const later = await get(at, {}, cache);
    assert.equal(later.headers.get('X-Levuche-Cache'), 'hit');
    assert.equal(later.headers.get('ETag'), null);
    assert.match(await later.text(), /--page-age:90\.5/);
    // Past the quarter hour the date or "Open now" may have changed.
    mock.timers.setTime(Date.UTC(2026, 11, 28, 15, 45));
    const next = await get(at, {}, cache);
    assert.equal(next.headers.get('X-Levuche-Cache'), 'miss');
    const again = await get(at, {}, cache);
    assert.equal(again.headers.get('X-Levuche-Cache'), 'hit');
  } finally {
    mock.timers.reset();
  }
  // A page with none is kept as before.
  const plain = await get('https://share-me.levuche.page/', {}, cache);
  assert.equal(
    plain.headers.get('Cache-Control') === 'private, no-store',
    false
  );
});
