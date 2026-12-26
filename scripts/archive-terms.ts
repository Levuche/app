/**
 * What the terms archive must hold, and where each text comes from
 * (#1550, src/lib/text-archive.ts). scripts/archive-legal.mjs runs it: on
 * every deploy, before any Worker goes out, and once by hand to fill the
 * archive with every version there has been.
 *
 * What must be kept:
 *
 * - every version the app's code lists, so it can be agreed to or named:
 *   the Seller terms (SELLER_TERMS_VERSIONS), "Buying from a creator"
 *   (BUYING_TERMS_VERSIONS) and the fans' terms (FAN_TERMS_VERSIONS);
 * - every wording of a buyer's box (BOX_TEXTS);
 * - on a run by hand, every version levuche.com has listed
 *   (content/legal-versions.json in Levuche/website), and every hash a
 *   record keeps (RECORD_QUERIES).
 *
 * Where a text comes from, in this order: the archive itself; the doc
 * published in Buildbase now (`legal/<slug>`); levuche.com's drafts of the
 * next versions (content/legal-drafts in Levuche/website, on main and dev,
 * and on a run by hand every commit that changed them). A text is kept only
 * when its own sha256 is the hash wanted, so nothing is ever made up. A hash
 * whose text is found nowhere goes on the owner's list in the report.
 *
 * A creator's own policies are never wanted (P1-67): order_origins keeps
 * their hashes in `policies`, and nothing here reads that column.
 *
 * Plain functions; fetch and the bucket are passed in, so the tests run
 * them offline (src/test/archive-legal.test.ts).
 */
import {
  FAN_TERMS_SLUG,
  FAN_TERMS_VERSIONS,
} from '../src/lib/selling/affiliate-terms.ts';
import { BOX_TEXTS } from '../src/lib/selling/consent-texts.ts';
import {
  BUYING_TERMS_VERSIONS,
  SELLER_TERMS_VERSIONS,
} from '../src/lib/selling/decisions.ts';
import {
  legalHashInput,
  legalTextHash,
  readLegalDoc,
  sellerTermsDoc,
} from '../src/lib/selling/seller-terms-text.ts';
import {
  ARCHIVED_DOCS,
  type ArchiveBucket,
  type ArchiveKind,
  FEE_RULE_SLUG,
  hasText,
  saveText,
} from '../src/lib/text-archive.ts';

/** The bucket bound as TERMS_ARCHIVE, by database (wrangler.jsonc). */
export const ARCHIVE_BUCKETS = {
  production: 'levuche-terms-archive',
  dev: 'levuche-terms-archive-dev',
} as const;

/**
 * levuche.com's repository: public, read without a key. The tests point
 * these at a server of their own.
 */
export const WEBSITE = {
  raw:
    process.env.WEBSITE_RAW_URL?.trim() ||
    'https://raw.githubusercontent.com/Levuche/website',
  api:
    process.env.WEBSITE_API_URL?.trim() ||
    'https://api.github.com/repos/Levuche/website',
};

/** A text the archive should hold, by its hash. */
export interface Wanted {
  kind: ArchiveKind;
  slug: string;
  version: string;
  hash: string;
  /** Listed in the app's code: a deploy stops while it isn't kept. */
  needed: boolean;
  /** Known already (a box's words, a fee rule kept in a record). */
  text?: string;
  /** How many rows of each table keep this hash. */
  where: Record<string, number>;
}

/** A text found somewhere, to be kept if its hash is wanted. */
export interface Candidate {
  kind: ArchiveKind;
  slug: string;
  version: string;
  text: string;
  hash: string;
  /** Where it was found, in a word: buildbase, website@<ref>, record. */
  from: string;
}

/**
 * Versions the app lists whose text was replaced in Buildbase before this
 * archive existed, and found in no repository: Buildbase keeps no earlier
 * version of a doc, and these were never drafted in git as published. A
 * deploy goes on without them, and every run puts them on the owner's list
 * until a copy is kept (docs/DEPLOY.md, "Terms archive"). A run that finds
 * one anyway keeps it and says so; then take it off here.
 */
export const LOST_TEXTS: readonly { slug: string; version: string }[] = [
  { slug: 'seller-terms', version: '1.1' },
  { slug: 'buying-from-a-creator', version: '1.1' },
];

/**
 * Where every run reads levuche.com's drafts: both branches, and each commit
 * that still has a version the code lists after a newer draft replaced it
 * on both, before a production deploy had kept it.
 */
export const DRAFT_REFS: readonly string[] = [
  'main',
  'dev',
  // Seller terms and Buying from a creator 1.3, before 1.4 took their place.
  'c61fc5c0d1bb47ade34e9d5c9961b8018930d1fb',
];

