/*
 * Deleting form answers by age (#663). Answers stay until someone deletes
 * them; a page's owner or an admin can choose on the Answers tab to have
 * them deleted after some days (`sites.answers_keep_days`, migration 0093).
 * The sites Worker's nightly job then deletes older ones, for good.
 *
 * Off unless chosen, one choice for the whole page, and only this list of
 * lengths: the database refuses any other. Plain functions with the database
 * passed in, for both Workers and tests.
 */
import type { D1Database } from '@cloudflare/workers-types';

/** The lengths offered, in days; the words name them everywhere. */
export const KEEP_WORDS = {
  30: '30 days',
  90: '90 days',
  180: '6 months',
  365: '1 year',
  730: '2 years',
} as const;
export type KeepDays = keyof typeof KEEP_WORDS;
export const KEEP_CHOICES = Object.keys(KEEP_WORDS).map(Number) as KeepDays[];

/** What a form sends: a length offered, null for never, else undefined. */
export function keepFrom(value: unknown): KeepDays | null | undefined {
  if (value === 'never') return null;
  return KEEP_CHOICES.find((days) => String(days) === value);
}

/** The moment before which answers go, for a length. */
const cutoff = (days: number, now: Date) =>
  new Date(now.getTime() - days * 86_400_000).toISOString();

/** How long a page keeps its answers, or null while it keeps them all. */
export async function answersKept(
  db: D1Database,
  siteId: string
): Promise<KeepDays | null> {
  const row = await db
    .prepare('SELECT answers_keep_days AS days FROM sites WHERE id = ?1')
    .bind(siteId)
    .first<{ days: KeepDays | null }>();
  return row?.days ?? null;
}

/** How many of a page's answers are older than a length already. */
export async function answersOlder(
  db: D1Database,
  siteId: string,
  days: KeepDays,
  now = new Date()
): Promise<number> {
  const row = await db
    .prepare(
      'SELECT COUNT(*) AS n FROM form_answers WHERE site_id = ?1 AND created_at < ?2'
    )
    .bind(siteId, cutoff(days, now))
    .first<{ n: number }>();
  return row?.n ?? 0;
}

/** Saves how long a page keeps its answers. Deletes nothing itself. */
export async function keepAnswers(
  db: D1Database,
  siteId: string,
  days: KeepDays | null
): Promise<void> {
  await db
    .prepare('UPDATE sites SET answers_keep_days = ?2 WHERE id = ?1')
    .bind(siteId, days)
    .run();
}

/** Answers one statement deletes, and the most statements in a night. */
const AT_ONCE = 1000;
const ROUNDS = 20;

/**
 * The nightly job: deletes answers older than their page keeps them. Pages
 * that chose nothing are never read. What's left after a busy night goes the
 * next one.
 */
export async function clearOldAnswers(
  db: D1Database,
  now = new Date(),
  { atOnce = AT_ONCE, rounds = ROUNDS } = {}
): Promise<{ deleted: number }> {
  let deleted = 0;
  for (let round = 0; round < rounds; round += 1) {
    const { meta } = await db
      .prepare(
        `DELETE FROM form_answers WHERE id IN (
           SELECT a.id FROM sites s JOIN form_answers a ON a.site_id = s.id
           WHERE s.answers_keep_days IS NOT NULL
             AND a.created_at < strftime('%Y-%m-%dT%H:%M:%fZ', ?1,
               '-' || s.answers_keep_days || ' days')
           LIMIT ?2)`
      )
      .bind(now.toISOString(), atOnce)
      .run();
    const gone = meta.changes ?? 0;
    deleted += gone;
    if (gone < atOnce) break;
  }
  return { deleted };
}
