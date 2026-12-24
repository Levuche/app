// Which block a link pasted into the page editor becomes (#12), with
// @levuche/ui's own parsers. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const {
  componentChoice,
  linkChoices,
  linkFromPaste,
  mapPlace,
  messageLink,
  NOT_A_PROFILE,
  socialProfile,
  youtubeStart,
} = await import('./paste-link.ts');
const { componentLink } = await import('@levuche/ui');
const { blockProblems, isEditorBlock, READ_BLOCKS, readyProps, savedProps } =
  await import('./blocks.ts');

const types = (text: string) => linkChoices(text).map((c) => c.type);

test('text that is not one link to a web page adds nothing', () => {
  for (const text of [
    '',
    '   ',
    'Fresh bread every Saturday',
    'see https://example.com',
    'https://example.com and more',
    '/about',
    'riya@example.com',
    'v1.2',
    'localhost:3000',
    'bread.',
    '.example.com',
    'exa_mple.com/cakes',
    '#links',
    'mailto:riya@example.com',
    'javascript:alert(1)',
    'java\tscript:alert(1)',
    'https://localhost/admin',
    'https:/example.com',
    'ftp://example.com/file',
    `https://example.com/${'a'.repeat(2100)}`,
  ]) {
    assert.deepEqual(linkChoices(text), [], text);
  }
});

test('a link is read without the spaces around it', () => {
  assert.equal(
    linkFromPaste('  https://example.com/cakes\n'),
    'https://example.com/cakes'
  );
});

test('a link typed without https:// is read with it (#12)', () => {
  assert.equal(linkFromPaste('example.com'), 'https://example.com');
  assert.equal(
    linkFromPaste('www.example.com/cakes?size=big'),
    'https://www.example.com/cakes?size=big'
  );
  assert.equal(
    linkFromPaste('instagram.com/riya.bakes'),
    'https://instagram.com/riya.bakes'
  );
  assert.deepEqual(types('youtu.be/dQw4w9WgXcQ'), ['youtube-video']);
  assert.deepEqual(types('instagram.com/riya.bakes'), [
    'social-card',
    'link-list',
  ]);
  // The share parts are still dropped (#290).
  assert.equal(
    linkFromPaste('open.spotify.com/album/1A2GTWGtFfWp7KSQTwWOyo?si=abc'),
    'https://open.spotify.com/album/1A2GTWGtFfWp7KSQTwWOyo'
  );
});

test('a YouTube video becomes a video, filled in with the link', () => {
  for (const link of [
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://youtu.be/dQw4w9WgXcQ',
  ]) {
    assert.deepEqual(linkChoices(link), [
      {
        type: 'youtube-video',
        label: 'Video',
        hint: 'Plays in your page',
        props: { video: link },
      },
    ]);
  }
  // A Short plays upright.
  assert.deepEqual(
    linkChoices('https://www.youtube.com/shorts/dQw4w9WgXcQ')[0].props,
    { video: 'https://www.youtube.com/shorts/dQw4w9WgXcQ', vertical: true }
  );
});

test('a YouTube link with a start time keeps it (#12)', () => {
  const cases: [string, number][] = [
    ['https://youtu.be/dQw4w9WgXcQ?t=95', 95],
    ['https://youtu.be/dQw4w9WgXcQ?t=95s', 95],
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m35s', 95],
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1h2m3s', 3723],
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=2m', 120],
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ#t=40', 40],
    ['https://www.youtube.com/embed/dQw4w9WgXcQ?start=30', 30],
    ['https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=10', 10],
  ];
  for (const [link, start] of cases) {
    assert.equal(youtubeStart(link), start, link);
    assert.deepEqual(linkChoices(link)[0].props, { video: link, start }, link);
  }
  // A link with no start, one at 0 or one that can't be read starts at the
  // beginning, as before.
  for (const link of [
    'https://youtu.be/dQw4w9WgXcQ',
    'https://youtu.be/dQw4w9WgXcQ?t=0',
    'https://youtu.be/dQw4w9WgXcQ?t=soon',
    'https://youtu.be/dQw4w9WgXcQ?t=1x',
    'https://youtu.be/dQw4w9WgXcQ?t=',
  ]) {
    assert.equal(youtubeStart(link), undefined, link);
    assert.deepEqual(linkChoices(link)[0].props, { video: link }, link);
  }
  // A Short starts where its link says too.
  assert.deepEqual(
    linkChoices('https://www.youtube.com/shorts/dQw4w9WgXcQ?t=5')[0].props,
    {
      video: 'https://www.youtube.com/shorts/dQw4w9WgXcQ?t=5',
      vertical: true,
      start: 5,
    }
  );
});

