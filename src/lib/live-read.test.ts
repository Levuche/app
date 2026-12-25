// What each live section reads from its own site (#253), keeps and shows:
// a channel's videos, a blog's posts, a podcast's episodes, a repository, a
// profile's repositories and a package. Run with `npm test`; every site is
// a stand-in and every name is made up.
import '../test/load-ui.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import {
  blogFeed,
  jpeg,
  madeUpWeb,
  type Answer,
} from '../test/live-sources.ts';

const { missMessage, readLive, weeksOf } = await import('./live-read.ts');
const {
  drawnLive,
  fitted,
  LIVE_SECTIONS,
  LIVE_TYPES,
  liveData,
  liveSectionShown,
  MAX_DATA_LENGTH,
} = await import('./live-sections.ts');
const {
  blockPanel,
  blockProblems,
  keepAppOwned,
  MAX_PROPS_LENGTH,
  readyProps,
  savedProps,
} = await import('./blocks.ts');

type LiveType = import('./live-sections.ts').LiveType;
type LiveData = import('./live-sections.ts').LiveData;

/** The site's own pictures: a table and a bucket in memory. */
function ownPictures() {
  const files = new Set<string>();
  const db = {
    prepare(sql: string) {
      let bound: unknown[] = [];
      const statement = {
        bind(...values: unknown[]) {
          bound = values;
          return statement;
        },
        async all() {
          const ids = JSON.parse(String(bound[1])) as string[];
          return {
            results: ids.filter((id) => files.has(id)).map((id) => ({ id })),
          };
        },
        async first() {
          return { bytes: 0, used: 0, total: 0 };
        },
        async run() {
          if (sql.includes('INSERT INTO files')) files.add(String(bound[0]));
          return { meta: { changes: 1 } };
        },
      };
      return statement;
    },
  } as unknown as D1Database;
  const bucket = {
    put: async () => {},
    get: async () => null,
    delete: async () => {},
  };
  return { files, db, bucket: bucket as never };
}

function reader(answers: Record<string, Answer>) {
  const web = madeUpWeb(answers);
  const own = ownPictures();
  const read = (
    type: LiveType,
    link: string,
    more: { previous?: LiveData | null; now?: number; token?: string } = {}
  ) =>
    readLive(type, link, {
      db: own.db,
      bucket: own.bucket,
      siteId: 'site-1',
      by: 'creator-1',
      appUrl: 'https://app.example.com',
      fetch: web.fetch,
      ...more,
    });
  return { ...web, ...own, read };
}

const CHANNEL = 'UCabcdefghijklmnopqrstuv';
const VIDEOS = `https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL}`;
const COVER = 'https://i1.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg';
const videoFeed: Answer = {
  type: 'text/xml; charset=UTF-8',
  body: `<feed xmlns="http://www.w3.org/2005/Atom"><title>Riya</title><entry>
    <title>Chai</title><link rel="alternate" href="https://www.youtube.com/watch?v=dQw4w9WgXcQ"/>
    <published>2026-11-12T10:00:00+00:00</published>
    <media:group><media:thumbnail url="${COVER}"/></media:group></entry></feed>`,
};

const ok = (read: Awaited<ReturnType<typeof readLive>>): LiveData => {
  assert.notEqual(typeof read, 'string', String(read));
  return read as LiveData;
};

