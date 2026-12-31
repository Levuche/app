// The creator's side of a course on a local D1: every way a save, a move, a
// publish or a sale is refused, and that nobody sees another page's courses.
// Run with `npm test`.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import {
  type CourseWorld,
  courseWorld,
  day,
  NEW_COURSE,
  type Shop,
  TERMS,
} from '../../test/course-world.ts';
import { siteStore } from '../db.ts';
import { setSeller } from '../selling/switches.ts';
import { courseStore, takeDownCourse } from './content-store.ts';
import { mediaReady } from './media-store.ts';
import { placesOf } from './opens.ts';
import { saleStore } from './sale-store.ts';
import type { Body } from './words.ts';

let world: CourseWorld;
let shop: Shop;
before(async () => {
  world = await courseWorld();
  shop = await world.shop();
});
after(() => world?.close());

/** A refusal's reason, or `ok`. */
const why = (answer: { ok: boolean; reason?: string }) =>
  answer.ok ? 'ok' : answer.reason;
const text = (words: string): Body => ({
  blocks: [{ id: 'b1', type: 'text', text: words }],
  questions: [],
});
const film = (media: string): Body => ({
  blocks: [{ id: 'b1', type: 'video', media }],
  questions: [],
});
async function readyFilm(of: Shop, seconds = 600) {
  const id = (await of.media.add({
    kind: 'video',
    store: 'host',
    storeKey: crypto.randomUUID(),
    fileName: 'made-up.mp4',
    by: 'user-1',
  }))!;
  await world.mediaJobs.update(id, { state: 'ready', check: 'clear', seconds });
  return id;
}

test('a new course: what is asked, its open run, and names that repeat', async () => {
  const { courses } = shop;
  const bad = await courses.create(
    {
      ...NEW_COURSE,
      title: ' ',
      timezone: 'Mars/Base',
      subject: 'magic',
      teachingKind: 'live_group',
    },
    'user-1'
  );
  assert.ok(!bad.ok && bad.reason === 'bad-value');
  assert.deepEqual(
    bad.problems?.map((one) => `${one.at}: ${one.what}`).sort(),
    [
      'subject: unknown-word',
      'teachingKind: not-yet',
      'timezone: bad-value',
      'title: missing',
    ]
  );
  const noLanguage = { ...NEW_COURSE, language: undefined };
  assert.equal(
    why(await courses.create(noLanguage as never, 'u')),
    'bad-value'
  );
  const [one, two] = await Promise.all(
    ['Same name', 'Same name'].map((title) =>
      courses.create({ ...NEW_COURSE, title }, 'user-1')
    )
  );
  assert.ok(one.ok && two.ok);
  assert.deepEqual([one.course.slug, two.course.slug].sort(), [
    'same-name',
    'same-name-2',
  ]);
  assert.equal(one.course.state, 'draft');
  assert.deepEqual(one.course.rules.finish, [{ t: 'all_required' }]);
  const runs = await shop.sales.runs(one.course.id);
  assert.deepEqual(
    runs.map((run) => [run.isDefault, run.mode, run.state, run.places]),
    [[true, 'open', 'open', null]]
  );
  assert.equal(
    why(
      await courses.create(
        { ...NEW_COURSE, facts: { trailer_media: 'not-ours' } },
        'u'
      )
    ),
    'bad-value'
  );
});

test('nobody who sells yet, or no page: no course', async () => {
  const workspaceId = 'ws-new-page';
  const courses = courseStore(world.env.DB, { workspaceId });
  assert.equal(why(await courses.create(NEW_COURSE, 'u')), 'gone');
  await siteStore(world.env.DB, { workspaceId }).create('made-up-new-page');
  assert.equal(why(await courses.create(NEW_COURSE, 'u')), 'no-seller');
});

test("another page's team sees and changes nothing", async () => {
  const other = await world.shop();
  const mine = await shop.course(['a']);
  const media = await readyFilm(shop);
  assert.equal(await other.courses.course(mine.id), null);
  assert.deepEqual(await other.courses.outline(mine.id), []);
  assert.equal(await other.courses.item(mine.items.a), null);
  assert.deepEqual(await other.courses.releases(mine.id), []);
  assert.deepEqual(await other.courses.removedItems(mine.id), []);
  assert.deepEqual(await other.sales.offers(mine.id), []);
  assert.deepEqual(await other.sales.prices(mine.id), []);
  assert.deepEqual(await other.sales.runs(mine.id), []);
  assert.deepEqual(await other.sales.certificates(mine.id), []);
  assert.equal(await other.media.get(media), null);
  const draftRev = await shop.rev(mine.id);
  for (const [name, answer] of Object.entries({
    details: other.courses.saveDetails(mine.id, { title: 'Theirs' }),
    state: other.courses.setState(mine.id, 'closed_to_new'),
    remove: other.courses.remove(mine.id, async () => false),
    add: other.courses.addItem(
      mine.id,
      { kind: 'lesson', title: 'x' },
      draftRev
    ),
    save: other.courses.saveItem(mine.items.a, { title: 'x' }, 0),
    move: other.courses.moveItem(mine.items.a, { parent: null }, draftRev),
    take: other.courses.removeItem(mine.items.a, draftRev),
    check: other.courses.checkPublish(mine.id),
    publish: other.courses.publish(mine.id, { by: 'u', draftRev }),
    offer: other.sales.addOffer(mine.id, { name: 'x' }),
    saveOffer: other.sales.saveOffer(mine.all, { name: 'x' }, 1),
    order: other.sales.orderOffers(mine.id, [mine.all]),
    offerState: other.sales.setOfferState(mine.all, 'closed'),
    price: other.sales.addPrice(mine.all, { kind: 'free' }),
    places: other.sales.savePlaces(mine.runId, 1),
    certificate: other.sales.addCertificate(mine.id, { name: 'x' }),
    rename: other.media.rename(media, 'x'),
    removeFile: other.media.remove(media),
  }))
    assert.equal(why(await answer), 'gone', name);
  // And no file of one page in the other's lessons.
  const theirs = await other.course(['a']);
  assert.equal(
    why(await other.courses.saveItem(theirs.items.a, { body: film(media) }, 0)),
    'bad-value'
  );
});

