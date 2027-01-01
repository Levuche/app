// The player's page, run against a small stand-in for a browser: no test
// browser draws it here (e2e/course-player.spec.ts does that). Everything is
// made up. Run with `npm test`.
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import type { FilmData } from './data.ts';

type Hear = (event: Record<string, unknown>) => void;
class Thing {
  heard = new Map<string, Hear[]>();
  addEventListener(name: string, hear: Hear) {
    this.heard.set(name, [...(this.heard.get(name) ?? []), hear]);
  }
  removeEventListener() {}
  say(name: string, event: Record<string, unknown> = {}) {
    for (const hear of [...(this.heard.get(name) ?? [])])
      hear({ target: this, preventDefault() {}, ...event });
  }
}
class Part extends Thing {
  name: string;
  attributes = new Map<string, string>();
  children: (Part | string)[] = [];
  style = { setProperty() {} };
  dataset: Record<string, string> = {};
  value = '';
  text = '';
  track = { mode: '', activeCues: [], addEventListener() {} };
  classes = new Set<string>();
  classList = {
    add: (...names: string[]) => names.forEach((one) => this.classes.add(one)),
    remove: (...names: string[]) =>
      names.forEach((one) => this.classes.delete(one)),
    contains: (one: string) => this.classes.has(one),
    toggle: (one: string, on: boolean) =>
      on ? this.classes.add(one) : this.classes.delete(one),
  };
  constructor(name: string) {
    super();
    this.name = name;
  }
  get hidden() {
    return this.attributes.has('hidden');
  }
  set hidden(on: boolean) {
    if (on) this.attributes.set('hidden', '');
    else this.attributes.delete('hidden');
  }
  set textContent(text: string) {
    this.children = [text];
  }
  get textContent(): string {
    return this.children
      .map((one) => (typeof one === 'string' ? one : one.textContent))
      .join('');
  }
  setAttribute(name: string, value: string) {
    this.attributes.set(name, value);
  }
  getAttribute(name: string) {
    return this.attributes.get(name) ?? null;
  }
  hasAttribute(name: string) {
    return this.attributes.has(name);
  }
  removeAttribute(name: string) {
    this.attributes.delete(name);
  }
  append(...more: (Part | string)[]) {
    this.children.push(...more);
  }
  prepend(...more: (Part | string)[]) {
    this.children.unshift(...more);
  }
  replaceChildren(...more: (Part | string)[]) {
    this.children = more;
  }
  contains(other: unknown): boolean {
    return (
      other === this ||
      this.children.some((one) => one instanceof Part && one.contains(other))
    );
  }
  matches(names: string) {
    return names.split(', ').includes(this.name);
  }
  querySelector() {
    return null;
  }
  focus() {}
  getBoundingClientRect() {
    return { left: 0, width: 100 };
  }
  /** Every part in it that is this kind, by its words or its label. */
  find(label: string): Part {
    const all: Part[] = [];
    const walk = (one: Part) => {
      all.push(one);
      for (const child of one.children) if (child instanceof Part) walk(child);
    };
    walk(this);
    const found = all.find(
      (one) =>
        ['button', 'a', 'p', 'input'].includes(one.name) &&
        (one.getAttribute('aria-label') ?? one.textContent) === label
    );
    assert.ok(found, `no "${label}"`);
    return found;
  }
  has(text: string) {
    return this.textContent.includes(text);
  }
}
class Film extends Part {
  paused = true;
  ended = false;
  seeking = false;
  muted = false;
  volume = 1;
  error = null;
  readyState = 0;
  currentTime = 0;
  duration = 100;
  playbackRate = 1;
  textTracks = new Thing();
  loaded: string[] = [];
  set src(address: string) {
    this.loaded.push(address);
    this.setAttribute('src', address);
  }
  canPlayType() {
    return 'maybe';
  }
  async play() {
    this.paused = false;
    this.say('play');
  }
  pause() {
    if (this.paused) return;
    this.paused = true;
    this.say('pause');
  }
  /** The film is here, from where it was asked for. */
  arrives() {
    this.readyState = 4;
    this.say('loadedmetadata');
    this.say('durationchange');
    this.say('playing');
  }
  runs(from: number, to: number) {
    for (let time = from; time <= to; time += 1) {
      this.currentTime = time;
      this.say('timeupdate');
    }
  }
}

