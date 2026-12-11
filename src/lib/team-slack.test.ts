// The team's Slack post for a lead move: its words, and that it's only ever
// sent to a whole Slack webhook. Run with `npm test`. Made-up data only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  leadMoveText,
  postToTeamSlack,
  tellTeamLeadMoved,
} from './team-slack.ts';

const HOOK = 'https://hooks.slack.com/services/T000/B000/XXXX';
const APP = 'https://app.example.test';

function fakeFetch(status = 200) {
  const calls: { url: string; body: { text: string } }[] = [];
  const send = (async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init.body)) });
    return new Response('ok', { status });
  }) as unknown as typeof fetch;
  return { calls, send };
}

test('a move by a team member names the lead, both statuses and who', () => {
  const text = leadMoveText(
    {
      leadId: 'lead-1',
      name: 'Sample Creator',
      from: 'showcase_ready',
      to: 'messaged',
      actor: { userId: 'u1', via: 'person', name: 'Sam' },
    },
    APP
  );
  assert.equal(
    text,
    `*<${APP}/staff/leads/lead-1|Sample Creator>*: Showcase ready → *Messaged*\nBy Sam`
  );
});

test('an agent, Levuche itself and a reason read as such', () => {
  assert.match(
    leadMoveText(
      {
        leadId: 'l',
        name: 'X',
        from: 'researched',
        to: 'qualified',
        actor: { userId: 'u1', via: 'agent', name: 'Sam' },
      },
      APP
    ),
    /By an agent for Sam$/
  );
  const claimed = leadMoveText(
    {
      leadId: 'l',
      name: 'X',
      from: 'messaged',
      to: 'claimed',
      actor: { userId: 'system', via: 'system' },
      note: 'The creator claimed the showcase',
    },
    APP
  );
  assert.match(
    claimed,
    /\*Claimed\*\nBy Levuche, from the showcase\n> The creator claimed the showcase$/
  );
  assert.match(
    leadMoveText(
      {
        leadId: 'l',
        name: 'X',
        from: 'messaged',
        to: 'on_hold',
        actor: { userId: 'u1', via: 'person' },
      },
      APP
    ),
    /By a team member$/
  );
});

test('names and reasons can’t make links or mentions in Slack', () => {
  const text = leadMoveText(
    {
      leadId: 'a/b',
      name: '<!channel> & <https://x.test|y>',
      from: 'messaged',
      to: 'rejected',
      actor: { userId: 'u1', via: 'person', name: '<@U1>' },
      note: '<!here>\nsecond line',
    },
    APP
  );
  assert.ok(!/<!channel>|<!here>|<@U1>|<https:\/\/x/.test(text));
  assert.match(text, /staff\/leads\/a%2Fb\|/);
  assert.match(text, /&lt;!channel&gt; &amp;/);
  assert.match(text, /> &lt;!here&gt; second line$/);
});

test('posts only to a whole Slack incoming webhook', async () => {
  const { calls, send } = fakeFetch();
  assert.equal(await postToTeamSlack('hi', undefined, send), false);
  assert.equal(await postToTeamSlack('hi', '', send), false);
  assert.equal(
    await postToTeamSlack('hi', 'https://evil.test/services/a/b/c', send),
    false
  );
  assert.equal(
    await postToTeamSlack('hi', 'https://hooks.slack.com/workflows/a/b', send),
    false
  );
  assert.equal(calls.length, 0);
  assert.equal(await postToTeamSlack('hi', HOOK, send), true);
  assert.deepEqual(calls, [
    { url: HOOK, body: { text: 'hi', unfurl_links: false } },
  ]);
});

test('a refused or failed post answers false and never throws', async () => {
  assert.equal(await postToTeamSlack('hi', HOOK, fakeFetch(404).send), false);
  const broken = (async () => {
    throw new TypeError('network');
  }) as unknown as typeof fetch;
  assert.equal(await postToTeamSlack('hi', HOOK, broken), false);
});

test('a lead that didn’t move posts nothing', async () => {
  const { calls, send } = fakeFetch();
  const move = {
    leadId: 'l',
    name: 'X',
    actor: { userId: 'u1', via: 'person' as const },
  };
  assert.equal(
    await tellTeamLeadMoved(
      { ...move, from: 'messaged', to: 'messaged' },
      HOOK,
      send
    ),
    false
  );
  assert.equal(
    await tellTeamLeadMoved(
      { ...move, from: 'messaged', to: 'replied' },
      HOOK,
      send
    ),
    true
  );
  assert.equal(calls.length, 1);
});
