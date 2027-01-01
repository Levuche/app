// Who may see a film, what is kept of what they watch, and two at once, on
// both databases. Every value is made up. Run with `npm test`.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import {
  type CourseWorld,
  courseWorld,
  day,
  type Shop,
} from '../../../test/course-world.ts';
import { filmLesson, readyFile } from '../../../test/course-player.ts';
import { orTryAgain } from '../learning-db.ts';
import { filmFor, type PlayKey } from './film.ts';
import type { Pass } from './pass.ts';
import { type Said, saw, started } from './watching.ts';

let world: CourseWorld;
let shop: Shop;
before(async () => {
  world = await courseWorld();
  shop = await world.shop();
});
after(() => world?.close());
beforeEach(() => world.at(day(0)));

const look = (pass: Pass, env = world.env) =>
  filmFor(env, pass, new Date(world.now()));
const why = async (pass: Pass) => {
  const found = await look(pass);
  return found.ok ? 'ok' : found.why;
};
const keyOf = async (pass: Pass): Promise<PlayKey> => {
  const found = await look(pass);
  assert.ok(found.ok);
  return found.film.key;
};
const SAID: Said = {
  session: null,
  parts: [],
  position: 0,
  ago: 0,
  leaving: false,
  done: false,
};
const said = (more: Partial<Said>) => ({ ...SAID, ...more });
const at = (seconds: number) => {
  world.at(new Date(Date.parse(day(0)) + seconds * 1000).toISOString());
  return new Date(world.now());
};
const begin = (key: PlayKey, more: Partial<Said> = {}, since = day(0)) =>
  started(world.env, key, said(more), {
    now: new Date(world.now()),
    since: new Date(since),
  });
const tell = (key: PlayKey, more: Partial<Said>) =>
  saw(world.env, key, said(more), new Date(world.now()));

test('a learner, the team and a free lesson each see their film', async () => {
  const one = await filmLesson(world, shop);
  const found = await look(one.learner);
  assert.ok(found.ok);
  assert.equal(found.film.media.id, one.media);
  assert.equal(found.film.startAt, 0);
  assert.equal(found.film.key.learner?.percent, 90);
  assert.deepEqual(found.film.key.learner?.films, [[one.media, 600]]);
  assert.equal(await why(one.pass({ t: 'preview' })), 'shut');
  assert.equal(await why(one.pass({ t: 'team' })), 'ok');

  const free = await filmLesson(world, shop, {
    rules: { availability: [], required: true, preview: true },
  });
  assert.equal(await why(free.pass({ t: 'preview' })), 'ok');
});

test('a pass opens its own film only, on its own page', async () => {
  const one = await filmLesson(world, shop);
  const elsewhere = await world.shop();
  const theirs = await filmLesson(world, elsewhere);
  const loose = await readyFile(world, shop);
  for (const pass of [
    { ...one.learner, siteId: elsewhere.siteId },
    { ...one.learner, media: theirs.media },
    { ...one.learner, media: loose },
    { ...one.learner, item: one.other },
    { ...one.learner, version: theirs.version },
    { ...one.learner, course: theirs.course.id },
    { ...one.learner, version: null },
    { ...one.pass({ t: 'team' }), media: theirs.media },
  ])
    assert.equal(await why(pass), 'not-here');
  // Somebody else's purchase of another course.
  assert.equal(
    await why(one.pass({ t: 'learner', enrolment: theirs.buyer.passId })),
    'shut'
  );
  await world.mediaJobs.update(one.media, { state: 'failed' });
  assert.equal(await why(one.learner), 'not-here');
});

test('access taken back, a shut lesson and a fresh start end at the next look', async () => {
  const one = await filmLesson(world, shop);
  const key = await keyOf(one.learner);
  await shop.learners.startAgain(one.buyer.passId, { kind: 'learner' });
  assert.equal(await why(one.learner), 'again');
  const two = await filmLesson(world, shop);
  assert.equal(await why(two.learner), 'ok');
  await shop.learners.writeGrant(
    {
      ...two.buyer.grant,
      revoked: 'refund',
      readAt: day(1),
    },
    two.buyer.learnerId
  );
  world.at(day(1));
  assert.equal(await why(two.learner), 'shut');
  assert.ok(key);
});

test('the learners’ database down: the film plays, and what was watched waits', async () => {
  const one = await filmLesson(world, shop);
  const down = { DB: world.env.DB };
  const found = await look(one.learner, down as typeof world.env);
  assert.ok(found.ok);
  const { key } = found.film;
  const asked = await orTryAgain(() =>
    started(down as typeof world.env, key, SAID, {
      now: new Date(world.now()),
      since: new Date(world.now()),
    })
  );
  assert.deepEqual(asked, { ok: false, reason: 'try-again' });
  // Five minutes on it's back: all of it is taken, once.
  at(300);
  const parts = [{ from: 0, to: 290 }];
  const placed = await begin(key, { parts, position: 290 });
  assert.ok(placed?.session);
  const [film] = await shop.learners.films(one.buyer.passId);
  assert.deepEqual([film.watchedSeconds, film.position], [290, 290]);
  await begin(key, { parts: [{ from: 300, to: 590 }], position: 590 });
  assert.equal(
    (await shop.learners.films(one.buyer.passId))[0].watchedSeconds,
    290
  );
});