test('music, posts and recordings go to the player that takes them', () => {
  const cases: [string, string][] = [
    ['https://open.spotify.com/album/1A2GTWGtFfWp7KSQTwWOyo', 'spotify-embed'],
    ['https://soundcloud.com/riya/morning-song', 'soundcloud-embed'],
    [
      'https://music.apple.com/us/album/morning/1440857781',
      'apple-music-embed',
    ],
    ['https://www.deezer.com/en/album/302127', 'deezer-embed'],
    ['https://music.amazon.com/albums/B0ABCDEFGH', 'amazon-music-embed'],
    ['https://music.amazon.co.uk/playlists/B0ABCDEFGH', 'amazon-music-embed'],
    ['https://www.tiktok.com/@riya/video/7234567890123456789', 'tiktok-video'],
    ['https://www.instagram.com/p/CxYz123AbC/', 'instagram-post'],
    ['https://vimeo.com/76979871', 'link-embed'],
  ];
  for (const [link, type] of cases) {
    const choices = linkChoices(link);
    assert.equal(choices.length, 1, link);
    assert.equal(choices[0].type, type, link);
    assert.deepEqual(choices[0].props, { url: link });
  }
});

test('an Amazon Music artist or podcast stays a link (#1245)', () => {
  for (const link of [
    'https://music.amazon.com/artists/B0ABCDEFGH/riya',
    'https://music.amazon.com/podcasts/0123abcd-45ef-6789-abcd-ef0123456789/a-show',
  ])
    assert.ok(
      !linkChoices(link).some((choice) => choice.type === 'amazon-music-embed'),
      link
    );
});

test('a public calendar and an event page become a calendar and tickets', () => {
  assert.deepEqual(
    types(
      'https://calendar.google.com/calendar/embed?src=riya%40example.com&ctz=Asia%2FKolkata'
    ),
    ['calendar-embed']
  );
  assert.deepEqual(
    types('https://www.eventbrite.com/e/bread-class-tickets-123456789012'),
    ['ticket-embed']
  );
});

test('a social profile offers a card or a link', () => {
  const choices = linkChoices('https://www.youtube.com/@riyabakes');
  assert.deepEqual(
    choices.map((c) => [c.type, c.label]),
    [
      ['social-card', 'YouTube card'],
      ['latest-videos', 'Latest videos'],
      ['link-list', 'Link'],
    ]
  );
  assert.deepEqual(choices[0].props, {
    platform: 'youtube',
    handle: 'riyabakes',
    href: 'https://www.youtube.com/@riyabakes',
  });
  assert.deepEqual(choices[1].props, {
    channel: 'https://www.youtube.com/@riyabakes',
  });
  assert.deepEqual(choices[2].props, {
    links: [{ label: 'YouTube', href: 'https://www.youtube.com/@riyabakes' }],
  });

  assert.deepEqual(socialProfile('https://instagram.com/riya.bakes/'), {
    platform: 'instagram',
    handle: 'riya.bakes',
  });
  assert.deepEqual(socialProfile('https://github.com/riya'), {
    platform: 'github',
    handle: 'riya',
  });
  assert.deepEqual(socialProfile('https://www.linkedin.com/in/riya-k'), {
    platform: 'linkedin',
    handle: 'riya-k',
  });
  assert.deepEqual(socialProfile('https://riyabakes.substack.com/'), {
    platform: 'substack',
    handle: 'riyabakes',
  });
});

