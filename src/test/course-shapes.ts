/*
 * Puts a whole course, written short, through the course stores as a creator
 * would, and then learns it as each tier's buyer would
 * (src/lib/courses/shapes.test.ts). Keys stand for ids. Everything given to
 * it in this repository is made up.
 */
import assert from 'node:assert/strict';
import type { NewCourse } from '../lib/courses/content-store.ts';
import { nextOpening } from '../lib/courses/access.ts';
import { newCertificateCode, newId } from '../lib/courses/ids.ts';
import { holds } from '../lib/courses/opens.ts';
import type {
  Availability,
  Block,
  Body,
  CertificateDesign,
  CourseRules,
  FinishRule,
  Include,
  ItemKind,
  ItemRules,
  Opens,
  PriceKind,
  PriceWho,
  Question,
  QuestionKind,
  QuizSettings,
  Terms,
} from '../lib/courses/words.ts';
import {
  type CourseWorld,
  day,
  NEW_COURSE,
  type Shop,
} from './course-world.ts';

export type BlockKind = Exclude<Block['type'], 'unknown'>;

/** Wherever a rule names an item here, it's the item's key. */
export interface Shape {
  /** What this one is there to try. */
  tries: string;
  course?: Partial<Omit<NewCourse, 'rules'>>;
  finish?: FinishRule[];
  names?: string[];
  completion?: CourseRules['completion'];
  items: {
    key: string;
    parent?: string;
    kind?: ItemKind;
    title?: string;
    rules?: Partial<ItemRules>;
    blocks?: BlockKind[];
    questions?: QuestionKind[];
    quiz?: Partial<QuizSettings>;
  }[];
  certificates?: {
    key: string;
    name?: string;
    needs?: FinishRule[];
    design?: CertificateDesign;
  }[];
  tiers: {
    name: string;
    opens?: Partial<Opens>;
    /** A certificate is named by its key. */
    terms: Terms;
    prices?: { kind: PriceKind; who?: PriceWho['t'] }[];
    /** Lessons open at once after buying. Left out: not looked at. */
    first?: string[];
    /** Lessons it never opens. */
    never?: string[];
    /** Certificates earned once everything is done. */
    earns?: string[];
  }[];
}

const question = (type: QuestionKind, n: number): Question => {
  const options = ['a', 'b', 'c'].map((id) => ({ id, text: `Answer ${id}` }));
  const right = {
    one_answer: 'b',
    several_answers: ['a', 'c'],
    true_false: false,
    short_text: ['blue'],
    number: { value: 12, within: 0.5 },
    long_text: undefined,
  }[type];
  return {
    id: `q${n}`,
    type,
    text: `Made-up question ${n}`,
    points: 1,
    ...(type === 'one_answer' || type === 'several_answers' ? { options } : {}),
    ...(right === undefined ? {} : { right }),
  };
};

