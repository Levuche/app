// A person's own code in the Levuche affiliate program, kept in D1
// (`affiliate_codes`, migration 0048) so their pages' badges can carry it
// (`sites.badge_ref`) and the app can show their link without asking
// Buildbase on every screen. The code only ever comes from Buildbase's
// answer to the person's own session on the server (src/lib/my-affiliate.ts),
// never from a browser. Plain functions and SQL, no Buildbase client, so the
// tests load them in node. Not site data: keyed by the Buildbase user id, as
// agent revocations are (app-data skill, "Rules for queries").
import type { D1Database } from '@cloudflare/workers-types';
import { refCode } from './sharing.ts';

/** How long a kept answer counts before Home asks Buildbase again. */
export const FRESH_FOR_MS = 6 * 60 * 60 * 1000;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * The person's code in the app's program from Buildbase's answer to
 * `GET /me/affiliates` (their own rows), or null when they haven't joined
 * it or aren't active in it (waiting for approval, paused, banned): a code
 * that earns nothing isn't put on a page.
 */
export function codeFromAffiliates(
  answer: unknown,
  programId: string
): string | null {
  const docs =
    isRecord(answer) && Array.isArray(answer.docs) ? answer.docs : [];
  for (const row of docs)
    if (
      isRecord(row) &&
      row.programId === programId &&
      row.status === 'active'
    ) {
      const code = typeof row.code === 'string' ? refCode(row.code) : null;
      if (code) return code;
    }
  return null;
}

/** What D1 keeps for one person. */
export interface KeptCode {
  /** Their code, or null for none. */
  code: string | null;
  /** When Buildbase was last asked (ISO). */
  readAt: string;
}

/** What D1 keeps for this person, or null when they were never asked about. */
export async function keptCode(
  db: D1Database,
  userId: string
): Promise<KeptCode | null> {
  return (
    (await db
      .prepare(
        'SELECT code, read_at AS readAt FROM affiliate_codes WHERE user_id = ?1'
      )
      .bind(userId)
      .first<KeptCode>()) ?? null
  );
}

/** Whether a kept answer is still fresh enough to show without asking again. */
export const isFresh = (kept: KeptCode | null, now = Date.now()) =>
  kept !== null && now - Date.parse(kept.readAt) < FRESH_FOR_MS;

/**
 * Keeps Buildbase's answer for this person. Answers whether the code
 * differs from what was kept before (a first answer counts as a change), so
 * the caller copies it onto their pages only when it has to.
 */
export async function keepCode(
  db: D1Database,
  userId: string,
  code: string | null
): Promise<boolean> {
  const before = await keptCode(db, userId);
  await db
    .prepare(
      `INSERT INTO affiliate_codes (user_id, code, read_at)
       VALUES (?1, ?2, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
       ON CONFLICT (user_id) DO UPDATE SET code = ?2,
         read_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`
    )
    .bind(userId, code)
    .run();
  return before === null || before.code !== code;
}
