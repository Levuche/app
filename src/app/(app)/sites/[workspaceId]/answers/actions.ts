'use server';

import { revalidatePath } from 'next/cache';
import {
  answersOlder,
  keepAnswers,
  keepFrom,
  KEEP_WORDS,
  type KeepDays,
} from '@/lib/answers-keep';
import { deleteFormAnswers } from '@/lib/forms';
import { fromForm, refusedAsMessage } from '@/lib/site-action';
import { database, siteAction } from '@/lib/sites';

export type DeleteAnswersState =
  | { ok: true; message: string; deleted: string[] }
  | { ok: false; message: string }
  | null;

/**
 * Deletes the answers ticked on the Answers tab (form field `id`, up to a
 * page's worth). Answers are the page's audience, so deleting them is
 * app:audience:manage, the owner and admins (docs/ROLES.md); anyone else
 * is told who can, in WHO_CAN's words. Only this page's answers go.
 */
export const deleteAnswers = siteAction(
  'manageAudience',
  // Sends nothing to anyone, so a guest may too (#1276).
  { workspace: fromForm, refused: refusedAsMessage, guest: 'may' },
  async (
    { site },
    _: DeleteAnswersState,
    form: FormData
  ): Promise<DeleteAnswersState> => {
    const ids = form.getAll('id').map(String);
    if (!ids.length)
      return { ok: false, message: 'Tick the answers to delete.' };
    const gone = await deleteFormAnswers(await database(), site.id, ids);
    revalidatePath(`/sites/${site.workspaceId}/answers`);
    return gone
      ? {
          ok: true,
          message:
            gone === 1 ? 'Deleted 1 answer.' : `Deleted ${gone} answers.`,
          deleted: ids,
        }
      : { ok: false, message: 'Those answers were already deleted.' };
  }
);

export type KeepAnswersState =
  | { ok: true; message: string }
  | { ok: false; message: string }
  /** Some answers are old enough to go: asked once more before saving. */
  | { ok: false; ask: { days: KeepDays; older: number } }
  | null;

/**
 * Saves how long the page keeps its answers (#663; form field `keep`, a
 * number of days or `never`). It deletes answers later, so it needs what
 * deleting them needs: app:audience:manage. When some are old enough to go
 * tonight, nothing is saved until the same length comes back in `sure`.
 */
export const keepAnswersFor = siteAction(
  'manageAudience',
  { workspace: fromForm, refused: refusedAsMessage, guest: 'may' },
  async (
    { site },
    _: KeepAnswersState,
    form: FormData
  ): Promise<KeepAnswersState> => {
    const days = keepFrom(form.get('keep'));
    if (days === undefined)
      return { ok: false, message: 'Choose how long to keep answers.' };
    const db = await database();
    if (days !== null && form.get('sure') !== String(days)) {
      const older = await answersOlder(db, site.id, days);
      if (older) return { ok: false, ask: { days, older } };
    }
    await keepAnswers(db, site.id, days);
    revalidatePath(`/sites/${site.workspaceId}/answers`);
    return {
      ok: true,
      message:
        days === null
          ? 'Saved. Answers stay until you delete them.'
          : `Saved. Answers are deleted after ${KEEP_WORDS[days]}.`,
    };
  }
);