test('work a live section can read is offered as it (#253)', () => {
  const first = (link: string) => {
    const [choice] = linkChoices(link);
    return [choice.type, choice.props];
  };
  const repo = 'https://github.com/riya/bread-timer';
  assert.deepEqual(first(repo), ['repo-card', { repo }]);
  const pkg = 'https://www.npmjs.com/package/bread-timer';
  assert.deepEqual(first(pkg), ['package-stats', { package: pkg }]);
  // A page inside a repository isn't the repository.
  assert.equal(first(`${repo}/issues/3`)[0], 'link-list');
  // A feed may be a blog's or a podcast's; a page may not be one at all.
  assert.deepEqual(
    linkChoices('https://blog.example.com/feed').map((c) => c.type),
    ['latest-posts', 'podcast-episodes', 'link-card', 'link-list', 'qr-code']
  );
  assert.equal(first('https://blog.example.com/about')[0], 'link-list');
  assert.deepEqual(
    linkChoices('https://riyabakes.substack.com/').map((c) => c.type),
    ['social-card', 'latest-posts', 'link-list']
  );
});

test('a page that only looks like a profile is a plain link', () => {
  assert.equal(socialProfile('https://github.com/riya/bread-timer'), null);
  assert.equal(socialProfile('https://instagram.example.com/riya'), null);
  assert.equal(socialProfile('https://example.com/@riya'), null);
  assert.equal(socialProfile('https://x.com/riya/status/1234567890'), null);
  assert.equal(socialProfile('https://pin.it/1AbCdEf'), null);
});

test('a platform’s own pages are not profiles, but plain links (#12)', () => {
  const pages = [
    'https://x.com/home',
    'https://x.com/explore',
    'https://x.com/i/bookmarks',
    'https://x.com/intent/post?text=hi',
    'https://x.com/search?q=bread',
    'https://x.com/settings',
    'https://x.com/notifications',
    'https://x.com/messages',
    'https://twitter.com/home',
    'https://www.instagram.com/explore/',
    'https://www.instagram.com/explore/tags/bread/',
    'https://www.instagram.com/accounts/login/',
    'https://www.instagram.com/direct/inbox/',
    'https://www.facebook.com/groups/1234567890',
    'https://www.facebook.com/groups/breadlovers/',
    'https://www.facebook.com/profile.php?id=100012345678901',
    'https://www.facebook.com/marketplace',
    'https://www.facebook.com/watch',
    'https://www.facebook.com/events/1234567890',
    'https://www.facebook.com/share/1AbCdEf/',
    'https://m.facebook.com/home.php',
    'https://github.com/settings',
    'https://github.com/explore',
    'https://github.com/notifications',
    'https://github.com/marketplace',
    'https://www.twitch.tv/directory',
    'https://www.pinterest.com/search/pins/?q=bread',
    'https://www.pinterest.com/ideas/',
    'https://dribbble.com/search/bread',
    'https://t.me/share/url?url=https%3A%2F%2Fexample.com',
  ];
  for (const link of pages) {
    assert.equal(socialProfile(link), null, link);
    const choices = linkChoices(link);
    assert.ok(!types(link).includes('social-card'), link);
    // The plain link's name is the site, never the page's last word.
    assert.equal(choices[0].type, 'link-list', link);
    const [{ label }] = choices[0].props.links as { label: string }[];
    assert.ok(!/profile|home|explore|groups/i.test(label), `${link}: ${label}`);
  }
  assert.deepEqual(
    (
      linkChoices('https://www.facebook.com/profile.php?id=100012345678901')[0]
        .props.links as unknown[]
    )[0],
    {
      label: 'facebook.com',
      href: 'https://www.facebook.com/profile.php?id=100012345678901',
    }
  );
  // Every word in the list is turned away on any platform that reads a
  // handle from the first part of the path.
  for (const word of NOT_A_PROFILE) {
    for (const host of ['x.com', 'www.instagram.com', 'github.com']) {
      const link = `https://${host}/${word}`;
      assert.equal(socialProfile(link), null, link);
    }
  }
});

