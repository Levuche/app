// Which block a link pasted into the page editor becomes (#12), with
// @levuche/ui's own parsers. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { componentChoice, linkChoices, linkFromPaste, socialProfile } =
  await import('./paste-link.ts');
const { componentLink } = await import('@levuche/ui');
const { blockProblems, isEditorBlock, readyProps, savedProps } =
  await import('./blocks.ts');

const types = (text: string) => linkChoices(text).map((c) => c.type);

test('text that is not one link to a web page adds nothing', () => {
  for (const text of [
    '',
    '   ',
    'Fresh bread every Saturday',
    'see https://example.com',
    'https://example.com and more',
    'example.com',
    '/about',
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

test('music, posts and recordings go to the player that takes them', () => {
  const cases: [string, string][] = [
    ['https://open.spotify.com/album/1A2GTWGtFfWp7KSQTwWOyo', 'spotify-embed'],
    ['https://soundcloud.com/riya/morning-song', 'soundcloud-embed'],
    [
      'https://music.apple.com/us/album/morning/1440857781',
      'apple-music-embed',
    ],
    ['https://www.deezer.com/en/album/302127', 'deezer-embed'],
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
      ['link-list', 'Link'],
    ]
  );
  assert.deepEqual(choices[0].props, {
    platform: 'youtube',
    handle: 'riyabakes',
    href: 'https://www.youtube.com/@riyabakes',
  });
  assert.deepEqual(choices[1].props, {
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

test('a page that only looks like a profile is a plain link', () => {
  assert.equal(socialProfile('https://github.com/riya/bread-timer'), null);
  assert.equal(socialProfile('https://instagram.example.com/riya'), null);
  assert.equal(socialProfile('https://example.com/@riya'), null);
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
    'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M',
    'https://soundcloud.com/riya/sets/mornings',
    'https://music.apple.com/us/album/morning/1440857781',
    'https://www.deezer.com/track/3135556',
    'https://www.tiktok.com/@riya/video/7234567890123456789',
    'https://www.instagram.com/reel/CxYz123AbC/',
    'https://www.loom.com/share/0123456789abcdef0123456789abcdef',
    'https://calendar.google.com/calendar/embed?src=riya%40example.com',
    'https://www.eventbrite.com/e/bread-class-tickets-123456789012',
    'https://www.instagram.com/riya.bakes/',
    'https://www.example.com/cakes',
  ]) {
    for (const choice of linkChoices(link)) {
      const what = `${choice.type} for ${link}`;
      assert.ok(isEditorBlock(choice.type), what);
      // Saved as it is: every field it starts with is one the block has.
      assert.deepEqual(savedProps(choice.type, choice.props), choice.props);
      // The link reaches the page: no problem names it.
      for (const problem of blockProblems(choice.type, choice.props))
        assert.match(problem, /^Fill in /, `${what}: ${problem}`);
      const shown = JSON.stringify(readyProps(choice.type, choice.props).props);
      assert.ok(shown.includes(JSON.stringify(link)), what);
    }
  }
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
  const countdown = componentLink('https://levuche.com', 'countdown', {});
  assert.equal(componentChoice(countdown), null);
  assert.ok(types(countdown).includes('link-list'));
});

test('an unfinished link in Links is named once, not "in links"', () => {
  const problems = blockProblems('link-list', {
    links: [{ label: 'Order a cake', href: 'cakes please' }],
  });
  assert.ok(problems.includes('Finish or remove the unfinished link.'));
});