/** Writes the course, publishes it and puts its tiers on sale. */
export async function loadShape(world: CourseWorld, shop: Shop, shape: Shape) {
  const { good, courses, sales, media } = shop;
  const { id } = good(
    await courses.create(
      { ...NEW_COURSE, title: shape.tries, ...shape.course },
      'user-1'
    )
  ).course;
  const ids: Record<string, string> = {};
  const idOf = (key: string) => {
    assert.ok(ids[key], `${key} comes before what names it`);
    return ids[key];
  };
  const finish = (rules: readonly FinishRule[]) =>
    rules.map((one) =>
      one.t === 'named_items' ? { ...one, items: one.items.map(idOf) } : one
    );
  const waits = (one: Availability): Availability =>
    one.t === 'after_item' || one.t === 'passed_item'
      ? { ...one, item: idOf(one.item) }
      : one;

  const block = async (
    type: BlockKind,
    n: number,
    first: string
  ): Promise<Block> => {
    const at = `b${n}`;
    const file = async () => {
      const kind = type as 'video' | 'audio' | 'pdf' | 'file' | 'picture';
      const film = kind === 'video' || kind === 'audio';
      const made = (await media.add({
        kind,
        store: film ? 'host' : 'r2',
        storeKey: crypto.randomUUID(),
        fileName: `made-up-${n}`,
        by: 'user-1',
      }))!;
      await world.mediaJobs.update(made, {
        state: 'ready',
        check: 'clear',
        ...(film ? { seconds: 300 } : {}),
      });
      return made;
    };
    switch (type) {
      case 'text':
      case 'code_text':
      case 'callout':
        return { id: at, type, text: `Made-up words ${n}.` };
      case 'video':
      case 'audio':
      case 'pdf':
      case 'file':
        return { id: at, type, media: await file() };
      case 'picture':
        return { id: at, type, media: await file(), alt: 'A made-up drawing' };
      case 'embed':
        return { id: at, type, url: 'https://example.com/tool' };
      case 'link':
        return { id: at, type, url: 'https://example.com/', text: 'A page' };
      case 'checklist':
        return { id: at, type, items: [{ id: 'one', text: 'Pencil' }] };
      case 'item_ref':
        return { id: at, type, item: first };
      case 'question':
        return { id: at, type, question: question('one_answer', n) };
    }
  };

  const sections = new Set<string>();
  for (const { key, parent, kind = 'lesson', ...one } of shape.items) {
    const first = Object.values(ids).find((it) => !sections.has(it)) ?? '';
    const body: Body | undefined =
      kind === 'section'
        ? undefined
        : {
            blocks: await Promise.all(
              (one.blocks ?? (kind === 'quiz' ? [] : ['text'])).map((type, n) =>
                block(type, n, first)
              )
            ),
            questions: (
              one.questions ?? (kind === 'quiz' ? ['one_answer'] : [])
            ).map((type, n) => question(type, n)),
            ...(kind === 'quiz'
              ? {
                  quiz: {
                    show_answers: 'after_sending',
                    shuffle: false,
                    ...one.quiz,
                  },
                }
              : {}),
          };
    const made = good(
      await courses.addItem(
        id,
        {
          kind,
          title: one.title ?? key,
          parent: parent === undefined ? null : idOf(parent),
          body,
          rules: {
            ...one.rules,
            ...(one.rules?.availability
              ? { availability: one.rules.availability.map(waits) }
              : {}),
          },
        },
        await shop.rev(id)
      )
    );
    ids[key] = made.id;
    if (kind === 'section') sections.add(made.id);
  }
  good(
    await courses.saveDetails(id, {
      rules: {
        finish: finish(shape.finish ?? [{ t: 'all_required' }]),
        names: shape.names ?? [],
        ...(shape.completion ? { completion: shape.completion } : {}),
      },
    })
  );

  const kinds: Record<string, string> = {};
  for (const one of shape.certificates ?? []) {
    const made = good(
      await sales.addCertificate(id, {
        name: one.name ?? one.key,
        needs: finish(one.needs ?? []),
        design: one.design ?? {},
      })
    );
    kinds[one.key] = made.id;
    good(await sales.setCertificateState(made.id, 'on'));
  }
  const tiers: { id: string; prices: string[] }[] = [];
  for (const tier of shape.tiers) {
    const opens: Opens = {
      t: 'all',
      schedule: 'follow',
      ...tier.opens,
      items: (tier.opens?.items ?? []).map(idOf),
    };
    const terms: Terms = {
      ...tier.terms,
      includes: tier.terms.includes.map((one): Include =>
        one.certificate ? { ...one, certificate: kinds[one.certificate] } : one
      ),
    };
    const made = good(
      await sales.addOffer(id, { name: tier.name, opens, terms })
    );
    const prices = [];
    for (const { kind, who } of tier.prices ?? [{ kind: 'one_time' }])
      prices.push(
        good(
          await sales.addPrice(made.id, { kind, who: { t: who ?? 'everyone' } })
        ).id
      );
    tiers.push({ id: made.id, prices });
  }
  await shop.publish(id);
  for (const tier of tiers) {
    good(await sales.setOfferState(tier.id, 'on_sale'));
    for (const price of tier.prices) {
      good(
        await sales.linkPrice(price, { itemId: `item-${id}`, variantId: price })
      );
      good(await sales.setPriceState(price, 'on_sale'));
    }
  }
  const [run] = await sales.runs(id);
  return { id, runId: run.id, ids, kinds, tiers };
}
export type Loaded = Awaited<ReturnType<typeof loadShape>>;

/**
 * Buys one tier as a new person and does everything in it, moving the
 * world's hand to the next opening each time nothing more is open.
 */
