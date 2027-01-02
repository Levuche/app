// What a creator reads before they publish, and a lesson's older versions.
// Run with `npm test`.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import {
  type CourseWorld,
  courseWorld,
  NEW_COURSE,
  type Shop,
} from '../../test/course-world.ts';
import type { Block, Body, Question } from './words.ts';

let world: CourseWorld;
let shop: Shop;
let id: string;
before(async () => {
  world = await courseWorld();
  shop = await world.shop();
});
after(() => world.close());
beforeEach(async () => {
  id = shop.good(await shop.courses.create(NEW_COURSE, 'user-1')).course.id;
});

const body = (blocks: Block[], more: Partial<Body> = {}): Body => ({
  blocks,
  questions: [],
  ...more,
});
const text = (words: string): Block => ({
  id: 'b1',
  type: 'text',
  text: words,
});
const save = async (item: string, next: Body) =>
  shop.good(
    await shop.courses.saveItem(
      item,
      { body: next },
      (await shop.courses.item(item))!.rev
    )
  );
const check = async () => shop.good(await shop.courses.checkPublish(id));
const codes = async () =>
  (await check()).stops.map((one) => `${one.code}:${one.item ?? ''}`);

test('the first time all is new; then only what changed', async () => {
  const one = await shop.add(id, { title: 'one' });
  const two = await shop.add(id, { title: 'two' });
  let now = await check();
  assert.equal(now.live, null);
  assert.deepEqual(
    now.changes.map((change) => change.what),
    [['new'], ['new']]
  );
  await shop.publish(id);
  now = await check();
  assert.equal(now.live!.number, 1);
  assert.equal(now.changed, false);
  assert.deepEqual(now.changes, []);
  await save(two, body([text('Other words.')]));
  shop.good(await shop.courses.removeItem(one, await shop.rev(id)));
  shop.good(
    await shop.courses.saveDetails(
      id,
      { title: 'B' },
      { title: NEW_COURSE.title }
    )
  );
  now = await check();
  assert.equal(now.changed, true);
  assert.equal(now.detailsChanged, true);
  assert.deepEqual(
    now.changes.map((change) => `${change.title}:${change.what.join()}`),
    ['two:inside', 'one:removed']
  );
});

test('the team’s notes stay in the draft and make no new version', async () => {
  const one = await shop.add(id, { title: 'one' });
  await save(one, body([text('Words.')], { notes: 'Film this again' }));
  await shop.publish(id);
  const [stored] = await world.all<{ body: string }>(
    'DB',
    'SELECT body_json AS body FROM course_item_versions WHERE item_id = ?1',
    one
  );
  assert.ok(!stored.body.includes('Film this'));
  assert.equal((await shop.courses.item(one))!.body.notes, 'Film this again');
  await save(one, body([text('Words.')], { notes: 'Done' }));
  const now = await check();
  assert.equal(now.changed, true);
  assert.deepEqual(now.changes, []);
  const again = await shop.publish(id);
  assert.equal(again.newVersions, 0);
});

test('YouTube stands only in a free lesson, whatever it’s written as', async () => {
  const one = await shop.add(id, { title: 'one' });
  const embed = (url: string) =>
    save(one, body([{ id: 'b1', type: 'embed', url }]));
  for (const url of [
    'https://youtu.be/abc',
    'https://www.YouTube.com/watch?v=abc',
    'https://m.youtube.com/watch?v=abc',
    'https://www.youtube-nocookie.com/embed/abc',
  ]) {
    await embed(url);
    assert.deepEqual(await codes(), [`youtube-not-free:${one}`], url);
  }
  await embed('https://vimeo.com/1?next=https://www.youtube.com/');
  assert.deepEqual(await codes(), []);
  await embed('https://youtu.be/abc');
  shop.good(
    await shop.courses.saveItem(
      one,
      { rules: { required: true, preview: true, availability: [] } },
      (await shop.courses.item(one))!.rev
    )
  );
  assert.deepEqual(await codes(), []);
});

test('a self-check question with no right answer, and a promise with no proof', async () => {
  const question: Question = {
    id: 'q1',
    type: 'true_false',
    text: 'Made up?',
    points: 0,
  };
  const one = await shop.add(id, {
    title: 'one',
    body: body([{ id: 'b1', type: 'question', question }]),
  });
  const claim = { kind: 'income' as const, text: 'You will earn more.' };
  const seen = (await shop.courses.course(id))!.facts;
  const facts = (proof?: string) => ({
    ...seen,
    claims: [{ ...claim, ...(proof ? { proof } : {}) }],
  });
  shop.good(
    await shop.courses.saveDetails(id, { facts: facts() }, { facts: seen })
  );
  assert.deepEqual(await codes(), [
    'claim-no-proof:',
    `no-right-answer:${one}`,
  ]);
  await save(
    one,
    body([
      { id: 'b1', type: 'question', question: { ...question, right: true } },
    ])
  );
  shop.good(
    await shop.courses.saveDetails(
      id,
      { facts: facts('My records') },
      { facts: facts() }
    )
  );
  assert.deepEqual(await codes(), []);
});

test('hints: pictures with no words, sound with no captions', async () => {
  const one = await shop.add(id, { title: 'one' });
  const file = async (kind: 'picture' | 'audio') => {
    const made = await shop.media.add({
      kind,
      fileName: 'made-up',
      store: 'r2',
      storeKey: `made-up-${kind}`,
      by: 'user-1',
    });
    return made!;
  };
  await save(
    one,
    body([
      { id: 'p', type: 'picture', media: await file('picture'), alt: '' },
      { id: 's', type: 'audio', media: await file('audio') },
    ])
  );
  assert.deepEqual((await check()).hints, [
    { item: one, undescribed: 1, uncaptioned: 1, unread: 0 },
  ]);
});

test('an older version is read, and never another page’s', async () => {
  const one = await shop.add(id, { title: 'one' });
  await shop.publish(id);
  await save(one, body([text('Second words.')]));
  await shop.publish(id);
  const lines = await shop.courses.versions(one);
  assert.deepEqual(
    lines.map((line) => [line.number, line.live]),
    [
      [2, true],
      [1, false],
    ]
  );
  const first = await shop.courses.oldVersion(one, lines[1].id);
  assert.deepEqual(first!.body.blocks, [
    { id: 'b1', type: 'text', text: 'Made-up words.' },
  ]);
  assert.equal(await shop.courses.oldVersion(one, 'nope'), null);
  const other = await world.shop();
  assert.deepEqual(await other.courses.versions(one), []);
  assert.equal(await other.courses.oldVersion(one, lines[0].id), null);
});

test('a tier’s name stands beside what it loses', async () => {
  const part = await shop.add(id, { title: 'Part 1', kind: 'section' });
  const one = await shop.add(id, { title: 'one', parent: part });
  await shop.add(id, { title: 'two', parent: part });
  const offer = await shop.offer(id, 'The first part', {
    t: 'only',
    items: [part],
    schedule: 'follow',
  });
  await shop.publish(id);
  shop.good(await shop.sales.setOfferState(offer, 'on_sale'));
  shop.good(
    await shop.courses.moveItem(one, { parent: null }, await shop.rev(id))
  );
  const now = await check();
  assert.deepEqual(now.losses, [{ offer, items: [one] }]);
  assert.deepEqual(now.offers, [{ id: offer, name: 'The first part' }]);
});
