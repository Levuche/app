// Twenty things that happen to courses in real life, done through the
// stores on two local D1 databases with the real migrations (docs/COURSES.md).
// Parts of a later release (dated groups, programmes, a child's place) have
// rows written by hand, to prove that nothing old has to move for them.
// Run with `npm test`.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import {
  bodyFor,
  type CourseWorld,
  courseWorld,
  day,
  type Shop,
} from '../../test/course-world.ts';
import { wayShut } from './access.ts';
import { eraseCourseOrders, eraseLearners } from './erase.ts';
import { newId } from './ids.ts';
import { type CourseKey, emailKeys } from './keys.ts';
import { learningStore } from './learning-store.ts';
import type { Opens } from './words.ts';
import { bitsOf } from './watched.ts';

const KEYS: [CourseKey] = [
  { version: 1, secret: 'a-made-up-secret-of-over-32-letters' },
];
const only = (...items: string[]): Opens => ({
  t: 'only',
  items,
  schedule: 'follow',
});
const except = (...items: string[]): Opens => ({
  ...only(...items),
  t: 'except',
});
/** 5-second parts of a film, by number. */
const fives = (...parts: number[]) =>
  bitsOf(parts.map((part) => ({ from: part * 5, to: part * 5 + 5 })));

let world: CourseWorld;
before(async () => {
  world = await courseWorld();
});
after(() => world?.close());

const learning = <T>(sql: string, ...values: unknown[]) =>
  world.all<T>('LEARNING_DB', sql, ...values);

/** Marks a lesson as done at a moment, as its page does. */
async function did(
  shop: Shop,
  passId: string,
  itemId: string,
  at: string,
  more: { passed?: boolean; scoreBp?: number } = {}
) {
  world.at(at);
  await shop.learners.openItem(passId, itemId, 'version');
  await shop.learners.setDone(passId, itemId, {
    how: 'by_learner',
    versionId: 'version',
    ...more,
  });
}
const doneIn = async (shop: Shop, passId: string) =>
  [...(await shop.learners.progress(passId)).values()]
    .filter((one) => one.doneAt)
    .map((one) => one.itemId)
    .sort();
const enters = async (shop: Shop, courseId: string, learnerId: string) =>
  (await shop.stands(courseId, learnerId)).open.open;

test('1. an unproved email never leads to someone else, and proving it joins the two', async () => {
  const shop = await world.shop();
  const { learners } = shop;
  world.at(day(0));
  const art = await shop.course(['a', 'b', 'film']);
  const ink = await shop.course(['a']);
  const quiz = await shop.add(art.id, { title: 'quiz', kind: 'quiz' });
  await shop.publish(art.id);
  const email = await emailKeys(KEYS, shop.sellerId, ' Ana@Example.com ');

  const ana = await learners.prove({ email });
  const mine = await shop.buy(art, art.all, { learnerId: ana });
  await did(shop, mine.passId, art.items.a, day(1));
  await did(shop, mine.passId, quiz, day(1), { passed: false, scoreBp: 3000 });
  const film = { itemId: art.items.film, mediaId: 'film-1' };
  await learners.saveFilm(mine.passId, film, {
    bits: fives(0, 1, 2),
    position: 15,
    at: day(1),
  });
  const attempt = async (passId: string, send: boolean) => {
    const started = await learners.startAttempt(passId, {
      itemId: quiz,
      versionId: 'version',
      most: null,
    });
    assert.ok(started.ok);
    if (send)
      await learners.sendAttempt(started.attempt.id, {
        state: 'graded',
        marks: [],
        score: null,
      });
  };
  await attempt(mine.passId, true);
  await attempt(mine.passId, false);

  // Two purchases by someone who types Ana's email and proves nothing.
  world.at(day(2));
  const inkBought = await shop.buy(ink, ink.all);
  const artBought = await shop.buy(art, art.all);
  await did(shop, inkBought.passId, ink.items.a, day(5));
  await did(shop, artBought.passId, art.items.a, day(5));
  await did(shop, artBought.passId, art.items.b, day(5));
  await did(shop, artBought.passId, quiz, day(5), {
    passed: true,
    scoreBp: 9000,
  });
  await learners.saveFilm(artBought.passId, film, {
    bits: fives(2, 3),
    position: 20,
    at: day(5),
  });
  await attempt(artBought.passId, true);
  await attempt(artBought.passId, false);

  assert.equal(
    new Set([ana, inkBought.learnerId, artBought.learnerId]).size,
    3
  );
  assert.deepEqual(await learners.byOrderLink(inkBought.grant.orderId!), {
    learnerId: inkBought.learnerId,
  });
  assert.ok(await enters(shop, ink.id, inkBought.learnerId));
  assert.ok(!(await enters(shop, art.id, inkBought.learnerId)));
  assert.deepEqual(await doneIn(shop, mine.passId), [art.items.a, quiz].sort());

  // Ana opens the link in her inbox. Buildbase names both orders.
  world.at(day(6));
  const orders = [inkBought.grant.orderId!, artBought.grant.orderId!];
  assert.equal(await learners.prove({ email, orders }), ana);
  world.at(day(7));
  assert.ok(await enters(shop, ink.id, ana));
  assert.ok(await enters(shop, art.id, ana));
  assert.deepEqual(
    await doneIn(shop, mine.passId),
    [art.items.a, art.items.b, quiz].sort()
  );
  const progress = await learners.progress(mine.passId);
  assert.equal(
    progress.get(art.items.a)?.doneAt,
    day(1),
    'the first day stays'
  );
  assert.equal(progress.get(quiz)?.passed, true);
  assert.equal(progress.get(quiz)?.bestScoreBp, 9000);
  const [watched] = await learners.films(mine.passId);
  assert.equal(watched.watchedSeconds, 20, 'joined, not added twice');
  assert.equal(watched.position, 20);
  assert.deepEqual(
    (await learners.attempts(mine.passId, quiz)).map((one) => [
      one.tryNo,
      one.state,
    ]),
    [
      [1, 'graded'],
      [2, 'abandoned'],
      [3, 'graded'],
      [4, 'open'],
    ]
  );
  assert.deepEqual(
    (await learners.passes(ana))
      .filter((one) => one.runId === art.runId)
      .map((one) => [one.isCurrent, one.mergedInto])
      .sort(),
    [
      [false, mine.passId],
      [true, null],
    ]
  );
  // The stranger still holds the link from the payment page.
  assert.equal(await learners.byOrderLink(orders[0]), 'sign-in');
});

