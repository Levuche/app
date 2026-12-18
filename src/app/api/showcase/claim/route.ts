import { refuseCrossSiteFormPost } from '@/lib/same-origin';
import { NextResponse } from 'next/server';
import {
  CLAIM_COOKIE,
  claimCookieOptions,
  endOldClaimCookie,
} from '@/lib/claim-cookie';
import { isShowcaseLinkToken, showcaseLinkPath } from '@/lib/showcase';
import { showcaseByToken } from '@/lib/showcase-store';
import { database } from '@/lib/sites';

/**
 * "Claim this page" on a showcase's banner (#566): keeps its share link in
 * the claim cookie and opens /claim, which asks the creator to sign in or
 * sign up first, naming the page; wherever signing up lands, Your pages
 * sends them back to /claim. A link that no longer opens a showcase goes back to it, which
 * says so.
 */
export async function POST(request: Request) {
  const refused = refuseCrossSiteFormPost(request);
  if (refused) return refused;
  const form = await request.formData();
  const token = String(form.get('token') ?? '');
  const url = new URL(request.url);
  const found = isShowcaseLinkToken(token)
    ? await showcaseByToken(await database(), token)
    : null;
  if (!found) return NextResponse.redirect(new URL('/showcase/gone', url), 303);
  // A permanent showcase is an example nobody claims: back to it.
  if (found.permanent)
    return NextResponse.redirect(
      new URL(showcaseLinkPath(token, found.handle), url),
      303
    );
  const response = NextResponse.redirect(new URL('/claim', url), 303);
  response.cookies.set(CLAIM_COOKIE, token, claimCookieOptions(url));
  response.headers.append('Set-Cookie', endOldClaimCookie(url));
  return response;
}
