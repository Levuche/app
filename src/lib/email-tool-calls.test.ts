// What Levuche asks of each email tool, against made-up answers written from
// their own documents: someone new, someone there already, someone who left,
// a wrong key, too much at once and a tool that's down. Run with `npm test`.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { standInEmailTools } from '../test/email-tool-stand-in.mjs';
import {
  addPerson,
  checkKey,
  keyShaped,
  mailchimpPlace,
  waitAsked,
} from './email-tool-calls.ts';
import { EMAIL_TOOLS, type EmailToolId } from './email-tool-words.ts';

const IDS = EMAIL_TOOLS.map(({ id }) => id);

/** A made-up key of the right shape, with a word that says how it answers. */
const keyOf = (tool: EmailToolId, word = 'good') =>
  tool === 'mailchimp'
    ? `${word}0000madeup-us21`
    : tool === 'klaviyo'
      ? `pk_${word}_made_up`
      : `${word}-made-up-key`;

const TO = { listId: '101', askToConfirm: false };

/** Sends one person on, and gives what came of it and what was asked. */
async function add(
  tool: EmailToolId,
  email: string,
  {
    word,
    to = TO,
    confirmedAt = null,
    gone = false,
  }: {
    word?: string;
    to?: typeof TO;
    confirmedAt?: string | null;
    gone?: boolean;
  } = {}
) {
  const tools = standInEmailTools();
  tools.settings.gone = gone;
  const added = await addPerson(
    tool,
    keyOf(tool, word),
    to,
    { email, confirmedAt },
    tools.fetchFn as typeof fetch
  );
  return { added, calls: tools.calls, last: tools.calls.at(-1) };
}

for (const tool of IDS) {
  test(`${tool}: a good key gives the account and its lists, only by reading`, async () => {
    const tools = standInEmailTools();
    assert.deepEqual(
      await checkKey(tool, keyOf(tool), tools.fetchFn as typeof fetch),
      {
        ok: true,
        // MailerLite has no way to ask for the account's name.
        account: tool === 'mailerlite' ? null : 'Clay studio',
        lists: [
          { id: '101', name: 'Studio news' },
          { id: '102', name: 'Market days' },
        ],
      }
    );
    assert.ok(tools.calls.every(({ method }) => method === 'GET'));
  });

  test(`${tool}: a key that isn't good says why`, async () => {
    for (const [word, why] of [
      ['wrong', 'key'],
      ['busy', 'wait'],
      ['down', 'down'],
      ['silent', 'down'],
      // A redirect is never followed, whatever it points at.
      ['moved', 'down'],
    ])
      assert.deepEqual(
        await checkKey(
          tool,
          keyOf(tool, word),
          standInEmailTools().fetchFn as typeof fetch
        ),
        { ok: false, why },
        word
      );
  });

  test(`${tool}: someone new is added, and someone there isn't doubled`, async () => {
    for (const email of ['maya@example.com', 'there@example.com'])
      assert.deepEqual((await add(tool, email)).added, { outcome: 'added' });
  });

  test(`${tool}: someone who left stays out, and nothing asks to bring them back`, async () => {
    for (const confirmedAt of [null, '2026-12-30T10:00:00.000Z'])
      for (const askToConfirm of [false, true]) {
        const { added, calls } = await add(tool, 'left@example.com', {
          confirmedAt,
          to: { ...TO, askToConfirm },
        });
        assert.deepEqual(added, { outcome: 'left' });
        for (const { body } of calls) {
          assert.ok(!body?.reactivate_existing);
          assert.equal(body?.resubscribe, undefined);
        }
      }
  });

  test(`${tool}: each kind of trouble is told apart`, async () => {
    const now = async (
      word: string | undefined,
      email = 'maya@example.com',
      gone = false
    ) => (await add(tool, email, { word, gone })).added;
    assert.deepEqual(await now('wrong'), { outcome: 'key' });
    assert.deepEqual(await now('readonly'), { outcome: 'access' });
    assert.deepEqual(await now('busy'), { outcome: 'wait', seconds: 1200 });
    assert.deepEqual(await now('down'), { outcome: 'down' });
    assert.deepEqual(await now('silent'), { outcome: 'down' });
    assert.deepEqual(await now('moved'), { outcome: 'down' });
    assert.deepEqual(await now(undefined, 'bad@example.com'), {
      outcome: 'refused',
    });
    assert.deepEqual(await now(undefined, 'maya@example.com', true), {
      outcome: 'list',
    });
  });

  test(`${tool}: an address goes in small letters, and an odd one goes nowhere`, async () => {
    const { calls } = await add(tool, ' Maya.Ray+News@Example.com ');
    const sent = JSON.stringify(calls.map(({ body }) => body));
    assert.match(sent, /maya\.ray\+news@example\.com/);
    assert.doesNotMatch(sent, /Maya/);
    for (const odd of ['', 'maya', 'a"b@example.com', 'a/b@example.com']) {
      const { added, calls } = await add(tool, odd);
      assert.deepEqual(added, { outcome: 'refused' }, odd);
      assert.equal(calls.length, 0);
    }
  });

  test(`${tool}: only its own host is asked, with no redirect followed`, async () => {
    const seen: RequestInit[] = [];
    const tools = standInEmailTools();
    const fetchFn = ((url: string, init: RequestInit) => {
      seen.push(init);
      return tools.fetchFn(url, init);
    }) as typeof fetch;
    await checkKey(tool, keyOf(tool), fetchFn);
    await addPerson(
      tool,
      keyOf(tool),
      TO,
      { email: 'maya@example.com', confirmedAt: null },
      fetchFn
    );
    assert.ok(seen.length >= 2);
    assert.equal(new Set(tools.calls.map(({ url }) => url.origin)).size, 1);
    for (const { url } of tools.calls) {
      assert.equal(url.protocol, 'https:');
      assert.doesNotMatch(url.href, /made/);
    }
    for (const init of seen) {
      assert.equal(init.redirect, 'manual');
      assert.ok(init.signal);
    }
  });
}

