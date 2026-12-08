// The affiliate who brought a new page (Levuche affiliate program). The
// creator's browser keeps an affiliate's ?ref= as Buildbase's signed
// referral (BuildbaseProvider, captureReferral); Make a page sends its code
// and click time along, and the new page keeps them once
// (`sites.referral_code`). Buildbase checks the code again when it pays,
// so this only records what the browser said: a made-up code earns nothing.

/** An affiliate code as Buildbase makes them: 3 to 32 letters, digits, - or _. */
const CODE = /^[A-Za-z0-9_-]{3,32}$/;

/** How old a click may be and still count: Buildbase's longest window. */
const MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000;

/** A click time a little in the future is the browser's clock. */
const CLOCK_SKEW_MS = 10 * 60 * 1000;

export interface PageReferral {
  /** Upper case, as Buildbase keeps it. */
  code: string;
  /** ISO time the affiliate's link was followed. */
  clickedAt: string;
}

/**
 * The referral Make a page sent (`ref`, the code, and `refAt`, epoch ms of
 * the click), or null when there is none or it can't be right: a bad code,
 * a time that isn't a number, older than a year or in the future.
 */
export function referralFrom(
  code: unknown,
  clickedAt: unknown,
  now = Date.now()
): PageReferral | null {
  if (typeof code !== 'string' || !CODE.test(code.trim())) return null;
  if (typeof clickedAt !== 'string' || !/^\d{1,15}$/.test(clickedAt))
    return null;
  const at = Number(clickedAt);
  if (at > now + CLOCK_SKEW_MS || at < now - MAX_AGE_MS) return null;
  return {
    code: code.trim().toUpperCase(),
    clickedAt: new Date(at).toISOString(),
  };
}
