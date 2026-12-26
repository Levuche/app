/*
 * A page owner's own affiliate programs (app#1018): the links fans join
 * them with, and which page each program is for. The programs live in
 * Buildbase, owned by the page's workspace. Plain functions and SQL, no
 * Buildbase client, so node's test runner loads them; the reads are in
 * selling/affiliates/actions.ts.
 */
import type { D1Database } from '@cloudflare/workers-types';

const PROGRAM_ID = /^[a-f0-9]{24}$/;

export const isProgramId = (value: unknown): value is string =>
  typeof value === 'string' && PROGRAM_ID.test(value);

/** Where a fan joins a program, in the app. */
export const joinProgramPath = (programId: string) =>
  `/affiliates/join/${programId}`;

/** A program as its link to join needs it. */
export interface OwnerProgram {
  id: string;
  name: string;
  /** Off: nobody can join right now. */
  active: boolean;
  /** Anyone may join or ask to, so the page's own `/affiliates` shows it. */
  open: boolean;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The programs in Buildbase's list for a workspace; bad rows left out. */
export function ownerProgramsFrom(answer: unknown): OwnerProgram[] {
  const docs =
    isRecord(answer) && Array.isArray(answer.docs) ? answer.docs : [];
  return docs.flatMap((row): OwnerProgram[] =>
    isRecord(row) &&
    isProgramId(row._id) &&
    isRecord(row.owner) &&
    row.owner.type === 'seller'
      ? [
          {
            id: row._id,
            name: typeof row.name === 'string' ? row.name : '',
            active: row.active === true,
            open: row.active === true && row.join !== 'invite',
          },
        ]
      : []
  );
}

/**
 * Whether a fan has added PayPal to be paid at: all an owner needs to know,
 * as Levuche pays fans. Reads both shapes of Buildbase's answer, the newer
 * `{ set, method }` and the older one.
 */
export function payPalAdded(destination: unknown): boolean {
  if (!isRecord(destination)) return false;
  const { set, method, paypalEmail } = destination;
  if (set !== undefined)
    return set === true && (!method || method === 'paypal');
  return typeof paypalEmail === 'string' && paypalEmail.trim() !== '';
}

/**
 * Keeps which page these programs are for and which are open, as Buildbase
 * just listed them all for the page. One it no longer lists was deleted, so
 * it counts as closed: the page's footer stops linking to it.
 */
export async function keepOwnerPrograms(
  db: D1Database,
  siteId: string,
  programs: readonly OwnerProgram[]
): Promise<void> {
  await db.batch([
    db
      .prepare(
        'UPDATE owner_programs SET is_open = 0 WHERE site_id = ?1 AND is_open = 1'
      )
      .bind(siteId),
    ...programs.map((program) =>
      db
        .prepare(
          `INSERT INTO owner_programs (program_id, site_id, is_open)
           VALUES (?1, ?2, ?3)
           ON CONFLICT (program_id) DO UPDATE SET site_id = ?2, is_open = ?3,
             seen_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`
        )
        .bind(program.id, siteId, program.open ? 1 : 0)
    ),
  ]);
}

/** The open programs of one page, as last listed, newest first; at most 5. */
export async function openProgramsOf(
  db: Pick<D1Database, 'prepare'>,
  siteId: string
): Promise<string[]> {
  const { results } = await db
    .prepare(
      `SELECT program_id AS id FROM owner_programs
       WHERE site_id = ?1 AND is_open = 1 ORDER BY program_id DESC LIMIT 5`
    )
    .bind(siteId)
    .all<{ id: string }>();
  return results.map(({ id }) => id);
}

/**
 * Every program of a page, open or closed: a fan of one the owner closed
 * still sees what they earned (#381).
 */
export async function programsOf(
  db: Pick<D1Database, 'prepare'>,
  siteId: string
): Promise<string[]> {
  const { results } = await db
    .prepare(
      `SELECT program_id AS id FROM owner_programs
       WHERE site_id = ?1 ORDER BY program_id DESC LIMIT 5`
    )
    .bind(siteId)
    .all<{ id: string }>();
  return results.map(({ id }) => id);
}

/** The page a program is for, as someone in the program sees it. */
export interface ProgramPage {
  handle: string;
  /** Anyone can open it now. */
  live: boolean;
}

/**
 * The page each program is for, by program id, live or not: a fan still
 * sees what they earned on one that went offline. Nothing for a page that
 * was deleted or a program nobody shared yet.
 */
export async function pagesOfPrograms(
  db: D1Database,
  programIds: readonly string[]
): Promise<Map<string, ProgramPage>> {
  const ids = [...new Set(programIds.filter(isProgramId))].slice(0, 50);
  if (!ids.length) return new Map();
  const { results } = await db
    .prepare(
      `SELECT p.program_id AS id, h.handle, s.status = 'live' AS live
       FROM owner_programs p
       JOIN sites s ON s.id = p.site_id AND s.status != 'deleted'
       JOIN handles h ON h.site_id = s.id AND h.kind = 'site'
       WHERE p.program_id IN (${ids.map((_, at) => `?${at + 1}`).join(', ')})`
    )
    .bind(...ids)
    .all<{ id: string; handle: string; live: number }>();
  return new Map(
    results.map(({ id, handle, live }) => [id, { handle, live: live === 1 }])
  );
}

/**
 * The live page a program is for, with the version visitors see, so its
 * page to join looks like it. Null for one nobody shared yet, or whose
 * page is offline, paused or deleted.
 */
export async function livePageOfProgram(
  db: D1Database,
  programId: string
): Promise<{ handle: string; snapshot: string } | null> {
  if (!isProgramId(programId)) return null;
  return db
    .prepare(
      `SELECT h.handle, v.snapshot
       FROM owner_programs p
       JOIN sites s ON s.id = p.site_id AND s.status = 'live'
       JOIN handles h ON h.site_id = s.id AND h.kind = 'site'
       JOIN versions v ON v.site_id = s.id AND v.number = s.live_version
       WHERE p.program_id = ?1`
    )
    .bind(programId)
    .first<{ handle: string; snapshot: string }>();
}

/** A creator's page a fan shares through its owner's program. */
export interface SharedPage {
  programId: string;
  handle: string;
  /**
   * What keeps it from earning now: the owner hasn't said yes yet or paused
   * them, or the page isn't live. Null when nothing does.
   */
  held: 'waiting' | 'paused' | 'offline' | null;
}

/**
 * The pages in a person's own affiliate rows (`GET /me/affiliates`), all
 * but those the owner removed them from: what they earned is there even
 * while they're paused or the page is offline. Levuche's own program has
 * no page, so it's never here.
 */
export function sharedPagesFrom(
  answer: unknown,
  pages: ReadonlyMap<string, ProgramPage>
): SharedPage[] {
  const docs =
    isRecord(answer) && Array.isArray(answer.docs) ? answer.docs : [];
  return docs.flatMap((row): SharedPage[] => {
    if (!isRecord(row) || !isProgramId(row.programId)) return [];
    const page = pages.get(row.programId);
    const { status } = row;
    if (
      !page ||
      (status !== 'active' && status !== 'pending' && status !== 'paused')
    )
      return [];
    return [
      {
        programId: row.programId,
        handle: page.handle,
        held:
          status === 'pending'
            ? 'waiting'
            : status === 'paused'
              ? 'paused'
              : page.live
                ? null
                : 'offline',
      },
    ];
  });
}
