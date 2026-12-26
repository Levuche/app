/**
 * The archive of every text a person can agree to (#1550): each version of
 * levuche.com's own legal pages, the words of each box a buyer ticks and
 * each fee rule a creator was shown, kept for good under the sha256 that the
 * records keep (consents, buyer_consents, fan_agreements,
 * sale_confirmations, order_origins). A hash in a record opens here, as it
 * was that day.
 *
 * Where it lives: the R2 bucket bound as TERMS_ARCHIVE (wrangler.jsonc), one
 * for production and one for dev, each with a bucket lock rule that keeps
 * every object for good (docs/DEPLOY.md, "Terms archive"). An object is the
 * exact text that was hashed, at `texts/<sha256>`, with its kind, slug and
 * version as metadata.
 *
 * Write-once, in three ways: nothing here deletes (ArchiveBucket has no
 * delete, and text-archive.test.ts fails on any delete aimed at it), a write
 * looks first and puts only with `If-None-Match: *`, and the bucket lock
 * refuses an overwrite or a delete whatever asks.
 *
 * Fails closed: no bucket, a write that fails or an object whose text isn't
 * its hash throws ArchiveFailed, and the caller records nothing.
 *
 * A creator's own policies are never kept here (P1-67): only the kinds and
 * slugs below are taken, and those are Levuche's.
 *
 * Plain functions with no Next.js in them, shared by the app and the
 * scripts (scripts/archive-terms.ts, scripts/archive-legal.mjs).
 */
import { BUYER_CONSENTS } from './selling/decisions.ts';
import { legalHashInput, legalTextHash } from './selling/seller-terms-text.ts';

/**
 * Levuche's own legal pages on levuche.com, each the Buildbase doc
 * `legal/<slug>`. The Seller terms' box agrees to them and to the Levuche
 * Terms, which take in the others by reference; the fans' terms are
 * `page-affiliate-terms` (affiliate-terms.ts). A creator's policy is never
 * one of these.
 */
export const ARCHIVED_DOCS = [
  'seller-terms',
  'fees',
  'creator-rules',
  'buying-from-a-creator',
  'terms',
  'privacy',
  'cookies',
  'subprocessors',
  'refunds',
  'affiliate-terms',
  'page-affiliate-terms',
] as const;

/** What a text is: a legal page, a buyer's box or a fee rule. */
export const ARCHIVE_KINDS = ['legal', 'box', 'fee-rule'] as const;
export type ArchiveKind = (typeof ARCHIVE_KINDS)[number];

/** The one slug a fee rule is kept under; its version is its hash. */
export const FEE_RULE_SLUG = 'fee-rule';

/** One text to keep. */
export interface ArchiveEntry {
  kind: ArchiveKind;
  /** A legal page's slug, a box's consent kind, or `fee-rule`. */
  slug: string;
  /** The page's version, the box's wording version, the rule's hash. */
  version: string;
  /** The text as shown; kept as hashed (line ends `\n`, ends trimmed). */
  text: string;
  /** The hash a record keeps for it, when known: it must be this text's. */
  hash?: string;
}

/** What a kept text says about itself. */
export interface ArchiveObjectInfo {
  customMetadata?: Record<string, string>;
}

/**
 * The part of an R2 bucket the archive uses. There is no delete on
 * purpose: the archive only ever adds.
 */
export interface ArchiveBucket {
  head(key: string): Promise<ArchiveObjectInfo | null>;
  get(
    key: string
  ): Promise<(ArchiveObjectInfo & { text(): Promise<string> }) | null>;
  put(
    key: string,
    value: string,
    options: {
      onlyIf: Headers;
      httpMetadata: { contentType: string };
      customMetadata: Record<string, string>;
    }
  ): Promise<ArchiveObjectInfo | null>;
}

/** The archive can't keep or open a text: record nothing. */
export class ArchiveFailed extends Error {
  constructor(why: string) {
    super(`Terms archive: ${why}`);
    this.name = 'ArchiveFailed';
  }
}

const HASH = /^[0-9a-f]{64}$/;
const VERSION = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

/** Where a text is kept: by its sha256 alone. */
export const archiveKey = (hash: string) => {
  if (!HASH.test(hash)) throw new ArchiveFailed('not a sha256');
  return `texts/${hash}`;
};

