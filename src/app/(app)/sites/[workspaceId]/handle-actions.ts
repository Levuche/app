'use server';

import { revalidatePath } from 'next/cache';
import { HOLD_DAYS, MAX_HELD_HANDLES, siteStore } from '@/lib/db';
import { handleProblem, siteAddress } from '@/lib/handle';
import { fromForm } from '@/lib/site-action';
import { database, siteAction } from '@/lib/sites';
import { tellTeamLater } from '@/lib/tell-team';

export interface HandleState {
  /** What's in the box: the new handle, or what was typed when it failed. */
  handle: string;
  /** What happened, for the status line. */
  said?: string;
  /** Why the address didn't change. */
  failed?: string;
}

/**
 * Changes the site's address (#31). The owner and admins only
 * (SITE_MANAGE), checked with Buildbase on
 * every call, as it changes every link to the page. The old address sends
 * visitors on to the new one for HOLD_DAYS, then anyone can take it.
 */
/** The address typed, as it's checked and kept. */
const typedHandle = (form: FormData) =>
  String(form.get('handle') ?? '')
    .trim()
    .toLowerCase();

export const changeHandle = siteAction(
  'manage',
  {
    workspace: fromForm,
    refused: (failed, _: HandleState, form: FormData) => ({
      handle: typedHandle(form),
      failed,
    }),
  },
  async (
    { site, userId },
    _: HandleState,
    form: FormData
  ): Promise<HandleState> => {
    const workspaceId = site.workspaceId;
    const handle = typedHandle(form);
    const problem = handleProblem(handle);
    if (problem) return { handle, failed: problem };
    const changed = await siteStore(await database(), {
      workspaceId,
    }).changeHandle(site.id, handle);
    if (changed === true) {
      await tellTeamLater({
        workspaceId,
        by: userId,
        notice: {
          kind: 'address',
          address: siteAddress(handle),
          old: siteAddress(site.handle),
          days: HOLD_DAYS,
        },
      });
      revalidatePath(`/sites/${workspaceId}`, 'layout');
      return {
        handle: '',
        said: `Your page is now at ${siteAddress(handle)}. ${siteAddress(site.handle)} sends visitors there for ${HOLD_DAYS} days.`,
      };
    }
    const failed =
      changed === 'same'
        ? `Your page is already at ${siteAddress(handle)}.`
        : changed === 'taken'
          ? `${siteAddress(handle)} is taken. Try another.`
          : changed === 'too-many'
            ? `Your page already keeps ${MAX_HELD_HANDLES} old addresses. Try again once one of them is freed.`
            : changed === 'not-now'
              ? 'This page’s address can’t change while it’s paused or deleted.'
              : 'That didn’t work. Reload and try again.';
    return { handle, failed };
  }
);
