/*
 * A check's answer beside the box it's about. The words are the copy's; which
 * box is the caller's: `facts.materials.2.link` for a link of the third.
 */
import { COURSE_WORDS } from '../../courses-copy.ts';
import type { Problem } from '../words.ts';

const lineFor = ({ at, what }: Problem): string =>
  what === 'bad-value' && /(^|\.)(link|url)$/.test(at)
    ? COURSE_WORDS.badLink
    : COURSE_WORDS.problems[what];

/** What is wrong with one box, or undefined. */
export function problemAt(
  problems: readonly Problem[] | undefined,
  at: string
): string | undefined {
  const found = problems?.find((one) => one.at === at);
  return found && lineFor(found);
}

/** The first thing wrong in a part and all in it. */
export function problemIn(
  problems: readonly Problem[] | undefined,
  at: string
): string | undefined {
  const found = problems?.find(
    (one) => one.at === at || one.at.startsWith(`${at}.`)
  );
  return found && lineFor(found);
}
