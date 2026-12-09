// levuche.com's showcase story tools (list_showcase_stories,
// get_showcase_story, upload_showcase_picture, save_showcase_story,
// delete_showcase_story) against a stand-in Buildbase: only a showcase
// publisher gets anything, and what's saved is what the website reads.
// Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ScopedActions } from '@buildbase/sdk';
import { McpToolError } from '@buildbase/sdk/mcp';
import {
  bodyProblems,
  COMPLETE_WAITS,
  decodeText,
  encodeText,
  expiringLevucheLink,
  fetchPicture,
  pageHandleOf,
  showcaseStories,
  splitBody,
  storyRecord,
} from '../showcase-stories.ts';
import {
  deleteShowcaseStory,
  getShowcaseStory,
  listShowcaseStories,
  saveShowcaseStory,
  showcaseStoryTools,
  uploadShowcasePicture,
} from './showcase-story-tools.ts';

process.env.STAFF_USER_IDS = 'pub1,staff2';
process.env.STAFF_EMAIL_DOMAINS = '';
process.env.SHOWCASE_PUBLISHERS = 'pub1,outsider';

const STORE = 'https://storage.googleapis.com/buildbase/orgs/o-dev/assets';
const SERVER = 'https://bb.example';

const be32 = (n: number) => [
  (n >>> 24) & 255,
  (n >>> 16) & 255,
  (n >>> 8) & 255,
  n & 255,
];
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

/** A small PNG, 20 by 10, with a place written in it. */
function png() {
  const chunk = (type: string, body: number[]) => [
    ...be32(body.length),
    ...ascii(type),
    ...body,
    0,
    0,
    0,
    0,
  ];
  return new Uint8Array([
    0x89,
    0x50,
    0x4e,
    0x47,
    0x0d,
    0x0a,
    0x1a,
    0x0a,
    ...chunk('IHDR', [...be32(20), ...be32(10), 8, 6, 0, 0, 0]),
    ...chunk('tEXt', ascii('Location\0home')),
    ...chunk('IDAT', []),
    ...chunk('IEND', []),
  ]);
}

/**
 * What Buildbase's collection API does to a text value that holds a `<`
 * (seen on dev, 9 Dec 2026, app#737/#738): tags it doesn't know go, and
 * `&`, `<` and `>` are escaped. Without a `<` the value is kept as sent.
 */
