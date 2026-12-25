// Sends the browser bundle's source maps to New Relic, then deletes every
// map so none is ever served (#165). Runs between `opennextjs-cloudflare
// build` and `deploy` in the deploy workflow.
//
//   node scripts/new-relic-sourcemaps.mjs <site url>
//
// Needs NEW_RELIC_USER_API_KEY (a New Relic user key, a GitHub secret) and
// NEXT_PUBLIC_NEW_RELIC_APP_ID; NEXT_PUBLIC_NEW_RELIC_REGION=eu for an EU
// account. Without them it only deletes the maps. Next.js names each chunk
// by its content hash, so New Relic matches a map by its file's address
// alone and needs no release name. Source: New Relic, "Upload source maps
// via API" (read 2026-12-02).
//
// A chunk whose content didn't change keeps its name from one build to the
// next, so New Relic already holds its map and answers 409. That map is
// there, so it counts as sent: in fifteen dev deploys (19 to 21 Dec 2026)
// every 409 was for a chunk an earlier deploy had sent, and no chunk new
// in a build got one. Anything else that isn't a success is still refused.
import { readdir, readFile, rm } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';

const ROOTS = ['.next/static', '.open-next/assets/_next/static'];
const HOSTS = {
  us: 'https://sourcemaps.service.newrelic.com',
  eu: 'https://sourcemaps.service.eu.newrelic.com',
};

/** Every file under `dir` whose name ends with `ending`. */
async function filesEnding(dir, ending) {
  const found = [];
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return found;
  }
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...(await filesEnding(path, ending)));
    else if (entry.name.endsWith(ending)) found.push(path);
  }
  return found;
}

/**
 * Each chunk with a map: the chunk's own address and its map's path. The
 * bundler names maps apart from their chunks, so the chunk's closing
 * sourceMappingURL comment says which map is its own.
 */
async function chunksWithMaps(root, site) {
  const found = [];
  for (const path of await filesEnding(root, '.js')) {
    const tail = (await readFile(path, 'utf8')).slice(-300);
    const name = /\/\/# sourceMappingURL=([^\s/]+\.map)\s*$/.exec(tail)?.[1];
    if (!name) continue;
    // As the browser asks for it: Next.js encodes each part of a chunk's
    // address, so app/sites/[workspaceId] is app/sites/%5BworkspaceId%5D.
    const address = relative(root, path).split(sep).map(encodeURIComponent);
    const url = `${site}/_next/static/${address.join('/')}`;
    found.push({ url, map: join(dirname(path), name) });
  }
  return found;
}

const site = (process.argv[2] || '').replace(/\/+$/, '');
const key = process.env.NEW_RELIC_USER_API_KEY?.trim();
const appId = process.env.NEXT_PUBLIC_NEW_RELIC_APP_ID?.trim();
const region =
  process.env.NEXT_PUBLIC_NEW_RELIC_REGION?.trim().toLowerCase() === 'eu'
    ? 'eu'
    : 'us';

const files = await chunksWithMaps(ROOTS[0], site);

let failed = 0;
let held = 0;
if (key && appId && /^https:\/\//.test(site) && /^\d+$/.test(appId)) {
  const endpoint = `${HOSTS[region]}/v2/applications/${appId}/sourcemaps`;
  const queue = [...files];
  async function worker() {
    for (let file = queue.shift(); file; file = queue.shift()) {
      const form = new FormData();
      form.set(
        'sourcemap',
        new Blob([await readFile(file.map)], { type: 'application/json' }),
        'sourcemap.js.map'
      );
      form.set('javascriptUrl', file.url);
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Api-Key': key },
        body: form,
      }).catch(() => null);
      if (res?.status === 409) {
        held++;
      } else if (!res?.ok) {
        failed++;
        console.warn(
          `New Relic refused ${file.url}: ${res?.status ?? 'no answer'}`
        );
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  console.log(
    `Source maps sent to New Relic: ${files.length - failed} of ${files.length}.`
  );
  if (held)
    console.log(
      `New Relic already had ${held} of them from an earlier deploy.`
    );
} else {
  console.log('New Relic source maps: not set up, so none sent.');
}

// Never serve a map, whether or not it was sent.
let removed = 0;
for (const root of ROOTS)
  for (const path of await filesEnding(root, '.map')) {
    await rm(path);
    removed++;
  }
console.log(`Source maps removed from the build: ${removed}.`);
// A failed upload only costs readable stack traces; it never stops a deploy.
