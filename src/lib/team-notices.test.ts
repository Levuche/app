// A page's team hears what a teammate did. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MAX_TOLD,
  NOTICE_EVENTS,
  noticeOfAction,
  noticeWords,
  type NoticeActions,
  type TeamNotice,
  teamNoticesOn,
  tellTeam,
} from './team-notices.ts';
import { notificationTarget } from './notification-link.ts';

const WS = 'a'.repeat(24);
const TEAM = [
  { _id: 'u1', name: 'Maya' },
  { id: 'u2', name: 'Sam' },
  { _id: 'u3', name: 'Lee' },
];
const EVERY: TeamNotice[] = [
  { kind: 'published', note: null },
  { kind: 'version-live', number: 3 },
  { kind: 'offline' },
  { kind: 'online' },
  {
    kind: 'address',
    address: 'new.levuche.page',
    old: 'old.levuche.page',
    days: 90,
  },
  { kind: 'domain', domain: 'www.maya.example' },
  { kind: 'deleted', days: 30 },
  { kind: 'restored' },
];

type Sent = { event: string; userId?: string; data?: Record<string, unknown> };

/** Buildbase with this team; `refuse` answers a send with its error. */
function fake(
  workspace: Record<string, unknown> | Error,
  refuse: (userId?: string) => unknown = () => null
) {
  const sent: Sent[] = [];
  const actions = {
    workspace: {
      get: async () => {
        if (workspace instanceof Error) throw workspace;
        return workspace;
      },
    },
    notification: {
      send: async (
        _workspaceId: string,
        event: string,
        userId?: string,
        data?: Record<string, unknown>
      ) => {
        sent.push({ event, userId, data });
        const error = refuse(userId);
        if (error) throw error;
        return { sent: true, channels: { email: true, push: true } };
      },
    },
  } as unknown as NoticeActions;
  return { actions, sent };
}

const tell = (
  actions: NoticeActions,
  notice = EVERY[0],
  by = 'u2',
  on = true
) =>
  tellTeam(
    { workspaceId: WS, by, notice, appUrl: 'https://app.example.test' },
    actions,
    on
  );

const bakery = { name: 'Bakery', createdBy: 'u1', users: TEAM };

test('everyone on the team hears but whoever did it, once each', async () => {
  const { actions, sent } = fake(bakery);
  assert.equal(await tell(actions), 'sent');
  assert.deepEqual(
    sent.map(({ userId }) => userId),
    ['u1', 'u3']
  );
  assert.equal(sent[0].event, 'page_published');
  assert.deepEqual(sent[0].data, {
    title: 'Sam published Bakery',
    message: 'Visitors now see the newest version.',
    url: `https://app.example.test/sites/${WS}`,
    tag: `page_published-${WS}`,
  });
});

test('nothing goes out while it’s off, or to a page with one person', async () => {
  const off = fake(bakery);
  assert.equal(await tell(off.actions, EVERY[0], 'u2', false), 'off');
  const alone = fake({ name: 'Bakery', createdBy: { _id: 'u2' }, users: [] });
  assert.equal(await tell(alone.actions), 'nobody');
  assert.equal(off.sent.length + alone.sent.length, 0);
  assert.equal(teamNoticesOn(undefined), false);
  assert.equal(teamNoticesOn('off'), false);
  assert.equal(teamNoticesOn(' On '), true);
});

test('someone removed hears nothing, and a send never omits its reader', async () => {
  const { actions, sent } = fake({
    ...bakery,
    users: [...TEAM, { _id: 'u4', deleted: true }, { name: 'No id' }, null],
  });
  await tell(actions);
  // With no user id Buildbase would tell the whole team, whoever did it too.
  assert.deepEqual(
    sent.map(({ userId }) => userId),
    ['u1', 'u3']
  );
});

