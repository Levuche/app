/*
 * A creator's bookings in their own calendar app (#372): a private address
 * that answers an iCalendar file. Whoever has the address reads it with no
 * account, so it holds only when, what and the buyer's first name: no email,
 * no last name, no order and no link to join. A new address ends the old one.
 *
 * Bookings are read from Buildbase each time with the org key and never kept.
 * Its list has no filter by seller, so it's asked item by item, only for
 * calls this page has put on sale, and each answer's seller is checked too.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { isPreviewCode, newPreviewCode } from '../preview-link.ts';
import { CREATOR_SELLING_WORDS } from '../selling-copy.ts';
import { CALL_TYPE } from './calls.ts';

/** Whether a code could be a feed's, before any read. */
export const isFeedCode = isPreviewCode;

/** Where a calendar app reads the bookings. */
export const feedAddress = (app: string, code: string) =>
  `${app.replace(/\/+$/, '')}/api/calendar/${code}/bookings.ics`;

/** A page's bookings' address, while it works. */
export interface BookingFeed {
  code: string;
  madeAt: string;
}

/** The page's own address; every write is held to its workspace. */
export function bookingFeedStore(db: D1Database, workspaceId: string) {
  const end = (siteId: string, at: string) =>
    db
      .prepare(
        `UPDATE booking_feeds SET ended_at = ?3
         WHERE site_id = ?1 AND ended_at IS NULL
         AND EXISTS (SELECT 1 FROM sites WHERE id = ?1 AND workspace_id = ?2)`
      )
      .bind(siteId, workspaceId, at);
  return {
    async current(siteId: string): Promise<BookingFeed | null> {
      return db
        .prepare(
          `SELECT f.code, f.made_at AS madeAt FROM booking_feeds f
           JOIN sites s ON s.id = f.site_id
           WHERE f.site_id = ?1 AND s.workspace_id = ?2
           AND f.workspace_id = ?2 AND f.ended_at IS NULL`
        )
        .bind(siteId, workspaceId)
        .first<BookingFeed>();
    },
    /** A new address, ending the one before; null for another's page. */
    async make(
      siteId: string,
      by: string,
      now = new Date()
    ): Promise<BookingFeed | null> {
      const code = newPreviewCode();
      const madeAt = now.toISOString();
      const [, made] = await db.batch([
        end(siteId, madeAt),
        db
          .prepare(
            `INSERT INTO booking_feeds
             (code, site_id, workspace_id, made_by, made_at)
             SELECT ?3, id, workspace_id, ?4, ?5 FROM sites
             WHERE id = ?1 AND workspace_id = ?2`
          )
          .bind(siteId, workspaceId, code, by, madeAt),
      ]);
      return made.meta.changes > 0 ? { code, madeAt } : null;
    },
    async end(siteId: string, now = new Date()): Promise<void> {
      await end(siteId, now.toISOString()).run();
    },
  };
}

/** What a feed's code opens: the seller and their calls, or that it ended. */
export async function feedByCode(
  db: D1Database,
  code: string
): Promise<
  | { kind: 'open'; workspaceId: string; name: string; itemIds: string[] }
  | { kind: 'ended' }
  | null
> {
  if (!isFeedCode(code)) return null;
  const row = await db
    .prepare(
      `SELECT s.id, s.workspace_id AS workspaceId, h.handle AS name,
       (f.ended_at IS NULL AND f.workspace_id = s.workspace_id
        AND s.status != 'deleted') AS open
       FROM booking_feeds f JOIN sites s ON s.id = f.site_id
       LEFT JOIN handles h ON h.site_id = s.id AND h.kind = 'site'
       WHERE f.code = ?1`
    )
    .bind(code)
    .first<{
      id: string;
      workspaceId: string;
      name: string | null;
      open: number;
    }>();
  if (!row) return null;
  if (!row.open) return { kind: 'ended' };
  const { results } = await db
    .prepare(
      `SELECT item_id AS itemId FROM sale_confirmations
       WHERE site_id = ?1 AND type_key = ?2
       GROUP BY item_id ORDER BY MAX(confirmed_at) DESC LIMIT ${ITEMS_MAX}`
    )
    .bind(row.id, CALL_TYPE)
    .all<{ itemId: string }>();
  return {
    kind: 'open',
    workspaceId: row.workspaceId,
    name: row.name ?? '',
    itemIds: results.map((one) => one.itemId),
  };
}

/** The most of a page's calls one read covers, and pages of 100 for each. */
const ITEMS_MAX = 20;
const PAGES_MAX = 3;
/** How far back bookings stay in the calendar. */
const DAYS_BACK = 30;