test('a profile from a phone, a country site or twitter.com is a profile (#12)', () => {
  const cases: [string, string, string][] = [
    ['https://twitter.com/riya', 'x', 'riya'],
    ['https://mobile.twitter.com/riya', 'x', 'riya'],
    ['https://www.x.com/riya', 'x', 'riya'],
    ['https://m.facebook.com/riya.bakes', 'facebook', 'riya.bakes'],
    ['https://m.tiktok.com/@riya', 'tiktok', 'riya'],
    ['https://m.youtube.com/@riyabakes', 'youtube', 'riyabakes'],
    ['https://m.twitch.tv/riya', 'twitch', 'riya'],
    ['https://fr.linkedin.com/in/riya-k', 'linkedin', 'riya-k'],
    ['https://fr.pinterest.com/riya/', 'pinterest', 'riya'],
    [
      'https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv',
      'youtube',
      'UCabcdefghijklmnopqrstuv',
    ],
    ['https://www.threads.com/@riya', 'threads', 'riya'],
    // ui reads these handles itself, so they come with it.
    ['https://www.threads.net/@riya', 'threads', 'riya'],
    [
      'https://bsky.app/profile/riya.bsky.social',
      'bluesky',
      'riya.bsky.social',
    ],
    ['https://mastodon.social/@riya', 'mastodon', 'riya@mastodon.social'],
    [
      'https://www.linkedin.com/company/levuche/',
      'linkedin',
      'company/levuche',
    ],
  ];
  for (const [link, platform, handle] of cases) {
    assert.deepEqual(socialProfile(link), { platform, handle }, link);
    const choices = linkChoices(link);
    assert.equal(choices[0].type, 'social-card', link);
    // The card keeps the link as pasted.
    assert.deepEqual(choices[0].props, { platform, handle, href: link }, link);
  }
  assert.equal(linkChoices('https://twitter.com/riya')[0].label, 'X card');
  // A link typed without https:// from a phone.
  assert.deepEqual(socialProfile(linkFromPaste('m.facebook.com/riya.bakes')!), {
    platform: 'facebook',
    handle: 'riya.bakes',
  });
});

test('any other page is a link first, or a card, map or code', () => {
  const choices = linkChoices('https://www.example.com/cakes');
  assert.deepEqual(
    choices.map((c) => c.type),
    ['link-list', 'link-card', 'map-card', 'qr-code']
  );
  assert.deepEqual(choices[0].props, {
    links: [{ label: 'example.com', href: 'https://www.example.com/cakes' }],
  });
  // The card starts with the site's name; the page fills in the rest (#5).
  assert.deepEqual(choices[1].props, {
    href: 'https://www.example.com/cakes',
    title: 'example.com',
  });
  // A page that isn't a booking service's isn't offered as one (#249).
  assert.deepEqual(types('https://example.com/book'), [
    'link-list',
    'link-card',
    'map-card',
    'qr-code',
  ]);
});

test('a booking service’s page is a booking page first (#249)', () => {
  for (const link of [
    'https://calendly.com/riya/30min',
    'https://cal.com/riya',
    'https://riya.as.me/',
    'https://book.squareup.com/appointments/abc123',
    'https://calendar.app.google/AbCdEf123',
  ]) {
    const choices = linkChoices(link);
    assert.equal(choices[0].type, 'booking-embed', link);
    assert.deepEqual(choices[0].props, { src: link });
    assert.deepEqual(
      choices.slice(1).map((c) => c.type),
      ['link-list', 'link-card', 'map-card', 'qr-code'],
      link
    );
  }
  // A frame takes https only, so an http booking link is only a link.
  assert.equal(
    types('http://calendly.com/riya').includes('booking-embed'),
    false
  );
});

test('every choice is a block the editor saves, with the link kept', () => {
  for (const link of [
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://youtu.be/dQw4w9WgXcQ?t=1m35s',
    'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M',
    'https://soundcloud.com/riya/sets/mornings',
    'https://music.apple.com/us/album/morning/1440857781',
    'https://www.deezer.com/track/3135556',
    'https://music.amazon.de/tracks/B0ABCDEFGH',
    'https://www.tiktok.com/@riya/video/7234567890123456789',
    'https://www.instagram.com/reel/CxYz123AbC/',
    'https://www.loom.com/share/0123456789abcdef0123456789abcdef',
    'https://calendar.google.com/calendar/embed?src=riya%40example.com',
    'https://www.eventbrite.com/e/bread-class-tickets-123456789012',
    'https://www.instagram.com/riya.bakes/',
    'https://twitter.com/riya',
    'https://mastodon.social/@riya',
    'https://bsky.app/profile/riya.bsky.social',
    'https://x.com/home',
    'https://www.facebook.com/profile.php?id=100012345678901',
    'https://www.example.com/cakes',
    'https://riyabakes.medium.com/',
    'https://www.youtube.com/@riyabakes/videos',
    'https://music.youtube.com/@riyabakes',
    'https://www.youtube.com/playlist?list=PLabcdefghijklmnop',
    'https://lu.ma/chai-walk',
    'https://www.google.com/maps/place/Riya%27s+Bakery/@19.07609,72.877426,17z',
    'https://maps.app.goo.gl/AbCdEf123',
  ]) {
    for (const choice of linkChoices(link)) {
      const what = `${choice.type} for ${link}`;
      assert.ok(isEditorBlock(choice.type), what);
      // Saved as it is: every field it starts with is one the block has.
      assert.deepEqual(savedProps(choice.type, choice.props), choice.props);
      // The link reaches the page: no problem names it.
      const problems = blockProblems(choice.type, choice.props);
      // Read from its site once it's added, and shown from what was read.
      if (READ_BLOCKS.includes(choice.type)) {
        assert.equal(problems.length, 1, what);
        assert.match(problems[0], /^Choose /, what);
        continue;
      }
      for (const problem of problems)
        assert.match(problem, /^Fill in /, `${what}: ${problem}`);
      const shown = JSON.stringify(readyProps(choice.type, choice.props).props);
      assert.ok(shown.includes(JSON.stringify(link)), what);
    }
  }
});

