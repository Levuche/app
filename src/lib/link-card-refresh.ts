/*
 * The link-card refresh (#5): the sites Worker's nightly job reads each link
 * card in a draft again about once a week, and brings in what its page says
 * now. Only the draft changes: the live page follows when the creator
 * publishes (owner, 15 Dec 2026). Nobody is asked or told; the section
 * shows as changed in the draft, and What changed on Publish lists it.
 *
 * What a creator made their own stays theirs. For each of the card's
 * title, line, picture and icon, link_card_reads (migrations/0047) keeps
 * what the page last gave and what the card held from it. A field is
 * brought up to date only while the card still holds what came from the
 * page; one the creator typed, picked or cleared is left alone for good,
 * until it matches the page again. A card read for the first time counts a
 * title or line as the page's when it is the page's word for word, and a
 * picture or icon when its bytes are the page's picture's, read back from
 * the site's own pictures.
 *
 * A section saved in the last QUIET_HOURS is left for another night, as
 * someone may be working on it, and the save is refused anyway if anyone
 * saves it meanwhile (the same updated_at check as every other save). A
 * save it makes is noted in draft_saves as the refresh's, so a refused
 * save says who changed the section. New pictures are kept like any other
 * (keepPicture: same checks and storage limit), and the old ones go with
 * sweepFiles once nothing uses them.
 *
 * Plain functions with the database, the bucket and `fetch` passed in, so
 * they run in the Worker and in tests.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { NEXT_UPDATED_AT } from './db.ts';
import { PART, REFRESH_USER } from './draft-saves.ts';
import {
  type FileBucket,
  fileKey,
  fileUrl,
  isFileId,
  keepPicture,
} from './files.ts';
import { readLinkCard } from './link-card-details.ts';
import { canFetchLink, fetchLinkPicture } from './link-details.ts';
import {
  MAX_PICTURE_BYTES,
  readPicture,
  stripPictureData,
} from './pictures.ts';

/** How often a card is read: once a week is plenty for a page's title. */
export const REFRESH_DAYS = 7;
/**
 * Cards read in one night, the longest waiting first: about 700 a week.
 * Each costs up to about six database and bucket calls besides its page,
 * within a Worker run's limit of 1,000 (the refresh has its own Cron
 * Trigger, sites/src/worker.ts). Raise it, or run it more often, once
 * pages hold more link cards than that.
 */
export const NIGHTLY_LIMIT = 100;
/** Cards read at once. Each page has its own few seconds (FETCH_MS). */
export const AT_ONCE = 6;
/** A section saved this recently is left for another night. */
export const QUIET_HOURS = 2;

/** The card's fields the refresh may change. */
const TEXT_FIELDS = ['title', 'detail'] as const;
const PICTURE_FIELDS = ['image', 'favicon'] as const;
type Field = (typeof TEXT_FIELDS)[number] | (typeof PICTURE_FIELDS)[number];

/**
 * One field's memory: what the page last gave (a text, or a picture's
 * address on the other site), the card's value that came from it (absent
 * when the card holds something of the creator's), and for a picture the
 * card's value when last looked at, so its bytes are compared only once.
 */
export interface FieldState {
  page?: string;
  card?: string;
  seen?: string;
}
export type ReadState = Partial<Record<Field, FieldState>>;

/** A link card that is due, as read from the database. */
export interface DueCard {
  blockId: string;
  siteId: string;
  props: Record<string, unknown>;
  updatedAt: string;
  /** The link it was last read at, and what was kept; null on a first read. */
  readHref: string | null;
  state: ReadState;
  misses: number;
}

/** How one card's read went. */
export type CardOutcome =
  'updated' | 'same' | 'unread' | 'no-link' | 'saved-meanwhile';

/** What a night did, for its log line. */
export type RefreshCounts = Record<CardOutcome, number> & { read: number };

const iso = (time: number) => new Date(time).toISOString();

const text = (value: unknown) =>
  typeof value === 'string' ? value.trim() : '';