test('what was really watched is kept, the lesson is done, and it goes on there', async () => {
  const one = await filmLesson(world, shop, { seconds: 100 });
  const key = await keyOf(one.learner);
  const { session } = (await begin(key))!;
  at(15);
  const first = await tell(key, {
    session,
    parts: [{ from: 0, to: 15 }],
    position: 15,
  });
  assert.deepEqual(first, {
    session,
    goOn: true,
    done: false,
    finishedNow: false,
  });
  // The same again, as after a lost answer, and a whole film in no time.
  await tell(key, { session, parts: [{ from: 0, to: 15 }], position: 15 });
  await tell(key, { session, parts: [{ from: 0, to: 100 }], position: 15 });
  const films = () => shop.learners.films(one.buyer.passId);
  assert.equal((await films())[0].watchedSeconds, 15);
  const again = await look(one.learner);
  assert.ok(again.ok && again.film.startAt === 15 && !again.film.done);

  at(100);
  const last = await tell(key, {
    session,
    parts: [{ from: 15, to: 92 }],
    position: 92,
    leaving: true,
  });
  assert.equal(last?.done, true);
  // The other lesson is still to do.
  assert.equal(last?.finishedNow, false);
  const { enrolment, inside } = await shop.stands(
    one.course.id,
    one.buyer.learnerId
  );
  assert.equal(enrolment?.doneCount, 1);
  assert.equal(inside?.progress.get(one.film)?.doneHow, 'watched');
  const use = await world.all<{ played: number }>(
    'LEARNING_DB',
    `SELECT played_seconds AS played FROM video_use_months WHERE site_id = ?1`,
    shop.siteId
  );
  assert.equal(use.length, 1);
});

test('two play at once: a third stops the oldest, which may take its place again', async () => {
  const one = await filmLesson(world, shop);
  const key = await keyOf(one.learner);
  const places: string[] = [];
  for (const second of [0, 1, 2]) {
    at(second);
    places.push((await begin(key))!.session!);
  }
  const goesOn = async (session: string) =>
    (await tell(key, { session }))?.goOn;
  at(10);
  assert.equal(await goesOn(places[0]), false);
  assert.equal(await goesOn(places[1]), true);
  assert.equal(await goesOn(places[2]), true);
  // What the stopped one had watched until then isn't lost.
  at(12);
  await tell(key, {
    session: places[0],
    parts: [{ from: 0, to: 4 }],
    position: 4,
  });
  assert.equal(
    (await shop.learners.films(one.buyer.passId))[0].watchedSeconds,
    5
  );
  // "Watch here": a new place, and now the next oldest stops.
  at(13);
  const back = (await begin(key, { session: places[0] }))!.session!;
  assert.notEqual(back, places[0]);
  assert.equal(await goesOn(places[1]), false);
  // A closed tab says nothing: within a minute and a half its place is free.
  at(40);
  assert.equal(await goesOn(back), true);
  at(75);
  assert.equal(await goesOn(back), true);
  const other = (await begin(key))!.session!;
  assert.equal(await goesOn(back), true);
  assert.equal(await goesOn(other), true);
  // One that was left is free at once, and pressing Play keeps one's place.
  await tell(key, { session: other, leaving: true });
  assert.equal((await begin(key, { session: back }))!.session, back);
});

test('somebody else’s place says nothing for you', async () => {
  const one = await filmLesson(world, shop);
  const two = await filmLesson(world, shop);
  const { session } = (await begin(await keyOf(one.learner)))!;
  const theirs = await keyOf(two.learner);
  assert.equal(await tell(theirs, { session }), null);
  assert.equal(await tell(theirs, { session: 'nobodynobody' }), null);
  const placed = (await begin(theirs, { session }))!.session;
  assert.notEqual(placed, session);
});

test('the team’s looks and free lessons cost, and are nobody’s progress', async () => {
  const mine = await world.shop();
  const one = await filmLesson(world, mine);
  const key = await keyOf(one.pass({ t: 'team' }));
  assert.equal(key.learner, null);
  assert.equal((await begin(key))?.session, null);
  await tell(key, { parts: [{ from: 0, to: 15 }], position: 15 });
  // A made-up hour is a message's worth.
  await tell(key, { parts: [{ from: 0, to: 3600 }] });
  const [use] = await world.all<{ played: number }>(
    'LEARNING_DB',
    `SELECT played_seconds AS played FROM video_use_months WHERE site_id = ?1`,
    mine.siteId
  );
  assert.equal(use.played, 15 + 37);
  assert.deepEqual(await mine.learners.films(one.buyer.passId), []);
});

test('no skipping ahead where the creator says so, until it was all seen', async () => {
  const one = await filmLesson(world, shop, { seconds: 60, allowSkip: false });
  const key = await keyOf(one.learner);
  const held = async () => {
    const found = await look(one.learner);
    return found.ok ? found.film.holdAt : 'none';
  };
  assert.equal(await held(), 0);
  const { session } = (await begin(key))!;
  at(20);
  await tell(key, { session, parts: [{ from: 0, to: 20 }], position: 20 });
  assert.equal(await held(), 20);
  at(60);
  await tell(key, { session, parts: [{ from: 20, to: 60 }], position: 60 });
  assert.equal(await held(), null);
});
