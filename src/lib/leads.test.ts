// The lead dashboard's rules: reading accounts from what the team pastes,
// and which status moves each person or agent can make. Run with `npm test`.
// Test data is made up: no real creator is named here.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  allowedMoves,
  cleanDate,
  cleanText,
  moveProblem,
  parseAccount,
  parseFollowers,
  shortCount,
  type LeadActor,
} from './leads.ts';

const team: LeadActor = { userId: 'u-team', via: 'person' };
const admin: LeadActor = { userId: 'u-admin', via: 'person', admin: true };
const agent: LeadActor = { userId: 'u-team', via: 'agent', clientId: 'c1' };

function key(input: string, platform?: Parameters<typeof parseAccount>[1]) {
  const r = parseAccount(input, platform);
  assert.ok(r.ok, `${input}: ${r.ok ? '' : r.problem}`);
  return `${r.account.platform}:${r.account.handle}`;
}

test('A1: an Instagram link fills the platform and handle', () => {
  const r = parseAccount('https://www.instagram.com/test.creator_01/');
  assert.deepEqual(r, {
    ok: true,
    account: {
      platform: 'instagram',
      handle: 'test.creator_01',
      url: 'https://www.instagram.com/test.creator_01/',
    },
  });
});

test('A4: every way of typing one Instagram account is the same', () => {
  const forms = [
    'test.creator_01',
    '@test.creator_01',
    'Test.Creator_01',
    'https://instagram.com/Test.Creator_01',
    'https://www.instagram.com/test.creator_01/?igsh=abc123',
    'https://m.instagram.com/test.creator_01/',
    'instagram.com/@test.creator_01/',
    'HTTPS://WWW.INSTAGRAM.COM/TEST.CREATOR_01//',
  ];
  for (const form of forms)
    assert.equal(key(form, 'instagram'), 'instagram:test.creator_01', form);
  // Without a platform picked, a link still says which one it is.
  assert.equal(key(forms[4]), 'instagram:test.creator_01');
});

test('A5: each YouTube address form is caught when typed differently', () => {
  assert.equal(
    key('https://www.youtube.com/@TestChannel'),
    'youtube:testchannel'
  );
  assert.equal(key('youtube.com/@testchannel/videos'), 'youtube:testchannel');
  assert.equal(key('@TestChannel', 'youtube'), 'youtube:testchannel');
  assert.equal(
    key('https://m.youtube.com/c/TestChannel'),
    'youtube:c/testchannel'
  );
  const id = 'UCabcdefghijklmnopqrstuv';
  const r = parseAccount(`https://www.youtube.com/channel/${id}?si=x`);
  assert.ok(r.ok);
  assert.equal(r.account.handle, `channel/${id.toLowerCase()}`);
  // The channel id is case sensitive in its address.
  assert.equal(r.account.url, `https://www.youtube.com/channel/${id}`);
  assert.equal(parseAccount('https://www.youtube.com/watch?v=abc').ok, false);
});

test('other platforms come out in one form', () => {
  assert.equal(key('https://twitter.com/Test_X'), 'x:test_x');
  assert.equal(key('https://mobile.x.com/test_x/status/1'), 'x:test_x');
  assert.equal(
    key('https://www.tiktok.com/@Test.Tok?lang=en'),
    'tiktok:test.tok'
  );
  assert.equal(
    key('https://www.threads.net/@test.creator_01'),
    'threads:test.creator_01'
  );
  assert.equal(
    key('https://www.linkedin.com/in/Test-Person-1/'),
    'linkedin:in/test-person-1'
  );
  assert.equal(key('test-person-1', 'linkedin'), 'linkedin:in/test-person-1');
  assert.equal(
    key('https://www.facebook.com/profile.php?id=100012345'),
    'facebook:id:100012345'
  );
  assert.equal(key('https://www.facebook.com/TestPage/'), 'facebook:testpage');
  assert.equal(key('https://Example.com/About/'), 'website:example.com/about');
  assert.equal(key('www.example.com'), 'website:example.com');
  assert.equal(key('Hello@Example.com'), 'email:hello@example.com');
  assert.equal(
    key('mailto:hello@example.com', 'email'),
    'email:hello@example.com'
  );
});

test('A7: a link on another platform than the one picked is refused', () => {
  const r = parseAccount('https://www.youtube.com/@testchannel', 'instagram');
  assert.deepEqual(r, {
    ok: false,
    problem: 'That is a YouTube link, not Instagram.',
  });
  assert.equal(parseAccount('https://example.com/x', 'instagram').ok, false);
  assert.equal(
    parseAccount('https://www.instagram.com/x_y', 'website').ok,
    false
  );
});

