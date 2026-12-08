// The Seller terms Start selling shows (#187): the doc's version and text
// hash must be the version in effect, or nothing is shown to agree to.
// Every version, date and text here is MADE UP. Run with `npm test`.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import type { SellerTermsVersion } from './decisions.ts';
import {
  legalTextHash,
  readLegalDoc,
  SELLER_TERMS_DOC_PATH,
  sellerTermsDoc,
  shownTerms,
  termsChangedAlert,
} from './seller-terms-text.ts';

const BODY = 'Made-up Seller terms.\r\n\r\nYou are the seller.\n';
const hashOf = (text: string) =>
  createHash('sha256').update(text).digest('hex');
const HASH = hashOf('Made-up Seller terms.\n\nYou are the seller.');
const doc = (version: string, body = BODY) =>
  `---\nversion: ${version}\neffective: 2026-01-01\n---\n\n${body}`;

const version = (
  name: string,
  effectiveAt: string,
  textHash: string
): SellerTermsVersion => ({
  version: name,
  effectiveAt,
  textHash,
  announcedAt: effectiveAt,
  changes: ['seller-terms'],
});
const VERSIONS = [
  version('t-1', '2026-01-01T00:00:00.000Z', HASH),
  version('t-2', '2099-01-01T00:00:00.000Z', '2'.repeat(64)),
];
const NOW = new Date('2026-06-01T00:00:00.000Z');

test('the doc is split and hashed as levuche.com does it', async () => {
  const parts = readLegalDoc(doc('t-1'));
  assert.equal(parts.version, 't-1');
  assert.equal(parts.body, `\n${BODY}`);
  assert.equal(await legalTextHash(parts.body), HASH);
  assert.equal(readLegalDoc('No block here').version, null);
  assert.equal(readLegalDoc('---\nversion: "t 1"\n---\nx').version, null);
});

test('only the version in effect, with its text, is ready', async () => {
  const ready = await shownTerms(doc('t-1'), VERSIONS, NOW);
  assert.equal(ready.state, 'ready');
  assert.equal(ready.version, 't-1');
  assert.equal(ready.textHash, HASH);
  if (ready.state === 'ready')
    assert.equal(ready.body, 'Made-up Seller terms.\n\nYou are the seller.');
});

test('a known version with other words fails closed', async () => {
  const changed = await shownTerms(doc('t-1', 'Other words.'), VERSIONS, NOW);
  assert.deepEqual(changed, {
    state: 'text-changed',
    version: 't-1',
    textHash: hashOf('Other words.'),
  });
});

test('anything else shows nothing to agree to', async () => {
  assert.equal((await shownTerms(null, VERSIONS, NOW)).state, 'missing');
  assert.equal((await shownTerms(doc('t-1'), [], NOW)).state, 'missing');
  assert.equal(
    (await shownTerms(doc('t-9'), VERSIONS, NOW)).state,
    'unknown-version'
  );
  assert.equal(
    (await shownTerms(BODY, VERSIONS, NOW)).state,
    'unknown-version'
  );
  // The next version, published before its date, can't be agreed here yet.
  const early = await shownTerms(
    doc('t-2', 'Next.'),
    [
      ...VERSIONS.slice(0, 1),
      version('t-2', '2099-01-01T00:00:00.000Z', hashOf('Next.')),
    ],
    NOW
  );
  assert.equal(early.state, 'not-in-effect');
});

test('the doc is read with the org token, never cached, and fails closed', async () => {
  const asked: { url: string; init: RequestInit }[] = [];
  const answer = (status: number, body: unknown) =>
    (async (url: URL, init: RequestInit) => {
      asked.push({ url: String(url), init });
      return new Response(JSON.stringify(body), { status });
    }) as unknown as typeof fetch;
  const read = (fetchFn: typeof fetch, token = 'org:secret') =>
    sellerTermsDoc({ serverUrl: 'https://bb.example/', token, fetchFn })();

  assert.equal(
    await read(answer(200, { content: doc('t-1'), published: true })),
    doc('t-1')
  );
  const first = asked[0];
  assert.equal(
    first.url,
    `https://bb.example/api/docs/path?path=${encodeURIComponent(SELLER_TERMS_DOC_PATH)}`
  );
  assert.equal(
    (first.init.headers as Record<string, string>).authorization,
    'Bearer org:secret'
  );
  assert.equal(first.init.cache, 'no-store');
  assert.equal(
    await read(answer(200, { success: true, data: { content: 'x' } })),
    'x'
  );
  assert.equal(await read(answer(404, { message: 'Not found' })), null);
  assert.equal(
    await read(answer(200, { content: 'x', published: false })),
    null
  );
  await assert.rejects(read(answer(500, {})), { name: 'TermsUnreadable' });
  await assert.rejects(read(answer(200, { title: 'x' })), {
    name: 'TermsUnreadable',
  });
  await assert.rejects(read(answer(200, {}), 'no-colon'), {
    name: 'TermsUnreadable',
  });
});

test('the staff email names the version and both hashes, nothing else', () => {
  const mail = termsChangedAlert(
    { version: 't-1', textHash: 'a'.repeat(64) },
    'https://app.example'
  );
  assert.match(mail.text, /version t-1/);
  assert.match(mail.text, /a{64}/);
  assert.match(mail.text, /https:\/\/app\.example\/staff/);
});
