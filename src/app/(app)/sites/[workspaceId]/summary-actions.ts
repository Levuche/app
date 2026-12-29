'use server';

import { revalidatePath } from 'next/cache';
import { fromForm, refusedAsMessage } from '@/lib/site-action';
import { database, siteAction } from '@/lib/sites';
import { SUMMARY_KINDS, summaryChoices } from '@/lib/team-summaries';

export type SummaryResult = { ok: boolean; message: string } | null;

/**
 * Saves which summary emails the signed-in person gets about this page
 * (src/lib/team-summaries.ts). Anyone on its team, for themselves alone:
 * whose choice it is comes from their session, never from the form.
 */
export const saveSummaryEmails = siteAction(
  'view',
  { workspace: fromForm, refused: refusedAsMessage },
  async (
    { site, userId },
    _previous: SummaryResult,
    form: FormData
  ): Promise<SummaryResult> => {
    const picked = form.getAll('kind');
    await summaryChoices(await database(), site.id, userId).save(
      SUMMARY_KINDS.filter((kind) => picked.includes(kind))
    );
    revalidatePath(`/sites/${site.workspaceId}/settings`);
    return { ok: true, message: 'Saved.' };
  }
);
