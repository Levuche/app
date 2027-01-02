// What learners do, on a local D1: every refusal of the learners' store, that
// one seller never reads another's people, and our own jobs. The twenty long
// stories are in scenarios.test.ts. Run with `npm test`.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import {
  type CourseWorld,
  courseWorld,
  day,
  type Shop,
  TERMS,
} from '../../test/course-world.ts';
import { eraseCourseOrders, eraseLearners, sitesWithPeople } from './erase.ts';
import { newCertificateCode, newId } from './ids.ts';
import { courseKeys, emailKeys, openName, sealName } from './keys.ts';
import { LearningDown, learningDb, orTryAgain } from './learning-db.ts';
import { learnerStore } from './learner-store.ts';
import type { By, LearningStore } from './learning-store.ts';
import { bitsOf } from './watched.ts';

let world: CourseWorld;
let shop: Shop;
let other: Shop;
before(async () => {
  world = await courseWorld();
  shop = await world.shop();
  other = await world.shop();
});
beforeEach(() => world.at(day(0)));
after(() => world?.close());

const creator: By = { kind: 'creator', id: 'user-1' };
const place = (course: { id: string; runId: string }) => ({
  siteId: shop.siteId,
  courseId: course.id,
  runId: course.runId,
});
const kinds = async (passId: string) =>
  (await shop.learners.events(passId)).map((one) => one.kind);
const snapshot = {
  course: 'A made-up course',
  seller: 'A made-up page',
  certificate: 'Done',
  language: 'en',
  timezone: 'UTC',
  design: {},
};

