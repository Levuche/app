// The video host behind its interface, against a made-up one on a real port.
// Run with `npm test`.
import assert from 'node:assert/strict';
import { createVerify } from 'node:crypto';
import { after, before, test } from 'node:test';
import {
  madeUpMux,
  MESSAGE_SECRET,
  pemOf,
  publicKey,
  signedAt,
} from '../../../test/course-files.ts';
import { HostDown } from './host.ts';
import { watchSeconds } from './mux.ts';
import { videoHost } from './settings.ts';

const NOW = new Date('2027-01-10T12:00:00Z');
let world: Awaited<ReturnType<typeof madeUpMux>>;
before(async () => (world = await madeUpMux(() => NOW)));
after(() => world.stop());

const startOne = (captions: string | null = 'en') =>
  world.host.startUpload({
    mediaId: 'media-1',
    origin: 'https://app.example',
    captions,
  });

/** The claims of a token, once its signature holds. */
const claimsOf = (address: string) => {
  const token = new URL(address).searchParams.get('token')!;
  const [head, claims, signature] = token.split('.');
  const check = createVerify('RSA-SHA256').update(`${head}.${claims}`);
  assert.ok(check.verify(publicKey, signature, 'base64url'));
  const read = (part: string) =>
    JSON.parse(Buffer.from(part, 'base64url').toString());
  assert.deepEqual(read(head), {
    alg: 'RS256',
    typ: 'JWT',
    kid: 'made-up-key',
  });
  return read(claims);
};

test('without every key there is no host', () => {
  assert.equal(videoHost({}), null);
  for (const missing of [
    'MUX_TOKEN_ID',
    'MUX_TOKEN_SECRET',
    'MUX_SIGNING_KEY_ID',
    'MUX_SIGNING_KEY',
  ])
    assert.equal(videoHost({ ...world.env, [missing]: ' ' }), null, missing);
});

test('a stand-in is only ever this computer', async () => {
  const called: string[] = [];
  const host = videoHost(
    { ...world.env, MUX_STAND_IN: 'https://evil.example' },
    {
      fetchFn: async (address) => {
        called.push(String(address));
        return Response.json({ data: { id: 'up', url: 'https://x.example' } });
      },
    }
  )!;
  await host.startUpload({ mediaId: 'm', origin: 'o', captions: null });
  assert.deepEqual(called, ['https://api.mux.com/video/v1/uploads']);
});

test('an upload: signed playback only, basic, 1080p, from our address', async () => {
  const { uploadId, url, partBytes } = await startOne();
  assert.equal(partBytes % (256 * 1024), 0);
  const upload = world.mux.uploads.get(uploadId);
  assert.equal(upload.cors_origin, 'https://app.example');
  assert.deepEqual(upload.settings, {
    playback_policies: ['signed'],
    video_quality: 'basic',
    max_resolution_tier: '1080p',
    passthrough: 'media-1',
    inputs: [{ generated_subtitles: [{ language_code: 'en', name: 'en' }] }],
  });
  assert.equal(
    world.mux.asked.at(-1)!.authorization,
    `Basic ${btoa('made-up-id:made-up-secret')}`
  );
  assert.deepEqual(await world.host.readUpload(uploadId), {
    state: 'waiting',
    videoId: null,
  });
  await world.send(url);
  const { videoId } = await world.host.readUpload(uploadId);
  assert.equal((await world.host.readVideo(videoId!))?.state, 'preparing');
  const video = (await world.host.readVideo(videoId!))!;
  assert.deepEqual(
    [video.state, video.seconds, video.width, video.height],
    ['ready', 90, 1280, 720]
  );
  assert.deepEqual(
    video.captions.map((one) => one.language),
    ['en']
  );
  assert.match(
    await world.host.captionText(video.playbackKey!, video.captions[0].id),
    /^WEBVTT/
  );
  await world.host.removeVideo(videoId!);
  assert.equal(await world.host.readVideo(videoId!), null);
  await world.host.removeVideo(videoId!);
});

test('an upload that is stopped, or that nobody knows, is gone', async () => {
  const { uploadId } = await startOne(null);
  await world.host.cancelUpload(uploadId);
  await world.host.cancelUpload(uploadId);
  assert.equal((await world.host.readUpload(uploadId)).state, 'gone');
  assert.equal((await world.host.readUpload('nobody')).state, 'gone');
});

