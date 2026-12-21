// Each section's own rule for its link (#249), with @levuche/ui's own
// parsers: what the editor shows under the box, what Publish lists and
// what agents are told. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const {
  isBookingPage,
  sectionFieldProblem,
  sectionLinkProblems,
  sectionRuledSettings,
  shortProfileService,
  shortShareService,
} = await import('./section-links.ts');
const { blockProblems, settingsProblems } = await import('./blocks.ts');

const problem = (type: string, name: string, value: string, props = {}) =>
  sectionFieldProblem(type, props, name, value);

test('a link each section plays has no problem', () => {
  for (const [type, name, link] of [
    ['youtube-video', 'video', 'https://youtu.be/dQw4w9WgXcQ'],
    ['youtube-video', 'video', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'],
    [
      'spotify-embed',
      'url',
      'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC?si=abc',
    ],
    ['soundcloud-embed', 'url', 'https://soundcloud.com/riya/mornings'],
    [
      'apple-music-embed',
      'url',
      'https://music.apple.com/us/album/morning/1440857781',
    ],
    ['deezer-embed', 'url', 'https://www.deezer.com/track/3135556'],
    [
      'amazon-music-embed',
      'url',
      'https://music.amazon.in/albums/B0ABCDEFGH?trackAsin=B0HGFEDCBA',
    ],
    [
      'tiktok-video',
      'url',
      'https://www.tiktok.com/@riya/video/7234567890123456789',
    ],
    ['instagram-post', 'url', 'https://www.instagram.com/reel/CxYz123AbC/'],
    [
      'calendar-embed',
      'src',
      'https://calendar.google.com/calendar/embed?src=riya%40example.com',
    ],
    [
      'ticket-embed',
      'src',
      'https://www.eventbrite.com/e/bread-class-tickets-123456789012',
    ],
    ['booking-embed', 'src', 'https://calendly.com/riya/30min'],
  ])
    assert.equal(problem(type, name, link), null, `${type} ${link}`);
});

test('an empty or unsafe link is left to the other checks', () => {
  assert.equal(problem('youtube-video', 'video', ''), null);
  assert.equal(problem('youtube-video', 'video', '   '), null);
  // blocks.ts already says "isn't a link" for these.
  assert.equal(problem('youtube-video', 'video', 'javascript:alert(1)'), null);
  assert.equal(problem('spotify-embed', 'url', 'not a link'), null);
  // A setting no rule covers, and a section with no rule.
  assert.equal(problem('youtube-video', 'title', 'https://example.com'), null);
  assert.equal(problem('link-list', 'href', 'https://example.com'), null);
});

test('a YouTube section says what kind of link it was given', () => {
  assert.match(
    problem('youtube-video', 'video', 'https://www.youtube.com/@riyabakes') ??
      '',
    /YouTube channel, not a video\. For a channel, use a Social card/
  );
  assert.match(
    problem(
      'youtube-video',
      'video',
      'https://www.youtube.com/playlist?list=PL123'
    ) ?? '',
    /YouTube list can’t play here\. Use a public playlist’s link/
  );
  // A playlist's own link plays it, from its first video (ui 0.25.0).
  assert.equal(
    problem(
      'youtube-video',
      'video',
      'https://www.youtube.com/playlist?list=PLabcdefghijklmnop'
    ),
    null
  );
  assert.match(
    problem(
      'youtube-video',
      'video',
      'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC'
    ) ?? '',
    /That’s a Spotify link, not YouTube\. Paste it on the page/
  );
  assert.match(
    problem('youtube-video', 'video', 'https://example.com/video') ?? '',
    /isn’t a YouTube video link\. Copy it from the video’s Share button/
  );
});

test('a player says when its link is a short Share link, another service or a profile', () => {
  assert.match(
    problem('spotify-embed', 'url', 'https://spotify.link/abc123') ?? '',
    /short Share link, which can’t play here\. .*full Spotify link/
  );
  assert.match(
    problem('tiktok-video', 'url', 'https://www.tiktok.com/t/ZT8abc/') ?? '',
    /short Share link.*full TikTok link/
  );
  assert.match(
    problem(
      'spotify-embed',
      'url',
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
    ) ?? '',
    /That’s a YouTube link, not Spotify/
  );
  assert.match(
    problem('instagram-post', 'url', 'https://www.instagram.com/riya/') ?? '',
    /That’s an Instagram profile\. For a profile, use a Social card/
  );
  assert.match(
    problem('tiktok-video', 'url', 'https://www.tiktok.com/@riya') ?? '',
    /That’s a TikTok profile/
  );
  assert.match(
    problem('apple-music-embed', 'url', 'https://example.com/song') ?? '',
    /That isn’t an Apple Music link that plays here\. Use a song, album or playlist link from music\.apple\.com\./
  );
  // Amazon Music (#1245): an artist's page has no player.
  assert.match(
    problem(
      'amazon-music-embed',
      'url',
      'https://music.amazon.com/artists/B0ABCDEFGH/riya'
    ) ?? '',
    /That isn’t an Amazon Music link that plays here\. Use a song, album or playlist link from music\.amazon\.com or its site for your country\./
  );
});

test('a calendar, tickets or booking page needs https', () => {
  assert.match(
    problem('calendar-embed', 'src', 'http://example.com/cal') ?? '',
    /https:\/\//
  );
  assert.match(
    problem('ticket-embed', 'src', 'http://example.com/tix') ?? '',
    /https:\/\//
  );
  assert.match(
    problem('booking-embed', 'src', 'http://calendly.com/riya') ?? '',
    /https:\/\//
  );
});

test('a Message card checks its number, username or address by channel', () => {
  const to = (channel: string, value: string) =>
    problem('message-card', 'to', value, { channel });
  assert.equal(to('whatsapp', '+44 20 7946 0000'), null);
  assert.equal(to('telegram', 'riyabakes'), null);
  assert.equal(to('email', 'riya@example.com'), null);
  assert.match(to('whatsapp', 'riya') ?? '', /“riya” isn’t a phone number/);
  assert.match(to('sms', 'call me') ?? '', /isn’t a phone number/);
  assert.match(to('telegram', 'ab') ?? '', /isn’t a Telegram username/);
  assert.match(to('messenger', 'a b') ?? '', /isn’t a Messenger username/);
  assert.match(to('email', 'riya') ?? '', /isn’t an email address/);
  // No channel yet: nothing to check against.
  assert.equal(problem('message-card', 'to', 'riya'), null);
});

test('the settings each rule reads, and every problem a section has', () => {
  assert.deepEqual(sectionRuledSettings('youtube-video'), ['video']);
  assert.deepEqual(sectionRuledSettings('spotify-embed'), ['url']);
  assert.deepEqual(sectionRuledSettings('message-card'), ['to', 'channel']);
  assert.deepEqual(sectionRuledSettings('text-block'), []);
  assert.equal(
    sectionLinkProblems('youtube-video', { video: 'https://example.com' })
      .length,
    1
  );
  assert.deepEqual(
    sectionLinkProblems('youtube-video', {
      video: 'https://youtu.be/dQw4w9WgXcQ',
    }),
    []
  );
  assert.deepEqual(sectionLinkProblems('youtube-video', null), []);
});

test('Publish lists a section whose link its player can’t use', () => {
  const problems = blockProblems('youtube-video', {
    video: 'https://www.youtube.com/@riyabakes',
  });
  assert.ok(
    problems.some((p) => /YouTube channel/.test(p)),
    problems.join('\n')
  );
});

test('an agent’s change is checked against the section as it will be', () => {
  // Changing the channel alone checks the number already there.
  const problems = settingsProblems(
    'message-card',
    { channel: 'whatsapp' },
    { channel: 'telegram', to: 'riyabakes' }
  );
  assert.equal(problems.length, 1);
  assert.match(problems[0], /“riyabakes” isn’t a phone number/);
  assert.deepEqual(
    settingsProblems(
      'message-card',
      { channel: 'telegram' },
      { channel: 'whatsapp', to: 'riyabakes' }
    ),
    []
  );
  // A change that doesn't touch the link isn't held up by it.
  assert.deepEqual(
    settingsProblems(
      'youtube-video',
      { title: 'Hi' },
      { video: 'https://example.com' }
    ),
    []
  );
});

test('only a booking service’s https page is a booking page', () => {
  for (const link of [
    'https://calendly.com/riya/30min',
    'https://cal.com/riya',
    'https://riya.as.me/',
    'https://riya.youcanbook.me/',
    'https://book.squareup.com/appointments/abc123',
    'https://squareup.com/appointments/book/abc123',
    'https://calendar.app.google/AbCdEf123',
    'https://calendar.google.com/calendar/appointments/schedules/AcZssZ1',
    'https://outlook.office365.com/book/RiyaBakes@riya.com/',
    'https://meetings.hubspot.com/riya',
    'https://topmate.io/riya',
  ])
    assert.equal(isBookingPage(link), true, link);
  for (const link of [
    'http://calendly.com/riya',
    'https://example.com/book',
    'https://notcalendly.com/riya',
    'https://calendly.com.example.net/riya',
    'https://squareup.com/shop',
    'https://calendar.google.com/calendar/embed?src=riya',
    'https://doodle.com/poll/abc',
    'not a link',
  ])
    assert.equal(isBookingPage(link), false, link);
});

test('short Share links are told apart from full ones', () => {
  assert.equal(shortShareService('https://spotify.link/abc123'), 'spotify');
  assert.equal(shortShareService('https://spoti.fi/abc'), 'spotify');
  assert.equal(
    shortShareService('https://on.soundcloud.com/abc'),
    'soundcloud'
  );
  assert.equal(shortShareService('https://vm.tiktok.com/ZM8abc/'), 'tiktok');
  assert.equal(shortShareService('https://www.tiktok.com/t/ZT8abc/'), 'tiktok');
  assert.equal(shortShareService('https://link.deezer.com/s/abc'), 'deezer');
  assert.equal(
    shortShareService('https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC'),
    null
  );
  assert.equal(
    shortShareService('https://www.tiktok.com/@riya/video/7234567890123456789'),
    null
  );
  assert.equal(shortShareService('not a link'), null);
});

test('a profile’s short Share link is known by its platform (#12)', () => {
  assert.equal(shortProfileService('https://pin.it/1AbCdEf'), 'pinterest');
  assert.equal(
    shortProfileService('https://www.facebook.com/share/1AbCdEfGh/'),
    'facebook'
  );
  assert.equal(
    shortProfileService('https://m.facebook.com/share/1AbCdEfGh'),
    'facebook'
  );
  for (const link of [
    // A post's, a reel's or a video's Share link never leads to a profile.
    'https://www.facebook.com/share/p/1AbCdEfGh/',
    'https://www.facebook.com/share/r/1AbCdEfGh/',
    'https://www.facebook.com/share/v/1AbCdEfGh/',
    'https://www.facebook.com/riya.bakes',
    'https://www.pinterest.com/riyabakes/',
    'https://pin.it/',
    'https://spotify.link/abc123',
    'not a link',
  ])
    assert.equal(shortProfileService(link), null, link);
  // A player's short link stays a player's.
  assert.equal(shortProfileService('https://vm.tiktok.com/ZM8abc/'), null);
});