test('details: only the ones shown are compared', async () => {
  const { courses } = shop;
  const { id } = await shop.course(['a']);
  const seen = (await courses.course(id))!;
  const facts = { outcomes: ['Paint a tree'] };
  shop.good(await courses.saveDetails(id, { facts }, { facts: seen.facts }));
  // Another screen, drawn before, changes another part: fine.
  shop.good(
    await courses.saveDetails(id, { title: 'New title' }, { title: seen.title })
  );
  assert.equal(
    why(await courses.saveDetails(id, { facts: {} }, { facts: seen.facts })),
    'changed'
  );
  const now = (await courses.course(id))!;
  assert.deepEqual([now.title, now.facts], ['New title', facts]);
  assert.equal(now.draftRev, seen.draftRev + 2);
  // What was read can be sent back as it was read.
  shop.good(
    await courses.saveDetails(
      id,
      { facts: {} },
      { facts: now.facts, rules: now.rules }
    )
  );
  const other = await shop.course(['a']);
  const slug = (await courses.course(other.id))!.slug;
  assert.equal(why(await courses.saveDetails(id, { slug })), 'taken');
  assert.equal(
    why(await courses.saveDetails(id, { slug: 'Not A Slug' })),
    'bad-value'
  );
  assert.equal(
    why(await courses.saveDetails(id, { language: '??', ageFrom: -1 })),
    'bad-value'
  );
});

test('the outline: places, levels and sections', async () => {
  const { courses } = shop;
  const { id, items } = await shop.course(['a', 'b', 'c']);
  const titles = async () => {
    const all = await courses.outline(id);
    const places = placesOf(all);
    return all
      .map((one) => '.'.repeat(places.line(one.id).length - 1) + one.title)
      .join(' ');
  };
  const rev = () => shop.rev(id);
  const move = async (
    item: string,
    parent: string | null,
    after?: string | null
  ) => why(await courses.moveItem(item, { parent, after }, await rev()));
  assert.equal(await move(items.c, null, null), 'ok');
  assert.equal(await titles(), 'c a b');
  assert.equal(await move(items.c, null, items.a), 'ok');
  assert.equal(await titles(), 'a c b');
  const one = await shop.add(id, {
    title: 'one',
    kind: 'section',
    after: null,
  });
  const two = await shop.add(id, {
    title: 'two',
    kind: 'section',
    parent: one,
  });
  assert.equal(await move(items.b, two), 'ok');
  assert.equal(await move(items.a, one, null), 'ok');
  assert.equal(await titles(), 'one .a .two ..b c');
  // Three levels at most, counted with all a section holds.
  const deep = await shop.add(id, { title: 'deep', kind: 'section' });
  await shop.add(id, { title: 'd', parent: deep });
  assert.equal(await move(deep, two), 'too-deep');
  assert.equal(
    why(
      await courses.addItem(
        id,
        { kind: 'section', title: 'x', parent: items.c },
        await rev()
      )
    ),
    'bad-parent'
  );
  assert.equal(await move(one, two), 'into-itself');
  assert.equal(await move(one, one), 'into-itself');
  assert.equal(await move(items.c, null, 'not-there'), 'changed');
  // From an old screen.
  assert.equal(
    why(await courses.moveItem(items.c, { parent: one }, 0)),
    'changed'
  );
  assert.equal(
    why(await courses.addItem(id, { kind: 'lesson', title: 'x' }, 0)),
    'changed'
  );
  assert.equal(why(await courses.removeItem(items.c, 0)), 'changed');
  assert.equal(await titles(), 'one .a .two ..b c deep .d');

  // Taken out with all in it, and put back in its place's section.
  const removed = await courses.removeItem(two, await rev());
  assert.ok(removed.ok && removed.removed.length === 2);
  assert.equal(await titles(), 'one .a c deep .d');
  assert.equal(await move(two, null), 'gone');
  assert.equal(why(await courses.saveItem(items.b, { title: 'x' }, 0)), 'gone');
  assert.deepEqual(
    (await courses.removedItems(id)).map((item) => item.title).sort(),
    ['b', 'two']
  );
  assert.equal(why(await courses.putBackItem(two, await rev())), 'ok');
  assert.equal(await titles(), 'one .a .two ..b c deep .d');
  assert.equal(why(await courses.putBackItem(two, await rev())), 'gone');
  // Its section is gone meanwhile: at the end of the course.
  await courses.removeItem(two, await rev());
  world.at(day(0, 9, 0, 1));
  await courses.removeItem(one, await rev());
  assert.equal(why(await courses.putBackItem(two, await rev())), 'ok');
  assert.equal(await titles(), 'c deep .d two .b');
});

