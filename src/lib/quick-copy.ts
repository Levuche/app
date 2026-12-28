// Quick copy (#1110): "Make a page like this" on a permanent showcase goes
// to /new?showcase=<token>&quick=1, and the page is made at once, with a
// generated free address, so a visitor (often a guest, #1108) is designing
// in one tap. Shared by the /new screen and its server action.

import { HANDLE, handleFrom, handleProblem } from './handle.ts';

/** The letters and digits a generated address ends with. */
const SUFFIX = 'abcdefghijkmnpqrstuvwxyz23456789';
const SUFFIX_LENGTH = 4;

/** Meta's click id: letters, digits, `_` and `-`, longer than a utm tag. */
const FBCLID = /^[A-Za-z0-9_-]{1,500}$/;

/** Whether /new was asked for a quick copy (`quick=1`). */
export const wantsQuick = (value: unknown) => value === '1';

/**
 * Whether /new was opened with a page made on levuche.com's home page
 * (`made=1`; the page itself is after the `#`, home-start.ts).
 */
export const wantsMade = (value: unknown) => value === '1';

/**
 * Whether a signed-out visitor at `path` came to copy an example: Make a
 * page with a showcase's link, as "Make a page like this" gives it, or with
 * a page they made on levuche.com. The
 * sign-in screen then offers them to start as a guest (22 Dec 2026).
 */
export const cameToCopy = (
  path: string,
  search: Pick<URLSearchParams, 'get'>
) =>
  path === '/new' &&
  (Boolean(search.get('showcase')) || wantsMade(search.get('made')));

/** What the sign-in screen says to them, in place of its usual words. */
export const COPY_WORDS = {
  title: 'Make your own page like this',
  body: 'Start with a copy of the example, then change the words and pictures to yours. No email needed to try it.',
  pay: 'You only pay when you want to put your page online.',
  start: 'Start my page',
  starting: 'Starting…',
  account: 'Have an account?',
} as const;

/** The same for someone who made their page on levuche.com's home page. */
export const MADE_WORDS = {
  ...COPY_WORDS,
  title: 'Keep the page you made',
  body: 'It opens in the editor as you left it, ready for your own pictures and links. No email needed to try it.',
} as const;

/**
 * A free-to-try address for a copy of the showcase at `base`: its handle,
 * a dash and four random letters and digits (`mom-k3f9`), cut so the
 * whole fits a handle. Letters that read alike (l, o, 0, 1) are left out.
 * When the base would make a kept or look-alike name, `page-` is used.
 */
export function quickHandle(
  base: string,
  random: (count: number) => Uint8Array = (count) =>
    crypto.getRandomValues(new Uint8Array(count))
): string {
  const suffix = Array.from(
    random(SUFFIX_LENGTH),
    (byte) => SUFFIX[byte % SUFFIX.length]
  ).join('');
  const stem = handleFrom(base, HANDLE.max - SUFFIX_LENGTH - 1) || 'page';
  const handle = `${stem}-${suffix}`;
  return handleProblem(handle) ? `page-${suffix}` : handle;
}

/**
 * A few addresses to try at once, all different. `exact` puts `base` itself
 * first, for a name they typed: the home page showed them that address.
 */
export function quickHandles(
  base: string,
  count = 5,
  { exact = false }: { exact?: boolean } = {}
): string[] {
  const found = new Set<string>();
  const own = exact ? handleFrom(base) : '';
  if (own && !handleProblem(own)) found.add(own);
  while (found.size < count) found.add(quickHandle(base));
  return [...found];
}

/**
 * Where /new sends a quick copy: Make a page's own address with the
 * showcase, `quick=1`, and the visit's `utm_*` tags, `ref` and Meta's ad
 * click id `fbclid` carried through the sign-in hop (Buildbase reads `ref`
 * when the app loads; the Meta pixel reads `fbclid`, so a sign-up or a
 * purchase is matched to the ad that was clicked, 20 Dec 2026).
 */
export function quickCopyHref(
  token: string,
  query: Record<string, string | string[] | undefined> = {}
): string {
  const url = new URLSearchParams({ showcase: token, quick: '1' });
  for (const [key, value] of Object.entries(query))
    if (
      typeof value === 'string' &&
      (((key === 'ref' || /^utm_[a-z]{1,20}$/.test(key)) &&
        value.length <= 100) ||
        (key === 'fbclid' && FBCLID.test(value)))
    )
      url.set(key, value);
  return `/new?${url}`;
}
