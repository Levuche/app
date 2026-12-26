import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { mintAgentToken } from '@buildbase/sdk/mcp';
import { type APIRequestContext, expect, test } from '@playwright/test';
import { APP, livePage, newCreator, signInAs, SITES } from './live-page';
import { liveSections } from './live-sections';
import { SETTINGS } from './section-settings';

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

/** The section types a page shows, in order, from its HTML, without the
 * footer every page gets. */
const sectionsIn = (html: string) =>
  [...html.matchAll(/data-block="([a-z0-9-]+)"/g)]
    .map(([, type]) => type)
    .filter((type) => type !== 'creator-footer');

/**
 * The players a live page plays on the page itself (ui 0.30.0, #1223):
 * each draws its cover as the summary of a <details> and its player as an
 * <object> the browser loads only once a visitor opens it, with or without
 * a cover (none could be read in this run, which reaches no other site).
 */
const PLAYS_IN_PLACE = [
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
/**
 * A calendar, tickets or a booking page a live page can't show in place
 * (each needs a script or a frame) is drawn as a link card to it instead:
 * still there, never gone.
 */
const PLAYERS = new Set(['calendar-embed', 'ticket-embed', 'booking-embed']);
/** Sections the app reads from their own site before they show (#1014, #253). */
const READ_FROM_SOURCE = new Set([
  'github-profile',
  ...Object.keys(liveSections()),
]);

/** The most sections one page holds (MAX_BLOCKS in src/lib/db.ts). */
const PAGE_HOLDS = 60;
/** Sections the checks below look at by name, so they're on the first page. */
const LOOKED_AT = new Set([
  ...PLAYS_IN_PLACE,
  'creator-header',
  'social-icons',
  'locked-link',
]);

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
  // A section the app reads shows only once it has read it from its site
  // (#1014, #253), which this run, reaching no other site, can't do; what
  // each draws from what's kept is in src/lib/no-script-sections.test.ts
  // and the render check's live-sections page.
  const offered: string[] = sections
    .map((section: { type: string }) => section.type)
    .filter((type: string) => !READ_FROM_SOURCE.has(type));
  const known = SETTINGS('');
  expect(
    offered.filter((type) => !(type in known)),
    'Add settings for each new section to SETTINGS'
  ).toEqual([]);
  // The app offers more sections than one page holds: the last ones that
  // nothing below looks at by name get a page of their own at the end.
  const over = Math.max(0, offered.length - PAGE_HOLDS);
  const others = offered.filter((type) => !LOOKED_AT.has(type));
  const later = others.slice(others.length - over);
  const types = offered.filter((type) => !later.includes(type));
  expect(types.length).toBeLessThanOrEqual(PAGE_HOLDS);

  // The page's own first sections go, so each type shows once, in order.
  const publishOnly = async (id: string, wanted: string[]) => {
    const draft = await tool(request, token, 'get_page', { site_id: id });
    // get_page answers each section's section_id, as remove_section takes it
    // (#519).
    for (const section of draft.sections)
      await tool(request, token, 'remove_section', {
        site_id: id,
        section_id: section.section_id,
      });
    // A picture belongs to the page it was uploaded to.
    const { picture } = await tool(request, token, 'upload_picture', {
      site_id: id,
      request_key: `every-section-${info.project.name}-${id}`,
      data: `data:image/png;base64,${png(64, [36, 37, 122])}`,
    });
    const settings = SETTINGS(picture.address);
    for (const type of wanted)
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
  };
  await publishOnly(id, types);

  // The live page draws every section, once, in the order they were added.
  const live = await request.get(`${SITES}/${handle}`);
  expect(live.status()).toBe(200);
  const html = await live.text();
  const shownLive = sectionsIn(html);
  expect(shownLive).toEqual(drawnAs(types, shownLive));
  // Nothing on the live page asks the creator to finish a section.
  expect(html).not.toMatch(/to show this section/);

  // Each player plays on the page itself: a <details> a press opens, with
  // the player as an <object> from an address the page's own policy lets
  // load, in object-src and frame-src, and still no script (#1223).
  const policy = live.headers()['content-security-policy'] ?? '';
  const allowed = (name: string) =>
    policy
      .split('; ')
      .find((one) => one.startsWith(`${name} `))
      ?.split(' ')
      .slice(1) ?? [];
  expect(policy).not.toMatch(/script-src/);
  for (const type of PLAYS_IN_PLACE) {
    const from = html.indexOf(`data-block="${type}"`);
    expect(from, type).toBeGreaterThan(-1);
    // Up to the next section: sections don't nest here.
    const next = html.indexOf('data-block="', from + 1);
    const section = html.slice(from, next < 0 ? undefined : next);
    expect(section, type).toMatch(/<details[^>]* data-player="in-place"/);
    expect(section, type).toMatch(/<summary[^>]* aria-label="[^"]+"/);
    const data = /<object[^>]* data="([^"]+)"/.exec(section)?.[1];
    expect(data, `${type} draws its player`).toBeTruthy();
    const origin = new URL(data!.replaceAll('&amp;', '&')).origin;
    expect(allowed('object-src'), `${type}: ${origin}`).toContain(origin);
    expect(allowed('frame-src'), `${type}: ${origin}`).toContain(origin);
  }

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

  // The link behind a code isn't on the page: a wrong code asks again, the
  // right one opens it, with no script (#513).
  expect(html).not.toMatch(/behind-the-code|Clay 10/);
  const lock = page.locator('[data-block="locked-link"]');
  await lock.locator('summary').click();
  await lock.getByLabel('Code').fill('clay');
  await lock.locator('button[type="submit"]').click();
  await expect(lock.locator('details[open] [role="status"]')).toHaveText(
    /code/i
  );
  expect(await page.content()).not.toMatch(/behind-the-code|Clay 10/);
  await page.route('https://example.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<h1>Behind it</h1>' })
  );
  await lock.getByLabel('Code').fill('clay 10');
  await lock.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/^https:\/\/example\.com\/behind-the-code/);
  await page.goto(`${SITES}/${handle}`);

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
  const expectPreview = async (id: string, wanted: string[]) => {
    await page.goto(`${APP}/sites/${id}/edit`);
    const preview = page.locator('[data-preview-screen]').first();
    // On a phone the preview is behind a tab. With this many sections the
    // editor is drawn before its buttons work, and a press in between does
    // nothing, so it presses until the preview shows.
    await expect(async () => {
      if (!(await preview.isVisible()))
        await page
          .getByRole('button', { name: 'Preview', exact: true })
          .click({ timeout: 2_000 });
      await expect(
        preview.locator('[data-block="creator-header"]')
      ).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    const shown = await preview
      .locator('[data-block]')
      .evaluateAll((all) =>
        all
          .filter((one) => !one.parentElement?.closest('[data-block]'))
          .map((one) => one.getAttribute('data-block'))
      );
    expect(shown).toEqual(drawnAs(wanted, shown as string[]));
  };
  await expectPreview(id, types);

  // The sections that didn't fit, under the profile of a second page. (Not
  // on the first one emptied: that's more calls than an agent gets a minute.)
  if (later.length) {
    const rest = ['creator-header', ...later];
    const second = await livePage(page, request, 'The other sections');
    await publishOnly(second.id, rest);
    const answer = await request.get(`${SITES}/${second.handle}`);
    expect(answer.status()).toBe(200);
    const again = await answer.text();
    const shownThen = sectionsIn(again);
    expect(shownThen).toEqual(drawnAs(rest, shownThen));
    expect(again).not.toMatch(/to show this section/);
    await expectPreview(second.id, rest);
  }
});