test("one seller's store never reads or changes another's learners", async () => {
  const course = await shop.course(['a']);
  const { learners } = shop;
  const { learnerId, accessId, passId, grant } = await shop.buy(
    course,
    course.all
  );
  const { a } = course.items;
  await learners.openItem(passId, a, 'v1');
  await learners.saveFilm(
    passId,
    { itemId: a, mediaId: 'm' },
    { bits: bitsOf([{ from: 0, to: 5 }]), position: 5 }
  );
  const session = await learners.startPlaying(passId, {
    itemId: a,
    mediaId: 'm',
  });
  const started = await learners.startAttempt(passId, {
    itemId: a,
    versionId: 'v1',
    most: null,
  });
  assert.ok(session && started.ok);
  const tryId = started.attempt.id;
  const exception = (await learners.addException(passId, {
    itemId: a,
    by: 'user-1',
  }))!;
  const certificate = (await learners.issueCertificate(passId, {
    id: newId(),
    code: newCertificateCode(),
    certificateId: 'k',
    releaseId: 'r',
    nameSealed: null,
    snapshot,
  }))!;
  const rows = async () =>
    JSON.stringify(
      await Promise.all(
        [
          'enrolments',
          'course_access',
          'item_progress',
          'play_progress',
          'play_sessions',
          'attempts',
          'attempt_answers',
          'course_exceptions',
          'certificates',
          'course_sends',
          'learning_events',
          'access_holds',
          'learners',
        ].map((table) => world.all('LEARNING_DB', `SELECT * FROM ${table}`))
      )
    );
  const was = await rows();
  const theirs: LearningStore = other.learners;
  const nothing: [string, unknown, unknown][] = [
    ['learner', await theirs.learner(learnerId), null],
    ['access', await theirs.access(accessId), null],
    ['ways', await theirs.ways(learnerId, course.id, course.runId), []],
    ['allWays', await theirs.allWays(learnerId), []],
    ['waysOfOrder', await theirs.waysOfOrder('order-of-shop1-grant-1'), []],
    ['enrolment', await theirs.enrolment(passId), null],
    ['currentPass', await theirs.currentPass(learnerId, course.runId), null],
    ['passes', await theirs.passes(learnerId), []],
    ['enter', await theirs.enter(passId, 'UTC'), null],
    ['startAgain', await theirs.startAgain(passId, creator), null],
    ['exceptions', await theirs.exceptions(passId), []],
    [
      'addException',
      await theirs.addException(passId, { itemId: a, waived: true, by: 'x' }),
      null,
    ],
    ['removeException', await theirs.removeException(exception, 'x'), false],
    ['progress', (await theirs.progress(passId)).size, 0],
    ['openItem', await theirs.openItem(passId, 'b', 'v1'), undefined],
    ['addActive', await theirs.addActive(passId, a, 30), undefined],
    [
      'saveMark',
      await theirs.saveMark(passId, a, 'b1', { ticks: ['1'] }),
      undefined,
    ],
    [
      'setDone',
      await theirs.setDone(passId, a, { how: 'by_learner', versionId: 'v1' }),
      false,
    ],
    ['clearDone', await theirs.clearDone(passId, a), false],
    ['films', await theirs.films(passId), []],
    [
      'saveFilm',
      await theirs.saveFilm(
        passId,
        { itemId: a, mediaId: 'm' },
        { bits: bitsOf([{ from: 0, to: 9 }]), position: 9 }
      ),
      null,
    ],
    [
      'startPlaying',
      await theirs.startPlaying(passId, { itemId: a, mediaId: 'm' }),
      null,
    ],
    ['keepPlaying', await theirs.keepPlaying(session), false],
    ['stopPlaying', await theirs.stopPlaying(session), undefined],
    ['attempt', await theirs.attempt(tryId), null],
    ['attempts', await theirs.attempts(passId, a), []],
    ['answers', await theirs.answers(tryId), []],
    [
      'startAttempt',
      await theirs.startAttempt(passId, {
        itemId: a,
        versionId: 'v1',
        most: null,
      }),
      { ok: false, reason: 'gone' },
    ],
    ['saveAnswer', await theirs.saveAnswer(tryId, 'q', 'x'), false],
    [
      'sendAttempt',
      await theirs.sendAttempt(tryId, {
        state: 'sent',
        marks: [],
        score: null,
      }),
      false,
    ],
    [
      'gradeAttempt',
      await theirs.gradeAttempt(tryId, {
        marks: [],
        score: null,
        feedback: null,
        by: 'x',
      }),
      false,
    ],
    [
      'sendBack',
      await theirs.sendBack(tryId, { text: 'x', media: [] }, 'x'),
      false,
    ],
    ['waiting', await theirs.waiting(course.id), []],
    ['certificatesOf', await theirs.certificatesOf(learnerId), []],
    [
      'nameCertificate',
      await theirs.nameCertificate(certificate.id, {
        sealed: 'x',
        isPublic: true,
      }),
      false,
    ],
    [
      'endCertificate',
      await theirs.endCertificate(certificate.id, 'x', creator),
      false,
    ],
    [
      'queueSend',
      await theirs.queueSend(passId, { kind: 'not_started', dueAt: day(1) }),
      false,
    ],
    ['events', await theirs.events(passId), []],
    ['students', await theirs.students(course.id), []],
    ['changeEnd', await theirs.changeEnd(accessId, day(9), creator), false],
    ['shutOut', await theirs.shutOut(accessId, 'by_creator', creator), false],
    [
      'letBackIn',
      await theirs.letBackIn(accessId, 'by_creator', creator),
      false,
    ],
    [
      'moveAccess',
      await theirs.moveAccess(accessId, learnerId, creator),
      false,
    ],
    ['anyoneIn', await theirs.anyoneIn(course.id), false],
    ['peopleIn', await theirs.peopleIn(course.id, course.runId), 0],
    [
      'writeCount',
      await theirs.writeCount(passId, {
        releaseId: 'r',
        required: 1,
        done: 1,
        finished: true,
      }),
      false,
    ],
    ['byOrderLink', await theirs.byOrderLink('order-of-shop1-grant-1'), null],
  ];
  for (const [name, got, wanted] of nothing)
    assert.deepEqual(got, wanted, name);
  // One write that would name their learner, and one of the same grant.
  assert.equal(
    await theirs.letIn(learnerId, place(course), { by: creator }),
    null
  );
  const own = await theirs.forOrder('made-up-own');
  const mine = await rows();
  await assert.rejects(theirs.join(own, learnerId));
  await assert.rejects(theirs.join(learnerId, own));
  await assert.rejects(
    theirs.writeGrant(
      { ...grant, revoked: 'refund', late: true, readAt: day(9) },
      own
    ),
    /UNIQUE/
  );
  assert.equal(
    await theirs.record({
      enrolmentId: passId,
      kind: 'reset',
      byKind: 'team',
    }),
    false
  );
  assert.equal(await rows(), mine);
  await eraseLearners(world.env, [own]);
  await theirs.setPlace(learnerId, { language: 'fr' });
  await theirs.setReminders(learnerId, false);
  await theirs.skipSends(passId, 'not_started', 'x');
  assert.equal(await rows(), was, 'and nothing changed');
});