test('a Medium writer’s own address is their profile (#12)', () => {
  for (const link of [
    'https://riyabakes.medium.com',
    'https://riyabakes.medium.com/',
    'riyabakes.medium.com',
  ]) {
    const pasted = linkFromPaste(link)!;
    assert.deepEqual(
      socialProfile(pasted),
      { platform: 'medium', handle: 'riyabakes' },
      link
    );
    const choices = linkChoices(link);
    assert.equal(choices[0].label, 'Medium card');
    assert.deepEqual(choices[0].props, {
      platform: 'medium',
      handle: 'riyabakes',
      href: pasted,
    });
  }
  // A story on it, and Medium's own sites, aren't a profile.
  for (const link of [
    'https://riyabakes.medium.com/my-sourdough-story-1a2b3c4d5e6f',
    'https://blog.medium.com/',
    'https://policy.medium.com/',
    'https://help.medium.com/',
    'https://www.medium.com/',
    'https://medium.com/',
  ])
    assert.equal(socialProfile(link), null, link);
});

test('a YouTube channel’s tab, or the channel on YouTube Music, is the channel (#12)', () => {
  for (const tab of [
    'videos',
    'shorts',
    'streams',
    'featured',
    'about',
    'playlists',
  ]) {
    for (const link of [
      `https://www.youtube.com/@riyabakes/${tab}`,
      `https://m.youtube.com/@riyabakes/${tab}/`,
    ]) {
      assert.deepEqual(
        socialProfile(link),
        { platform: 'youtube', handle: 'riyabakes' },
        link
      );
      const choices = linkChoices(link);
      assert.equal(choices[0].type, 'social-card', link);
      // The card keeps the tab the creator pasted.
      assert.equal(choices[0].props.href, link);
    }
  }
  assert.deepEqual(
    socialProfile(
      'https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv/videos'
    ),
    { platform: 'youtube', handle: 'UCabcdefghijklmnopqrstuv' }
  );
  assert.deepEqual(socialProfile('https://music.youtube.com/@riyabakes'), {
    platform: 'youtube',
    handle: 'riyabakes',
  });
  assert.deepEqual(
    socialProfile('https://music.youtube.com/channel/UCabcdefghijklmnopqrstuv'),
    { platform: 'youtube', handle: 'UCabcdefghijklmnopqrstuv' }
  );
  // A tab's own page deeper down, or a word that isn't a tab, isn't.
  for (const link of [
    'https://www.youtube.com/@riyabakes/videos/extra',
    'https://www.youtube.com/@riyabakes/merch',
  ])
    assert.equal(socialProfile(link), null, link);
  // A Short's own link still plays.
  assert.deepEqual(types('https://www.youtube.com/shorts/dQw4w9WgXcQ'), [
    'youtube-video',
  ]);
});

test('a YouTube playlist plays in the YouTube section (#12, ui 0.25.0)', () => {
  for (const link of [
    'https://www.youtube.com/playlist?list=PLabcdefghijklmnop',
    'https://www.youtube.com/watch?list=PLabcdefghijklmnop',
    'https://music.youtube.com/playlist?list=PLabcdefghijklmnop',
  ]) {
    assert.deepEqual(types(link), ['youtube-video'], link);
    assert.equal(linkChoices(link)[0].props.video, link);
  }
  // A video in a playlist plays that video, then the rest of the list.
  assert.deepEqual(
    types(
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLabcdefghijklmnop'
    ),
    ['youtube-video']
  );
});