test('2. a full refund after most lessons, then bought again', async () => {
  const shop = await world.shop();
  world.at(day(0));
  const art = await shop.course([...'abcdefghij']);
  const first = await shop.buy(art, art.all);
  for (const title of 'abcdefgh')
    await did(shop, first.passId, art.items[title], day(1));
  assert.ok(await enters(shop, art.id, first.learnerId));

  world.at(day(3));
  await shop.learners.writeGrant(
    { ...first.grant, revoked: 'refund', readAt: day(3) },
    first.learnerId
  );
  world.at(day(4));
  const shut = await shop.stands(art.id, first.learnerId);
  assert.deepEqual(shut.open, {
    open: false,
    why: 'revoked',
    at: day(3),
    reason: 'refund',
  });
  assert.equal(shut.inside, null);
  assert.equal((await doneIn(shop, first.passId)).length, 8);

  world.at(day(30));
  const again = await shop.buy(art, art.all, {
    learnerId: first.learnerId,
    boughtAt: day(30),
  });
  assert.equal(again.passId, first.passId, 'the same pass goes on');
  world.at(day(31));
  const back = await shop.stands(art.id, first.learnerId);
  assert.ok(back.open.open && back.open.ways.length === 1);
  assert.equal(back.inside?.count.done, 8);
});

test('3. a partial refund changes nothing', async () => {
  const shop = await world.shop();
  world.at(day(0));
  const art = await shop.course(['a', 'b']);
  const bought = await shop.buy(art, art.all);
  await did(shop, bought.passId, art.items.a, day(1));
  const everything = async () =>
    JSON.stringify([
      await learning(
        `SELECT id, starts_at, ends_at, revoked_at FROM course_access WHERE seller_id = ?`,
        shop.sellerId
      ),
      await learning(
        `SELECT * FROM enrolments WHERE seller_id = ?`,
        shop.sellerId
      ),
      await learning(
        `SELECT * FROM item_progress WHERE enrolment_id = ?`,
        bought.passId
      ),
    ]);
  const was = await everything();
  // Buildbase leaves the grant as it is.
  await shop.learners.writeGrant(
    { ...bought.grant, readAt: day(3) },
    bought.learnerId
  );
  assert.equal(await everything(), was);
  world.at(day(4));
  assert.ok(await shop.mayOpen(art.id, bought.learnerId, art.items.b));
});

test('4. a payment plan late, disputed, paid, then lapsed', async () => {
  const shop = await world.shop();
  world.at(day(0));
  const art = await shop.course(['a']);
  const bought = await shop.buy(art, art.all, { source: 'plan' });
  let said = { ...bought.grant };
  const on = async (n: number, says: Partial<typeof said>) => {
    said = { ...said, ...says, readAt: day(n) };
    await shop.learners.writeGrant(said, bought.learnerId);
    world.at(day(n, 10));
    return enters(shop, art.id, bought.learnerId);
  };
  assert.ok(await on(1, {}));
  assert.ok(!(await on(30, { late: true })));
  assert.ok(!(await on(32, { dispute: true })));
  assert.ok(!(await on(33, { late: false })), 'the dispute is still open');
  assert.ok(await on(50, { dispute: false }));
  assert.ok(!(await on(60, { late: true })));
  assert.ok(await on(61, { late: false }));
  assert.deepEqual(
    await learning(
      `SELECT reason, from_at, to_at FROM access_holds WHERE access_id = ?
       ORDER BY from_at`,
      bought.accessId
    ),
    [
      { reason: 'late_payment', from_at: day(30), to_at: day(33) },
      { reason: 'dispute', from_at: day(32), to_at: day(50) },
      { reason: 'late_payment', from_at: day(60), to_at: day(61) },
    ]
  );
  assert.ok(!(await on(90, { late: true, revoked: 'unpaid' })));
  assert.equal(
    (await shop.learners.access(bought.accessId))?.revokedReason,
    'unpaid'
  );
});

test('5. a membership ends while the course was also bought', async () => {
  const shop = await world.shop();
  world.at(day(0));
  const art = await shop.course(['a', 'b']);
  const members = await shop.offer(art.id, 'Members', only(art.items.a));
  const ana = await shop.buy(art, members, {
    source: 'membership',
    endsAt: day(30),
  });
  const opens = async (title: string, n: number, who = ana.learnerId) => {
    world.at(day(n));
    return shop.mayOpen(art.id, who, art.items[title]);
  };
  assert.ok(await opens('a', 5));
  assert.ok(!(await opens('b', 5)));
  await shop.buy(art, art.all, { learnerId: ana.learnerId, boughtAt: day(10) });
  assert.ok(await opens('b', 20));
  world.at(day(20));
  const both = (await shop.stands(art.id, ana.learnerId)).open;
  assert.ok(both.open && both.ways.length === 2 && both.until === null);
  assert.ok((await opens('a', 40)) && (await opens('b', 40)));
  const ben = await shop.buy(art, members, {
    source: 'membership',
    endsAt: day(30),
  });
  assert.ok(!(await opens('a', 40, ben.learnerId)));
});