export async function learnTier(
  world: CourseWorld,
  shop: Shop,
  shape: Shape,
  loaded: Loaded,
  n: number
) {
  const { learners, reader } = shop;
  const tier = shape.tiers[n];
  const name = `${shape.tries}, ${tier.name}`;
  const keyOf = Object.fromEntries(
    Object.entries(loaded.ids).map(([key, id]) => [id, key])
  );
  world.at(day(0));
  const price = loaded.tiers[n].prices[0];
  const live = (await reader.live(loaded.id))!;
  const [{ price: sold }] = await reader.sold(`item-${loaded.id}`, price);
  const offer = live.offers.find((one) => one.id === sold.offerId)!;
  assert.equal(offer.id, loaded.tiers[n].id, name);
  const { learnerId, passId, grant } = await shop.buy(loaded, offer.id, {
    opens: offer.opens,
    terms: { ...offer.terms, access: sold.access ?? offer.terms.access },
    timezone: shape.course?.timezone ?? 'UTC',
  });
  const zone = shape.course?.timezone ?? 'UTC';
  await learners.enter(passId, zone);
  const steps = live.release!.outline!.items.filter(
    (one) => one.kind !== 'section'
  );
  const stands = async () => {
    const { inside, open } = await shop.stands(loaded.id, learnerId);
    assert.ok(inside, `${name}: ${JSON.stringify(open)}`);
    return inside;
  };
  /** Open, and in the tier: a free lesson isn't in it for that alone. */
  const openNow = async () => {
    const { itemOpen, lookup } = await stands();
    return steps.filter(
      (one) =>
        itemOpen(one.id).open &&
        lookup.held.some((held) => holds(held, one.id, lookup.places))
    );
  };
  const first = await openNow();
  if (tier.first)
    assert.deepEqual(
      first.map((one) => keyOf[one.id]),
      tier.first,
      name
    );

  const done = new Set<string>();
  const byHand: string[] = [];
  let finishedAfter: number | null = null;
  for (let turns = 0; ; turns++) {
    assert.ok(turns < 3000, `${name}: never ends`);
    const next = (await openNow()).find((one) => !done.has(one.id));
    if (next) {
      await learners.openItem(passId, next.id, next.version!);
      assert.equal(
        await learners.setDone(passId, next.id, {
          how: next.kind === 'quiz' ? 'passed' : 'by_learner',
          versionId: next.version,
          passed: next.kind === 'lesson' ? null : true,
        }),
        true
      );
      done.add(next.id);
      const { finishedNow, standing } = await shop.count(loaded.id, learnerId);
      if (finishedNow) finishedAfter = done.size;
      // What a count says is never less done than before.
      assert.ok(standing.inside!.count.done <= standing.inside!.count.required);
      continue;
    }
    const inside = await stands();
    const later = nextOpening(inside.lookup);
    if (later) {
      assert.ok(
        later.at > world.now(),
        `${name}: a day that came and opened nothing`
      );
      world.at(later.at);
      continue;
    }
    // What the creator opens for each learner by hand.
    const shut = steps.find((one) => {
      const state = inside.itemOpen(one.id);
      return (
        !state.open &&
        state.why === 'waits' &&
        state.for.some((wait) => wait.why === 'by-hand')
      );
    });
    if (!shut) break;
    byHand.push(shut.id);
    await learners.addException(passId, {
      itemId: shut.id,
      opensAt: world.now(),
      by: 'user-1',
    });
  }

  const end = await stands();
  const never = steps
    .filter((one) => !done.has(one.id))
    .map((one) => ({ key: keyOf[one.id], state: end.itemOpen(one.id) }));
  // All it opens did open in the end; the rest isn't in it.
  for (const { key, state } of never)
    assert.ok(
      state.open ? state.how === 'preview' : state.why === 'not-in-tier',
      `${name}: ${key} ${JSON.stringify(state)}`
    );
  if (tier.never)
    assert.deepEqual(
      never.map((one) => one.key),
      tier.never,
      name
    );

  const earned = end.due.map((kind) => kind.id);
  if (tier.earns)
    assert.deepEqual(
      earned.map((id) =>
        Object.keys(loaded.kinds).find((key) => loaded.kinds[key] === id)
      ),
      tier.earns,
      name
    );
  for (const certificateId of earned)
    for (const isNew of [true, false])
      assert.equal(
        (
          await learners.issueCertificate(passId, {
            id: newId(),
            code: newCertificateCode(),
            certificateId,
            releaseId: end.releaseId,
            nameSealed: null,
            snapshot: {
              course: shape.tries,
              seller: 'A made-up page',
              certificate: 'Done',
              language: 'en',
              timezone: zone,
              design: {},
            },
          })
        )?.isNew,
        isNew,
        name
      );
  // Money back: shut whole, and nothing they did is lost.
  await learners.writeGrant(
    { ...grant, revoked: 'refund', readAt: `${world.now().slice(0, 19)}.500Z` },
    learnerId
  );
  const shut = await shop.stands(loaded.id, learnerId);
  assert.deepEqual([shut.open.open, shut.inside], [false, null], name);
  assert.equal((await learners.progress(passId)).size, done.size, name);
  return {
    opened: done.size,
    byHand: byHand.length,
    finishedAfter,
    earned: earned.length,
    steps: steps.length,
  };
}