function sanitise(value: unknown): unknown {
  if (typeof value !== 'string' || !value.includes('<')) return value;
  return value
    .replace(/<\/?[A-Z][^>]*>/g, '')
    .replace(/&/g, '&amp;')
    .replace(/<(?!\/?[a-z])/g, '&lt;')
    .replace(/(?<![a-z"'\/])>/g, '&gt;');
}
const sanitised = (data: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(data).map(([k, v]) => [k, sanitise(v)]));

/** A stand-in for Buildbase's organization API and its storage. */
function fakeBuildbase(options: { busyCompletes?: number } = {}) {
  let busy = options.busyCompletes ?? 0;
  const records = new Map<string, Record<string, unknown>>();
  const files = new Map<string, Uint8Array>();
  const calls: string[] = [];
  let n = 0;
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  const RECORDS = '/api/collections/c1/versions/v1/records';
  const fetcher = (async (url: string | URL, init?: RequestInit) => {
    const u = new URL(String(url));
    const method = init?.method ?? 'GET';
    calls.push(`${method} ${u.pathname}`);
    if (u.href.startsWith(STORE)) {
      const file = files.get(u.href);
      return file
        ? new Response(new Uint8Array(file))
        : new Response('', { status: 404 });
    }
    if (u.href.startsWith('https://upload.example/')) {
      files.set(
        `${STORE}/${u.pathname.slice(1)}`,
        new Uint8Array(init?.body as Uint8Array)
      );
      return new Response('');
    }
    assert.equal(
      new Headers(init?.headers).get('authorization'),
      'Bearer org:secret'
    );
    if (u.pathname === '/api/collections')
      return json({ data: { docs: [{ _id: 'c1', slug: 'showcases' }] } });
    if (u.pathname === '/api/collections/c1/versions')
      return json({
        data: {
          docs: [
            { _id: 'v0', live: false },
            { _id: 'v1', live: true },
          ],
        },
      });
    if (u.pathname === RECORDS && method === 'GET')
      return json({
        data: { docs: [...records.values()].reverse(), hasNextPage: false },
      });
    if (u.pathname === RECORDS && method === 'POST') {
      const row = {
        _id: `r${++n}`,
        createdAt: new Date(Date.UTC(2026, 11, 9, 0, 0, n)).toISOString(),
        data: sanitised(JSON.parse(String(init?.body))),
      };
      records.set(row._id, row);
      return json({ data: row });
    }
    const one = u.pathname.startsWith(`${RECORDS}/`)
      ? records.get(u.pathname.slice(RECORDS.length + 1))
      : undefined;
    if (one && method === 'PATCH') {
      one.data = {
        ...(one.data as object),
        ...sanitised(JSON.parse(String(init?.body))),
      };
      return json({ data: one });
    }
    if (one && method === 'DELETE') {
      records.delete(String(one._id));
      return json({ data: { ok: true } });
    }
    if (u.pathname === '/api/assets/uploads') {
      const {
        name,
        contentType,
        public: open,
      } = JSON.parse(String(init?.body));
      assert.equal(open, true);
      assert.equal(contentType, 'image/png');
      return json({
        data: {
          mode: 'direct',
          uploadId: name,
          url: `https://upload.example/${name}`,
          method: 'PUT',
          headers: { 'Content-Type': contentType },
        },
      });
    }
    const done = /^\/api\/assets\/uploads\/(.+)\/complete$/.exec(u.pathname);
    if (done && busy > 0) {
      busy--;
      return json(
        { error: true, message: 'This upload is being finalized.' },
        409
      );
    }
    if (done) return json({ data: { bucket: { url: `${STORE}/${done[1]}` } } });
    return json({ error: true, message: 'not found' }, 404);
  }) as typeof fetch;
  return { records, files, calls, fetcher };
}

const profiles = {
  publisher: { id: 'pub1' },
  teamOnly: { id: 'staff2' },
  outsider: { id: 'outsider' },
};

function ctx(
  profile: { id: string },
  store: ReturnType<typeof fakeBuildbase>,
  extra: Record<string, unknown> = {}
) {
  return {
    bb: {
      users: { getProfile: async () => profile },
    } as unknown as ScopedActions,
    auth: {
      sessionId: 's1',
      userId: profile.id,
      scopes: ['sites:read', 'sites:edit'],
      claims: { client_id: 'c1' },
    },
    custom: {
      db: null,
      showcaseStories: showcaseStories({
        serverUrl: SERVER,
        token: 'org:secret',
        fetch: store.fetcher,
        sleep: async () => {},
      }),
      ...extra,
    },
  } as never;
}

async function refused(run: unknown, code: string, words?: RegExp) {
  await assert.rejects(Promise.resolve(run), (error: unknown) => {
    assert.ok(error instanceof McpToolError, String(error));
    assert.equal(error.code, code, error.message);
    if (words) assert.match(error.message, words);
    return true;
  });
}

const story = (cover: string, shot: string) => ({
  slug: 'sample-studio',
  title: 'Sample Studio',
  summary: 'How we built a studio page in an afternoon.',
  brand_name: 'Sample Studio',
  brand_url: 'https://sample.example',
  relationship: 'our-product',
  cover_image: cover,
  screenshots: [{ src: shot, alt: 'The page on a phone', device: 'phone' }],
  tools_used: ['Claude', 'Levuche MCP'],
  tags: ['studio'],
  body: `## The brief\n\n<Screenshot src="${shot}" alt="Phone" device="phone" />\n`,
});

test('nobody but a showcase publisher gets anything from any tool', async () => {
  const store = fakeBuildbase();
  for (const who of [profiles.teamOnly, profiles.outsider])
    for (const tool of showcaseStoryTools)
      await refused(
        tool.execute({ slug: 'x', confirm: true } as never, ctx(who, store)),
        'forbidden',
        /showcase publishers only/
      );
  // Refused before Buildbase is asked anything.
  assert.deepEqual(store.calls, []);
});

test('a publisher uploads pictures, saves a draft, reads it back and publishes it', async () => {
  const store = fakeBuildbase();
  const me = ctx(profiles.publisher, store);
  const data = Buffer.from(png()).toString('base64');
  const up = (await uploadShowcasePicture.execute(
    { data, name: 'Cover Shot.png' } as never,
    me
  )) as { address: string; width: number; height: number };
  assert.match(up.address, /^https:\/\/storage\.googleapis\.com\/buildbase\//);
  assert.match(up.address, /showcase-cover-shot-[0-9a-f]{8}\.png$/);
  assert.deepEqual([up.width, up.height], [20, 10]);
  // The place written in the picture is taken out before it's kept.
  const kept = new TextDecoder().decode(store.files.get(up.address));
  assert.ok(!kept.includes('Location'));
  await refused(
    uploadShowcasePicture.execute(
      { data: 'bm90IGEgcGljdHVyZQ==', name: 'x' } as never,
      me
    ),
    'invalid_arguments'
  );

  // A new story needs its required fields.
  await refused(
    saveShowcaseStory.execute(
      { slug: 'sample-studio', title: 'Only' } as never,
      me
    ),
    'invalid_arguments',
    /summary is needed/
  );
  const added = (await saveShowcaseStory.execute(
    story(up.address, up.address) as never,
    me
  )) as { saved: string; status: string; address: string };
  assert.equal(added.saved, 'added');
  assert.equal(added.status, 'draft');
  assert.match(added.address, /\/showcases\/sample-studio$/);
  const [row] = store.records.values();
  const saved = row.data as Record<string, string>;
  assert.equal(saved.status, 'draft');
  assert.equal(saved.tools_used, 'Claude, Levuche MCP');
  assert.deepEqual(JSON.parse(saved.screenshots), [
    { src: up.address, alt: 'The page on a phone', device: 'phone' },
  ]);
  assert.deepEqual(JSON.parse(saved.image_sizes), {
    [up.address]: { width: 20, height: 10 },
  });

  const read = (await getShowcaseStory.execute(
    { slug: 'sample-studio' } as never,
    me
  )) as { tags: string[]; screenshots: unknown[]; body: string };
  assert.deepEqual(read.tags, ['studio']);
  assert.equal(read.screenshots.length, 1);

  // Changing it sends only what changed, to the same record.
  const changed = (await saveShowcaseStory.execute(
    { slug: 'sample-studio', status: 'published', order: 1 } as never,
    me
  )) as { saved: string; status: string; title: string };
  assert.equal(changed.saved, 'changed');
  assert.equal(changed.status, 'published');
  assert.equal(changed.title, 'Sample Studio');
  assert.equal(store.records.size, 1);
  assert.equal((row.data as Record<string, unknown>).order, 1);

  const list = (await listShowcaseStories.execute(
    { status: 'published' } as never,
    me
  )) as { stories: { slug: string }[] };
  assert.deepEqual(
    list.stories.map((one) => one.slug),
    ['sample-studio']
  );
  const drafts = (await listShowcaseStories.execute(
    { status: 'draft' } as never,
    me
  )) as { stories: unknown[] };
  assert.equal(drafts.stories.length, 0);

  // Deleting needs confirm: true, then removes it.
  await refused(
    deleteShowcaseStory.execute(
      { slug: 'sample-studio', confirm: false } as never,
      me
    ),
    'invalid_arguments'
  );
  const gone = (await deleteShowcaseStory.execute(
    { slug: 'sample-studio', confirm: true } as never,
    me
  )) as { deleted: number };
  assert.equal(gone.deleted, 1);
  assert.equal(store.records.size, 0);
  await refused(
    getShowcaseStory.execute({ slug: 'sample-studio' } as never, me),
    'not_found'
  );
});

test('a story is refused with every problem at once', () => {
  const result = storyRecord(
    {
      slug: 'Bad Slug',
      title: 'x',
      summary: 'y',
      brand_name: 'z',
      brand_url: 'not a link',
      relationship: 'partner',
      cover_image: 'https://example.com/cover.png',
      screenshots: [{ src: `${STORE}/a.png`, alt: ' ' }],
      body: 'See https://app.levuche.com/claim/abc and ![x](./images/a.png)',
    },
    true
  );
  assert.equal(result.ok, false);
  const words = result.ok ? '' : result.problems.join(' ');
  for (const part of [
    /slug is lowercase/,
    /brand_url/,
    /relationship is/,
    /cover_image/,
    /screenshots\[0\]\.alt/,
    /claim links/,
    /file path/,
  ])
    assert.match(words, part);
});

test('a body with pictures from another site or a script is refused', () => {
  assert.match(
    bodyProblems(
      '<Screenshot src="https://example.com/x.png" alt="x" />'
    ).join(),
    /another site/
  );
  assert.match(bodyProblems('<script>alert(1)</script>').join(), /script/);
  assert.deepEqual(
    bodyProblems(
      `<Screenshot src="${STORE}/x.png" alt="x" />\n\nSee https://levuche.com/pricing.`
    ),
    []
  );
});

test('without the showcases key the tools say they are not set up', async () => {
  const store = fakeBuildbase();
  const me = ctx(profiles.publisher, store) as {
    custom: Record<string, unknown>;
  };
  delete me.custom.showcaseStories;
  delete process.env.SHOWCASES_BUILDBASE_TOKEN;
  await refused(
    listShowcaseStories.execute({} as never, me as never),
    'not_now',
    /showcases key/
  );
});

test('the dev pages host counts only exactly or under it', () => {
  assert.ok(expiringLevucheLink('https://maya.sites-dev.levuche.com/share/a'));
  assert.ok(!expiringLevucheLink('https://evilsites-dev.levuche.com/share/a'));
});

const ALL_EIGHT = (src: string) => `## Round trip

Text with & ampersand, <angle> brackets, a > b and a < b, "quotes" and 'apostrophes'.

<Screenshot src="${src}" alt="Test & picture" device="phone" caption="A & B" />

<DeviceGallery shots={[{ src: "${src}", alt: "Computer", device: "computer" }]} />

<BeforeAfter before="${src}" after="${src}" beforeAlt="Before" afterAlt="After" />

<PromptBlock>
Make a page for a bakery & café. Use <b>bold</b> and keep a > b.
</PromptBlock>

<Steps>
  <Step title="One">First & only.</Step>
  <Step title="Two">Second.</Step>
</Steps>

<SettingsTable rows={[["Theme", "Dark & bold"], ["Width", "> 1024"]]} />

<Callout type="tip">Remember: a < b && b > c.</Callout>

<CodeBlock language="bash">
echo "a && b" > out.txt &amp; literally
</CodeBlock>

\`\`\`html
<div class="x">&amp; a > b</div>
\`\`\`
`;

test('a story with all eight components and & < > reads back exactly as sent (app#737, app#738)', async () => {
  const store = fakeBuildbase();
  const me = ctx(profiles.publisher, store);
  const shot = `${STORE}/shot.png`;
  store.files.set(shot, png());
  const sent = {
    ...story(shot, shot),
    title: 'Tom & Jerry: a < b > c',
    summary: 'Test story & check: a < b > c.',
    brand_name: 'Less < & more >',
    tags: ['a<b', 'R&D'],
    tools_used: ['Claude <3'],
    screenshots: [
      {
        src: shot,
        alt: 'Phone <view> & more',
        caption: 'A < B',
        device: 'phone',
      },
    ],
    body: ALL_EIGHT(shot),
  };
  await saveShowcaseStory.execute(sent as never, me);
  // What Buildbase keeps never holds a `<`, so its sanitiser never runs.
  const [row] = store.records.values();
  for (const [key, value] of Object.entries(row.data as object))
    assert.ok(!String(value).includes('<'), key);
  const read = (await getShowcaseStory.execute(
    { slug: sent.slug } as never,
    me
  )) as Record<string, unknown>;
  assert.equal(read.body, sent.body);
  assert.equal(read.title, sent.title);
  assert.equal(read.summary, sent.summary);
  assert.equal(read.brand_name, sent.brand_name);
  assert.deepEqual(read.tags, sent.tags);
  assert.deepEqual(read.tools_used, sent.tools_used);
  assert.deepEqual(read.screenshots, sent.screenshots);
  for (const name of [
    'Screenshot',
    'DeviceGallery',
    'BeforeAfter',
    'PromptBlock',
    'Steps',
    'Step',
    'SettingsTable',
    'Callout',
    'CodeBlock',
  ])
    assert.match(String(read.body), new RegExp(`<${name}\\b`), name);
  const list = (await listShowcaseStories.execute({} as never, me)) as {
    stories: { title: string }[];
  };
  assert.equal(list.stories[0].title, sent.title);
});

test('a story the sanitiser already escaped reads back as plain text', () => {
  assert.equal(
    decodeText('Test &amp; check: a &lt; b &gt; c.'),
    'Test & check: a < b > c.'
  );
  // One pass: an escaped entity stays one.
  assert.equal(decodeText(encodeText('&amp; &lt;')), '&amp; &lt;');
});

test('story facts ride on the body, change on their own and keep the body', async () => {
  const store = fakeBuildbase();
  const me = ctx(profiles.publisher, store);
  const shot = `${STORE}/shot.png`;
  await refused(
    saveShowcaseStory.execute(
      {
        ...story(shot, shot),
        niche: 'Bakery',
        use_case: 'link in bio',
        style: 'pastel, rounded',
      } as never,
      me
    ),
    'invalid_arguments',
    /style is one word/
  );
  await saveShowcaseStory.execute(
    {
      ...story(shot, shot),
      niche: 'Bakery',
      use_case: 'link in bio',
      style: 'pastel rounded',
      live_url: 'https://sugar-loaf.levuche.page',
      made_with: JSON.stringify([
        'Hero',
        'Prompt: make it warm & friendly */ ok',
      ]),
    } as never,
    me
  );
  await saveShowcaseStory.execute(
    { slug: 'sample-studio', niche: 'Bakery & café' } as never,
    me
  );
  const read = (await getShowcaseStory.execute(
    { slug: 'sample-studio' } as never,
    me
  )) as Record<string, unknown>;
  assert.equal(read.niche, 'Bakery & café');
  assert.equal(read.use_case, 'link in bio');
  assert.equal(read.live_url, 'https://sugar-loaf.levuche.page');
  assert.deepEqual(read.made_with, [
    'Hero',
    'Prompt: make it warm & friendly */ ok',
  ]);
  assert.equal(read.body, story(shot, shot).body);
  // The facts are one MDX comment on the body's first line.
  const stored = decodeText(
    (store.records.values().next().value!.data as { body: string }).body
  );
  assert.match(stored, /^\{\/\* levuche-story: \{/);
  assert.deepEqual(splitBody(stored).mdx, story(shot, shot).body);
});

test('live_url is a page’s own address, never a share, preview or claim link', () => {
  assert.equal(pageHandleOf('https://maya.levuche.page'), 'maya');
  assert.equal(pageHandleOf('https://maya.levuche.page/'), 'maya');
  assert.equal(pageHandleOf('https://sites-dev.levuche.com/maya'), 'maya');
  for (const bad of [
    'http://maya.levuche.page',
    'https://maya.levuche.page/share/abc',
    'https://maya.levuche.page/?preview=1',
    'https://app.levuche.com/claim/abc',
    'https://app.levuche.com/showcase/abc',
    'https://example.com',
  ])
    assert.equal(pageHandleOf(bad), null, bad);
  const result = storyRecord(
    { slug: 'x', live_url: 'https://app.levuche.com/claim/abc' },
    false,
    { body: 'Hi' }
  );
  assert.equal(result.ok, false);
});

test('a picture can come from its address, and a slow upload is waited for (app#740)', async () => {
  const store = fakeBuildbase({ busyCompletes: 2 });
  const file = png();
  const me = ctx(profiles.publisher, store, {
    pictureFetch: (async (url: string) =>
      String(url) === 'https://pictures.example/shot.png'
        ? new Response(new Uint8Array(file))
        : new Response('', { status: 404 })) as typeof fetch,
  });
  const up = (await uploadShowcasePicture.execute(
    { url: 'https://pictures.example/shot.png', name: 'shot.png' } as never,
    me
  )) as { address: string; width: number };
  assert.equal(up.width, 20);
  assert.ok(store.files.has(up.address));
  assert.equal(
    store.calls.filter((call) => call.endsWith('/complete')).length,
    3
  );
  await refused(
    uploadShowcasePicture.execute({ name: 'x.png' } as never, me),
    'invalid_arguments',
    /url .* or as data/
  );
  await refused(
    uploadShowcasePicture.execute(
      { url: 'https://pictures.example/none.png', name: 'x.png' } as never,
      me
    ),
    'invalid_arguments',
    /404/
  );
  // Busy for longer than the waits: the tool says so instead of stalling.
  const slow = fakeBuildbase({ busyCompletes: COMPLETE_WAITS.length + 1 });
  await refused(
    uploadShowcasePicture.execute(
      { data: Buffer.from(png()).toString('base64'), name: 'x.png' } as never,
      ctx(profiles.publisher, slow)
    ),
    'not_now',
    /still finishing/
  );
});

test('a picture address inside a private network, or too big, is refused', async () => {
  for (const bad of [
    'http://pictures.example/a.png',
    'https://localhost/a.png',
    'https://127.0.0.1/a.png',
    'https://10.0.0.2/a.png',
    'https://192.168.1.4/a.png',
    'https://169.254.169.254/latest',
    'https://[::1]/a.png',
    'https://user:pw@pictures.example/a.png',
  ]) {
    const got = await fetchPicture(bad, (() => {
      throw new Error('fetched');
    }) as never);
    assert.equal(got.ok, false, bad);
  }
  const big = await fetchPicture(
    'https://pictures.example/big.png',
    (async () => new Response(new Uint8Array(5 * 1024 * 1024 + 10))) as never
  );
  assert.equal(big.ok, false);
});