/** One booking as the calendar shows it. */
export interface FeedBooking {
  id: string;
  title: string;
  /** The buyer's first name; empty when none was given. */
  firstName: string;
  start: string;
  end: string;
  updatedAt: string;
  moves: number;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const moment = (value: unknown) => {
  const at = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(at) ? new Date(at).toISOString() : null;
};

/**
 * A page of Buildbase's bookings as the feed needs them: only confirmed
 * ones of this seller. Null when the answer isn't one.
 */
export function readFeedBookings(
  body: unknown,
  workspaceId: string
): { bookings: FeedBooking[]; more: boolean } | null {
  if (!isRecord(body) || !Array.isArray(body.docs)) return null;
  return {
    more: body.hasNextPage === true,
    bookings: body.docs.flatMap((one): FeedBooking[] => {
      if (!isRecord(one) || typeof one._id !== 'string') return [];
      const seller = isRecord(one.seller) ? one.seller : {};
      const subject = isRecord(seller.subject) ? seller.subject : {};
      const start = moment(one.start);
      const end = moment(one.end);
      if (
        one.status !== 'confirmed' ||
        subject.type !== 'workspace' ||
        subject.id !== workspaceId ||
        !start ||
        !end
      )
        return [];
      const buyer = isRecord(one.buyer) ? one.buyer : {};
      const name = typeof buyer.name === 'string' ? buyer.name.trim() : '';
      return [
        {
          id: one._id,
          title: typeof one.itemTitle === 'string' ? one.itemTitle.trim() : '',
          // An email typed as a name never goes in the feed.
          firstName: name.includes('@')
            ? ''
            : (name.split(/\s+/)[0] ?? '').slice(0, 40),
          start,
          end,
          updatedAt: moment(one.updatedAt) ?? start,
          moves:
            typeof one.rescheduled === 'number' && one.rescheduled > 0
              ? Math.floor(one.rescheduled)
              : 0,
        },
      ];
    }),
  };
}

/** Every booking of a page's calls from 30 days back on; throws when unread. */
export async function readFeed(
  config: { serverUrl: string; token: string },
  open: { workspaceId: string; itemIds: readonly string[] },
  now = Date.now(),
  fetchFn: typeof fetch = fetch
): Promise<FeedBooking[]> {
  const from = new Date(now - DAYS_BACK * 86_400_000).toISOString();
  const read = async (itemId: string) => {
    const found: FeedBooking[] = [];
    for (let page = 1; page <= PAGES_MAX; page++) {
      const query = new URLSearchParams({
        itemId,
        from,
        status: 'confirmed',
        sort: 'start',
        limit: '100',
        page: String(page),
      });
      const answer = await fetchFn(
        `${config.serverUrl}/api/v1/server/commerce/bookings?${query}`,
        {
          headers: {
            authorization: `Bearer ${config.token}`,
            accept: 'application/json',
          },
          signal: AbortSignal.timeout(8000),
        }
      );
      const read = answer.ok
        ? readFeedBookings(await answer.json(), open.workspaceId)
        : null;
      if (!read) throw new Error(`Buildbase bookings (${answer.status})`);
      found.push(...read.bookings);
      if (!read.more) break;
    }
    return found;
  };
  const all = await Promise.all(open.itemIds.map(read));
  return all.flat().sort((a, b) => (a.start < b.start ? -1 : 1));
}

/** iCalendar text: its own marks escaped, and no line break of its own. */
const escaped = (text: string) =>
  text
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ')
    .replace(/([\\;,])/g, '\\$1')
    .replace(/\r?\n|\r/g, '\\n');

/** A line of at most 75 bytes, carried on with a space (RFC 5545 3.1). */
function folded(line: string): string {
  const size = (text: string) => new TextEncoder().encode(text).length;
  const parts: string[] = [];
  let part = '';
  for (const letter of line) {
    if (size(part + letter) > (parts.length ? 74 : 75)) {
      parts.push(part);
      part = '';
    }
    part += letter;
  }
  return [...parts, part].join('\r\n ');
}

const stamp = (iso: string) => iso.replace(/[-:]|\.\d{3}/g, '');

/** The bookings as an iCalendar file. */
export function feedIcs(name: string, bookings: readonly FeedBooking[]) {
  const words = CREATOR_SELLING_WORDS.bookings.feed;
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Levuche//Bookings//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escaped(words.calendar(name))}`,
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
    ...bookings.flatMap((one) => [
      'BEGIN:VEVENT',
      `UID:${escaped(one.id)}@levuche.com`,
      `DTSTAMP:${stamp(one.updatedAt)}`,
      `DTSTART:${stamp(one.start)}`,
      `DTEND:${stamp(one.end)}`,
      `SEQUENCE:${one.moves}`,
      `SUMMARY:${escaped(words.event(one.title, one.firstName))}`,
      'STATUS:CONFIRMED',
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
    '',
  ]
    .map(folded)
    .join('\r\n');
}
