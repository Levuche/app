/*
 * Undo for a showcase a team member removed from its share link (owner,
 * 9 Dec 2026): the token that undoes it, kept in a httpOnly cookie in the
 * browser that pressed Remove, for UNDO_MINUTES. Only the token's hash is
 * stored (showcase_takedowns.undo_hash), so it works only from there.
 */
import { UNDO_MINUTES } from './showcase.ts';

export const UNDO_COOKIE = 'lv-showcase-undo';

/** The cookie's options for the app at `url`. */
export const undoCookieOptions = (url: URL, maxAge = UNDO_MINUTES * 60) => ({
  httpOnly: true,
  secure: url.protocol === 'https:',
  sameSite: 'lax' as const,
  path: '/',
  maxAge,
});
