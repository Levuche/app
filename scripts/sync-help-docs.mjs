#!/usr/bin/env node
/*
 * Copies the help guides (docs/help/*.md) into Buildbase Docs, folder
 * `guides`, so levuche.com/docs/guides shows the same words as the app's
 * Help screen (#469). The deploy workflow runs it after each deploy: dev
 * writes the Buildbase dev environment, main writes production.
 *
 *   node scripts/sync-help-docs.mjs --dry-run   # print what would change
 *   node scripts/sync-help-docs.mjs             # write it
 *
 * Environment:
 *   BUILDBASE_API_TOKEN    The environment's one org API key (the same
 *                          one the Workers use, docs/DEPLOY.md). The key
 *                          picks the environment; its role must reach
 *                          docs, docs_folders, docs_tags and assets.
 *   BUILDBASE_SERVER_URL   Default https://api.console.buildbase.app
 *   APP_URL                Where app paths in a guide go, such as
 *                          https://app.levuche.com
 *   NEXT_PUBLIC_AGENTS     "on" copies the AI agents guide too
 *   NEXT_PUBLIC_NOTICES    "on" copies the guides on hearing about a page and
 *                          on sending its events to other apps too
 *   APP_VERSION            The short app commit, for `appVersion:`
 *
 * What it may do, and nothing else:
 * - Make the `guides` folder and the `synced` tag when they are missing.
 * - Upload each picture a guide uses, once per version of the file.
 * - Create a doc for a guide that has none, published, tagged `synced`.
 * - Update the title, description, SEO and text of a doc tagged `synced`.
 * It never deletes, never touches a doc without the tag, and never changes a
 * doc's slug, folder or whether it's published once it exists.
 *
 * Without a token, --dry-run still prints the docs it would write.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  DOCS_FOLDER,
  SYNCED_TAG,
  guideDoc,
  guideOrder,
  guidesToSync,
  isSynced,
  pictureAssetName,
  sameContent,
} from '../src/lib/help-docs.ts';

const root = new URL('../', import.meta.url);
const dryRun = process.argv.includes('--dry-run');
const token = process.env.BUILDBASE_API_TOKEN?.trim() ?? '';
const server = (
  process.env.BUILDBASE_SERVER_URL?.trim() ||
  'https://api.console.buildbase.app'
).replace(/\/+$/, '');
const appUrl = (
  process.env.APP_URL?.trim() || 'https://app.levuche.com'
).replace(/\/+$/, '');
const agentsOn = process.env.NEXT_PUBLIC_AGENTS?.trim() === 'on';
const noticesOn = process.env.NEXT_PUBLIC_NOTICES?.trim() === 'on';
const appVersion =
  process.env.APP_VERSION?.trim() ||
  process.env.GITHUB_SHA?.trim().slice(0, 7) ||
  undefined;

const say = (line) => console.log(line);

/** One call to the organization API; throws with the status on a refusal. */
async function api(method, path, body) {
  const res = await fetch(`${server}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok || data?.success === false) {
    const why = data?.message || data?.reason || text.slice(0, 200);
    throw new Error(`${method} ${path.split('?')[0]}: ${res.status} ${why}`);
  }
  return data?.data ?? data;
}

/** Every row of an organization API list that matches `filter`. */
async function list(path, filter) {
  const rows = [];
  for (let page = 1; page <= 20; page++) {
    const query = new URLSearchParams({
      filter: JSON.stringify(filter),
      $limit: '500',
      $page: String(page),
    });
    const result = await api('GET', `${path}?${query}`);
    rows.push(...(result?.docs ?? []));
    if (!result?.hasNextPage) break;
  }
  return rows;
}

const idOf = (value) =>
  value && typeof value === 'object'
    ? String(value._id ?? value.id)
    : String(value ?? '');

// The guides, in the Help screen's order.
const order = guideOrder(
  readFileSync(new URL('src/lib/help-guides.ts', root), 'utf8')
);
const slugs = guidesToSync(order, { agentsOn, noticesOn });
const sources = new Map(
  slugs.map((slug) => [
    slug,
    readFileSync(new URL(`docs/help/${slug}.md`, root), 'utf8'),
  ])
);
const links = { appUrl, synced: new Set(slugs) };

say(
  `${dryRun ? 'Dry run: nothing is written.' : 'Writing to Buildbase Docs.'} ` +
    `${slugs.length} guides, links to ${appUrl}` +
    `${agentsOn ? '' : ', AI agents guide left out (agents are off)'}` +
    `${noticesOn ? '' : ', notices and other apps left out (they are off)'}.`
);

if (!token) {
  if (!dryRun) {
    console.error(
      "BUILDBASE_API_TOKEN is not set. Add the environment's Buildbase API key (docs/DEPLOY.md)."
    );
    process.exit(1);
  }
  say('No BUILDBASE_API_TOKEN, so this only lists the docs it would write:');
  for (const [i, slug] of slugs.entries()) {
    const doc = guideDoc({
      slug,
      source: sources.get(slug),
      order: i + 1,
      appVersion,
      links,
      pictureUrl: (name) => `(picture ${name})`,
    });
    say(
      `  ${DOCS_FOLDER.slug}/${slug}: "${doc.title}", ${doc.content.length} characters, ` +
        `${doc.pictures.length} pictures`
    );
  }
  process.exit(0);
}

// The folder and the tag: found, or made (never in a dry run).
const folder = (
  await list('/api/docs/folders', { slug: DOCS_FOLDER.slug })
).find((row) => !row.parentFolder && !row.archived);
let folderId = folder ? idOf(folder) : null;
if (!folderId) {
  say(`make folder ${DOCS_FOLDER.slug}`);
  if (!dryRun) {
    folderId = idOf(
      await api('POST', '/api/docs/folders', {
        name: DOCS_FOLDER.name,
        slug: DOCS_FOLDER.slug,
      })
    );
  }
}
const tag = (await list('/api/docs/tags', { slug: SYNCED_TAG.slug })).find(
  (row) => !row.archived
);
let tagId = tag ? idOf(tag) : null;
if (!tagId) {
  say(`make tag ${SYNCED_TAG.slug}`);
  if (!dryRun) {
    tagId = idOf(
      await api('POST', '/api/docs/tags', { ...SYNCED_TAG, public: false })
    );
  }
}

// The docs with a guide's slug anywhere (a slug is the org's, not the
// folder's), and the docs already in the folder, by slug.
const existing = new Map(
  (await list('/api/docs', { slug: { $in: slugs } })).map((row) => [
    row.slug,
    row,
  ])
);
const inFolder = folderId ? await list('/api/docs', { folder: folderId }) : [];
// The docs that carry the tag, asked for by the tag: a doc read from
// Buildbase comes back without it in `tags` (see isSynced).
const syncedIds = new Set(
  tagId ? (await list('/api/docs', { tags: tagId })).map(idOf) : []
);

// The pictures: each file's asset, uploaded once per version of the file.
const pictureNames = [
  ...new Set(
    slugs.flatMap(
      (slug) =>
        guideDoc({
          slug,
          source: sources.get(slug),
          order: 1,
          links,
          pictureUrl: (name) => name,
        }).pictures
    )
  ),
];
const assets = new Map(
  pictureNames.length
    ? (await list('/api/assets', { name: { $regex: '^help-' } })).map((row) => [
        row.name,
        row,
      ])
    : []
);
const pictureUrls = new Map();

/** Uploads one picture as a public asset and returns the asset. */
async function upload(file, assetName) {
  const bytes = readFileSync(file);
  const intent = await api('POST', '/api/assets/uploads', {
    name: assetName,
    size: bytes.length,
    contentType: 'image/png',
    public: true,
    purpose: 'help-docs',
  });
  if (intent?.mode === 'direct') {
    const put = await fetch(intent.url, {
      method: intent.method || 'PUT',
      headers: intent.headers,
      body: bytes,
    });
    if (!put.ok) throw new Error(`Uploading ${assetName}: ${put.status}`);
    return api('POST', `/api/assets/uploads/${intent.uploadId}/complete`);
  }
  // This install takes the file in one request instead.
  const form = new FormData();
  form.append('file', new Blob([bytes], { type: 'image/png' }), assetName);
  form.append('public', 'true');
  const res = await fetch(`${server}/api/assets`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`Uploading ${assetName}: ${res.status}`);
  return (data?.data ?? data)?.file?.[0];
}

for (const name of pictureNames) {
  const file = new URL(`public/guide-pictures/${name}`, root);
  const sha = createHash('sha256').update(readFileSync(file)).digest('hex');
  const assetName = pictureAssetName(name, sha);
  let asset = assets.get(assetName);
  if (!asset) {
    say(`upload picture ${name} as ${assetName}`);
    if (!dryRun) asset = await upload(file, assetName);
  }
  pictureUrls.set(name, asset?.bucket?.url ?? `(new picture ${name})`);
}

// Each guide: create, update, or leave as it is.
const counts = { create: 0, update: 0, same: 0, skip: 0 };
for (const [i, slug] of slugs.entries()) {
  const doc = guideDoc({
    slug,
    source: sources.get(slug),
    order: i + 1,
    appVersion,
    links,
    pictureUrl: (name) => pictureUrls.get(name),
  });
  const where = `${DOCS_FOLDER.slug}/${slug}`;
  const fields = {
    title: doc.title,
    description: doc.description,
    seo: doc.seo,
    content: doc.content,
  };
  const row = existing.get(slug);
  if (!row) {
    counts.create++;
    say(`create ${where}: "${doc.title}"`);
    if (dryRun) continue;
    const made = await api('POST', '/api/docs', { title: doc.title });
    const id = idOf(made);
    await api('PATCH', `/api/docs/${id}`, {
      ...fields,
      slug,
      folder: folderId,
      tags: [tagId],
    });
    await api('PATCH', `/api/docs/${id}`, { published: true });
    continue;
  }
  if (idOf(row.folder) !== folderId) {
    counts.skip++;
    say(
      `skip ${where}: a doc in another folder already has the address ${slug}`
    );
    continue;
  }
  if (!isSynced(row, tagId, syncedIds)) {
    counts.skip++;
    say(
      `skip ${where}: it isn't tagged ${SYNCED_TAG.slug}, so it was written by hand`
    );
    continue;
  }
  const changed = [
    row.title !== doc.title && 'title',
    row.description !== doc.description && 'description',
    (row.seo?.title !== doc.seo.title ||
      row.seo?.description !== doc.seo.description) &&
      'SEO',
    !sameContent(row.content, doc.content) && 'text',
  ].filter(Boolean);
  if (!changed.length) {
    counts.same++;
    continue;
  }
  counts.update++;
  say(`update ${where}: ${changed.join(', ')}`);
  if (!dryRun) await api('PATCH', `/api/docs/${idOf(row)}`, fields);
}

// Synced docs that are no longer guides here stay; say so.
for (const row of inFolder) {
  if (isSynced(row, tagId, syncedIds) && !slugs.includes(row.slug)) {
    say(
      `left alone ${DOCS_FOLDER.slug}/${row.slug}: no guide copies to it now`
    );
  }
}

say(
  `${dryRun ? 'Would create' : 'Created'} ${counts.create}, ` +
    `${dryRun ? 'would update' : 'updated'} ${counts.update}, ` +
    `${counts.same} unchanged, ${counts.skip} skipped.`
);
