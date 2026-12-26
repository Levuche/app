import { NextResponse } from 'next/server';
import { getUser } from '@/lib/buildbase';
import { refuseCrossSiteFormPost } from '@/lib/same-origin';
import { isShowcaseLinkToken, showcaseLinkPath } from '@/lib/showcase';
import { removeShowcase } from '@/lib/showcase-store';
import { database } from '@/lib/sites';
import { isStaff } from '@/lib/staff';
import { UNDO_COOKIE, undoCookieOptions } from '@/lib/undo-cookie';

/**
 * "Remove this page" on a showcase's banner (#569): anyone with a working
 * share link takes it down at once, and its account isn't made a showcase
 * again. Nothing is recorded until they've said yes on the question
 * (owner, 9 Dec 2026): a form sent without `confirm=yes` is sent to it.
 * The takedown records whether a signed-in team member pressed it; they
 * get Undo for UNDO_MINUTES in this browser, on a page that says it's gone.
 * Everyone else goes back to the link, which says the page was removed and
 * can bring it back (26 Dec 2026).
 */
export async function POST(request: Request) {
  const refused = refuseCrossSiteFormPost(request);
  if (refused) return refused;
  const url = new URL(request.url);
  const form = await request.formData();
  const token = String(form.get('token') ?? '');
  // The page's name in the link, to come back to the same address.
  const name = String(form.get('name') ?? '');
  if (form.get('confirm') !== 'yes')
    return NextResponse.redirect(
      new URL(
        isShowcaseLinkToken(token)
          ? `${showcaseLinkPath(token, name)}?remove=1`
          : '/showcase/gone',
        url
      ),
      303
    );
  // Signed in or not: a removal from someone signed out still counts.
  const user = await getUser().catch(() => null);
  const removed = await removeShowcase(await database(), token, {
    userId: user?.id ?? null,
    team: user ? isStaff(user) : false,
  });
  const response = NextResponse.redirect(
    new URL(
      removed && !removed.undoToken
        ? showcaseLinkPath(token, name)
        : '/showcase/removed',
      url
    ),
    303
  );
  if (removed?.undoToken)
    response.cookies.set(
      UNDO_COOKIE,
      removed.undoToken,
      undoCookieOptions(url)
    );
  return response;
}