test('room between two lessons runs out, and is made again', async () => {
  const { courses } = shop;
  const { id, items } = await shop.course(['a', 'b']);
  for (let i = 0; i < 14; i++)
    await shop.add(id, { title: `n${i}`, after: items.a });
  const titles = (await courses.outline(id)).map((one) => one.title);
  assert.deepEqual(titles, [
    'a',
    ...Array.from({ length: 14 }, (_, i) => `n${13 - i}`),
    'b',
  ]);
  const positions = (await courses.outline(id)).map((one) => one.position);
  assert.equal(new Set(positions).size, positions.length);
});

test('publishing: what stops it, and versions only of what changed', async () => {
  const { courses, reader } = shop;
  const made = await courses.create(
    { ...NEW_COURSE, title: 'Slowly' },
    'user-1'
  );
  assert.ok(made.ok);
  const { id } = made.course;
  const publish = async (more = {}) =>
    courses.publish(id, {
      by: 'user-1',
      draftRev: await shop.rev(id),
      ...more,
    });
  const stops = async () => {
    const answer = await publish();
    return !answer.ok && answer.reason === 'not-ready'
      ? answer.stops.map((one) => one.code)
      : why(answer);
  };
  assert.deepEqual(await stops(), ['no-lessons']);
  const a = await shop.add(id, { title: 'a', body: undefined });
  assert.deepEqual(await stops(), ['no-content']);
  const waiting = (await shop.media.add({
    kind: 'video',
    store: 'host',
    storeKey: 'not-ready',
    fileName: 'x.mp4',
    by: 'u',
  }))!;
  shop.good(await courses.saveItem(a, { body: film(waiting) }, 0));
  assert.deepEqual(await stops(), ['file-not-ready']);
  await world.mediaJobs.update(waiting, { state: 'ready', seconds: 61 });
  assert.deepEqual(await stops(), ['file-not-checked']);
  await world.mediaJobs.update(waiting, { check: 'blocked' });
  assert.deepEqual(await stops(), ['file-blocked']);
  await world.mediaJobs.update(waiting, { check: 'clear' });
  const b = await shop.add(id, {
    title: 'b',
    rules: { availability: [{ t: 'after_item', item: a }] },
  });
  const first = await publish({ changeNote: ' The first ', notify: true });
  assert.ok(first.ok);
  assert.deepEqual([first.number, first.newVersions], [1, 2]);
  assert.equal(await stops(), 'nothing-new');

  const live = (await reader.live(id))!;
  assert.equal(live.course.state, 'published');
  assert.deepEqual(
    [
      live.release?.changeNote,
      live.release?.notify,
      live.release?.outline?.timezone,
    ],
    ['The first', true, 'UTC']
  );
  const [one, two] = live.release!.outline!.items;
  assert.deepEqual(
    [one.title, one.seconds, two.rules.availability],
    ['a', 61, [{ t: 'after_item', item: a }]]
  );
  const version = (await reader.version(one.version!))!;
  assert.deepEqual(
    [version.itemId, version.courseId, version.number],
    [a, id, 1]
  );
  assert.deepEqual(
    (await reader.mediaOf(one.version!)).map((m) => [m.id, m.blockId]),
    [[waiting, 'b1']]
  );

  // What learners see stays while the draft changes, and only b is new.
  shop.good(await courses.saveItem(b, { body: text('Better words') }, 0));
  assert.equal((await reader.live(id))?.release?.id, first.releaseId);
  const check = await courses.checkPublish(id);
  assert.ok(check.ok && check.changed && !check.stops.length);
  const second = await publish();
  assert.ok(second.ok && second.number === 2 && second.newVersions === 1);
  const after = (await reader.live(id))!.release!.outline!.items;
  assert.equal(after[0].version, one.version);
  assert.notEqual(after[1].version, two.version);
  assert.match(
    JSON.stringify((await reader.version(two.version!))?.body),
    /Made-up words/
  );
  // Frozen for good.
  for (const sql of [
    `UPDATE course_item_versions SET title = 'x' WHERE id = '${one.version}'`,
    `UPDATE course_releases SET change_note = 'x' WHERE id = '${first.releaseId}'`,
  ])
    await assert.rejects(world.all('DB', sql), /cannot change/);
  // A lesson taken out while others wait for it.
  shop.good(await courses.removeItem(a, await shop.rev(id)));
  assert.deepEqual(await stops(), ['waits-for-missing']);
  assert.equal(
    why(await publish({ changeNote: 'x'.repeat(501) })),
    'bad-value'
  );
});