test('someone let in by hand, another end, shut out and back in', async () => {
  const course = await shop.course(['a']);
  const { learners } = shop;
  const learnerId = await learners.forOrder('made-up-order-by-hand');
  const accessId = (await learners.letIn(learnerId, place(course), {
    by: creator,
    note: ' Won a prize ',
  }))!;
  const open = async () => (await shop.stands(course.id, learnerId)).open;
  assert.ok((await open()).open);
  const way = (await learners.access(accessId))!;
  assert.deepEqual(
    [way.source, way.note, way.givenBy, way.endsAt],
    ['manual', 'Won a prize', 'user-1', null]
  );
  assert.equal(await learners.changeEnd(accessId, day(2), creator), true);
  world.at(day(2));
  assert.deepEqual(await open(), { open: false, why: 'ended', at: day(2) });
  assert.equal(await learners.changeEnd(accessId, null, creator), true);
  assert.equal(
    await learners.shutOut(accessId, 'by_creator', creator, 'Shared a sign-in'),
    true
  );
  assert.equal(
    await learners.shutOut(accessId, 'by_creator', creator),
    false,
    'once'
  );
  assert.equal(
    await learners.shutOut(accessId, 'by_team', { kind: 'team' }),
    true
  );
  assert.equal((await open()).open, false);
  assert.equal(await learners.letBackIn(accessId, 'by_creator', creator), true);
  assert.equal((await open()).open, false, "the team's own hold goes on");
  assert.equal(
    await learners.letBackIn(accessId, 'by_team', { kind: 'team' }),
    true
  );
  assert.equal(
    await learners.letBackIn(accessId, 'by_team', { kind: 'team' }),
    false
  );
  assert.ok((await open()).open);
  const pass = (await learners.currentPass(learnerId, course.runId))!;
  assert.deepEqual(await kinds(pass.id), [
    'access_given',
    'access_given',
    'access_given',
    'shut_out',
    'shut_out',
    'let_back_in',
    'let_back_in',
  ]);
  // One that was sold keeps the end it was sold with.
  const sold = await shop.buy(course, course.all);
  assert.equal(await learners.changeEnd(sold.accessId, day(1), creator), false);
  // An end the terms can't tell is shut, never open for good.
  const odd = await shop.buy(course, course.all, {
    terms: { ...TERMS, access: { t: 'forever' } as never },
  });
  const stands = await shop.stands(course.id, odd.learnerId);
  assert.deepEqual(stands.open, { open: false, why: 'unknown' });
  assert.equal(stands.inside, null);
});

test('an invitation by email waits until that inbox was opened', async () => {
  const course = await shop.course(['a']);
  const { learners } = shop;
  const keys = courseKeys({
    COURSE_SECRET_1: 'a-made-up-secret-of-over-32-letters',
  })!;
  const email = await emailKeys(keys, shop.sellerId, 'dan@example.com');
  const invited = await learners.forInvite(email);
  assert.equal(await learners.forInvite(email), invited, 'one for an email');
  await learners.letIn(invited, place(course), { by: creator });
  assert.equal(await learners.byProof({ email }), null, 'nothing is proved');
  // Someone types that email at the checkout: a learner of their own.
  const typed = await shop.buy(course, course.all);
  assert.notEqual(typed.learnerId, invited);
  assert.equal(await learners.prove({ email }), invited);
  assert.equal(await learners.byProof({ email }), invited);
  assert.ok((await shop.stands(course.id, invited)).open.open);
  // Invited again, they're the one who proved it. Not at another seller.
  assert.equal(await learners.forInvite(email), invited);
  assert.notEqual(await other.learners.forInvite(email), invited);

  // Someone known by an account, invited by an email they prove later.
  const eve = await learners.prove({ userId: 'user-eve' });
  const mail = await emailKeys(keys, shop.sellerId, 'eve@example.com');
  const asked = await learners.forInvite(mail);
  await learners.letIn(asked, place(course), { by: creator });
  assert.equal(await learners.prove({ userId: 'user-eve', email: mail }), eve);
  assert.ok((await shop.stands(course.id, eve)).open.open);
  assert.equal(await learners.learner(asked), null, 'joined');
  await assert.rejects(learners.forInvite([]));
});

test('a film saved while two records are joined is not lost', async () => {
  const course = await shop.course(['a']);
  const film = { itemId: course.items.a, mediaId: 'm' };
  const [one, two] = [
    await shop.buy(course, course.all),
    await shop.buy(course, course.all),
  ];
  const part = (from: number) => bitsOf([{ from, to: from + 5 }]);
  world.at(day(2));
  await shop.learners.saveFilm(one.passId, film, {
    bits: part(0),
    position: 5,
  });
  await shop.learners.saveFilm(two.passId, film, {
    bits: part(10),
    position: 15,
  });
  // A phone that was offline sends an older part just as they're joined: it
  // changes what was watched, and not when.
  let late = true;
  const slow = new Proxy(world.env.LEARNING_DB, {
    get(target, name) {
      if (name !== 'batch') {
        const value = Reflect.get(target, name);
        return typeof value === 'function' ? value.bind(target) : value;
      }
      return async (statements: never[]) => {
        // The reads are two, the writes many.
        if (late && statements.length > 2) {
          late = false;
          await shop.learners.saveFilm(two.passId, film, {
            bits: part(20),
            position: 25,
            at: day(1),
          });
        }
        return target.batch(statements);
      };
    },
  });
  await learnerStore(slow, shop.sellerId).join(one.learnerId, two.learnerId);
  assert.equal(late, false);
  const [joined] = await shop.learners.films(one.passId);
  assert.deepEqual(
    joined.bits,
    bitsOf([0, 10, 20].map((from) => ({ from, to: from + 5 })))
  );
  // A clock that is ahead isn't the newest for ever.
  await shop.learners.saveFilm(one.passId, film, {
    bits: part(0),
    position: 7,
    at: day(900),
  });
  world.at(day(3));
  await shop.learners.saveFilm(one.passId, film, {
    bits: part(0),
    position: 9,
  });
  assert.equal((await shop.learners.films(one.passId))[0].position, 9);
});