test("6. one grant can't count for two people, and a claimed gift moves", async () => {
  const shop = await world.shop();
  const { learners } = shop;
  world.at(day(0));
  const art = await shop.course(['a']);
  const ana = await shop.buy(art, art.all);
  const ben = await learners.forOrder('order-ben');
  // The same purchase for a second person, by any other word or group.
  for (const other of [
    {},
    { source: 'gift' as const },
    { runId: 'another-group' },
  ])
    assert.equal(
      (await learners.writeGrant({ ...ana.grant, ...other }, ben)).accessId,
      ana.accessId
    );
  assert.equal((await learners.allWays(ben)).length, 0);
  // Nor by the tables themselves.
  await assert.rejects(
    learning(
      `INSERT INTO course_access (id, learner_id, site_id, seller_id, course_id,
         run_id, source, source_id, opens_json, terms_json, starts_at, checked_at, created_at)
       SELECT 'second', ?, site_id, seller_id, course_id, 'another', 'gift', source_id,
         opens_json, terms_json, starts_at, checked_at, created_at
       FROM course_access WHERE id = ?`,
      ben,
      ana.accessId
    ),
    /UNIQUE constraint failed: course_access.source_id/
  );
  assert.ok(await learners.moveAccess(ana.accessId, ben, { kind: 'learner' }));
  world.at(day(1));
  assert.ok(await enters(shop, art.id, ben));
  assert.ok(!(await enters(shop, art.id, ana.learnerId)));
  // A late message about the purchase doesn't give it back to the buyer.
  await learners.writeGrant({ ...ana.grant, readAt: day(2) }, ana.learnerId);
  assert.equal((await learners.access(ana.accessId))?.learnerId, ben);
  assert.equal((await learners.access(ana.accessId))?.source, 'gift');
});

test('7. lessons added to a tier, taken out of it, and a new VIP section', async () => {
  const shop = await world.shop();
  const { courses, sales } = shop;
  world.at(day(0));
  const art = await shop.course(['free']);
  const section = (title: string) =>
    shop.add(art.id, { title, kind: 'section' });
  const [one, two, vip] = [
    await section('one'),
    await section('two'),
    await section('vip'),
  ];
  const lesson = (title: string, parent: string) =>
    shop.add(art.id, { title, parent });
  const item: Record<string, string> = {
    a: await lesson('a', one),
    b: await lesson('b', one),
    c: await lesson('c', two),
    v: await lesson('v', vip),
  };
  await shop.publish(art.id);
  const basic = await shop.offer(art.id, 'Basic', only(one));
  const allBut = await shop.offer(art.id, 'All but VIP', except(vip));
  for (const id of [basic, allBut])
    shop.good(await sales.setOfferState(id, 'on_sale'));
  const old = await shop.buy(art, basic);
  const old2 = await shop.buy(art, allBut);
  const opens = async (who: string, names: string, n = 50) => {
    world.at(day(n));
    let out = '';
    for (const name of names)
      if (await shop.mayOpen(art.id, who, item[name])) out += name;
    return out;
  };
  assert.equal(await opens(old.learnerId, 'abcv', 1), 'ab');
  assert.equal(await opens(old2.learnerId, 'abcv', 1), 'abc');

  // Section two joins Basic; lesson b moves to VIP, kept for those who
  // bought before; a second VIP section is made.
  world.at(day(20));
  shop.good(await sales.saveOffer(basic, { opens: only(one, two) }, 1));
  shop.good(
    await courses.moveItem(item.b, { parent: vip }, await shop.rev(art.id))
  );
  const vip2 = await section('vip2');
  item.w = await lesson('w', vip2);
  shop.good(await sales.saveOffer(allBut, { opens: except(vip, vip2) }, 1));
  const asked = await courses.publish(art.id, {
    by: 'user-1',
    draftRev: await shop.rev(art.id),
  });
  assert.ok(!asked.ok && asked.reason === 'tier-loses');
  assert.deepEqual(
    asked.losses.map((loss) => [loss.offer, loss.items]).sort(),
    [
      [allBut, [item.b]],
      [basic, [item.b]],
    ].sort()
  );
  await shop.publish(art.id, { oldBuyers: 'keep' });

  world.at(day(30));
  const [late, fresh, fresh2] = [
    // Bought long ago; its message came only now.
    await shop.buy(art, basic, { boughtAt: day(5) }),
    await shop.buy(art, basic, { boughtAt: day(30) }),
    await shop.buy(art, allBut, { boughtAt: day(30) }),
  ];
  assert.equal(await opens(old.learnerId, 'abcvw'), 'abc');
  assert.equal(await opens(old2.learnerId, 'abcvw'), 'abc');
  assert.equal(await opens(fresh.learnerId, 'abcvw'), 'ac');
  assert.equal(await opens(fresh2.learnerId, 'abcvw'), 'ac');
  assert.equal(await opens(late.learnerId, 'b'), 'b');
});

test('8. a finished learner stays finished, and counts name their release', async () => {
  const shop = await world.shop();
  const { courses } = shop;
  world.at(day(0));
  const art = await shop.course(['a', 'b']);
  const first = (await shop.reader.live(art.id))!.release!.id;
  const [ana, ben] = [
    await shop.buy(art, art.all),
    await shop.buy(art, art.all),
  ];
  await did(shop, ana.passId, art.items.a, day(1));
  await did(shop, ana.passId, art.items.b, day(1));
  await did(shop, ben.passId, art.items.a, day(1));
  world.at(day(2));
  assert.ok((await shop.count(art.id, ana.learnerId)).finishedNow);
  assert.ok(
    !(await shop.count(art.id, ana.learnerId)).finishedNow,
    'only once'
  );
  assert.ok(!(await shop.count(art.id, ben.learnerId)).finishedNow);
  const look = async (passId: string) => {
    const pass = (await shop.learners.enrolment(passId))!;
    return [
      pass.doneCount,
      pass.requiredCount,
      pass.countedReleaseId,
      pass.finishedAt,
      pass.finishedReleaseId,
    ];
  };
  assert.deepEqual(await look(ana.passId), [2, 2, first, day(2), first]);
  assert.deepEqual(await look(ben.passId), [1, 2, first, null, null]);

  const c = await shop.add(art.id, { title: 'c' });
  const second = (await shop.publish(art.id)).releaseId;
  for (const one of [ana, ben]) await shop.learners.enter(one.passId, 'UTC');
  assert.equal((await world.jobs.notCounted(art.id, second)).length, 2);
  world.at(day(5));
  for (const one of [ana, ben]) await shop.count(art.id, one.learnerId);
  assert.equal((await world.jobs.notCounted(art.id, second)).length, 0);
  assert.deepEqual(await look(ana.passId), [2, 3, second, day(2), first]);
  assert.ok((await shop.stands(art.id, ana.learnerId)).inside?.lookup.finished);

  for (const id of [art.items.b, c])
    shop.good(await courses.removeItem(id, await shop.rev(art.id)));
  const third = (await shop.publish(art.id)).releaseId;
  world.at(day(7));
  assert.ok((await shop.count(art.id, ben.learnerId)).finishedNow);
  assert.deepEqual(await look(ben.passId), [1, 1, third, day(7), third]);
  assert.deepEqual(
    await doneIn(shop, ana.passId),
    [art.items.a, art.items.b].sort()
  );
});