test('selling states: closed, ending, ended, taken down, removed', async () => {
  const { courses } = shop;
  world.at(day(0));
  const { id, all } = await shop.course(['a']);
  const to = async (
    ...state: Parameters<typeof courses.setState> extends [
      string,
      ...infer Rest,
    ]
      ? Rest
      : never
  ) => why(await courses.setState(id, ...state));
  const state = async () => (await courses.course(id))?.state;
  assert.equal(await to('closed_to_new'), 'ok');
  shop.good(
    await courses.saveItem((await courses.outline(id))[0].id, { title: 'b' }, 0)
  );
  await shop.publish(id);
  assert.equal(
    await state(),
    'closed_to_new',
    'publishing sells nothing again'
  );
  assert.equal(await to('ending', '2027-01-03'), 'bad-value');
  assert.equal(await to('ending', null), 'bad-value');
  assert.equal(await to('ending', '2027-01-04'), 'ok');
  assert.equal((await courses.course(id))?.endsOn, '2027-01-04');
  assert.equal(await to('published'), 'ok');
  assert.equal((await courses.course(id))?.endsOn, null);

  assert.equal(await takeDownCourse(world.env.DB, id, true), 'taken_down');
  assert.equal(await to('published'), 'taken-down');
  shop.good(await courses.saveDetails(id, { summary: 'Changed' }));
  assert.equal(
    why(await courses.publish(id, { by: 'u', draftRev: await shop.rev(id) })),
    'taken-down'
  );
  assert.equal(await takeDownCourse(world.env.DB, id, false), 'closed_to_new');
  assert.equal(await takeDownCourse(world.env.DB, id, false), 'closed_to_new');
  assert.equal(await takeDownCourse(world.env.DB, 'nowhere', true), null);

  const draft = await courses.create(NEW_COURSE, 'u');
  assert.ok(draft.ok);
  assert.equal(
    why(await courses.setState(draft.course.id, 'ended')),
    'not-published'
  );

  const { learners } = shop;
  const { accessId, grant, learnerId } = await shop.buy(
    { id, runId: (await shop.sales.runs(id))[0].id },
    all
  );
  assert.equal(accessId.length, 20);
  const remove = async () => why(await courses.remove(id, learners.anyoneIn));
  assert.equal(await remove(), 'has-people');
  await learners.writeGrant(
    { ...grant, revoked: 'refund', readAt: day(1) },
    learnerId
  );
  assert.equal(await to('published'), 'ok');
  shop.good(await shop.sales.setOfferState(all, 'on_sale'));
  const price = shop.good(await shop.sales.addPrice(all, { kind: 'free' })).id;
  shop.good(
    await shop.sales.linkPrice(price, { itemId: 'i', variantId: 'v-removed' })
  );
  shop.good(await shop.sales.setPriceState(price, 'on_sale'));
  assert.equal(await remove(), 'on-sale');
  shop.good(await shop.sales.setOfferState(all, 'closed'));
  assert.equal(
    (await shop.sales.price(price))?.state,
    'closed',
    'closed with its tier'
  );
  assert.equal(await remove(), 'ok');
  assert.equal(await courses.course(id), null);
  assert.equal(await remove(), 'gone');
  assert.equal((await shop.reader.live(id))?.course.deletedAt, world.now());
});

test('tiers: what must be said before one is sold', async () => {
  const { courses, sales } = shop;
  world.at(day(0));
  const { id, items } = await shop.course(['a', 'b']);
  const made = await sales.addOffer(id, { name: 'Bare' });
  assert.ok(made.ok);
  const sell = async (offer: string) =>
    why(await sales.setOfferState(offer, 'on_sale'));
  assert.equal(await sell(made.id), 'access-missing');
  const save = async (
    changes: Parameters<typeof sales.saveOffer>[1],
    ...more: ['keep' | 'take'] | []
  ) => {
    const now = (await sales.offer(made.id))!;
    return sales.saveOffer(made.id, changes, now.termsRev, ...more);
  };
  shop.good(await save({ terms: { ...TERMS, refund: [] } }));
  assert.equal(await sell(made.id), 'refund-missing');
  shop.good(await save({ terms: TERMS }));
  assert.equal(await sell(made.id), 'ok');
  assert.equal(
    why(await save({ terms: { ...TERMS, access: null } })),
    'access-missing'
  );
  assert.equal(
    why(await sales.saveOffer(made.id, { name: 'x' }, 1)),
    'changed'
  );
  assert.equal((await sales.offer(made.id))?.termsRev, 3);

  // On sale, a tier that loses a lesson asks what happens to its buyers.
  const less = {
    t: 'only' as const,
    items: [items.a],
    schedule: 'follow' as const,
  };
  const asked = await save({ opens: less });
  assert.ok(!asked.ok && asked.reason === 'tier-loses');
  assert.deepEqual(asked.losses, [{ offer: made.id, items: [items.b] }]);
  shop.good(await save({ opens: less }, 'keep'));
  assert.deepEqual((await sales.offer(made.id))?.oldBuyers, [
    { item: items.b, bought_before: day(0) },
  ]);
  const nothing = await save(
    { opens: { ...less, items: ['not-there'] } },
    'take'
  );
  assert.ok(!nothing.ok && nothing.reason === 'not-ready');
  assert.deepEqual(
    nothing.stops.map((one) => one.code),
    ['tier-opens-nothing']
  );
  shop.good(
    await courses.saveItem(
      items.b,
      { rules: { availability: [{ t: 'after_item', item: items.a }] } },
      0
    )
  );
  shop.good(
    await sales.addOffer(id, {
      name: 'Only b',
      opens: { ...less, items: [items.b] },
      terms: TERMS,
    })
  );
  const stopped = await courses.publish(id, {
    by: 'u',
    draftRev: await shop.rev(id),
  });
  assert.ok(!stopped.ok && stopped.reason === 'not-ready');
  assert.deepEqual(
    stopped.stops.map((one) => one.code),
    ['waits-outside-tier']
  );

  assert.equal(why(await sales.addOffer(id, { name: ' ' })), 'bad-value');
  assert.equal(
    why(await sales.addOffer(id, { name: 'x', places: 0 })),
    'bad-value'
  );
  assert.equal(
    why(await sales.addOffer(id, { name: 'x', teachingKind: 'magic' })),
    'bad-value'
  );
  const draft = await courses.create(NEW_COURSE, 'u');
  assert.ok(draft.ok);
  const early = await sales.addOffer(draft.course.id, {
    name: 'Early',
    terms: TERMS,
  });
  assert.ok(early.ok);
  assert.equal(await sell(early.id), 'not-published');
  const order = (await sales.offers(id)).map((one) => one.id);
  shop.good(await sales.orderOffers(id, [order[2], order[0]]));
  assert.deepEqual(
    (await sales.offers(id)).map((one) => one.id),
    [order[2], order[0], order[1]]
  );
});