test('a key goes only to the place its end names, and only a real one', () => {
  assert.equal(mailchimpPlace('abcdef0123456789-us21'), 'us21');
  for (const bad of [
    'abcdef0123456789',
    'abcdef0123456789-us21.evil.example/',
    'abcdef0123456789-evil.example#us1',
    'abcdef0123456789-us2100',
    'abcdef0123456789-US21',
    'abcdef-0123456789@us21',
    '-us21',
  ])
    assert.equal(keyShaped('mailchimp', bad), false, bad);
  // Klaviyo's other key, which is for a website.
  assert.equal(keyShaped('klaviyo', 'AbC123'), false);
  for (const tool of IDS) {
    assert.equal(keyShaped(tool, 'two words here'), false);
    assert.equal(keyShaped(tool, `line\nbreak-made-up`), false);
    assert.equal(keyShaped(tool, ''), false);
  }
});

test('a key of the wrong shape is never sent anywhere', async () => {
  const tools = standInEmailTools();
  assert.deepEqual(
    await checkKey('klaviyo', 'AbC123', tools.fetchFn as typeof fetch),
    { ok: false, why: 'shape' }
  );
  assert.equal(tools.calls.length, 0);
});

test('Mailchimp: only someone new gets a state, by the address’s own mark', async () => {
  const { last } = await add('mailchimp', 'Maya@Example.com');
  assert.equal(last?.method, 'PUT');
  assert.equal(last?.url.host, 'us21.api.mailchimp.com');
  assert.equal(
    last?.url.pathname,
    `/3.0/lists/101/members/${createHash('md5').update('maya@example.com').digest('hex')}`
  );
  assert.deepEqual(last?.body, {
    email_address: 'maya@example.com',
    status_if_new: 'subscribed',
  });
  const asking = { ...TO, askToConfirm: true };
  assert.equal(
    (await add('mailchimp', 'maya@example.com', { to: asking })).last?.body
      .status_if_new,
    'pending'
  );
  // Levuche's own email asked already: nobody is asked twice.
  assert.equal(
    (
      await add('mailchimp', 'maya@example.com', {
        to: asking,
        confirmedAt: '2026-12-30T10:00:00.000Z',
      })
    ).last?.body.status_if_new,
    'subscribed'
  );
  // Deleted there for good, which Mailchimp refuses in its own words.
  assert.deepEqual((await add('mailchimp', 'forgotten@example.com')).added, {
    outcome: 'left',
  });
});

