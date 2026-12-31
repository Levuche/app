/*
 * Saving while somebody types (docs/COURSES.md, "The builder"): one save at
 * a time, a little after the last key, and what to do when a teammate saved
 * first. No timers of its own to wait for in a test: they are handed in.
 */

const same = (one: unknown, other: unknown) =>
  one === other || JSON.stringify(one) === JSON.stringify(other);

/**
 * Two people's changes to the same thing, field by field: each keeps what
 * only they changed. Fields both changed, differently, are named in `clash`,
 * and hold what the person here wrote.
 */
export function merge3<T extends object>(
  seen: T,
  mine: T,
  theirs: T
): { value: T; clash: (keyof T)[] } {
  const value = { ...theirs };
  const clash: (keyof T)[] = [];
  for (const name of new Set([
    ...Object.keys(seen),
    ...Object.keys(mine),
    ...Object.keys(theirs),
  ]) as Set<keyof T>) {
    if (same(mine[name], seen[name]) || same(mine[name], theirs[name]))
      continue;
    if (!same(theirs[name], seen[name])) clash.push(name);
    if (mine[name] === undefined) delete value[name];
    else value[name] = mine[name];
  }
  return { value, clash };
}

/** What the server had, and the number to send back with the next save. */
export interface Base<T> {
  value: T;
  rev: number;
}
export type SaveAnswer<T> =
  | { ok: true; base: Base<T> }
  /** Somebody else saved first: this is what's there now. */
  | { ok: false; reason: 'changed'; base: Base<T> }
  /** `again`: the same save may work in a moment. */
  | { ok: false; reason: 'no'; message: string; again: boolean };

export interface SaveView<T> {
  value: T;
  /** `clash`: waits for the person to choose. */
  state: 'saved' | 'saving' | 'error' | 'clash';
  message: string | null;
  /** Fields both changed, and what the other one wrote. */
  clash: { names: (keyof T)[]; theirs: T } | null;
}

export interface Timers {
  start(run: () => void, ms: number): unknown;
  stop(timer: unknown): void;
}
const CLOCK: Timers = {
  start: (run, ms) => setTimeout(run, ms),
  stop: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
};

/** After the last key, and between tries when the server didn't answer. */
export const WAIT_MS = 700;
const AGAIN_MS = [2000, 5000, 15_000];

export function autosave<T extends object>({
  base,
  save,
  onView,
  merge = merge3,
  timers = CLOCK,
}: {
  base: Base<T>;
  save: (value: T, base: Base<T>) => Promise<SaveAnswer<T>>;
  onView: (view: SaveView<T>) => void;
  merge?: (seen: T, mine: T, theirs: T) => { value: T; clash: (keyof T)[] };
  timers?: Timers;
}) {
  let had = base;
  let mine = base.value;
  let view: SaveView<T> = {
    value: mine,
    state: 'saved',
    message: null,
    clash: null,
  };
  let timer: unknown = null;
  let running: Promise<void> | null = null;
  let tries = 0;

  const show = (next: Partial<SaveView<T>>) => {
    view = { ...view, value: mine, ...next };
    onView(view);
  };
  const later = (ms: number) => {
    timers.stop(timer);
    timer = timers.start(() => void run(), ms);
  };
  const dirty = () => !same(mine, had.value);

  async function once(): Promise<void> {
    const sent = mine;
    const answer = await save(sent, had).catch((): SaveAnswer<T> => ({
      ok: false,
      reason: 'no',
      message: '',
      again: true,
    }));
    if (answer.ok) {
      had = answer.base;
      // The server tidies what it keeps: spaces at the ends, empty fields.
      if (same(mine, sent)) mine = had.value;
      tries = 0;
      show({ state: dirty() ? 'saving' : 'saved', message: null });
      return;
    }
    if (answer.reason === 'changed') {
      const { value, clash } = merge(had.value, mine, answer.base.value);
      const theirs = answer.base.value;
      had = answer.base;
      mine = value;
      tries += 1;
      show(
        clash.length
          ? { state: 'clash', clash: { names: clash, theirs } }
          : { state: dirty() ? 'saving' : 'saved' }
      );
      return;
    }
    show({ state: 'error', message: answer.message || null });
    if (answer.again && tries < AGAIN_MS.length) later(AGAIN_MS[tries++]);
  }

  /** Saves until nothing is left to save, or it can't go on by itself. */
  function run(): Promise<void> {
    timers.stop(timer);
    if (running) return running;
    const now = (async () => {
      // So `running` is set before this ends, even with nothing to do.
      await Promise.resolve();
      try {
        do {
          if (view.state === 'clash' || !dirty()) return;
          show({ state: 'saving', message: null });
          await once();
        } while (view.state === 'saving' && tries < 10);
      } finally {
        running = null;
      }
    })();
    running = now;
    return now;
  }

  return {
    view: () => view,
    /** What the person here has now. It's saved a little later. */
    change(value: T) {
      mine = value;
      if (view.state === 'clash') return show({});
      if (!dirty()) {
        timers.stop(timer);
        return show(running ? {} : { state: 'saved', message: null });
      }
      tries = 0;
      show({ state: 'saving', message: null });
      later(WAIT_MS);
    },
    /** Now, as before leaving the screen or pressing Publish. */
    flush: run,
    /** Tries again after an error. */
    again() {
      tries = 0;
      return run();
    },
    /** Both changed the same: whose stays. */
    choose(whose: 'mine' | 'theirs') {
      if (!view.clash) return Promise.resolve();
      if (whose === 'theirs') {
        const { names, theirs } = view.clash;
        mine = { ...mine };
        for (const name of names) {
          if (theirs[name] === undefined) delete mine[name];
          else mine[name] = theirs[name];
        }
      }
      show({ state: dirty() ? 'saving' : 'saved', clash: null });
      return run();
    },
    /** What the server has now, read by itself: taken when nothing waits. */
    fresh(next: Base<T>) {
      if (running || dirty() || view.state === 'clash') return;
      had = next;
      mine = next.value;
      show({ state: 'saved', message: null });
    },
    /** Whether leaving now would lose something. */
    waiting: () => dirty() || running !== null,
    stop: () => timers.stop(timer),
  };
}
export type Autosave<T extends object> = ReturnType<typeof autosave<T>>;
