// Files in lessons, from the first press to the last byte deleted: uploads,
// what the host says of a video, the malware check, captions, limits and the
// night. Both databases are real, the bucket and the host are made up
// (../../test/course-files.ts). Run with `npm test`.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { madeUpBucket, madeUpMux, signedAt } from '../../test/course-files.ts';
import { courseWorld, day, type Shop } from '../../test/course-world.ts';
import { courseMedia, type MediaParts } from './course-media.ts';
import {
  checkFile,
  giveUpChecking,
  standInScan,
  type Verdict,
} from './file-check.ts';
import { fileLink } from './file-links.ts';
import { lessonTranscript } from './lesson-text.ts';
import { cuesToVtt } from './captions.ts';
import { MAX_BYTES, PAGE_LIMITS, UNUSED_DAYS } from './media-limits.ts';
import { courseMediaNight } from './media-night.ts';
import { courseFileKey, courseUploadKey, mediaReady } from './media-store.ts';
import { takeHostMessage } from './video-message.ts';
import {
  costOf,
  courseSalesPaused,
  limitsOf,
  setLimits,
  yearFrom,
} from './video-use.ts';

let world: Awaited<ReturnType<typeof courseWorld>>;
let video: Awaited<ReturnType<typeof madeUpMux>>;
let bucket = madeUpBucket();
const clock = () => new Date(world.now());

before(async () => {
  world = await courseWorld();
  video = await madeUpMux(clock);
});
after(async () => {
  video.stop();
  await world.close();
});
beforeEach(() => {
  world.at(day(0));
  bucket = madeUpBucket();
  video.mux.setDown(false);
  Object.assign(video.mux.next, { seconds: 90, broken: false, captions: true });
});

const partsOf = (shop: Shop, more: Partial<MediaParts> = {}): MediaParts => ({
  db: world.env.DB,
  env: world.env,
  bucket,
  clock,
  workspaceId: shop.workspaceId,
  siteId: shop.siteId,
  by: 'user-1',
  appUrl: 'https://app.example/',
  host: video.host,
  signer: null,
  checker: { scan: standInScan },
  ...more,
});
const of = (shop: Shop, more: Partial<MediaParts> = {}) =>
  courseMedia(partsOf(shop, more));
type Answer = { ok: boolean; reason?: string };
const why = (answer: Answer) => (answer.ok ? 'ok' : answer.reason);
const good = <T extends Answer>(answer: T) => {
  assert.ok(answer.ok, JSON.stringify(answer));
  return answer as Extract<T, { ok: true }>;
};
const text = (value: string) => new TextEncoder().encode(value);
const PDF = text('%PDF-1.7 made up');

const film = (more = {}) => ({
  kind: 'video',
  fileName: 'made-up.mp4',
  bytes: 1000,
  seconds: 90,
  language: 'en-GB',
  ...more,
});
const paper = (more = {}) => ({
  kind: 'pdf',
  fileName: 'made-up.pdf',
  bytes: PDF.length,
  ...more,
});
/** A video that is sent, prepared and ready. */
async function readyFilm(shop: Shop, more = {}) {
  const media = of(shop);
  const started = good(await media.start(film(more)));
  await video.send(started.upload.url);
  await media.finish(started.media.id);
  return good(await media.finish(started.media.id)).media;
}
async function readyPaper(shop: Shop, more: Partial<MediaParts> = {}) {
  const media = of(shop, more);
  const { id } = good(await media.start(paper())).media;
  return good(await media.receive(id, PDF)).media;
}
const night = (more = {}) =>
  courseMediaNight({
    env: world.env,
    bucket,
    host: video.host,
    mail: null,
    appUrl: 'https://app.example',
    now: clock(),
    ...more,
  });
const hours = (n: number) =>
  new Date(Date.parse(day(0)) + n * 3_600_000).toISOString();

