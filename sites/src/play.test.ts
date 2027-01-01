// The lesson player's host (docs/COURSES.md, "The player"): who gets its
// page, the rules it's sent with, what it's told, renewals, captions and
// sound, on both databases. Every value is made up. Run with `npm test`.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import {
  courseFileKey,
  type Track,
} from '../../src/lib/courses/media-store.ts';
import { playerAddress } from '../../src/lib/courses/player/address.ts';
import type { Pass } from '../../src/lib/courses/player/pass.ts';
import { madeUpBucket, pemOf } from '../../src/test/course-files.ts';
import { filmLesson, SECRET } from '../../src/test/course-player.ts';
import {
  type CourseWorld,
  courseWorld,
  day,
  type Shop,
} from '../../src/test/course-world.ts';
import type { FilmData } from './player/data.ts';
import {
  partOf,
  type PlayEnv,
  type PlayerFiles,
  playerPath,
  servePlayer,
} from './play.ts';

const files: PlayerFiles = {
  script: { name: 'player-0123456789ab.js', text: 'script' },
  style: { name: 'player-ba9876543210.css', text: 'style' },
  hls: { name: 'hls-00112233aabb.js', text: 'hls' },
  worker: { name: 'hls-worker-ffeeddccbbaa.js', text: 'worker' },
};
const HOST = 'https://play.levuche.page';

let world: CourseWorld;
let shop: Shop;
let env: PlayEnv;
let bucket: ReturnType<typeof madeUpBucket>;
before(async () => {
  world = await courseWorld();
  shop = await world.shop();
});
after(() => world?.close());
beforeEach(() => {
  world.at(day(0));
  bucket = madeUpBucket();
  env = {
    ...world.env,
    ...SECRET,
    FILES: bucket,
    MUX_TOKEN_ID: 'made-up',
    MUX_TOKEN_SECRET: 'made-up',
    MUX_SIGNING_KEY_ID: 'made-up',
    MUX_SIGNING_KEY: btoa(pemOf('pkcs8')),
  } as PlayEnv;
});

const ask = (
  address: string,
  init: RequestInit & { headers?: Record<string, string> } = {},
  over: Partial<PlayEnv> = {}
) => {
  const request = new Request(address, init);
  const own = { ...env, ...over };
  const path = playerPath(new URL(address), own);
  assert.notEqual(path, null);
  return servePlayer(request, own, files, path!, new Date(world.now()));
};
const addressOf = async (pass: Pass, base = HOST) =>
  (await playerAddress({ ...env }, base, pass, new Date(world.now())))!;
const open = async (pass: Pass, over: Partial<PlayEnv> = {}) =>
  ask(await addressOf(pass), { headers: { 'Sec-Fetch-Dest': 'iframe' } }, over);
const filmOf = async (response: Response): Promise<FilmData> => {
  const [, text] = /data-film="([^"]*)"/.exec(await response.text()) ?? [];
  assert.ok(text);
  return JSON.parse(
    text.replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
  ) as FilmData;
};
const tell = async (
  path: 'start' | 'saw' | 'renew',
  body: object | string,
  { origin = HOST, over = {} as Partial<PlayEnv> } = {}
) => {
  const response = await ask(
    `${HOST}/${path}`,
    {
      method: 'POST',
      headers: { Origin: origin },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    },
    over
  );
  return { status: response.status, body: await response.json() };
};
const later = (seconds: number) =>
  world.at(new Date(Date.parse(day(0)) + seconds * 1000).toISOString());
const policyOf = (response: Response) =>
  new Map(
    response.headers
      .get('Content-Security-Policy')!
      .split('; ')
      .map((one) => {
        const [name, ...values] = one.split(' ');
        return [name, values.join(' ')];
      })
  );

test('only its own address is the player’s', () => {
  const path = (address: string, more = {}) =>
    playerPath(new URL(address), more);
  assert.equal(path(`${HOST}/v/abc`), 'v/abc');
  assert.equal(path('https://maya.levuche.page/v/abc'), null);
  assert.equal(path('https://levuche.page/play/v/abc'), null);
  const dev = { SITES_PATH_HOST: 'sites-dev.levuche.com' };
  assert.equal(path('https://sites-dev.levuche.com/play/v/abc', dev), 'v/abc');
  assert.equal(path('https://sites-dev.levuche.com/play', dev), '');
  assert.equal(path('https://sites-dev.levuche.com/player', dev), null);
  assert.equal(path('https://sites-dev.levuche.com/maya/play', dev), null);
});