test('9. a replaced film starts its own watched time', async () => {
  const shop = await world.shop();
  world.at(day(0));
  const art = await shop.course(['a']);
  const { passId } = await shop.buy(art, art.all);
  const save = (mediaId: string, seconds: number) =>
    shop.learners.saveFilm(
      passId,
      { itemId: art.items.a, mediaId, seconds: 600 },
      { bits: bitsOf([{ from: 0, to: seconds }]), position: seconds }
    );
  assert.equal(await save('film-old', 540), 540);
  assert.equal(await save('film-new', 60), 60);
  const films = await shop.learners.films(passId, art.items.a);
  assert.deepEqual(
    films.map((one) => [one.mediaId, one.watchedSeconds, one.position]).sort(),
    [
      ['film-new', 60, 60],
      ['film-old', 540, 540],
    ]
  );
});

test('10. phone and computer at once lose no watched minutes', async () => {
  const shop = await world.shop();
  world.at(day(0));
  const art = await shop.course(['a']);
  const { passId } = await shop.buy(art, art.all);
  const film = { itemId: art.items.a, mediaId: 'film' };
  world.at(day(2));
  // Eight saves at once: first with no row yet, then with one.
  for (const round of [0, 1])
    await Promise.all(
      [0, 1, 2, 3].map((device) =>
        shop.learners.saveFilm(passId, film, {
          bits: fives(round * 40 + device * 10, round * 40 + device * 10 + 1),
          position: device,
          at: day(1, 9, round, 40 - device),
        })
      )
    );
  const [saved] = await shop.learners.films(passId);
  assert.equal(saved.watchedSeconds, 80);
  assert.deepEqual(
    saved.bits,
    fives(...[0, 10, 20, 30, 40, 50, 60, 70].flatMap((n) => [n, n + 1]))
  );
  // Where to go on is the newest save's, whichever arrived last.
  assert.equal(saved.position, 0);
  assert.equal(saved.updatedAt, day(1, 9, 1, 40));
});

test('11. two teachers save at once, two publish at once', async () => {
  const shop = await world.shop();
  const { courses } = shop;
  world.at(day(0));
  const art = await shop.course(['a', 'b']);
  const text = (words: string) => ({
    ...bodyFor('lesson')!,
    blocks: [{ id: 'b1', type: 'text' as const, text: words }],
  });
  const [ann, bob] = await Promise.all([
    courses.saveItem(art.items.a, { body: text('Ann') }, 0),
    courses.saveItem(art.items.b, { body: text('Bob') }, 0),
  ]);
  assert.ok(ann.ok && bob.ok, 'two lessons at once');
  const late = await courses.saveItem(
    art.items.a,
    { body: text('An old screen') },
    0
  );
  assert.deepEqual(late, { ok: false, reason: 'changed' });
  assert.match(
    JSON.stringify((await courses.item(art.items.a))?.body),
    /"Ann"/
  );

  const draftRev = await shop.rev(art.id);
  const both = await Promise.all(
    ['ann', 'bob'].map((by) => courses.publish(art.id, { by, draftRev }))
  );
  const won = both.filter((one) => one.ok);
  assert.equal(won.length, 1, JSON.stringify(both));
  assert.equal((await courses.releases(art.id)).length, 2);
  const live = (await shop.reader.live(art.id))!;
  assert.equal(live.release?.id, won[0].releaseId);
  // The loser left nothing behind.
  const versions = await world.all<{ n: number }>(
    'DB',
    `SELECT count(*) AS n FROM course_item_versions v
     JOIN course_items i ON i.id = v.item_id WHERE i.course_id = ?`,
    art.id
  );
  assert.equal(versions[0].n, 4);
  // A screen that saw an older draft.
  shop.good(await courses.saveItem(art.items.a, { title: 'New' }, 1));
  assert.deepEqual(await courses.publish(art.id, { by: 'cem', draftRev }), {
    ok: false,
    reason: 'changed',
  });
  await shop.publish(art.id);
});

test('12. the last place in a group, sold through two prices', async () => {
  const shop = await world.shop();
  const { sales, learners } = shop;
  world.at(day(0));
  const art = await shop.course(['a']);
  shop.good(await sales.savePlaces(art.runId, 2));
  assert.equal((await shop.reader.live(art.id))?.run?.places, 2);
  const other = await shop.offer(art.id, 'An extra');
  const price = shop.good(
    await sales.addPrice(art.all, { kind: 'one_time' })
  ).id;
  const second = shop.good(
    await sales.addPrice(other, { kind: 'one_time' })
  ).id;
  const variant = { itemId: 'item', variantId: 'variant-1' };
  shop.good(await sales.linkPrice(price, variant));
  assert.deepEqual(await sales.linkPrice(second, variant), {
    ok: false,
    reason: 'taken',
  });
  const people = () => learners.peopleIn(art.id, art.runId);
  const zoe = await shop.buy(art, art.all);
  await shop.buy(art, other, { learnerId: zoe.learnerId });
  assert.equal(await people(), 1, 'a tier and an extra: one person');
  const ana = await shop.buy(art, art.all);
  assert.equal(await people(), 2);
  await learners.writeGrant(
    { ...ana.grant, revoked: 'refund', readAt: day(3) },
    ana.learnerId
  );
  assert.equal(await people(), 1, 'a refund frees a place');
});