test('Mailchimp: a 403 with no words is a pause, not a key that stopped', async () => {
  assert.deepEqual(
    await addPerson(
      'mailchimp',
      keyOf('mailchimp'),
      TO,
      { email: 'maya@example.com', confirmedAt: null },
      (async () => new Response('', { status: 403 })) as typeof fetch
    ),
    { outcome: 'wait' }
  );
});

test('Mailchimp: checking a key takes such a 403 for a pause too', async () => {
  const check = (first: number, body: string) => {
    let asked = 0;
    return checkKey('mailchimp', keyOf('mailchimp'), (async () => {
      asked += 1;
      return asked < first
        ? Response.json({ account_name: 'Clay studio' })
        : new Response(body, { status: 403 });
    }) as typeof fetch);
  };
  // Asked for the account, and for its lists.
  for (const first of [1, 2]) {
    assert.deepEqual(await check(first, ''), { ok: false, why: 'wait' });
    assert.deepEqual(await check(first, '{"title":"Forbidden"}'), {
      ok: false,
      why: 'access',
    });
  }
});

test('Mailchimp: someone it knows only from receipts is signed up with a second call', async () => {
  for (const [askToConfirm, confirmedAt, status] of [
    [false, null, 'subscribed'],
    [true, null, 'pending'],
    [true, '2026-12-30T10:00:00.000Z', 'subscribed'],
  ] as const) {
    const { added, calls } = await add('mailchimp', 'receipts@example.com', {
      to: { ...TO, askToConfirm },
      confirmedAt,
    });
    assert.deepEqual(added, { outcome: 'added' });
    assert.deepEqual(
      calls.map(({ body }) => body.status),
      [undefined, status]
    );
    assert.equal(calls[0].url.href, calls[1].url.href);
  }
  // Nobody else gets a state set, someone who left least of all.
  for (const email of ['left@example.com', 'there@example.com'])
    assert.equal((await add('mailchimp', email)).calls.length, 1);
});

test('Kit: someone who left never joins the form', async () => {
  const left = await add('kit', 'left@example.com');
  assert.deepEqual(
    left.calls.map(({ url }) => url.pathname),
    ['/v4/subscribers']
  );
  const joined = await add('kit', 'maya@example.com');
  assert.deepEqual(
    joined.calls.map(({ url }) => url.pathname),
    ['/v4/subscribers', '/v4/forms/101/subscribers']
  );
  assert.deepEqual(joined.calls[0].body, { email_address: 'maya@example.com' });
});

test('MailerLite: the account decides on asking, unless they confirmed here', async () => {
  assert.deepEqual((await add('mailerlite', 'maya@example.com')).last?.body, {
    email: 'maya@example.com',
    groups: ['101'],
  });
  assert.deepEqual(
    (
      await add('mailerlite', 'maya@example.com', {
        confirmedAt: '2026-12-30T10:00:00.000Z',
      })
    ).last?.body,
    {
      email: 'maya@example.com',
      groups: ['101'],
      status: 'active',
      opted_in_at: '2026-12-30 10:00:00',
    }
  );
});

