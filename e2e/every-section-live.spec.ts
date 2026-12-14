import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { mintAgentToken } from '@buildbase/sdk/mcp';
import { type APIRequestContext, expect, test } from '@playwright/test';
import { APP, livePage, newCreator, signInAs, SITES } from './live-page';

// A published page that uses every section the app offers, read back from
// the sites Worker as a visitor gets it, beside the editor's preview of the
// same draft. A change to @levuche/ui, to how the app draws sections
// (src/components/page-blocks.tsx) or to what a section's settings keep that
// would drop a section from creators' published or draft pages fails here.
//
// Sections are added through the agents' /mcp tools (as e2e/agent.spec.ts
// does), so one run fills them all in seconds; publishing goes through the
// app's own Publish screen. Every section in get_section_catalog must have
// settings below: a new section fails the first test until it's added.

test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server, a local database and the sites Worker.'
);

const ENDPOINT = `${APP}/mcp`;
// The test signing secret from e2e/e2e.env, as e2e/agent.spec.ts uses it.
const SECRET = 'e2e-agent-signing-secret-not-a-real-one-0000000000';
const creatorOf = (session: string) =>
  createHash('sha256').update(session).digest('hex').slice(0, 24);

async function editToken(session: string) {
  const { token } = await mintAgentToken({
    claims: {
      id: creatorOf(session),
      email: 'creator@example.com',
      clientId: 'e2e-agent',
      scope: ['sites:read', 'sites:edit'],
      resource: [ENDPOINT],
      sessionId: session,
    },
    secret: SECRET,
  });
  return token;
}

let callId = 0;
async function tool(
  request: APIRequestContext,
  token: string,
  name: string,
  args: Record<string, unknown>
) {
  const answer = await request.post(ENDPOINT, {
    headers: {
      Accept: 'application/json, text/event-stream',
      'Content-Type': 'application/json',
      'MCP-Protocol-Version': '2025-11-25',
      Authorization: `Bearer ${token}`,
    },
    data: {
      jsonrpc: '2.0',
      id: ++callId,
      method: 'tools/call',
      params: { name, arguments: args },
    },
  });
  expect(answer.status(), name).toBe(200);
  const { result } = await answer.json();
  expect(
    result.isError ?? false,
    `${name}: ${JSON.stringify(result.content)}`
  ).toBe(false);
  return result.structuredContent;
}

/** A small plain PNG, drawn here so the test carries no picture file. */
function png(size: number, [r, g, b]: [number, number, number]) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (bytes: Buffer) => {
    let c = 0xffffffff;
    for (const byte of bytes) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const check = Buffer.alloc(4);
    check.writeUInt32BE(crc(body));
    return Buffer.concat([length, body, check]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(size * 3)]);
  for (let x = 0; x < size; x++) row.set([r, g, b], 1 + x * 3);
  const pixels = Buffer.concat(Array.from({ length: size }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0)),
  ]).toString('base64');
}

/**
 * The fewest settings that put each section on a live page, with a picture
 * where it takes one. `picture` is an address from upload_picture.
 */
