/*
 * What the course stores share: which rows a creator may touch, and how a
 * batch stops whole when someone else was faster (docs/COURSES.md).
 */
import type { D1Database } from '@cloudflare/workers-types';
import type { Problem } from './words.ts';

/** Whose data a store sees: one workspace's page, as siteStore. */
export interface Scope {
  workspaceId: string;
}

/**
 * A course `c` of this workspace's page (`?1`), sold by the one who sells
 * there now. The next seller of a page never sees the last one's courses,
 * nor their students.
 */
export const OWNED = `EXISTS (SELECT 1 FROM sites s
  WHERE s.id = c.site_id AND s.workspace_id = ?1 AND s.status != 'deleted'
  AND s.seller_ref = c.seller_id)`;

export type Refusal =
  /** Not there, or not theirs: the two are never told apart. */
  | 'gone'
  /** Someone saved it since this screen was drawn: read it again. */
  | 'changed'
  /** `problems` says what and where. */
  | 'bad-value';

export type Refused<Reason extends string = Refusal> = {
  ok: false;
  reason: Reason;
  problems?: Problem[];
};
export const refused = <Reason extends string>(
  reason: Reason,
  problems?: Problem[]
): Refused<Reason> => ({
  ok: false,
  reason,
  ...(problems ? { problems } : {}),
});

/** Puts the field's name in front of what a check said about it. */
export const inField = (field: string, problems: Problem[]): Problem[] =>
  problems.map(({ at, what }) => ({ at: at ? `${field}.${at}` : field, what }));

/**
 * A batch's first statement: when `condition` doesn't hold any more, it
 * raises an error and D1 undoes the whole batch (as siteStore's UNCHANGED).
 */
export const onlyIf = (db: D1Database, condition: string) =>
  db.prepare(
    `SELECT json(CASE WHEN ${condition} THEN '1' ELSE 'it changed' END)`
  );

const said = (error: unknown) => (error instanceof Error ? error.message : '');

/** Whether a batch was stopped by `onlyIf`. */
export const stoppedAsChanged = (error: unknown) =>
  /malformed JSON/i.test(said(error));

/** Whether a unique index refused a row: someone wrote the same first. */
export const stoppedAsTaken = (error: unknown) =>
  /UNIQUE constraint failed/i.test(said(error));

/** Places in the outline are steps apart, so most moves write one row. */
export const STEP = 1024;

/** A place between two others; null when there's no room left. */
export function between(
  before: number | undefined,
  after: number | undefined
): number | null {
  if (after === undefined) return (before ?? 0) + STEP;
  const low = before ?? after - 2 * STEP;
  const middle = Math.floor((low + after) / 2);
  return middle > low && middle < after ? middle : null;
}
