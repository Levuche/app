// Reading a linked page for a link card (#5): which addresses may be
// fetched, what is read from a page's head, and how a card is filled in.
// Run with `npm test`; fetch is a stand-in, so nothing reaches the web.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  canFetchLink,
  fetchLinkJson,
  fetchLinkPage,
  fetchLinkPicture,
  fillLinkCard,
  refreshLinkCard,
  MAX_TITLE,
  plainText,
  readLinkDetails,
} from './link-details.ts';

test('only pages on the open web are fetched', () => {
  for (const link of [
    'https://example.com/cakes',
    'http://shop.co.uk/',
    'https://www.example.com:443/a?b=c',
    'https://xn--bcher-kva.de/',
  ])
    assert.ok(canFetchLink(link), link);
  for (const link of [
    'not a link',
    'javascript:alert(1)',
    'ftp://example.com/file',
    'file:///etc/passwd',
    'http://localhost:3000/',
    'http://app.localhost/',
    'http://127.0.0.1/',
    'http://10.0.0.8/',
    'http://169.254.169.254/latest/meta-data/',
    'http://[::1]/',
    'http://0x7f.1/',
    'http://2130706433/',
    'http://intranet/',
    'https://printer.local/',
    'https://wiki.internal/',
    'https://bakery.example/',
    'https://site.test/',
    'https://user:secret@example.com/',
    'https://example.com:8080/',
  ])
    assert.equal(canFetchLink(link), false, link);
});

const PAGE = `<!doctype html><html><head>
<meta charset="utf-8">
<title>Riya's bakery | Home</title>
<!-- <meta property="og:title" content="Old title"> -->
<script>document.write('<meta property="og:image" content="https://evil.example/x.png">')</script>
<meta property="og:title" content="Riya&#39;s bakery &amp; caf&eacute;">
<meta content="Sourdough   and cakes,&#x20;baked every morning." property="og:description">
<meta property="og:image" content="/pictures/loaf.jpg">
<meta property="og:image:alt" content="A loaf on a table">
<link rel="icon" href="/favicon.ico">
<link rel="icon" type="image/svg+xml" href="/icon.svg">
<link rel="apple-touch-icon" href="/touch.png">
</head><body><meta property="og:title" content="In the body"></body></html>`;

test('a page head gives its title, line, picture and icon', () => {
  assert.deepEqual(readLinkDetails(PAGE, 'https://riya.example.com/shop/'), {
    // Entities decoded; an unknown one is kept as written.
    title: "Riya's bakery & caf&eacute;",
    detail: 'Sourdough and cakes, baked every morning.',
    image: 'https://riya.example.com/pictures/loaf.jpg',
    imageAlt: 'A loaf on a table',
    icon: 'https://riya.example.com/touch.png',
  });
});

test('without sharing tags, the title, description and a PNG icon', () => {
  const html = `<head><TITLE>  Plain
    page </TITLE><meta name="description" content='Just words.'>
    <link rel="shortcut icon" href="/favicon.ico">
    <link rel="icon" type="image/png" sizes="32x32" href="icons/32.png">
    <meta name="twitter:image" content="https://cdn.example.com/card.webp"></head>`;
  assert.deepEqual(readLinkDetails(html, 'https://example.com/a/b'), {
    title: 'Plain page',
    detail: 'Just words.',
    image: 'https://cdn.example.com/card.webp',
    icon: 'https://example.com/a/icons/32.png',
  });
});

test('nothing unsafe or unkeepable is taken from a page', () => {
  const html = `<head>
    <meta property="og:image" content="javascript:alert(1)">
    <link rel="icon" href="data:image/png;base64,AAAA">
    <link rel="icon" href="/favicon.ico">
    <meta property="og:title" content="Same">
    <meta property="og:description" content="Same">
    <meta property="og:title" content="Second">
  </head>`;
  // The first og:title counts; a line that only repeats the title is left
  // out; no picture or icon is usable.
  assert.deepEqual(readLinkDetails(html, 'https://example.com/'), {
    title: 'Same',
  });
  assert.deepEqual(readLinkDetails('', 'https://example.com/'), {});
});

test('text is tidied and cut at a word', () => {
  assert.equal(plainText('a‮b​c\n\td', 20), 'a b c d');
  assert.equal(plainText('<b>Bold</b> words', 20), 'Bold words');
  const long = plainText('word '.repeat(60), MAX_TITLE);
  assert.ok(long.length <= MAX_TITLE, long);
  assert.ok(long.endsWith('word…'), long);
});

/** A stand-in for fetch, answering from a table of addresses. */
function fakeFetch(
  pages: Record<
    string,
    {
      status?: number;
      type?: string;
      body?: string | Uint8Array<ArrayBuffer>;
      location?: string;
    }
  >
) {
  const asked: string[] = [];
  const run = (async (input: string | URL | Request) => {
    const url = String(input);
    asked.push(url);
    const page = pages[url];
    if (!page) return new Response('missing', { status: 404 });
    const headers = new Headers();
    if (page.type) headers.set('content-type', page.type);
    if (page.location) headers.set('location', page.location);
    return new Response(page.body ?? null, {
      status: page.status ?? 200,
      headers,
    });
  }) as typeof fetch;
  return { run, asked };
}