test('13. messages twice, late and out of order', async () => {
  const shop = await world.shop();
  const { learners } = shop;
  world.at(day(0));
  const art = await shop.course(['a']);
  const person = async (name: string) => ({
    learnerId: await learners.forOrder(`order-${name}`),
    grant: shop.grant(art, art.all, {
      sourceId: `g-${name}`,
      orderId: `order-${name}`,
    }),
  });
  type Person = Awaited<ReturnType<typeof person>>;
  const hear = (
    who: Person,
    readAt: string,
    says: Partial<Person['grant']> = {}
  ) => learners.writeGrant({ ...who.grant, ...says, readAt }, who.learnerId);
  const isIn = async (who: Person, n = 9) => {
    world.at(day(n));
    return enters(shop, art.id, who.learnerId);
  };
  const ana = await person('ana');
  await Promise.all([hear(ana, day(1)), hear(ana, day(1, 9, 1))]);
  assert.equal((await learners.allWays(ana.learnerId)).length, 1);
  assert.ok(await isIn(ana));

  const ben = await person('ben');
  await hear(ben, day(1), { revoked: 'refund' });
  await hear(ben, day(1, 9, 1), { revoked: 'refund' });
  assert.equal((await learners.allWays(ben.learnerId)).length, 1);
  assert.ok(!(await isIn(ben)), 'the refund is heard before the purchase');

  const cem = await person('cem');
  await hear(cem, day(1));
  await hear(cem, day(2, 9, 0, 2), { revoked: 'refund' });
  assert.equal((await hear(cem, day(2, 9, 0, 1))).result, 'older');
  assert.ok(!(await isIn(cem)), 'a slow read does not undo it');
  await hear(cem, day(3));
  assert.ok(await isIn(cem), 'the refund failed at the bank');

  const dee = await person('dee');
  assert.ok(!(await isIn(dee)));
  const { accessId } = await hear(dee, day(2));
  assert.ok(await isIn(dee));
  await learners.shutOut(accessId, 'by_creator', { kind: 'creator', id: 'u' });
  await hear(dee, day(4));
  assert.ok(!(await isIn(dee)), 'a check does not let them in again');
  assert.ok(
    await learners.letBackIn(accessId, 'by_creator', { kind: 'creator' })
  );
  assert.ok(await isIn(dee));

  // Purchases with 6 states read at 6 times, written in any order, some
  // twice. The newest read must win.
  let seed = 7;
  const dice = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < 25; i++) {
    const who = await person(`p${i}`);
    const reads = Array.from({ length: 6 }, (_, m) => ({
      at: day(1, 9, m),
      says: {
        revoked: dice() < 0.5 ? ('refund' as const) : null,
        late: dice() < 0.4,
        dispute: dice() < 0.4,
      },
    }));
    const heard = [...reads, ...reads.filter(() => dice() < 0.5)]
      .map((one) => ({ one, by: dice() }))
      .sort((a, b) => a.by - b.by)
      .map(({ one }) => one);
    for (const { at, says } of heard) await hear(who, at, says);
    const { says } = reads[5];
    assert.equal(
      await isIn(who),
      !says.revoked && !says.late && !says.dispute,
      JSON.stringify(heard)
    );
  }
});

test('14. a programme opens and shuts its step courses', async () => {
  const shop = await world.shop();
  world.at(day(0));
  const path = await shop.course(['start']);
  const art = await shop.course(['a']);
  const ana = await shop.buy(path, path.all);
  const step = newId();
  await learning(
    `INSERT INTO course_access (id, learner_id, site_id, seller_id, course_id,
       run_id, source, source_id, opens_json, terms_json, starts_at, checked_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'programme', ?, '{"v":1,"t":"all"}', '{"v":1}', ?, ?, ?)`,
    step,
    ana.learnerId,
    shop.siteId,
    shop.sellerId,
    art.id,
    art.runId,
    ana.accessId,
    day(0),
    day(0),
    day(0)
  );
  const { passId } = await shop.buy(art, art.all, {
    learnerId: ana.learnerId,
    sourceId: 'gone',
    revoked: 'refund',
  });
  const opens = async (n: number) => {
    world.at(day(n));
    return shop.mayOpen(art.id, ana.learnerId, art.items.a);
  };
  assert.ok(await opens(1));
  await did(shop, passId, art.items.a, day(1));
  const said = (n: number, more: object) =>
    shop.learners.writeGrant(
      { ...ana.grant, ...more, readAt: day(n) },
      ana.learnerId
    );
  await said(2, { late: true });
  assert.ok(!(await opens(3)), 'a late part shuts the steps');
  await said(4, {});
  assert.ok(await opens(5));
  await said(7, { revoked: 'refund' });
  assert.ok(!(await opens(8)), 'refunded: the steps shut with it');
  assert.deepEqual(await doneIn(shop, passId), [art.items.a]);
  // A step whose programme isn't there counts for nothing.
  await learning(
    `UPDATE course_access SET source_id = 'nowhere' WHERE id = ?`,
    step
  );
  const [row] = (await shop.learners.allWays(ana.learnerId)).filter(
    (one) => one.id === step
  );
  assert.deepEqual(
    wayShut(row, day(9), { firstOpenedAt: null, timezone: 'UTC' }),
    { why: 'unknown' }
  );
});