test('a Luma event’s page is a Link card first (#12)', () => {
  for (const link of [
    'https://lu.ma/chai-walk',
    'https://luma.com/chai-walk',
    'https://www.luma.com/chai-walk/',
  ]) {
    assert.deepEqual(types(link), ['link-card', 'link-list', 'qr-code'], link);
    assert.equal(linkChoices(link)[0].props.href, link);
  }
  // A Luma link with its event id is still Tickets.
  assert.deepEqual(types('https://luma.com/event/evt-AbCdEf123456'), [
    'ticket-embed',
  ]);
  // Luma's home page is any page.
  assert.deepEqual(types('https://luma.com/'), [
    'link-list',
    'link-card',
    'map-card',
    'qr-code',
  ]);
});

test('a chat link is a Message button first, filled in (#12)', () => {
  assert.deepEqual(messageLink('https://wa.me/919876543210'), {
    channel: 'whatsapp',
    to: '+919876543210',
  });
  assert.deepEqual(
    messageLink('https://wa.me/919876543210?text=Hi%2C%20a%20cake%20please'),
    { channel: 'whatsapp', to: '+919876543210', message: 'Hi, a cake please' }
  );
  assert.deepEqual(messageLink('https://t.me/riyabakes'), {
    channel: 'telegram',
    to: 'riyabakes',
  });
  assert.deepEqual(messageLink('https://telegram.me/riyabakes'), {
    channel: 'telegram',
    to: 'riyabakes',
  });
  assert.deepEqual(messageLink('https://m.me/riya.bakes'), {
    channel: 'messenger',
    to: 'riya.bakes',
  });

  const whatsapp = linkChoices('wa.me/919876543210');
  assert.deepEqual(
    whatsapp.map((c) => c.type),
    ['message-card', 'link-list', 'qr-code']
  );
  assert.equal(whatsapp[0].label, 'Message on WhatsApp');
  assert.deepEqual(whatsapp[0].props, {
    channel: 'whatsapp',
    to: '+919876543210',
  });
  // A Telegram name is a profile too: its card first, then the button.
  assert.deepEqual(types('https://t.me/riyabakes'), [
    'social-card',
    'message-card',
    'link-list',
  ]);
  assert.deepEqual(types('https://m.me/riya.bakes'), [
    'message-card',
    'link-list',
    'qr-code',
  ]);
  // Each is a block the editor saves, waiting only for the name.
  for (const link of [
    'https://wa.me/919876543210?text=Hello',
    'https://t.me/riyabakes',
    'https://m.me/riya.bakes',
  ]) {
    const choice = linkChoices(link).find((c) => c.type === 'message-card')!;
    assert.deepEqual(savedProps(choice.type, choice.props), choice.props);
    assert.deepEqual(blockProblems(choice.type, choice.props), [
      'Fill in name.',
    ]);
  }
});

test('a link that only looks like a chat isn’t a Message button', () => {
  for (const link of [
    'https://wa.me/',
    'https://wa.me/12',
    'https://wa.me/message/ABCDEF123',
    'https://wa.me/919876543210/extra',
    'https://t.me/joinchat/AbCdEf',
    'https://t.me/+AbCdEfGhIj',
    'https://t.me/proxy?server=example.com',
    'https://t.me/s/riyabakes',
    'https://t.me/riyabakes/123',
    'https://m.me/ab',
    'https://example.com/riyabakes',
    'https://example.com/919876543210',
    'https://www.whatsapp.com/riyabakes',
  ]) {
    assert.equal(messageLink(link), null, link);
    assert.ok(!types(link).includes('message-card'), link);
  }
});

