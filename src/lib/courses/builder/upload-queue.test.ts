// Files go out two at a time and end up in their lessons. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Sent, type Upload, uploadQueue } from './upload-queue.ts';

const soon = () => new Promise((done) => setTimeout(done, 0));

function world() {
  const sending = new Map<string, (answer: Sent<string> | Error) => void>();
  const signals = new Map<string, AbortSignal>();
  const placed: string[] = [];
  let refuse: string | null = null;
  let seen: readonly Upload<string>[] = [];
  const queue = uploadQueue<string, string, string>({
    send: (file, _job, onPercent, signal) => {
      onPercent(40);
      signals.set(file, signal);
      return new Promise((done, fail) =>
        sending.set(file, (answer) =>
          answer instanceof Error ? fail(answer) : done(answer)
        )
      );
    },
    place: async (media, job) => {
      if (refuse) return refuse;
      placed.push(`${media} in ${job}`);
      return null;
    },
    onChange: (all) => (seen = all),
    failedWords: 'It broke',
  });
  return {
    queue,
    placed,
    signals,
    states: () => seen.map((one) => `${one.name} ${one.state}`),
    seen: () => seen,
    refuse: (words: string | null) => (refuse = words),
    async end(file: string, answer: Sent<string> | Error) {
      sending.get(file)!(answer);
      sending.delete(file);
      await soon();
    },
    started: () => [...sending.keys()],
    add: (...names: string[]) =>
      queue.add(
        names.map((name) => ({ file: name, name, job: `lesson ${name}` }))
      ),
  };
}

test('two at a time, in order, each into its own lesson', async () => {
  const it = world();
  it.add('a', 'b', 'c');
  assert.deepEqual(it.states(), ['a sending', 'b sending', 'c waiting']);
  assert.equal(it.seen()[0].percent, 40);
  assert.equal(it.queue.busy(), true);
  await it.end('b', { ok: true, media: 'B' });
  assert.deepEqual(it.started(), ['a', 'c']);
  await it.end('a', { ok: true, media: 'A' });
  await it.end('c', { ok: true, media: 'C' });
  assert.deepEqual(it.placed, [
    'B in lesson b',
    'A in lesson a',
    'C in lesson c',
  ]);
  assert.equal(it.queue.busy(), false);
  // The next ones start a list of their own.
  it.add('d');
  assert.deepEqual(it.states(), ['d sending']);
});

test('one that fails says why, lets the others by, and can go again', async () => {
  const it = world();
  it.add('a', 'b', 'c');
  await it.end('a', { ok: false, words: 'Too big' });
  assert.deepEqual(it.states(), ['a failed', 'b sending', 'c sending']);
  assert.equal(it.seen()[0].words, 'Too big');
  await it.end('b', new Error('lost'));
  assert.equal(it.seen()[1].words, 'It broke');
  it.queue.again(it.seen()[0].id);
  await it.end('a', { ok: true, media: 'A' });
  assert.deepEqual(it.placed, ['A in lesson a']);
});

test('a file that is here but not in its lesson isn’t sent twice', async () => {
  const it = world();
  it.refuse('The lesson is gone');
  it.add('a');
  await it.end('a', { ok: true, media: 'A' });
  assert.equal(it.seen()[0].words, 'The lesson is gone');
  it.refuse(null);
  it.queue.again(it.seen()[0].id);
  await soon();
  assert.deepEqual(it.started(), []);
  assert.deepEqual(it.placed, ['A in lesson a']);
  assert.deepEqual(it.states(), ['a done']);
});

test('stopping one takes it off the list and lets the next start', async () => {
  const it = world();
  it.add('a', 'b', 'c');
  it.queue.stop(it.seen()[0].id);
  assert.equal(it.signals.get('a')!.aborted, true);
  await it.end('a', { ok: false, words: 'Stopped' });
  assert.deepEqual(it.states(), ['b sending', 'c sending']);
  await it.end('b', { ok: false, words: 'x' });
  it.queue.clear();
  assert.deepEqual(it.states(), ['c sending']);
});
