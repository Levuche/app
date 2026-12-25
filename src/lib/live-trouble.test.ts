// Live sections when the sites they're read from are slow, limit us, break
// or misbehave (#253): the six kinds against a real server on this machine
// that hangs, stops partway, refuses, sends people round in circles or
// answers rubbish. A section then says why in the editor, and a live page
// keeps what it showed. Run with `npm test`; every name is made up.
import '../test/load-ui.ts';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import type { FileBucket } from './files.ts';
import { migratedD1 } from '../test/d1.ts';

const { siteStore } = await import('./db.ts');
const { readLive } = await import('./live-read.ts');
const { LIVE_TYPES, liveSource } = await import('./live-sections.ts');
const {
  LIMIT_WAIT_HOURS,
  noteLiveSections,
  runLiveRefresh,
  RUN_LIMIT,
  withLiveReads,
} = await import('./live-refresh.ts');
type LiveType = import('./live-sections.ts').LiveType;
type SiteSnapshot = import('./db.ts').SiteSnapshot;

const HOUR = 3_600_000;
const APP = 'https://app.test-levuche.org';
const CHANNEL = 'UCabcdefghijklmnopqrstuv';
const LINKS: Record<LiveType, string> = {
  'latest-videos': `https://www.youtube.com/channel/${CHANNEL}`,
  'latest-posts': 'https://blog.example.com/feed',
  'podcast-episodes': 'https://show.example.com/rss',
  'repo-card': 'https://github.com/riya/bread-timer',
  'repo-list': 'https://github.com/riya',
  'package-stats': 'https://www.npmjs.com/package/bread-timer',
  'contribution-graph': 'https://github.com/riya',
  'live-status': 'https://www.twitch.tv/riya',
};

type Handler = (request: IncomingMessage, response: ServerResponse) => void;

/**
 * A real server playing every site: `answer` is what all of them do. The
 * `fetch` sends https://<host>/<path> to it as /<host>/<path>, with the
 * reader's own time limit still on it.
 */
