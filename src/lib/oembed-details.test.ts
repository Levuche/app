// A link card's fallback to a service's oEmbed answer (#5), when the page
// says too little or can't be read, and oEmbed discovery in a page's head.
// Run with `npm test`; fetch is a stand-in, so nothing reaches the web.
import '../test/load-ui.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { knownOembed, readOembed, oembedDetails } =
  await import('./oembed-details.ts');
const { readLinkCard } = await import('./link-card-details.ts');
const { readLinkDetails } = await import('./link-details.ts');
const { linkToRead } = await import('./agent/link-fill.ts');

function fakeFetch(
  pages: Record<string, { type: string; body: string; status?: number }>
) {
  const asked: string[] = [];
  const run = (async (input: string | URL | Request) => {
    const url = String(input);
    asked.push(url);
    const page = pages[url];
    if (!page) return new Response('missing', { status: 404 });
    return new Response(page.body, {
      status: page.status ?? 200,
      headers: { 'content-type': page.type },
    });
  }) as typeof fetch;
  return { run, asked };
}

const json = (value: unknown) => ({
  type: 'application/json',
  body: JSON.stringify(value),
});
const html = (body: string, status = 200) => ({
  type: 'text/html; charset=utf-8',
  body,
  status,
});

const POST = 'https://x.com/riyabakes/status/1866207178478436782';
const VIDEO = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';

test('known services are asked by the link’s host', () => {
  assert.equal(
    knownOembed(POST),
    `https://publish.twitter.com/oembed?omit_script=1&dnt=1&url=${encodeURIComponent(POST)}`
  );
  assert.match(
    knownOembed(VIDEO) ?? '',
    /^https:\/\/www\.youtube\.com\/oembed/
  );
  assert.match(
    knownOembed('https://www.reddit.com/r/baking/comments/abc/bread/') ?? '',
    /^https:\/\/www\.reddit\.com\/oembed\?url=/
  );
  assert.equal(knownOembed('https://example.com/post'), undefined);
  assert.equal(knownOembed('not a link'), undefined);
});

test('an X post reads as its author and its words', () => {
  assert.deepEqual(
    readOembed({
      author_name: 'Riya',
      provider_name: 'Twitter',
      html: '<blockquote class="twitter-tweet"><p lang="en" dir="ltr">Fresh bread &amp; jam <a href="https://t.co/x">pic.twitter.com/x</a></p>&mdash; Riya</blockquote>',
    }),
    { title: 'Riya on Twitter', detail: 'Fresh bread & jam pic.twitter.com/x' }
  );
});

test('a title and cover come straight through; odd answers give nothing', () => {
  assert.deepEqual(
    readOembed({
      title: 'Never <b>Gonna</b>',
      thumbnail_url: 'https://i.ytimg.com/vi/x/hq.jpg',
    }),
    { title: 'Never Gonna', image: 'https://i.ytimg.com/vi/x/hq.jpg' }
  );
  // A cover that isn't a public web address is left out.
  assert.deepEqual(
    readOembed({ title: 'T', thumbnail_url: 'http://127.0.0.1/a.png' }),
    { title: 'T' }
  );
  assert.deepEqual(readOembed(null), {});
  assert.deepEqual(readOembed(['x']), {});
  assert.deepEqual(readOembed({ title: 5 }), {});
});

test('a page’s head can name its own oEmbed answer', async () => {
  const page = 'https://blog.example.com/post/1';
  const named = 'https://blog.example.com/oembed?url=post-1';
  const read = readLinkDetails(
    `<head><title>Post</title><link rel="alternate" type="application/json+oembed" href="/oembed?url=post-1"></head>`,
    page
  );
  assert.equal(read.oembed, named);
  const { run, asked } = fakeFetch({
    [named]: json({
      title: 'Post',
      thumbnail_url: 'https://cdn.example.com/1.jpg',
    }),
  });
  assert.deepEqual(await oembedDetails(page, read.oembed, { fetch: run }), {
    title: 'Post',
    image: 'https://cdn.example.com/1.jpg',
  });
  assert.deepEqual(asked, [named]);
});

test('a page that can’t be read falls back to its service’s answer', async () => {
  const { run } = fakeFetch({
    [POST]: html('<head><title>Page not found</title></head>', 404),
    [knownOembed(POST)!]: json({
      author_name: 'Riya',
      provider_name: 'Twitter',
      html: '<blockquote><p>Bread day</p></blockquote>',
    }),
  });
  assert.deepEqual(await readLinkCard(POST, { fetch: run }), {
    title: 'Riya on Twitter',
    detail: 'Bread day',
  });
});

test('a page without a picture takes the service’s cover, and keeps its own words', async () => {
  const { run } = fakeFetch({
    [VIDEO]: html(
      '<head><meta property="og:title" content="Page title"><meta name="description" content="Page line"></head>'
    ),
    [knownOembed(VIDEO)!]: json({
      title: 'oEmbed title',
      thumbnail_url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
    }),
  });
  assert.deepEqual(await readLinkCard(VIDEO, { fetch: run }), {
    title: 'Page title',
    detail: 'Page line',
    image: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
  });
});

test('a full page isn’t asked about again, and nothing read is null', async () => {
  const page = 'https://shop.example.com/p/1';
  const { run, asked } = fakeFetch({
    [page]: html(
      '<head><meta property="og:title" content="Mug"><meta property="og:image" content="/mug.jpg"></head>'
    ),
  });
  assert.deepEqual(await readLinkCard(page, { fetch: run }), {
    title: 'Mug',
    image: 'https://shop.example.com/mug.jpg',
  });
  assert.deepEqual(asked, [page]);
  const nothing = fakeFetch({});
  assert.equal(
    await readLinkCard('https://blocked.example.com/', { fetch: nothing.run }),
    null
  );
});

test('an agent’s new link card or player reads its link; other sections don’t', () => {
  assert.equal(
    linkToRead('link-card', { href: 'https://example.com/' }),
    'https://example.com/'
  );
  assert.equal(
    linkToRead('instagram-post', {
      url: 'https://www.instagram.com/itsflxkzy/reel/DcgIsU5inpU/',
    }),
    'https://www.instagram.com/itsflxkzy/reel/DcgIsU5inpU/'
  );
  assert.equal(linkToRead('youtube-video', { video: VIDEO }), VIDEO);
  assert.equal(
    linkToRead('link-card', { href: 'javascript:alert(1)' }),
    undefined
  );
  assert.equal(linkToRead('text', { href: 'https://example.com/' }), undefined);
});
