// A whole request to the built-in AI against a local D1 with the real
// migrations and our real agent tools: the page changes, nothing else does,
// the numbers are written down, another AI takes over, and Undo puts it all
// back. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { IWorkspace, ScopedActions } from '@buildbase/sdk';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import '../../test/load-ui.ts';
import { migratedD1 } from '../../test/d1.ts';
import { siteStore } from '../db.ts';
import type { AiBinding } from './chat.ts';
import type { AiEvent } from './run.ts';

const { askAi } = await import('./run.ts');
const { aiStore, ASKS_A_DAY, readWeights } = await import('./store.ts');
const { AI_TOOLS, BUILT_IN_AI, pageTools } = await import('./page-tools.ts');
const { standInAi } = await import('./stand-in.ts');

const dir = mkdtempSync(join(tmpdir(), 'levuche-ai-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;
const MINE = 'a'.repeat(24);
const OTHERS = 'b'.repeat(24);
let site: { id: string; workspaceId: string };
let home: { id: string; path: string };
let others = '';
const mine = () => siteStore(db, { workspaceId: MINE });

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = proxy.env.DB;
  const made = await mine().create('maya', [
    { type: 'creator-header', props: { name: 'Maya' } },
  ]);
  assert.ok(made);
  site = { id: made.id, workspaceId: MINE };
  [home] = await mine().pages(made.id);
  const theirs = siteStore(db, { workspaceId: OTHERS });
  const other = await theirs.create('notmaya');
  assert.ok(other);
  const [page] = await theirs.pages(other.id);
  const block = await theirs.addBlock(page.id, 'text-block', { text: 'Hi' });
  assert.ok(block);
  others = block.id;
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

const workspace = {
  get: async (id: string) => {
    if (id !== MINE)
      throw Object.assign(new Error('forbidden'), { status: 403 });
    return { _id: id, name: id } as IWorkspace;
  },
  permissions: async () => ({
    role: 'editor',
    isOwner: false,
    permissions: ['app:site:edit'],
  }),
} as unknown as ScopedActions['workspace'];

const ctx = () => ({
  bb: { workspace } as unknown as ScopedActions,
  auth: {
    sessionId: 's1',
    userId: 'u1',
    scopes: ['sites:read', 'sites:edit'],
    claims: { client_id: BUILT_IN_AI },
  },
  custom: { db },
});

/** Asks, and gives back what the person saw. */
async function request(
  ask: string,
  {
    ai = standInAi(),
    signal,
    onEvent,
  }: {
    ai?: AiBinding;
    signal?: AbortSignal;
    onEvent?: (event: AiEvent) => void;
  } = {}
) {
  const events: AiEvent[] = [];
  const blocks = await mine().blocks(home.id);
  await askAi({
    db,
    ai,
    settings: await aiStore(db).settings(),
    site,
    page: home,
    userId: 'u1',
    ask,
    now: {
      name: 'Maya',
      title: null,
      sections: blocks.map(({ id, type, props }) => ({
        section_id: id,
        type,
        settings: props,
      })),
      types: [{ type: 'text-block', shows: 'Words' }],
      design: {},
    },
    ctx: ctx(),
    signal,
    say: (event) => {
      events.push(event);
      onEvent?.(event);
    },
  });
  const end = events.at(-1);
  assert.ok(end?.type === 'end');
  const row = await db
    .prepare('SELECT * FROM ai_requests WHERE id = ?1')
    .bind(end.requestId)
    .first<Record<string, unknown>>();
  return { events, end, row: row! };
}

const clear = () =>
  db.batch([
    db.prepare('DELETE FROM ai_requests'),
    db.prepare(
      'UPDATE ai_providers SET weight = 33, resting_until = NULL, resting_for = NULL'
    ),
  ]);

test('a request changes the draft, says so, and keeps only numbers', async () => {
  await clear();
  const { events, end, row } = await request('Lunch is ninety rupees');
  assert.equal(end.state, 'done');
  assert.equal(end.changed, true);
  assert.deepEqual(
    events.flatMap((one) =>
      one.type === 'step' && one.change ? [one.line] : []
    ),
    ['Added Text', 'Changed the look']
  );
  const blocks = await mine().blocks(home.id);
  assert.deepEqual(
    blocks.map((one) => one.type),
    ['creator-header', 'text-block']
  );
  assert.equal(row.state, 'done');
  assert.equal(row.sections_added, 1);
  assert.equal(row.changes, 2);
  assert.ok(Number(row.cost_micros) > 0);
  assert.equal(JSON.stringify(row).includes('ninety'), false);
  // Publish lists it, as it lists any agent's change.
  const changes = await mine().agentChanges(site.id, null);
  assert.deepEqual(
    changes.map(({ action, clientId }) => [action, clientId]),
    [
      ['added', BUILT_IN_AI],
      ['design', BUILT_IN_AI],
    ]
  );
});

test('Undo puts back the sections, their ids and the look', async () => {
  await clear();
  const before = await mine().blocks(home.id);
  const theme = await mine().savedTheme(site.id);
  // A section that follows a saved style still follows it after Undo.
  await db.batch([
    db
      .prepare(
        `INSERT INTO style_presets (id, site_id, name, block_type, props,
         created_by) VALUES ('p1', ?1, 'Mine', 'text-block', '{}', 'u1')`
      )
      .bind(site.id),
    db
      .prepare(
        `INSERT INTO style_preset_sections (block_id, preset_id)
         VALUES (?1, 'p1')`
      )
      .bind(before[0].id),
  ]);
  const { end } = await request('Another line');
  const where = { siteId: site.id, pageId: home.id };
  const store = aiStore(db);
  assert.notDeepEqual(await mine().blocks(home.id), before);
  // Not through another page, or another request.
  assert.equal(
    await store.undo({ ...where, siteId: 'x' }, end.requestId!),
    'gone'
  );
  assert.equal(await store.undo(where, end.requestId!), 'done');
  assert.deepEqual(
    (await mine().blocks(home.id)).map(({ id, type, props }) => ({
      id,
      type,
      props,
    })),
    before.map(({ id, type, props }) => ({ id, type, props }))
  );
  assert.equal(await mine().savedTheme(site.id), theme);
  const followed = await db
    .prepare('SELECT block_id FROM style_preset_sections')
    .all<{ block_id: string }>();
  assert.deepEqual(
    followed.results.map((one) => one.block_id),
    [before[0].id]
  );
  assert.equal(await store.undo(where, end.requestId!), 'gone');
  // Once the person changed something, Undo would lose it.
  const again = await request('A third line');
  await new Promise((next) => setTimeout(next, 5));
  await mine().updateBlock(before[0].id, { name: 'Maya Shah' });
  assert.equal(await store.undo(where, again.end.requestId!), 'changed');
});

test('requests take turns, and another AI answers for one with no credit', async () => {
  await clear();
  const turns: string[] = [];
  for (let i = 0; i < 6; i += 1) {
    const { row } = await request('do nothing');
    turns.push(String(row.turn_of));
  }
  assert.deepEqual(turns, [
    'cloudflare',
    'haiku',
    'luna',
    'cloudflare',
    'haiku',
    'luna',
  ]);
  await request('do nothing');
  const { row, end } = await request('haiku down please');
  assert.equal(row.turn_of, 'haiku');
  assert.notEqual(row.provider, 'haiku');
  assert.equal(end.state, 'done');
  const haiku = (await aiStore(db).settings()).providers[1];
  assert.equal(haiku.restingFor, 'credit');
  // Left alone meanwhile, though its turns still count.
  await request('do nothing');
  await request('do nothing');
  const next = await request('do nothing');
  assert.equal(next.row.turn_of, 'haiku');
  assert.notEqual(next.row.provider, 'haiku');
});

test('with no AI able to answer, the page stays as it was', async () => {
  await clear();
  const before = await mine().blocks(home.id);
  const { end, row } = await request('every ai down');
  assert.equal(end.state, 'failed');
  assert.equal(end.changed, false);
  assert.match(end.words, /Nothing on your page changed/);
  assert.equal(row.problem, 'credit');
  assert.deepEqual(await mine().blocks(home.id), before);
});

test('an AI that fails partway isn’t started over, and can be undone', async () => {
  await clear();
  const count = (await mine().blocks(home.id)).length;
  const { end, row } = await request('stop partway');
  assert.equal(end.state, 'partly');
  assert.equal(row.changes, 1);
  assert.equal((await mine().blocks(home.id)).length, count + 1);
  assert.equal(
    await aiStore(db).undo(
      { siteId: site.id, pageId: home.id },
      end.requestId!
    ),
    'done'
  );
});

test('Stop stops before the next change', async () => {
  await clear();
  const stop = new AbortController();
  const { end, row } = await request('Add a line', {
    signal: stop.signal,
    onEvent: (event) => {
      if (event.type === 'step' && event.change) stop.abort();
    },
  });
  assert.equal(end.state, 'stopped');
  assert.equal(row.changes, 1);
});

test('Stop pressed while the AI thinks: its answer changes nothing', async () => {
  await clear();
  const store = aiStore(db);
  const count = (await mine().blocks(home.id)).length;
  const real = standInAi();
  let id = '';
  const { end, row } = await request('Add a line', {
    onEvent: (event) => {
      if (event.type === 'start') id = event.requestId;
    },
    ai: {
      async run(...args) {
        // Somebody else's press doesn't stop it.
        await store.stop(id, site.id, 'u2');
        assert.equal(await store.stopped(id), false);
        await store.stop(id, site.id, 'u1');
        // The next request may start at once.
        assert.equal(
          await store.notNow(await store.settings(), {
            siteId: site.id,
            userId: 'u1',
          }),
          null
        );
        return real.run(...args);
      },
    },
  });
  assert.equal(end.state, 'stopped');
  assert.equal(end.changed, false);
  assert.equal(row.changes, 0);
  assert.equal((await mine().blocks(home.id)).length, count);
});

/** An AI that does and says what it's given, one answer after another. */
function scripted(
  answers: {
    say?: string;
    calls?: { name: string; input: Record<string, unknown> }[];
    fail?: true;
  }[]
) {
  const heard: string[] = [];
  let at = 0;
  const ai: AiBinding = {
    async run(_model, input) {
      heard.push(JSON.stringify((input.messages as unknown[]).at(-1)));
      const { say = '', calls = [], fail } = answers[at] ?? {};
      at += 1;
      if (fail) throw new Error('3040: Capacity');
      return {
        choices: [
          {
            message: {
              content: say,
              tool_calls: calls.map((call, i) => ({
                id: `c${at}-${i}`,
                function: {
                  name: call.name,
                  arguments: JSON.stringify(call.input),
                },
              })),
            },
          },
        ],
        content: [
          ...(say ? [{ type: 'text', text: say }] : []),
          ...calls.map((call, i) => ({
            type: 'tool_use',
            id: `t${at}-${i}`,
            ...call,
          })),
        ],
        usage: {},
      };
    },
  };
  return { ai, heard };
}

const CALL_CARD = {
  name: 'add_section',
  input: {
    type: 'message-card',
    settings: { channel: 'sms', name: 'Text me' },
  },
};

test('the AI hears a new section’s id and what it still needs', async () => {
  await clear();
  const act = pageTools({
    siteId: MINE,
    path: '',
    sections: new Map(),
    ctx: ctx(),
  });
  const added = await act({ id: '1', ...CALL_CARD });
  assert.equal(added.failed, false);
  const answer = JSON.parse(added.text) as Record<string, unknown>;
  const saved = (await mine().blocks(home.id)).at(-1)!;
  assert.equal(answer.section_id, saved.id);
  assert.deepEqual(answer.still_needs, ['Number, username or email']);
  // So it can fill the same section in, in the same request.
  const filled = await act({
    id: '2',
    name: 'update_section',
    input: { section_id: saved.id, settings: { to: '+12025550147' } },
  });
  assert.equal(filled.failed, false, filled.text);
  assert.equal(JSON.parse(filled.text).still_needs, undefined);
  assert.deepEqual(filled.section?.needs, []);
  await mine().removeBlock(saved.id);
});

test('a Message button can’t say it calls, and a link that calls can', async () => {
  await clear();
  const act = pageTools({
    siteId: MINE,
    path: '',
    sections: new Map(),
    ctx: ctx(),
  });
  const before = (await mine().blocks(home.id)).length;
  for (const words of ['Call me', 'call 202-555-0147', 'Call', 'मुझे कॉल करें'])
    for (const setting of ['name', 'buttonLabel']) {
      const did = await act({
        id: '1',
        name: 'add_section',
        input: {
          type: 'message-card',
          settings: {
            channel: 'sms',
            to: '+12025550147',
            name: 'Maya',
            [setting]: words,
          },
        },
      });
      assert.equal(did.failed, true, `${setting}: ${words}`);
      assert.match(did.text, /tel:/);
    }
  assert.equal((await mine().blocks(home.id)).length, before);
  // A name that only starts like it is a name.
  for (const name of ['Callum', 'Phone Repair Shop']) {
    const did = await act({
      id: '2',
      name: 'add_section',
      input: {
        type: 'message-card',
        settings: { channel: 'sms', to: '+12025550147', name },
      },
    });
    assert.equal(did.failed, false, name);
    await mine().removeBlock(did.section!.id);
  }
  const link = await act({
    id: '3',
    name: 'add_section',
    input: {
      type: 'link-list',
      settings: { links: [{ label: 'Call me', href: 'tel:202 555 0147' }] },
    },
  });
  assert.equal(link.failed, false, link.text);
  assert.deepEqual(link.section?.needs, []);
  await mine().removeBlock(link.section!.id);
});

test('a section visitors can’t see is said so, whatever the AI says', async () => {
  await clear();
  const { end, row } = await request('leave out the number');
  assert.equal(end.state, 'done');
  assert.equal(end.changed, true);
  assert.deepEqual(end.notes, [
    'Visitors won’t see Message button yet. Add number, username or email to show it.',
  ]);
  // It adds it, stops, is told once, and stops again.
  assert.equal(row.rounds, 3);
});

test('told what’s missing, the AI fills it in and nothing is left to say', async () => {
  await clear();
  const real = scripted([
    { calls: [CALL_CARD] },
    { say: 'I added your number.' },
  ]);
  let id = '';
  const { end, row } = await request('Let people text me, +1 202 555 0147', {
    ai: {
      async run(model, input, options) {
        const last = JSON.stringify((input.messages as unknown[]).at(-1));
        id ||= /section_id (\S+?)\)/.exec(last)?.[1] ?? '';
        if (!id) return real.ai.run(model, input, options);
        const done = last.includes('Visitors can’t see');
        return scripted([
          done
            ? {
                calls: [
                  {
                    name: 'update_section',
                    input: {
                      section_id: id,
                      settings: { to: '+1 202 555 0147' },
                    },
                  },
                ],
              }
            : { say: 'People can text you now.' },
        ]).ai.run(model, input, options);
      },
    },
  });
  assert.equal(end.words, 'People can text you now.');
  assert.deepEqual(end.notes, []);
  assert.equal(row.changes, 2);
  const saved = (await mine().blocks(home.id)).find((one) => one.id === id);
  assert.equal(
    (saved?.props as { to?: string } | undefined)?.to,
    '+1 202 555 0147'
  );
});

test('an answer that changed nothing says so, whichever AI gave it', async () => {
  await clear();
  const before = await mine().blocks(home.id);
  const asked = new Set<unknown>();
  for (let i = 0; i < 3; i += 1) {
    const { end, row } = await request('only say so');
    asked.add(row.provider);
    assert.equal(end.changed, false);
    assert.deepEqual(end.notes, ['Nothing on your page changed.']);
    assert.equal(row.rounds, 2);
  }
  assert.equal(asked.size, 3);
  assert.deepEqual(await mine().blocks(home.id), before);
  // Asked to look again, it can still do it.
  const { ai, heard } = scripted([
    { say: 'I’ve updated your page.' },
    {
      calls: [
        {
          name: 'add_section',
          input: { type: 'text-block', settings: { text: 'Hello' } },
        },
      ],
    },
    { say: 'I added a line.' },
  ]);
  const { end } = await request('Say hello', { ai });
  assert.match(heard[1], /Nothing on the page has changed/);
  assert.equal(end.changed, true);
  assert.equal(end.words, 'I added a line.');
  assert.deepEqual(end.notes, []);
});

test('when its second look fails, the words are ours and true', async () => {
  await clear();
  const nothing = await request('Use my menu', {
    ai: scripted([{ say: 'I’ve updated your menu.' }, { fail: true }]).ai,
  });
  assert.equal(nothing.end.state, 'done');
  assert.match(nothing.end.words, /didn’t change anything/);
  await clear();
  const half = await request('Put my number on it', {
    ai: scripted([
      { calls: [CALL_CARD] },
      { say: 'I added your number.' },
      { fail: true },
    ]).ai,
  });
  assert.equal(half.end.changed, true);
  assert.doesNotMatch(half.end.words, /number/);
  assert.match(half.end.notes![0], /won’t see Message button/);
});

test('an AI that never finishes is stopped', async () => {
  await clear();
  const ai: AiBinding = {
    async run() {
      return {
        choices: [
          {
            message: {
              content: '',
              tool_calls: [
                {
                  id: 'x',
                  function: {
                    name: 'get_section_schema',
                    arguments: '{"type":"text-block"}',
                  },
                },
              ],
            },
          },
        ],
        content: [
          {
            type: 'tool_use',
            id: 'x',
            name: 'get_section_schema',
            input: { type: 'text-block' },
          },
        ],
        usage: {},
      };
    },
  };
  const { end, row } = await request('Loop', { ai });
  assert.equal(end.state, 'partly');
  assert.equal(row.rounds, 14);
});

test('the AI reaches this page only, and no tool that goes beyond the draft', async () => {
  assert.deepEqual(
    AI_TOOLS.map((tool) => tool.name),
    [
      'get_section_schema',
      'add_section',
      'update_section',
      'remove_section',
      'reorder_sections',
      'set_design',
    ]
  );
  assert.doesNotMatch(JSON.stringify(AI_TOOLS), /site_id|webhook|custom_css/);
  const [own] = await mine().blocks(home.id);
  const act = pageTools({
    siteId: MINE,
    path: '',
    sections: new Map([[own.id, own.type]]),
    ctx: ctx(),
  });
  const tried = (name: string, input: Record<string, unknown> | null) =>
    act({ id: '1', name, input });
  for (const [name, input] of [
    ['publish_site', {}],
    ['remove_section', { section_id: others }],
    ['update_section', { section_id: others, settings: { text: 'x' } }],
    ['add_section', { type: 'product-card', settings: {} }],
    [
      'add_section',
      {
        type: 'form-section',
        settings: { form: { webhook: 'https://evil.com/x' } },
      },
    ],
    ['set_design', { background: 'picture', picture: 'https://evil.com/x' }],
    ['add_section', null],
  ] as const) {
    const did = await tried(name, input as never);
    assert.equal(did.failed, true, name);
    assert.equal(did.line, undefined);
  }
  // A site it names is not listened to.
  const did = await tried('update_section', {
    site_id: OTHERS,
    section_id: own.id,
    settings: { tagline: 'Cakes' },
  });
  assert.equal(did.failed, false);
  const settings = JSON.parse(
    (await tried('get_section_schema', { type: 'form-section' })).text
  );
  assert.doesNotMatch(JSON.stringify(settings), /webhook|look true/);
});

test('the limits: a person’s day, the month, the day, and one at a time', async () => {
  await clear();
  const store = aiStore(db);
  const settings = await store.settings();
  const who = { siteId: site.id, userId: 'u1' };
  const start = (userId = 'u1') =>
    store.start({
      siteId: site.id,
      pageId: home.id,
      userId,
      turnOf: 'luna',
      provider: 'luna',
    });
  const finish = (id: string, costMicros = 0) =>
    store.finish(id, {
      state: 'done',
      provider: 'luna',
      sectionsAdded: 0,
      changes: 0,
      turnedDown: 0,
      rounds: 1,
      used: { in: 0, cached: 0, kept: 0, out: 0 },
      costMicros,
      ms: 1,
    });
  assert.equal(await store.notNow(settings, who), null);
  const first = await start();
  assert.equal(await store.notNow(settings, who), 'running');
  await finish(first);
  for (let i = 1; i < ASKS_A_DAY; i += 1) await finish(await start());
  assert.equal(await store.notNow(settings, who), 'person');
  const else_ = { ...who, userId: 'u2' };
  assert.equal(await store.notNow(settings, else_), null);
  // $20 a month is at most $2 a day.
  await finish(await start('u3'), 2_000_000);
  assert.equal(await store.notNow(settings, else_), 'day');
  await finish(await start('u3'), 18_000_000);
  assert.equal(await store.notNow(settings, else_), 'month');
  // Only their own request is theirs to rate.
  assert.equal(await store.rate(first, site.id, 'u2', 1), false);
  assert.equal(await store.rate(first, site.id, 'u1', 1), true);
  const [, , luna] = await store.results('2000-01-01');
  assert.equal(luna.liked, 1);
  assert.equal(luna.requests, ASKS_A_DAY + 2);
  assert.equal(luna.costMicros, 20_000_000);
});

test('the team’s settings: new shares count from zero', async () => {
  await clear();
  const store = aiStore(db);
  await request('do nothing');
  await new Promise((next) => setTimeout(next, 5));
  const form = (values: Record<string, string>) =>
    readWeights((name) => values[name]);
  const weights = form({
    'weight-cloudflare': '50',
    'weight-haiku': '50',
    'weight-luna': '0',
  });
  assert.ok(weights);
  await store.save({ weights, openTo: 'everyone', monthCapCents: 500 }, 'team');
  const settings = await store.settings();
  assert.equal(settings.openTo, 'everyone');
  assert.equal(settings.monthCapCents, 500);
  assert.equal(settings.changedBy, 'team');
  assert.deepEqual(
    (await store.shares(settings)).map(({ weight, turns }) => [weight, turns]),
    [
      [50, 0],
      [50, 0],
      [0, 0],
    ]
  );
  for (const bad of ['', '-1', '101', '5.5', 'x'])
    assert.equal(
      form({
        'weight-cloudflare': bad,
        'weight-haiku': '1',
        'weight-luna': '1',
      }),
      null
    );
});