test('a Google Maps place or Share link is a Map first, filled in (#12)', () => {
  const place =
    'https://www.google.com/maps/place/Riya%27s+Bakery/@19.0760,72.8777,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d19.076091!4d72.877426';
  assert.deepEqual(mapPlace(place), {
    place: "Riya's Bakery",
    lat: 19.076091,
    lng: 72.877426,
  });
  const choices = linkChoices(place);
  assert.deepEqual(
    choices.map((c) => c.type),
    ['map-card', 'link-list', 'qr-code']
  );
  assert.deepEqual(choices[0].props, {
    place: "Riya's Bakery",
    lat: 19.076091,
    lng: 72.877426,
    directionsHref: place,
  });
  // Without the pin, the map's middle; a search names the place.
  assert.deepEqual(
    mapPlace(
      'https://www.google.com/maps/place/Chai+Corner/@12.9716,77.5946,15z'
    ),
    { place: 'Chai Corner', lat: 12.9716, lng: 77.5946 }
  );
  assert.deepEqual(
    mapPlace('https://www.google.com/maps/search/?api=1&query=Caf%C3%A9+Riya'),
    { place: 'Café Riya' }
  );
  assert.deepEqual(mapPlace('https://maps.google.com/?q=Chai+Corner'), {
    place: 'Chai Corner',
  });
  assert.deepEqual(
    mapPlace('https://www.google.co.uk/maps/@51.5072,-0.1276,12z'),
    {
      lat: 51.5072,
      lng: -0.1276,
    }
  );
  // A pin's coordinates as its name aren't a name.
  assert.deepEqual(
    mapPlace(
      'https://www.google.com/maps/place/19.0760,72.8777/@19.0760,72.8777,17z'
    ),
    { lat: 19.076, lng: 72.8777 }
  );
  // Short Share links carry nothing to fill in, and are still a Map first.
  for (const link of [
    'https://maps.app.goo.gl/AbCdEf123',
    'https://goo.gl/maps/AbCdEf123',
  ]) {
    assert.deepEqual(mapPlace(link), {}, link);
    assert.deepEqual(linkChoices(link)[0].props, { directionsHref: link });
    assert.deepEqual(blockProblems('map-card', { directionsHref: link }), [
      'Fill in place.',
    ]);
  }
  // Out of range, other Google pages and other sites aren't a place.
  assert.deepEqual(mapPlace('https://www.google.com/maps/@123.4,72.8,17z'), {});
  for (const link of [
    'https://www.google.com/search?q=bakery',
    'https://goo.gl/AbCdEf',
    'https://maps.app.goo.gl/',
    'http://maps.app.goo.gl/AbCdEf123',
    'https://www.google.evil.example/maps/place/X',
    'https://example.com/maps/place/Riya',
  ])
    assert.equal(mapPlace(link), null, link);
  // Any other page still offers a Map last but one.
  assert.deepEqual(types('https://www.example.com/visit-us'), [
    'link-list',
    'link-card',
    'map-card',
    'qr-code',
  ]);
});

test('a component link from the gallery adds that section, as shown', () => {
  const settings = {
    name: 'Asha Rao',
    tagline: 'Recipes from my grandmother’s kitchen',
    layout: 'row',
    avatar: 'https://example.com/me.jpg',
    tone: 'accent',
  };
  for (const origin of ['https://levuche.com', 'https://dev.levuche.com']) {
    const link = componentLink(origin, 'creator-header', settings);
    const choices = linkChoices(link);
    assert.equal(choices.length, 1, link);
    assert.equal(choices[0].type, 'creator-header');
    // The picture is left out: the creator adds their own.
    assert.deepEqual(choices[0].props, {
      name: 'Asha Rao',
      tagline: 'Recipes from my grandmother’s kitchen',
      layout: 'row',
      tone: 'accent',
    });
    assert.deepEqual(
      savedProps(choices[0].type, choices[0].props),
      choices[0].props
    );
  }
});

test('a component link elsewhere, or to a section not offered, is a link', () => {
  const elsewhere = componentLink('https://example.com', 'creator-header', {
    name: 'Asha',
  });
  assert.equal(componentChoice(elsewhere), null);
  assert.ok(!types(elsewhere).includes('creator-header'));
  // A block ui has but the editor doesn't offer yet.
  const locked = componentLink('https://levuche.com', 'contribution-graph', {});
  assert.equal(componentChoice(locked), null);
  assert.ok(types(locked).includes('link-list'));
});

test('an unfinished link in Links is named once, not "in links"', () => {
  const problems = blockProblems('link-list', {
    links: [{ label: 'Order a cake', href: 'cakes please' }],
  });
  assert.ok(problems.includes('Finish or remove the unfinished link.'));
});