test('when it says an error or nothing, that is HostDown', async () => {
  world.mux.setDown(true);
  await assert.rejects(startOne(), HostDown);
  world.mux.setDown(false);
  await assert.rejects(world.host.readVideo('../uploads'), HostDown);
  const host = videoHost(world.env, {
    fetchFn: () => Promise.reject(new Error('made-up-secret in here')),
  })!;
  await assert.rejects(host.readVideo('a'), (error: Error) => {
    assert.ok(error instanceof HostDown);
    assert.ok(!error.message.includes('secret'));
    return true;
  });
});

test('who may watch: signed for one video, for the film and a bit more', async () => {
  for (const key of [
    pemOf('pkcs8'),
    pemOf('pkcs1'),
    Buffer.from(pemOf('pkcs8')).toString('base64'),
    Buffer.from(pemOf('pkcs1')).toString('base64'),
  ]) {
    const host = videoHost(
      { ...world.env, MUX_SIGNING_KEY: key, MUX_STAND_IN: undefined },
      { clock: () => NOW }
    )!;
    const { stream, poster, until } = await host.watch('play1', {
      seconds: 7200,
      posterSeconds: 12,
    });
    const exp = NOW.getTime() / 1000 + 7200 * 1.5 + 900;
    assert.match(stream, /^https:\/\/stream\.mux\.com\/play1\.m3u8\?token=/);
    assert.match(poster, /^https:\/\/image\.mux\.com\/play1\/thumbnail\.jpg\?/);
    assert.equal(until, new Date(exp * 1000).toISOString());
    assert.deepEqual(claimsOf(stream), {
      sub: 'play1',
      aud: 'v',
      exp,
      kid: 'made-up-key',
    });
    assert.deepEqual(claimsOf(poster), {
      sub: 'play1',
      aud: 't',
      exp,
      width: 1280,
      time: 12,
      kid: 'made-up-key',
    });
  }
  assert.equal(watchSeconds(null), 3600);
  assert.equal(watchSeconds(3 * 3600), 4.75 * 3600);
  assert.equal(watchSeconds(9 * 3600), 5 * 3600);
  const wrong = videoHost({ ...world.env, MUX_SIGNING_KEY: btoa('no key') })!;
  await assert.rejects(
    wrong.watch('play1', { seconds: 1, posterSeconds: null }),
    /MUX_SIGNING_KEY/
  );
});

test('a message counts with its own signature, and for five minutes', async () => {
  const { host, mux } = world;
  const body = mux.message('video.asset.ready', { id: 'v1', upload_id: 'u1' });
  const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
  assert.deepEqual(await host.readMessage(body, signedAt(body, NOW)), {
    uploadId: 'u1',
    videoId: 'v1',
  });
  assert.ok(
    typeof (await host.readMessage(body, signedAt(body, at(-4)))) !== 'string'
  );
  for (const headers of [
    new Headers(),
    new Headers({ 'mux-signature': 'nonsense' }),
    new Headers({ 'mux-signature': `t=${NOW.getTime() / 1000}` }),
    signedAt(body, at(-6)),
    signedAt(body, at(6)),
    signedAt(body, NOW, 'another secret'),
    signedAt(`${body} `, NOW),
  ])
    assert.equal(await host.readMessage(body, headers), 'forged');

  const read = async (type: string, data: object) => {
    const said = mux.message(type, data);
    return host.readMessage(said, signedAt(said, NOW));
  };
  assert.deepEqual(
    await read('video.upload.asset_created', { id: 'u', asset_id: 'v' }),
    { uploadId: 'u', videoId: 'v' }
  );
  assert.deepEqual(
    await read('video.asset.track.ready', { id: 't', asset_id: 'v' }),
    { uploadId: null, videoId: 'v' }
  );
  assert.equal(await read('video.asset.deleted', { id: 'v' }), null);
  assert.equal(await read('video.asset.ready', {}), null);
  assert.equal(await host.readMessage('{', signedAt('{', NOW)), null);
  const quiet = videoHost({ ...world.env, MUX_WEBHOOK_SECRET: '' })!;
  assert.equal(
    await quiet.readMessage(body, signedAt(body, NOW, MESSAGE_SECRET)),
    'not-set-up'
  );
});