test('Klaviyo: read first, and consent is passed on only for who hasn’t left', async () => {
  for (const email of ['left@example.com', 'held@example.com']) {
    const { added, calls } = await add('klaviyo', email);
    assert.deepEqual(added, { outcome: 'left' });
    assert.deepEqual(
      calls.map(({ method }) => method),
      ['GET'],
      'the call that takes an unsubscribe back is never made'
    );
  }
  const { calls, last } = await add('klaviyo', 'maya@example.com');
  assert.deepEqual(
    calls.map(({ method }) => method),
    ['GET', 'POST']
  );
  const { attributes, relationships } = last!.body.data;
  assert.equal(relationships.list.data.id, '101');
  assert.equal(attributes.historical_import, undefined);
  assert.deepEqual(attributes.profiles.data[0].attributes, {
    email: 'maya@example.com',
    subscriptions: { email: { marketing: { consent: 'SUBSCRIBED' } } },
  });
  // What can't be read is tried again, never guessed at.
  assert.deepEqual(
    await addPerson(
      'klaviyo',
      keyOf('klaviyo'),
      TO,
      { email: 'maya@example.com', confirmedAt: null },
      (async (_: string, init: RequestInit) => {
        assert.equal(init.method, 'GET');
        return Response.json({ data: [{ attributes: {} }] });
      }) as unknown as typeof fetch
    ),
    { outcome: 'down' }
  );
});

test('Klaviyo: who confirmed here isn’t asked again by a list that asks', async () => {
  const confirmedAt = '2026-12-30T10:00:00.000Z';
  const sent = async (listId: string) =>
    (
      await add('klaviyo', 'maya@example.com', {
        confirmedAt,
        to: { ...TO, listId },
      })
    ).last?.body.data.attributes;
  const asks = await sent('102');
  assert.equal(asks.historical_import, true);
  assert.equal(
    asks.profiles.data[0].attributes.subscriptions.email.marketing.consented_at,
    confirmedAt
  );
  // A list that doesn't ask keeps its welcome emails.
  assert.equal((await sent('101')).historical_import, undefined);
});

test('beehiiv: asked to confirm as the owner chose, and never brought back', async () => {
  const sent = async (askToConfirm: boolean, confirmedAt: string | null) =>
    (
      await add('beehiiv', 'maya@example.com', {
        confirmedAt,
        to: { ...TO, askToConfirm },
      })
    ).last?.body;
  assert.deepEqual(await sent(false, null), {
    email: 'maya@example.com',
    reactivate_existing: false,
    double_opt_override: 'not_set',
    utm_source: 'Levuche',
  });
  assert.equal((await sent(true, null)).double_opt_override, 'on');
  assert.equal(
    (await sent(true, '2026-12-30T10:00:00.000Z')).double_opt_override,
    'off'
  );
});

test('a tool’s own wait is kept to, within a day', () => {
  const now = Date.parse('2026-12-30T10:00:00.000Z');
  const asked = (headers: Record<string, string>) =>
    waitAsked(new Headers(headers), now);
  assert.equal(asked({ 'retry-after': '119' }), 119);
  assert.equal(asked({ 'retry-after': 'Wed, 30 Dec 2026 10:02:00 GMT' }), 120);
  assert.equal(asked({ 'ratelimit-reset': String(now / 1000 + 42) }), 42);
  assert.equal(asked({ 'retry-after': '999999999' }), 86_400);
  for (const headers of [
    {},
    { 'retry-after': 'soon' },
    { 'retry-after': '-5' },
    { 'ratelimit-reset': String(now / 1000 - 5) },
  ])
    assert.equal(asked(headers as Record<string, string>), undefined);
});

test('an answer that can’t be read is no answer, never an account with no lists', async () => {
  for (const [body, headers] of [
    ['{}', { 'content-length': '900000000' }],
    ['<html>', {}],
    ['', {}],
    ['{"message":"Hello"}', {}],
  ] as [string, Record<string, string>][])
    for (const tool of IDS)
      assert.deepEqual(
        await checkKey(
          tool,
          keyOf(tool),
          (async () =>
            new Response(body, { headers })) as unknown as typeof fetch
        ),
        { ok: false, why: 'down' },
        `${tool} ${body}`
      );
});