/** A JSON object from the database, or an empty one. */
function parsed(json: string | null): Record<string, unknown> {
  if (!json) return {};
  try {
    const value: unknown = JSON.parse(json);
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/**
 * The link cards due tonight, at most `limit`, never read first and then
 * the longest since their last read: in a draft of a site that isn't
 * deleted or paused, on a page not set to go at the next publish, and not
 * saved in the last QUIET_HOURS.
 */
export async function dueLinkCards(
  db: D1Database,
  { now = Date.now(), limit = NIGHTLY_LIMIT } = {}
): Promise<DueCard[]> {
  const { results } = await db
    .prepare(
      `SELECT b.id AS blockId, p.site_id AS siteId, b.props AS props,
         b.updated_at AS updatedAt, r.href AS readHref, r.state AS state,
         coalesce(r.misses, 0) AS misses
       FROM blocks b
       JOIN pages p ON p.id = b.page_id
       JOIN sites s ON s.id = p.site_id
       LEFT JOIN link_card_reads r ON r.block_id = b.id
       WHERE b.type = 'link-card' AND p.removed = 0
         AND s.status NOT IN ('deleted', 'paused')
         AND b.updated_at < ?1
         AND (r.read_at IS NULL OR r.read_at < ?2)
       ORDER BY r.read_at IS NOT NULL, r.read_at
       LIMIT ?3`
    )
    .bind(
      iso(now - QUIET_HOURS * 3_600_000),
      iso(now - REFRESH_DAYS * 86_400_000),
      limit
    )
    .all<{
      blockId: string;
      siteId: string;
      props: string;
      updatedAt: string;
      readHref: string | null;
      state: string | null;
      misses: number;
    }>();
  return results.map((row) => ({
    ...row,
    props: parsed(row.props),
    state: parsed(row.state) as ReadState,
  }));
}

/** The id of a picture kept in the site's own pictures at `address`. */
function keptFileId(address: string, appUrl: string): string | null {
  const prefix = fileUrl(appUrl, '');
  if (!address.startsWith(prefix)) return null;
  const id = address.slice(prefix.length);
  return isFileId(id) ? id : null;
}

async function digest(bytes: Uint8Array): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  return [...new Uint8Array(hash)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function bytesOf(stream: ReadableStream): Promise<Uint8Array> {
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

interface Context {
  db: D1Database;
  bucket: FileBucket;
  appUrl: string;
  fetch?: typeof fetch;
}

/** A picture at `source`, as keepPicture would keep it: cleaned bytes. */
async function cleanPicture(source: string, fetch?: typeof globalThis.fetch) {
  const bytes = await fetchLinkPicture(source, MAX_PICTURE_BYTES, { fetch });
  if (!bytes) return null;
  const info = readPicture(bytes);
  return info ? stripPictureData(bytes, info.type) : null;
}

/**
 * Whether the card's picture at `address` (one of the site's own) holds the
 * same bytes as the picture at `source` on the other site.
 */
async function samePicture(
  context: Context,
  siteId: string,
  address: string,
  source: string
): Promise<boolean> {
  const id = keptFileId(address, context.appUrl);
  if (!id) return false;
  const row = await context.db
    .prepare('SELECT 1 AS found FROM files WHERE id = ?1 AND site_id = ?2')
    .bind(id, siteId)
    .first<{ found: number }>();
  if (!row) return false;
  const [kept, page] = await Promise.all([
    context.bucket.get(fileKey(id)),
    cleanPicture(source, context.fetch),
  ]);
  if (!kept || !page) {
    await kept?.body.cancel().catch(() => {});
    return false;
  }
  const keptBytes = await bytesOf(kept.body);
  return (await digest(keptBytes)) === (await digest(page));
}

/** Keeps the picture at `source` for the site; its address, or null. */
async function keep(
  context: Context,
  siteId: string,
  source: string
): Promise<string | null> {
  const bytes = await fetchLinkPicture(source, MAX_PICTURE_BYTES, {
    fetch: context.fetch,
  });
  if (!bytes) return null;
  const kept = await keepPicture(context.db, context.bucket, {
    siteId,
    by: REFRESH_USER,
    bytes,
  });
  return 'file' in kept ? fileUrl(context.appUrl, kept.file.id) : null;
}

/**
 * A title or line brought up to date: changed only while the card holds
 * what the page last gave, or on a first read what the page gives now.
 */
export function refreshText(
  current: string,
  state: FieldState | undefined,
  page: string | undefined
): { value: string; state: FieldState } {
  const fromPage =
    current !== '' &&
    ((state?.card !== undefined && current === state.card) || current === page);
  if (!fromPage) return { value: current, state: page ? { page } : {} };
  const value = page || current;
  return { value, state: { page: page ?? state?.page, card: value } };
}

/** Reads one card's page and brings its draft up to date. */
export async function refreshCard(
  context: Context,
  card: DueCard,
  now = Date.now()
): Promise<CardOutcome> {
  const href = text(card.props.href);
  const record = (state: ReadState, misses: number) =>
    context.db
      .prepare(
        `INSERT INTO link_card_reads (block_id, site_id, href, state, read_at, misses)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT (block_id) DO UPDATE SET href = excluded.href,
           state = excluded.state, read_at = excluded.read_at,
           misses = excluded.misses`
      )
      .bind(
        card.blockId,
        card.siteId,
        (href || '-').slice(0, 2048),
        JSON.stringify(state),
        iso(now),
        misses
      );

  if (!href || !canFetchLink(href)) {
    await record({}, 0).run();
    return 'no-link';
  }
  // A card whose link changed starts again: nothing is known of its page.
  const state: ReadState = card.readHref === href ? card.state : {};
  const read = await readLinkCard(href, { fetch: context.fetch });
  if (!read) {
    await record(state, card.misses + 1).run();
    return 'unread';
  }

  const next: Record<string, unknown> = { ...card.props };
  const after: ReadState = {};
  for (const field of TEXT_FIELDS) {
    const done = refreshText(
      text(card.props[field]),
      state[field],
      read[field]
    );
    if (done.value !== text(card.props[field])) next[field] = done.value;
    after[field] = done.state;
  }

  const sources = { image: read.image, favicon: read.icon };
  for (const field of PICTURE_FIELDS) {
    const current = text(card.props[field]);
    const was = state[field];
    const source = sources[field];
    let fromPage = was?.card !== undefined && current === was.card;
    let page = was?.page;
    // Looked at once per value the card holds: is it the page's picture?
    if (!fromPage && current && current !== was?.seen && source) {
      fromPage = await samePicture(context, card.siteId, current, source);
      if (fromPage) page = source;
    }
    if (!fromPage) {
      after[field] = { ...(source ? { page: source } : {}), seen: current };
      continue;
    }
    if (source && source !== page) {
      const kept = await keep(context, card.siteId, source);
      if (kept) {
        next[field] = kept;
        if (field === 'image') {
          if (read.imageAlt) next.imageAlt = read.imageAlt;
          else delete next.imageAlt;
        }
        after[field] = { page: source, card: kept, seen: kept };
        continue;
      }
    }
    after[field] = { page, card: current, seen: current };
  }

  const changed = Object.keys({ ...card.props, ...next }).some(
    (name) => card.props[name] !== next[name]
  );
  if (!changed) {
    await record(after, 0).run();
    return 'same';
  }
  // The same check as every save: only if nobody saved it since it was read.
  const saved = await context.db
    .prepare(
      `UPDATE blocks SET props = ?2, updated_at = ${NEXT_UPDATED_AT}
       WHERE id = ?1 AND updated_at = ?3 AND type = 'link-card'
       RETURNING updated_at AS updatedAt`
    )
    .bind(card.blockId, JSON.stringify(next), card.updatedAt)
    .first<{ updatedAt: string }>();
  if (!saved) return 'saved-meanwhile';
  await context.db.batch([
    record(after, 0),
    context.db
      .prepare(
        `INSERT INTO draft_saves (site_id, what, user_id, via)
         VALUES (?1, ?2, ?3, 'refresh')
         ON CONFLICT (site_id, what) DO UPDATE SET user_id = excluded.user_id,
           via = excluded.via, saved_at = excluded.saved_at`
      )
      .bind(card.siteId, PART.block(card.blockId).what, REFRESH_USER),
  ]);
  return 'updated';
}

/**
 * One night's refresh: the due cards, AT_ONCE at a time. A card that
 * fails in any way is counted as unread and tried again next week.
 */
export async function runLinkCardRefresh(
  context: Context,
  { now = Date.now(), limit = NIGHTLY_LIMIT } = {}
): Promise<RefreshCounts> {
  const cards = await dueLinkCards(context.db, { now, limit });
  const counts: RefreshCounts = {
    read: cards.length,
    updated: 0,
    same: 0,
    unread: 0,
    'no-link': 0,
    'saved-meanwhile': 0,
  };
  let next = 0;
  const worker = async () => {
    while (next < cards.length) {
      const card = cards[next++];
      const outcome = await refreshCard(context, card, now).catch(async () => {
        // Noted as read, so a card that always fails waits its week too.
        await context.db
          .prepare(
            `INSERT INTO link_card_reads (block_id, site_id, href, state, read_at, misses)
               VALUES (?1, ?2, '-', '{}', ?3, 1)
               ON CONFLICT (block_id) DO UPDATE SET read_at = excluded.read_at,
                 misses = link_card_reads.misses + 1`
          )
          .bind(card.blockId, card.siteId, iso(now))
          .run()
          .catch(() => {});
        return 'unread' as const;
      });
      counts[outcome] += 1;
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  return counts;
}