test('prices: tied to one variant, sold only with their tier', async () => {
  const { sales, reader } = shop;
  const { id, all } = await shop.course(['a']);
  for (const [kind, what] of [
    ['fixed_plan', 'not-yet'],
    ['barter', 'unknown-word'],
  ]) {
    const answer = await sales.addPrice(all, { kind: kind as never });
    assert.ok(!answer.ok);
    assert.equal(answer.problems?.[0].what, what);
  }
  const price = shop.good(
    await sales.addPrice(all, {
      kind: 'one_time',
      name: 'Early',
      who: { t: 'by_link_only' },
      access: { t: 'length_from_purchase', n: 1, unit: 'year' },
    })
  ).id;
  const sell = async () => why(await sales.setPriceState(price, 'on_sale'));
  assert.equal(await sell(), 'not-linked');
  const variant = { itemId: 'item-p', variantId: 'variant-p' };
  assert.equal(
    why(await sales.linkPrice(price, { ...variant, itemId: 'a b' })),
    'bad-value'
  );
  assert.equal(why(await sales.linkPrice(price, variant)), 'ok');
  assert.equal(
    why(await sales.linkPrice(price, variant)),
    'ok',
    'again is nothing'
  );
  assert.equal(await sell(), 'offer-not-on-sale');
  assert.deepEqual(await reader.onSale(id), []);
  shop.good(await sales.setOfferState(all, 'on_sale'));
  assert.equal(await sell(), 'ok');
  assert.equal(
    why(await sales.linkPrice(price, { ...variant, variantId: 'other' })),
    'on-sale'
  );
  const [sold] = await reader.onSale(id);
  assert.deepEqual(
    sold.prices.map((one) => [one.id, one.name, one.who.t, one.access]),
    [
      [
        price,
        'Early',
        'by_link_only',
        { t: 'length_from_purchase', n: 1, unit: 'year' },
      ],
    ]
  );
  // Only for owners of another product, as a later app may say: not here.
  await world.all(
    'DB',
    `UPDATE course_prices SET who_json = '{"t":"owns_product"}' WHERE id = ?`,
    price
  );
  assert.deepEqual(await reader.onSale(id), []);
  assert.equal(await sell(), 'bad-value');
  shop.good(await sales.savePrice(price, { who: { t: 'everyone' } }));
  assert.equal((await reader.onSale(id)).length, 1);
  const [bought] = await reader.sold('item-p', 'variant-p');
  assert.deepEqual(
    [bought.price.offerId, bought.price.courseId, bought.sellerId],
    [all, id, shop.sellerId]
  );
  assert.deepEqual(await reader.sold('item-p', 'elsewhere'), []);
  shop.good(await sales.savePrice(price, { access: null, name: null }));
  assert.deepEqual(
    [(await sales.price(price))?.access, (await sales.price(price))?.name],
    [null, null]
  );
  // Closed to new buyers: nothing to buy, whatever its prices say.
  shop.good(await shop.courses.setState(id, 'closed_to_new'));
  assert.deepEqual(await reader.onSale(id), []);
  assert.equal(
    why(await sales.savePlaces((await sales.runs(id))[0].id, 0)),
    'bad-value'
  );
});