test('a video goes to its host, and comes back ready with its captions', async () => {
  const shop = await world.shop();
  const media = of(shop);
  const { media: view, upload } = good(await media.start(film()));
  assert.equal(view.status, 'uploading');
  assert.equal(upload.how, 'parts');
  assert.equal(why(await media.watch(view.id)), 'not-ready');
  assert.equal(good(await media.finish(view.id)).media.status, 'uploading');

  // In parts, one of them after a lost connection.
  const part = (from: number, to: number) =>
    fetch(upload.url, {
      method: 'PUT',
      body: new Uint8Array(to - from),
      headers: { 'content-range': `bytes ${from}-${to - 1}/1000` },
    });
  assert.equal((await part(0, 600)).status, 308);
  const asked = await fetch(upload.url, {
    method: 'PUT',
    headers: { 'content-range': 'bytes */1000' },
  });
  assert.equal(asked.headers.get('range'), 'bytes=0-599');
  assert.equal((await part(600, 1000)).status, 200);

  assert.equal(good(await media.finish(view.id)).media.status, 'processing');
  const ready = good(await media.finish(view.id)).media;
  assert.equal(ready.status, 'ready');
  assert.deepEqual([ready.seconds, ready.width, ready.height], [90, 1280, 720]);
  assert.deepEqual(
    ready.tracks.map(({ language, source, checked, isDefault }) => ({
      language,
      source,
      checked,
      isDefault,
    })),
    [{ language: 'en', source: 'automatic', checked: false, isDefault: true }]
  );
  assert.ok(mediaReady((await shop.media.get(view.id))!));
  const links = good(await media.watch(view.id));
  assert.match(links.stream, /\.m3u8\?token=/);
  // Nothing of the host's keys is in what the browser gets.
  const kept = (await shop.media.get(view.id))!;
  for (const secret of [kept.storeKey, kept.playbackKey!])
    assert.ok(!JSON.stringify(ready).includes(secret));
  // Said again, nothing changes, and there are no second captions.
  assert.deepEqual(good(await media.finish(view.id)).media, ready);
  assert.equal(bucket.kept.size, 1);
});

test('without a host video says so, and everything else works', async () => {
  const shop = await world.shop();
  const answer = await of(shop, { host: null }).start(film());
  assert.equal(why(answer), 'not-set-up');
  assert.match(!answer.ok ? answer.words : '', /Video isn’t set up yet/);
  assert.equal((await readyPaper(shop, { host: null })).status, 'ready');
  // And without a checker no file is taken: nobody could ever open it.
  assert.equal(
    why(await of(shop, { checker: null }).start(paper())),
    'not-set-up'
  );
});

test('bad input is refused before anything is asked or kept', async () => {
  const shop = await world.shop();
  const media = of(shop);
  const asked = video.mux.asked.length;
  for (const [input, reason] of [
    [{}, 'bad-value'],
    [film({ kind: 'film' }), 'bad-value'],
    [film({ fileName: 4 }), 'bad-value'],
    [film({ bytes: 0 }), 'empty'],
    [film({ bytes: -1 }), 'bad-value'],
    [film({ bytes: 1.5 }), 'bad-value'],
    [film({ bytes: '1000' }), 'bad-value'],
    [film({ bytes: MAX_BYTES.video + 1 }), 'too-big'],
    [film({ seconds: 3 * 3600 + 1 }), 'too-long'],
    [paper({ kind: 'picture', bytes: MAX_BYTES.picture + 1 }), 'too-big'],
    [paper({ bytes: MAX_BYTES.pdf + 1 }), 'too-big'],
  ] as const)
    assert.equal(why(await media.start(input)), reason, JSON.stringify(input));
  assert.equal(video.mux.asked.length, asked);
  assert.deepEqual(await media.list({}), []);
  for (const id of [null, 5, '', '../x', 'NOPE'])
    assert.equal(why(await media.finish(id)), 'gone');
});

test('another page’s files are never there, whatever is asked of them', async () => {
  const [mine, other] = [await world.shop(), await world.shop()];
  const { id, tracks } = await readyFilm(mine);
  const theirs = of(other);
  for (const answer of [
    theirs.finish(id),
    theirs.remove(id),
    theirs.rename(id, 'x'),
    theirs.setPoster(id, 1),
    theirs.watch(id),
    theirs.readCaptions(id, tracks[0].id),
    theirs.saveCaptions(id, { language: 'en', text: 'x' }),
    theirs.checkCaptions(id, tracks[0].id),
    theirs.removeCaptions(id, tracks[0].id),
    theirs.saveTranscript(id, { language: 'en', text: 'x' }),
    theirs.receive(id, PDF),
  ])
    assert.equal(why(await answer), 'gone');
  assert.deepEqual(await theirs.list({ ids: [id] }), []);
  assert.equal((await of(mine).list({ ids: [id, 'x'] })).length, 1);
});