test('a page is read through checked redirects, up to its head', async () => {
  const { run, asked } = fakeFetch({
    'https://short.example.com/x': {
      status: 301,
      location: 'https://www.example.com/page',
    },
    'https://www.example.com/page': {
      type: 'text/html; charset=utf-8',
      body: `<head><title>Here</title></head><body>${'x'.repeat(1000)}</body>`,
    },
  });
  const page = await fetchLinkPage('https://short.example.com/x', {
    fetch: run,
  });
  assert.equal(page?.url, 'https://www.example.com/page');
  assert.match(page?.html ?? '', /<title>Here<\/title>/);
  assert.deepEqual(asked, [
    'https://short.example.com/x',
    'https://www.example.com/page',
  ]);
});

test('a redirect to this machine, or a page that isn’t one, is refused', async () => {
  const { run, asked } = fakeFetch({
    'https://example.com/away': {
      status: 302,
      location: 'http://169.254.169.254/latest/meta-data/',
    },
    'https://example.com/file.pdf': { type: 'application/pdf', body: '%PDF' },
    'https://example.com/loop': {
      status: 302,
      location: 'https://example.com/loop',
    },
  });
  assert.equal(
    await fetchLinkPage('https://example.com/away', { fetch: run }),
    null
  );
  assert.ok(!asked.some((url) => url.includes('169.254')));
  assert.equal(
    await fetchLinkPage('https://example.com/file.pdf', { fetch: run }),
    null
  );
  assert.equal(
    await fetchLinkPage('https://example.com/loop', { fetch: run }),
    null
  );
  assert.equal(await fetchLinkPage('http://localhost/', { fetch: run }), null);
});

test('what is sent with a request is never sent on to another address', async () => {
  const asked: { url: string; method?: string; body?: unknown }[] = [];
  const run = (async (url: string, init?: RequestInit) => {
    asked.push({ url, method: init?.method, body: init?.body });
    return url.endsWith('/moved')
      ? new Response(null, {
          status: 307,
          headers: { location: 'https://api.example.com/graphql' },
        })
      : Response.json({ data: 1 });
  }) as typeof fetch;
  const body = '{"query":"{ me }"}';
  const ask = (path: string) =>
    fetchLinkJson(`https://api.example.com/${path}`, undefined, {
      fetch: run,
      body,
    });
  assert.deepEqual(await ask('graphql'), { data: 1 });
  assert.equal(await ask('moved'), null);
  assert.deepEqual(asked, [
    { url: 'https://api.example.com/graphql', method: 'POST', body },
    { url: 'https://api.example.com/moved', method: 'POST', body },
  ]);
});

test('a picture is taken only when it is one and small enough', async () => {
  const bytes = new Uint8Array(64).fill(7);
  const { run } = fakeFetch({
    'https://example.com/a.png': { type: 'image/png', body: bytes },
    'https://example.com/page': { type: 'text/html', body: '<p>hi</p>' },
  });
  assert.deepEqual(
    await fetchLinkPicture('https://example.com/a.png', 1000, { fetch: run }),
    bytes
  );
  assert.equal(
    await fetchLinkPicture('https://example.com/a.png', 10, { fetch: run }),
    null
  );
  assert.equal(
    await fetchLinkPicture('https://example.com/page', 1000, { fetch: run }),
    null
  );
});

test('a card is filled only where the creator left it as it started', () => {
  const read = {
    title: 'Riya’s bakery',
    detail: 'Sourdough every morning.',
    image: 'https://app.example.com/files/1',
    imageAlt: 'A loaf',
    favicon: 'https://app.example.com/files/2',
  };
  // Just added: the title is still the site's name.
  assert.deepEqual(
    fillLinkCard(
      { href: 'https://riya.example.com/', title: 'riya.example.com' },
      read,
      'riya.example.com'
    ),
    { href: 'https://riya.example.com/', ...read }
  );
  // The creator typed a title and a picture meanwhile: those stay.
  assert.deepEqual(
    fillLinkCard(
      {
        href: 'https://riya.example.com/',
        title: 'My shop',
        image: 'https://app.example.com/files/9',
      },
      read,
      'riya.example.com'
    ),
    {
      href: 'https://riya.example.com/',
      title: 'My shop',
      image: 'https://app.example.com/files/9',
      detail: read.detail,
      favicon: read.favicon,
    }
  );
  // Nothing read: nothing to save.
  assert.equal(fillLinkCard({ title: 'x' }, {}, 'x'), null);
});

test('reading the page again brings the card up to date', () => {
  const card = {
    href: 'https://riya.example.com/',
    title: 'My shop',
    detail: 'Old line',
    image: 'https://app.example.com/files/9',
    imageAlt: 'An old loaf',
    look: 'wide',
  };
  // The page's title, line, picture and icon replace the card's; its look
  // and link stay.
  assert.deepEqual(
    refreshLinkCard(card, {
      title: 'Riya’s bakery',
      detail: 'Sourdough every morning.',
      image: 'https://app.example.com/files/1',
      imageAlt: 'A loaf',
      favicon: 'https://app.example.com/files/2',
    }),
    {
      ...card,
      title: 'Riya’s bakery',
      detail: 'Sourdough every morning.',
      image: 'https://app.example.com/files/1',
      imageAlt: 'A loaf',
      favicon: 'https://app.example.com/files/2',
    }
  );
  // What the page leaves out stays, and a new picture with no description
  // drops the old picture's.
  const withoutAlt: Record<string, unknown> = { ...card };
  delete withoutAlt.imageAlt;
  assert.deepEqual(
    refreshLinkCard(card, { image: 'https://app.example.com/files/3' }),
    { ...withoutAlt, image: 'https://app.example.com/files/3' }
  );
  // Nothing new on the page: nothing to change.
  assert.equal(refreshLinkCard(card, { title: 'My shop' }), null);
  assert.equal(refreshLinkCard(card, {}), null);
});
