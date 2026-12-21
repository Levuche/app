// A player's cover and title, read when its link is added (#255), and the
// link row a live page draws for a player, calendar or inline booking page
// with no cover. Run with `npm test`; fetch is a stand-in, so nothing
// reaches the web.
import '../test/load-ui.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { readPlayer, OEMBED } = await import('./player-details.ts');
const { fetchLinkJson, fillPlayer } = await import('./link-details.ts');
const { linkRowHref } = await import('./link-rows.ts');

/** A stand-in for fetch, answering from a table of addresses. */
function fakeFetch(
  pages: Record<string, { type: string; body: string } | undefined>
) {
  const asked: string[] = [];
  const run = (async (input: string | URL | Request) => {
    const url = String(input);
    asked.push(url);
    const page = pages[url];
    if (!page) return new Response('missing', { status: 404 });
    return new Response(page.body, {
      headers: { 'content-type': page.type },
    });
  }) as typeof fetch;
  return { run, asked };
}

const json = (value: unknown) => ({
  type: 'application/json',
  body: JSON.stringify(value),
});

const TRACK = 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC';
const TIKTOK = 'https://www.tiktok.com/@cook/video/7300000000000000000';

test('a player reads its title and cover from its service first', async () => {
  const oembed = OEMBED.spotify!(TRACK);
  assert.equal(
    oembed,
    `https://open.spotify.com/oembed?url=${encodeURIComponent(TRACK)}`
  );
  const { run, asked } = fakeFetch({
    [oembed]: json({
      title: 'Never <b>Gonna</b>',
      thumbnail_url: 'https://i.scdn.co/image/abc',
    }),
  });
  assert.deepEqual(await readPlayer(TRACK, { fetch: run }), {
    title: 'Never Gonna',
    image: 'https://i.scdn.co/image/abc',
  });
  // Everything came from the oEmbed answer, so the page isn't read.
  assert.deepEqual(asked, [oembed]);
});

test('what the service leaves out is read from the page', async () => {
  const { run } = fakeFetch({
    [OEMBED.tiktok!(TIKTOK)]: json({ title: 'Five minute pasta' }),
    [TIKTOK]: {
      type: 'text/html',
      body: '<head><meta property="og:image" content="https://p16.tiktokcdn.com/c.jpg"></head>',
    },
  });
  assert.deepEqual(await readPlayer(TIKTOK, { fetch: run }), {
    title: 'Five minute pasta',
    image: 'https://p16.tiktokcdn.com/c.jpg',
  });
});

test('a cover the server may not fetch is left out', async () => {
  const { run } = fakeFetch({
    [OEMBED.spotify!(TRACK)]: json({
      title: 'Song',
      thumbnail_url: 'http://localhost/cover.png',
    }),
  });
  assert.deepEqual(await readPlayer(TRACK, { fetch: run }), {
    title: 'Song',
  });
});

test('a YouTube video gets its title only: its cover is kept at publish', async () => {
  const video = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
  const { run } = fakeFetch({
    [OEMBED.youtube!(video)]: json({
      title: 'A video',
      thumbnail_url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
    }),
  });
  assert.deepEqual(await readPlayer(video, { fetch: run }), {
    title: 'A video',
  });
});

test('a link no player plays, or nothing readable, gives nothing', async () => {
  const { run, asked } = fakeFetch({});
  assert.deepEqual(
    await readPlayer('https://example.com/page', { fetch: run }),
    {}
  );
  assert.deepEqual(asked, []);
  assert.deepEqual(await readPlayer(TRACK, { fetch: run }), {});
});

test('an oEmbed answer is read only when it is JSON', async () => {
  const { run } = fakeFetch({
    'https://a.example.com/o': json({ title: 'Yes' }),
    'https://a.example.com/h': { type: 'text/html', body: '{"title":"No"}' },
    'https://a.example.com/bad': { type: 'application/json', body: '{' },
  });
  assert.deepEqual(
    await fetchLinkJson('https://a.example.com/o', undefined, { fetch: run }),
    { title: 'Yes' }
  );
  for (const link of ['https://a.example.com/h', 'https://a.example.com/bad'])
    assert.equal(await fetchLinkJson(link, undefined, { fetch: run }), null);
});

test('a pasted player is filled only where nothing is set yet', () => {
  assert.deepEqual(
    fillPlayer({ url: TRACK }, { title: 'Song', image: '/files/a' }),
    { url: TRACK, title: 'Song', poster: '/files/a' }
  );
  assert.deepEqual(
    fillPlayer(
      { url: TRACK, title: 'Mine', poster: '' },
      { title: 'Song', image: '/files/a' }
    ),
    { url: TRACK, title: 'Mine', poster: '/files/a' }
  );
  assert.equal(
    fillPlayer(
      { url: TRACK, title: 'Mine', poster: '/files/b' },
      {
        title: 'Song',
        image: '/files/a',
      }
    ),
    null
  );
  assert.equal(fillPlayer({ url: TRACK }, {}), null);
});

test('a player that can’t play on the page goes out as a link row without a cover', () => {
  // One that plays on the live page keeps its own look, cover or none
  // (ui 0.30.0, #1223).
  assert.equal(linkRowHref('spotify-embed', { url: TRACK }), undefined);
  assert.equal(linkRowHref('tiktok-video', { url: TIKTOK }), undefined);
  assert.equal(
    linkRowHref('amazon-music-embed', {
      url: 'https://music.amazon.com/albums/B0ABCDEFGH',
    }),
    undefined
  );
  assert.equal(
    linkRowHref('youtube-video', { video: 'dQw4w9WgXcQ' }),
    undefined
  );
  // Twitch's player needs the page's host, which only a script can give.
  const twitch = 'https://www.twitch.tv/videos/1234567890';
  assert.equal(linkRowHref('link-embed', { url: twitch }), twitch);
  assert.equal(
    linkRowHref('link-embed', { url: twitch, poster: '/files/a' }),
    undefined
  );
  // A link the section can't play at all still goes out as a row.
  assert.equal(
    linkRowHref('spotify-embed', { url: 'https://example.com/song' }),
    'https://example.com/song'
  );
  assert.equal(
    linkRowHref('tiktok-video', { url: TIKTOK, poster: '/files/a' }),
    undefined
  );
  assert.equal(linkRowHref('youtube-video', { video: 'nope' }), null);
  assert.equal(linkRowHref('link-card', { href: TRACK }), undefined);
  assert.equal(
    linkRowHref('booking-embed', {
      src: 'https://cal.com/me',
      display: 'inline',
    }),
    'https://cal.com/me'
  );
  assert.equal(
    linkRowHref('booking-embed', { src: 'https://cal.com/me' }),
    undefined
  );
});

test('a calendar row links its public page, never a secret address', () => {
  const href = linkRowHref('calendar-embed', {
    src: 'https://calendar.google.com/calendar/ical/me%40example.com/public/basic.ics',
  });
  assert.ok(href?.startsWith('https://calendar.google.com/calendar/embed?'));
  for (const src of [
    'https://calendar.google.com/calendar/ical/me%40example.com/private-0123abcd/basic.ics',
    'https://example.com/cal.ics',
  ])
    assert.equal(linkRowHref('calendar-embed', { src }), null, src);
});