test('a page nobody sells from keeps no files', async () => {
  const { siteStore } = await import('../db.ts');
  const site = await siteStore(world.env.DB, { workspaceId: 'ws-bare' }).create(
    'made-up-bare'
  );
  const bare = { workspaceId: 'ws-bare', siteId: site!.id } as Shop;
  assert.equal(why(await of(bare).start(paper())), 'no-seller');
  assert.equal(why(await of(bare).start(film())), 'no-seller');
});

test('the host is down: nothing is left behind, and asking again works', async () => {
  const shop = await world.shop();
  const media = of(shop);
  video.mux.setDown(true);
  assert.equal(why(await media.start(film())), 'try-again');
  assert.deepEqual(await media.list({}), []);
  assert.deepEqual(await shop.media.stored(), { bytes: 0, seconds: 0 });
  video.mux.setDown(false);
  const { media: view, upload } = good(await media.start(film()));
  await video.send(upload.url);
  video.mux.setDown(true);
  assert.equal(why(await media.finish(view.id)), 'try-again');
  video.mux.setDown(false);
  await media.finish(view.id);
  assert.equal(good(await media.finish(view.id)).media.status, 'ready');
});

test('what the host can’t use, or is too long, fails and says why', async () => {
  const shop = await world.shop();
  const media = of(shop);
  Object.assign(video.mux.next, { broken: true });
  const broken = await readyFilm(shop);
  assert.deepEqual([broken.status, broken.reason], ['failed', 'host-refused']);
  // The browser said 90 seconds; it was four hours.
  Object.assign(video.mux.next, { broken: false, seconds: 4 * 3600 });
  const videos = video.mux.videos.size;
  const long = await readyFilm(shop);
  assert.deepEqual([long.status, long.reason], ['failed', 'too-long']);
  assert.equal(video.mux.videos.size, videos, 'and it’s gone from the host');
  assert.deepEqual(await shop.media.stored(), { bytes: 0, seconds: 0 });
  assert.equal(why(await media.watch(long.id)), 'not-ready');
});

test('messages: signed ones only, twice, late or in any order', async () => {
  const shop = await world.shop();
  const media = of(shop);
  const { media: view, upload } = good(await media.start(film()));
  const { storeKey } = (await shop.media.get(view.id))!;
  const uploadId = storeKey.replace('upload:', '');
  const take = (type: string, data: object, headers?: Headers) => {
    const body = video.mux.message(type, data);
    return takeHostMessage(
      { db: world.env.DB, bucket, host: video.host, clock },
      body,
      headers ?? signedAt(body, clock())
    );
  };
  assert.equal(
    await take('video.asset.ready', { id: 'x' }, new Headers()),
    'forged'
  );
  assert.equal(await take('video.asset.ready', { id: 'x' }), 'unknown');
  await video.send(upload.url);
  const videoId = video.mux.uploads.get(uploadId).asset_id;
  // "Ready" comes before anyone told us the upload became a video.
  const ready = { id: videoId, upload_id: uploadId };
  assert.equal(await take('video.asset.ready', ready), 'done');
  assert.equal(await take('video.asset.ready', ready), 'done');
  const [now] = await media.list({ ids: [view.id] });
  assert.equal(now.status, 'ready');
  // Old ones after that change nothing.
  await take('video.asset.created', ready);
  await take('video.upload.asset_created', {
    id: uploadId,
    asset_id: videoId,
  });
  await take('video.asset.track.ready', { id: 't', asset_id: videoId });
  assert.deepEqual((await media.list({ ids: [view.id] }))[0], now);
  // Two at once keep one set of captions.
  await Promise.all([1, 2, 3].map(() => take('video.asset.ready', ready)));
  assert.equal((await shop.media.tracks(view.id)).length, 1);
  assert.equal(bucket.kept.size, 1);
  // When the host can't be asked, it's told to send the message again.
  video.mux.setDown(true);
  assert.equal(await take('video.asset.ready', ready), 'again');
});

