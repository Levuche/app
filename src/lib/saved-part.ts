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
 * Runs one save of `part` for the signed-in person, as `access` (getSite's
 * answer, handed on by siteAction) allows, and notes it when it saves.
 */
export async function savePart<T>(
  access: Pick<SiteAccess, 'site' | 'userId' | 'who'>,
  part: Part,
  write: () => Promise<Written<T>>
): Promise<PartSaved<Exclude<T, 'changed' | false | null | undefined>>> {
  const written = await write();
  const saves = draftSaveStore(await database(), {
    workspaceId: access.site.workspaceId,
  });
  if (written === 'changed') {
    const last = await saves.last(access.site.id, part);
    return { ok: false, changed: changedMeanwhile(part, last, access.who) };
  }
  if (written === false || written === null || written === undefined)
    return { ok: false, changed: null };
  await saves.stamp(access.site.id, part, access.userId, 'person');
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
