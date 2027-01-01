/**
 * A site's handle, its address on levuche.page: 3 to 30 lowercase letters
 * and numbers, with single hyphens between them. Some names are kept back
 * (RESERVED_HANDLES); taken and held ones are refused by the database
 * (src/lib/db.ts), and /api/handles checks a name as the creator types it.
 */
export const HANDLE = { pattern: '[a-z0-9]+(-[a-z0-9]+)*', min: 3, max: 30 };

const valid = new RegExp(`^${HANDLE.pattern}$`);

/**
 * What an address box lets through before it's sent (#288): the handle's
 * rule, with capitals and spaces around it, which the live check and the
 * server lowercase and trim. "AnanyaYoga" is then sent, not blocked by the
 * browser while the check says it's free.
 */
export const TYPED_HANDLE_PATTERN = '\\s*[A-Za-z0-9]+(-[A-Za-z0-9]+)*\\s*';

/** Letters with no accent to drop, as they're written without one. */
const PLAIN_LETTERS: Readonly<Record<string, string>> = {
  ß: 'ss',
  æ: 'ae',
  œ: 'oe',
  ø: 'o',
  ł: 'l',
  đ: 'd',
  ð: 'd',
  þ: 'th',
  ı: 'i',
};

/**
 * `wanted` made into a handle's shape (#288): accents dropped (Anaïs to
 * anais), lowercase, and anything else between letters and numbers, such
 * as Instagram's dots and underscores, a single hyphen. Empty when nothing
 * is left; whether it's long enough or kept is still `handleProblem`'s.
 */
export function handleFrom(wanted: string, max: number = HANDLE.max): string {
  return wanted
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[ßæœøłđðþı]/g, (letter) => PLAIN_LETTERS[letter])
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/, '');
}

export const isHandle = (value: string) =>
  value.length >= HANDLE.min && value.length <= HANDLE.max && valid.test(value);

/**
 * The one host that serves every page in dev, with the handle as the first
 * part of the path: sites-dev.levuche.com. It's the sites Worker's
 * SITES_PATH_HOST (sites/wrangler.jsonc), set for the dev build in
 * deploy.yml. Unset (production, tests), each page has its own levuche.page
 * subdomain. Read here, not once at load, so tests can set it.
 */
const sitesPathHost = () =>
  process.env.NEXT_PUBLIC_SITES_PATH_HOST?.trim().toLowerCase() ?? '';

/**
 * Where a site lives once it's published, with no https://: maya.levuche.page,
 * or sites-dev.levuche.com/maya on dev. A page under it adds `/<path>`.
 */
export const siteAddress = (handle: string) => {
  const host = sitesPathHost();
  return host ? `${host}/${handle}` : `${handle}.levuche.page`;
};

/** The text either side of the handle in its address, for handle fields. */
export const addressAround = () => {
  const host = sitesPathHost();
  return host
    ? { before: `${host}/`, after: '' }
    : { before: '', after: '.levuche.page' };
};

/**
 * Names no creator can claim: Levuche's own words and addresses, words a
 * visitor could take for Levuche or for an official page, and well-known
 * brands, so nobody can pass a page off as theirs. The Levuche team can hold
 * more in the database (handles of kind 'reserved').
 */
