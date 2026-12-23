import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { bbWrites, getUser } from '@/lib/buildbase';
import { isGuest } from '@/lib/guest';
import {
  MOVE_COOKIE,
  moveCookieOptions,
  moveGuestSite,
  movingHandle,
  releaseMoveTicket,
  takeMoveTicket,
} from '@/lib/move-ticket';
import { database } from '@/lib/sites';
import { logWorkspaceRefusal } from '@/lib/workspace-refusal';

/*
 * Where "Sign in and keep this page" lands once the guest has signed in
 * with the account they already had (#1112). It takes the move ticket the
 * guest's session left in a cookie (move-ticket.ts), makes a workspace of
 * the signed-in account for the page, moves the page into it and opens its
 * Publish screen. A missing, used or expired ticket goes to Your pages,
 * which says the guest page couldn't be found. Signed out, or still a
 * guest, it goes to Your pages too, which keeps sending a real account
 * back here while the cookie lasts.
 */

const to = (url: URL, path: string, clear: boolean) => {
  const response = NextResponse.redirect(new URL(path, url), 303);
  if (clear)
    response.cookies.set(MOVE_COOKIE, '', {
      ...moveCookieOptions(url.protocol === 'https:'),
      maxAge: 0,
    });
  return response;
};

/** A workspace of the signed-in account for the page, named for its address. */
async function newWorkspace(handle: string): Promise<string | null> {
  for (const name of [
    handle,
    `${handle} page`,
    `${handle} ${Date.now() % 10000}`,
  ]) {
    try {
      return (await bbWrites.workspace.create({ name }))._id;
    } catch (error) {
      const { status } = error as { status?: number };
      if (status === 402 || status === 403) {
        logWorkspaceRefusal('move', error);
        return null;
      }
      if (status !== 409) throw error;
    }
  }
  return null;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const user = await getUser();
  if (!user || isGuest(user)) return to(url, '/', false);
  const token = (await cookies()).get(MOVE_COOKIE)?.value;
  const db = await database();
  const taken = await takeMoveTicket(db, token, user.id);
  if (!taken.ok) return to(url, `/?moved=${taken.refusal}`, true);
  const { ticket } = taken;
  const handle = (await movingHandle(db, ticket.siteId)) ?? 'My page';
  const workspaceId = await newWorkspace(handle).catch(() => null);
  if (!workspaceId) {
    // Nothing moved: the same person can try again while the ticket lasts.
    await releaseMoveTicket(db, token ?? '', user.id);
    return to(url, '/?moved=no-room', false);
  }
  const outcome = await moveGuestSite(db, ticket, workspaceId, user.id);
  if (outcome === 'gone') {
    await bbWrites.workspace.delete(workspaceId).catch(() => undefined);
    return to(url, '/?moved=missing', true);
  }
  // The page is in the account now; Publish is where they buy it.
  return to(url, `/sites/${workspaceId}/publish?done=moved`, true);
}
