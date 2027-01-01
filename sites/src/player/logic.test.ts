// The player's own logic, apart from its page. Every value is made up. Run
// with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MAX_PARTS,
  MAX_SPEED,
} from '../../../src/lib/courses/player/claims.ts';
import {
  actOf,
  captionsFor,
  chapterAt,
  clockOf,
  colourOn,
  contrast,
  jumpTo,
  MOST_PARTS,
  type Part,
  qualities,
  readLeft,
  readSpeed,
  renewAfter,
  speedFrom,
  SPEEDS,
  spoken,
  tidy,
  waitFor,
  Watched,
  wayToPlay,
} from './logic.ts';

test('only what played is watched, not what was jumped over', () => {
  const seen = new Watched();
  for (const time of [0, 0.25, 0.5, 1, 2]) seen.at(time);
  seen.cut();
  for (const time of [60, 60.5, 61]) seen.at(time);
  // A jump nobody told of, back and forward.
  seen.at(30);
  seen.at(31);
  seen.at(90);
  assert.deepEqual(seen.waiting, [
    [0, 2],
    [60, 61],
    [30, 31],
  ]);
});

test('what nobody heard is told again, with what came after', () => {
  const seen = new Watched();
  seen.at(0);
  seen.at(3);
  assert.deepEqual(seen.take(), [[0, 3]]);
  assert.equal(seen.busy, true);
  seen.at(6);
  seen.failed();
  assert.deepEqual(seen.waiting, [[0, 6]]);
  seen.take();
  seen.heard();
  assert.deepEqual([seen.all(), seen.busy], [[], false]);
  seen.at(8);
  assert.deepEqual(seen.all(), [[6, 8]]);
  const many = new Watched(
    Array.from({ length: 100 }, (_, i): Part => [i * 10, i * 10 + 5])
  );
  assert.equal(many.take().length, MOST_PARTS);
  assert.equal(many.all().length, 100);
  assert.equal(
    tidy(Array.from({ length: 999 }, (_, i): Part => [i * 10, i * 10 + 1]))
      .length,
    400
  );
});

test('the script and the Worker agree on speeds and parts', () => {
  assert.equal(Math.max(...SPEEDS), MAX_SPEED);
  assert.equal(MOST_PARTS, MAX_PARTS);
});

test('what a tab kept is read, and nothing odd', () => {
  const left = { session: 's', parts: [[0, 5]], position: 5, at: 1 };
  assert.deepEqual(readLeft(JSON.stringify(left)), left);
  for (const text of [null, '', '{', '1', '{}', '{"session":"s","parts":[]}'])
    assert.equal(readLeft(text), null);
});

test('a jump stays in the film, and before what may not be skipped', () => {
  const free = { length: 100, holdAt: null };
  assert.deepEqual(jumpTo(-5, free), { time: 0, held: false });
  assert.deepEqual(jumpTo(500, free), { time: 99.9, held: false });
  assert.deepEqual(jumpTo(50, { length: 100, holdAt: 20 }), {
    time: 20,
    held: true,
  });
  assert.deepEqual(jumpTo(10, { length: 100, holdAt: 20 }), {
    time: 10,
    held: false,
  });
  const chapters = [{ at: 0 }, { at: 30 }];
  assert.equal(chapterAt(chapters, 29)?.at, 0);
  assert.equal(chapterAt(chapters, 30)?.at, 30);
  assert.equal(chapterAt([{ at: 5 }], 1), null);
});

test('keys do what people know', () => {
  assert.deepEqual(actOf(' '), { t: 'play' });
  assert.deepEqual(actOf('j'), { t: 'by', seconds: -10 });
  assert.deepEqual(actOf('ArrowRight'), { t: 'by', seconds: 5 });
  assert.deepEqual(actOf('5'), { t: 'share', of: 0.5 });
  for (const key of ['Tab', 'Enter', 'Escape', 'x', 'F5'])
    assert.equal(actOf(key), null);
  assert.equal(speedFrom(1, 1), 1.25);
  assert.equal(speedFrom(2, 1), 2);
  assert.equal(speedFrom(0.5, -1), 0.5);
  assert.deepEqual(['1.5', '9', null].map(readSpeed), [1.5, 1, 1]);
});

test('time is written and said', () => {
  assert.equal(clockOf(65.9), '1:05');
  assert.equal(clockOf(65, 4000), '0:01:05');
  assert.equal(clockOf(3665), '1:01:05');
  assert.equal(spoken(3661), '1 hour 1 minute 1 second');
  assert.equal(spoken(120), '2 minutes');
  assert.equal(spoken(0), '0 seconds');
});

test('each browser plays it its best way', () => {
  const way = (apple: boolean, plays: boolean, takesParts: boolean) =>
    wayToPlay({ sound: false, apple, plays, takesParts });
  assert.equal(way(true, true, true), 'browser');
  assert.equal(way(false, true, true), 'hls');
  assert.equal(way(false, false, true), 'hls');
  assert.equal(way(false, true, false), 'browser');
  assert.equal(way(false, false, false), 'none');
  assert.equal(
    wayToPlay({ sound: true, apple: false, plays: false, takesParts: false }),
    'browser'
  );
});

test('the quality is one choice a height, and none when there is one', () => {
  assert.deepEqual(
    qualities([
      { height: 480, bitrate: 1 },
      { height: 1080, bitrate: 5 },
      { height: 480, bitrate: 2 },
      { bitrate: 9 },
    ]),
    [
      { level: 1, label: '1080p' },
      { level: 2, label: '480p' },
    ]
  );
  assert.deepEqual(qualities([{ height: 720 }]), []);
});

test('a new address is asked for in time, and tries wait longer each time', () => {
  assert.equal(renewAfter(3600), 3_000_000);
  assert.equal(renewAfter(600), 300_000);
  assert.equal(renewAfter(0), 5000);
  assert.deepEqual([0, 1, 3, 9].map(waitFor), [1000, 2000, 8000, 30_000]);
});

test('captions are off until somebody turns them on, then stay as picked', () => {
  const tracks = [{ language: 'en' }, { language: 'pt-BR' }];
  const pick = (kept: string | null, language: string | null = null) =>
    captionsFor(tracks, { kept, language });
  assert.deepEqual(pick(null), { shown: -1, first: 0 });
  assert.deepEqual(pick(null, 'pt'), { shown: -1, first: 1 });
  assert.deepEqual(pick('pt-BR'), { shown: 1, first: 1 });
  assert.deepEqual(pick('off', 'pt'), { shown: -1, first: 1 });
  assert.deepEqual(pick('de'), { shown: -1, first: 0 });
});

test('the page’s colour can always be told from what it lies on', () => {
  for (const ground of ['#111111', '#ffffff'])
    for (const accent of [
      '#000000',
      '#ffffff',
      '#aa00ff',
      '#ffee00',
      '#123456',
      null,
    ]) {
      const { colour, words } = colourOn(accent, ground);
      assert.match(colour, /^#[0-9a-f]{6}$/);
      assert.ok(contrast(colour, ground) >= 3, `${accent} on ${ground}`);
      assert.ok(contrast(colour, words) >= 4.5, `words on ${colour}`);
    }
  // One that can be told already stays as it is.
  assert.equal(colourOn('#ffee00', '#111111').colour, '#ffee00');
});
