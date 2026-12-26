// Whether a Twitch channel is live (#253): what's asked, with what, and what
// a page shows when Twitch says something else, or nothing. A stand-in
// Twitch; nothing here reaches the real one. Run with `npm test`.
import '../test/load-ui.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { type Answer, madeUpWeb } from '../test/live-sources.ts';

const { twitchKey, streamsOf, channelName } = await import('./twitch.ts');
const { withoutKey } = await import('./section-keys.ts');
const { missMessage, readLive } = await import('./live-read.ts');
const { LIVE_FOR_MS, liveSectionShown, liveShown } =
  await import('./live-sections.ts');
const { findSections } = await import('./section-menu.ts');

const TOKEN = 'https://id.twitch.tv/oauth2/token';
const STREAMS = 'https://api.twitch.tv/helix/streams?first=100&user_login=';
const USERS = 'https://api.twitch.tv/helix/users?login=';
const bought: Answer = { json: { access_token: 'bought', expires_in: 5e6 } };
const on = (login: string, title = 'Throwing bowls'): Answer => ({
  json: {
    data: [{ type: 'live', user_login: login, user_name: 'Riya', title }],
  },
});
const off: Answer = { json: { data: [] } };

let made = 0;
/** A key of its own for each test, as a token is kept by its key. */
const newKey = () => ({ id: `client-${++made}`, secret: 'made-up-secret' });

const read = (
  answers: Record<string, Answer>,
  link = 'https://www.twitch.tv/Riya',
  key: ReturnType<typeof newKey> | undefined = newKey()
) => {
  const web = madeUpWeb(answers);
  return {
    web,
    got: readLive('live-status', link, {
      db: {} as D1Database,
      bucket: {
        put: async () => {},
        get: async () => null,
        delete: async () => {},
      },
      siteId: 'site',
      by: 'creator',
      appUrl: 'https://app.test-levuche.org',
      fetch: web.fetch,
      twitch: key,
    }),
  };
};

test('a live channel shows its title and its name as Twitch writes it', async () => {
  const { web, got } = read({
    [TOKEN]: bought,
    [`${STREAMS}riya`]: on('riya'),
  });
  assert.deepEqual(await got, {
    of: 'twitch:riya',
    shown: {
      live: true,
      channel: 'Riya',
      url: 'https://www.twitch.tv/riya',
      title: 'Throwing bowls',
    },
  });
  // The secret goes in the body, to Twitch's sign-in alone.
  assert.match(web.sent[0]!, /client_secret=made-up-secret/);
  assert.ok(web.asked.every((url) => !url.includes('made-up-secret')));
  assert.ok(!JSON.stringify(web.headers).includes('made-up-secret'));
  assert.equal(web.headers[1].Authorization, 'Bearer bought');
});

test('a channel that isn’t on is offline, and one that isn’t there says so', async () => {
  const named: Answer = { json: { data: [{ display_name: 'Riya' }] } };
  const quiet = read({
    [TOKEN]: bought,
    [`${STREAMS}riya`]: off,
    [`${USERS}riya`]: named,
  });
  assert.deepEqual(await quiet.got, {
    of: 'twitch:riya',
    shown: { live: false, channel: 'Riya', url: 'https://www.twitch.tv/riya' },
  });
  const none = read({
    [TOKEN]: bought,
    [`${STREAMS}riya`]: off,
    [`${USERS}riya`]: off,
  });
  assert.equal(await none.got, 'not-found');
  assert.match(missMessage('live-status', 'not-found'), /no channel/);
});

test('a YouTube channel, or a link that isn’t a channel, isn’t read', async () => {
  for (const link of [
    'https://www.youtube.com/@riya',
    'https://www.twitch.tv/directory',
    'https://example.com/riya',
  ]) {
    const { web, got } = read({}, link);
    assert.equal(await got, 'wrong-link', link);
    assert.equal(web.asked.length, 0);
  }
});

test('without a key nothing is asked, and nobody is offered the section', async () => {
  const web = madeUpWeb();
  const got = await readLive('live-status', 'https://www.twitch.tv/riya', {
    db: {} as D1Database,
    bucket: {
      put: async () => {},
      get: async () => null,
      delete: async () => {},
    },
    siteId: 'site',
    by: 'creator',
    appUrl: 'https://app.test-levuche.org',
    fetch: web.fetch,
  });
  assert.equal(got, 'no-key');
  assert.equal(web.asked.length, 0);
  assert.match(missMessage('live-status', 'no-key'), /from Twitch/);

  assert.equal(twitchKey({}), undefined);
  assert.equal(twitchKey({ TWITCH_CLIENT_ID: 'id' }), undefined);
  assert.equal(
    twitchKey({ TWITCH_CLIENT_ID: 'id', TWITCH_CLIENT_SECRET: ' ' }),
    undefined
  );
  const env = { TWITCH_CLIENT_ID: 'id', TWITCH_CLIENT_SECRET: 'secret' };
  assert.deepEqual(twitchKey(env), { id: 'id', secret: 'secret' });

  const offered = (without: readonly string[]) =>
    findSections('live', undefined, { without }).map((one) => one.type);
  assert.ok(!offered(withoutKey({})).includes('live-status'));
  assert.ok(offered(withoutKey(env)).includes('live-status'));
});

