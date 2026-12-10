/*
 * The share link a creator pressed "Claim this page" on (#566), kept in a
 * httpOnly cookie on the app so the token never sits in an address the
 * app's tags could read: the claim screen, /claim, is an ordinary
 * signed-in screen. Every path can read it, because signing up can land
 * anywhere: the sign-in screen names the page being claimed, and Your
 * pages sends the creator on to /claim (src/lib/pending-claim.ts). "Not
 * now" on /claim, or the link ending, lets it go.
 */
export const CLAIM_COOKIE = 'lv-claim';

/**
 * How long a started claim is remembered: 15 days, so signing up and
 * checking an email code fit easily even when the creator comes back
 * later. Share links don't end (owner, 10 Dec 2026), but the cookie must;
 * a link turned off meanwhile ends the claim anyway.
 */
export const CLAIM_COOKIE_SECONDS = 15 * 24 * 60 * 60;

/** The cookie's options for the app at `url`. */
export const claimCookieOptions = (url: URL) => ({
  httpOnly: true,
  secure: url.protocol === 'https:',
  sameSite: 'lax' as const,
  path: '/',
  maxAge: CLAIM_COOKIE_SECONDS,
});

/**
 * Before the claim was readable everywhere it lived on /claim only, and a
 * browser may still hold that one for an hour; on /claim it would win over
 * the new one. This header ends it. A header of its own, since a response's
 * cookie list keeps one cookie per name.
 */
export const endOldClaimCookie = (url: URL) =>
  `${CLAIM_COOKIE}=; Path=/claim; Max-Age=0; HttpOnly; SameSite=Lax${
    url.protocol === 'https:' ? '; Secure' : ''
  }`;
