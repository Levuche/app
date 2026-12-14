// Reading and cleaning clips for a video background (app#999). Run with
// `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';
import { holds, mp4, MP4_PLACE, webm, WEBM_PLACE } from '../test/clips.ts';

const {
  CLIP_TYPES,
  cleanClip,
  clipTypeOf,
  MAX_CLIP_BYTES,
  MAX_CLIP_SECONDS,
  readClip,
} = await import('./clips.ts');
const ui = await import('@levuche/ui');

test('the limits are ui’s own', () => {
  assert.deepEqual([...CLIP_TYPES], [...ui.VIDEO_BACKGROUND_TYPES]);
  assert.equal(MAX_CLIP_BYTES, ui.MAX_VIDEO_BACKGROUND_BYTES);
  assert.equal(MAX_CLIP_SECONDS, ui.MAX_VIDEO_BACKGROUND_SECONDS);
});

test('an MP4’s size and length are read from its headers', () => {
  assert.deepEqual(readClip(mp4({ width: 1080, height: 1920, seconds: 12 })), {
    type: 'video/mp4',
    width: 1080,
    height: 1920,
    seconds: 12,
  });
});

test('a WebM’s size and length are read from its headers', () => {
  assert.deepEqual(readClip(webm({ width: 1280, height: 720, seconds: 9.5 })), {
    type: 'video/webm',
    width: 1280,
    height: 720,
    seconds: 9.5,
  });
});

test('a QuickTime movie, a Matroska file or a picture isn’t a clip', () => {
  assert.equal(clipTypeOf(mp4({ brand: 'qt  ' })), null);
  assert.equal(readClip(mp4({ brand: 'qt  ' })), null);
  assert.equal(readClip(webm({ docType: 'matroska' })), null);
  assert.equal(
    readClip(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0])),
    null
  );
});

test('a clip with no length written, or cut short, isn’t read', () => {
  assert.equal(readClip(webm({ withDuration: false })), null);
  const whole = mp4();
  assert.equal(readClip(whole.subarray(0, whole.length - 10)), null);
});

test('cleaning blanks an MP4’s place, and nothing moves', () => {
  const clip = mp4();
  assert.ok(holds(clip, MP4_PLACE));
  const clean = cleanClip(clip, 'video/mp4');
  assert.ok(clean);
  assert.equal(clean.length, clip.length);
  assert.ok(!holds(clean, MP4_PLACE));
  assert.ok(!holds(clean, 'udta'));
  // Still the same clip, read the same way.
  assert.deepEqual(readClip(clean), readClip(clip));
  // The original is left as it was.
  assert.ok(holds(clip, MP4_PLACE));
});

test('cleaning blanks a WebM’s tags, title and date, and nothing moves', () => {
  const clip = webm();
  const clean = cleanClip(clip, 'video/webm');
  assert.ok(clean);
  assert.equal(clean.length, clip.length);
  assert.ok(!holds(clean, WEBM_PLACE));
  assert.ok(!holds(clean, 'Holiday at home'));
  assert.deepEqual(readClip(clean), readClip(clip));
});