const FILM: FilmData = {
  key: 'key-1',
  learner: true,
  sound: false,
  title: 'Knots',
  length: 100,
  startAt: 20,
  holdAt: null,
  done: false,
  links: { stream: 'https://films.example/1', poster: null, left: 3600 },
  tracks: [
    { src: '/words/x', language: 'en', name: 'English', automatic: true },
  ],
  chapters: [{ at: 0, title: 'One' }],
  next: { title: 'Bends', href: 'https://maya.example/next' },
  lesson: 'https://maya.example/lesson',
  parent: 'https://maya.example',
  tag: 'tag',
  accent: '#aa00ff',
  language: null,
  hls: '/hls.js',
  worker: '/hls-worker.js',
};

let main: Part;
let film: Film;
let asked: { path: string; body: Record<string, unknown> }[];
let told: [{ is: string }, string][];
let answers: Record<string, { status: number; body: unknown }>;
let loads = 0;
const before = new Map<string, PropertyDescriptor | undefined>();
const put = (name: string, value: unknown) => {
  before.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
  Object.defineProperty(globalThis, name, {
    value,
    configurable: true,
    writable: true,
  });
};

/** As much of hls.js as the player uses. */
class MadeUpHls extends Thing {
  static all: MadeUpHls[] = [];
  static isSupported = () => true;
  settings: Record<string, unknown>;
  levels = [{ height: 480 }, { height: 720 }];
  nextLevel = -1;
  source = '';
  gone = false;
  constructor(settings: Record<string, unknown>) {
    super();
    this.settings = settings;
    MadeUpHls.all.push(this);
  }
  on(name: string, hear: (name: string, data: object) => void) {
    this.addEventListener(name, (data) => hear(name, data));
  }
  loadSource(address: string) {
    this.source = address;
  }
  attachMedia() {}
  destroy() {
    this.gone = true;
  }
}

async function show(more: Partial<FilmData> = {}, apple = true) {
  main = new Part('main');
  main.dataset.film = JSON.stringify({ ...FILM, ...more });
  const page = Object.assign(new Thing(), {
    querySelector: () => main,
    createElement: (name: string) =>
      name === 'video' || name === 'audio'
        ? (film = new Film(name))
        : new Part(name),
    createElementNS: (_: string, name: string) => new Part(name),
    documentElement: { dataset: { theme: 'auto' } },
    head: {
      append: (script: { src: string; onload(): void }) =>
        queueMicrotask(() => script.onload()),
    },
    activeElement: null,
    fullscreenElement: null,
    fullscreenEnabled: true,
    pictureInPictureEnabled: true,
  });
  const view = Object.assign(new Thing(), {
    parent: {
      postMessage: (message: { is: string }, origin: string) =>
        told.push([message, origin]),
    },
    ...(apple ? {} : { MediaSource: {}, Hls: MadeUpHls }),
    setTimeout: (then: () => void, wait: number) => setTimeout(then, wait),
  });
  put('document', page);
  put('window', view);
  put('addEventListener', view.addEventListener.bind(view));
  put('location', { pathname: '/play/v/abc' });
  put('navigator', {
    vendor: apple ? 'Apple Computer, Inc.' : '',
    onLine: true,
  });
  put('matchMedia', () => ({ matches: false }));
  put('sessionStorage', undefined);
  put('fetch', async (path: string, init: { body: string }) => {
    asked.push({ path, body: JSON.parse(init.body) });
    const answer = answers[path.split('/').at(-1)!];
    return { status: answer.status, json: async () => answer.body };
  });
  await import(`./player.ts?${(loads += 1)}`);
  return view;
}
/** Lets what was started finish. */
const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

beforeEach(() => {
  mock.timers.enable({
    apis: ['setTimeout', 'setInterval', 'Date'],
    now: 1e12,
  });
  asked = [];
  told = [];
  MadeUpHls.all = [];
  const heard = { session: 's1', goOn: true, done: false };
  answers = {
    start: { status: 200, body: heard },
    saw: { status: 200, body: heard },
    renew: {
      status: 200,
      body: {
        key: 'key-2',
        links: { stream: 'https://films.example/2', poster: null, left: 3600 },
      },
    },
  };
});
afterEach(() => {
  mock.timers.reset();
  for (const [name, was] of before)
    if (was) Object.defineProperty(globalThis, name, was);
    else delete (globalThis as Record<string, unknown>)[name];
  before.clear();
});

