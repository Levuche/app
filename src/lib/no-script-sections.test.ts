// Every section the editor can add (Add a section, Paste a link and AI
// agents' add_section: OFFERED_BLOCKS) is drawn as a live page draws it,
// with no script, for its least settings, every setting filled in, and each
// choice and toggle in turn. Each press must be a link with a real address,
// and nothing may wait for a script. Run with `npm test`. (#254)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const ui = await import('@levuche/ui');
const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { OFFERED_BLOCKS, blockPanel, readyProps } = await import('./blocks.ts');
const { noScriptProblems } = await import('../test/no-script.ts');
const { isPostingBlock, visitorSendProps } = await import('./forms.ts');
const { LOCKED_LINK, unlockProps } = await import('./locked-link.ts');

type Field = import('@levuche/ui').SettingField;

/*
 * Sample settings, after @levuche/ui's own e2e/setting-samples.ts (which
 * isn't in the package): links from the service each section plays, and
 * plain made-up values for the rest.
 */
const BLOCK_SAMPLES: Record<string, Record<string, unknown>> = {
  'message-card': { channel: 'email', to: 'hello@example.com' },
  'github-profile': { profile: 'https://github.com/ada-example' },
  'latest-videos': { channel: 'https://www.youtube.com/@ada-example' },
  'latest-posts': { feed: 'https://blog.example.com/feed' },
  'podcast-episodes': { feed: 'https://show.example.com/rss' },
  'repo-card': { repo: 'https://github.com/ada-example/engine' },
  'repo-list': { profile: 'https://github.com/ada-example' },
  'package-stats': { package: 'https://www.npmjs.com/package/engine' },
  'contribution-graph': { profile: 'https://github.com/ada-example' },
  'live-status': { channel: 'https://www.twitch.tv/ada_example' },
  'youtube-video': { video: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
  'spotify-embed': {
    url: 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC',
  },
  'soundcloud-embed': {
    url: 'https://soundcloud.com/desi-origins/chai-at-dawn',
  },
  'apple-music-embed': {
    url: 'https://music.apple.com/us/album/chai-at-dawn/1440857781',
  },
  'deezer-embed': { url: 'https://www.deezer.com/en/track/3135556' },
  'amazon-music-embed': {
    url: 'https://music.amazon.com/albums/B0ABCDEFGH',
  },
  'tiktok-video': {
    url: 'https://www.tiktok.com/@chef/video/7212345678901234567',
  },
  'instagram-post': { url: 'https://www.instagram.com/reel/C1a2B3c4D5e/' },
  'link-embed': { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
  'calendar-embed': {
    src: 'https://calendar.google.com/calendar/embed?src=c_8f1e2d3c4b5a%40group.calendar.google.com',
  },
  'ticket-embed': { src: 'https://luma.com/embed/event/evt-AbC123xyz/simple' },
  'booking-embed': { src: 'https://calendly.com/desi-origins/30min' },
};

/** A Message card's target for each channel, as a creator would type it. */
const MESSAGE_TARGETS: Record<string, string> = {
  whatsapp: '+15551234567',
  sms: '+15551234567',
  telegram: 'desi_origins',
  messenger: 'desi.origins',
  email: 'hello@example.com',
};

/** One value for a setting, the n-th of its kind. */
function sampleValue(field: Field, type: string, n = 0): unknown {
  const own = BLOCK_SAMPLES[type]?.[field.name];
  if (own !== undefined) return own;
  switch (field.type) {
    case 'text':
      return `Sample ${field.label.toLowerCase()} ${n + 1}`;
    case 'longText':
      return `A longer ${field.label.toLowerCase()}, with a second sentence.`;
    case 'link':
      return `https://example.com/${field.name}/${n + 1}`;
    case 'picture':
      return `https://example.com/pictures/${field.name}-${n + 1}.jpg`;
    case 'toggle':
      return !(field.default ?? false);
    case 'number': {
      const low = field.min ?? 1;
      const high = field.max ?? low + 10;
      const value = field.default ?? Math.min(high, Math.max(low, 3));
      return value === high ? value : Math.min(high, value + (field.step ?? 1));
    }
    case 'colour':
      return '#336699';
    case 'dateTime':
      return '2027-01-08T09:00:00.000Z';
    case 'choice': {
      const pick =
        field.options.find((option) => option !== field.default) ??
        field.options[0];
      return field.multiple ? field.options.slice(0, 2) : pick;
    }
    case 'list': {
      const count = Math.max(field.min ?? 0, Math.min(field.max ?? 3, 3));
      return Array.from({ length: count }, (_, i) => {
        if (field.of === 'number') return i + 1;
        if (field.of === 'link') return `https://example.com/item/${i + 1}`;
        if (field.of) return `Item ${i + 1}`;
        return fullProps(field.fields ?? [], type, i);
      });
    }
    case 'group':
      return fullProps(field.fields, type, n);
    default:
      return undefined;
  }
}

/** Every setting filled in. */
function fullProps(fields: readonly Field[], type: string, n = 0) {
  return Object.fromEntries(
    fields.map((field) => [field.name, sampleValue(field, type, n)] as const)
  );
}

/** Only the needed settings, and the rest as they start: a section as added. */
function leastProps(fields: readonly Field[], type: string) {
  const props: Record<string, unknown> = {};
  for (const field of fields) {
    if ('default' in field && field.default !== undefined)
      props[field.name] = field.default;
    else if (field.required) props[field.name] = sampleValue(field, type);
  }
  return props;
}

/** Each way of setting one choice or toggle, over every setting filled in. */
function oneAtATime(fields: readonly Field[], type: string) {
  const full = fullProps(fields, type);
  return fields.flatMap((field) => {
    const values =
      field.type === 'toggle'
        ? [true, false]
        : field.type === 'choice'
          ? field.options.map((option) => (field.multiple ? [option] : option))
          : [];
    return values.map((value) => {
      const props: Record<string, unknown> = { ...full, [field.name]: value };
      // A Message card's target has to fit its channel.
      if (type === 'message-card' && field.name === 'channel')
        props.to = MESSAGE_TARGETS[String(value)];
      return { name: `${field.name}: ${JSON.stringify(value)}`, props };
    });
  });
}

/** A picture kept in the site's own pictures. */
const KEPT =
  'https://app.example.com/files/0f8d6c1e-5b0a-4c55-9a3e-2b7f1d9c4e10';

const REPO = {
  name: 'engine',
  owner: 'ada-example',
  description: 'A small engine.',
  stars: 42,
  forks: 7,
  language: 'TypeScript',
  languageColor: '#3178c6',
};

/** What a live section keeps (#253), read from `of`. */
const live = (of: string, shown: unknown) => ({
  data: { of, shown },
  updatedAt: '2026-12-14T10:00:00.000Z',
});

/**
 * What the app read and kept on a section it reads (READ_BLOCKS, #12),
 * for the sample link above: the page draws it from these.
 */
const READ_SAMPLES: Readonly<Record<string, Record<string, unknown>>> = {
  'github-profile': {
    data: {
      login: 'ada-example',
      name: 'Ada Example',
      avatarUrl:
        'https://app.example.com/files/0f8d6c1e-5b0a-4c55-9a3e-2b7f1d9c4e10',
      bio: 'I make small tools.',
      followers: 1200,
      publicRepos: 3,
      stars: 42,
      url: 'https://github.com/ada-example',
    },
    updatedAt: '2026-12-14T10:00:00.000Z',
  },
  'latest-videos': live('youtube:@ada-example', [
    {
      title: 'How the engine works',
      href: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      thumbnail: KEPT,
      at: '2026-11-12T10:00:00.000Z',
    },
    { title: 'Notes', href: 'https://www.youtube.com/watch?v=aaaaaaaaaaa' },
  ]),
  'latest-posts': live('https://blog.example.com/feed', [
    {
      title: 'On engines',
      href: 'https://blog.example.com/engines',
      excerpt: 'What they can and can’t do.',
      image: KEPT,
      at: '2026-11-12T10:00:00.000Z',
    },
  ]),
  'podcast-episodes': live('https://show.example.com/rss', [
    {
      title: '1. Hello',
      audioUrl: 'https://audio.example.com/1.mp3',
      href: 'https://show.example.com/1',
      transcriptUrl: 'https://show.example.com/1.html',
      image: KEPT,
      at: '2026-11-04T06:00:00.000Z',
      seconds: 2520,
    },
  ]),
  'repo-card': live('ada-example/engine', REPO),
  'repo-list': live('ada-example', [REPO, { ...REPO, name: 'notes' }]),
  'package-stats': live('engine', {
    name: 'engine',
    version: '1.2.3',
    weeklyDownloads: 1200,
    history: [900, 1000, 1200],
  }),
  'contribution-graph': live('ada-example', {
    weeks: [
      [0, 2, 5],
      [1, 0, 0, 3, 8, 1, 0],
      [4, 1],
    ],
  }),
  'live-status': live('twitch:ada_example', {
    live: false,
    channel: 'Ada_Example',
    url: 'https://www.twitch.tv/ada_example',
  }),
};

/** Each set of settings to draw a section with, named. */
function cases(type: string) {
  const settings = blockPanel(type)?.settings ?? [];
  const read = READ_SAMPLES[type] ?? {};
  return [
    { name: 'least settings', props: leastProps(settings, type) },
    { name: 'every setting', props: fullProps(settings, type) },
    ...oneAtATime(settings, type),
  ].map((one) => ({ ...one, props: { ...one.props, ...read } }));
}

/** A section drawn as a live page draws it, from what readyProps keeps. */
function liveHtml(type: string, props: Record<string, unknown>) {
  const info = ui.blockInfo(type);
  assert.ok(info, type);
  const ready = readyProps(type, props);
  assert.deepEqual(ready.missing, [], type);
  const Component = (ui as unknown as Record<string, unknown>)[
    info.component
  ] as Parameters<typeof createElement>[0];
  // A form section, contact form or newsletter sign-up posts to its own
  // page on a live page (C7, #513), as pageBlocks gives it there.
  const live = isPostingBlock(type)
    ? { ...ready.props, ...visitorSendProps(type, 'b1') }
    : // And a locked link posts its code there (#513).
      type === LOCKED_LINK
      ? { ...ready.props, ...unlockProps(ready.props, 'b1') }
      : ready.props;
  return renderToStaticMarkup(createElement(Component, live));
}

/*
 * Sections @levuche/ui still draws with something that needs a script,
 * each with its ui issue and the problems it may show until that's fixed.
 * When ui fixes one, the last test below fails: take it off this list, so
 * the section is held to every rule again.
 */
const KNOWN: Record<string, { issue: string; allows: RegExp }> = {};

test('the no-script check finds presses without a link and controls that need a script', () => {
  const ok = [
    '<a href="https://example.com/x" data-action="link_click">Go</a>',
    '<a href="mailto:hello@example.com" class="rounded-site-button">Mail</a>',
    '<a href="tel:+15551234567">Call</a>',
    // ui keeps a control hidden until the page runs a script.
    '<button type="button" hidden="" data-action="copy_code">Copy</button>',
    '<a href="/posts/1">Post</a>',
    '<a href="#faq">Questions</a>',
    '<a href="data:text/vcard;charset=utf-8,BEGIN" download="me.vcf">Save</a>',
    '<details><summary>Why?</summary>Because.</details>',
    // A summary drawn as a button still opens its <details> (ui 0.17.0).
    '<details><summary class="rounded-site-button">Join</summary><a href="https://example.com/join">Join</a></details>',
    // A tick box CSS alone reads, as a moving strip's pause.
    '<input type="checkbox" data-css-switch=""/>',
    // A pricing table's Monthly and Yearly (#346), switched by CSS alone.
    '<label class="rounded-site-button"><input type="radio" data-css-switch=""/>Yearly</label>',
    // The browser's own player.
    '<video controls="" src="https://example.com/a.mp4"></video>',
    '<audio controls="" preload="none" src="https://example.com/a.mp3"></audio>',
    // A player from ui's own list, which the browser loads with no script
    // once its <details> is opened (ui 0.30.0, #1223).
    '<details data-player="in-place"><summary>Play</summary><object type="text/html" data="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&amp;rel=0"></object></details>',
    '<object type="text/html" data="https://music.amazon.co.uk/embed/B0ABCDEFGH/"></object>',
    // A form that posts to its own page sends with no script (C7).
    '<form method="post" action="?form=b1"><input name="q0" required=""/><textarea name="q1"></textarea><input type="radio" name="q2" value="A"/><button type="submit">Send</button></form>',
  ];
  for (const html of ok) assert.deepEqual(noScriptProblems(html), [], html);
  const bad: [string, string][] = [
    ['<a>Go</a>', 'a link with no address'],
    ['<a href="">Go</a>', 'a link with no address'],
    ['<a href="#">Go</a>', 'a link to “#”'],
    ['<a href="javascript:void(0)">Go</a>', 'a link to “javascript:void(0)”'],
    ['<a href="data:text/html,hi">Go</a>', 'a link to “data:text/html,hi”'],
    [
      '<span class="x rounded-site-button y">Send</span>',
      'a button drawn as a <span> with no link',
    ],
    [
      '<span data-action="contact">Send</span>',
      'a <span data-action="contact">',
    ],
    [
      '<button type="button" data-action="booking_open">Pick</button>',
      'a <button data-action="booking_open">',
    ],
    ['<dialog aria-labelledby="t"></dialog>', 'a <dialog>'],
    ['<form action="/x"></form>', 'a <form>'],
    ['<form method="post" action="https://x.example"></form>', 'a <form>'],
    [
      '<form method="post" action="?form=b1"><button type="button">x</button></form>',
      'a <button>',
    ],
    [
      '<form method="post" action="?form=b1"></form><input name="q0"/>',
      'a <input>',
    ],
    ['<iframe src="https://x.example"></iframe>', 'a <iframe>'],
    // An <object> passes only as one of ui's players, at its own address.
    [
      '<object type="text/html" data="https://x.example/embed"></object>',
      'a <object>',
    ],
    [
      '<object type="application/pdf" data="https://www.youtube-nocookie.com/embed/a"></object>',
      'a <object>',
    ],
    [
      '<object data="https://open.spotify.com/embed/track/1"></object>',
      'a <object>',
    ],
    ['<script>1</script>', 'a <script>'],
    ['<textarea name="message"></textarea>', 'a <textarea>'],
    ['<input type="text"/>', 'a <input>'],
    ['<input type="checkbox"/>', 'a <input>'],
    [
      '<video src="https://example.com/a.mp4"></video>',
      'a <video> with no controls',
    ],
    [
      '<audio src="https://example.com/a.mp3"></audio>',
      'a <audio> with no controls',
    ],
    ['<select><option>1</option></select>', 'a <select>'],
    ['<div role="button">Go</div>', 'a <div role="button">'],
  ];
  for (const [html, problem] of bad)
    assert.deepEqual(noScriptProblems(html), [problem], html);
});

/*
 * Sections ui leaves out of the page until a creator fills one setting in:
 * with the least settings they draw nothing, which needs no script either.
 */
const EMPTY_DRAWS_NOTHING: ReadonlySet<string> = new Set(['media-kit']);

test('every section the editor can add works on a live page, which runs no script', () => {
  for (const type of OFFERED_BLOCKS) {
    const known = KNOWN[type];
    for (const { name, props } of cases(type)) {
      const html = liveHtml(type, props);
      if (html === '' && EMPTY_DRAWS_NOTHING.has(type)) {
        assert.equal(name, 'least settings', type);
        continue;
      }
      assert.match(html, new RegExp(`data-block="${type}"`), type);
      const problems = noScriptProblems(html);
      if (known)
        for (const problem of problems)
          assert.match(
            problem,
            known.allows,
            `${type} (${name}): ${problem}, beyond ${known.issue}`
          );
      else assert.deepEqual(problems, [], `${type} (${name})`);
    }
  }
});

test('a player plays on the live page itself, from its own site (#1223)', () => {
  // A player with its own site's cover draws that cover as the <summary> of
  // a <details>, and the player as an <object> the browser loads only once
  // the visitor opens it. Twitch needs the page's host, so it keeps a link.
  const players = [
    'youtube-video',
    'spotify-embed',
    'soundcloud-embed',
    'apple-music-embed',
    'deezer-embed',
    'amazon-music-embed',
    'tiktok-video',
    'instagram-post',
    'link-embed',
  ];
  for (const type of players) {
    const [{ props }] = cases(type);
    const html = liveHtml(type, props);
    assert.match(html, /<details[^>]* data-player="in-place"/, type);
    const data = /<object[^>]* data="([^"]+)"/.exec(html)?.[1];
    assert.ok(data, `${type} draws no player`);
    assert.match(html, /<object[^>]* type="text\/html"/, type);
    assert.ok(
      ui.playsInPage(data.replaceAll('&amp;', '&')),
      `${type}: ${data} isn’t one of the players a live page lets load`
    );
    assert.deepEqual(noScriptProblems(html), [], type);
  }
  const twitch = liveHtml('link-embed', {
    ...cases('link-embed')[0].props,
    url: 'https://www.twitch.tv/videos/1234567890',
  });
  assert.doesNotMatch(twitch, /<object/);
  assert.deepEqual(noScriptProblems(twitch), []);
});

test('each section ui still draws with a script is listed until ui fixes it', () => {
  for (const [type, { issue }] of Object.entries(KNOWN)) {
    assert.ok(
      (OFFERED_BLOCKS as readonly string[]).includes(type),
      `${type} isn't offered`
    );
    const failing = cases(type).filter(
      ({ props }) => noScriptProblems(liveHtml(type, props)).length > 0
    );
    assert.ok(
      failing.length > 0,
      `${type} works with no script now: ${issue} looks fixed, so take it off KNOWN`
    );
  }
});
