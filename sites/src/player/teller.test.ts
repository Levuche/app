// What the player tells the Worker, and what it keeps while nobody hears.
// Every value is made up. Run with `npm test`.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { type Answer, Teller } from './teller.ts';

interface Sent {
  path: string;
  session: string | null;
  parts: [number, number][];
  position: number;
  ago: number;
  leaving: boolean;
}
let clock = 0;
let sent: Sent[] = [];
let heard: string[] = [];
let kept = new Map<string, string>();
/** What the Worker says next; else a plain yes. */
let says: Answer[] = [];

beforeEach(() => {
  clock = 1_000_000;
  sent = [];
  heard = [];
  kept = new Map();
  says = [];
});

const yes = (more: object = {}): Answer => ({
  status: 200,
  body: { session: 's1', goOn: true, done: false, ...more },
});
const no = (status: number): Answer => ({ status, body: { why: 'x' } });

const make = (more: object = {}) =>
  new Teller(
    { key: 'k', tag: 't', learner: true, done: false, ...more },
    {
      async send(path, body) {
        sent.push({ path, ...(body as Omit<Sent, 'path'>) });
        return says.length ? says.shift()! : yes();
      },
      memory: {
        get: (name) => kept.get(name) ?? null,
        set: (name, text) =>
          void (text === null ? kept.delete(name) : kept.set(name, text)),
      },
      now: () => clock,
      onStop: () => heard.push('stop'),
      onDone: () => heard.push('done'),
      onOver: () => heard.push('over'),
    }
  );
/** Plays from one second to another. */
const watch = (teller: Teller, from: number, to: number) => {
  for (let time = from; time <= to; time += 1) teller.seen.at(time);
  clock += (to - from) * 1000;
  teller.at(to);
};
const told = () => sent.map(({ path, parts }) => [path, parts]);

test('a place first, then what was watched, each once', async () => {
  const teller = make();
  await teller.play();
  watch(teller, 0, 15);
  await teller.tell();
  watch(teller, 15, 30);
  await teller.tell();
  assert.deepEqual(told(), [
    ['start', []],
    ['saw', [[0, 15]]],
    ['saw', [[15, 30]]],
  ]);
  assert.equal(sent[2].session, 's1');
  // Paused a moment and on again: the place is still theirs.
  await teller.play();
  assert.equal(sent.length, 3);
  clock += 60_000;
  await teller.play();
  assert.equal(sent[3].path, 'start');
  assert.equal(sent[3].session, 's1');
});

test('with nobody to hear, the film’s parts wait and are told together', async () => {
  const teller = make();
  says = [null, no(503), no(429)];
  await teller.play();
  watch(teller, 0, 15);
  await teller.tell();
  watch(teller, 15, 30);
  await teller.tell();
  watch(teller, 30, 45);
  await teller.tell();
  // No place yet, so the place is asked for with all of it.
  assert.deepEqual(told().at(-1), ['start', [[0, 45]]]);
  watch(teller, 45, 60);
  says = [null];
  await teller.tell();
  await teller.tell();
  assert.deepEqual(told().at(-1), ['saw', [[45, 60]]]);
});

test('a place that is gone is asked for again, and nothing is lost', async () => {
  const teller = make();
  await teller.play();
  watch(teller, 0, 15);
  says = [no(409), yes({ session: 's2' })];
  await teller.tell();
  assert.deepEqual(told().slice(1), [
    ['saw', [[0, 15]]],
    ['start', [[0, 15]]],
  ]);
  watch(teller, 15, 20);
  await teller.tell();
  assert.equal(sent.at(-1)?.session, 's2');
});

test('others play in its place: it stops, and may take one again', async () => {
  const teller = make();
  await teller.play();
  watch(teller, 0, 15);
  says = [yes({ goOn: false })];
  await teller.tell();
  assert.deepEqual(heard, ['stop']);
  says = [yes({ session: 's2' })];
  await teller.play();
  assert.deepEqual([sent.at(-1)?.path, sent.at(-1)?.session], ['start', 's1']);
  watch(teller, 15, 20);
  await teller.tell();
  assert.equal(sent.at(-1)?.session, 's2');
});

test('done is said once, and a pass that is over ends the telling', async () => {
  const teller = make();
  await teller.play();
  says = [yes({ done: true }), yes({ done: true }), no(410)];
  await teller.tell();
  await teller.tell();
  assert.deepEqual(heard, ['done']);
  await teller.tell();
  await teller.tell();
  assert.deepEqual(heard, ['done', 'over']);
  assert.equal(sent.length, 4);
});

test('a page that closes keeps what nobody heard, for the next one', async () => {
  const teller = make();
  await teller.play();
  watch(teller, 0, 40);
  says = [null];
  await teller.tell({ leaving: true });
  assert.equal(sent.at(-1)?.leaving, true);
  const next = make();
  assert.equal(next.kept()?.position, 40);
  clock += 60_000;
  says = [no(503)];
  await next.leftover();
  assert.ok(next.kept());
  await next.leftover();
  const { path, session, parts, ago } = sent.at(-1)!;
  assert.deepEqual([path, session, parts, ago], ['saw', 's1', [[0, 40]], 60]);
  assert.equal(next.kept(), null);
});

test('a page that closes and is heard keeps nothing', async () => {
  const teller = make();
  await teller.play();
  watch(teller, 0, 5);
  await teller.tell({ leaving: true });
  assert.equal(kept.size, 0);
  // Brought back by the browser, it asks for a place again.
  await teller.play();
  assert.equal(sent.at(-1)?.path, 'start');
  const idle = make();
  await idle.tell({ leaving: true });
  assert.equal(sent.length, 3);
});

test('one message at a time; what comes meanwhile follows it', async () => {
  const teller = make();
  await teller.play();
  watch(teller, 0, 15);
  const first = teller.tell();
  watch(teller, 15, 20);
  await teller.tell();
  await first;
  assert.deepEqual(told().slice(1), [
    ['saw', [[0, 15]]],
    ['saw', [[15, 20]]],
  ]);
});

test('the team and a free lesson ask for no place', async () => {
  const teller = make({ learner: false, done: true });
  says = [yes({ session: null }), yes({ session: null })];
  await teller.play();
  watch(teller, 0, 15);
  await teller.tell();
  await teller.tell({ leaving: true });
  assert.deepEqual(told()[0], ['saw', [[0, 15]]]);
  assert.equal(kept.size, 0);
});