test('a channel by its @name: its page once, then its feed at once', async () => {
  const at = 'https://www.youtube.com/@riyabakes';
  const { read, asked } = reader({
    [at]: {
      type: 'text/html; charset=utf-8',
      body: `<html><head><title>Riya</title></head><body>{"externalId":"${CHANNEL}"}</body></html>`,
    },
    [VIDEOS]: videoFeed,
    [COVER]: { picture: jpeg(480, 360) },
  });
  const data = ok(await read('latest-videos', `${at}/videos`));
  assert.equal(data.of, 'youtube:@riyabakes');
  assert.equal(data.via, VIDEOS);
  const [video] = data.shown as { thumbnail?: string; from?: string }[];
  assert.match(
    video.thumbnail ?? '',
    /^https:\/\/app\.example\.com\/files\/[0-9a-f-]{36}$/
  );
  assert.equal(video.from, COVER);
  assert.deepEqual(asked, [at, VIDEOS, COVER]);

  // Read again: straight to the feed, and the same picture.
  asked.length = 0;
  const again = ok(await read('latest-videos', at, { previous: data }));
  assert.deepEqual(asked, [VIDEOS]);
  assert.deepEqual(again, data);
});

test('a picture the site no longer has is copied again; one that won’t load is left out', async () => {
  const link = `https://www.youtube.com/channel/${CHANNEL}`;
  const { read, files, answers, asked } = reader({
    [VIDEOS]: videoFeed,
    [COVER]: { picture: jpeg(480, 360) },
  });
  const data = ok(await read('latest-videos', link));
  files.clear();
  asked.length = 0;
  ok(await read('latest-videos', link, { previous: data }));
  assert.ok(asked.includes(COVER));
  files.clear();
  answers[COVER] = { status: 500 };
  const without = ok(await read('latest-videos', link, { previous: data }));
  assert.equal(
    (without.shown as { thumbnail?: string }[])[0].thumbnail,
    undefined
  );
});

test('a blog by its page: its feed is found, and found again when it moves', async () => {
  const page = 'https://blog.example.com/';
  const { read, answers } = reader({
    [page]: {
      type: 'text/html',
      body: '<head><link rel="alternate" type="application/rss+xml" href="/feed"></head>',
    },
    'https://blog.example.com/feed': blogFeed([
      { title: 'Bread', day: '2026-11-12' },
    ]),
  });
  const data = ok(await read('latest-posts', 'https://blog.example.com'));
  assert.equal(data.via, 'https://blog.example.com/feed');
  assert.deepEqual(data.shown, [
    {
      title: 'Bread',
      href: 'https://blog.example.com/Bread',
      at: '2026-11-12T00:00:00.000Z',
    },
  ]);
  delete answers['https://blog.example.com/feed'];
  answers[page] = {
    type: 'text/html',
    body: '<head><link rel="alternate" type="application/rss+xml" href="/new.xml"></head>',
  };
  answers['https://blog.example.com/new.xml'] = blogFeed([
    { title: 'Butter', day: '2026-11-13' },
  ]);
  const moved = ok(
    await read('latest-posts', 'https://blog.example.com', { previous: data })
  );
  assert.equal(moved.via, 'https://blog.example.com/new.xml');
});

test('what can’t be read says why', async () => {
  const { read, answers } = reader({
    'https://blog.example.com/page': {
      type: 'text/html',
      body: '<html></html>',
    },
    'https://blog.example.com/feed': blogFeed([]),
    'https://blog.example.com/posts': blogFeed([
      { title: 'Bread', day: '2026-11-12' },
    ]),
    'https://blog.example.com/down': { status: 503 },
    'https://blog.example.com/busy': { status: 429 },
  });
  const miss = (type: LiveType, link: string) => read(type, link);
  const blog = (path: string) => `https://blog.example.com/${path}`;
  assert.equal(await miss('latest-posts', blog('page')), 'no-feed');
  assert.equal(await miss('latest-posts', blog('feed')), 'empty');
  assert.equal(await miss('latest-posts', blog('gone')), 'not-found');
  assert.equal(await miss('latest-posts', blog('down')), 'unread');
  assert.equal(await miss('latest-posts', blog('busy')), 'limit');
  assert.equal(
    await miss('latest-posts', 'http://blog.example.com'),
    'wrong-link'
  );
  // A blog's feed has nothing to play.
  assert.equal(await miss('podcast-episodes', blog('posts')), 'empty');
  // Twitch lists a channel's videos only to an app with its key.
  assert.equal(
    await miss('latest-videos', 'https://www.twitch.tv/riyabakes'),
    'wrong-link'
  );
  assert.equal(
    await miss('latest-videos', 'https://www.youtube.com/@nobody'),
    'not-found'
  );
  // GitHub's refusal is its limit, a repository's 404 a wrong link.
  const repo = 'https://github.com/riya/bread-timer';
  assert.equal(await miss('repo-card', repo), 'not-found');
  answers['https://api.github.com/repos/riya/bread-timer'] = { status: 403 };
  assert.equal(await miss('repo-card', repo), 'limit');
  for (const type of LIVE_TYPES)
    for (const why of [
      'wrong-link',
      'not-found',
      'no-feed',
      'empty',
      'limit',
      'unread',
    ] as const)
      assert.match(missMessage(type, why), /^[A-Zn].*\.$/, `${type} ${why}`);
});

