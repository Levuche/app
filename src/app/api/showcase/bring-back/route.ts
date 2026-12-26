import { NextResponse } from 'next/server';
import { getUser } from '@/lib/buildbase';
import { refuseCrossSiteFormPost } from '@/lib/same-origin';
import { isShowcaseLinkToken, showcaseLinkPath } from '@/lib/showcase';
import { bringBackFromLink } from '@/lib/showcase-takedowns';
import { database } from '@/lib/sites';
import { isStaff } from '@/lib/staff';

/**
 * "Bring it back" on the link a showcase was removed from (26 Dec 2026):
 * anyone holding that link, signed in or not, as for removing it. The same
 * link opens the page again, and they land on it. A post only, so a chat
 * app or scanner reading the link changes nothing. Refused for a signed-in
 * team member when the team didn't remove it, and for a lead marked Do not
 * contact; the link says why.
 */
export async function POST(request: Request) {
  const refused = refuseCrossSiteFormPost(request);
  if (refused) return refused;
  const url = new URL(request.url);
  const form = await request.formData();
  const token = String(form.get('token') ?? '');
  // The page's name in the link, to come back to the same address.
  const name = String(form.get('name') ?? '');
  if (!isShowcaseLinkToken(token))
    return NextResponse.redirect(new URL('/showcase/gone', url), 303);
  const user = await getUser().catch(() => null);
  await bringBackFromLink(await database(), token, {
    userId: user?.id ?? null,
    team: user ? isStaff(user) : false,
  });
  // The link says how it went: the page, why not, or not found.
  return NextResponse.redirect(
    new URL(showcaseLinkPath(token, name), url),
    303
  );
}
