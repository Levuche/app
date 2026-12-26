// What a test over a list does with something new nobody has listed yet
// (guest-rules.test.ts). Two pull requests can each pass and miss a row
// together: one adds the route, the other the list. On a pull request, a
// release's too, and on a computer the test fails and names what's missing.
// On dev's own push it only warns, so a missing row never stops dev from
// deploying, and the next pull request still asks for it.

/** The push to dev that deploys it, by GitHub's own variables. */
export const isDevPush = (env: Record<string, string | undefined>) =>
  env.GITHUB_EVENT_NAME === 'push' && env.GITHUB_REF === 'refs/heads/dev';

/** Fails with `lines`, or only warns on dev's push. Nothing when empty. */
export function undecided(
  lines: readonly string[],
  env: Record<string, string | undefined> = process.env,
  warn: (line: string) => void = console.warn
): void {
  if (!lines.length) return;
  if (!isDevPush(env)) throw new Error(lines.join('\n'));
  for (const line of lines) warn(`Not decided yet: ${line}`);
}