const repoJson = (name: string, stars: number, more: object = {}) => ({
  name,
  owner: { login: 'Riya' },
  description: `The ${name}`,
  stargazers_count: stars,
  forks_count: 2,
  language: 'TypeScript',
  html_url: 'https://evil.example.com',
  fork: false,
  private: false,
  pushed_at: '2026-11-01T00:00:00Z',
  ...more,
});

test('a repository, with the key only for GitHub', async () => {
  const { read, headers } = reader({
    'https://api.github.com/repos/riya/bread-timer': {
      json: repoJson('Bread-Timer', 42),
    },
  });
  const data = ok(
    await read('repo-card', 'https://github.com/Riya/Bread-Timer', {
      token: 'made-up',
    })
  );
  assert.deepEqual(data, {
    of: 'riya/bread-timer',
    shown: {
      name: 'Bread-Timer',
      owner: 'Riya',
      description: 'The Bread-Timer',
      stars: 42,
      forks: 2,
      language: 'TypeScript',
      languageColor: '#3178c6',
      url: 'https://github.com/Riya/Bread-Timer',
    },
  });
  assert.equal(headers[0].Authorization, 'Bearer made-up');
});

test('a profile’s best-known repositories, without its forks', async () => {
  const { read } = reader({
    'https://api.github.com/users/riya/repos?type=owner&sort=pushed&per_page=100&page=1':
      {
        json: [
          repoJson('old', 5, { pushed_at: '2020-01-01T00:00:00Z' }),
          repoJson('forked', 900, { fork: true }),
          repoJson('new', 5),
          ...Array.from({ length: 6 }, (_, n) => repoJson(`r${n}`, n + 10)),
        ],
      },
  });
  const data = ok(await read('repo-list', 'https://github.com/riya'));
  assert.deepEqual(
    (data.shown as { name: string }[]).map((one) => one.name),
    ['r5', 'r4', 'r3', 'r2', 'r1', 'r0']
  );
});