test('a group whose days this app cannot read is shut', async () => {
  const course = await shop.course(['a']);
  const { learnerId } = await shop.buy(course, course.all);
  await world.all(
    'DB',
    `UPDATE course_runs SET mode = 'dated' WHERE id = ?`,
    course.runId
  );
  const stands = await shop.stands(course.id, learnerId);
  assert.deepEqual(stands.open, { open: false, why: 'unknown' });
  assert.equal(stands.inside, null);
});

test('coming in starts their own clocks, once', async () => {
  const course = await shop.course(['a']);
  const { learners } = shop;
  const terms = {
    ...TERMS,
    access: {
      t: 'length_from_first_open' as const,
      n: 1,
      unit: 'month' as const,
    },
    finish_by: { n: 14, unit: 'day' as const, from: 'first_opened' as const },
  };
  const { passId, accessId } = await shop.buy(course, course.all, { terms });
  assert.equal((await learners.access(accessId))?.endsAt, null);
  world.at(day(3, 10));
  const first = (await learners.enter(passId, 'UTC'))!;
  assert.deepEqual(
    [first.firstOpenedAt, first.finishBy],
    [day(3, 10), day(17, 10)]
  );
  assert.equal(
    (await learners.access(accessId))?.endsAt,
    '2027-02-07T10:00:00.000Z'
  );
  world.at(day(5));
  const again = (await learners.enter(passId, 'UTC'))!;
  assert.deepEqual(
    [again.firstOpenedAt, again.lastActiveAt, again.finishBy],
    [day(3, 10), day(5), day(17, 10)]
  );
  assert.deepEqual(await kinds(passId), ['entered']);
});

test('starting again: a clean pass, and the old one stays', async () => {
  const course = await shop.course(['a', 'b']);
  const { learners } = shop;
  const { learnerId, passId } = await shop.buy(course, course.all);
  await learners.enter(passId, 'UTC');
  await learners.setDone(passId, course.items.a, {
    how: 'by_learner',
    versionId: 'v',
  });
  world.at(day(9));
  const next = (await learners.startAgain(passId, creator))!;
  assert.equal(
    await learners.startAgain(passId, creator),
    null,
    'only the one that counts'
  );
  const stands = await shop.stands(course.id, learnerId);
  assert.deepEqual(
    [stands.enrolment?.id, stands.enrolment?.passNo, stands.enrolment?.clockAt],
    [next, 2, day(9)]
  );
  assert.equal(stands.inside?.count.done, 0);
  assert.equal((await learners.progress(passId)).size, 1);
  assert.deepEqual(
    new Set((await learners.passes(learnerId)).map((one) => one.id)),
    new Set([next, passId])
  );
});

test('lessons done: the first day and the best score stay', async () => {
  const course = await shop.course(['a', 'b']);
  const { a, b } = course.items;
  const { learners } = shop;
  const { passId, learnerId } = await shop.buy(course, course.all);
  await learners.openItem(passId, a, 'v1');
  await learners.openItem(passId, a, 'v2');
  await learners.addActive(passId, a, 40.9);
  await learners.addActive(passId, a, 99_999);
  await learners.addActive(passId, a, -5);
  assert.equal(
    await learners.setDone(passId, a, {
      how: null,
      versionId: 'v2',
      passed: false,
      scoreBp: 4000,
    }),
    false
  );
  assert.equal((await learners.progress(passId)).get(a)?.doneAt, null);
  assert.equal(
    await learners.setDone(passId, a, {
      how: 'passed',
      versionId: 'v2',
      passed: true,
      scoreBp: 9000,
    }),
    true
  );
  world.at(day(1));
  assert.equal(
    await learners.setDone(passId, a, {
      how: 'by_learner',
      versionId: 'v3',
      passed: false,
      scoreBp: 100,
    }),
    false
  );
  const mine = (await learners.progress(passId)).get(a)!;
  assert.deepEqual(
    [
      mine.versionId,
      mine.activeSeconds,
      mine.doneAt,
      mine.doneHow,
      mine.doneVersionId,
      mine.passed,
      mine.bestScoreBp,
    ],
    ['v2', 640, day(0), 'passed', 'v2', true, 9000]
  );
  assert.equal(
    await learners.clearDone(passId, a),
    false,
    "what was passed isn't theirs to undo"
  );
  assert.equal(
    await learners.setDone(passId, b, { how: 'by_learner', versionId: 'v' }),
    true
  );
  assert.equal(await learners.clearDone(passId, b), true);
  assert.equal(await learners.clearDone(passId, b), false);
  assert.equal((await shop.stands(course.id, learnerId)).inside?.count.done, 1);
  assert.deepEqual(await kinds(passId), [
    'lesson_opened',
    'lesson_done',
    'lesson_done',
    'lesson_undone',
  ]);
});