test('a learner’s player: strict rules, no cookie, and nothing that names them', async () => {
  const one = await filmLesson(world, shop);
  const response = await open({
    ...one.learner,
    title: '"><script>x</script>',
    next: { title: 'Next', path: '/account/course/c/i' },
  });
  assert.equal(response.status, 200);
  const policy = policyOf(response);
  const home = new URL(`https://${(await handle()) ?? ''}.levuche.page`).origin;
  assert.deepEqual(Object.fromEntries(policy), {
    'default-src': "'none'",
    'script-src': `${HOST}/${files.script.name} ${HOST}/${files.hls.name}`,
    'worker-src': `${HOST}/${files.worker.name}`,
    'connect-src': `${HOST}/ https://*.mux.com`,
    'media-src': `${HOST}/ blob: https://*.mux.com`,
    'img-src': 'https://image.mux.com',
    'style-src': `${HOST}/${files.style.name}`,
    'base-uri': "'none'",
    'form-action': "'none'",
    'frame-ancestors': home,
  });
  for (const [name, value] of [
    ['Set-Cookie', null],
    ['X-Frame-Options', null],
    ['Referrer-Policy', 'no-referrer'],
    ['Cache-Control', 'no-store'],
  ] as const)
    assert.equal(response.headers.get(name), value);
  const copy = response.clone();
  const text = await copy.text();
  assert.ok(!text.includes('<script>x'));
  assert.ok(!/ on\w+=| style=|<style/.test(text));
  assert.ok(text.includes('<noscript>'));
  assert.ok(!text.includes(one.buyer.passId));
  const film = await filmOf(response);
  assert.equal(film.parent, home);
  assert.match(film.links.stream, /^https:\/\/stream\.mux\.com\/play/);
  assert.ok(film.links.left >= 3590);
  assert.equal(film.next?.href, `${home}/account/course/c/i`);
  assert.equal(
    film.lesson,
    `${home}/account/course/${one.course.id}/${one.film}`
  );
});

const handle = async () =>
  (
    await world.all<{ handle: string }>(
      'DB',
      `SELECT handle FROM handles WHERE site_id = ?1`,
      shop.siteId
    )
  )[0]?.handle;