test('kinds of certificate', async () => {
  const { sales } = shop;
  const { id } = await shop.course(['a']);
  const logo = await readyFilm(shop);
  const made = shop.good(
    await sales.addCertificate(id, { name: 'Done', design: { logo, hours: 5 } })
  );
  assert.deepEqual(
    await sales
      .certificate(made.id)
      .then((one) => [one?.state, one?.needs, one?.design]),
    ['off', [], { logo, hours: 5 }]
  );
  assert.deepEqual(
    (await shop.media.uses(logo)).map((use) => use.usedBy),
    ['certificate']
  );
  assert.equal(
    why(
      await sales.addCertificate(id, {
        name: 'x',
        design: { logo: 'not-ours' },
      })
    ),
    'bad-value'
  );
  shop.good(await sales.saveCertificate(made.id, { design: {} }, 1));
  assert.equal(
    why(await sales.saveCertificate(made.id, { name: 'x' }, 1)),
    'changed'
  );
  assert.deepEqual(await shop.media.uses(logo), []);
  shop.good(
    await sales.saveCertificate(
      made.id,
      { needs: [{ t: 'named_items', items: ['gone'] }] },
      2
    )
  );
  // From the day it's given out, its logo is on certificates people have.
  shop.good(await sales.saveCertificate(made.id, { design: { logo } }, 3));
  shop.good(await sales.setCertificateState(made.id, 'on'));
  const other = await readyFilm(shop);
  shop.good(
    await sales.saveCertificate(made.id, { design: { logo: other } }, 4)
  );
  shop.good(await sales.saveCertificate(made.id, { design: {} }, 5));
  for (const given of [logo, other])
    assert.equal(why(await shop.media.remove(given)), 'in-use');
  shop.good(await shop.courses.saveDetails(id, { summary: 'x' }));
  const stopped = await shop.courses.publish(id, {
    by: 'u',
    draftRev: await shop.rev(id),
  });
  assert.ok(!stopped.ok && stopped.reason === 'not-ready');
  assert.deepEqual(stopped.stops, [
    { code: 'certificate-names-missing', certificate: made.id, about: 'gone' },
  ]);
});

test('files: kept while anything shows them, then deleted in two steps', async () => {
  const { courses, media } = shop;
  const { mediaJobs } = world;
  world.at(day(0));
  const { id, items } = await shop.course(['a']);
  const shown = await readyFilm(shop);
  shop.good(await courses.saveItem(items.a, { body: film(shown) }, 0));
  assert.equal(why(await media.remove(shown)), 'in-use');
  await shop.publish(id);
  shop.good(await courses.saveItem(items.a, { body: text('No film') }, 1));
  await shop.publish(id);
  // An older version still shows it: people may have seen that one.
  assert.equal(why(await media.remove(shown)), 'in-use');
  assert.deepEqual(
    (await media.uses(shown)).map((use) => [
      use.usedId,
      use.versionId !== null,
    ]),
    [[items.a, true]]
  );

  const loose = await readyFilm(shop);
  const track = shop.good(
    await media.saveTrack(loose, {
      kind: 'captions',
      language: 'en',
      source: 'automatic',
      storeKey: 'k1',
    })
  );
  const better = shop.good(
    await media.saveTrack(loose, {
      kind: 'captions',
      language: 'en',
      source: 'edited',
      storeKey: 'k2',
    })
  );
  assert.deepEqual([track.oldKey, better.oldKey], [null, 'k1']);
  shop.good(await media.checkTrack(loose, better.id, 'user-1'));
  assert.deepEqual(
    (await media.tracks(loose)).map((one) => [one.storeKey, one.checkedBy]),
    [['k2', 'user-1']]
  );
  await mediaJobs.noteUnused();
  assert.equal(await mediaJobs.removeUnused(day(-1)), 0, 'too new');
  world.at(day(2));
  const newer = await readyFilm(shop);
  await mediaJobs.noteUnused();
  assert.ok((await mediaJobs.removeUnused(day(1))) >= 1);
  assert.equal(await media.get(loose), null);
  assert.ok(await media.get(newer));
  assert.ok(await media.get(shown));
  assert.equal(await mediaJobs.update(loose, { state: 'ready' }), false);
  const gone = (await mediaJobs.toDelete()).find((one) => one.id === loose);
  assert.deepEqual(gone?.trackKeys, ['k2']);
  await mediaJobs.forget([loose, shown]);
  assert.ok(!(await mediaJobs.toDelete()).some((one) => one.id === loose));
  assert.ok(await media.get(shown), 'never one that was not marked');
  assert.ok((await media.stored()).seconds >= 1200);
});

