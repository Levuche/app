// The terms archive (#1550, text-archive.ts): every text is kept once by
// its sha256, never overwritten and never deleted, and only Levuche's own
// texts are taken. A Map stands in for the R2 bucket, with R2's answer to
// `If-None-Match: *`. Run with `npm test`.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  BOX_TEXTS,
  cardText,
  newsText,
  renewsText,
} from './selling/consent-texts.ts';
import { legalTextHash } from './selling/seller-terms-text.ts';
import type { ServiceTier } from './selling/services.ts';
import {
  ArchiveFailed,
  archiveKey,
  type ArchiveBucket,
  type ArchiveEntry,
  feeRuleEntry,
  hasText,
  keepTexts,
  openText,
  saveText,
} from './text-archive.ts';

/** An R2 bucket kept in memory: puts only where nothing is, with a tag. */
function memoryBucket() {
  const objects = new Map<
    string,
    { text: string; customMetadata: Record<string, string> }
  >();
  const puts: string[] = [];
  const bucket: ArchiveBucket = {
    async head(key) {
      const one = objects.get(key);
      return one ? { customMetadata: one.customMetadata } : null;
    },
    async get(key) {
      const one = objects.get(key);
      return one
        ? { customMetadata: one.customMetadata, text: async () => one.text }
        : null;
    },
    async put(key, value, options) {
      puts.push(key);
      if (options.onlyIf.get('if-none-match') === '*' && objects.has(key))
        return null;
      objects.set(key, { text: value, customMetadata: options.customMetadata });
      return { customMetadata: options.customMetadata };
    },
  };
  return { bucket, objects, puts };
}

const TERMS: ArchiveEntry = {
  kind: 'legal',
  slug: 'seller-terms',
  version: '1.2',
  text: '\r\nThese terms are made up for a test.\r\n\r\n- One line.\r\n',
};
const KEPT = 'These terms are made up for a test.\n\n- One line.';
const NOW = new Date('2026-12-26T10:00:00.000Z');

test('a text is kept once, as it was hashed, under its sha256, with its kind, slug and version', async () => {
  const { bucket, objects } = memoryBucket();
  const hash = await legalTextHash(TERMS.text);
  assert.deepEqual(await saveText(bucket, { ...TERMS, hash }, NOW), {
    hash,
    outcome: 'saved',
  });
  assert.deepEqual(objects.get(`texts/${hash}`), {
    text: KEPT,
    customMetadata: {
      kind: 'legal',
      slug: 'seller-terms',
      version: '1.2',
      sha256: hash,
      savedAt: NOW.toISOString(),
    },
  });
  // The hash a record keeps opens, as it was.
  assert.deepEqual((await openText(bucket, hash))?.text, KEPT);
  assert.equal(await hasText(bucket, hash), true);
  assert.equal(await hasText(bucket, 'f'.repeat(64)), false);
});

test('a text already kept is never written again, whatever its labels say', async () => {
  const { bucket, objects, puts } = memoryBucket();
  const { hash } = await saveText(bucket, TERMS, NOW);
  assert.deepEqual(
    await saveText(bucket, { ...TERMS, version: '9.9' }, new Date()),
    { hash, outcome: 'kept' }
  );
  assert.equal(puts.length, 1);
  assert.equal(objects.get(archiveKey(hash))?.customMetadata.version, '1.2');
});

test('two writes at once: the second finds the first and keeps it', async () => {
  const { bucket, objects } = memoryBucket();
  const hash = await legalTextHash(KEPT);
  // Another write lands between the look and the put.
  const racing: ArchiveBucket = {
    ...bucket,
    head: async () => null,
    put: async (key, value, options) => {
      objects.set(key, { text: value, customMetadata: { version: 'first' } });
      return bucket.put(key, value, options);
    },
  };
  assert.deepEqual(await saveText(racing, TERMS, NOW), {
    hash,
    outcome: 'kept',
  });
  assert.equal(objects.get(archiveKey(hash))?.customMetadata.version, 'first');
});

test('it fails closed: no bucket, a bucket that fails, a wrong hash, a kept text that isn’t its hash', async () => {
  await assert.rejects(saveText(null, TERMS), ArchiveFailed);
  await assert.rejects(saveText(undefined, TERMS), ArchiveFailed);
  const { bucket, objects } = memoryBucket();
  await assert.rejects(
    saveText(bucket, { ...TERMS, hash: 'a'.repeat(64) }),
    /not the hash given/
  );
  assert.equal(objects.size, 0);
  const broken: ArchiveBucket = {
    head: async () => {
      throw new Error('10085 bucket not found');
    },
    get: async () => {
      throw new Error('down');
    },
    put: async () => {
      throw new Error('down');
    },
  };
  await assert.rejects(saveText(broken, TERMS), /did not answer/);
  await assert.rejects(openText(broken, 'a'.repeat(64)), ArchiveFailed);
  const refusing: ArchiveBucket = { ...bucket, put: async () => null };
  await assert.rejects(saveText(refusing, TERMS), /could not be saved/);
  // Someone put other words under a hash: never taken as kept.
  const hash = await legalTextHash(KEPT);
  objects.set(archiveKey(hash), { text: 'Other words.', customMetadata: {} });
  await assert.rejects(saveText(bucket, TERMS), /not its hash/);
  await assert.rejects(openText(bucket, hash), /not its hash/);
  await assert.rejects(openText(bucket, 'not-a-hash'), /not a sha256/);
});

