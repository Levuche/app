// The courses' switch, and what happens to courses and those who learn when
// a page is emptied or unused pictures are cleared, on a local D1. Run with
// `npm test`.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import {
  type CourseWorld,
  courseWorld,
  day,
  type Shop,
} from '../../test/course-world.ts';
import { RESTORE_DAYS, siteStore } from '../db.ts';
import { purgeDeletedSites } from '../delete-site.ts';
import { type FileBucket, sweepFiles } from '../files.ts';
import {
  coursesOn,
  coursesOpen,
  readCoursesSwitch,
  readKillSwitch,
  sellingSwitchLog,
  setCoursesSwitch,
  setSeller,
} from '../selling/switches.ts';
import { newId } from './ids.ts';
import { courseFileKey, courseUploadKey } from './media-store.ts';
import { setLimits } from './video-use.ts';

let world: CourseWorld;
before(async () => {
  world = await courseWorld();
});
beforeEach(() => world.at(day(0)));
after(() => world?.close());

function bucketOf(...keys: string[]) {
  const objects = new Set(keys);
  const bucket: FileBucket = {
    put: async (key) => void objects.add(key),
    get: async () => null,
    delete: async (gone) => [gone].flat().forEach((key) => objects.delete(key)),
  };
  return { bucket, objects };
}
const long = new Date(Date.parse(day(0)) + (RESTORE_DAYS + 5) * 86_400_000);
/** Deleted by its owner, and its time to come back is over by `long`. */
async function deleted(shop: Shop) {
  await siteStore(world.env.DB, shop).deleteSite(shop.siteId);
  await world.all(
    'DB',
    'UPDATE sites SET deleted_at = ? WHERE id = ?',
    day(0),
    shop.siteId
  );
}
const purged = async (shop: Shop) =>
  (
    await world.all<{ at: string | null }>(
      'DB',
      'SELECT purged_at AS at FROM sites WHERE id = ?',
      shop.siteId
    )
  )[0].at !== null;

test('courses are sold only with every switch on', async () => {
  const on = { SELLING: 'on', COURSES: 'on' };
  assert.equal(coursesOn(on), true);
  for (const env of [
    {},
    { SELLING: 'on' },
    { COURSES: 'on' },
    { ...on, COURSES: 'true' },
  ])
    assert.equal(coursesOn(env), false);
  const all = { env: on, killSwitchOn: true, coursesSwitchOn: true };
  assert.equal(coursesOpen({ sellingAllowed: true }, all), true);
  assert.equal(coursesOpen({ sellingAllowed: false }, all), false);
  for (const off of [
    { env: { SELLING: 'on' } },
    { killSwitchOn: false },
    { coursesSwitchOn: false },
  ])
    assert.equal(
      coursesOpen({ sellingAllowed: true }, { ...all, ...off }),
      false
    );

  const { DB } = world.env;
  assert.equal(
    await readCoursesSwitch(DB),
    false,
    'off until the team turns it on'
  );
  const selling = await readKillSwitch(DB);
  await setCoursesSwitch(DB, true, 'staff-1');
  assert.equal(await readCoursesSwitch(DB), true);
  assert.equal(await readKillSwitch(DB), selling, 'selling has its own');
  const [last] = await sellingSwitchLog(DB, 1);
  assert.deepEqual(
    [last.switch, last.value, last.actor],
    ['ops_flags.courses', 1, 'staff-1']
  );
  await world.all('DB', "DELETE FROM ops_flags WHERE name = 'courses'");
  assert.equal(await readCoursesSwitch(DB), false, 'no row is off');
});

test('a page somebody still learns on is never emptied', async () => {
  const shop = await world.shop();
  const course = await shop.course(['a']);
  const learnerId = await shop.learners.forOrder('given');
  const accessId = (await shop.learners.letIn(
    learnerId,
    { siteId: shop.siteId, courseId: course.id, runId: course.runId },
    { by: { kind: 'creator' } }
  ))!;
  await deleted(shop);
  const { bucket } = bucketOf();
  // Can't be asked, so nobody can say that no one learns there.
  assert.equal(await purgeDeletedSites({ DB: world.env.DB }, bucket, long), 0);
  assert.equal(await purgeDeletedSites(world.env, bucket, long), 0);
  assert.equal(await purged(shop), false);
  assert.ok((await shop.reader.live(course.id))?.release);
  await shop.learners.changeEnd(accessId, day(1), { kind: 'creator' });
  assert.equal(await purgeDeletedSites(world.env, bucket, long), 1);
  assert.equal(await purged(shop), true);
  assert.equal(await shop.learners.learner(learnerId), null);
});

