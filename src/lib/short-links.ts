/*
 * Short links a creator makes under their own address (#30), such as
 * maya.levuche.page/go/spring, for bios, videos and print. A visitor goes
 * straight on to the target, with tracking tags (utm_source, utm_medium,
 * utm_campaign) added, and each visit is counted. They aren't part of a
 * version, so a change works at once while the page is live.
 *
 * Plain data and functions with no imports, so they run on the server, in
 * the sites Worker and in plain Node tests. The link check is passed in:
 * @levuche/ui's isSafeHref, the same one blocks use.
 */

/** The most short links a page has. */
export const MAX_SHORT_LINKS = 50;
/** The longest name, tag and target kept. */
export const MAX_LINK_NAME = 40;
export const MAX_LINK_TAG = 60;
export const MAX_LINK_TARGET = 2000;

/** The part of the page's address short links sit under. */
export const SHORT_LINK_PART = 'go';

const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** The address of a short link, under the page's address (maya.levuche.page). */
export const shortLinkAddress = (siteAddress: string, name: string) =>
  `https://${siteAddress}/${SHORT_LINK_PART}/${name}`;

/**
 * The short link's name when a page path is one ("go/spring" → "spring"),
 * or null.
 */
export function shortLinkName(path: string): string | null {
  const [part, name, ...rest] = path.split('/');
  if (part !== SHORT_LINK_PART || rest.length || !name) return null;
  return NAME.test(name) && name.length <= MAX_LINK_NAME ? name : null;
}

/** "Spring Sale!" → "spring-sale", for a name to start from. */
export function linkNameFrom(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_LINK_NAME)
    .replace(/-+$/g, '');
}

/** The tracking tags a short link adds to its target. */
export const LINK_TAGS = ['source', 'medium', 'campaign'] as const;
export type LinkTag = (typeof LINK_TAGS)[number];

/** What each tag is called in the form, with an example. */
export const LINK_TAG_LABELS: Record<
  LinkTag,
  { label: string; example: string }
> = {
  source: { label: 'Where you share it', example: 'instagram' },
  medium: { label: 'What kind of place', example: 'bio' },
  campaign: { label: 'What it’s for', example: 'spring-sale' },
};

/**
 * The fields of a short link the creator writes. A type, not an interface,
 * so it can be read as a plain form (checkShortLink).
 */
export type ShortLinkFields = Record<LinkTag, string> & {
  name: string;
  target: string;
};

export type ShortLinkErrors = Partial<Record<keyof ShortLinkFields, string>>;

/** Text from a form field, on one line, with no control characters. */
const line = (value: unknown) =>
  typeof value === 'string'
    ? value
        // eslint-disable-next-line no-control-regex
        .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    : '';

/**
 * The dev sites Worker's host (SITES_PATH_HOST in sites/wrangler.jsonc),
 * where a page is a path: sites-dev.levuche.com/<handle>.
 */
const DEV_PAGES_HOST = 'sites-dev.levuche.com';

/**
 * Whether a target would send the visitor to another short link on a
 * Levuche page, which could go round in a loop: <handle>.levuche.page/go/…
 * in production, sites-dev.levuche.com/<handle>/go/… on dev (#292).
 */
function isShortLinkOnLevuche(url: URL) {
  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split('/').filter(Boolean);
  if (host === DEV_PAGES_HOST) return parts[1] === SHORT_LINK_PART;
  return (
    (host === 'levuche.page' || host.endsWith('.levuche.page')) &&
    parts[0] === SHORT_LINK_PART
  );
}

/** What's wrong with `name` as a short link's name, or null when it's fine. */
export function linkNameError(
  name: string,
  taken: ReadonlySet<string> = new Set()
): string | null {
  if (!name) return 'Give this link a name, such as spring-sale.';
  if (name.length > MAX_LINK_NAME)
    return `Use a name of up to ${MAX_LINK_NAME} characters.`;
  if (!NAME.test(name))
    return 'Use only small letters, numbers and dashes, such as spring-sale.';
  if (taken.has(name)) return 'Another of your short links has this name.';
  return null;
}

