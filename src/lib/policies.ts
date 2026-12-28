/*
 * Policies a creator writes in Levuche (#10): Privacy policy, Terms and as
 * many more as they like, each with versions. A version is a draft the
 * creator edits freely, until "Publish this version" freezes it, numbered
 * and dated; a page version then pins it, so visitors only see a policy
 * version that was published with the page (docs/DATABASE.md "Policies").
 *
 * Plain data and functions with no imports, so they run on the server, in
 * the sites Worker and in plain Node tests. The text is @levuche/ui's rich
 * text format with `## ` headings, drawn by its PolicyPage, never as HTML.
 */

/**
 * The kinds of policy: five Levuche suggests, and anything else. Shipping
 * (#349) is needed only by a page that ships what it sells.
 */
export const POLICY_KINDS = [
  'privacy',
  'terms',
  'refund',
  'notice',
  'shipping',
  'other',
] as const;
export type PolicyKind = (typeof POLICY_KINDS)[number];

/** A kind a page has at most one of, as the buy button and forms look for it. */
export type SuggestedKind = Exclude<PolicyKind, 'other'>;

export const isPolicyKind = (value: unknown): value is PolicyKind =>
  POLICY_KINDS.includes(value as PolicyKind);

/** The most policies a page has. */
export const MAX_POLICIES = 30;
/** The longest title, description, note and address kept. */
export const MAX_POLICY_TITLE = 80;
export const MAX_POLICY_DESCRIPTION = 300;
export const MAX_POLICY_NOTE = 200;
export const MAX_POLICY_SLUG = 40;
/** The most text in a version: @levuche/ui's POLICY_TEXT_MAX_LENGTH. */
export const MAX_POLICY_TEXT = 100_000;

/** What New policy offers, with the title and address each starts with. */
export const POLICY_SUGGESTIONS: Record<
  SuggestedKind,
  { title: string; slug: string; description: string; hint: string }
> = {
  privacy: {
    title: 'Privacy policy',
    slug: 'privacy',
    description: 'How I use what you share with me.',
    hint: 'How you use what visitors share with you, such as their email address. Add it before your page has a form, a newsletter or a shop.',
  },
  terms: {
    title: 'Terms',
    slug: 'terms',
    description: 'The rules for buying from me.',
    hint: 'Your rules for buying from you. Shown above the buy button.',
  },
  refund: {
    title: 'Refund policy',
    slug: 'refunds',
    description: 'When you can get your money back.',
    hint: 'When buyers can get their money back. Shown above the buy button, beside your Terms.',
  },
  notice: {
    title: 'Legal notice',
    slug: 'legal-notice',
    description: 'Who runs this page and how to reach me.',
    hint: 'Who runs this page and how to reach you, where your country asks for one.',
  },
  shipping: {
    title: 'Shipping and returns',
    slug: 'shipping-and-returns',
    description: 'How I send orders, and how to return one.',
    hint: 'When you send orders, how long they take and how buyers return one. Your page needs it to sell something you ship.',
  },
};

/** The order New policy lists them in. */
export const SUGGESTED_KINDS = Object.keys(
  POLICY_SUGGESTIONS
) as SuggestedKind[];

/**
 * What a new policy starts with: headings and short hints for what to
 * write under each, never legal wording. The creator replaces the hints.
 */
export const STARTING_TEXT: Record<PolicyKind, string> = {
  privacy: [
    '## Who runs this page',
    'Write your name or your business’s name, and how visitors can reach you.',
    '',
    '## What I collect',
    'List what visitors share with you, such as their email address when they sign up or buy.',
    'If you take tips, say that a fan may add a short private message with a tip, which only you and your admins see.',
    '',
    '## Why I use it',
    'Say what you do with each, such as sending orders or a newsletter.',
    '',
    '## Who else sees it',
    'Name the services that help you, such as your payment or email provider.',
    '',
    '## How long I keep it',
    'Say how long you keep each, or how you decide.',
    '',
    '## Your choices',
    'Say how visitors can ask to see, change or delete what you hold about them.',
  ].join('\n'),
  terms: [
    '## What I sell',
    'Describe what buyers get, and anything they need to use it.',
    '',
    '## Paying',
    'Say how and when buyers pay, and in which currency.',
    '',
    '## Getting your order',
    'Say how and when buyers get what they bought.',
    '',
    '## Refunds',
    'Say when buyers can get their money back, or link to your Refund policy.',
    '',
    '## Contact',
    'Say how buyers can reach you with a question or a problem.',
  ].join('\n'),
  refund: [
    '## When I give refunds',
    'Say which purchases can be refunded, and for how long after buying.',
    '',
    '## How to ask',
    'Say how buyers ask for a refund and what to include.',
    '',
    '## How long it takes',
    'Say when the money reaches buyers after you agree.',
  ].join('\n'),
  notice: [
    '## Who runs this page',
    'Write your full name or your business’s name.',
    '',
    '## Address',
    'Write the address your country asks you to show.',
    '',
    '## Contact',
    'Write an email address or phone number where you can be reached.',
    '',
    '## Registration',
    'Add a company or tax number if you have one and your country asks for it.',
  ].join('\n'),
  shipping: [
    '## When I send orders',
    'Say how soon after buying you post an order.',
    '',
    '## Where I ship and how long it takes',
    'List where you send orders and about how long each takes to arrive.',
    'If you ship to other countries, say who pays import duties.',
    '',
    '## If a parcel is late, lost or damaged',
    'Say what you do, and how buyers tell you.',
    '',
    '## Returns',
    'Say what buyers can send back, for how long, who pays the postage and when they get their money.',
  ].join('\n'),
  other: ['## A heading', 'Write here.'].join('\n'),
};