test('a file is checked before anyone can open it, and only then has a link', async () => {
  const shop = await world.shop();
  const lined: string[] = [];
  const signer = {
    accountId: 'a'.repeat(32),
    bucket: 'made-up',
    accessKeyId: 'made-up',
    secretAccessKey: 'made-up',
  };
  const media = of(shop, {
    signer,
    checker: {
      queue: { send: async ({ id }) => void lined.push(id) },
    },
  });
  const { media: view, upload } = good(await media.start(paper()));
  assert.equal(upload.how, 'whole');
  const address = new URL(upload.url);
  assert.equal(address.pathname, `/made-up/${courseUploadKey(view.id)}`);
  assert.match(
    address.searchParams.get('X-Amz-SignedHeaders')!,
    /content-length/
  );
  assert.equal(why(await media.finish(view.id)), 'not-ready');
  await bucket.put(courseUploadKey(view.id), PDF);
  // Said twice at once: one goes in line.
  await Promise.all([media.finish(view.id), media.finish(view.id)]);
  assert.deepEqual(lined, [view.id]);
  const row = async () => (await shop.media.get(view.id))!;
  assert.equal(good(await media.finish(view.id)).media.status, 'checking');
  assert.equal(mediaReady(await row()), false);
  assert.equal(await fileLink(signer, await row()), null);
  assert.ok(!bucket.kept.has(courseFileKey(view.id)));

  const parts = { db: world.env.DB, bucket, clock };
  const say = (verdict: Verdict) => async (body: ReadableStream) => {
    await body.cancel();
    return verdict;
  };
  assert.equal(await checkFile(parts, view.id, say({ is: 'down' })), 'again');
  assert.equal(mediaReady(await row()), false);
  assert.equal(await checkFile(parts, view.id, standInScan), 'done');
  assert.equal(await checkFile(parts, view.id, say({ is: 'harmful' })), 'done');
  assert.ok(mediaReady(await row()));
  assert.equal((await row()).sha256?.length, 64);
  assert.deepEqual([...bucket.kept.keys()], [courseFileKey(view.id)]);
  const link = new URL((await fileLink(signer, await row()))!);
  assert.equal(link.pathname, `/made-up/${courseFileKey(view.id)}`);
  assert.equal(
    link.searchParams.get('response-content-type'),
    'application/pdf'
  );
  assert.match(
    link.searchParams.get('response-content-disposition')!,
    /^inline; filename="made-up\.pdf"/
  );
  assert.ok(Number(link.searchParams.get('X-Amz-Expires')) <= 900);
});

test('bytes changed after the check are never the ones people get', async () => {
  const shop = await world.shop();
  const media = of(shop, {
    checker: { queue: { send: async () => undefined } },
  });
  const { id } = good(await media.start(paper())).media;
  await media.receive(id, PDF);
  const parts = { db: world.env.DB, bucket, clock };
  const other = PDF.slice().reverse();
  const swapped = async (body: ReadableStream) => {
    const verdict = await standInScan(body, PDF.length);
    // The upload's address still works while the checker looks.
    await bucket.put(courseUploadKey(id), other);
    return verdict;
  };
  assert.equal(await checkFile(parts, id, swapped), 'again');
  assert.ok(!bucket.kept.has(courseFileKey(id)));
  assert.equal(mediaReady((await shop.media.get(id))!), false);
});

test('harmful files are deleted, and those nobody can look into', async () => {
  const shop = await world.shop();
  const media = of(shop);
  const mark = text('%PDF- EICAR-STANDARD-ANTIVIRUS-TEST-FILE');
  const { id } = good(await media.start(paper({ bytes: mark.length }))).media;
  const bad = good(await media.receive(id, mark)).media;
  assert.deepEqual([bad.status, bad.reason], ['blocked', 'malware']);
  assert.match(bad.words, /harmful/);
  assert.equal(bucket.kept.size, 0);
  assert.equal(mediaReady((await shop.media.get(id))!), false);

  const wait = of(shop, {
    checker: { queue: { send: () => Promise.reject(new Error('full')) } },
  });
  const locked = good(await wait.start(paper())).media.id;
  assert.equal(good(await wait.receive(locked, PDF)).media.status, 'checking');
  const parts = { db: world.env.DB, bucket, clock };
  await checkFile(parts, locked, async () => ({ is: 'unsure' }));
  const [unsure] = await media.list({ ids: [locked] });
  assert.deepEqual([unsure.status, unsure.reason], ['failed', 'check-failed']);

  const never = good(await wait.start(paper())).media.id;
  await wait.receive(never, PDF);
  await giveUpChecking(parts, never);
  assert.equal((await media.list({ ids: [never] }))[0].reason, 'check-failed');
  assert.equal(bucket.kept.size, 0);
  // It's over for one that is clear.
  const fine = await readyPaper(shop);
  await giveUpChecking(parts, fine.id);
  assert.equal((await media.list({ ids: [fine.id] }))[0].status, 'ready');
});