test('ticks and answers inside a lesson don’t undo each other', async () => {
  const course = await shop.course(['a']);
  const { a } = course.items;
  const { learners } = shop;
  const { passId } = await shop.buy(course, course.all);
  await learners.openItem(passId, a, 'v');
  await Promise.all([
    learners.saveMark(passId, a, 'b-1', { ticks: ['one', 'two'] }),
    learners.saveMark(passId, a, 'b-2', {
      answer: 'It\'s "mine", 100%',
    }),
    learners.saveMark(passId, a, 'b3', { ticks: [] }),
  ]);
  await learners.saveMark(passId, a, 'b-1', { ticks: ['two'] });
  assert.deepEqual((await learners.progress(passId)).get(a)?.marks, {
    ticks: { 'b-1': ['two'], b3: [] },
    answers: { 'b-2': 'It\'s "mine", 100%' },
  });
});

test("one learner's own rules", async () => {
  const course = await shop.course(['a', 'b']);
  const { a, b } = course.items;
  const { learners, courses } = shop;
  shop.good(
    await courses.saveItem(
      b,
      { rules: { availability: [{ t: 'on_date', date: '2027-03-01' }] } },
      0
    )
  );
  await shop.publish(course.id);
  const { passId, learnerId } = await shop.buy(course, course.all);
  assert.equal(await shop.mayOpen(course.id, learnerId, b), false);
  const early = (await learners.addException(passId, {
    itemId: b,
    opensAt: day(1),
    reason: ' Travels ',
    by: 'user-1',
  }))!;
  assert.equal(await shop.mayOpen(course.id, learnerId, b), false);
  world.at(day(1));
  assert.equal(await shop.mayOpen(course.id, learnerId, b), true);
  assert.equal(await learners.removeException(early, 'user-1'), true);
  assert.equal(await learners.removeException(early, 'user-1'), false);
  assert.equal(await shop.mayOpen(course.id, learnerId, b), false);

  const one = (await learners.addException(passId, {
    itemId: a,
    waived: true,
    by: 'user-1',
  }))!;
  const two = (await learners.addException(passId, {
    itemId: a,
    waived: true,
    by: 'user-1',
  }))!;
  const doneHow = async () => (await learners.progress(passId)).get(a)?.doneHow;
  assert.equal(await doneHow(), 'waived');
  await learners.removeException(one, 'user-1');
  assert.equal(await doneHow(), 'waived', 'the other still says so');
  await learners.removeException(two, 'user-1');
  assert.equal(await doneHow(), null);
});

test('two players at once, and the oldest stops', async () => {
  const course = await shop.course(['a']);
  const { learners } = shop;
  const { passId } = await shop.buy(course, course.all);
  const play = async (device: string) =>
    (await learners.startPlaying(passId, {
      itemId: course.items.a,
      mediaId: 'm',
      device,
    }))!;
  const phone = await play('phone');
  world.at(day(0, 9, 0, 1));
  const computer = await play('computer');
  assert.deepEqual(
    await Promise.all([phone, computer].map((id) => learners.keepPlaying(id))),
    [true, true]
  );
  world.at(day(0, 9, 0, 2));
  const tv = await play('tv');
  assert.deepEqual(
    await Promise.all(
      [phone, computer, tv].map((id) => learners.keepPlaying(id))
    ),
    [false, true, true]
  );
  await learners.stopPlaying(tv);
  assert.equal(await learners.keepPlaying(tv), false);
  // Away for long: on again only while there is room.
  world.at(day(0, 9, 30));
  assert.equal(await learners.keepPlaying(computer), true);
  world.at(day(0, 10));
  await play('phone');
  await play('tv');
  assert.equal(await learners.keepPlaying(computer), false);
  assert.ok((await world.jobs.sweepPlaying(day(0, 9, 45))) >= 2);
});

