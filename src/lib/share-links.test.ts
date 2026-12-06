// Short Share links opened for their full link (#249), against a stand-in
// for the services: the real ones can't be reached from tests. Run with
// `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { openShareLink } = await import('./share-links.ts');

const TRACK = 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC';
const VIDEO = 'https://www.tiktok.com/@riya/video/7234567890123456789';

/** A stand-in web: each address answers as given; anything else is a 404. */
function web(answers: Record<string, () => Response>) {
  const asked: string[] = [];
  const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    asked.push(url);
    assert.equal(init?.redirect, 'manual');
    const answer = answers[url];
    return answer ? answer() : new Response('Not found', { status: 404 });
  }) as typeof globalThis.fetch;
  return { fetch, asked };
}

const to =
  (location: string, status = 302) =>
  () =>
    new Response(null, { status, headers: { location } });

const page = (head: string) => () =>
  new Response(
    `<!doctype html><html><head>${head}</head><body>…</body></html>`,
    {
      headers: { 'content-type': 'text/html; charset=utf-8' },
    }
  );

test('a redirect to the full link gives it, with the share trackers off', async () => {
  const { fetch, asked } = web({
    'https://spotify.link/abc123': to(
      `${TRACK}?si=riyas-share&utm_source=copy-link`,
      307
    ),
  });
  assert.equal(
    await openShareLink('https://spotify.link/abc123', { fetch }),
    TRACK
  );
  // The full link itself isn't fetched: the address is enough.
  assert.deepEqual(asked, ['https://spotify.link/abc123']);
});

test('a chain of redirects is followed to the link that plays', async () => {
  const { fetch } = web({
    'https://vm.tiktok.com/ZM8abc/': to(
      'https://m.tiktok.com/v/7234567890123456789.html'
    ),
    'https://m.tiktok.com/v/7234567890123456789.html': to(
      `${VIDEO}?_r=1&_t=8abc&is_from_webapp=1&sender_device=pc`
    ),
  });
  assert.equal(
    await openShareLink('https://vm.tiktok.com/ZM8abc/', { fetch }),
    VIDEO
  );
});

test('a page that sends the browser on by script is read for its own address', async () => {
  const { fetch } = web({
    'https://spotify.link/xyz': page(
      `<meta property="og:url" content="${TRACK}?si=abc"><script>location="…"</script>`
    ),
  });
  assert.equal(
    await openShareLink('https://spotify.link/xyz', { fetch }),
    TRACK
  );
});

test('a short link that leads anywhere else gives nothing', async () => {
  const { fetch, asked } = web({
    'https://spotify.link/elsewhere': to('https://example.org/landing'),
    'https://example.org/landing': page(
      '<link rel="canonical" href="https://example.org/">'
    ),
    'https://spotify.link/private': to('http://127.0.0.1/admin'),
    'https://spotify.link/loop': to('https://spotify.link/loop'),
    'https://spotify.link/other': to(
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
    ),
    'https://spotify.link/bad-page': page(
      `<meta property="og:url" content="https://evil.example.net/">`
    ),
  });
  for (const link of [
    'https://spotify.link/elsewhere',
    'https://spotify.link/private',
    'https://spotify.link/loop',
    // Another service's video isn't this service's link.
    'https://spotify.link/other',
    'https://spotify.link/bad-page',
    'https://spotify.link/gone',
  ])
    assert.equal(await openShareLink(link, { fetch }), null, link);
  // A private address is never asked for.
  assert.equal(asked.includes('http://127.0.0.1/admin'), false);
  // A loop stops after a few hops.
  assert.ok(
    asked.filter((url) => url === 'https://spotify.link/loop').length <= 6
  );
});

test('only a short Share link is opened', async () => {
  const { fetch, asked } = web({});
  assert.equal(await openShareLink(TRACK, { fetch }), null);
  assert.equal(await openShareLink('https://example.com/abc', { fetch }), null);
  assert.deepEqual(asked, []);
});

test('a service that is slow or fails gives nothing', async () => {
  const fetch = (async () => {
    throw new Error('timed out');
  }) as typeof globalThis.fetch;
  assert.equal(
    await openShareLink('https://on.soundcloud.com/abc', { fetch }),
    null
  );
});

test('a profile’s short Share link gives the profile, without its query (#12)', async () => {
  const { fetch, asked } = web({
    'https://pin.it/1AbCdEf': to(
      'https://api.pinterest.com/url_shortener/1AbCdEf/redirect/',
      301
    ),
    'https://api.pinterest.com/url_shortener/1AbCdEf/redirect/': to(
      'https://www.pinterest.com/riyabakes/?invite_code=abc&sender=123'
    ),
    'https://www.facebook.com/share/1AbCdEfGh/': to(
      'https://www.facebook.com/riya.bakes?mibextid=ZbWKwL&rdid=abc'
    ),
    'https://m.facebook.com/share/2AbCdEfGh/': page(
      '<link rel="canonical" href="https://www.facebook.com/riya.bakes/">'
    ),
  });
  assert.equal(
    await openShareLink('https://pin.it/1AbCdEf', { fetch }),
    'https://www.pinterest.com/riyabakes/'
  );
  assert.equal(
    await openShareLink('https://www.facebook.com/share/1AbCdEfGh/', {
      fetch,
    }),
    'https://www.facebook.com/riya.bakes'
  );
  assert.equal(
    await openShareLink('https://m.facebook.com/share/2AbCdEfGh/', { fetch }),
    'https://www.facebook.com/riya.bakes/'
  );
  // The profile itself isn't fetched: the address is enough.
  assert.ok(!asked.some((url) => url.includes('riyabakes/?')));
});

test('a profile’s short link that leads to a pin, a post or a sign-in gives nothing', async () => {
  const { fetch } = web({
    'https://pin.it/2AbCdEf': to('https://www.pinterest.com/pin/123456789012/'),
    'https://www.pinterest.com/pin/123456789012/': page('<title>A pin</title>'),
    'https://www.facebook.com/share/3AbCdEfGh/': to(
      'https://www.facebook.com/login/?next=https%3A%2F%2Fwww.facebook.com%2Fshare%2F3AbCdEfGh%2F'
    ),
    'https://www.facebook.com/login/?next=https%3A%2F%2Fwww.facebook.com%2Fshare%2F3AbCdEfGh%2F':
      page('<title>Log in</title>'),
    'https://www.facebook.com/share/4AbCdEfGh/': to(
      'https://www.instagram.com/riya.bakes/'
    ),
  });
  for (const link of [
    'https://pin.it/2AbCdEf',
    'https://www.facebook.com/share/3AbCdEfGh/',
    // Another platform's profile isn't this one's.
    'https://www.facebook.com/share/4AbCdEfGh/',
  ])
    assert.equal(await openShareLink(link, { fetch }), null, link);
  // A post's Share link isn't opened at all: it never leads to a profile.
  const none = web({});
  assert.equal(
    await openShareLink('https://www.facebook.com/share/p/1AbCdEfGh/', {
      fetch: none.fetch,
    }),
    null
  );
  assert.deepEqual(none.asked, []);
});