test('a file is what its bytes say, and as big as it was said to be', async () => {
  const shop = await world.shop();
  const media = of(shop);
  const send = async (input: object, bytes: Uint8Array) => {
    const { id } = good(
      await media.start({ ...paper(), bytes: bytes.length, ...input })
    ).media;
    return good(await media.receive(id, bytes)).media;
  };
  assert.equal((await send({}, text('<html>'))).reason, 'wrong-type');
  assert.equal((await send({ kind: 'audio' }, PDF)).reason, 'wrong-type');
  assert.equal((await send({ kind: 'picture' }, PDF)).reason, 'wrong-type');
  assert.equal(
    (await send({ kind: 'file' }, text('MZ made up'))).reason,
    'wrong-type'
  );
  assert.equal((await send({ bytes: 5 }, PDF)).reason, 'wrong-size');
  assert.equal(bucket.kept.size, 0);

  // A picture loses what it says about where it was taken.
  const chunk = (name: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length);
    new DataView(out.buffer).setUint32(0, data.length);
    out.set(text(name), 4);
    out.set(data, 8);
    return out;
  };
  const header = new Uint8Array(13);
  new DataView(header.buffer).setUint32(0, 40);
  new DataView(header.buffer).setUint32(4, 30);
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('tEXt', text('GPS made-up place')),
    chunk('IDAT', text('pixels')),
    chunk('IEND', new Uint8Array(0)),
  ]);
  const picture = await send(
    { kind: 'picture', fileName: 'a.png' },
    new Uint8Array(png)
  );
  assert.deepEqual(
    [picture.status, picture.width, picture.height],
    ['ready', 40, 30]
  );
  const kept = bucket.kept.get(courseFileKey(picture.id))!;
  assert.equal(kept.type, 'image/png');
  assert.equal(kept.bytes.length, picture.bytes);
  assert.ok(!Buffer.from(kept.bytes).includes('GPS'));
});

test('captions: read, changed, checked, uploaded, taken away', async () => {
  const shop = await world.shop();
  const media = of(shop);
  const { id, tracks } = await readyFilm(shop);
  const [auto] = tracks;
  const { cues } = good(await media.readCaptions(id, auto.id));
  assert.deepEqual(cues, [{ start: 0, end: 2, text: 'Made-up words.' }]);
  assert.ok(good(await media.checkCaptions(id, auto.id)).track.checked);

  const edited = good(
    await media.saveCaptions(id, {
      text: cuesToVtt([{ ...cues[0], text: 'Better words.' }]),
      trackId: auto.id,
    })
  ).track;
  assert.deepEqual(
    [edited.source, edited.checked, edited.isDefault, edited.language],
    ['edited', true, true, 'en']
  );
  // The host's own never come back over a person's.
  await media.finish(id);
  await night();
  const now = await shop.media.tracks(id);
  assert.deepEqual(
    now.map((one) => one.source),
    ['edited']
  );
  assert.equal(bucket.kept.size, 1, 'the old text is deleted');
  assert.equal(
    why(await media.saveCaptions(id, { trackId: auto.id, text: 'x' })),
    'gone'
  );

  const hindi = good(
    await media.saveCaptions(id, {
      language: 'hi',
      text: '1\n00:00:00,000 --> 00:00:01,000\n<script>x</script>नमस्ते\n',
    })
  ).track;
  assert.deepEqual([hindi.source, hindi.isDefault], ['uploaded', false]);
  const { vtt } = good(await media.readCaptions(id, hindi.id));
  assert.equal(vtt, 'WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nxनमस्ते\n');
  for (const [input, reason] of [
    [{ language: 'en', text: 'no times' }, 'bad-captions'],
    [{ language: 'en', text: 'x'.repeat(500_001) }, 'captions-too-big'],
    [{ language: '../en', text: vtt }, 'bad-value'],
    [{ language: 'en' }, 'bad-value'],
  ] as const)
    assert.equal(why(await media.saveCaptions(id, input)), reason);

  const read = async (language: string) =>
    lessonTranscript(bucket, await shop.media.tracks(id), language);
  assert.deepEqual(await read('hi-IN'), {
    text: 'xनमस्ते',
    language: 'hi',
    unchecked: false,
  });
  assert.equal((await read('fr'))?.text, 'Better words.');
  const typed = good(
    await media.saveTranscript(id, { language: 'en', text: ' What is said. ' })
  ).track;
  assert.equal(typed.kind, 'transcript');
  assert.equal(
    good(await media.readCaptions(id, typed.id)).vtt,
    'What is said.'
  );
  assert.equal(
    why(await media.saveCaptions(id, { trackId: typed.id, text: vtt })),
    'bad-value'
  );
  assert.equal((await read('hi'))?.text, 'What is said.', 'typed goes first');
  const plain = await readyFilm(shop);
  assert.deepEqual(
    await lessonTranscript(bucket, await shop.media.tracks(plain.id), 'en'),
    { text: 'Made-up words.', language: 'en', unchecked: true }
  );
  good(await media.remove(plain.id));
  assert.equal(await lessonTranscript(bucket, [], 'en'), null);
  good(await media.removeCaptions(id, hindi.id));
  assert.equal(why(await media.removeCaptions(id, hindi.id)), 'gone');
  assert.equal(bucket.kept.size, 2);
  const sheet = await readyPaper(shop);
  assert.equal(
    why(await media.saveCaptions(sheet.id, { language: 'en', text: vtt })),
    'bad-value'
  );
});