test('a page emptied for good: courses, lesson files and people, nobody else’s', async () => {
  const [shop, other] = [await world.shop(), await world.shop()];
  const pdf = courseFileKey(newId());
  const { bucket, objects } = bucketOf(pdf, 'captions', 'someone else’s');
  const media = async (of: Shop, store: 'r2' | 'host', storeKey: string) =>
    (await of.media.add({
      kind: store === 'r2' ? 'pdf' : 'video',
      store,
      storeKey,
      fileName: 'x',
      by: 'u',
    }))!;
  const film = await media(shop, 'host', 'film');
  shop.good(
    await shop.media.saveTrack(film, {
      kind: 'captions',
      language: 'en',
      source: 'uploaded',
      storeKey: 'captions',
    })
  );
  const file = await media(shop, 'r2', pdf);
  await media(other, 'r2', 'someone else’s');
  // One that still waits to be checked, and limits of its own.
  objects.add(courseUploadKey(file));
  await setLimits(
    world.env.DB,
    shop.siteId,
    { storedMinutes: 1, watchedMinutes: null, fileBytes: null },
    'staff-1'
  );
  for (const one of [shop, other]) {
    const course = await one.course(['a', 'b']);
    one.good(await one.sales.addPrice(course.all, { kind: 'free' }));
    one.good(await one.sales.addCertificate(course.id, { name: 'Done' }));
    const ended = await one.buy(course, course.all, {
      boughtAt: day(-9),
      endsAt: day(-1),
    });
    await one.learners.setDone(ended.passId, course.items.a, {
      how: 'opened',
      versionId: 'v',
    });
    if (one === shop)
      one.good(
        await one.courses.saveItem(
          course.items.a,
          {
            body: {
              blocks: [{ id: 'b', type: 'pdf', media: file }],
              questions: [],
            },
          },
          0
        )
      );
  }
  await deleted(shop);
  assert.equal(await purgeDeletedSites(world.env, bucket, long), 1);
  assert.deepEqual([...objects], ['someone else’s']);
  const left = async (one: Shop) =>
    Promise.all([
      ...['courses', 'course_prices', 'course_media'].map((table) =>
        world.all('DB', `SELECT 1 FROM ${table} WHERE site_id = ?`, one.siteId)
      ),
      ...['learners', 'enrolments', 'course_access'].map((table) =>
        world.all(
          'LEARNING_DB',
          `SELECT 1 FROM ${table} WHERE seller_id = ?`,
          one.sellerId
        )
      ),
    ]).then((all) => all.map((rows) => rows.length));
  // One film is left for the job that deletes it at the video's host.
  assert.deepEqual(await left(shop), [0, 0, 1, 0, 0, 0]);
  assert.deepEqual(await left(other), [1, 1, 1, 1, 1, 1]);
  assert.deepEqual(
    (await world.mediaJobs.toDelete()).map((one) => [one.id, one.store]),
    [[film, 'host']]
  );
  for (const table of [
    'course_items',
    'course_item_versions',
    'course_releases',
    'course_offers',
    'course_certificates',
    'course_runs',
    'course_media_uses',
    'course_media_tracks',
    'course_limits',
  ])
    assert.ok(
      (await world.all('DB', `SELECT 1 FROM ${table}`)).length <= 2,
      `${table} holds only the other page's`
    );
});

test('a seller stands at one page for good, so emptying it forgets no other’s people', async () => {
  const [old, next] = [await world.shop(), await world.shop()];
  assert.ok(await setSeller(world.env.DB, old.siteId, 'seller-after'));
  assert.equal(await setSeller(world.env.DB, next.siteId, old.sellerId), false);
});

test('clearing unused pictures keeps a course’s teachers, and never looks at lessons', async () => {
  const shop = await world.shop();
  const { DB } = world.env;
  const course = await shop.course(['a']);
  const lesson = courseFileKey(newId());
  await shop.media.add({
    kind: 'pdf',
    store: 'r2',
    storeKey: lesson,
    fileName: 'x.pdf',
    by: 'u',
  });
  const picture = async (id: string) => {
    const columns = await world.all<{
      name: string;
      type: string;
      notnull: number;
      dflt_value: string | null;
    }>('DB', 'PRAGMA table_info(files)');
    const need = columns.filter(
      (one) =>
        one.name === 'created_at' ||
        (one.notnull && one.dflt_value === null) ||
        one.name === 'id'
    );
    const value = (one: { name: string; type: string }) =>
      one.name === 'id'
        ? id
        : one.name === 'site_id'
          ? shop.siteId
          : one.name === 'created_at'
            ? '2000-01-01T00:00:00.000Z'
            : one.name === 'type'
              ? 'image/png'
              : one.type === 'INTEGER'
                ? 1
                : id;
    await world.all(
      'DB',
      `INSERT INTO files (${need.map((one) => one.name)}) VALUES (${need.map(() => '?')})`,
      ...need.map(value)
    );
    return id;
  };
  const [now, was, unused] = [
    await picture(crypto.randomUUID()),
    await picture(crypto.randomUUID()),
    await picture(crypto.randomUUID()),
  ];
  const { bucket, objects } = bucketOf(lesson, `files/${unused}`);
  const facts = (id: string) => ({
    teachers: [{ name: 'A made-up teacher', about: 'Paints.', picture: id }],
  });
  shop.good(await shop.courses.saveDetails(course.id, { facts: facts(was) }));
  await shop.publish(course.id);
  shop.good(await shop.courses.saveDetails(course.id, { facts: facts(now) }));
  assert.equal(await sweepFiles(DB, bucket, shop.siteId), 1);
  const kept = await world.all<{ id: string }>(
    'DB',
    'SELECT id FROM files WHERE site_id = ?',
    shop.siteId
  );
  assert.deepEqual(kept.map((one) => one.id).sort(), [now, was].sort());
  assert.deepEqual([...objects], [lesson]);
});