test('15. two dated groups at once', async () => {
  const shop = await world.shop();
  const { learners } = shop;
  world.at(day(0));
  const art = await shop.course(['a', 'vip']);
  const basic = await shop.offer(art.id, 'Basic', except(art.items.vip));
  for (const name of ['january', 'june'])
    await world.all(
      'DB',
      `INSERT INTO course_runs (id, course_id, name, mode, state, starts_at, created_at)
       VALUES (?, ?, ?, 'dated', 'open', ?, ?)`,
      `${art.id}-${name}`,
      art.id,
      name,
      day(7),
      day(0)
    );
  const [january, june] = ['january', 'june'].map((name) => ({
    id: art.id,
    runId: `${art.id}-${name}`,
  }));
  const one = await shop.buy(january, art.all);
  const two = await shop.buy(june, basic, { learnerId: one.learnerId });
  assert.notEqual(one.passId, two.passId);
  await did(shop, one.passId, art.items.a, day(8));
  assert.deepEqual(await doneIn(shop, two.passId), []);
  const live = (await shop.reader.live(art.id))!;
  const { standingOf } = await import('./standing.ts');
  const inGroup = async (runId: string) =>
    standingOf(
      learners,
      { ...live, run: { ...live.run!, id: runId } },
      one.learnerId,
      world.now()
    );
  const vip = async (runId: string) =>
    (await inGroup(runId)).inside?.itemOpen(art.items.vip).open;
  assert.equal(await vip(january.runId), true);
  assert.equal(await vip(june.runId), false);
  await learners.writeGrant(
    { ...two.grant, revoked: 'refund', readAt: day(9) },
    one.learnerId
  );
  world.at(day(10));
  assert.ok((await inGroup(january.runId)).open.open);
  assert.ok(!(await inGroup(june.runId)).open.open);
  await assert.rejects(
    learning(
      `INSERT INTO enrolments (id, site_id, seller_id, course_id, run_id, learner_id,
         pass_no, clock_at, created_at)
       SELECT 'again', site_id, seller_id, course_id, run_id, learner_id, 2, clock_at,
         created_at FROM enrolments WHERE id = ?`,
      one.passId
    ),
    /UNIQUE constraint failed: enrolments.run_id, enrolments.learner_id/
  );
});

test('16. an email is sent once when two jobs overlap', async () => {
  const shop = await world.shop();
  const { jobs } = world;
  world.at(day(0));
  const art = await shop.course(['a']);
  const { passId } = await shop.buy(art, art.all);
  const send = { kind: 'lesson_open' as const, about: 'b', dueAt: day(1) };
  assert.ok(await shop.learners.queueSend(passId, send));
  assert.ok(!(await shop.learners.queueSend(passId, send)), 'written once');
  assert.equal((await jobs.sendsDue()).length, 0);
  world.at(day(1));
  const [one, two] = [await jobs.sendsDue(), await jobs.sendsDue()];
  assert.equal(one.length + two.length, 2, 'both jobs see it');
  assert.equal(one[0].sellerId, shop.sellerId);
  assert.ok(await jobs.claimSend(one[0], day(1, 9, 15)));
  assert.ok(!(await jobs.claimSend(two[0], day(1, 9, 15))));
  world.at(day(1, 9, 10));
  assert.equal((await jobs.sendsDue()).length, 0, 'not while it is going out');
  world.at(day(1, 9, 20));
  const [again] = await jobs.sendsDue();
  assert.equal(again.tries, 1, 'the first job broke down');
  assert.ok(await jobs.claimSend(again, day(1, 9, 35)));
  await jobs.settleSend(again);
  world.at(day(9));
  assert.equal((await jobs.sendsDue()).length, 0, 'once sent, never again');
});

/** Tables with a trace of someone: any cell with their mark in it. */
async function tracesOf(mark: string): Promise<string[]> {
  const found: string[] = [];
  const tables = await learning<{ name: string }>(
    `SELECT name FROM sqlite_master WHERE type = 'table'
     AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_%' ESCAPE '\\'
     AND name NOT LIKE 'd1_%'`
  );
  for (const { name } of tables)
    if (JSON.stringify(await learning(`SELECT * FROM ${name}`)).includes(mark))
      found.push(name);
  return found.sort();
}