test('names and pictures of a video', async () => {
  const shop = await world.shop();
  const media = of(shop);
  const { id } = await readyFilm(shop);
  assert.equal(
    good(await media.rename(id, ' Lesson 1 ')).media.fileName,
    'Lesson 1'
  );
  assert.equal(why(await media.rename(id, ' ')), 'bad-value');
  assert.equal(good(await media.setPoster(id, 12.7)).media.posterSeconds, 12);
  for (const bad of [-1, 91, NaN, '5'])
    assert.equal(why(await media.setPoster(id, bad)), 'bad-value');
});

test('hours of video: the ones on their way count, and the team may give more', async () => {
  const shop = await world.shop();
  const media = of(shop);
  const { DB } = world.env;
  assert.ok(
    await setLimits(
      DB,
      shop.siteId,
      { storedMinutes: 10, watchedMinutes: null, fileBytes: 100 },
      'staff-1'
    )
  );
  assert.deepEqual(await limitsOf(DB, shop.siteId), {
    storedMinutes: 10,
    watchedMinutes: PAGE_LIMITS.watchedMinutes,
    fileBytes: 100,
  });
  assert.equal(
    await setLimits(
      DB,
      'nobody',
      { storedMinutes: 1, watchedMinutes: 1, fileBytes: 1 },
      's'
    ),
    false
  );
  assert.equal(
    await setLimits(
      DB,
      shop.siteId,
      { storedMinutes: -1, watchedMinutes: 1, fileBytes: 1 },
      's'
    ),
    false
  );

  good(await media.start(film({ seconds: 500 })));
  assert.equal(why(await media.start(film({ seconds: 101 }))), 'video-full');
  const exact = good(await media.start(film({ seconds: 100 }))).media;
  assert.equal(
    why(await media.start(film({ seconds: undefined }))),
    'video-full'
  );
  good(await media.remove(exact.id));
  // Five at once: no more than fit.
  const some = await Promise.all(
    [1, 2, 3, 4, 5].map(() => media.start(film({ seconds: 60 })))
  );
  assert.ok(some.filter((one) => one.ok).length <= 1);
  assert.ok((await shop.media.stored()).seconds <= 600);
  const use = good(await media.videoUse());
  assert.equal(use.stored.limit, 10);
  assert.equal(use.stored.level, 'near');

  // A browser that says too little is found out by the host.
  Object.assign(video.mux.next, { seconds: 400 });
  const other = await world.shop();
  await setLimits(
    DB,
    other.siteId,
    { storedMinutes: 10, watchedMinutes: null, fileBytes: null },
    's'
  );
  assert.equal((await readyFilm(other, { seconds: 1 })).status, 'ready');
  assert.equal((await readyFilm(other, { seconds: 1 })).reason, 'video-full');

  assert.equal(why(await media.start(paper({ bytes: 101 }))), 'files-full');
  good(await media.start(paper({ bytes: 100 })));
  assert.equal(why(await media.start(paper({ bytes: 1 }))), 'files-full');
});