export const RESERVED_HANDLES: ReadonlySet<string> = new Set([
  // Levuche itself, and the addresses its sites use
  'levuche',
  'levuche-page',
  'levuche-app',
  'levuche-team',
  'app',
  // levuche.page/order (#191): the receipt's link for every page, which
  // the dev Worker serves at its root, where a handle would be.
  'order',
  'orders',
  'www',
  'web',
  'api',
  'cdn',
  'static',
  'assets',
  'img',
  'images',
  'media',
  // play.levuche.page shows the films of lessons (docs/COURSES.md, "The player").
  'play',
  'player',
  'files',
  'upload',
  'uploads',
  'mail',
  'email',
  'smtp',
  'imap',
  'pop',
  'dns',
  'ftp',
  'ssh',
  'vpn',
  'dev',
  'staging',
  'stage',
  'test',
  'testing',
  'preview',
  'demo',
  'beta',
  'alpha',
  'sandbox',
  'local',
  'localhost',
  'internal',
  'status',
  'health',
  'metrics',
  'docs',
  'doc',
  'blog',
  'news',
  'press',
  'jobs',
  'careers',
  'about',
  'contact',
  'help',
  'support',
  'faq',
  'guide',
  'guides',
  'learn',
  'pricing',
  'price',
  'plans',
  'billing',
  'pay',
  'payment',
  'payments',
  'checkout',
  'invoice',
  'invoices',
  'shop',
  'store',
  'legal',
  'terms',
  'privacy',
  'cookies',
  'security',
  'abuse',
  'report',
  'dmca',
  'copyright',
  'trust',
  'safety',
  'admin',
  'administrator',
  'root',
  'system',
  'sysadmin',
  'staff',
  'team',
  'mod',
  'moderator',
  'owner',
  'dashboard',
  'account',
  'accounts',
  'settings',
  'profile',
  'login',
  'logout',
  'signin',
  'sign-in',
  'signout',
  'sign-out',
  'signup',
  'sign-up',
  'register',
  'auth',
  'oauth',
  'sso',
  'verify',
  'password',
  'reset',
  'new',
  'edit',
  'editor',
  'publish',
  'sites',
  'site',
  'page',
  'pages',
  'home',
  'index',
  'null',
  'undefined',
  'none',
  'official',
  'verified',
  'everyone',
  'anonymous',
  'unknown',
  'example',
  // Buying and selling: kept for Levuche's own pages
  'access',
  'affiliate',
  'affiliate-program',
  'affiliates',
  'app-dev',
  'bank',
  'booking',
  'bookings',
  'buy',
  'buyer',
  'buyer-dev',
  'buyers',
  'cancel',
  'claim',
  'claims',
  'closed',
  'course',
  'courses',
  'customer',
  'customers',
  'dispute',
  'disputes',
  'domains',
  'download',
  'downloads',
  'earnings',
  'fan',
  'fans',
  'fonts',
  'gift',
  'gifts',
  'inbox',
  'library',
  'marketplace',
  'member',
  'members',
  'membership',
  'memberships',
  'message',
  'messages',
  'partner',
  'partners',
  'payout',
  'payouts',
  'policies',
  'purchase',
  'purchases',
  'receipt',
  'receipts',
  'refund',
  'refunds',
  'request',
  'requests',
  'return',
  'returns',
  'seller',
  'sellers',
  'selling',
  'sites-dev',
  'stop-emails',
  'subscription',
  'subscriptions',
  'tax',
  'taxes',
  'ticket',
  'tickets',
  'unsubscribe',
  'wallet',
  // Well-known brands
  'google',
  'gmail',
  'youtube',
  'apple',
  'icloud',
  'microsoft',
  'outlook',
  'amazon',
  'meta',
  'facebook',
  'instagram',
  'whatsapp',
  'threads',
  'twitter',
  'tiktok',
  'snapchat',
  'linkedin',
  'pinterest',
  'reddit',
  'discord',
  'twitch',
  'spotify',
  'netflix',
  'paypal',
  'stripe',
  'visa',
  'mastercard',
  'shopify',
  'patreon',
  'onlyfans',
  'substack',
  'telegram',
  'signal',
  'github',
  'openai',
  'anthropic',
  'claude',
  'buildbase',
  'cloudflare',
]);

/**
 * Letters and digits a visitor could read as another: 1 or i for l, 0 for
 * o, 3 for e, v for u and so on. Both sides of the check below go through
 * it, so "levuche" and "1evuche" read the same.
 */
const LOOK_ALIKES: Readonly<Record<string, string>> = {
  '0': 'o',
  '1': 'l',
  i: 'l',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '8': 'b',
  v: 'u',
};

const lookAlike = (value: string) =>
  [...value.replace(/-/g, '')].map((c) => LOOK_ALIKES[c] ?? c).join('');

const LEVUCHE = lookAlike('levuche');

/** Whether `a` becomes `b` by changing, adding or dropping one letter. */
function oneEditApart(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return (
    a.slice(i + 1) === b.slice(i + 1) || // one changed
    a.slice(i) === b.slice(i + 1) || // one added to b
    a.slice(i + 1) === b.slice(i) // one dropped from b
  );
}

/**
 * Whether a handle has "levuche" in it, or something read as it: with
 * hyphens taken out, look-alike letters (ievuche, 1evuche, levuch3) and one
 * letter changed, added or dropped (levuch, levvuche), anywhere in the
 * name (levuche-support, mail-levuche), so no page can pass for ours (#251).
 */
export function looksLikeLevuche(value: string): boolean {
  const name = lookAlike(value.toLowerCase());
  for (let start = 0; start < name.length; start++)
    for (
      let length = LEVUCHE.length - 1;
      length <= LEVUCHE.length + 1;
      length++
    ) {
      if (start + length > name.length) break;
      if (oneEditApart(name.slice(start, start + length), LEVUCHE)) return true;
    }
  return false;
}

/** Why a handle can't be claimed, before asking the database, or null. */
export function handleProblem(value: string): string | null {
  if (!isHandle(value))
    return 'Use 3 to 30 lowercase letters and numbers, with single hyphens between them.';
  if (RESERVED_HANDLES.has(value) || looksLikeLevuche(value))
    return `${value} is kept for Levuche.`;
  return null;
}

/**
 * Names close to `wanted` to offer when it's taken, in the order to show
 * them: each a valid handle that isn't reserved. The database still decides
 * which are free.
 */
export function handleSuggestions(wanted: string): string[] {
  const base = handleFrom(wanted, HANDLE.max - 6);
  if (!base) return [];
  const year = new Date().getUTCFullYear();
  return [
    `${base}-page`,
    `${base}-hq`,
    `the-${base}`,
    `${base}-${year}`,
    `${base}-studio`,
    `${base}-${((base.length * 7 + 11) % 90) + 10}`,
  ].filter((name, i, all) => !handleProblem(name) && all.indexOf(name) === i);
}
