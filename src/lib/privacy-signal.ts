/**
 * Global Privacy Control (globalprivacycontrol.org): a setting in some
 * browsers that says no to being tracked and having one's data shared for
 * ads. Several US states have sites act on it. The app takes it as Reject
 * all in the cookie banner, for a visitor who hasn't answered yet, as
 * levuche.com does (the same file in Levuche/website).
 *
 * It has to be an answer and not only a "denied" default: with no answer
 * kept, Buildbase may still tell an ad network about a sale from its own
 * server. An answer the visitor gave stands, so Cookie settings can still
 * turn cookies on.
 */
export type Answer = { analytics: boolean; marketing: boolean };

export type WithSignal = { globalPrivacyControl?: boolean };

/** What to answer for the visitor, or null when there's nothing to do. */
export function answerFromSignal(
  browser: WithSignal,
  answered: Answer | null
): Answer | null {
  if (browser.globalPrivacyControl !== true || answered) return null;
  return { analytics: false, marketing: false };
}