test('watched minutes: new video and new sales wait, nobody is cut off', async () => {
  const shop = await world.shop();
  const media = of(shop);
  const { id } = await readyFilm(shop);
  await setLimits(
    world.env.DB,
    shop.siteId,
    { storedMinutes: null, watchedMinutes: 100, fileBytes: null },
    's'
  );
  const month = world.now().slice(0, 7);
  await world.jobs.addPlayed(shop.siteId, month, 79 * 60);
  assert.equal(good(await media.videoUse()).watched.level, 'ok');
  await world.jobs.addPlayed(shop.siteId, yearFrom(clock()), 60);
  assert.equal(good(await media.videoUse()).watched.level, 'near');
  assert.equal(await courseSalesPaused(world.env, shop.siteId, clock()), false);
  await world.jobs.addPlayed(shop.siteId, month, 20 * 60);
  assert.equal(await courseSalesPaused(world.env, shop.siteId, clock()), true);
  assert.equal(why(await media.start(film())), 'watch-full');
  good(await media.start(paper()));
  good(await media.watch(id));
  assert.ok(mediaReady((await shop.media.get(id))!));
  // Next year the oldest month no longer counts.
  const later = new Date(Date.parse(day(0)) + 400 * 86_400_000);
  assert.equal(await courseSalesPaused(world.env, shop.siteId, later), false);
  // Nobody can say: an error to try again, never "go on".
  await assert.rejects(courseSalesPaused({ DB: world.env.DB }, shop.siteId), {
    name: 'LearningDown',
  });
  assert.equal(why(await of(shop, { env: {} }).videoUse()), 'try-again');
});

test('removing: not while it’s shown, and then the bytes go too', async () => {
  const shop = await world.shop();
  const media = of(shop);
  const { items } = await shop.course(['a']);
  const shown = await readyFilm(shop);
  shop.good(
    await shop.courses.saveItem(
      items.a,
      {
        body: {
          blocks: [{ id: 'b1', type: 'video', media: shown.id }],
          questions: [],
        },
      },
      0
    )
  );
  const refused = await media.remove(shown.id);
  assert.equal(why(refused), 'in-use');
  assert.equal(!refused.ok && refused.uses?.[0].usedId, items.a);
  const loose = await readyFilm(shop);
  const key = (await shop.media.get(loose.id))!.storeKey;
  good(await media.remove(loose.id));
  assert.equal(why(await media.remove(loose.id)), 'gone');
  assert.ok(!video.mux.videos.has(key));

  // One that is still on its way, while the host is down: at night.
  const { media: view, upload } = good(await media.start(film()));
  await video.send(upload.url);
  const videos = video.mux.videos.size;
  video.mux.setDown(true);
  good(await media.remove(view.id));
  assert.deepEqual(await media.list({ ids: [view.id] }), []);
  await night();
  video.mux.setDown(false);
  assert.equal(video.mux.videos.size, videos);
  await night();
  assert.equal(video.mux.videos.size, videos - 1);
  const paperId = (await readyPaper(shop)).id;
  good(await media.remove(paperId));
  assert.ok(!bucket.kept.has(courseFileKey(paperId)));
});

test('the night finds what no message told us, and what never came', async () => {
  const shop = await world.shop();
  const media = of(shop);
  const { media: sent, upload } = good(await media.start(film()));
  await video.send(upload.url);
  const lost = good(await media.start(film())).media;
  const wait = of(shop, {
    checker: { queue: { send: async () => undefined } },
  });
  const file = good(await wait.start(paper())).media;
  world.at(hours(2));
  assert.deepEqual((await night()).failed, []);
  await night();
  const status = async (id: string) => {
    const [one] = await media.list({ ids: [id] });
    return [one.status, one.reason];
  };
  assert.deepEqual(await status(sent.id), ['ready', null]);
  assert.deepEqual(await status(lost.id), ['uploading', null]);
  world.at(hours(27));
  video.mux.setDown(true);
  await night();
  assert.deepEqual(
    await status(lost.id),
    ['uploading', null],
    'the host may have it'
  );
  video.mux.setDown(false);
  await night({ host: null });
  assert.deepEqual(
    await status(lost.id),
    ['uploading', null],
    'nor without keys'
  );
  assert.ok((await night()).neverArrived >= 1);
  assert.deepEqual(await status(lost.id), ['failed', 'never-arrived']);
  assert.deepEqual(await status(file.id), ['failed', 'never-arrived']);
});