async function sites(answer: Handler) {
  const asked: string[] = [];
  let open = 0;
  let most = 0;
  const server = createServer((request, response) => {
    asked.push(`https:/${request.url}`);
    most = Math.max(most, ++open);
    response.on('close', () => (open -= 1));
    answer(request, response);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  const run = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    return fetch(
      `http://127.0.0.1:${port}/${url.host}${url.pathname}${url.search}`,
      init
    );
  }) as typeof fetch;
  return {
    asked,
    fetch: run,
    most: () => most,
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}

const memoryBucket: FileBucket = {
  async put() {},
  async get() {
    return null;
  },
  async delete() {},
};

/** One read of `type` from sites that all answer as `answer`. */
async function readFrom(type: LiveType, answer: Handler, onLimit?: () => void) {
  const web = await sites(answer);
  try {
    const read = await readLive(type, LINKS[type], {
      db,
      bucket: memoryBucket,
      siteId: 'site',
      by: 'creator',
      appUrl: APP,
      fetch: web.fetch,
      token: 'made-up-key',
      twitch: { id: 'made-up-id', secret: 'made-up-secret' },
      onLimit,
    });
    return { read, asked: web.asked };
  } finally {
    web.close();
  }
}

const dir = mkdtempSync(join(tmpdir(), 'levuche-live-trouble-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = proxy.env.DB;
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

const post = (n: number) =>
  `<item><title>Post ${n}</title><link>https://blog.example.com/${n}</link>
   <pubDate>${new Date(Date.UTC(2026, 10, 28 - n)).toUTCString()}</pubDate>
   <enclosure url="https://show.example.com/${n}.mp3" type="audio/mpeg"/></item>`;
const feedStart = (posts: number) =>
  `<rss version="2.0"><channel><title>Blog</title>${Array.from({ length: posts }, (_, n) => post(n)).join('')}`;

test('a site that never answers is given up on, for every section', async () => {
  const start = Date.now();
  const reads = await Promise.all(
    LIVE_TYPES.map((type) => readFrom(type, () => {}))
  );
  for (const [n, { read }] of reads.entries())
    assert.equal(read, 'unread', LIVE_TYPES[n]);
  // One wait of 8 seconds, never a page held up for minutes.
  assert.ok(Date.now() - start < 15_000);
});

test('a site that hangs up partway never costs a page its posts', async () => {
  const cut =
    (posts: number): Handler =>
    (_, response) => {
      response.writeHead(200, { 'content-type': 'application/rss+xml' });
      response.write(feedStart(posts), () => response.destroy());
    };
  for (const type of [
    'latest-videos',
    'latest-posts',
    'podcast-episodes',
  ] as const) {
    const { read } = await readFrom(type, cut(2));
    assert.equal(read, 'unread', type);
  }
  // Everything a section keeps had come: the rest wasn't needed.
  const { read } = await readFrom('latest-posts', cut(15));
  assert.ok(typeof read === 'object');
  assert.equal((read.shown as unknown[]).length, 12);
  for (const type of [
    'repo-card',
    'repo-list',
    'package-stats',
    'contribution-graph',
    'live-status',
  ] as const) {
    const { read } = await readFrom(type, (_, response) => {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.write('{"name":"bread', () => response.destroy());
    });
    assert.equal(read, 'unread', type);
  }
});

test('a feed far longer than is read still gives its newest posts', async () => {
  const { read } = await readFrom('latest-posts', (_, response) => {
    response.writeHead(200, { 'content-type': 'application/rss+xml' });
    response.end(
      `${feedStart(20)}${`<!-- ${'x'.repeat(1000)} -->`.repeat(5000)}</channel></rss>`
    );
  });
  assert.ok(typeof read === 'object');
  assert.equal((read.shown as { title: string }[])[0].title, 'Post 0');
});

test('a site that limits us says so, for every section, and is asked once', async () => {
  for (const type of LIVE_TYPES) {
    let limits = 0;
    const { read, asked } = await readFrom(
      type,
      (_, response) => {
        response.writeHead(429, { 'retry-after': '60' });
        response.end('Slow down');
      },
      () => void (limits += 1)
    );
    assert.equal(read, 'limit', type);
    assert.ok(limits >= 1, type);
    // npm's version and its downloads are two addresses, asked together.
    assert.equal(asked.length, type === 'package-stats' ? 2 : 1, type);
  }
});

test('GitHub’s limit is told from one repository it has blocked', async () => {
  const refused = async (headers: Record<string, string>) => {
    let limits = 0;
    const { read } = await readFrom(
      'repo-card',
      (_, response) => {
        response.writeHead(403, {
          'content-type': 'application/json',
          ...headers,
        });
        response.end('{"message":"no"}');
      },
      () => void (limits += 1)
    );
    return { read, limits };
  };
  assert.deepEqual(await refused({ 'x-ratelimit-remaining': '0' }), {
    read: 'limit',
    limits: 1,
  });
  assert.deepEqual(await refused({ 'retry-after': '60' }), {
    read: 'limit',
    limits: 1,
  });
  assert.equal((await refused({ 'x-ratelimit-remaining': '41' })).limits, 0);
});

test('a profile with many repositories is read whole or not at all', async () => {
  const many = Array.from({ length: 100 }, (_, n) => ({
    name: `r${n}`,
    owner: { login: 'riya' },
    stargazers_count: 1,
    forks_count: 0,
  }));
  const { read } = await readFrom('repo-list', (request, response) => {
    if (request.url?.endsWith('page=1')) {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify(many));
    } else {
      response.writeHead(403, { 'x-ratelimit-remaining': '0' });
      response.end();
    }
  });
  assert.equal(read, 'limit');
});

test('errors, rubbish, empty answers and endless redirects are no answer', async () => {
  const troubles: Record<string, Handler> = {
    'a server error': (_, response) => {
      response.writeHead(500);
      response.end();
    },
    'nothing at all': (_, response) => {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end();
    },
    'a redirect in circles': (request, response) => {
      response.writeHead(302, { location: `https:/${request.url}` });
      response.end();
    },
    'a redirect to this machine': (_, response) => {
      response.writeHead(302, { location: 'https://127.0.0.1/secret' });
      response.end();
    },
    'a redirect to a plain http page': (_, response) => {
      response.writeHead(302, { location: 'http://blog.example.com/feed' });
      response.end();
    },
    'a picture': (_, response) => {
      response.writeHead(200, { 'content-type': 'image/png' });
      response.end('png');
    },
  };
  for (const [name, answer] of Object.entries(troubles))
    for (const type of LIVE_TYPES) {
      const { read, asked } = await readFrom(type, answer);
      assert.equal(read, 'unread', `${name}: ${type}`);
      assert.ok(asked.length <= 10, `${name}: ${type} asked ${asked.length}`);
    }
  // A page of words where a feed or JSON should be.
  for (const type of LIVE_TYPES) {
    const { read } = await readFrom(type, (_, response) => {
      response.writeHead(200, { 'content-type': 'text/html' });
      response.end('<html><body>Checking your browser</body></html>');
    });
    assert.ok(read === 'unread' || read === 'no-feed', `${type}: ${read}`);
  }
});

/** A live page with these sections, each showing one thing it read before. */
async function pageWith(handle: string, types: LiveType[]) {
  const store = siteStore(db, { workspaceId: `ws-${handle}` });
  const site = await store.create(handle, []);
  assert.ok(site);
  const [home] = await store.pages(site.id);
  const ids: string[] = [];
  for (const type of types) {
    const setting = {
      'latest-videos': 'channel',
      'latest-posts': 'feed',
      'podcast-episodes': 'feed',
      'repo-card': 'repo',
      'repo-list': 'profile',
      'package-stats': 'package',
      'contribution-graph': 'profile',
      'live-status': 'channel',
    }[type];
    const block = await store.addBlock(home.id, type, {
      [setting]: LINKS[type],
      data: { of: liveSource(type, LINKS[type]), shown: SHOWN[type] },
      updatedAt: '2026-12-01T00:00:00.000Z',
    });
    assert.ok(block);
    ids.push(block.id);
  }
  assert.ok(await store.publish(site.id, 'creator-1', null));
  return { site, ids };
}

const repo = { name: 'bread-timer', owner: 'riya', stars: 3, forks: 1 };
const SHOWN: Record<LiveType, unknown> = {
  'latest-videos': [
    { title: 'Chai', href: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
  ],
  'latest-posts': [{ title: 'Bread', href: 'https://blog.example.com/bread' }],
  'podcast-episodes': [
    { title: 'One', audioUrl: 'https://show.example.com/1.mp3' },
  ],
  'repo-card': repo,
  'repo-list': [repo],
  'package-stats': {
    name: 'bread-timer',
    version: '1.0.0',
    weeklyDownloads: 5,
    history: [4, 5],
  },
  'contribution-graph': { weeks: [[1, 0, 2]] },
  'live-status': {
    live: true,
    channel: 'Riya',
    url: 'https://www.twitch.tv/riya',
    title: 'Throwing bowls',
  },
};

const rows = async (siteId: string) =>
  (
    await db
      .prepare(
        `SELECT type, misses, next_at AS nextAt FROM live_reads WHERE site_id = ?1`
      )
      .bind(siteId)
      .all<{ type: LiveType; misses: number; nextAt: string }>()
  ).results;

const live = async (siteId: string) => {
  const row = await db
    .prepare(
      `SELECT v.snapshot FROM sites s JOIN versions v ON v.site_id = s.id
         AND v.number = s.live_version WHERE s.id = ?1`
    )
    .bind(siteId)
    .first<{ snapshot: string }>();
  return JSON.parse(row!.snapshot) as SiteSnapshot;
};

const alone = () => db.prepare('DELETE FROM live_reads').run();

test('when every service is limiting us, a live page keeps all it showed', async () => {
  await alone();
  const { site } = await pageWith('trouble-limited', [...LIVE_TYPES]);
  const start = Date.now();
  await noteLiveSections(db, start);
  const web = await sites((_, response) => {
    response.writeHead(429);
    response.end();
  });
  try {
    const now = start + 2 * HOUR;
    const run = await runLiveRefresh(
      {
        db,
        bucket: memoryBucket,
        appUrl: APP,
        fetch: web.fetch,
        token: 'made-up-key',
        twitch: { id: 'made-up-id', secret: 'made-up-secret' },
      },
      { now }
    );
    // The blog and the podcast are the creator's own sites: their misses.
    // Whether a channel is live is asked again sooner than in an hour.
    assert.equal(run.limited, 5);
    assert.equal(run.missed, 3);
    assert.equal(run.failed, 0);
    for (const row of await rows(site.id)) {
      const own = ['latest-posts', 'podcast-episodes', 'live-status'].includes(
        row.type
      );
      assert.equal(row.misses, own ? 1 : 0, row.type);
      if (!own)
        assert.equal(
          Date.parse(row.nextAt) - now,
          LIMIT_WAIT_HOURS * HOUR,
          row.type
        );
    }
    const published = await live(site.id);
    assert.deepEqual(await withLiveReads(db, site.id, published), published);
  } finally {
    web.close();
  }
});

test('a full run asks a limited GitHub a few times, not once for each page', async () => {
  await alone();
  for (let n = 0; n < 6; n++)
    await pageWith(`trouble-many-${n}`, Array(5).fill('repo-card'));
  const start = Date.now();
  assert.equal(await noteLiveSections(db, start), 30 + LIVE_TYPES.length);
  await db.prepare(`DELETE FROM live_reads WHERE type != 'repo-card'`).run();
  let limited = true;
  const web = await sites((_, response) => {
    // Slow enough for reads side by side to overlap.
    setTimeout(() => {
      if (limited) {
        response.writeHead(403, { 'x-ratelimit-remaining': '0' });
        response.end();
        return;
      }
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(
        JSON.stringify({
          name: 'bread-timer',
          owner: { login: 'riya' },
          stargazers_count: 9,
          forks_count: 1,
        })
      );
    }, 20);
  });
  try {
    const context = {
      db,
      bucket: memoryBucket,
      appUrl: APP,
      fetch: web.fetch,
    };
    let now = start + 2 * HOUR;
    const run = await runLiveRefresh(context, { now });
    assert.equal(run.limited, RUN_LIMIT);
    assert.ok(web.asked.length <= 4, `asked ${web.asked.length} times`);

    // An hour later the limit is over: each page is brought up to date, a
    // full run at a time and never more than four reads at once.
    limited = false;
    now += (LIMIT_WAIT_HOURS + 1) * HOUR;
    const first = await runLiveRefresh(context, { now });
    assert.equal(first.updated, RUN_LIMIT);
    const second = await runLiveRefresh(context, { now });
    assert.equal(second.updated, 31 - RUN_LIMIT);
    assert.ok(web.most() <= 4, `${web.most()} at once`);
    assert.equal((await runLiveRefresh(context, { now })).updated, 0);
  } finally {
    web.close();
  }
});
