import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getUser } from '@/lib/buildbase';
import { refuseCrossSiteFormPost } from '@/lib/same-origin';
import { showcaseLinkPath } from '@/lib/showcase';
import { undoTakedown } from '@/lib/showcase-takedowns';
import { database } from '@/lib/sites';
import { isStaff } from '@/lib/staff';
import { UNDO_COOKIE, undoCookieOptions } from '@/lib/undo-cookie';

/**
 * Undo on the "This page is gone" screen (owner, 9 Dec 2026): the team
 * member who removed a showcase brings it back within UNDO_MINUTES, from
 * the browser holding the undo cookie. It's a showcase again with its old
 * end date, and they land on a new share link. Anyone else is told why not.
 */
export async function POST(request: Request) {
  const refused = refuseCrossSiteFormPost(request);
  if (refused) return refused;
  const url = new URL(request.url);
  const back = (result: string) =>
    NextResponse.redirect(
      new URL(`/showcase/removed?undo=${result}`, url),
      303
    );
  const user = await getUser().catch(() => null);
  if (!user || !isStaff(user)) return back('not-yours');
  const token = (await cookies()).get(UNDO_COOKIE)?.value ?? '';
  const done = await undoTakedown(await database(), {
    undoToken: token,
    userId: user.id,
  });
  if (done.result !== 'restored') return back(done.result);
  const response = NextResponse.redirect(
    new URL(showcaseLinkPath(done.token, done.handle), url),
    303
  );
  response.cookies.set(UNDO_COOKIE, '', undoCookieOptions(url, 0));
  return response;
}