test('keepTexts says yes only when every text is kept, and never throws', async () => {
  const { bucket } = memoryBucket();
  const fee = {
    hash: '',
    text: '{"percentBps":500,"fixed":[],"minimum":[],"maximum":[]}',
  };
  fee.hash = await legalTextHash(fee.text);
  assert.equal(await keepTexts(bucket, [TERMS, feeRuleEntry(fee)]), true);
  assert.equal(await hasText(bucket, fee.hash), true);
  const error = console.error;
  console.error = () => {};
  try {
    assert.equal(await keepTexts(null, [TERMS]), false);
    assert.equal(
      await keepTexts(bucket, [feeRuleEntry({ ...fee, hash: 'b'.repeat(64) })]),
      false
    );
  } finally {
    console.error = error;
  }
});

test('only Levuche’s own texts are taken: never a creator’s policy', async () => {
  const { bucket, objects } = memoryBucket();
  for (const entry of [
    { ...TERMS, slug: 'my-refund-policy' },
    { ...TERMS, kind: 'policy' as never },
    { ...TERMS, kind: 'box' as const, slug: 'seller-terms' },
    { ...TERMS, kind: 'fee-rule' as const, slug: 'seller-terms' },
    { ...TERMS, version: '' },
    { ...TERMS, text: ' \n ' },
  ])
    await assert.rejects(saveText(bucket, entry), ArchiveFailed);
  assert.equal(objects.size, 0);
  // The creator's policies are written and read by their own modules,
  // which never reach the archive (P1-67).
  for (const file of readdirSync('src/lib').filter((name) =>
    /^polic(y|ies)[-.]/.test(name)
  ))
    assert.doesNotMatch(
      readFileSync(join('src/lib', file), 'utf8'),
      /text-archive/,
      file
    );
});

test('nothing in the code can delete from the archive', () => {
  // The bucket type has no delete at all.
  type Deletes = 'delete' extends keyof ArchiveBucket ? true : false;
  const deletes: Deletes = false;
  assert.equal(deletes, false);
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (['node_modules', '.next', '.open-next', '.wrangler'].includes(name))
        return [];
      return statSync(path).isDirectory() ? files(path) : [path];
    });
  const code = [
    ...files('src'),
    ...files('sites'),
    ...files('scripts'),
    ...files('.github'),
    ...files('e2e'),
    'wrangler.jsonc',
    'package.json',
  ].filter((path) => /\.(ts|tsx|mjs|js|jsonc?|ya?ml|sh)$/.test(path));
  const ARCHIVE =
    /TERMS_ARCHIVE|terms-archive|termsArchive|text-archive|archive-terms|ARCHIVE_BUCKETS/;
  const DELETES =
    /\.delete\(|\bdelete\b.*\b(object|bucket)\b|\b(object|bucket)\b.*\bdelete\b|DELETE|lifecycle|expire/i;
  const found: string[] = [];
  for (const path of code) {
    if (path.endsWith('text-archive.test.ts')) continue;
    const lines = readFileSync(path, 'utf8').split('\n');
    const own = /text-archive\.ts$|archive-terms\.ts$|archive-legal\.mjs$/.test(
      path
    );
    lines.forEach((line, at) => {
      // The archive's own files say delete nowhere; elsewhere, no line
      // names the archive and a delete together.
      if (
        (own || ARCHIVE.test(line)) &&
        DELETES.test(line) &&
        !/^\s*(\/\/|\*|#)/.test(line)
      )
        found.push(`${path}:${at + 1}`);
    });
  }
  assert.deepEqual(found, []);
});

test('every wording of a buyer’s box is listed for the archive', async () => {
  const texts = BOX_TEXTS.map((one) => one.text);
  assert.ok(texts.includes(newsText()));
  const tier = (amount: number, depositBps: number | null): ServiceTier => ({
    variantId: `v${amount}`,
    priceId: `p${amount}`,
    name: `${amount}`,
    amount,
    depositBps,
  });
  for (const tiers of [
    [tier(5000, 5000)],
    [tier(5000, 5000), tier(9000, 2500)],
    [tier(5000, 5000), tier(9000, null)],
  ])
    assert.ok(
      texts.includes(cardText({ days: 7, tiers, questions: [] })),
      JSON.stringify(tiers)
    );
  const month = { variantId: 'v1', priceId: 'p1', amount: 500 };
  const one = { id: 'fan', name: 'Fan', perks: [], month };
  for (const tiers of [[one], [one, { ...one, id: 'friend' }]])
    for (const trialDays of [0, 1, 7])
      for (const noTrial of [false, true])
        assert.ok(texts.includes(renewsText({ trialDays, tiers }, noTrial)));
  // Each box names nobody: the hash is of Levuche's own sentence.
  for (const one of BOX_TEXTS) assert.match(one.text, /\{seller\}/);
  assert.equal(new Set(texts).size, texts.length);
});
