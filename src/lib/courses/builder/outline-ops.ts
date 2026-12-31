/*
 * All a creator can do to an outline, each with its step back (docs/COURSES.md,
 * "The builder"): over the queue that shows and sends the changes. No React:
 * a screen makes one of these and draws what it says.
 */
import { COURSE_WORDS } from '../../courses-copy.ts';
import type { NewTree } from '../content-store.ts';
import { placesOf } from '../opens.ts';
import type { ItemRules } from '../words.ts';
import { insert, type Place, placeOf } from './outline.ts';
import {
  addChange,
  type Draft,
  editChange,
  moveChange,
  type OutlineAnswer,
  type OutlineItem,
  outlineQueue,
  type QueueView,
  removeChange,
  rulesChange,
} from './outline-queue.ts';

const WORDS = COURSE_WORDS.outline;
export const UNDO_MAX = 30;

export const NEW_RULES: ItemRules = {
  required: true,
  preview: false,
  availability: [],
};

type Edit = { title?: string; rules?: ItemRules };

/** The server's side, already held to one page and one course. */
export interface OutlineServer {
  add: (
    trees: readonly NewTree[],
    to: Place,
    rev: number
  ) => Promise<OutlineAnswer>;
  copy: (
    id: string,
    title: string,
    rev: number
  ) => Promise<OutlineAnswer & { id?: string }>;
  edit: (id: string, changes: Edit, rev: number) => Promise<OutlineAnswer>;
  move: (id: string, to: Place, rev: number) => Promise<OutlineAnswer>;
  remove: (id: string, rev: number) => Promise<OutlineAnswer>;
  putBack: (
    id: string,
    to: Place | null,
    rev: number
  ) => Promise<OutlineAnswer>;
  rules: (
    rules: Record<string, ItemRules>,
    rev: number
  ) => Promise<OutlineAnswer>;
}

/** Something to tell the creator, with a way to take it back. */
export type Tell = (
  words: string,
  how?: { bad?: boolean; detail?: string; putBack?: () => void }
) => void;

interface Undo {
  /** What it was about, by name. */
  words: string;
  run: () => boolean;
}

let made = 0;
const newName = () => `new-${Date.now().toString(36)}-${(made += 1)}`;

/** Lines for a tree that is being added, before the server names them. */
function linesFor(
  trees: readonly NewTree[],
  parent: string | null
): OutlineItem[] {
  return trees.flatMap((one) => {
    const line: OutlineItem = {
      id: newName(),
      parent,
      kind: one.kind,
      title: one.title,
      rules: { ...NEW_RULES, ...one.rules },
      rev: 0,
    };
    return [line, ...linesFor(one.inside ?? [], line.id)];
  });
}