const isLost = (one: { slug: string; version: string }) =>
  LOST_TEXTS.some(
    (lost) => lost.slug === one.slug && lost.version === one.version
  );

type Listed = readonly { version: string; textHash: string }[];

/** Every text the code about to go out can show or name. */
export async function listedTexts(
  lists: { seller: Listed; buying: Listed; fans: Listed } = {
    seller: SELLER_TERMS_VERSIONS,
    buying: BUYING_TERMS_VERSIONS,
    fans: FAN_TERMS_VERSIONS,
  }
): Promise<Wanted[]> {
  const legal = (slug: string, list: Listed): Wanted[] =>
    list.map((one) => ({
      kind: 'legal',
      slug,
      version: one.version,
      hash: one.textHash,
      needed: true,
      where: {},
    }));
  const boxes = await Promise.all(
    BOX_TEXTS.map(async (box): Promise<Wanted> => ({
      kind: 'box',
      slug: box.kind,
      version: box.version,
      hash: await legalTextHash(box.text),
      needed: true,
      text: legalHashInput(box.text),
      where: {},
    }))
  );
  return [
    ...legal('seller-terms', lists.seller),
    ...legal('buying-from-a-creator', lists.buying),
    ...legal(FAN_TERMS_SLUG, lists.fans),
    ...boxes,
  ];
}

type Fetch = typeof fetch;

const HASH = /^[0-9a-f]{64}$/;

/** Every version levuche.com has listed, for the slugs the archive keeps. */
export async function websiteVersions(
  fetchFn: Fetch,
  refs: readonly string[] = ['main', 'dev']
): Promise<Wanted[]> {
  const found: Wanted[] = [];
  for (const ref of refs) {
    const answer = await fetchFn(
      `${WEBSITE.raw}/${ref}/content/legal-versions.json`
    );
    if (!answer.ok) continue;
    const body = (await answer.json().catch(() => null)) as {
      versions?: { slug?: unknown; version?: unknown; sha256?: unknown }[];
    } | null;
    for (const one of body?.versions ?? [])
      if (
        typeof one.slug === 'string' &&
        (ARCHIVED_DOCS as readonly string[]).includes(one.slug) &&
        typeof one.version === 'string' &&
        typeof one.sha256 === 'string' &&
        HASH.test(one.sha256)
      )
        found.push({
          kind: 'legal',
          slug: one.slug,
          version: one.version,
          hash: one.sha256,
          needed: false,
          where: {},
        });
  }
  return found;
}

/** A legal doc's Markdown as a candidate, or null without a version. */
async function legalCandidate(
  slug: string,
  markdown: string,
  from: string
): Promise<Candidate | null> {
  const { version, body } = readLegalDoc(markdown);
  const text = legalHashInput(body);
  if (!version || !text) return null;
  return {
    kind: 'legal',
    slug,
    version,
    text,
    hash: await legalTextHash(text),
    from,
  };
}

/**
 * The legal docs published in Buildbase now, read with an org key that
 * may read docs. `unread` names the slugs that couldn't be read (none
 * published counts as read).
 */
export async function buildbaseDocs({
  serverUrl,
  token,
  fetchFn,
}: {
  serverUrl: string;
  token: string | undefined;
  fetchFn: Fetch;
}): Promise<{ found: Candidate[]; unread: string[] }> {
  const found: Candidate[] = [];
  const unread: string[] = [];
  for (const slug of ARCHIVED_DOCS) {
    try {
      const markdown = await sellerTermsDoc({
        serverUrl,
        token,
        path: `legal/${slug}`,
        fetchFn,
      })();
      const one =
        markdown && (await legalCandidate(slug, markdown, 'buildbase'));
      if (one) found.push(one);
    } catch {
      unread.push(slug);
    }
  }
  return { found, unread };
}

/** The commits that changed levuche.com's drafts, newest first. */
export async function draftCommits(fetchFn: Fetch): Promise<string[]> {
  const answer = await fetchFn(
    `${WEBSITE.api}/commits?path=content/legal-drafts&per_page=100`,
    { headers: { accept: 'application/vnd.github+json' } }
  );
  if (!answer.ok) return [];
  const body = (await answer.json().catch(() => [])) as { sha?: unknown }[];
  return Array.isArray(body)
    ? body
        .map((one) => one.sha)
        .filter(
          (sha): sha is string =>
            typeof sha === 'string' && /^[0-9a-f]{40}$/.test(sha)
        )
    : [];
}

/** levuche.com's drafts of the legal docs at each ref. */
export async function websiteDrafts(
  fetchFn: Fetch,
  refs: readonly string[]
): Promise<Candidate[]> {
  const found: Candidate[] = [];
  for (const ref of refs)
    for (const slug of ARCHIVED_DOCS) {
      const answer = await fetchFn(
        `${WEBSITE.raw}/${ref}/content/legal-drafts/${slug}.md`
      );
      if (!answer.ok) continue;
      const one = await legalCandidate(
        slug,
        await answer.text(),
        `website@${ref.slice(0, 12)}`
      );
      if (one) found.push(one);
    }
  return found;
}

