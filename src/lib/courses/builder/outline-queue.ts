/*
 * What the outline's screen shows while its changes are on their way
 * (docs/COURSES.md, "The builder"). Each change shows at once and is sent in
 * turn, since each needs the draft's number after the one before. When a
 * teammate was faster, the server answers with the outline as it is now: a
 * change that still makes sense there is sent again, and one that doesn't is
 * dropped and said.
 *
 * New lines have a name of their own until the server gives them theirs;
 * `real` turns one into the other, so a lesson can be named while it's still
 * being added.
 */
import type { DraftItem } from '../content-store.ts';
import {
  insert,
  mayGo,
  moved,
  type Place,
  placeOf,
  without,
} from './outline.ts';

export type OutlineItem = Pick<
  DraftItem,
  'id' | 'parent' | 'kind' | 'title' | 'rules' | 'rev'
>;
export interface Draft {
  items: OutlineItem[];
  /** The course's draftRev. */
  rev: number;
}

export type OutlineAnswer =
  | { ok: true; ids?: string[]; draft?: Draft }
  | { ok: false; reason: 'changed'; draft: Draft }
  | { ok: false; reason: string; message: string };

export interface Change {
  /** Null: it can't be done to this outline (any more). */
  apply: (items: OutlineItem[], real: Real) => OutlineItem[] | null;
  send: (draft: Draft, real: Real) => Promise<OutlineAnswer>;
  /** The new lines' own names, in reading order. */
  made?: string[];
  /** How much the draft's number goes up. */
  steps?: number;
  onDone?: (items: OutlineItem[]) => void;
}
export type Real = (id: string) => string;

export interface QueueView {
  items: OutlineItem[];
  state: 'saved' | 'saving' | 'error';
  message: string | null;
  /** A name that stays the same while a new line gets its id. */
  keyOf: Real;
}
/** What the screen tells the creator beside the list. */
export type Said =
  /** A teammate changed the outline too, and both changes are in. */
  | { t: 'both' }
  /** A teammate's change left this one no place. */
  | { t: 'dropped' }
  | { t: 'refused'; message: string };

const TRIES = 4;

export function outlineQueue({
  draft,
  onView,
  say,
}: {
  draft: Draft;
  onView: (view: QueueView) => void;
  say: (what: Said) => void;
}) {
  let server = draft;
  let queue: Change[] = [];
  let running: Promise<void> | null = null;
  let failed: string | null = null;
  const names = new Map<string, string>();
  const keys = new Map<string, string>();
  const real: Real = (id) => names.get(id) ?? id;
  const keyOf: Real = (id) => keys.get(id) ?? id;

  const shown = () =>
    queue.reduce((items, one) => one.apply(items, real) ?? items, server.items);
  const view = (): QueueView => ({
    items: shown(),
    state: failed !== null ? 'error' : queue.length ? 'saving' : 'saved',
    message: failed,
    keyOf,
  });
  const show = () => onView(view());

  async function one(change: Change): Promise<'done' | 'dropped' | 'failed'> {
    let both = false;
    for (let n = 0; n < TRIES; n++) {
      const after = change.apply(server.items, real);
      if (!after) {
        say({ t: 'dropped' });
        return 'dropped';
      }
      const answer = await change
        .send(server, real)
        .catch((): OutlineAnswer => ({
          ok: false,
          reason: 'try-again',
          message: '',
        }));
      if (answer.ok) {
        change.made?.forEach((made, i) => {
          const id = answer.ids?.[i];
          if (!id) return;
          names.set(made, id);
          keys.set(id, made);
        });
        server = answer.draft ?? {
          items: after.map((item) =>
            names.has(item.id) || names.has(item.parent ?? '')
              ? {
                  ...item,
                  id: real(item.id),
                  parent: item.parent && real(item.parent),
                }
              : item
          ),
          rev: server.rev + (change.steps ?? 1),
        };
        change.onDone?.(server.items);
        if (both) say({ t: 'both' });
        return 'done';
      }
      if ('draft' in answer) {
        server = answer.draft;
        both = true;
        show();
        continue;
      }
      failed = answer.message;
      if (answer.reason === 'try-again') return 'failed';
      failed = null;
      say({ t: 'refused', message: answer.message });
      return 'dropped';
    }
    say({ t: 'dropped' });
    return 'dropped';
  }

  function run(): Promise<void> {
    if (running) return running;
    failed = null;
    const now = (async () => {
      await Promise.resolve();
      while (queue.length) {
        if ((await one(queue[0])) === 'failed') break;
        queue = queue.slice(1);
        show();
      }
      running = null;
      show();
    })();
    running = now;
    return now;
  }

  return {
    view,
    /** Shows a change and sends it in its turn; false when it can't be. */
    add(change: Change): boolean {
      if (!change.apply(shown(), real)) return false;
      queue = [...queue, change];
      show();
      if (failed === null) void run();
      return true;
    },
    /** After the server didn't answer: the same changes, once more. */
    again: () => run(),
    /** All that waits is sent. */
    flush: () => (queue.length ? run() : Promise.resolve()),
    /** Read again by itself: taken when nothing waits. */
    fresh(next: Draft) {
      if (queue.length || running) return;
      server = next;
      show();
    },
    rev: () => server.rev,
    waiting: () => queue.length > 0,
    real,
    keyOf,
  };
}
export type OutlineQueue = ReturnType<typeof outlineQueue>;