test('tries at a quiz: counted, one open at a time, sent once', async () => {
  const course = await shop.course(['a']);
  const { a } = course.items;
  const { learners } = shop;
  const { passId } = await shop.buy(course, course.all);
  const start = (most: number | null) =>
    learners.startAttempt(passId, { itemId: a, versionId: 'v', most });
  const [one, two] = await Promise.all([start(2), start(2)]);
  assert.ok(one.ok && two.ok && one.attempt.id === two.attempt.id);
  const tryId = one.attempt.id;
  assert.equal(await learners.saveAnswer(tryId, 'q1', ['x']), true);
  assert.equal(await learners.saveAnswer(tryId, 'q1', ['y']), true);
  assert.equal(
    await learners.gradeAttempt(tryId, {
      marks: [],
      score: null,
      feedback: null,
      by: 'u',
    }),
    false,
    'still open'
  );
  assert.equal(
    await learners.sendBack(tryId, { text: 'x', media: [] }, 'u'),
    false
  );
  const result = {
    state: 'needs_review' as const,
    marks: [
      { questionId: 'q1', isRight: true, points: 2, pointsMax: 2 },
      { questionId: 'q2', isRight: null, points: null, pointsMax: 3 },
    ],
    score: null,
  };
  const sent = await Promise.all([
    learners.sendAttempt(tryId, result),
    learners.sendAttempt(tryId, result),
  ]);
  assert.deepEqual(sent.sort(), [false, true]);
  assert.equal(await learners.saveAnswer(tryId, 'q1', null), false, 'sent');
  assert.deepEqual(
    (await learners.answers(tryId)).map((w) => [
      w.questionId,
      w.answer,
      w.isRight,
      w.points,
      w.pointsMax,
    ]),
    [
      ['q1', ['y'], true, 2, 2],
      ['q2', null, null, null, 3],
    ]
  );
  assert.deepEqual(
    (await learners.waiting(course.id)).map((w) => w.id),
    [tryId]
  );
  assert.equal(
    await learners.sendBack(
      tryId,
      { text: 'Look at the second one', media: [] },
      'user-1'
    ),
    true
  );
  assert.deepEqual(await learners.waiting(course.id), []);
  const score = {
    points: 4,
    pointsMax: 5,
    passMarkBp: 5000,
    scoreBp: 8000,
    passed: true,
  };
  assert.equal(
    await learners.gradeAttempt(tryId, {
      marks: [
        {
          questionId: 'q2',
          isRight: true,
          points: 2,
          pointsMax: 3,
          comment: 'Good',
        },
      ],
      score,
      feedback: { text: 'Well done', media: [] },
      by: 'user-1',
    }),
    true
  );
  const graded = (await learners.attempt(tryId))!;
  assert.deepEqual(
    [graded.state, graded.scoreBp, graded.passed, graded.feedback?.text],
    ['graded', 8000, true, 'Well done']
  );
  const last = await start(2);
  assert.ok(last.ok && last.attempt.tryNo === 2);
  assert.equal(
    await learners.sendAttempt(last.attempt.id, {
      state: 'graded',
      marks: [],
      score,
    }),
    true
  );
  assert.deepEqual(await start(2), { ok: false, reason: 'no-tries' });
  assert.ok((await start(3)).ok, 'one more was given');
  assert.deepEqual(await kinds(passId), [
    'quiz_sent',
    'work_sent_back',
    'work_graded',
    'quiz_sent',
  ]);
});

test('a certificate: once, sealed name, its page and its end', async () => {
  const course = await shop.course(['a']);
  const { learners } = shop;
  const { passId, learnerId } = await shop.buy(course, course.all);
  const keys = courseKeys({ COURSE_SECRET_1: 'made-up '.repeat(5) })!;
  const id = newId();
  const give = async (certificateId = 'k') => {
    const mine = certificateId === 'k' ? id : newId();
    return learners.issueCertificate(passId, {
      id: mine,
      code: newCertificateCode(),
      certificateId,
      releaseId: 'r',
      nameSealed: await sealName(keys, mine, 'A made-up name'),
      snapshot,
    });
  };
  const both = await Promise.all([give(), give()]);
  assert.deepEqual(both.map((one) => one?.isNew).sort(), [false, true]);
  assert.equal((await give('another'))?.isNew, true);
  const mine = (await learners.certificatesOf(learnerId)).find(
    (one) => one.id === id
  )!;
  assert.equal(await openName(keys, id, mine.nameSealed!), 'A made-up name');
  assert.doesNotMatch(
    JSON.stringify(
      await world.all('LEARNING_DB', 'SELECT * FROM certificates')
    ),
    /A made-up name/
  );
  const page = (await world.jobs.certificateByCode(mine.code))!;
  assert.deepEqual(
    [page.id, page.namePublic, page.snapshot?.course],
    [id, false, 'A made-up course']
  );
  assert.equal(await world.jobs.certificateByCode('nothing'), null);
  assert.equal(
    await learners.nameCertificate(id, { sealed: null, isPublic: true }),
    true
  );
  await assert.rejects(
    world.all(
      'LEARNING_DB',
      'UPDATE certificates SET release_id = ? WHERE id = ?',
      'x',
      id
    )
  );
  assert.equal(await learners.endCertificate(id, 'By mistake', creator), true);
  assert.equal(await learners.endCertificate(id, 'By mistake', creator), false);
  assert.equal(
    (await world.jobs.certificateByCode(mine.code))?.endedAt,
    day(0)
  );
  // Ended, so another may be given.
  assert.equal(
    (
      await learners.issueCertificate(passId, {
        id: newId(),
        code: newCertificateCode(),
        certificateId: 'k',
        releaseId: 'r',
        nameSealed: null,
        snapshot,
      })
    )?.isNew,
    true
  );
});