test('unused files go a while after they were last shown, not before', async () => {
  const shop = await world.shop();
  const { courses } = shop;
  const { id, items } = await shop.course(['a']);
  const body = (media?: string) => ({
    blocks: media
      ? [{ id: 'b1', type: 'video' as const, media }]
      : [{ id: 'b1', type: 'text' as const, text: 'Words.' }],
    questions: [],
  });
  const [kept, dropped] = [await readyFilm(shop), await readyFilm(shop)];
  const rev = async () => (await courses.item(items.a))!.rev;
  shop.good(
    await courses.saveItem(items.a, { body: body(kept.id) }, await rev())
  );
  await shop.publish(id);
  shop.good(
    await courses.saveItem(items.a, { body: body(dropped.id) }, await rev())
  );
  world.at(day(UNUSED_DAYS + 10));
  await night();
  // Taken out today, though it was uploaded long ago.
  shop.good(await courses.saveItem(items.a, { body: body() }, await rev()));
  await night();
  assert.ok(await shop.media.get(dropped.id));
  world.at(day(UNUSED_DAYS * 2 + 11));
  assert.ok((await night()).unused >= 1);
  assert.equal(await shop.media.get(dropped.id), null);
  assert.ok(await shop.media.get(kept.id), 'a published lesson shows it');
});

test('warnings: a page’s once a month for each step, the team’s for each sum', async () => {
  const shop = await world.shop();
  await readyFilm(shop);
  await setLimits(
    world.env.DB,
    shop.siteId,
    { storedMinutes: 2, watchedMinutes: 10, fileBytes: null },
    's'
  );
  const month = '2027-06';
  world.at('2027-06-10T03:00:00.000Z');
  await world.jobs.addPlayed(shop.siteId, month, 9 * 60);
  const sent: { to: string; subject: string }[] = [];
  let down = true;
  const fetchFn = (async (address: string, init?: RequestInit) => {
    if (String(address).includes('/workspaces/'))
      return Response.json({
        _id: shop.workspaceId,
        createdBy: { _id: 'u1', email: 'owner@page.example' },
        users: [],
      });
    if (down) return new Response('no', { status: 500 });
    sent.push(JSON.parse(String(init?.body)));
    return Response.json({ _id: 'e' });
  }) as typeof fetch;
  const mail = { serverUrl: 'https://mail.example', token: 'o:t' } as never;
  const errors: string[] = [];
  const real = console.error;
  console.error = (...all: unknown[]) => void errors.push(all.join(' '));
  try {
    assert.equal((await night({ mail, fetchFn })).warned, 0);
    down = false;
    assert.ok((await night({ mail, fetchFn })).warned >= 1);
    // Other tests' pages are told too: only this one's count.
    const mine = () =>
      sent.filter((one) => JSON.stringify(one).includes(shop.workspaceId));
    const first = mine().map((one) => one.subject);
    assert.deepEqual(first.sort(), [
      'Your courses’ video is full',
      'Your learners have watched most of a year’s video',
    ]);
    await night({ mail, fetchFn });
    assert.equal(mine().length, 2, 'once');
    await world.jobs.addPlayed(shop.siteId, month, 60);
    await night({ mail, fetchFn });
    assert.equal(mine().length, 3, 'and again at the limit');
    assert.ok(
      mine().every((one) => JSON.stringify(one).includes('owner@page.example'))
    );

    errors.length = 0;
    // 100,000 minutes a month cost nothing, then a tenth of a cent each.
    await world.jobs.addPlayed('big-page', month, 60 * 210_000);
    await night();
    await night();
    const alarms = () =>
      errors.filter((one) => one.startsWith('CourseVideoCost:'));
    assert.equal(alarms().length, 1);
    assert.match(alarms()[0], /past \$100\./);
    await world.jobs.addPlayed('big-page', month, 60 * 500_000);
    await night();
    assert.equal(alarms().length, 2);
    assert.match(alarms()[1], /past \$500\./);
  } finally {
    console.error = real;
  }
  assert.equal(costOf({ storedSeconds: 60_000, playedSeconds: 0 }), 3);
});
