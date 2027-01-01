/*
 * A published course whose lesson has a film, and somebody who bought it,
 * for the tests of the lesson player. Everything here is made up.
 */
import type { Pass } from '../lib/courses/player/pass.ts';
import type { ItemRules } from '../lib/courses/words.ts';
import {
  ALL,
  type CourseWorld,
  NEW_COURSE,
  type Shop,
} from './course-world.ts';

export const SECRET = { COURSE_SECRET_1: 'made-up-secret-made-up-secret-made' };

/** A file that is ready and clean. */
export async function readyFile(
  world: CourseWorld,
  shop: Shop,
  {
    kind = 'video',
    seconds = 600,
  }: { kind?: 'video' | 'audio'; seconds?: number } = {}
): Promise<string> {
  const sound = kind === 'audio';
  const id = (await shop.media.add({
    kind,
    store: sound ? 'r2' : 'mux',
    storeKey: crypto.randomUUID(),
    fileName: sound ? 'made-up.mp3' : 'made-up.mp4',
    mime: sound ? 'audio/mpeg' : null,
    by: 'user-1',
  }))!;
  await world.mediaJobs.update(id, {
    state: 'ready',
    check: 'clear',
    seconds,
    playbackKey: sound ? null : `play${id}`,
  });
  return id;
}

export async function filmLesson(
  world: CourseWorld,
  shop: Shop,
  more: {
    kind?: 'video' | 'audio';
    seconds?: number;
    rules?: ItemRules;
    allowSkip?: boolean;
  } = {}
) {
  const { kind = 'video', rules, allowSkip } = more;
  const media = await readyFile(world, shop, more);
  const { id } = shop.good(
    await shop.courses.create(NEW_COURSE, 'user-1')
  ).course;
  const block =
    kind === 'video'
      ? { id: 'b1', type: kind, media, allow_skip: allowSkip }
      : { id: 'b1', type: kind, media };
  const film = await shop.add(id, {
    title: 'The film',
    body: { blocks: [block], questions: [] },
    rules: rules ?? {
      availability: [],
      required: true,
      preview: false,
      completion: { t: 'watched', percent: 90 },
    },
  });
  const other = await shop.add(id, { title: 'Another lesson' });
  const all = await shop.offer(id, 'Everything', ALL);
  await shop.publish(id);
  const [run] = await shop.sales.runs(id);
  const course = { id, runId: run.id };
  const live = (await shop.reader.live(id))!;
  const version = live.release!.outline!.items.find(
    (one) => one.id === film
  )!.version!;
  const buyer = await shop.buy(course, all);
  const pass = (who: Pass['who']): Pass => ({
    who,
    siteId: shop.siteId,
    course: id,
    item: film,
    version,
    media,
    sound: kind === 'audio',
    title: 'The film',
    next: null,
    accent: '#aa00ff',
    theme: 'auto',
    language: null,
  });
  return {
    course,
    film,
    other,
    all,
    media,
    version,
    buyer,
    pass,
    learner: pass({ t: 'learner', enrolment: buyer.passId }),
  };
}