/**
 * What the records keep, one query a table, each naming that table alone
 * (docs/DATABASE.md, "Two groups of tables"). Hashes, versions and counts
 * only: never a row's id, person or page. order_origins' `policies` are a
 * creator's own and stay out.
 */
export const RECORD_QUERIES: readonly {
  table: string;
  /** The column the table must have for its query to run. */
  column: string;
  kind: ArchiveKind;
  sql: string;
}[] = [
  {
    table: 'consents',
    column: 'text_hash',
    kind: 'legal',
    sql: 'SELECT doc_slug AS slug, version, text_hash AS hash, COUNT(*) AS n FROM consents GROUP BY doc_slug, version, text_hash',
  },
  {
    table: 'consents',
    column: 'fee_rule_hash',
    kind: 'fee-rule',
    sql: 'SELECT fee_rule_hash AS hash, fee_rule AS text, COUNT(*) AS n FROM consents WHERE fee_rule_hash IS NOT NULL GROUP BY fee_rule_hash, fee_rule',
  },
  {
    table: 'sale_confirmations',
    column: 'fee_rule_hash',
    kind: 'fee-rule',
    sql: 'SELECT fee_rule_hash AS hash, COUNT(*) AS n FROM sale_confirmations GROUP BY fee_rule_hash',
  },
  {
    table: 'fan_agreements',
    column: 'text_hash',
    kind: 'legal',
    sql: 'SELECT doc_slug AS slug, version, text_hash AS hash, COUNT(*) AS n FROM fan_agreements GROUP BY doc_slug, version, text_hash',
  },
  {
    table: 'order_origins',
    column: 'buyer_terms_hash',
    kind: 'legal',
    sql: "SELECT 'buying-from-a-creator' AS slug, buyer_terms_version AS version, buyer_terms_hash AS hash, COUNT(*) AS n FROM order_origins WHERE buyer_terms_hash IS NOT NULL GROUP BY buyer_terms_version, buyer_terms_hash",
  },
  {
    table: 'buyer_consents',
    column: 'text_hash',
    kind: 'box',
    sql: 'SELECT kind AS slug, wording_version AS version, text_hash AS hash, COUNT(*) AS n FROM buyer_consents WHERE text_hash IS NOT NULL GROUP BY kind, wording_version, text_hash',
  },
];

/** A row a record query answers. */
export interface RecordRow {
  slug?: string | null;
  version?: string | null;
  hash?: string | null;
  text?: string | null;
  n?: number;
}

/**
 * The records' rows as wanted hashes, and the fee rules they keep as
 * candidates. A row without a good hash is skipped (CHECKs keep it out).
 */
export function fromRecords(
  answers: readonly { table: string; kind: ArchiveKind; rows: RecordRow[] }[]
): { wanted: Wanted[]; found: Candidate[] } {
  const wanted: Wanted[] = [];
  const found: Candidate[] = [];
  for (const { table, kind, rows } of answers)
    for (const row of rows) {
      if (typeof row.hash !== 'string' || !HASH.test(row.hash)) continue;
      const slug = kind === 'fee-rule' ? FEE_RULE_SLUG : (row.slug ?? '');
      const version = kind === 'fee-rule' ? row.hash : (row.version ?? '');
      wanted.push({
        kind,
        slug,
        version,
        hash: row.hash,
        needed: false,
        where: { [table]: Number(row.n ?? 0) },
      });
      if (kind === 'fee-rule' && typeof row.text === 'string')
        found.push({
          kind,
          slug,
          version,
          text: row.text,
          // Checked: only a rule whose text is its hash is kept.
          hash: '',
          from: 'record',
        });
    }
  return { wanted, found };
}

/** The same hash wanted twice is one, with every table that keeps it. */
export function mergeWanted(lists: readonly Wanted[][]): Wanted[] {
  const byHash = new Map<string, Wanted>();
  for (const one of lists.flat()) {
    const there = byHash.get(one.hash);
    if (!there) {
      byHash.set(one.hash, { ...one, where: { ...one.where } });
      continue;
    }
    there.needed ||= one.needed;
    there.text ??= one.text;
    // The code's own name for a version wins over a record's.
    if (one.needed)
      Object.assign(there, {
        slug: one.slug,
        version: one.version,
        kind: one.kind,
      });
    for (const [table, n] of Object.entries(one.where))
      there.where[table] = (there.where[table] ?? 0) + n;
  }
  return [...byHash.values()];
}

/** One text as the report names it: never the text itself. */
export interface Named {
  kind: ArchiveKind;
  slug: string;
  version: string;
  hash: string;
}

