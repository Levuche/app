// Reads and writes objects in a private R2 bucket for the workflows'
// scripts (backup.yml, data-script.yml, deploy.yml, fonts.yml), over R2's
// S3 API, with the key pair saved for the environment the job runs in
// (docs/DEPLOY.md, Workflow settings). A bucket answers like a Worker's R2
// binding, so code written for one takes the other
// (src/lib/text-archive.ts).
//
// Needs CLOUDFLARE_ACCOUNT_ID, R2_ITEMS_KEY_ID and R2_ITEMS_SECRET. Tests
// set R2_ITEMS_ENDPOINT to a server of their own (src/test/r2-stand-in.mjs).
//
// By hand: node scripts/r2-items.mjs put <bucket> <folder>
// uploads a folder of catalogue fonts (docs/FONTS.md).
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AwsClient } from 'aws4fetch';
import { quietly, StepFailed } from './quiet-wrangler.mjs';

const TRIES = 3;
const META = 'x-amz-meta-';

/** R2's own code in an answer, such as AccessDenied: safe in a public log. */
const codeOf = async (response) =>
  /<Code>(\w+)<\/Code>/.exec(await response.text().catch(() => ''))?.[1];

const metadataOf = (response) => ({
  customMetadata: Object.fromEntries(
    [...response.headers]
      .filter(([name]) => name.startsWith(META))
      .map(([name, value]) => [name.slice(META.length), value])
  ),
});

/** One bucket. `head`, `get` and `put` answer null as R2's binding does. */
export function r2Items(bucket) {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ITEMS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_ITEMS_SECRET?.trim();
  if (!account || !accessKeyId || !secretAccessKey)
    throw new StepFailed(
      "there's no R2 key pair to use: add R2_ITEMS_KEY_ID and R2_ITEMS_SECRET to this environment (docs/DEPLOY.md, Workflow settings)"
    );
  const client = new AwsClient({
    accessKeyId,
    secretAccessKey,
    service: 's3',
    region: 'auto',
  });
  const endpoint =
    process.env.R2_ITEMS_ENDPOINT?.trim() ||
    `https://${account}.r2.cloudflarestorage.com`;
  const address = (key) =>
    `${endpoint}/${[bucket, ...key.split('/')].map(encodeURIComponent).join('/')}`;

  /** Signed again for each try: a signature holds its time. */
  async function ask(method, key, init = {}) {
    for (let tries = 1; ; tries += 1) {
      let response;
      try {
        // force-cache: with If-None-Match, fetch would add a Cache-Control
        // of its own, and R2 would keep that with the object.
        response = await fetch(
          await client.sign(address(key), { method, ...init }),
          { cache: 'force-cache', signal: AbortSignal.timeout(60_000) }
        );
      } catch {
        if (tries >= TRIES) throw new StepFailed('R2 did not answer');
      }
      if (response && (response.status < 500 || tries >= TRIES))
        return response;
      await response?.body?.cancel();
      await new Promise((done) => setTimeout(done, 500 * tries));
    }
  }

  const refused = async (response) =>
    new StepFailed(
      `R2 said ${[response.status, await codeOf(response)].filter(Boolean).join(' ')}`
    );

  return {
    async head(key) {
      const response = await ask('HEAD', key);
      if (response.status === 404) return null;
      if (!response.ok) throw await refused(response);
      return metadataOf(response);
    },
    async get(key) {
      const response = await ask('GET', key);
      if (response.ok)
        return { ...metadataOf(response), text: () => response.text() };
      const code = await codeOf(response);
      // A missing bucket also answers 404, and that's a fault.
      if (code === 'NoSuchKey') return null;
      throw new StepFailed(
        `R2 said ${[response.status, code].filter(Boolean).join(' ')}`
      );
    },
    /** null when `onlyIf` stopped it. */
    async put(key, value, { onlyIf, httpMetadata, customMetadata } = {}) {
      const headers = new Headers(onlyIf);
      headers.set(
        'content-type',
        httpMetadata?.contentType ?? 'application/octet-stream'
      );
      if (httpMetadata?.cacheControl)
        headers.set('cache-control', httpMetadata.cacheControl);
      for (const [name, text] of Object.entries(customMetadata ?? {}))
        headers.set(META + name, text);
      const response = await ask('PUT', key, { headers, body: value });
      if (response.status === 412) return null;
      if (!response.ok) throw await refused(response);
      return {};
    },
  };
}

/** Does `work` on a bucket, and names the step when it breaks. */
export async function r2Step(step, work) {
  try {
    return await work();
  } catch (error) {
    if (!(error instanceof StepFailed)) throw error;
    throw new StepFailed(`couldn't ${step}: ${error.message}`);
  }
}

/** Puts text or bytes in a private bucket, under `key`. */
export const putPrivate = (step, bucket, key, body, contentType) =>
  r2Step(step, () =>
    r2Items(bucket).put(key, body, { httpMetadata: { contentType } })
  );

/**
 * The catalogue's fonts. File names carry their content hash, so a file
 * never changes once uploaded and can be cached for a year. Licence files
 * keep their name and a short cache.
 */
async function putFonts(bucket, folder) {
  const items = r2Items(bucket);
  const files = readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((file) => file.isFile())
    .map((file) => join(file.parentPath, file.name))
    .sort();
  if (!files.length) throw new StepFailed('the folder is empty');
  for (const file of files) {
    const key = file.slice(resolve(folder).length + 1).replaceAll('\\', '/');
    await r2Step(`upload ${key}`, () =>
      items.put(key, readFileSync(file), {
        httpMetadata: key.endsWith('.woff2')
          ? {
              contentType: 'font/woff2',
              cacheControl: 'public, max-age=31536000, immutable',
            }
          : {
              contentType: 'text/plain; charset=utf-8',
              cacheControl: 'public, max-age=86400',
            },
      })
    );
    console.log(key);
  }
  return `${files.length} files are in ${bucket}`;
}

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1])
)
  await quietly('r2-items', async () => {
    const [word, bucket, folder] = process.argv.slice(2);
    if (word !== 'put' || !bucket || !folder)
      throw new StepFailed('say: put <bucket> <folder>');
    return putFonts(bucket, resolve(folder));
  });
