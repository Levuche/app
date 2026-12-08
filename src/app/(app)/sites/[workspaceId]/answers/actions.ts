'use server';

import { revalidatePath } from 'next/cache';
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
  { workspace: fromForm, refused: refusedAsMessage },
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