test('one refusal doesn’t stop the others, and nothing throws', async () => {
  const one = fake(bakery, (id) => (id === 'u1' ? { status: 500 } : null));
  assert.equal(await tell(one.actions), 'part');
  assert.equal(one.sent.length, 2);
  const gone = fake(new Error('down'));
  assert.equal(await tell(gone.actions), 'failed');
});

test('a notice Buildbase doesn’t have stops after the first few', async () => {
  const { actions, sent } = fake(
    {
      ...bakery,
      users: Array.from({ length: 200 }, (_, at) => ({ _id: `m${at}` })),
    },
    () => ({ status: 403, code: 'NOTIFICATION_EVENT_NOT_SET_UP' })
  );
  assert.equal(await tell(actions), 'failed');
  assert.equal(sent.length, 5);
});

test('one notice goes to a limited number of people', async () => {
  const { actions, sent } = fake({
    ...bakery,
    users: Array.from({ length: 200 }, (_, at) => ({ _id: `m${at}` })),
  });
  assert.equal(await tell(actions), 'sent');
  assert.equal(sent.length, MAX_TOLD);
});

test('the log never says who, which page or what was typed', async (t) => {
  const lines: string[] = [];
  t.mock.method(console, 'log', (line: string) => lines.push(line));
  const { actions } = fake(bakery, () => ({
    status: 403,
    code: 'Sam <sam@example.com> may not',
  }));
  await tell(actions, { kind: 'published', note: 'Secret plan' });
  assert.equal(lines.length, 1);
  assert.doesNotMatch(lines[0], /Sam|Bakery|Secret|u1|example\.com/);
  assert.match(lines[0], /"why":"403"/);
});

test('every notice has words, a name of its own and a screen', () => {
  assert.equal(new Set(Object.values(NOTICE_EVENTS)).size, EVERY.length);
  for (const notice of EVERY) {
    const event = NOTICE_EVENTS[notice.kind];
    assert.match(event, /^[a-z_]{1,64}$/);
    const { title, message } = noticeWords(notice, 'Sam', 'Bakery');
    assert.match(title, /Bakery/);
    assert.ok(message.length > 10 && message.length < 200, message);
    // One that comes without its link still opens the page.
    assert.match(
      notificationTarget({ link: null, event, workspaceId: WS })?.href ?? '',
      new RegExp(`^/sites/${WS}`)
    );
  }
});

test('typed words are cut, kept on one line and never filled in', () => {
  const { title, message } = noticeWords(
    { kind: 'published', note: `New {{email}} menu\n${'x'.repeat(400)}` },
    '{{name}}',
    'My {{{url}}} page'
  );
  assert.doesNotMatch(title + message, /\{\{|\}\}|\n/);
  assert.equal(title, 'name published My url page');
  assert.equal(message.length, 'What changed: '.length + 200);
  assert.equal(
    noticeWords({ kind: 'offline' }, null, null).title,
    'Someone on your team took your page offline'
  );
});

test('an agent’s step is the same notice as the button’s', () => {
  const of = (tool: string, args = {}, outcome = {}) =>
    noticeOfAction(tool, args, outcome);
  assert.deepEqual(of('publish_draft', { note: 'New menu' }), {
    kind: 'published',
    note: 'New menu',
  });
  assert.deepEqual(of('rollback_version', {}, { live_version: 2 }), {
    kind: 'version-live',
    number: 2,
  });
  assert.deepEqual(of('set_offline', {}, { offline: true }), {
    kind: 'offline',
  });
  assert.deepEqual(of('set_offline', {}, { offline: false }), {
    kind: 'online',
  });
  assert.deepEqual(
    of(
      'change_address',
      {},
      {
        address: 'https://new.levuche.page',
        old_address: 'https://old.levuche.page',
        old_address_until_days: 90,
      }
    ),
    EVERY[4]
  );
  assert.deepEqual(of('delete_site', {}, { restore_days: 30 }), EVERY[6]);
  assert.deepEqual(of('restore_site'), EVERY[7]);
  for (const tool of ['set_hidden_from_search', 'create_site', 'buy_site'])
    assert.equal(of(tool), null);
});