/** What's wrong with `target` as where a short link goes, or null. */
export function linkTargetError(
  target: string,
  isSafeHref: (href: string) => boolean
): string | null {
  if (!target) return 'Add the address this link goes to.';
  if (target.length > MAX_LINK_TARGET)
    return `Use an address of up to ${MAX_LINK_TARGET.toLocaleString('en')} characters.`;
  let url: URL;
  try {
    url = new URL(target);
  } catch {
    return 'Use a full address that starts with https://';
  }
  if (url.protocol !== 'https:' || !isSafeHref(target))
    return 'Use a full address that starts with https://';
  if (url.username || url.password)
    return 'Use an address without a user name or password in it.';
  if (isShortLinkOnLevuche(url))
    return 'Point this at the page itself, not at another short link.';
  return null;
}

/**
 * Reads a short link's form: its name (only when `withName`, as a link's
 * name can't change once made), where it goes and its tags. Answers the
 * fields to save, or what to fix in each that can't be.
 */
export function checkShortLink(
  form: Partial<Record<string, unknown>>,
  {
    isSafeHref,
    taken = new Set(),
    withName = true,
  }: {
    isSafeHref: (href: string) => boolean;
    taken?: ReadonlySet<string>;
    withName?: boolean;
  }
):
  | { fields: ShortLinkFields; errors?: undefined }
  | { fields?: undefined; errors: ShortLinkErrors } {
  const fields: ShortLinkFields = {
    name: line(form.name).toLowerCase(),
    target: line(form.target),
    source: line(form.source),
    medium: line(form.medium),
    campaign: line(form.campaign),
  };
  const errors: ShortLinkErrors = {};
  if (withName) {
    const name = linkNameError(fields.name, taken);
    if (name) errors.name = name;
  }
  const target = linkTargetError(fields.target, isSafeHref);
  if (target) errors.target = target;
  for (const tag of LINK_TAGS)
    if (fields[tag].length > MAX_LINK_TAG)
      errors[tag] = `Use up to ${MAX_LINK_TAG} characters.`;
  return Object.keys(errors).length ? { errors } : { fields };
}

/**
 * Where a short link sends the visitor: its target with each tag it has
 * set as utm_source, utm_medium or utm_campaign, in place of any the target
 * already had. Null when the target isn't a full https address any more.
 */
export function shortLinkTarget(
  link: Pick<ShortLinkFields, 'target' | LinkTag>
): string | null {
  let url: URL;
  try {
    url = new URL(link.target);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  for (const tag of LINK_TAGS) {
    const value = link[tag]?.trim();
    if (value) url.searchParams.set(`utm_${tag}`, value);
  }
  return url.href;
}

/**
 * Script clients, not browsers: they pass the robot check but no person is
 * behind them (#456). okhttp only when no browser name comes with it, as
 * some Android apps' web views send it alongside one.
 */
const SCRIPT_CLIENT =
  /^(curl|wget|python-requests|python-urllib3?|python-httpx|aiohttp|node-fetch|undici|axios|go-http-client|java\/|libwww-perl|httpie|okhttp|apache-httpclient|ruby|php)\b/i;

/**
 * Whether a visit counts as a click: not one of the robots that apps and
 * search engines send to read a link before anyone opens it, and not a
 * script client like curl.
 */
export function isCountedVisit(userAgent: string | null): boolean {
  if (!userAgent) return false;
  if (SCRIPT_CLIENT.test(userAgent.trim())) return false;
  return !/bot\b|bot\/|crawler|spider|preview|facebookexternalhit|embedly|slurp|whatsapp|telegrambot|discordbot|slackbot|linkedinbot|headless/i.test(
    userAgent
  );
}

/** "1 click", "1,204 clicks". */
export const clicksText = (clicks: number) =>
  `${clicks.toLocaleString('en')} ${clicks === 1 ? 'click' : 'clicks'}`;