/** Whether an entry is one the archive takes. Never a creator's policy. */
export function archiveRefusal(entry: ArchiveEntry): string | null {
  if (!(ARCHIVE_KINDS as readonly string[]).includes(entry.kind))
    return 'not a kind it keeps';
  const slugs: readonly string[] =
    entry.kind === 'legal'
      ? ARCHIVED_DOCS
      : entry.kind === 'box'
        ? BUYER_CONSENTS
        : [FEE_RULE_SLUG];
  if (!slugs.includes(entry.slug)) return 'not one of Levuche’s own texts';
  if (!VERSION.test(entry.version)) return 'no version';
  if (!legalHashInput(entry.text)) return 'no text';
  return null;
}

/** A kept text, read back and checked against its hash; null if none. */
export async function openText(
  bucket: ArchiveBucket | null | undefined,
  hash: string
): Promise<{ text: string; meta: Record<string, string> } | null> {
  if (!bucket) throw new ArchiveFailed('no bucket');
  const key = archiveKey(hash);
  let object;
  try {
    object = await bucket.get(key);
  } catch {
    throw new ArchiveFailed('the bucket did not answer');
  }
  if (!object) return null;
  const text = await object.text();
  if ((await legalTextHash(text)) !== hash || legalHashInput(text) !== text)
    throw new ArchiveFailed('a kept text is not its hash');
  return { text, meta: { ...object.customMetadata } };
}

/** Whether a hash opens from the archive. */
export const hasText = async (
  bucket: ArchiveBucket | null | undefined,
  hash: string
) => (await openText(bucket, hash)) !== null;

/**
 * Keeps one text, once: `saved` when it's new, `kept` when it was there
 * already (checked against its hash). Never overwrites. Throws ArchiveFailed
 * when it can't, so the caller records nothing.
 */
export async function saveText(
  bucket: ArchiveBucket | null | undefined,
  entry: ArchiveEntry,
  now: Date = new Date()
): Promise<{ hash: string; outcome: 'saved' | 'kept' }> {
  if (!bucket) throw new ArchiveFailed('no bucket');
  const refused = archiveRefusal(entry);
  if (refused) throw new ArchiveFailed(refused);
  const text = legalHashInput(entry.text);
  const hash = await legalTextHash(text);
  if (entry.hash !== undefined && entry.hash !== hash)
    throw new ArchiveFailed('the text is not the hash given');
  const key = archiveKey(hash);
  let there;
  try {
    there = await bucket.head(key);
  } catch {
    throw new ArchiveFailed('the bucket did not answer');
  }
  if (!there) {
    let put;
    try {
      put = await bucket.put(key, text, {
        // Another write got there first: nothing is replaced.
        onlyIf: new Headers({ 'if-none-match': '*' }),
        httpMetadata: { contentType: 'text/markdown; charset=utf-8' },
        customMetadata: {
          kind: entry.kind,
          slug: entry.slug,
          version: entry.version,
          sha256: hash,
          savedAt: now.toISOString(),
        },
      });
    } catch {
      throw new ArchiveFailed('the text could not be saved');
    }
    if (put) return { hash, outcome: 'saved' };
  }
  if (!(await hasText(bucket, hash)))
    throw new ArchiveFailed('the text could not be saved');
  return { hash, outcome: 'kept' };
}

/**
 * Keeps every text of an agreement before it's recorded: true once all are
 * in the archive, false when any can't be (the caller then records
 * nothing). Says why in the log, never the text.
 */
export async function keepTexts(
  bucket: ArchiveBucket | null | undefined,
  entries: readonly ArchiveEntry[]
): Promise<boolean> {
  try {
    for (const entry of entries) await saveText(bucket, entry);
    return true;
  } catch (error) {
    console.error(
      JSON.stringify({
        message: 'A text to agree to could not be kept',
        error: error instanceof Error ? error.message : 'unknown',
      })
    );
    return false;
  }
}

/** How an agreement asks for its texts to be kept first (keepTexts). */
export type KeepTexts = (entries: readonly ArchiveEntry[]) => Promise<boolean>;

/** A fee rule as `feeRuleText` writes it, as an archive entry. */
export const feeRuleEntry = (fee: {
  hash: string;
  text: string;
}): ArchiveEntry => ({
  kind: 'fee-rule',
  slug: FEE_RULE_SLUG,
  version: fee.hash,
  text: fee.text,
  hash: fee.hash,
});