test('a new seller of the page never sees the last one’s courses', async () => {
  const page = await world.shop();
  const { id, all } = await page.course(['a']);
  shop.good(await page.sales.setOfferState(all, 'on_sale'));
  const price = page.good(await page.sales.addPrice(all, { kind: 'free' })).id;
  page.good(
    await page.sales.linkPrice(price, { itemId: 'i', variantId: 'v-handed' })
  );
  page.good(await page.sales.setPriceState(price, 'on_sale'));
  // Someone who sells elsewhere can't take the page, and nothing changes.
  assert.equal(
    await setSeller(world.env.DB, page.siteId, shop.sellerId),
    false
  );
  assert.equal((await page.courses.course(id))?.state, 'published');

  assert.ok(await setSeller(world.env.DB, page.siteId, 'seller-next'));
  assert.equal(await page.courses.course(id), null);
  assert.deepEqual(await page.courses.list(), []);
  const live = (await page.reader.live(id))!;
  assert.deepEqual(
    [live.course.sellerId, live.course.state],
    [page.sellerId, 'closed_to_new']
  );
  assert.deepEqual(await page.reader.onSale(id), []);
  assert.deepEqual(
    await world.all(
      'DB',
      'SELECT state FROM course_prices WHERE id = ?',
      price
    ),
    [{ state: 'closed' }]
  );
  for (const column of ['seller_id', 'site_id'])
    await assert.rejects(
      world.all(
        'DB',
        `UPDATE courses SET ${column} = 'other' WHERE id = ?`,
        id
      ),
      /never changes its seller/
    );
  // The next one starts with courses of their own, the same name too.
  const next = await page.courses.create({ ...NEW_COURSE }, 'user-2');
  assert.ok(next.ok && next.course.sellerId === 'seller-next');
});

test('the next seller has no use of the last one’s files', async () => {
  const page = await world.shop();
  const old = await readyFilm(page);
  assert.ok(await setSeller(world.env.DB, page.siteId, 'seller-after'));
  assert.equal(await page.media.get(old), null);
  assert.deepEqual(await page.media.list(), []);
  assert.equal(why(await page.media.remove(old)), 'gone');
  const next = await page.courses.create(NEW_COURSE, 'user-2');
  assert.ok(next.ok);
  const { id } = next.course;
  assert.equal(
    why(
      await page.courses.addItem(
        id,
        { kind: 'lesson', title: 'a', body: film(old) },
        0
      )
    ),
    'bad-value'
  );
  assert.equal(
    why(await page.courses.saveDetails(id, { facts: { trailer_media: old } })),
    'bad-value'
  );
  assert.equal(
    why(
      await page.sales.addCertificate(id, { name: 'x', design: { logo: old } })
    ),
    'bad-value'
  );
});

test('a trailer: looked at before it goes live, and kept while a release has it', async () => {
  const { courses, media } = shop;
  const trailer = await readyFilm(shop);
  await world.mediaJobs.update(trailer, { check: 'blocked' });
  const { id } = await shop.course(['a']);
  shop.good(
    await courses.saveDetails(id, { facts: { trailer_media: trailer } })
  );
  const stopped = await courses.checkPublish(id);
  assert.ok(stopped.ok);
  assert.deepEqual(
    stopped.stops.map((one) => [one.code, one.item, one.about]),
    [['file-blocked', undefined, trailer]]
  );
  await world.mediaJobs.update(trailer, { check: 'clear' });
  const { releaseId } = await shop.publish(id);
  shop.good(await courses.saveDetails(id, { facts: {} }));
  assert.equal(why(await media.remove(trailer)), 'in-use');
  assert.deepEqual(
    (await media.uses(trailer)).map((use) => [use.usedBy, use.versionId]),
    [['course', releaseId]]
  );
});

test('a tier that is closed loses no lesson without a question', async () => {
  const { courses, sales } = shop;
  world.at(day(0));
  const { id, items } = await shop.course(['a', 'b']);
  const part = shop.good(
    await courses.addItem(
      id,
      { kind: 'section', title: 'part' },
      await shop.rev(id)
    )
  ).id;
  const move = async (item: string, parent: string | null) =>
    shop.good(await courses.moveItem(item, { parent }, await shop.rev(id)));
  await move(items.b, part);
  await shop.publish(id);
  const tier = (name: string) =>
    shop.offer(id, name, { t: 'only', items: [part], schedule: 'follow' });
  const closed = await tier('Closed');
  shop.good(await sales.setOfferState(closed, 'on_sale'));
  shop.good(await sales.setOfferState(closed, 'closed'));
  // Nobody ever bought this one.
  await tier('Never sold');
  await move(items.b, null);
  await move(items.a, part);
  const asked = await courses.publish(id, {
    by: 'u',
    draftRev: await shop.rev(id),
  });
  assert.ok(!asked.ok && asked.reason === 'tier-loses');
  assert.deepEqual(asked.losses, [{ offer: closed, items: [items.b] }]);
});

/** `db`, on which `act` happens right before the first write with `sql` in it. */
function meanwhile(db: D1Database, sql: string, act: () => Promise<unknown>) {
  let waits = true;
  const first = async () => {
    if (waits) {
      waits = false;
      await act();
    }
  };
  let found = false;
  return {
    prepare(text: string) {
      const statement = db.prepare(text);
      if (!text.includes(sql)) return statement;
      found = true;
      // Of a write on its own; one in a batch is waited for below.
      if (/^UPDATE course_offers/.test(text))
        return {
          bind: (...values: unknown[]) => ({
            run: () => first().then(() => statement.bind(...values).run()),
          }),
        };
      return statement;
    },
    async batch(statements: Parameters<D1Database['batch']>[0]) {
      if (found) await first();
      return db.batch(statements);
    },
  } as unknown as D1Database;
}