test('the team looks from the app only, and a free lesson needs nobody', async () => {
  const one = await filmLesson(world, shop, {
    rules: { availability: [], required: true, preview: true },
  });
  const team = await open(one.pass({ t: 'team' }));
  assert.equal(
    policyOf(team).get('frame-ancestors'),
    'https://app.levuche.com'
  );
  assert.equal((await filmOf(team)).learner, false);
  const free = await filmOf(await open(one.pass({ t: 'preview' })));
  assert.match(free.lesson!, /\/preview\//);
});

test('a wrong, old or copied address shows no film, and says what to do', async () => {
  const one = await filmLesson(world, shop);
  const address = await addressOf(one.learner);
  const shows = async (response: Response, status: number, words: RegExp) => {
    assert.equal(response.status, status);
    assert.equal(policyOf(response).get('script-src'), undefined);
    const text = await response.text();
    assert.ok(!text.includes('data-film') && !text.includes('mux'));
    assert.match(text, words);
  };
  await shows(await ask(`${address}x`), 404, /isn’t available right now/);
  await shows(
    await ask(address, { headers: { 'Sec-Fetch-Dest': 'document' } }),
    403,
    /target="_top"/
  );
  await shows(await open(one.pass({ t: 'preview' })), 403, /can’t open/);
  const elsewhere = await world.shop();
  await shows(
    await open({ ...one.learner, siteId: elsewhere.siteId }),
    404,
    /right now/
  );
  await shows(
    await open(one.learner, { COURSE_SECRET_1: '' } as object),
    404,
    /right now/
  );
  await shows(
    await open(one.learner, {
      PLAY_LIMITER: { limit: async () => ({ success: false }) },
    }),
    429,
    /Wait a minute/
  );
  later(3601);
  await shows(await ask(address), 410, /Open the lesson again/);
});

test('what it’s told is kept, and only from its own page', async () => {
  const one = await filmLesson(world, shop, { seconds: 100 });
  const { key } = await filmOf(await open(one.learner));
  const first = await tell('start', { key });
  assert.equal(first.status, 200);
  const { session } = first.body;
  later(50);
  const said = { key, session, parts: [[0, 50]], position: 50 };
  assert.equal(
    (await tell('saw', said, { origin: 'https://evil.example' })).status,
    403
  );
  assert.deepEqual(await tell('saw', said), {
    status: 200,
    body: { session, goOn: true, done: false },
  });
  later(100);
  const done = await tell('saw', {
    ...said,
    parts: [[50, 100]],
    position: 100,
  });
  assert.equal(done.body.done, true);
  assert.equal(
    (await tell('saw', { ...said, session: 'nobodynobody' })).status,
    409
  );
  for (const bad of ['', '{', '[]', `"${'x'.repeat(30_000)}"`])
    assert.ok([400, 403].includes((await tell('saw', bad)).status));
  assert.equal((await tell('saw', { ...said, parts: 'all' })).status, 400);
  assert.equal((await tell('saw', { ...said, key: 'x' })).status, 403);
  // The address of the page is no key, and the key no address.
  const pass = (await addressOf(one.learner)).split('/v/')[1];
  assert.equal((await tell('saw', { ...said, key: pass })).status, 403);
  assert.equal((await ask(`${HOST}/v/${key}`)).status, 404);
  const down = { LEARNING_DB: undefined };
  assert.equal((await tell('saw', said, { over: down })).status, 503);
  later(24 * 3600 + 1);
  assert.equal((await tell('saw', said)).status, 410);
});

test('a new address while they may watch, and none once it was taken back', async () => {
  const one = await filmLesson(world, shop);
  const { key } = await filmOf(await open(one.learner));
  later(3000);
  const fresh = await tell('renew', { key });
  assert.equal(fresh.status, 200);
  assert.notEqual(fresh.body.key, key);
  assert.match(fresh.body.links.stream, /token=/);
  // The learners' database is down: people who are in go on.
  assert.equal(
    (await tell('renew', { key }, { over: { LEARNING_DB: undefined } })).status,
    200
  );
  await shop.learners.writeGrant(
    { ...one.buyer.grant, revoked: 'refund', readAt: world.now() },
    one.buyer.learnerId
  );
  later(3100);
  assert.equal((await tell('renew', { key: fresh.body.key })).status, 403);
  // What they had watched before that is still theirs to tell.
  assert.equal((await tell('start', { key })).status, 200);
});

test('captions are ours, marked when a computer wrote them, with chapters', async () => {
  const one = await filmLesson(world, shop);
  const vtt = 'WEBVTT\n\n00:00.000 --> 00:02.000\n<i>Made-up</i> words.\n';
  for (const [kind, language, source] of [
    ['captions', 'en', 'automatic'],
    ['captions', 'pt-BR', 'uploaded'],
    ['chapters', 'en', 'uploaded'],
  ] as [Track['kind'] & string, string, Track['source']][]) {
    const storeKey = `tracks/${kind}-${language}`;
    await bucket.put(storeKey, new TextEncoder().encode(vtt));
    shop.good(
      await shop.media.saveTrack(one.media, {
        ...{ id: crypto.randomUUID(), storeKey, language, source },
        kind: kind as 'captions',
        isDefault: false,
      })
    );
  }
  const film = await filmOf(await open(one.learner));
  assert.deepEqual(
    film.tracks.map((track) => [track.name, track.automatic]),
    [
      ['English', true],
      ['Português', false],
    ]
  );
  assert.deepEqual(film.chapters, [{ at: 0, title: 'Made-up words.' }]);
  const words = await ask(film.tracks[0].src);
  assert.match(words.headers.get('Content-Type')!, /^text\/vtt/);
  assert.match(await words.text(), /00:00:02\.000\nMade-up words\./);
  assert.equal((await ask(`${HOST}/words/${film.key}`)).status, 404);
  assert.ok(!JSON.stringify(film).includes('tracks/'));
});

test('sound plays from the private bucket, in parts, for its learner', async () => {
  const one = await filmLesson(world, shop, { kind: 'audio', seconds: 10 });
  await bucket.put(
    courseFileKey(one.media),
    new TextEncoder().encode('0123456789')
  );
  const film = await filmOf(await open(one.learner));
  assert.equal(film.sound, true);
  const { stream } = film.links;
  const whole = await ask(stream);
  assert.equal(whole.status, 200);
  assert.equal(whole.headers.get('Content-Type'), 'audio/mpeg');
  assert.equal(whole.headers.get('Accept-Ranges'), 'bytes');
  assert.equal(await whole.text(), '0123456789');
  const part = await ask(stream, { headers: { Range: 'bytes=2-4' } });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('Content-Range'), 'bytes 2-4/10');
  assert.equal(await part.text(), '234');
  const past = await ask(stream, { headers: { Range: 'bytes=10-' } });
  assert.equal(past.status, 416);
  later(5 * 3600);
  assert.equal((await ask(stream)).status, 403);
  assert.deepEqual(
    ['bytes=-3', 'bytes=7-', 'bytes=0-99', 'bytes=1-2,4-5', null].map((one) =>
      partOf(one, 10)
    ),
    [
      { offset: 7, length: 3, part: true },
      { offset: 7, length: 3, part: true },
      { offset: 0, length: 10, part: true },
      { offset: 0, length: 10, part: false },
      { offset: 0, length: 10, part: false },
    ]
  );
});

test('its files are kept for good, and nothing else is there', async () => {
  const script = await ask(`${HOST}/${files.script.name}`);
  assert.match(script.headers.get('Cache-Control')!, /immutable/);
  assert.match(script.headers.get('Content-Type')!, /^text\/javascript/);
  const older = await ask(`${HOST}/hls-worker-000000000000.js`);
  assert.equal(await older.text(), 'worker');
  assert.equal(older.headers.get('Cache-Control'), 'no-store');
  for (const path of ['', 'player.js', 'x', 'start', 'v', 'sound/x', 'words/x'])
    assert.equal((await ask(`${HOST}/${path}`)).status, 404, path);
  assert.equal((await ask(`${HOST}/v/x`, { method: 'DELETE' })).status, 405);
  assert.match(await (await ask(`${HOST}/robots.txt`)).text(), /Disallow: \//);
});
