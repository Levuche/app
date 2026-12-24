'use server';

import { after } from 'next/server';
import { bbWrites, requireUser } from '@/lib/buildbase';
import { shownEmail, shownName } from '@/lib/guest';
import { appUrl } from '@/lib/site';
import { tellOwnerLeft } from '@/lib/team-email';
import { emailConfig } from '@/lib/transactional-email';

/** What leaving answers: done, or Buildbase's refusal code. */
export type LeaveAnswer = { left: true } | { left: false; code: string | null };

/**
 * Takes the signed-in person off a page's team (#434), as Buildbase's own
 * leave does: their own id removed with their own session, so Buildbase
 * checks it (the owner can't leave, nor someone who still pays). Done here
 * rather than in the browser so the page's owner can be told afterwards
 * (#441, src/lib/team-email.ts), and only after a leave Buildbase accepted.
 */
export async function leavePage(workspaceId: string): Promise<LeaveAnswer> {
  const user = await requireUser();
  if (
    typeof workspaceId !== 'string' ||
    !/^[A-Za-z0-9_-]{1,64}$/.test(workspaceId)
  )
    return { left: false, code: null };
  let pageName: string;
  try {
    const answer = await bbWrites.users.remove(workspaceId, user.id);
    pageName = answer.workspace?.name ?? '';
  } catch (error) {
    const { code } = (error ?? {}) as { code?: unknown };
    return { left: false, code: typeof code === 'string' ? code : null };
  }
  // A guest's placeholder address (#1109) never reaches the owner's email.
  const leaver = {
    id: user.id,
    name: shownName(user),
    email: shownEmail(user) || null,
  };
  after(() =>
    tellOwnerLeft(
      { workspaceId, pageName, leaver, appUrl, at: Date.now() },
      emailConfig()
    )
  );
  return { left: true };
}