/** What a run did, for the report and, in a deploy, whether to stop. */
export interface ArchiveReport {
  /** Kept now. */
  saved: Named[];
  /** In the archive already. */
  kept: Named[];
  /** A dry run: would be kept with --write. */
  wouldSave: Named[];
  /** Published in Buildbase now, not wanted, kept too (or would be). */
  alsoPublished: Named[];
  /**
   * The owner's list: hashes whose text was found nowhere, with the tables
   * that keep them. `lost` marks one in LOST_TEXTS; `needed` one the code
   * lists, which stops a deploy unless it's lost.
   */
  missing: (Named & {
    needed: boolean;
    lost: boolean;
    where: Record<string, number>;
  })[];
  /** Listed in LOST_TEXTS but found and kept: take it off that list. */
  foundLost: Named[];
  /** Slugs Buildbase didn't answer. */
  unread: string[];
}

const named = (one: Named): Named => ({
  kind: one.kind,
  slug: one.slug,
  version: one.version,
  hash: one.hash,
});

/**
 * Keeps every wanted text the archive lacks and a candidate has (only with
 * `write`), and every doc published now. Throws ArchiveFailed when the
 * bucket can't be read or written.
 */
export async function archiveTexts({
  bucket,
  wanted,
  candidates,
  write,
  unread = [],
  now = new Date(),
}: {
  bucket: ArchiveBucket;
  wanted: readonly Wanted[];
  candidates: readonly Candidate[];
  write: boolean;
  unread?: string[];
  now?: Date;
}): Promise<ArchiveReport> {
  const report: ArchiveReport = {
    saved: [],
    kept: [],
    wouldSave: [],
    alsoPublished: [],
    missing: [],
    foundLost: [],
    unread,
  };
  const texts = new Map<string, Candidate>();
  for (const one of candidates) {
    const hash = await legalTextHash(one.text);
    if (one.hash && one.hash !== hash) continue;
    if (!texts.has(hash))
      texts.set(hash, { ...one, hash, text: legalHashInput(one.text) });
  }
  const keep = async (one: Named, text: string, into: Named[]) => {
    if (!write) return void report.wouldSave.push(named(one));
    const { outcome } = await saveText(
      bucket,
      {
        kind: one.kind,
        slug: one.slug,
        version: one.version,
        text,
        hash: one.hash,
      },
      now
    );
    (outcome === 'saved' ? into : report.kept).push(named(one));
  };
  const seen = new Set<string>();
  for (const one of mergeWanted([[...wanted]])) {
    seen.add(one.hash);
    if (await hasText(bucket, one.hash)) {
      report.kept.push(named(one));
      continue;
    }
    const text = one.text ?? texts.get(one.hash)?.text;
    if (text === undefined) {
      report.missing.push({
        ...named(one),
        needed: one.needed,
        lost: isLost(one),
        where: one.where,
      });
      continue;
    }
    await keep(one, text, report.saved);
    if (isLost(one)) report.foundLost.push(named(one));
  }
  // What Buildbase publishes now is what people read: kept too.
  for (const one of texts.values())
    if (one.from === 'buildbase' && !seen.has(one.hash)) {
      seen.add(one.hash);
      if (await hasText(bucket, one.hash)) report.kept.push(named(one));
      else await keep(one, one.text, report.alsoPublished);
    }
  return report;
}

/**
 * Whether a bucket's lock rules keep every kept text for good: an enabled
 * rule with no end (`Indefinite`) whose prefix covers `texts/`. The answer
 * of Cloudflare's GET /accounts/<id>/r2/buckets/<bucket>/lock. Wrangler
 * makes a bound bucket that's missing, with no rule, so a bucket alone
 * proves nothing: nothing is written until this holds.
 */
export function lockKeepsForever(answer: unknown): boolean {
  const result =
    typeof answer === 'object' && answer !== null && 'result' in answer
      ? (answer as { result: unknown }).result
      : null;
  const rules =
    typeof result === 'object' && result !== null && 'rules' in result
      ? (result as { rules: unknown }).rules
      : null;
  if (!Array.isArray(rules)) return false;
  return rules.some((rule: unknown) => {
    if (typeof rule !== 'object' || rule === null) return false;
    const { enabled, prefix, condition } = rule as {
      enabled?: unknown;
      prefix?: unknown;
      condition?: { type?: unknown } | null;
    };
    return (
      enabled !== false &&
      (prefix === undefined ||
        prefix === null ||
        (typeof prefix === 'string' && 'texts/'.startsWith(prefix))) &&
      condition?.type === 'Indefinite'
    );
  });
}

/** The texts a deploy can't go out without: needed, missing, not lost. */
export const blocking = (report: ArchiveReport) =>
  report.missing.filter((one) => one.needed && !one.lost);
