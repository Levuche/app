/*
 * How another app checks that an event came from Levuche, and the words for
 * how it answered (docs/SITES.md, "Events to other apps"). Kept apart from
 * React and the database so they have tests, and so the browser can use
 * them too: nothing here holds a secret.
 */

/**
 * - `secret`: the address's secret goes along with each event, in the header
 *   `secretHeader` names. For Zapier, Make and n8n, which need no code.
 * - `signature`: the secret signs each event and is never sent. For an app
 *   someone wrote, whose code checks it.
 */
export const CHECKS = ['secret', 'signature'] as const;
export type CheckBy = (typeof CHECKS)[number];

export const isCheckBy = (value: unknown): value is CheckBy =>
  CHECKS.includes(value as CheckBy);

export const hostOf = (url: string) => new URL(url).hostname;

/** The apps whose own screens we can name steps for. */
export type KnownApp = 'zapier' | 'make' | 'n8n';

const under = (host: string, domain: string) =>
  host === domain || host.endsWith(`.${domain}`);

/** Which app an address belongs to, or null for any other. */
export function knownApp(url: string): KnownApp | null {
  const host = hostOf(url);
  if (under(host, 'zapier.com')) return 'zapier';
  if (under(host, 'make.com')) return 'make';
  // n8n's own cloud, or one's own server named for it.
  if (host.includes('n8n')) return 'n8n';
  return null;
}

/**
 * The header the secret goes in. Make refuses events without its key only
 * in its own header; anywhere else the name is ours. Hyphens, never
 * underscores, which some apps drop.
 */
export const secretHeader = (url: string) =>
  knownApp(url) === 'make' ? 'x-make-apikey' : 'x-levuche-secret';

/** How an answer went: what the owner should know, and what to do. */
export interface AnswerWords {
  /** After "Not sent: ", in the list of what went. */
  short: string;
  /** After a test: what to do about it. */
  fix: string;
}

/**
 * What a status the other app answered means, 0 being no answer. Only for
 * one that didn't go: 200 to 299 is a yes.
 */
export function answerWords(
  answer: number,
  { host, secretEnd, checkBy }: AnswerFrom
): AnswerWords {
  if (answer === 0)
    return {
      short: `${host} didn’t answer`,
      fix: `Nothing answered at ${host} within 5 seconds. Check that the other app is switched on and that you copied the whole address.`,
    };
  if (answer === 401 || answer === 403)
    return {
      short: `${host} refused it (${answer})`,
      fix:
        checkBy === 'secret'
          ? `${host} refused it (${answer}). Check that the secret there ends in ${secretEnd}. If it doesn’t, or you can’t tell, make a new one.`
          : `${host} refused it (${answer}). If your code checks the signature, make sure its secret ends in ${secretEnd}.`,
    };
  if (answer === 404)
    return {
      short: `${host} has nothing at this address (404)`,
      fix: `${host} has nothing at this address (404). Check that the other app is switched on, then copy its address again.`,
    };
  if (answer === 410)
    return {
      short: `${host} says this address is gone (410)`,
      fix: `${host} says this address is gone (410). Make a new one in the other app, and add it here.`,
    };
  if (answer === 429)
    return {
      short: `${host} is getting too much at once (429)`,
      fix: `${host} is getting too much at once (429). Wait a minute, then try again.`,
    };
  if (answer >= 300 && answer < 400)
    return {
      short: `${host} sent us to another address (${answer})`,
      fix: `${host} sent us to another address (${answer}), and we don’t follow those. Copy the final address from the other app, and add that.`,
    };
  if (answer >= 500)
    return {
      short: `${host} had a problem (${answer})`,
      fix: `${host} had a problem of its own (${answer}). Try again in a few minutes.`,
    };
  return {
    short: `${host} didn’t take it (${answer})`,
    fix: `${host} didn’t take it (${answer}). Look in the other app for what went wrong.`,
  };
}

export interface AnswerFrom {
  host: string;
  secretEnd: string;
  checkBy: CheckBy;
}