const SETTINGS = (
  picture: string
): Record<string, Record<string, unknown>> => ({
  'creator-header': { name: 'Maya Rivers', tagline: 'Ceramics in Pune.' },
  'social-icons': {
    links: [
      { href: 'https://instagram.com/maya', label: 'Instagram' },
      { href: 'https://www.tiktok.com/@maya', label: 'TikTok' },
      { href: 'https://youtube.com/@maya', label: 'YouTube' },
      { href: 'https://x.com/maya', label: 'X' },
      // No platform's mark: shows its name beside the globe (#685).
      { href: 'https://maya.example.com', label: 'Studio' },
    ],
  },
  'social-card': { platform: 'instagram', handle: 'maya' },
  'save-contact': {
    contact: { name: 'Maya Rivers', phone: '+44 20 7946 0000' },
  },
  'link-list': {
    links: [
      { label: 'Book a class', href: 'https://example.com/classes' },
      { label: 'Shop', href: 'https://example.com/shop', image: picture },
    ],
  },
  'link-card': { href: 'https://example.com/workshop', title: 'Workshop' },
  'featured-link': {
    href: 'https://example.com/new',
    title: 'New collection',
    image: picture,
  },
  'logo-tile': { href: 'https://example.com/press', title: 'Press' },
  'link-chip': { href: 'https://github.com/', title: 'GitHub' },
  'app-badges': {
    apps: [
      { store: 'app-store', href: 'https://apps.apple.com/app/id284882215' },
      {
        store: 'google-play',
        href: 'https://play.google.com/store/apps/details?id=com.example',
      },
    ],
  },
  'booking-card': { title: 'Portrait session', href: 'https://cal.com/maya' },
  'membership-card': {
    title: 'Club',
    price: '£5',
    perks: ['A monthly workshop'],
    href: 'https://example.com/join',
  },
  collection: { items: [{ title: 'Sunrise print', image: picture }] },
  'site-image': { src: picture, alt: 'A blue square' },
  'image-grid': {
    images: [
      { src: picture, alt: 'One' },
      { src: picture, alt: 'Two' },
    ],
  },
  'text-block': { text: 'Small-batch mugs, **made by hand**.' },
  'section-heading': { title: 'Recent work' },
  'quote-block': { quote: 'Lovely mugs.' },
  spacer: {},
  testimonials: { items: [{ quote: 'So kind.', name: 'Rohan' }] },
  'faq-list': { items: [{ question: 'Do you ship?', answer: 'Yes.' }] },
  'message-card': { channel: 'email', to: 'hello@example.com', name: 'Maya' },
  'form-section': { fields: [{ label: 'Your name' }] },
  'contact-form': { title: 'Write to me' },
  'newsletter-band': { title: 'My letter' },
  'local-time': { city: 'mumbai' },
  'map-card': { place: 'Riverside studio' },
  'qr-code': { value: 'https://example.com' },
  'youtube-video': {
    video: 'https://www.youtube.com/watch?v=jNQXAC9IVRw',
    title: 'Studio tour',
  },
  'spotify-embed': {
    url: 'https://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy',
    title: 'Album',
  },
  'soundcloud-embed': {
    url: 'https://soundcloud.com/forss/flickermood',
    title: 'Mix',
  },
  'apple-music-embed': {
    url: 'https://music.apple.com/us/album/1989/1708308989',
    title: 'Album',
  },
  'deezer-embed': {
    url: 'https://www.deezer.com/en/album/302127',
    title: 'Album',
  },
  'tiktok-video': {
    url: 'https://www.tiktok.com/@scout2015/video/6718335390845095173',
    title: 'Clip',
  },
  'instagram-post': {
    url: 'https://www.instagram.com/p/C1a2b3c4d5e/',
    title: 'Post',
  },
  'link-embed': { url: 'https://vimeo.com/76979871', title: 'Film' },
  'calendar-embed': {
    src: 'https://calendar.google.com/calendar/embed?src=maya%40example.com',
    title: 'Classes',
  },
  'ticket-embed': {
    src: 'https://lu.ma/event/evt-abc123XYZ',
    title: 'Tickets',
  },
  'booking-embed': { src: 'https://cal.com/maya/30min', title: 'Book a call' },
  // Pack sections kept free for now (#1011).
  countdown: { to: '2030-01-01T09:00:00Z', title: 'The course opens in' },
  'logo-strip': { logos: [{ src: picture, alt: 'Morning Mill' }] },
  'text-strip': { items: ['New pots every Friday', 'Classes'] },
  'media-kit': {
    title: 'Work with me',
    numbers: [{ value: '12K', label: 'Followers' }],
  },
  'stats-row': { stats: [{ value: 48, label: 'Classes taught' }] },
  timeline: { items: [{ date: '2021', title: 'First class' }] },
  'goal-tracker': { title: 'A new kiln', target: 1200, current: 300 },
  'progress-list': { items: [{ label: 'Throwing', value: 80 }] },
  'reel-grid': {
    reels: [
      { image: picture, label: 'A bowl', href: 'https://example.com/reel' },
    ],
  },
  'image-carousel': {
    slides: [
      { src: picture, alt: 'A blue bowl' },
      { src: picture, alt: 'A green cup' },
    ],
  },
  'before-after': {
    before: { src: picture, alt: 'The clay' },
    after: { src: picture, alt: 'The bowl' },
  },
  'now-playing': { kind: 'reading', title: 'A book on glazes' },
  'tech-stack': { items: [{ name: 'Stoneware' }, { name: 'Porcelain' }] },
  'discount-code': { code: 'CLAY10', detail: '10% off a class' },
  'tile-gallery': { items: [{ src: picture, alt: 'A blue bowl' }] },
  'video-tile': {
    src: 'https://example.com/videos/bowl.mp4',
    title: 'Throwing a bowl',
  },
  'audio-player': {
    src: 'https://example.com/audio/episode-1.mp3',
    title: 'Episode 1',
  },
});

/** The section types a page shows, in order, from its HTML, without the
 * footer every page gets. */
const sectionsIn = (html: string) =>
  [...html.matchAll(/data-block="([a-z0-9-]+)"/g)]
    .map(([, type]) => type)
    .filter((type) => type !== 'creator-footer');

/**
 * A player or post a live page can't show in place (no poster could be
 * read, as in this run, which reaches no other site; or one that needs a
 * script) is drawn as a link card to it instead: still there, never gone.
 */
const PLAYERS = new Set([
  'youtube-video',
  'spotify-embed',
  'soundcloud-embed',
  'apple-music-embed',
  'deezer-embed',
  'tiktok-video',
  'instagram-post',
  'link-embed',
  'calendar-embed',
  'ticket-embed',
  'booking-embed',
]);
/** Sections the app reads from their own site before they show (#1014). */
const READ_FROM_SOURCE = new Set(['github-profile']);