test('a tier saved while the course is published: whoever is later reads again', async () => {
  const { sales, workspaceId } = shop;
  world.at(day(0));
  const { id, items } = await shop.course(['a', 'b', 'c', 'd']);
  const { courses } = shop;
  const part = await shop.add(id, { title: 'part', kind: 'section' });
  for (const item of [items.a, items.b])
    shop.good(
      await courses.moveItem(item, { parent: part }, await shop.rev(id))
    );
  await shop.publish(id);
  const tier = await shop.offer(id, 'Most', {
    t: 'only',
    items: [part, items.c, items.d],
    schedule: 'follow',
  });
  shop.good(await sales.setOfferState(tier, 'on_sale'));
  const kept = async () =>
    (await sales.offer(tier))?.oldBuyers.map((one) => one.item);
  const save = async (store: typeof sales, ...opens: string[]) =>
    why(
      await store.saveOffer(
        tier,
        { opens: { t: 'only', items: [part, ...opens], schedule: 'follow' } },
        (await sales.offer(tier))!.termsRev,
        'keep'
      )
    );
  const publish = async (store: typeof courses) =>
    why(
      await store.publish(id, {
        by: 'u',
        draftRev: await shop.rev(id),
        oldBuyers: 'keep',
      })
    );

  // b leaves the section, and as that is published c leaves the tier.
  shop.good(
    await courses.moveItem(items.b, { parent: null }, await shop.rev(id))
  );
  const slowPublish = courseStore(
    meanwhile(world.env.DB, 'INSERT INTO course_releases', async () =>
      assert.equal(await save(sales, items.d), 'ok')
    ),
    { workspaceId }
  );
  assert.equal(await publish(slowPublish), 'changed');
  assert.deepEqual(await kept(), [items.c]);
  // The other way round: the publish comes in as the tier is saved.
  const slowSave = saleStore(
    meanwhile(world.env.DB, 'UPDATE course_offers SET terms_rev', async () =>
      assert.equal(await publish(courses), 'ok')
    ),
    { workspaceId }
  );
  assert.equal(await save(slowSave), 'changed');
  assert.deepEqual(await kept(), [items.c, items.b]);
  assert.equal(await save(sales), 'ok');
  assert.deepEqual(await kept(), [items.c, items.b, items.d]);
});

test('stores of a deleted page answer nothing', async () => {
  const page = await world.shop();
  const { id } = await page.course(['a']);
  await siteStore(world.env.DB, page).deleteSite(page.siteId);
  assert.equal(await page.courses.course(id), null);
  assert.equal(
    await page.media.add({
      kind: 'pdf',
      store: 'r2',
      storeKey: 'x',
      fileName: 'x',
      by: 'u',
    }),
    null
  );
});

test('a word of a later app is shut wherever it stands', async () => {
  const page = await world.shop();
  const { reader, sales } = page;
  const media = await readyFilm(page);
  const course = await page.course(['a']);
  const { id, all } = course;
  page.good(await sales.setOfferState(all, 'on_sale'));
  const price = page.good(await sales.addPrice(all, { kind: 'free' })).id;
  page.good(
    await sales.linkPrice(price, { itemId: 'i', variantId: 'v-later' })
  );
  page.good(await sales.setPriceState(price, 'on_sale'));
  const kind = page.good(await sales.addCertificate(id, { name: 'Done' })).id;
  page.good(await sales.setCertificateState(kind, 'on'));
  const { learnerId } = await page.buy(course, all);
  const { a } = course.items;

  /** What `look` answers while a row says a word nobody here knows. */
  const later = async <T>(
    table: string,
    row: string,
    column: string,
    look: () => Promise<T>
  ): Promise<T> => {
    const [{ was }] = await world.all<{ was: string }>(
      'DB',
      `SELECT ${column} AS was FROM ${table} WHERE id = ?`,
      row
    );
    const write = (value: string) =>
      world.all(
        'DB',
        `UPDATE ${table} SET ${column} = ? WHERE id = ?`,
        value,
        row
      );
    await write('of_a_later_app');
    const answer = await look();
    await write(was);
    return answer;
  };
  const sold = async () => (await reader.onSale(id)).length;
  const given = async () => (await reader.live(id))!.certificates[0].state;
  assert.deepEqual(
    [await sold(), await page.mayOpen(id, learnerId, a), await given()],
    [1, true, 'on']
  );
  assert.ok(mediaReady((await page.media.get(media))!));

  assert.deepEqual(
    await later('courses', id, 'state', async () => [
      await sold(),
      (await page.stands(id, learnerId)).open,
    ]),
    [0, { open: false, why: 'not-published' }]
  );
  assert.equal(await later('course_offers', all, 'state', sold), 0);
  assert.equal(
    await later('course_offers', all, 'state', async () =>
      sales.offer(all).then((one) => one?.state)
    ),
    'closed'
  );
  for (const column of ['kind', 'state'])
    assert.equal(await later('course_prices', price, column, sold), 0, column);
  assert.equal(
    await later('course_certificates', kind, 'state', given),
    'off',
    'nothing is given out'
  );
  for (const column of ['state', 'check_state'])
    assert.equal(
      await later('course_media', media, column, async () =>
        mediaReady((await page.media.get(media))!)
      ),
      false,
      column
    );
});
