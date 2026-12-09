import { NextResponse } from 'next/server';
import {
  CLAIM_COOKIE,
  claimCookieOptions,
  endOldClaimCookie,
} from '@/lib/claim-cookie';
import { refuseCrossSiteFormPost } from '@/lib/same-origin';

/**
 * "Not now" on the claim screen (#566): forgets the showcase this browser
 * was claiming, so Your pages stops sending the creator back to /claim,
 * and opens Your pages. The share link itself still works: pressing Claim
 * this page on it again starts over.
 */
export async function POST(request: Request) {
  const refused = refuseCrossSiteFormPost(request);
  if (refused) return refused;
  const url = new URL(request.url);
  const response = NextResponse.redirect(new URL('/', url), 303);
  response.cookies.set(CLAIM_COOKIE, '', {
    ...claimCookieOptions(url),
    maxAge: 0,
  });
  response.headers.append('Set-Cookie', endOldClaimCookie(url));
  return response;
}
