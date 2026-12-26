// The terms for page owners' own affiliate programs (app#1018): who agreed,
// to which version, and that nothing opens without one. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { migratedD1 } from '../../test/d1.ts';
import {
  FAN_TERMS_DOC_PATH,
  fanAgreements,
  fanTermsVersions,
  ownerAffiliateTerms,
} from './affiliate-terms.ts';
import { SELLER_TERMS_VERSIONS, type SellerTermsVersion } from './decisions.ts';
import {
  legalTextHash,
  sellerTermsDoc,
  shownTerms,
} from './seller-terms-text.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-fan-terms-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = proxy.env.DB;
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

const NOW = new Date('2027-01-10T00:00:00.000Z');
const PROGRAM = 'a'.repeat(24);
const person = { userId: 'fan-1', via: 'dashboard' } as const;
const BODY = '# Sharing a page\n\nYou earn the share shown.';
const doc = `---\nversion: 1.0\n---\n${BODY}\n`;
const versionsOf = async () => [
  {
    version: '1.0',
    effectiveAt: '2027-01-01T00:00:00.000Z',
    textHash: await legalTextHash(BODY),
  },
];

test('an owner’s programs open once they agreed to terms that cover them', () => {
  const plain = SELLER_TERMS_VERSIONS[0];
  const covering: SellerTermsVersion = {
    version: '1.2',
    effectiveAt: '2027-02-01T00:00:00.000Z',
    announcedAt: '2027-01-01T00:00:00.000Z',
    textHash: 'b'.repeat(64),
    changes: ['seller-terms'],
    affiliates: true,
  };
  // Today's Seller terms say nothing about it, so nothing opens.
  assert.equal(
    ownerAffiliateTerms([plain], SELLER_TERMS_VERSIONS, NOW),
    'not-published'
  );
  const both = [plain, covering];
  assert.equal(ownerAffiliateTerms([plain], both, NOW), 'to-agree');
  // Agreed early, before it takes effect: they may start.
  assert.equal(ownerAffiliateTerms([plain, covering], both, NOW), 'agreed');
  // Another text under the same version isn't what they agreed to.
  assert.equal(
    ownerAffiliateTerms(
      [{ version: '1.2', textHash: 'c'.repeat(64) }],
      both,
      NOW
    ),
    'to-agree'
  );
  // Not announced yet: nobody is asked.
  assert.equal(
    ownerAffiliateTerms([plain], both, new Date('2026-12-30T00:00:00.000Z')),
    'not-published'
  );
});

test('no fans’ terms are published yet, so there is nothing to agree to', async () => {
  assert.deepEqual(fanTermsVersions({}), []);
  assert.equal((await shownTerms(null, fanTermsVersions({}))).state, 'missing');
  assert.throws(
    () => fanTermsVersions({ FAN_TERMS_VERSIONS: '[{"version":"1.0"}]' }),
    /effectiveAt/
  );
  const versions = await versionsOf();
  assert.deepEqual(
    fanTermsVersions({ FAN_TERMS_VERSIONS: JSON.stringify(versions) }),
    versions
  );
});

test('the fans’ terms are read from their own doc', async () => {
  let asked = '';
  const read = sellerTermsDoc({
    serverUrl: 'https://buildbase.test',
    token: 'org:secret',
    path: FAN_TERMS_DOC_PATH,
    fetchFn: async (url) => {
      asked = new URL(String(url)).searchParams.get('path') ?? '';
      return Response.json({ content: doc });
    },
  });
  assert.equal(await read(), doc);
  assert.equal(asked, 'legal/page-affiliate-terms');
});

test('a fan agrees once for a program, to exactly what was shown', async () => {
  const versions = await versionsOf();
  const { textHash } = versions[0];
  const store = fanAgreements(db);
  const shown = () => shownTerms(doc, versions, NOW);
  const given = { ticked: true, version: '1.0', textHash };
  const kept: unknown[] = [];
  const keep = async (entries: readonly unknown[]) => {
    kept.push(...entries);
    return true;
  };
  const agree = (over: object = {}) =>
    store.agree({
      actor: person,
      programId: PROGRAM,
      given,
      shown,
      country: 'IN',
      keep,
      ...over,
    });

  assert.equal(
    await agree({ given: { ...given, ticked: false } }),
    'not-ticked'
  );
  assert.equal(await agree({ given: { ...given, version: '0.9' } }), 'changed');
  assert.equal(
    await agree({ shown: () => shownTerms(`${doc}More.`, versions, NOW) }),
    'changed'
  );
  assert.equal(await agree({ programId: 'nope' }), 'failed');
  // The text can't be kept in the terms archive (#1550): nothing recorded.
  assert.equal(await agree({ keep: async () => false }), 'failed');
  assert.equal(await store.agreed('fan-1', PROGRAM, versions), false);

  kept.length = 0;
  assert.equal(await agree(), 'agreed');
  assert.equal(await store.agreed('fan-1', PROGRAM, versions), true);
  assert.deepEqual(kept, [
    {
      kind: 'legal',
      slug: 'page-affiliate-terms',
      version: '1.0',
      text: BODY.trim(),
      hash: textHash,
    },
  ]);
  // For this person, this program and this text only.
  assert.equal(await store.agreed('fan-2', PROGRAM, versions), false);
  assert.equal(await store.agreed('fan-1', 'b'.repeat(24), versions), false);
  assert.equal(
    await store.agreed('fan-1', PROGRAM, [
      { ...versions[0], textHash: 'd'.repeat(64) },
    ]),
    false
  );

  const row = await db
    .prepare('SELECT doc_slug, version, country FROM fan_agreements')
    .first();
  assert.deepEqual(row, {
    doc_slug: 'page-affiliate-terms',
    version: '1.0',
    country: 'IN',
  });
  await assert.rejects(
    db.prepare('DELETE FROM fan_agreements').run(),
    /insert-only/
  );
});

test('an AI agent can’t agree for a fan', async () => {
  const versions = await versionsOf();
  await assert.rejects(
    fanAgreements(db).agree({
      actor: { userId: 'fan-3', via: 'agent' },
      programId: PROGRAM,
      given: { ticked: true, version: '1.0', textHash: versions[0].textHash },
      shown: () => shownTerms(doc, versions, NOW),
      country: null,
      keep: async () => {
        throw new Error('never kept');
      },
    }),
    { status: 403 }
  );
});
