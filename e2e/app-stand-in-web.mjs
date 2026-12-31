// Loaded before the app in the end-to-end tests (playwright.config.ts):
// the sites that live sections are read from (#253), YouTube, GitHub, npm,
// Twitch, a blog and a podcast, for the made-up names e2e/live-sections-use.spec.ts
// pastes. Each starts with "e2e-", and how it ends says how its site
// behaves: "-slow" takes two seconds, "-limited" has answered enough, and
// "-down" fails. An app that takes a page's events (e2e/other-apps.spec.ts)
// answers the status its address ends in, as /e2e-app-401. The email tools
// (e2e/email-tools.spec.ts) are never the real ones: whatever is asked of
// their hosts is answered by src/test/email-tool-stand-in.mjs. Every other
// address goes where it went before.
import {
  isEmailToolHost,
  standInEmailTools,
} from '../src/test/email-tool-stand-in.mjs';
import { jpeg } from '../src/test/live-sources.ts';

const real = globalThis.fetch;
const emailTools = standInEmailTools();
const COVER = 'https://i1.ytimg.com/e2e-cover.jpg';
const CHANNEL = 'UCe2eabcdefghijklmnopqrs';

const text = (type, body) =>
  new Response(body, { headers: { 'content-type': type } });
const json = (body) => Response.json(body);
const repo = (name, owner, stars) => ({
  name,
  owner: { login: owner },
  description: `Keeps ${name} in order.`,
  stargazers_count: stars,
  forks_count: 4,
  language: 'TypeScript',
  fork: false,
  private: false,
  pushed_at: '2026-12-20T10:00:00Z',
});
const item = (title, host, more = '') =>
  `<item><title>${title}</title><link>https://${host}/${encodeURIComponent(title)}</link>
   <pubDate>Sat, 19 Dec 2026 10:00:00 GMT</pubDate>${more}</item>`;
const rss = (items) =>
  text(
    'application/rss+xml',
    `<rss version="2.0"><channel><title>E2E</title>${items}</channel></rss>`
  );

/** What a made-up address answers, or null when it isn't one of ours. */
function answer(url) {
  const { host, pathname, searchParams } = url;
  const app = /\/e2e-app-(\d{3})$/.exec(pathname);
  if (app) return new Response(null, { status: Number(app[1]) });
  if (url.href === COVER)
    return new Response(jpeg(480, 360), {
      headers: { 'content-type': 'image/jpeg' },
    });
  if (host === 'www.youtube.com' && pathname.startsWith('/@e2e-'))
    return text(
      'text/html',
      `<html><head><title>E2E</title></head><body>{"externalId":"${CHANNEL}"}</body></html>`
    );
  if (host === 'www.youtube.com' && searchParams.get('channel_id') === CHANNEL)
    return text(
      'text/xml',
      `<feed xmlns="http://www.w3.org/2005/Atom"><title>E2E</title><entry><title>Centring clay</title>
       <link rel="alternate" href="https://www.youtube.com/watch?v=dQw4w9WgXcQ"/>
       <published>2026-12-18T10:00:00+00:00</published>
       <media:group><media:thumbnail url="${COVER}"/></media:group></entry></feed>`
    );
  if (host === 'e2e-blog.example.org')
    return rss(item('Why I fire twice', host));
  if (host === 'e2e-show.example.org')
    return rss(
      item(
        'Selling at a market',
        host,
        `<enclosure url="https://${host}/1.mp3" type="audio/mpeg"/>`
      )
    );
  // A year of contributions, asked for by name in the body: one a day.
  if (host === 'api.github.com' && pathname === '/graphql')
    return json({
      data: {
        user: {
          contributionsCollection: {
            contributionCalendar: {
              weeks: Array(52).fill({
                contributionDays: Array(7).fill({ contributionCount: 1 }),
              }),
            },
          },
        },
      },
    });
  // Twitch, which asks for a key first: the channel is always live.
  if (host === 'id.twitch.tv')
    return json({ access_token: 'e2e-token', expires_in: 5000000 });
  if (host === 'api.twitch.tv' && pathname === '/helix/streams')
    return json({
      data: searchParams.getAll('user_login').map((login) => ({
        type: 'live',
        user_login: login,
        user_name: login,
        title: 'Glazing the big plates',
      })),
    });
  const inGitHub =
    host === 'api.github.com' &&
    /^\/(repos|users)\/(e2e-[a-z]+)\/([a-z-]+)$/.exec(pathname);
  if (inGitHub && inGitHub[1] === 'repos')
    return json(repo(inGitHub[3], inGitHub[2], 1240));
  if (inGitHub)
    return json([
      repo('kiln-log', inGitHub[2], 1240),
      repo('glaze', inGitHub[2], 310),
    ]);
  if (host === 'registry.npmjs.org' && pathname.startsWith('/e2e-'))
    return json({ name: pathname.split('/')[1], version: '2.4.1' });
  if (host === 'api.npmjs.org' && pathname.includes('/e2e-'))
    return json({ downloads: Array(90).fill({ downloads: 100 }) });
  return null;
}

globalThis.fetch = async function standInWeb(input, init) {
  let url;
  try {
    url = new URL(input instanceof Request ? input.url : String(input));
  } catch {
    return real(input, init);
  }
  if (isEmailToolHost(url.host)) {
    // Nothing reads them here, and a long run would only add up.
    emailTools.calls.length = 0;
    return emailTools.fetchFn(url, init);
  }
  // Only the sites above, so signing in, D1 and the rest are untouched.
  const asks =
    ['api.github.com', 'id.twitch.tv'].includes(url.host) &&
    typeof init?.body === 'string'
      ? `${url.href} ${init.body}`
      : url.href;
  if (url.protocol !== 'https:' || !/e2e/i.test(asks)) return real(input, init);
  if (/-limited\b/.test(asks))
    return new Response('{}', {
      status: 403,
      headers: { 'x-ratelimit-remaining': '0' },
    });
  if (/-down\b/.test(asks)) return new Response('', { status: 503 });
  if (/-slow\b/.test(asks)) await new Promise((done) => setTimeout(done, 2000));
  return answer(url) ?? real(input, init);
};