test('a token is bought once, and again only when Twitch ends it early', async () => {
  const key = newKey();
  const web = madeUpWeb({ [TOKEN]: bought, [`${STREAMS}riya`]: on('riya') });
  const how = { key, fetch: web.fetch };
  await streamsOf(['riya'], how);
  await streamsOf(['riya'], how);
  const buys = () => web.asked.filter((url) => url === TOKEN).length;
  assert.equal(buys(), 1);
  web.answers[`${STREAMS}riya`] = { status: 401 };
  assert.equal(await streamsOf(['riya'], how), 'unread');
  assert.equal(buys(), 2);
});

test('a hundred channels are one question, and one more is a second', async () => {
  const logins = Array.from({ length: 101 }, (_, n) => `name_${n}`);
  const asked: string[] = [];
  const fetch = (async (input: string) => {
    asked.push(String(input));
    return Response.json(
      String(input) === TOKEN
        ? { access_token: 'bought', expires_in: 5e6 }
        : { data: [{ type: 'live', user_login: 'name_100', title: 'On' }] }
    );
  }) as unknown as typeof globalThis.fetch;
  const live = await streamsOf([...logins, ...logins], {
    key: newKey(),
    fetch,
  });
  assert.ok(live instanceof Map);
  assert.deepEqual([...live.keys()], ['name_100']);
  assert.equal(asked.length, 3);
  assert.equal(asked[1].match(/user_login=/g)?.length, 100);
});

test('a limit, a refusal and an answer that makes no sense are all told apart from "offline"', async () => {
  for (const [answer, miss] of [
    [{ status: 429 }, 'limit'],
    [{ status: 500 }, 'unread'],
    [{ type: 'text/html', body: 'Sorry' }, 'unread'],
    [{ json: { error: 'x' } }, 'unread'],
  ] as const) {
    const web = madeUpWeb({
      [TOKEN]: bought,
      [`${STREAMS}riya`]: answer,
      [`${USERS}riya`]: answer,
    });
    const how = { key: newKey(), fetch: web.fetch };
    assert.equal(await streamsOf(['riya'], how), miss);
    assert.equal(await channelName('riya', how), miss);
  }
  // A key Twitch doesn't take.
  const web = madeUpWeb({ [TOKEN]: { status: 403 } });
  assert.equal(
    await streamsOf(['riya'], { key: newKey(), fetch: web.fetch }),
    'unread'
  );
});

test('"live" is believed for a while, then the section says offline', () => {
  const at = '2026-12-25T12:00:00.000Z';
  const props = {
    channel: 'https://www.twitch.tv/riya',
    updatedAt: at,
    data: {
      of: 'twitch:riya',
      shown: {
        live: true,
        channel: 'Riya',
        url: 'https://www.twitch.tv/riya',
        title: 'Throwing bowls',
      },
    },
  };
  const shownAfter = (ms: number) =>
    liveSectionShown('live-status', props, Date.parse(at) + ms)?.data;
  assert.deepEqual(shownAfter(LIVE_FOR_MS), props.data.shown);
  assert.deepEqual(shownAfter(LIVE_FOR_MS + 1), {
    live: false,
    channel: 'Riya',
    url: 'https://www.twitch.tv/riya',
  });
});

test('what’s kept is checked: its page is Twitch’s, and offline has no title', () => {
  const good = {
    live: false,
    channel: 'Riya',
    url: 'https://www.twitch.tv/riya',
    title: 'Old stream',
    viewers: 12,
  };
  assert.deepEqual(liveShown('live-status', good), {
    live: false,
    channel: 'Riya',
    url: 'https://www.twitch.tv/riya',
  });
  for (const bad of [
    { ...good, url: 'https://twitch.example.com/riya' },
    { ...good, url: 'javascript:alert(1)' },
    { ...good, live: 'yes' },
    { ...good, channel: '' },
    [good],
  ])
    assert.equal(liveShown('live-status', bad), null);
});