test('emails: written once, taken once, given up or not wanted', async () => {
  const course = await shop.course(['a']);
  const { learners } = shop;
  const { jobs } = world;
  const { passId } = await shop.buy(course, course.all);
  const queue = (about: string, dueAt = day(0)) =>
    learners.queueSend(passId, { kind: 'lesson_open', about, dueAt });
  assert.deepEqual(
    [await queue('a'), await queue('a'), await queue('b', day(1))],
    [true, false, true]
  );
  const mine = async () =>
    (await jobs.sendsDue({ kinds: ['lesson_open'] })).filter(
      (one) => one.enrolmentId === passId
    );
  const first = await mine();
  let [due] = first;
  assert.deepEqual(
    [due.about, due.sellerId, due.courseId, first.length],
    ['a', shop.sellerId, course.id, 1]
  );
  assert.deepEqual(await jobs.sendsDue({ kinds: ['certificate'] }), []);
  for (let i = 0; i < 5; i++) {
    [due] = await mine();
    assert.equal(await jobs.claimSend(due, day(0)), true);
    assert.equal(
      await jobs.claimSend({ ...due, dueAt: day(-1) }, day(0)),
      false
    );
  }
  assert.deepEqual(await mine(), [], 'given up after five');
  await learners.skipSends(passId, 'lesson_open', 'finished');
  world.at(day(2));
  assert.deepEqual(await mine(), []);
  await jobs.settleSend(due);
  assert.deepEqual(
    await world.all(
      'LEARNING_DB',
      'SELECT about, sent_at, skipped_reason FROM course_sends WHERE enrolment_id = ? ORDER BY about',
      passId
    ),
    [
      { about: 'a', sent_at: day(2), skipped_reason: null },
      { about: 'b', sent_at: null, skipped_reason: 'finished' },
    ]
  );
});

test('our own jobs: access ending, asking again, counting again, film use', async () => {
  const course = await shop.course(['a']);
  const { jobs } = world;
  const { learners } = shop;
  const terms = {
    ...TERMS,
    access: { t: 'length_from_purchase' as const, n: 10, unit: 'day' as const },
  };
  const { accessId, passId } = await shop.buy(course, course.all, { terms });
  assert.deepEqual(
    (await jobs.accessEnding(day(9), day(10))).map((one) => one.accessId),
    [accessId]
  );
  assert.deepEqual(await jobs.accessEnding(day(10), day(11)), []);
  assert.ok(
    (await jobs.toRecheck(day(1))).some((one) => one.accessId === accessId)
  );
  assert.ok(
    !(await jobs.toRecheck(day(0))).some((one) => one.accessId === accessId)
  );
  await learners.enter(passId, 'UTC');
  const release = (await shop.reader.live(course.id))!.release!.id;
  const left = async (after?: string) =>
    (await jobs.notCounted(course.id, release, after)).map(
      (one) => one.enrolmentId
    );
  assert.deepEqual(await left(), [passId]);
  assert.deepEqual(await left(passId), []);
  await learners.writeCount(passId, {
    releaseId: release,
    required: 1,
    done: 0,
    finished: false,
  });
  assert.deepEqual(await left(), []);

  const month = '2027-01';
  assert.deepEqual(await jobs.videoUse('a-site', month), {
    storedSeconds: 0,
    playedSeconds: 0,
  });
  await jobs.addPlayed('a-site', month, 60);
  await jobs.addPlayed('a-site', month, 30.7);
  await jobs.setStored('a-site', month, 500);
  await jobs.setStored('a-site', month, 400);
  await jobs.addPlayed('b-site', month, 10);
  assert.deepEqual(
    [
      await jobs.claimWarning('a-site', month, 'stored-80'),
      await jobs.claimWarning('a-site', month, 'stored-80'),
      await jobs.claimWarning('a-site', month, 'stored-100'),
      await jobs.claimWarning('a-site', '2027-02', 'stored-80'),
      await jobs.claimWarning('b-site', month, 'stored-80'),
    ],
    [true, false, true, true, true]
  );
  await jobs.giveBackWarning('a-site', month, 'stored-80');
  assert.equal(await jobs.claimWarning('a-site', month, 'stored-80'), true);
  assert.deepEqual(await jobs.videoUse('a-site', month), {
    storedSeconds: 500,
    playedSeconds: 90,
  });
  await jobs.addPlayed('a-site', '2026-02', 5);
  assert.equal(await jobs.playedSince('a-site', '2026-02'), 95);
  assert.equal(await jobs.playedSince('a-site', '2026-03'), 90);
  assert.deepEqual([...(await jobs.playedSinceBySite('2026-03'))].sort(), [
    ['a-site', 90],
    ['b-site', 10],
  ]);
  assert.deepEqual(await jobs.videoUseOfAll(month), {
    storedSeconds: 500,
    playedSeconds: 100,
  });
});

