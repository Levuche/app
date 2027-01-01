// The outline shows a change at once, sends them in turn, and gets on with a
// teammate's. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addChange,
  type Draft,
  editChange,
  moveChange,
  type OutlineAnswer,
  type OutlineItem,
  outlineQueue,
  removeChange,
  rulesChange,
  type Said,
} from './outline-queue.ts';
import { insert, moved, type Place, without } from './outline.ts';

const RULES = { required: true, preview: false, availability: [] };
const line = (id: string, parent: string | null = null): OutlineItem => ({
  id,
  parent,
  kind: /[A-Z]/.test(id) ? 'section' : 'lesson',
  title: id,
  rules: RULES,
  rev: 0,
});

/** A server as strict as the store: an old number is refused. */
function world(items = [line('A'), line('a', 'A'), line('b')]) {
  let there: Draft = { items, rev: 5 };
  let down = false;
  let made = 0;
  const said: Said[] = [];
  const calls: string[] = [];
  const step = async (
    name: string,
    rev: number,
    next: () => OutlineItem[]
  ): Promise<OutlineAnswer> => {
    calls.push(name);
    if (down) return { ok: false, reason: 'try-again', message: 'Down' };
    if (rev !== there.rev)
      return { ok: false, reason: 'changed', draft: there };
    there = { items: next(), rev: there.rev + 1 };
    return { ok: true };
  };
  const send = {
    move: (id: string, to: Place, rev: number) =>
      step(`move ${id}`, rev, () => moved(there.items, id, to)),
    remove: (id: string, rev: number) =>
      step(`remove ${id}`, rev, () => without(there.items, id)),
    add:
      (titles: string[]) =>
      async (to: Place, rev: number): Promise<OutlineAnswer> => {
        const ids = titles.map(() => `real-${(made += 1)}`);
        const answer = await step(`add ${to.parent}/${to.after}`, rev, () =>
          insert(
            there.items,
            ids.map((id, i) => ({
              ...line(id, to.parent),
              title: titles[i],
              kind:
                titles[i] === 'New'
                  ? ('section' as const)
                  : ('lesson' as const),
            })),
            to
          )
        );
        return answer.ok ? { ok: true, ids } : answer;
      },
    edit: async (
      id: string,
      changes: Partial<OutlineItem>,
      rev: number
    ): Promise<OutlineAnswer> => {
      const mine = there.items.find((one) => one.id === id);
      return step(`edit ${id}`, mine?.rev === rev ? there.rev : -1, () =>
        there.items.map((one) =>
          one.id === id ? { ...one, ...changes, rev: one.rev + 1 } : one
        )
      );
    },
  };
  const queue = outlineQueue({
    draft: there,
    onView: () => {},
    say: (what) => said.push(what),
  });
  return {
    queue,
    send,
    said,
    calls,
    there: () => there,
    teammate: (next: OutlineItem[]) =>
      (there = { items: next, rev: there.rev + 1 }),
    down: (now: boolean) => (down = now),
    shown: () =>
      queue.view().items.map((one) => `${one.parent ?? ''}/${one.title}`),
  };
}

test('changes show at once and go out one after another', async () => {
  const it = world();
  assert.ok(
    it.queue.add(moveChange('b', { parent: 'A', after: 'a' }, it.send.move))
  );
  assert.ok(
    it.queue.add(moveChange('a', { parent: 'A', after: 'b' }, it.send.move))
  );
  assert.deepEqual(it.shown(), ['/A', 'A/b', 'A/a']);
  assert.equal(it.queue.view().state, 'saving');
  assert.deepEqual(it.calls, []);
  await it.queue.flush();
  assert.deepEqual(it.calls, ['move b', 'move a']);
  assert.equal(it.queue.view().state, 'saved');
  assert.equal(it.queue.rev(), 7);
  assert.deepEqual(it.queue.view().items, it.there().items);
  // Not a move at all: nothing is sent.
  assert.equal(
    it.queue.add(moveChange('a', { parent: 'a', after: null }, it.send.move)),
    false
  );
});

test('a new line can be renamed, filled and moved before the server has it', async () => {
  const it = world();
  const section = { ...line('new-S'), kind: 'section' as const, title: 'New' };
  it.queue.add(
    addChange([section], { parent: null, after: 'b' }, it.send.add(['New']))
  );
  it.queue.add(
    addChange(
      [line('new-1', 'new-S')],
      { parent: 'new-S', after: null },
      it.send.add(['new-1'])
    )
  );
  it.queue.add(
    editChange(
      'new-1',
      { title: 'Named' },
      line('new-1', 'new-S'),
      it.send.edit
    )
  );
  assert.deepEqual(it.shown(), ['/A', 'A/a', '/b', '/New', 'new-S/Named']);
  await it.queue.flush();
  assert.deepEqual(
    it.there().items.map((one) => `${one.parent ?? ''}/${one.title}`),
    ['/A', 'A/a', '/b', '/New', 'real-1/Named']
  );
  assert.deepEqual(it.queue.view().items, it.there().items);
  // The row keeps its key, so what is typed in it keeps the cursor.
  assert.equal(it.queue.keyOf('real-2'), 'new-1');
  assert.equal(it.queue.real('new-1'), 'real-2');
});