test('A8: only web addresses are saved, and handles have their shape', () => {
  for (const input of [
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    'ftp://example.com/file',
    'data:text/html,<script>alert(1)</script>',
    'https://user:pass@example.com',
  ])
    assert.equal(parseAccount(input).ok, false, input);
  assert.equal(
    parseAccount('<script>alert(1)</script>', 'instagram').ok,
    false
  );
  assert.equal(parseAccount('https://www.instagram.com/p/abc123/').ok, false);
  assert.equal(parseAccount('someone', null).ok, false);
  assert.equal(parseAccount('', 'instagram').ok, false);
});

test('text is kept as typed, without control characters', () => {
  assert.equal(cleanText('  Ana <b>Lee</b> 🌸 \u0000'), 'Ana <b>Lee</b> 🌸');
  assert.equal(cleanText('مرحبا'), 'مرحبا');
  assert.equal(cleanText('a\r\nb', true), 'a\nb');
  assert.equal(cleanText('a\nb'), 'a b');
  assert.equal(cleanText('   '), null);
  assert.equal(cleanText(3), null);
  assert.equal(cleanDate('2026-12-31'), '2026-12-31');
  assert.equal(cleanDate('2026-02-30'), null);
  assert.equal(cleanDate('31/12/2026'), null);
});

test('follower counts as people type them', () => {
  assert.equal(parseFollowers('12,400'), 12400);
  assert.equal(parseFollowers('12.5k'), 12500);
  assert.equal(parseFollowers('1.2M'), 1200000);
  assert.equal(parseFollowers(''), null);
  assert.equal(parseFollowers('lots'), 'bad');
  assert.equal(parseFollowers(-1), 'bad');
  assert.equal(shortCount(12400), '12K');
  assert.equal(shortCount(1250), '1.3K');
  assert.equal(shortCount(1200000), '1.2M');
});

test('B1: the work moves forward one step at a time', () => {
  const path = [
    'researched',
    'qualified',
    'page_created',
    'page_ready',
    'showcase_ready',
  ] as const;
  for (let i = 1; i < path.length; i++) {
    assert.equal(moveProblem(path[i - 1], path[i], agent), null);
    assert.equal(moveProblem(path[i - 1], path[i], team), null);
  }
});

test('B2: a move that isn’t allowed is refused and not offered', () => {
  assert.match(moveProblem('researched', 'claimed', team)!, /showcase itself/);
  assert.match(moveProblem('researched', 'page_ready', team)!, /can't go/);
  assert.ok(!allowedMoves('researched', team).includes('claimed'));
  assert.ok(!allowedMoves('researched', team).includes('expired'));
  assert.deepEqual(allowedMoves('claimed', team), ['do_not_contact']);
});

test('B3: rejected, on hold and do not contact need a reason', () => {
  for (const to of ['rejected', 'on_hold', 'do_not_contact'] as const) {
    assert.match(moveProblem('researched', to, team)!, /Say why/);
    assert.match(moveProblem('researched', to, team, '  ')!, /Say why/);
    assert.equal(moveProblem('researched', to, team, 'Has a link page'), null);
  }
});

test('B5: an agent is refused the statuses only a person sets', () => {
  for (const to of ['replied', 'declined', 'do_not_contact'] as const)
    assert.match(
      moveProblem('messaged', to, agent, 'reason here')!,
      /Only a team member/
    );
  assert.deepEqual(allowedMoves('messaged', agent), ['on_hold']);
  assert.ok(!allowedMoves('researched', agent).includes('do_not_contact'));
  // B6: a person can.
  assert.equal(moveProblem('showcase_ready', 'messaged', team), null);
  assert.equal(moveProblem('messaged', 'replied', team), null);
});

test('B5: an agent marks messaged once the DM went out, saying where', () => {
  assert.ok(allowedMoves('showcase_ready', agent).includes('messaged'));
  for (const note of [undefined, null, '', '  ', 'ig'])
    assert.match(
      moveProblem('showcase_ready', 'messaged', agent, note)!,
      /Say where the message went/
    );
  assert.equal(
    moveProblem(
      'showcase_ready',
      'messaged',
      agent,
      'Instagram DM from team_account'
    ),
    null
  );
  // Still only from showcase_ready, like a person.
  assert.match(
    moveProblem('page_ready', 'messaged', agent, 'Instagram DM')!,
    /can't go from Page ready to Messaged/
  );
  assert.match(
    moveProblem('messaged', 'messaged', agent, 'Instagram DM')!,
    /already Messaged/
  );
});

test('B10: only an admin lifts do not contact, with a reason', () => {
  assert.deepEqual(allowedMoves('do_not_contact', team), []);
  assert.match(
    moveProblem('do_not_contact', 'researched', team, 'ok now')!,
    /Only an admin/
  );
  assert.match(
    moveProblem('do_not_contact', 'researched', admin)!,
    /contacted again/
  );
  assert.equal(
    moveProblem('do_not_contact', 'researched', admin, 'Creator wrote to us'),
    null
  );
});