/**
 * Addresses a policy can't take, as levuche.page or Levuche uses them.
 * Others (robots.txt, sitemap.xml, share pictures) have a dot, which an
 * address here never has.
 */
export const RESERVED_POLICY_SLUGS: ReadonlySet<string> = new Set([
  // The page's affiliate program at /affiliates (#1018), and the buyers'
  // own area (#381). A policy already at one of these keeps showing there.
  'access',
  'account',
  'admin',
  'affiliates',
  'api',
  'app',
  // Selling (#259): the checkout at /buy/<section> (#190) and the order page
  // at /order (#191) on every creator page, and the words a later
  // checkout or download link may need. Reserved before any creator takes
  // them; no page had one when they were added.
  'buy',
  'checkout',
  'download',
  'go',
  'help',
  'login',
  'order',
  'p',
  'policies',
  'preview',
  'report',
  'robots',
  'sitemap',
  'static',
  // Kept for Levuche's own pages for buyers and sellers. A policy or page
  // already at one of these keeps it.
  'accounts',
  'cancel',
  'claim',
  'closed',
  'downloads',
  'earnings',
  'files',
  'inbox',
  'invoice',
  'invoices',
  'logout',
  // The page's members area (#383).
  'members',
  'messages',
  'orders',
  'payment',
  'payments',
  'payouts',
  'purchases',
  'receipt',
  'receipts',
  'request',
  'requests',
  'sign-in',
  'sign-out',
  'signin',
  'signout',
  'stop-emails',
]);

/**
 * `slug` cut to at most `max` characters after a whole word (#289), so a
 * long title's address never ends mid-word or in a dash. A first word
 * longer than `max` is cut where it must be.
 */
function cutSlug(slug: string, max: number): string {
  if (slug.length <= max) return slug;
  const end = slug.slice(0, max + 1).lastIndexOf('-');
  return (end > 0 ? slug.slice(0, end) : slug.slice(0, max)).replace(/-+$/, '');
}

/** "Shipping & Returns!" → "shipping-returns", for a new policy's address. */
export function slugFrom(title: string): string {
  return cutSlug(
    title
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, ''),
    MAX_POLICY_SLUG
  );
}

/**
 * A free address for a new policy, from `base` (a suggested kind's, or
 * one made from its title): `base` itself, or `base-2`, `base-3`… cut
 * after a whole word to make room, each checked by `slugError` before it's
 * offered (#289). The form's own check says why when none is free.
 */
export function freeSlug(base: string, taken: ReadonlySet<string>): string {
  const start = cutSlug(base, MAX_POLICY_SLUG) || 'policy';
  const free = (slug: string) => slugError(slug, taken) === null;
  if (free(start)) return start;
  for (let n = 2; n < 100; n++) {
    const end = `-${n}`;
    const slug = `${cutSlug(start, MAX_POLICY_SLUG - end.length)}${end}`;
    if (free(slug)) return slug;
  }
  return start;
}

/**
 * What's wrong with `slug` as a policy's address, or null when it's fine:
 * small letters, digits and dashes, not one Levuche keeps, and not one of
 * the page's own addresses or another policy's (`taken`). One the policy
 * has already (`own`) stays its own, kept by Levuche since or not.
 */
export function slugError(
  slug: string,
  taken: ReadonlySet<string> = new Set(),
  own: ReadonlySet<string> = new Set()
): string | null {
  if (!slug) return 'Give this policy an address, such as privacy.';
  if (slug.length > MAX_POLICY_SLUG)
    return `Use an address of up to ${MAX_POLICY_SLUG} characters.`;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug))
    return 'Use only small letters, numbers and dashes, such as shipping-and-returns.';
  if (RESERVED_POLICY_SLUGS.has(slug) && !own.has(slug))
    return `${slug} is kept for Levuche. Try another address.`;
  if (taken.has(slug)) return 'Another policy or page has this address.';
  return null;
}

/** The fields of a policy version the creator writes. */
export interface PolicyFields {
  title: string;
  description: string;
  slug: string;
  body: string;
}

export type PolicyFieldErrors = Partial<Record<keyof PolicyFields, string>>;

/** Text from a form field: trimmed, with line breaks kept the same way. */
const text = (value: unknown) =>
  typeof value === 'string' ? value.replace(/\r\n?/g, '\n') : '';

