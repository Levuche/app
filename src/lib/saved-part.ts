// The dashboard's one way to save a shared part of a page's draft (#437).
// Each store write says whether it saved, found the part gone, or found
// that someone else saved it meanwhile ('changed'). savePart turns that
// into one answer for every action: on a save it notes who saved the part
// (draft_saves), and on 'changed' it words the refusal naming who did, from
// the same rows. Server code only; bound to an action by siteAction's
// access (src/lib/sites.ts).
import {
  changedMeanwhile,
  draftSaveStore,
  type Part,
  RECENT_MINUTES,
  teammatesNote,
} from '@/lib/draft-saves';
import type { D1PreparedStatement } from '@cloudflare/workers-types';
import { database, type SiteAccess } from '@/lib/sites';

/** What a store write answers: a value when saved. */
type Written<T> = T | 'changed' | false | null | undefined;

/**
 * What savePart answers. Not saved: `changed` names who saved the part
 * meanwhile; null `changed` means the part (or page) is gone, which each
 * action words its own way.
 */
export type PartSaved<T> =
  { ok: true; value: T } | { ok: false; changed: string | null };

/**
 * The statement that notes who saved the part, for a write that puts it in
 * its own batch, so the note costs no trip to the database of its own:
 * right after the statement that saves, and it notes only if that one
 * changed a row. `always` notes whatever changed: for a write that is a
 * save even when nothing moved.
 */
export type SaveNote = (when?: 'always') => D1PreparedStatement;

/**
 * Runs one save of `part` for the signed-in person, as `access` (getSite's
 * answer, handed on by siteAction) allows, and notes it when it saves: in
 * the write's own batch when it takes the `note`, else after it.
 */
export async function savePart<T>(
  access: Pick<SiteAccess, 'site' | 'userId' | 'who'>,
  part: Part,
  write: (note: SaveNote) => Promise<Written<T>>
): Promise<PartSaved<Exclude<T, 'changed' | false | null | undefined>>> {
  const saves = draftSaveStore(await database(), {
    workspaceId: access.site.workspaceId,
  });
  let noted = false;
  const written = await write((when) => {
    noted = true;
    return when === 'always'
      ? saves.stamps(access.site.id, [part], access.userId)[0]
      : saves.stampIfChanged(access.site.id, part, access.userId);
  });
  if (written === 'changed') {
    const last = await saves.last(access.site.id, part);
    return { ok: false, changed: changedMeanwhile(part, last, access.who) };
  }
  if (written === false || written === null || written === undefined)
    return { ok: false, changed: null };
  if (!noted) await saves.stamp(access.site.id, part, access.userId, 'person');
  return {
    ok: true,
    value: written as Exclude<T, 'changed' | false | null | undefined>,
  };
}

/**
 * The Publish screens' note when teammates changed the draft in the last
 * few minutes (#437); null when nobody else did.
 */
export async function teammatesAtWork(
  access: Pick<SiteAccess, 'site' | 'userId' | 'who'>
) {
  const now = new Date();
  const since = new Date(now.getTime() - RECENT_MINUTES * 60_000);
  const saves = await draftSaveStore(await database(), {
    workspaceId: access.site.workspaceId,
  }).since(access.site.id, since.toISOString());
  return teammatesNote(saves, access.userId, access.who, now);
}
