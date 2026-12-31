// Typing is saved once, in order, and a teammate's change isn't lost. Run
// with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  autosave,
  type Base,
  merge3,
  type SaveAnswer,
  type SaveView,
} from './autosave.ts';

type Facts = { a?: string; b?: string };

/** A server that keeps one thing, and timers a test runs by hand. */
function world(first: Facts = { a: '1', b: '1' }) {
  let there: Base<Facts> = { value: first, rev: 0 };
  const sent: Facts[] = [];
  const views: SaveView<Facts>[] = [];
  const answers: SaveAnswer<Facts>[] = [];
  let next: (() => void) | null = null;
  const saver = autosave<Facts>({
    base: there,
    save: async (value, base) => {
      sent.push(value);
      const said = answers.shift();
      if (said) return said;
      if (base.rev !== there.rev)
        return { ok: false, reason: 'changed', base: there };
      there = { value, rev: there.rev + 1 };
      return { ok: true, base: there };
    },
    onView: (view) => views.push(view),
    timers: {
      start: (run) => (next = run),
      stop: () => (next = null),
    },
  });
  return {
    saver,
    sent,
    views,
    answers,
    there: () => there,
    teammate: (value: Facts) => (there = { value, rev: there.rev + 1 }),
    /** The time after the last key is over. */
    async tick() {
      next?.();
      await saver.flush();
    },
    waits: () => next !== null,
  };
}

test('each keeps what only they changed', () => {
  assert.deepEqual(
    merge3<Facts>({ a: '1', b: '1' }, { a: '2', b: '1' }, { a: '1' }),
    { value: { a: '2' }, clash: [] }
  );
  assert.deepEqual(merge3<Facts>({ a: '1' }, {}, { a: '1', b: '3' }), {
    value: { b: '3' },
    clash: [],
  });
  assert.deepEqual(merge3<Facts>({ a: '1' }, { a: '2' }, { a: '3' }), {
    value: { a: '2' },
    clash: ['a'],
  });
  assert.deepEqual(merge3<Facts>({ a: '1' }, { a: '2' }, { a: '2' }).clash, []);
});

test('many keys are one save, and what was typed meanwhile is the next', async () => {
  const it = world();
  it.saver.change({ a: 'x', b: '1' });
  it.saver.change({ a: 'xy', b: '1' });
  assert.equal(it.saver.view().state, 'saving');
  assert.equal(it.saver.waiting(), true);
  await it.tick();
  assert.deepEqual(it.sent, [{ a: 'xy', b: '1' }]);
  assert.equal(it.saver.view().state, 'saved');
  assert.equal(it.saver.waiting(), false);
  // Back to what was saved: nothing to send.
  it.saver.change({ a: 'z', b: '1' });
  it.saver.change({ a: 'xy', b: '1' });
  await it.tick();
  assert.equal(it.sent.length, 1);
  assert.equal(it.saver.view().state, 'saved');
});

test('a teammate’s other field stays, and mine is saved over the newer one', async () => {
  const it = world();
  it.teammate({ a: '1', b: 'theirs' });
  it.saver.change({ a: 'mine', b: '1' });
  await it.tick();
  assert.deepEqual(it.there().value, { a: 'mine', b: 'theirs' });
  assert.deepEqual(it.saver.view().value, { a: 'mine', b: 'theirs' });
  assert.equal(it.saver.view().state, 'saved');
});

test('the same field changed by two waits for a choice', async () => {
  for (const [whose, kept] of [
    ['mine', 'mine'],
    ['theirs', 'theirs'],
  ] as const) {
    const it = world();
    it.teammate({ a: 'theirs', b: '2' });
    it.saver.change({ a: 'mine', b: '1' });
    await it.tick();
    const { state, clash, value } = it.saver.view();
    assert.equal(state, 'clash');
    assert.deepEqual(clash, {
      names: ['a'],
      theirs: { a: 'theirs', b: '2' },
    });
    assert.equal(value.a, 'mine');
    // Nothing goes over theirs by itself, whatever is typed.
    it.saver.change({ a: 'mine', b: '2' });
    await it.tick();
    assert.equal(it.there().value.a, 'theirs');
    await it.saver.choose(whose);
    assert.deepEqual(it.there().value, { a: kept, b: '2' });
    assert.equal(it.saver.view().state, 'saved');
  }
});

test('a server that doesn’t answer is asked again, and nothing typed is lost', async () => {
  const it = world();
  it.answers.push({ ok: false, reason: 'no', message: 'Down', again: true });
  it.saver.change({ a: 'x', b: '1' });
  await it.tick();
  assert.equal(it.saver.view().state, 'error');
  assert.equal(it.saver.view().message, 'Down');
  assert.equal(it.saver.waiting(), true);
  assert.equal(it.waits(), true);
  await it.tick();
  assert.equal(it.saver.view().state, 'saved');
  assert.equal(it.there().value.a, 'x');
});

test('a refusal says why and isn’t sent again by itself', async () => {
  const it = world();
  it.answers.push({
    ok: false,
    reason: 'no',
    message: 'Too long',
    again: false,
  });
  it.saver.change({ a: 'x', b: '1' });
  await it.tick();
  assert.equal(it.saver.view().message, 'Too long');
  assert.equal(it.waits(), false);
  await it.saver.again();
  assert.equal(it.saver.view().state, 'saved');
});

test('what was read again is taken only when nothing here waits', () => {
  const it = world();
  it.saver.fresh({ value: { a: 'new' }, rev: 4 });
  assert.deepEqual(it.saver.view().value, { a: 'new' });
  it.saver.change({ a: 'typed' });
  it.saver.fresh({ value: { a: 'newer' }, rev: 5 });
  assert.deepEqual(it.saver.view().value, { a: 'typed' });
});
