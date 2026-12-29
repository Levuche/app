// The help guides as Buildbase docs (#469). Run with `npm test`.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  docHref,
  guideDoc,
  guideOrder,
  guidesToSync,
  isSynced,
  pictureAssetName,
  picturesIn,
  sameContent,
} from './help-docs.ts';

const HELP = new URL('../../docs/help/', import.meta.url);
const read = (slug: string) =>
  readFileSync(new URL(`${slug}.md`, HELP), 'utf8');
const order = guideOrder(
  readFileSync(new URL('./help-guides.ts', import.meta.url), 'utf8')
);
const links = {
  appUrl: 'https://app.levuche.com',
  synced: new Set(order),
};

test('the order is SOURCES, with every guide in docs/help once', () => {
  const files = readdirSync(HELP)
    .filter((name) => name.endsWith('.md'))
    .map((name) => name.slice(0, -3));
  assert.deepEqual([...order].sort(), [...files].sort());
  assert.equal(new Set(order).size, order.length);
  assert.equal(order[0], 'signing-in');
});

const ALL_ON = { agentsOn: true, noticesOn: true };

test('a guide is copied only where what it is about is on', () => {
  assert.deepEqual(guidesToSync(order, ALL_ON), order);
  assert.deepEqual(
    order.filter(
      (slug) =>
        !guidesToSync(order, { ...ALL_ON, agentsOn: false }).includes(slug)
    ),
    ['ai-agents']
  );
  assert.deepEqual(
    order.filter(
      (slug) =>
        !guidesToSync(order, { ...ALL_ON, noticesOn: false }).includes(slug)
    ),
    ['notifications', 'other-apps']
  );
});

test('links go to the docs, the app or stay as they are', () => {
  assert.equal(docHref('#buy-your-page', links), '#md-buy-your-page');
  assert.equal(docHref('versions.md', links), '/docs/guides/versions');
  assert.equal(
    docHref('sites.md#take-your-page-down', links),
    '/docs/guides/sites#md-take-your-page-down'
  );
  assert.equal(docHref('/new', links), 'https://app.levuche.com/new');
  assert.equal(
    docHref('https://levuche.com/pricing', links),
    'https://levuche.com/pricing'
  );
  // A guide that isn't copied here is read in the app's Help.
  const noAgents = {
    ...links,
    synced: new Set(guidesToSync(order, { ...ALL_ON, agentsOn: false })),
  };
  assert.equal(
    docHref('ai-agents.md#connect', noAgents),
    'https://app.levuche.com/help/ai-agents#connect'
  );
});

test('a guide becomes a doc with front matter and the same words', () => {
  const source = read('publishing');
  const doc = guideDoc({
    slug: 'publishing',
    source,
    order: 5,
    appVersion: 'abc1234',
    links,
    pictureUrl: (name) => `https://assets.example/${name}`,
  });
  assert.equal(doc.title, 'Publishing your page');
  assert.ok(doc.description.startsWith('Publishing puts your page'));
  assert.ok(
    doc.content.startsWith(
      '---\norder: 5\nkind: how-to\nappVersion: abc1234\n---\n\nPublishing puts'
    )
  );
  assert.ok(!doc.content.includes('# Publishing your page'));
  assert.ok(doc.content.includes('[buy your page](#md-buy-your-page)'));
  assert.ok(doc.content.includes('[versions](/docs/guides/versions)'));
  // Copied, never edited.
  assert.ok(doc.content.includes('Your receipt is in **Settings**, under'));
  assert.equal(doc.seo.title, doc.title);
});

test('every guide converts, and its pictures point at their assets', () => {
  for (const [i, slug] of order.entries()) {
    const source = read(slug);
    const doc = guideDoc({
      slug,
      source,
      order: i + 1,
      links,
      pictureUrl: (name) => `https://assets.example/${name}`,
    });
    assert.ok(doc.description.length >= 2, `${slug}: a description`);
    assert.ok(!/\]\((?:\.\/)?pictures\//.test(doc.content), slug);
    assert.ok(!/\]\([a-z0-9-]+\.md/.test(doc.content), slug);
    for (const name of doc.pictures) {
      assert.ok(doc.content.includes(`(https://assets.example/${name})`));
    }
  }
});

test('pictures are found only on their own line, outside code', () => {
  const source = [
    '![The list](pictures/site-list.png)',
    'Words ![not this](pictures/inline.png) here.',
    '```',
    '![nor this](pictures/code.png)',
    '```',
    '![The list again](pictures/site-list.png)',
  ].join('\n');
  assert.deepEqual(picturesIn(source), ['site-list.png']);
});

test('only a changed guide counts as a change', () => {
  const a = '---\norder: 1\nkind: how-to\nappVersion: aaa1111\n---\n\nHi.\n';
  const b = '---\norder: 1\nkind: how-to\nappVersion: bbb2222\n---\n\nHi.\n';
  assert.ok(sameContent(a, b));
  assert.ok(!sameContent(a, b.replace('Hi.', 'Hello.')));
  assert.ok(!sameContent(null, b));
});

test('a picture asset name changes with the file', () => {
  assert.equal(
    pictureAssetName('site-list.png', 'a1b2c3d4e5f6a7b8'),
    'help-site-list-a1b2c3d4e5f6.png'
  );
});

test('a doc the copy made is known by the tag filter, not only its tags', () => {
  // Buildbase reads a tagged guide back with `tags: []` (23 Dec 2026), so
  // every guide was skipped as written by hand and never updated.
  const tag = 'aaaaaaaaaaaaaaaaaaaaaaaa';
  const made = { _id: 'bbbbbbbbbbbbbbbbbbbbbbbb', tags: [] };
  const byHand = { _id: 'cccccccccccccccccccccccc', tags: [] };
  const tagged = new Set([made._id]);
  assert.equal(isSynced(made, tag, tagged), true);
  assert.equal(isSynced(byHand, tag, tagged), false);
  // Where the tag does come back, as an id or as the tag itself, it counts.
  assert.equal(isSynced({ ...byHand, tags: [tag] }, tag, new Set()), true);
  assert.equal(
    isSynced({ ...byHand, tags: [{ _id: tag }] }, tag, new Set()),
    true
  );
  // No tag yet (a dry run before the first write): nothing is the copy's.
  assert.equal(isSynced(made, null, tagged), false);
});
