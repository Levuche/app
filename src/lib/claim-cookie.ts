/*
 * The share link a creator pressed "Claim this page" on (#566), kept in a
 * short-lived httpOnly cookie on the app so the token never sits in an
 * address the app's tags could read: the claim screen, /claim, is an
 * ordinary signed-in screen. Only /claim reads it.
 */
export const CLAIM_COOKIE = 'lv-claim';

/** How long a started claim keeps its link: long enough to sign up. */
export const CLAIM_COOKIE_SECONDS = 60 * 60;

/** The cookie's options for the app at `url`. */
export const claimCookieOptions = (url: URL) => ({
  httpOnly: true,
  secure: url.protocol === 'https:',
  sameSite: 'lax' as const,
  path: '/claim',
  maxAge: CLAIM_COOKIE_SECONDS,
});