export function outlineOps({
  draft,
  server,
  onView,
  onUndos,
  tell,
}: {
  draft: Draft;
  server: OutlineServer;
  onView: (view: QueueView) => void;
  /** What Undo would take back next, or null. */
  onUndos: (last: string | null) => void;
  tell: Tell;
}) {
  let undos: Undo[] = [];
  const setUndos = (next: Undo[]) => {
    undos = next;
    onUndos(undos.at(-1)?.words ?? null);
  };
  const remember = (undo: Undo) => setUndos([...undos, undo].slice(-UNDO_MAX));

  const queue = outlineQueue({
    draft,
    onView,
    say: (what) => {
      if (what.t === 'refused') tell(what.message, { bad: true });
      else tell(WORDS[what.t], { bad: what.t === 'dropped' });
      // What was undone next may hang on the change that wasn't made.
      if (what.t !== 'both') setUndos([]);
    },
  });
  const now = () => queue.view().items;
  const find = (id: string) => now().find((one) => one.id === queue.real(id));

  function move(id: string, to: Place, undo = true): boolean {
    const mine = find(id);
    const was = mine && placeOf(now(), mine.id);
    if (!mine || !was || !queue.add(moveChange(id, to, server.move)))
      return false;
    if (undo) remember({ words: mine.title, run: () => move(id, was, false) });
    return true;
  }

  function edit(id: string, changes: Edit, undo = true): boolean {
    const mine = find(id);
    if (!mine) return false;
    const names = Object.keys(changes) as (keyof Edit)[];
    if (
      names.every(
        (name) => JSON.stringify(changes[name]) === JSON.stringify(mine[name])
      ) ||
      !queue.add(editChange(id, changes, mine, server.edit))
    )
      return false;
    if (undo) {
      const back: Edit = {};
      if (changes.title !== undefined) back.title = mine.title;
      if (changes.rules !== undefined) back.rules = mine.rules;
      remember({ words: mine.title, run: () => edit(id, back, false) });
    }
    return true;
  }

  function saveRules(rules: Record<string, ItemRules>, undo = true): boolean {
    const was = Object.fromEntries(
      now()
        .filter((one) => rules[one.id])
        .map((one) => [one.id, one.rules])
    );
    if (!queue.add(rulesChange(rules, server.rules))) return false;
    if (undo)
      remember({
        words: COURSE_WORDS.schedule.title,
        run: () => saveRules(was, false),
      });
    return true;
  }

  /** `gone`: what it was, where it's still known, to show it back at once. */
  function putBack(
    id: string,
    to: Place | null,
    gone: OutlineItem[] = []
  ): boolean {
    return queue.add({
      apply: (items) => {
        const has = (one: string | null, parent?: string | null) =>
          one === null ||
          items.some(
            (item) =>
              item.id === one &&
              (parent === undefined || item.parent === parent)
          );
        return to && gone.length && has(to.parent) && has(to.after, to.parent)
          ? insert(items, gone, to)
          : items;
      },
      send: (at, real) => server.putBack(real(id), to, at.rev),
    });
  }

  function remove(id: string, undo = true): boolean {
    const items = now();
    const mine = find(id);
    if (!mine) return false;
    const was = placeOf(items, mine.id)!;
    const gone = [mine, ...placesOf(items).under(mine.id)];
    if (!queue.add(removeChange(id, server.remove))) return false;
    if (!undo) return true;
    const real = (one: string | null) => one && queue.real(one);
    const step: Undo = {
      words: mine.title,
      run: () =>
        putBack(
          id,
          { parent: real(was.parent), after: real(was.after) },
          gone.map((one) => ({
            ...one,
            id: queue.real(one.id),
            parent: real(one.parent),
          }))
        ),
    };
    remember(step);
    tell(WORDS.removed(mine.title), {
      detail: WORDS.removedDetail,
      putBack: () => {
        if (!undos.includes(step)) return;
        setUndos(undos.filter((one) => one !== step));
        step.run();
      },
    });
    return true;
  }

  /**
   * Adds lines and answers the names they have for now; `onDone` gets the
   * ids they got, in the same order, once the server has them.
   */
  function add(
    trees: readonly NewTree[],
    to: Place,
    onDone?: (ids: string[]) => void
  ): string[] | null {
    const lines = linesFor(trees, to.parent);
    const names = lines.map((one) => one.id);
    const added = queue.add({
      ...addChange(lines, to, (place, rev) => server.add(trees, place, rev)),
      onDone: () => onDone?.(names.map(queue.real)),
    });
    if (!added) return null;
    const tops = lines.filter((one) => one.parent === to.parent);
    remember({
      words: tops.map((one) => one.title).join(', '),
      run: () =>
        tops.map((one) => remove(one.id, false)).some((worked) => worked),
    });
    return names;
  }

  function copy(id: string, onDone: (id: string) => void): boolean {
    const mine = find(id);
    if (!mine) return false;
    let copied = '';
    return queue.add({
      // Its new lines come with the server's answer.
      apply: (items) =>
        items.some((one) => one.id === queue.real(id)) ? items : null,
      send: async (at, real) => {
        const answer = await server.copy(
          real(id),
          WORDS.copyOf(mine.title).slice(0, 150),
          at.rev
        );
        copied = answer.id ?? '';
        return answer;
      },
      onDone: () => {
        const made = copied;
        if (!made) return;
        remember({ words: mine.title, run: () => remove(made, false) });
        onDone(made);
      },
    });
  }

  return {
    move,
    edit,
    saveRules,
    putBack,
    remove,
    add,
    copy,
    /** Takes the last one back; false when it can't be any more. */
    undo(): boolean {
      const last = undos.at(-1);
      if (!last) return false;
      setUndos(undos.slice(0, -1));
      const worked = last.run();
      if (!worked) tell(WORDS.cantUndo, { bad: true });
      return worked;
    },
    again: queue.again,
    flush: queue.flush,
    fresh: queue.fresh,
    waiting: queue.waiting,
    rev: queue.rev,
    keyOf: queue.keyOf,
    items: now,
  };
}
export type OutlineOps = ReturnType<typeof outlineOps>;