test('erasing: twice does no harm, and files in replies are let go', async () => {
  const course = await shop.course(['a']);
  const { learners, media } = shop;
  const { passId, learnerId, grant } = await shop.buy(course, course.all);
  const file = (await media.add({
    kind: 'audio',
    store: 'r2',
    storeKey: 'made-up-reply',
    fileName: 'reply.mp3',
    by: 'user-1',
  }))!;
  const started = await learners.startAttempt(passId, {
    itemId: course.items.a,
    versionId: 'v',
    most: null,
  });
  assert.ok(started.ok);
  await learners.sendAttempt(started.attempt.id, {
    state: 'needs_review',
    marks: [],
    score: null,
  });
  await learners.gradeAttempt(started.attempt.id, {
    marks: [],
    score: null,
    feedback: { text: 'Listen', media: [file] },
    by: 'user-1',
  });
  shop.good(await media.useInAttempt(started.attempt.id, [file]));
  assert.equal((await media.uses(file)).length, 1);
  assert.deepEqual(
    [
      ...(await sitesWithPeople(
        world.env,
        [{ siteId: shop.siteId, courseId: course.id }],
        day(0)
      )),
    ],
    [shop.siteId]
  );
  for (let i = 0; i < 2; i++)
    await eraseCourseOrders(world.env, [grant.orderId!, 'never-seen']);
  assert.equal(await learners.learner(learnerId), null);
  assert.deepEqual(await media.uses(file), []);
  assert.equal(
    (
      await sitesWithPeople(
        world.env,
        [{ siteId: shop.siteId, courseId: course.id }],
        day(0)
      )
    ).size,
    0
  );
  assert.deepEqual(
    await world.all(
      'LEARNING_DB',
      'SELECT 1 FROM enrolments WHERE course_id = ?',
      course.id
    ),
    []
  );
  await eraseLearners(world.env, []);
  // Told of the purchase again after: a new learner who has done nothing.
  assert.notEqual(await learners.forOrder(grant.orderId!), learnerId);
});

test('no learners’ database: a clear error, and "try again" for a page', async () => {
  assert.equal(learningDb(world.env), world.env.LEARNING_DB);
  for (const env of [{}, { LEARNING_DB: undefined }])
    assert.throws(() => learningDb(env), LearningDown);
  await assert.rejects(
    eraseCourseOrders({ DB: world.env.DB } as never, ['x']),
    LearningDown
  );
  assert.deepEqual(await orTryAgain(async () => learningDb({})), {
    ok: false,
    reason: 'try-again',
  });
  assert.deepEqual(await orTryAgain(async () => 'fine'), {
    ok: true,
    value: 'fine',
  });
  await assert.rejects(
    orTryAgain(async () => {
      throw new Error('a bug');
    }),
    /a bug/
  );
});

test('an email is known by any secret there was, and never kept', async () => {
  const { learners } = shop;
  const old = { COURSE_SECRET_1: 'first made-up secret, long enough' };
  const both = {
    ...old,
    COURSE_SECRET_2: 'second made-up secret, long enough',
  };
  const by = (env: Record<string, string>, email: string) =>
    emailKeys(courseKeys(env)!, shop.sellerId, email);
  const learnerId = await learners.prove({
    email: await by(old, 'Someone@example.com '),
  });
  assert.equal(
    await learners.byProof({ email: await by(both, 'someone@example.com') }),
    learnerId
  );
  assert.equal(
    await learners.byProof({ email: await by(both, 'nobody@example.com') }),
    null
  );
  assert.doesNotMatch(
    JSON.stringify(
      await world.all('LEARNING_DB', 'SELECT * FROM learner_identities')
    ),
    /example\.com/i
  );
  assert.equal(courseKeys({ COURSE_SECRET_1: 'too short' }), null);
  await assert.rejects(learners.prove({}), /Nothing was proved/);
  await learners.setPlace(learnerId, {
    language: 'fr',
    timezone: 'Europe/Paris',
  });
  await learners.setPlace(learnerId, { language: 'de' });
  await learners.setReminders(learnerId, false);
  const mine = await learners.learner(learnerId);
  assert.deepEqual(
    [mine?.language, mine?.timezone, mine?.remindersOffAt],
    ['de', 'Europe/Paris', day(0)]
  );
  await learners.setReminders(learnerId, true);
  assert.equal((await learners.learner(learnerId))?.remindersOffAt, null);
});