test("17. erasing a gift's giver, and erasing a learner", async () => {
  const shop = await world.shop();
  const { learners, media } = shop;
  world.at(day(0));
  const art = await shop.course(['a']);
  const ink = await shop.course(['a']);
  const reply = (await media.add({
    kind: 'video',
    store: 'host',
    storeKey: `reply-${shop.siteId}`,
    fileName: 'reply.mp4',
    by: 'user-1',
  }))!;
  /** One row for a person in every table that can hold something of theirs. */
  const fill = async (mark: string) => {
    const bought = await shop.buy(art, art.all, {
      sourceId: `g-${mark}`,
      orderId: `order-${mark}`,
    });
    const { learnerId, passId, accessId } = bought;
    await learners.prove({
      email: await emailKeys(KEYS, shop.sellerId, `${mark}@example.com`),
      userId: `user-${mark}`,
      orders: [`order-${mark}`],
    });
    await did(shop, passId, art.items.a, day(1));
    await learners.saveFilm(
      passId,
      { itemId: art.items.a, mediaId: 'film' },
      { bits: fives(1), position: 5 }
    );
    await learners.startPlaying(passId, {
      itemId: art.items.a,
      mediaId: 'film',
      device: `${mark}'s phone`,
    });
    await learners.addException(passId, {
      itemId: art.items.a,
      extraTries: 1,
      reason: `${mark} was ill`,
      by: 'user-1',
    });
    const started = await learners.startAttempt(passId, {
      itemId: art.items.a,
      versionId: 'v',
      most: null,
    });
    assert.ok(started.ok);
    await learners.saveAnswer(started.attempt.id, 'q1', `I am ${mark}`);
    await learners.sendAttempt(started.attempt.id, {
      state: 'needs_review',
      marks: [],
      score: null,
    });
    await learners.gradeAttempt(started.attempt.id, {
      marks: [],
      score: null,
      feedback: { text: `Well done ${mark}`, media: [reply] },
      by: 'user-1',
    });
    shop.good(await media.useInAttempt(started.attempt.id, [reply]));
    await learners.issueCertificate(passId, {
      id: `certificate-${mark}`,
      code: `code-${mark}`,
      certificateId: 'kind',
      releaseId: 'release',
      nameSealed: `sealed-${mark}`,
      snapshot: {
        course: 'Art',
        seller: 'Made up',
        certificate: 'Completion',
        language: 'en',
        timezone: 'UTC',
        design: {},
      },
    });
    await learners.queueSend(passId, { kind: 'welcome', dueAt: day(1) });
    await learners.shutOut(accessId, 'by_team', { kind: 'team' }, mark);
    await learners.letBackIn(accessId, 'by_team', { kind: 'team' });
    return { ...bought, marks: [learnerId, passId, accessId, mark] };
  };
  const ana = await fill('xana');
  const ben = await fill('xben');
  const everywhere = async (who: { marks: string[] }) => [
    ...new Set((await Promise.all(who.marks.map(tracesOf))).flat()),
  ];
  assert.equal(
    (await everywhere(ben)).length,
    14,
    'the test fills every table that can name a learner, all but the two about video use'
  );

  // Ana also gave Ben a course: her order, his place.
  const gift = await shop.buy(ink, ink.all, {
    sourceId: 'g-gift',
    orderId: 'order-gift-xana',
    learnerId: ana.learnerId,
  });
  await learners.moveAccess(gift.accessId, ben.learnerId, { kind: 'learner' });
  const bens = (await learners.currentPass(ben.learnerId, ink.runId))!;
  await did(shop, bens.id, ink.items.a, day(2));

  await eraseCourseOrders(world.env, ['order-gift-xana', 'order-xana']);
  world.at(day(3));
  assert.ok(await enters(shop, ink.id, ben.learnerId), 'the gift stays open');
  assert.deepEqual(await doneIn(shop, bens.id), [ink.items.a]);
  assert.deepEqual(await everywhere(ana), [], 'nothing of the giver is left');
  assert.equal((await everywhere(ben)).length, 14, 'all of Ben is there');
  assert.equal((await media.uses(reply)).length, 1, "only Ben's reply uses it");
  await eraseCourseOrders(world.env, ['order-gift-xana', 'order-xana']);

  // Ben bought one himself, so his own order names him.
  await eraseCourseOrders(world.env, ['order-xben']);
  assert.deepEqual(await everywhere(ben), []);
  assert.deepEqual(await tracesOf(bens.id), []);
  assert.deepEqual(await media.uses(reply), []);
});

test('18. a parent with two children', async () => {
  const shop = await world.shop();
  const { learners } = shop;
  world.at(day(0));
  const art = await shop.course(['a']);
  const mum = await learners.forOrder('order-mum');
  const kids = [];
  for (const name of ['kid1', 'kid2']) {
    const learnerId = newId();
    await learning(
      `INSERT INTO learners (id, seller_id, managed_by, created_at) VALUES (?, ?, ?, ?)`,
      learnerId,
      shop.sellerId,
      mum,
      day(0)
    );
    kids.push(
      await shop.buy(art, art.all, {
        learnerId,
        sourceId: `g-${name}`,
        orderId: 'order-mum',
      })
    );
  }
  const [one, two] = kids;
  await did(shop, one.passId, art.items.a, day(1));
  assert.deepEqual(await doneIn(shop, two.passId), []);
  await learners.writeGrant(
    { ...two.grant, revoked: 'refund', readAt: day(3) },
    two.learnerId
  );
  world.at(day(4));
  assert.ok(await enters(shop, art.id, one.learnerId));
  assert.ok(!(await enters(shop, art.id, two.learnerId)));
  await assert.rejects(
    learning('DELETE FROM learners WHERE id = ?', mum),
    /FOREIGN KEY/
  );
  await eraseLearners(world.env, [two.learnerId]);
  assert.deepEqual(await tracesOf(two.learnerId), []);
  assert.deepEqual(await doneIn(shop, one.passId), [art.items.a]);
  // A parent's order takes the children's places, and the parent.
  await eraseCourseOrders(world.env, ['order-mum']);
  assert.deepEqual(await tracesOf(one.learnerId), []);
  assert.deepEqual(await tracesOf(mum), []);
});