/* --------------------------------------------------- the changes */

type Send<Input extends unknown[]> = (
  ...input: [...Input, rev: number]
) => Promise<OutlineAnswer>;

const real = (place: Place, id: Real): Place => ({
  parent: place.parent && id(place.parent),
  after: place.after && id(place.after),
});

export const moveChange = (
  id: string,
  to: Place,
  send: Send<[string, Place]>
): Change => ({
  apply: (items, at) =>
    mayGo(items, at(id), real(to, at))
      ? moved(items, at(id), real(to, at))
      : null,
  send: (draft, at) => send(at(id), real(to, at), draft.rev),
});

export const addChange = (
  more: OutlineItem[],
  to: Place,
  send: Send<[Place]>
): Change => ({
  made: more.map((one) => one.id),
  apply: (items, at) => {
    const place = real(to, at);
    const has = (id: string | null) =>
      id === null || items.some((one) => one.id === id);
    // Its brother moved away: it goes last where it was meant to be.
    if (!has(place.parent)) return null;
    const after = items.find((one) => one.id === place.after);
    return insert(
      items,
      more,
      place.after === null || after?.parent === place.parent
        ? place
        : {
            parent: place.parent,
            after:
              items.filter((one) => one.parent === place.parent).at(-1)?.id ??
              null,
          }
    );
  },
  send: (draft, at) => send(real(to, at), draft.rev),
});

export const removeChange = (id: string, send: Send<[string]>): Change => ({
  apply: (items, at) =>
    items.some((one) => one.id === at(id)) ? without(items, at(id)) : null,
  send: (draft, at) => send(at(id), draft.rev),
});

/** A name or the rules of one. Given up when a teammate changed the same. */
export function editChange(
  id: string,
  changes: Partial<Pick<OutlineItem, 'title' | 'rules'>>,
  was: OutlineItem,
  send: (
    id: string,
    changes: Partial<Pick<OutlineItem, 'title' | 'rules'>>,
    rev: number
  ) => Promise<OutlineAnswer>
): Change {
  const same = (one: OutlineItem) =>
    (Object.keys(changes) as ('title' | 'rules')[]).every(
      (name) =>
        JSON.stringify(one[name]) === JSON.stringify(was[name]) ||
        JSON.stringify(one[name]) === JSON.stringify(changes[name])
    );
  return {
    apply: (items, at) => {
      const mine = items.find((one) => one.id === at(id));
      return mine && same(mine)
        ? items.map((one) =>
            one === mine ? { ...one, ...changes, rev: one.rev + 1 } : one
          )
        : null;
    },
    send: (draft, at) =>
      send(
        at(id),
        changes,
        draft.items.find((one) => one.id === at(id))?.rev ?? 0
      ),
  };
}

/** The rules of many at once. */
export const rulesChange = (
  rules: Record<string, OutlineItem['rules']>,
  send: (
    rules: Record<string, OutlineItem['rules']>,
    rev: number
  ) => Promise<OutlineAnswer>
): Change => ({
  apply: (items) => {
    const ids = new Set(items.map((one) => one.id));
    return Object.keys(rules).every((id) => ids.has(id))
      ? items.map((one) =>
          rules[one.id]
            ? { ...one, rules: rules[one.id], rev: one.rev + 1 }
            : one
        )
      : null;
  },
  send: (draft) => send(rules, draft.rev),
});

/** The step back from a move, for Undo; null when it was not there. */
export const undoMove = (
  items: readonly OutlineItem[],
  id: string
): Place | null => placeOf(items, id);