/**
 * Reads a policy's form: a title, a short description, an address and the
 * text. Answers the fields to save, or what to fix in each that can't be.
 */
export function checkPolicyFields(
  form: Partial<Record<string, unknown>>,
  taken: ReadonlySet<string> = new Set(),
  own: ReadonlySet<string> = new Set()
):
  | { fields: PolicyFields; errors?: undefined }
  | { fields?: undefined; errors: PolicyFieldErrors } {
  const fields: PolicyFields = {
    title: text(form.title).replace(/\s+/g, ' ').trim(),
    description: text(form.description).replace(/\s+/g, ' ').trim(),
    slug: text(form.slug).trim().toLowerCase(),
    body: text(form.body).replace(/\s+$/, ''),
  };
  const errors: PolicyFieldErrors = {};
  if (!fields.title) errors.title = 'Give this policy a title.';
  else if (fields.title.length > MAX_POLICY_TITLE)
    errors.title = `Use a title of up to ${MAX_POLICY_TITLE} characters.`;
  if (fields.description.length > MAX_POLICY_DESCRIPTION)
    errors.description = `Use a description of up to ${MAX_POLICY_DESCRIPTION} characters.`;
  const slug = slugError(fields.slug, taken, own);
  if (slug) errors.slug = slug;
  if (fields.body.length > MAX_POLICY_TEXT)
    errors.body = `This is too long. Use up to ${MAX_POLICY_TEXT.toLocaleString('en')} characters.`;
  return Object.keys(errors).length ? { errors } : { fields };
}

/** A note on what changed, trimmed to one line, or null when there's none. */
export function policyNote(value: unknown): string | null {
  const note = text(value).replace(/\s+/g, ' ').trim();
  return note ? note.slice(0, MAX_POLICY_NOTE) : null;
}

/** A date such as "12 Dec 2026", read in UTC so server and browser agree. */
export const policyDay = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

/** Where a policy stands, from its versions and the live page's pin. */
export interface PolicyStanding {
  /** Whether it has a draft. */
  draft: boolean;
  /** Its newest published version, if any. */
  newest: { number: number; publishedAt: string } | null;
  /** The version the live page shows, if any. */
  live: { number: number; publishedAt: string } | null;
}

/**
 * What the Policies list says about a policy: the version on the live page
 * and, when there's something newer, what that is.
 */
export function policyStanding({ draft, newest, live }: PolicyStanding): {
  live: string;
  newer: string | null;
} {
  const onPage = live
    ? `Version ${live.number}, from ${policyDay(live.publishedAt)}`
    : 'Not on your page yet';
  const parts: string[] = [];
  if (newest && (!live || newest.number > live.number))
    parts.push(
      `Version ${newest.number}, published ${policyDay(newest.publishedAt)}${
        live ? ', not on your page yet' : ''
      }`
    );
  if (draft) parts.push('Draft');
  return { live: onPage, newer: parts.length ? parts.join(' · ') : null };
}

/**
 * Where a written policy stands, in one line for its card in Settings:
 * what the live page shows, then anything newer. `linked` says the page
 * also has a link for its kind, which the page shows until this one is on
 * it.
 */
export function policyState(
  { draft, newest, live }: PolicyStanding,
  linked = false
): string {
  const parts: string[] = [];
  if (live) parts.push(`On your page: version ${live.number}`);
  if (newest && (!live || newest.number > live.number))
    parts.push(`Version ${newest.number} is published, not on your page yet`);
  if (draft)
    parts.push(
      live || newest
        ? 'You’re writing a new draft'
        : 'Draft, not on your page yet'
    );
  let line = parts.join('. ');
  if (linked && !live)
    line += '. Until it is, your page shows your link instead';
  return `${line}.`;
}

/** Each starting hint line, with the heading it sits under. */
const STARTING_HINTS: ReadonlyMap<string, string> = new Map(
  Object.values(STARTING_TEXT).flatMap((text) => {
    let heading = '';
    return text.split('\n').flatMap((line): [string, string][] => {
      if (line.startsWith('## ')) heading = line.slice(3);
      else if (line.trim()) return [[line.trim(), heading]];
      return [];
    });
  })
);

/**
 * The headings whose starting hint is still in a policy's text (#517), in
 * order: a policy published with them would show visitors instructions
 * meant for the creator. Empty once every hint is replaced.
 */
export function hintsLeft(body: string): string[] {
  const headings = body.split('\n').flatMap((line) => {
    const heading = STARTING_HINTS.get(line.trim());
    return heading === undefined ? [] : [heading];
  });
  return [...new Set(headings)];
}

/** Why a policy with hints left can't be published, in the creator's words. */
export function hintsLeftWords(headings: readonly string[]): string {
  const named = headings.map((heading) => `“${heading}”`);
  const list =
    named.length > 1
      ? `${named.slice(0, -1).join(', ')} and ${named.at(-1)}`
      : named[0];
  return `Write your own words in place of the starting hints first. Still to write: ${list}.`;
}