const drawnAs = (types: string[], shown: string[]) =>
  types.map((type, i) =>
    PLAYERS.has(type) && shown[i] === 'link-card' ? 'link-card' : type
  );

test('a page with every section publishes, and each shows on the live page and in the editor', async ({
  page,
  request,
}, info) => {
  // One run is enough for the data; the phone project checks the layout.
  test.setTimeout(180_000);
  const session = newCreator();
  await signInAs(page, session);
  const { id, handle } = await livePage(page, request, 'Every section');
  const token = await editToken(session);

  // Every section the app offers has settings here.
  const { sections } = await tool(request, token, 'get_section_catalog', {});
  // A GitHub profile shows only once the app has read it from GitHub
  // (#1014), which this run, reaching no other site, can't do; what it draws
  // from what's kept is in src/lib/no-script-sections.test.ts.
  const types: string[] = sections
    .map((section: { type: string }) => section.type)
    .filter((type: string) => !READ_FROM_SOURCE.has(type));
  const {
    picture: { address: picture },
  } = await tool(request, token, 'upload_picture', {
    site_id: id,
    request_key: `every-section-${info.project.name}`,
    data: `data:image/png;base64,${png(64, [36, 37, 122])}`,
  });
  const settings = SETTINGS(picture);
  expect(
    types.filter((type) => !(type in settings)),
    'Add settings for each new section to SETTINGS'
  ).toEqual([]);

  // The page's own first sections go, so each type shows once, in order.
  const draft = await tool(request, token, 'get_page', { site_id: id });
  // get_page answers each section's section_id, as remove_section takes it
  // (#519).
  for (const section of draft.sections)
    await tool(request, token, 'remove_section', {
      site_id: id,
      section_id: section.section_id,
    });
  for (const type of types)
    await tool(request, token, 'add_section', {
      site_id: id,
      type,
      settings: settings[type],
    });
  const ready = await tool(request, token, 'publish_site', { site_id: id });
  expect(ready.needs_fixing, 'every section is filled in').toEqual([]);

  // Published on the app's own Publish screen, as a creator does.
  await page.goto(`${APP}/sites/${id}/publish`);
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByRole('status').first()).toHaveText(
    'Version 2 is live.'
  );

  // The live page draws every section, once, in the order they were added.
  const live = await request.get(`${SITES}/${handle}`);
  expect(live.status()).toBe(200);
  const html = await live.text();
  const shownLive = sectionsIn(html);
  expect(shownLive).toEqual(drawnAs(types, shownLive));
  // Nothing on the live page asks the creator to finish a section.
  expect(html).not.toMatch(/to show this section/);

  // Social icons carry each platform's own mark, not a shared camera,
  // play button or globe: TikTok must not look like YouTube.
  await page.context().clearCookies();
  await page.goto(`${SITES}/${handle}`);
  const marks = page.locator('[data-block="social-icons"] svg[data-platform]');
  await expect(marks).toHaveCount(4);
  expect(
    await marks.evaluateAll((all) => all.map((one) => one.dataset.platform))
  ).toEqual(['instagram', 'tiktok', 'youtube', 'x']);
  // A link with no platform's mark shows its name, not a bare globe.
  await expect(
    page.locator('[data-block="social-icons"] [data-link-name]')
  ).toHaveText(['Studio']);

  // Every picture on the live page answers as a picture. (Asked for here,
  // not read from the page: the live page's CSP allows only https
  // pictures, and the app answers on http on this computer.)
  const pictures = await page
    .locator('img[src]')
    .evaluateAll((all) =>
      [...new Set(all.map((img) => (img as HTMLImageElement).src))].filter(
        (src) => !src.startsWith('data:')
      )
    );
  expect(pictures.length).toBeGreaterThan(0);
  for (const src of pictures) {
    const answer = await request.get(src);
    expect(answer.status(), src).toBe(200);
    expect(answer.headers()['content-type'], src).toMatch(/^image\//);
  }
  // Nothing scrolls sideways.
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    )
  ).toBeLessThanOrEqual(0);

  // The editor's preview of the same draft draws the same sections.
  await signInAs(page, session);
  await page.goto(`${APP}/sites/${id}/edit`);
  const preview = page.locator('[data-preview-screen]').first();
  if (!(await preview.isVisible()))
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(preview.locator('[data-block="creator-header"]')).toBeVisible();
  const shown = await preview
    .locator('[data-block]')
    .evaluateAll((all) =>
      all
        .filter((one) => !one.parentElement?.closest('[data-block]'))
        .map((one) => one.getAttribute('data-block'))
    );
  expect(shown).toEqual(drawnAs(types, shown as string[]));
});