test('a teammate was faster: both changes are in', async () => {
  const it = world();
  it.teammate(
    insert(it.there().items, [line('c')], { parent: null, after: 'b' })
  );
  it.queue.add(moveChange('b', { parent: 'A', after: 'a' }, it.send.move));
  await it.queue.flush();
  assert.deepEqual(it.shown(), ['/A', 'A/a', 'A/b', '/c']);
  assert.deepEqual(it.calls, ['move b', 'move b']);
  assert.deepEqual(it.said, [{ t: 'both' }]);
});

test('a teammate took the section away: said, and nothing is lost', async () => {
  const it = world();
  it.teammate(without(it.there().items, 'A'));
  it.queue.add(moveChange('b', { parent: 'A', after: 'a' }, it.send.move));
  it.queue.add(removeChange('b', it.send.remove));
  await it.queue.flush();
  assert.deepEqual(it.said, [{ t: 'dropped' }]);
  assert.deepEqual(it.shown(), []);
});

test('the same name changed by two: the first stays', async () => {
  const it = world();
  it.teammate(
    it
      .there()
      .items.map((one) =>
        one.id === 'b' ? { ...one, title: 'theirs', rev: 1 } : one
      )
  );
  it.queue.add(editChange('b', { title: 'mine' }, line('b'), it.send.edit));
  await it.queue.flush();
  assert.deepEqual(it.said, [{ t: 'dropped' }]);
  assert.ok(it.shown().includes('/theirs'));
  // They wrote in the lesson: the name can still be changed.
  const other = world();
  other.teammate(
    other
      .there()
      .items.map((one) => (one.id === 'b' ? { ...one, rev: 1 } : one))
  );
  other.queue.add(
    editChange('b', { title: 'mine' }, line('b'), other.send.edit)
  );
  await other.queue.flush();
  assert.ok(other.shown().includes('/mine'));
});

test('no answer: what waits stays on the screen and goes out later, once', async () => {
  const it = world();
  it.down(true);
  it.queue.add(removeChange('a', it.send.remove));
  await it.queue.flush();
  assert.equal(it.queue.view().state, 'error');
  assert.equal(it.queue.view().message, 'Down');
  assert.deepEqual(it.shown(), ['/A', '/b']);
  // More can be done meanwhile, and waits too.
  it.queue.add(moveChange('b', { parent: 'A', after: null }, it.send.move));
  assert.equal(it.calls.length, 1);
  assert.equal(it.queue.waiting(), true);
  it.down(false);
  await it.queue.again();
  assert.equal(it.queue.view().state, 'saved');
  assert.deepEqual(it.there().items, it.queue.view().items);
  assert.deepEqual(it.calls, ['remove a', 'remove a', 'move b']);
});

test('a refusal is said, and the list is as the server has it', async () => {
  const it = world();
  it.queue.add(
    moveChange('b', { parent: 'A', after: 'a' }, async () => ({
      ok: false,
      reason: 'not-allowed',
      message: 'Only editors',
    }))
  );
  await it.queue.flush();
  assert.deepEqual(it.said, [{ t: 'refused', message: 'Only editors' }]);
  assert.deepEqual(it.shown(), ['/A', 'A/a', '/b']);
});

test('rules of many, and a newer list only when nothing waits', async () => {
  const it = world();
  const free = { ...RULES, preview: true };
  const send = async (
    rules: Record<string, OutlineItem['rules']>,
    rev: number
  ): Promise<OutlineAnswer> => {
    assert.deepEqual(Object.keys(rules), ['a', 'b']);
    assert.equal(rev, 5);
    return { ok: true };
  };
  it.queue.add(rulesChange({ a: free, b: free }, send));
  it.queue.fresh({ items: [], rev: 99 });
  await it.queue.flush();
  assert.deepEqual(
    it.queue.view().items.map((one) => one.rules.preview),
    [false, true, true]
  );
  assert.equal(it.queue.add(rulesChange({ gone: free }, send)), false);
  it.queue.fresh({ items: [line('z')], rev: 99 });
  assert.deepEqual(it.shown(), ['/z']);
});