test('19. with many learners the busy questions go by an index', async () => {
  const shop = await world.shop();
  world.at(day(400));
  const art = await shop.course(['a']);
  const people = 20_000;
  const many = `WITH RECURSIVE n (i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n
    WHERE i < ${people - 1})`;
  const [site, seller] = [`'${shop.siteId}'`, `'${shop.sellerId}'`];
  const id = (letter: string) => `'${letter}' || printf('%019d', i)`;
  for (const sql of [
    `INSERT INTO learners (id, seller_id, created_at) ${many}
     SELECT ${id('l')}, ${seller}, '${day(0)}' FROM n`,
    `INSERT INTO enrolments (id, site_id, seller_id, course_id, run_id, learner_id,
       clock_at, created_at, first_opened_at, last_active_at) ${many}
     SELECT ${id('e')}, ${site}, ${seller}, '${art.id}', '${art.runId}', ${id('l')},
       '${day(0)}', '2027-01-04T00:00:00.' || printf('%03d', i % 1000) || 'Z',
       CASE WHEN i % 4 THEN '${day(300)}' END,
       CASE WHEN i % 4 THEN '2027-11-0' || (1 + i % 9) || 'T00:00:00.' || printf('%03d', i % 997) || 'Z' END
     FROM n`,
    `INSERT INTO course_access (id, learner_id, site_id, seller_id, course_id, run_id,
       source, source_id, opens_json, terms_json, starts_at, checked_at, created_at, revoked_at) ${many}
     SELECT ${id('a')}, ${id('l')}, ${site}, ${seller}, '${art.id}', '${art.runId}',
       'order', ${id('g')}, '{}', '{}', '${day(0)}', '${day(0)}', '${day(0)}',
       CASE WHEN i % 20 = 0 THEN '${day(301)}' END FROM n`,
    `INSERT INTO attempts (id, enrolment_id, course_id, item_id, version_id, try_no,
       state, started_at, sent_at) ${many}
     SELECT ${id('t')}, ${id('e')}, '${art.id}', 'i', 'v', 1,
       CASE WHEN i % 10 THEN 'graded' ELSE 'needs_review' END, '${day(0)}', '${day(1)}' FROM n`,
    `INSERT INTO course_sends (enrolment_id, kind, due_at, sent_at) ${many}
     SELECT ${id('e')}, 'not_started', '${day(2)}', CASE WHEN i % 3 THEN '${day(3)}' END FROM n`,
  ])
    await learning(sql);

  /** The database, noting how it finds what each statement asks. */
  const plans: string[] = [];
  const noted = new Proxy(world.env.LEARNING_DB, {
    get(db, name) {
      if (name !== 'prepare') {
        const value = Reflect.get(db, name);
        return typeof value === 'function' ? value.bind(db) : value;
      }
      return (sql: string) => ({
        bind: (...values: unknown[]) => {
          const real = db.prepare(sql).bind(...values);
          const how = async () => {
            const { results } = await db
              .prepare(`EXPLAIN QUERY PLAN ${sql}`)
              .bind(...values)
              .all<{ detail: string }>();
            plans.push(results.map((row) => row.detail).join(' | '));
          };
          return {
            all: async () => (await how(), real.all()),
            first: async (column?: string) => (
              await how(),
              column ? real.first(column) : real.first()
            ),
          };
        },
      });
    },
  }) as D1Database;
  const store = learningStore(noted, shop, () => new Date(world.now()));
  const { learningJobs } = await import('./learning-jobs.ts');
  const jobs = learningJobs(noted, () => new Date(world.now()));
  const someone = `l${'777'.padStart(19, '0')}`;
  const screens: [string, () => Promise<unknown[]>, RegExp, number][] = [
    ['students', () => store.students(art.id), /enrolments_seen/, 50],
    [
      'more students',
      () => store.students(art.id, { after: { at: day(305), id: '' } }),
      /enrolments_seen/,
      50,
    ],
    [
      'not started',
      () => store.students(art.id, { notStarted: true }),
      /enrolments_new/,
      50,
    ],
    ['waiting', () => store.waiting(art.id), /attempts_waiting/, 50],
    ['emails due', () => jobs.sendsDue(), /course_sends_due/, 50],
    [
      'may I enter',
      () => store.ways(someone, art.id, art.runId),
      /course_access_learner/,
      1,
    ],
    [
      'ask Buildbase again',
      () => jobs.toRecheck(day(500)),
      /course_access_recheck/,
      100,
    ],
    [
      'count again',
      () => jobs.notCounted(art.id, 'release', '', 500),
      /enrolments_course/,
      500,
    ],
    [
      'anyone in',
      async () => ((await store.anyoneIn(art.id)) ? [1] : []),
      /course_access_course/,
      1,
    ],
  ];
  // Every row once, though many share one moment.
  const seen = new Set<string>();
  for (let after; ;) {
    const page = await store.waiting(art.id, { after, limit: 200 });
    if (!page.length) break;
    for (const one of page) seen.add(one.id);
    const last = page.at(-1)!;
    after = { at: last.sentAt!, id: last.id };
  }
  assert.equal(seen.size, people / 10);
  for (const analyzed of [false, true]) {
    if (analyzed) await learning('ANALYZE');
    for (const [name, ask, index, found] of screens) {
      plans.length = 0;
      assert.equal((await ask()).length, found, name);
      const plan = plans.join(' | ');
      assert.match(plan, index, `${name}, ${analyzed}: ${plan}`);
      // A list handed in is read whole, and one person's few rows are put
      // in order after; a table is never read whole or sorted.
      assert.doesNotMatch(
        plan.replace(/SCAN (json_each|j)\b/g, ''),
        name === 'may I enter' ? /SCAN/ : /SCAN|TEMP B-TREE FOR ORDER/,
        `${name}, ${analyzed}: ${plan}`
      );
    }
  }
});

test("20. a lesson can't sit in another course's section, nor a price in its group", async () => {
  const shop = await world.shop();
  const { courses } = shop;
  world.at(day(0));
  const [art, ink] = [await shop.course(['a']), await shop.course(['a'])];
  const theirs = await shop.add(ink.id, { title: 'part', kind: 'section' });
  assert.deepEqual(
    await courses.addItem(
      art.id,
      { kind: 'lesson', title: 'x', parent: theirs },
      await shop.rev(art.id)
    ),
    { ok: false, reason: 'bad-parent' }
  );
  assert.deepEqual(
    await courses.moveItem(
      art.items.a,
      { parent: theirs },
      await shop.rev(art.id)
    ),
    { ok: false, reason: 'bad-parent' }
  );
  const refusedByKey = (sql: string, ...values: string[]) =>
    assert.rejects(world.all('DB', sql, ...values), /FOREIGN KEY/);
  await refusedByKey(
    'UPDATE course_items SET parent_id = ? WHERE id = ?',
    theirs,
    art.items.a
  );
  // The one hole the draft tables had: this course's tier with another
  // course's group. Now the tables refuse it, whichever course it names.
  for (const course of [art, ink])
    await refusedByKey(
      `INSERT INTO course_prices (id, course_id, offer_id, run_id, site_id, kind,
         state, created_at, updated_at)
       VALUES ('p', ?, ?, ?, ?, 'free', 'draft', ?, ?)`,
      course.id,
      art.all,
      ink.runId,
      shop.siteId,
      day(0),
      day(0)
    );
});