test('a year of contributions, with its total and streaks counted from its days', async () => {
  const GRAPHQL = 'https://api.github.com/graphql';
  const link = 'https://github.com/Riya';
  const year = (weeks: number[][]) => ({
    json: {
      data: {
        user: {
          contributionsCollection: {
            contributionCalendar: {
              weeks: weeks.map((week) => ({
                contributionDays: week.map((contributionCount) => ({
                  contributionCount,
                })),
              })),
            },
          },
        },
      },
    },
  });
  // Today, still 0, doesn't end the streak that ran to yesterday.
  const weeks = [
    [1, 2, 3, 4],
    [5, 0, 0, 1, 0, 0, 0],
    [2, 2, 0],
  ];
  const { read, asked, sent, headers, answers } = reader({
    [GRAPHQL]: year(weeks),
  });
  const token = 'made-up-key';
  const data = ok(await read('contribution-graph', link, { token }));
  assert.deepEqual(data, {
    of: 'riya',
    shown: { weeks, total: 20, currentStreak: 2, longestStreak: 5 },
  });
  assert.deepEqual(asked, [GRAPHQL]);
  assert.deepEqual(JSON.parse(sent[0]!).variables, { login: 'riya' });
  assert.equal(headers[0].Authorization, `Bearer ${token}`);

  // Without a key GitHub isn't asked at all, and the words don't blame it.
  assert.equal(await read('contribution-graph', link), 'no-key');
  assert.equal(asked.length, 1);
  assert.match(missMessage('contribution-graph', 'no-key'), /just now/);

  // GitHub says 200 for these, and what's wrong in the answer.
  const says = (type: string) => ({
    json: { data: { user: null }, errors: [{ type, message: 'no' }] },
  });
  answers[GRAPHQL] = says('NOT_FOUND');
  assert.equal(await read('contribution-graph', link, { token }), 'not-found');
  answers[GRAPHQL] = says('RATE_LIMITED');
  assert.equal(await read('contribution-graph', link, { token }), 'limit');
  // A calendar with a hole in it would draw days in the wrong row.
  for (const broken of [
    [],
    [[1], [1, 2], [3]],
    [[1, -1]],
    [Array(8).fill(1)],
    Array(55).fill([1, 1, 1, 1, 1, 1, 1]),
  ]) {
    answers[GRAPHQL] = year(broken);
    assert.equal(await read('contribution-graph', link, { token }), 'unread');
  }
  // Someone with none this year still has a year to show.
  answers[GRAPHQL] = year([[0, 0, 0]]);
  const none = ok(await read('contribution-graph', link, { token }));
  assert.deepEqual(none.shown, {
    weeks: [[0, 0, 0]],
    total: 0,
    currentStreak: 0,
    longestStreak: 0,
  });
});

test('a package’s version and its downloads by week', async () => {
  const now = Date.parse('2026-12-24T10:00:00Z');
  const days = (counts: number[]) => ({
    downloads: counts.map((downloads) => ({ downloads, day: '2026-01-01' })),
  });
  // The last day isn't counted by npm yet.
  assert.deepEqual(
    weeksOf(days([9, ...Array(7).fill(1), ...Array(7).fill(2), 0])),
    [7, 14]
  );
  const { read, asked } = reader({
    'https://registry.npmjs.org/@riya%2Fbread/latest': {
      json: { name: '@riya/bread', version: '1.2.3' },
    },
    'https://api.npmjs.org/downloads/range/2026-09-28:2026-12-23/@riya/bread': {
      json: days(Array(87).fill(10)),
    },
  });
  const link = 'https://www.npmjs.com/package/@riya/bread';
  const data = ok(await read('package-stats', link, { now }));
  assert.equal(asked.length, 2);
  assert.deepEqual(data, {
    of: '@riya/bread',
    shown: {
      name: '@riya/bread',
      version: '1.2.3',
      weeklyDownloads: 70,
      history: Array(12).fill(70),
      url: link,
    },
  });
  assert.equal(
    await read('package-stats', 'https://www.npmjs.com/package/none', { now }),
    'not-found'
  );
});

test('a section shows only what its link names now, and only the app writes it', () => {
  const props = {
    repo: 'https://github.com/riya/bread-timer',
    data: {
      of: 'riya/bread-timer',
      shown: { name: 'bread-timer', owner: 'riya', stars: 1, forks: 0 },
    },
    updatedAt: '2026-12-24T10:00:00.000Z',
  };
  const ready = readyProps('repo-card', props);
  assert.deepEqual(ready.missing, []);
  assert.deepEqual(ready.props.data, {
    name: 'bread-timer',
    owner: 'riya',
    stars: 1,
    forks: 0,
    url: 'https://github.com/riya/bread-timer',
  });
  // The link itself never reaches the page.
  assert.equal(ready.props.repo, undefined);
  const changed = { ...props, repo: 'https://github.com/riya/other' };
  assert.equal(liveSectionShown('repo-card', changed), null);
  assert.deepEqual(blockProblems('repo-card', changed), [
    LIVE_SECTIONS['repo-card'].fix,
  ]);
  // A save can't change it, or drop it.
  const sent = savedProps('repo-card', { repo: props.repo, data: { of: 'x' } });
  assert.deepEqual(keepAppOwned('repo-card', sent!, props), props);
});