test('it starts where they stopped, and tells what was watched', async () => {
  await show();
  assert.deepEqual(film.loaded, [], 'nothing loads before Play');
  main.find('Play').say('click');
  await settle();
  assert.deepEqual(film.loaded, ['https://films.example/1']);
  film.arrives();
  assert.equal(film.currentTime, 20);
  film.runs(20, 35);
  mock.timers.tick(15_000);
  await settle();
  assert.deepEqual(
    asked.map(({ path }) => path),
    ['/play/start', '/play/saw']
  );
  assert.deepEqual(asked[1].body.parts, [[20, 35]]);
  assert.deepEqual(told, [
    [
      { from: 'levuche-player', is: 'position', seconds: 35 },
      'https://maya.example',
    ],
  ]);
  main.find('Back 10 seconds').say('click');
  assert.equal(film.currentTime, 25);
  main.say('keydown', { key: 'l' });
  assert.equal(film.currentTime, 35);
  main.find('Pause').say('click');
  assert.equal(film.paused, true);
});

test('a third player stops it, and "Watch here" brings it back', async () => {
  await show();
  main.find('Play').say('click');
  film.arrives();
  await settle();
  answers.saw.body = { session: 's1', goOn: false, done: true };
  mock.timers.tick(15_000);
  await settle();
  assert.equal(film.paused, true);
  assert.ok(main.has('This lesson is playing somewhere else'));
  assert.ok(told.some(([one]) => one.is === 'done'));
  main.find('Watch here').say('click');
  await settle();
  assert.equal(asked.at(-1)?.path, '/play/start');
  assert.equal(film.paused, false);
});

test('a new address in time, and the end when access was taken back', async () => {
  await show();
  main.find('Play').say('click');
  film.arrives();
  film.runs(20, 30);
  mock.timers.tick(3_000_000);
  await settle();
  assert.deepEqual(film.loaded.at(-1), 'https://films.example/2');
  film.arrives();
  assert.equal(film.currentTime, 30);
  answers.renew = { status: 403, body: { why: 'shut' } };
  mock.timers.tick(3_000_000);
  await settle();
  assert.equal(film.paused, true);
  assert.equal(
    main.find('Open the lesson').getAttribute('href'),
    'https://maya.example/lesson'
  );
});

test('at the end the next lesson is offered, not opened', async () => {
  await show();
  main.find('Play').say('click');
  film.arrives();
  await settle();
  film.currentTime = 100;
  film.ended = true;
  film.paused = true;
  film.say('pause');
  film.say('ended');
  await settle();
  const next = main.find('Next lesson: Bends');
  assert.equal(next.getAttribute('target'), '_top');
  assert.equal(asked.at(-1)?.body.leaving, true);
  assert.equal(asked.at(-1)?.body.position, 100);
});

test('a lost connection goes on by itself, where it was', async () => {
  await show();
  main.find('Play').say('click');
  film.arrives();
  film.runs(20, 40);
  const back = answers.renew;
  answers.renew = { status: 503, body: {} };
  film.say('error');
  mock.timers.tick(1000);
  await settle();
  assert.ok(main.has('The connection is gone'));
  answers.renew = back;
  mock.timers.tick(2000);
  await settle();
  film.arrives();
  assert.equal(film.currentTime, 40);
  assert.ok(!main.has('The connection is gone'));
});

test('sound has no picture, and the captions can be turned on', async () => {
  await show({ sound: true });
  assert.ok(main.has('Knots'));
  main.find('Captions').say('click');
  assert.equal(main.find('Captions').getAttribute('aria-pressed'), 'true');
  assert.ok(main.has('Automatic captions'));
  assert.equal(main.find('Full screen').hidden, true);
});

test('elsewhere hls.js brings the film, with a choice of quality', async () => {
  await show({}, false);
  main.find('Play').say('click');
  await settle();
  const [first] = MadeUpHls.all;
  assert.equal(first.source, 'https://films.example/1');
  assert.equal(first.settings.startPosition, 20);
  assert.equal(first.settings.workerPath, '/hls-worker.js');
  first.say('hlsManifestParsed');
  assert.ok(main.has('720p') && main.has('Automatic'));
  film.arrives();
  film.currentTime = 50;
  // Small slips are hls.js's own to mend.
  first.say('hlsError', { fatal: false, type: 'networkError' });
  first.say('hlsError', { fatal: true, type: 'networkError' });
  mock.timers.tick(1000);
  await settle();
  const second = MadeUpHls.all[1];
  assert.deepEqual(
    [first.gone, second.source, second.settings.startPosition],
    [true, 'https://films.example/2', 50]
  );
});