test('each section asks for its link first, and says what a wrong one should be', () => {
  for (const type of LIVE_TYPES) {
    const { setting } = LIVE_SECTIONS[type];
    const label = blockPanel(type)?.settings.find(
      (field) => field.name === setting
    )?.label;
    assert.deepEqual(readyProps(type, {}).missing, [label], type);
    const wrong = blockProblems(type, { [setting]: 'mailto:riya@example.com' });
    assert.ok(
      wrong.some((problem) => problem.includes('Paste')),
      `${type}: ${wrong}`
    );
  }
});

test('kept details that aren’t right are left out, one by one', () => {
  const kept =
    'https://app.example.com/files/0f8d6c1e-5b0a-4c55-9a3e-2b7f1d9c4e10';
  const data = liveData('latest-posts', {
    of: 'https://blog.example.com/feed',
    via: 'javascript:alert(1)',
    shown: [
      { title: 'A', href: 'https://blog.example.com/a', image: kept },
      { title: 'B', href: 'javascript:alert(1)' },
      { title: '', href: 'https://blog.example.com/c' },
      { title: 'A twice', href: 'https://blog.example.com/a' },
      // A picture from anywhere but the site's own.
      {
        title: 'D',
        href: 'https://blog.example.com/d',
        image: 'https://x.example/d.jpg',
      },
      'E',
    ],
  });
  assert.deepEqual(data, {
    of: 'https://blog.example.com/feed',
    shown: [
      { title: 'A', href: 'https://blog.example.com/a', image: kept },
      { title: 'D', href: 'https://blog.example.com/d' },
    ],
  });
  // An episode plays only from https.
  assert.equal(
    liveData('podcast-episodes', {
      of: 'https://x.example/feed',
      shown: [{ title: 'A', audioUrl: 'http://x.example/a.mp3' }],
    }),
    null
  );
  assert.equal(liveData('repo-card', { of: 'a/b', shown: [] }), null);
});

test('long episodes still leave room for the section’s own settings', () => {
  const long = (n: number) =>
    `https://track.example.com/${n}/${'a'.repeat(900)}.mp3`;
  const data = fitted({
    of: 'https://x.example/feed',
    shown: Array.from({ length: 20 }, (_, n) => ({
      title: `Episode ${n}`,
      audioUrl: long(n),
    })),
  } as LiveData);
  assert.ok(JSON.stringify(data).length <= MAX_DATA_LENGTH);
  assert.ok(MAX_DATA_LENGTH < MAX_PROPS_LENGTH);
  assert.equal((data.shown as { title: string }[])[0].title, 'Episode 0');
});

test('times are drawn in the page’s language', () => {
  const at = '2026-11-12T23:30:00.000Z';
  const [post] = drawnLive(
    'latest-posts',
    [{ title: 'A', href: 'https://x.example/a', at }],
    'en'
  ) as { date: string; dateTime: string }[];
  assert.equal(post.date, '12 Nov 2026');
  assert.equal(post.dateTime, at);
  const episode = (language?: string) =>
    (
      drawnLive(
        'podcast-episodes',
        [
          {
            title: 'A',
            audioUrl: 'https://x.example/a.mp3',
            at,
            seconds: 2520,
          },
        ],
        language
      ) as { detail: string }[]
    )[0].detail;
  assert.equal(episode(), '12 Nov 2026 · 42 min');
  assert.match(episode('de'), /12\. Nov\. 2026 · 42/);
  assert.equal(episode('not a language'), '12 Nov 2026 · 42 min');
});
