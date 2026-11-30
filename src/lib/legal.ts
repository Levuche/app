/*
 * A creator's own policies (#10): links to their Privacy policy, Terms,
 * Refund policy and Legal notice, which their page shows before Levuche's
 * own terms, privacy and cookie policy. Kept on the site (`sites.legal`)
 * and published with the rest of the draft (docs/SITES.md "Policies").
 *
 * Plain data and functions with no imports, so they run on the server, in
 * the sites Worker and in plain Node tests. Every check takes the page's
 * own link check (@levuche/ui's isSafeHref) as `isSafe`, so a link here is
 * never looser than any other link on a creator's page.
 */

/** The policies a creator can link to, in the order the footer lists them. */
export const LEGAL_KINDS = ['privacy', 'terms', 'refund', 'notice'] as const;
export type LegalKind = (typeof LEGAL_KINDS)[number];

/** A site's policy links, by kind. A kind with no link is left out. */
export type LegalLinks = Partial<Record<LegalKind, string>>;

/** Each policy's name, on the page and in the app. */
export const LEGAL_LABELS: Record<LegalKind, string> = {
  privacy: 'Privacy policy',
  terms: 'Terms',
  refund: 'Refund policy',
  notice: 'Legal notice',
};

/** What each policy is for, under its box in the app. */
export const LEGAL_HINTS: Record<LegalKind, string> = {
  privacy:
    'How you use what visitors share with you, such as their email address. Add it before your page has a form, a newsletter or a shop.',
  terms: 'Your rules for buying from you. Shown above the buy button.',
  refund:
    'When buyers can get their money back. Shown above the buy button, beside your Terms.',
  notice:
    'Who runs this page and how to reach you, where your country asks for one.',
};

/** The longest policy link kept. */
export const MAX_LEGAL_HREF = 500;

/** A link check, such as @levuche/ui's isSafeHref. */
export type HrefCheck = (href: string) => boolean;

/**
 * Levuche's own policies on levuche.com, in small print at the foot of every
 * creator page, after the creator's own. A creator can't remove them.
 */
export const LEVUCHE_LEGAL: ReadonlyArray<{ label: string; href: string }> = [
  { label: 'Levuche Terms', href: 'https://levuche.com/terms' },
  { label: 'Levuche Privacy', href: 'https://levuche.com/privacy' },
  { label: 'Cookie policy', href: 'https://levuche.com/cookies' },
];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * True for a full https link to a page on another site that `isSafe` also
 * passes: no spaces, a host with a dot, at most MAX_LEGAL_HREF long.
 */
export function isLegalHref(href: unknown, isSafe: HrefCheck): href is string {
  if (typeof href !== 'string') return false;
  const value = href.trim();
  if (!value || value.length > MAX_LEGAL_HREF || /\s/.test(value)) return false;
  if (!/^https:\/\//i.test(value) || !isSafe(value)) return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      url.hostname.includes('.') &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

/** The policy links in `value` that pass, kinds Levuche doesn't know left out. */
export function readLegal(value: unknown, isSafe: HrefCheck): LegalLinks {
  if (!isRecord(value)) return {};
  const links: LegalLinks = {};
  for (const kind of LEGAL_KINDS) {
    const href = value[kind];
    if (isLegalHref(href, isSafe)) links[kind] = href.trim();
  }
  return links;
}

export interface LegalLink {
  kind: LegalKind;
  label: string;
  href: string;
}

/** The links of `kinds` the site has, in that order, with their names. */
function pick(
  value: unknown,
  isSafe: HrefCheck,
  kinds: readonly LegalKind[]
): LegalLink[] {
  const links = readLegal(value, isSafe);
  return kinds.flatMap((kind) => {
    const href = links[kind];
    return href ? [{ kind, label: LEGAL_LABELS[kind], href }] : [];
  });
}

/** Every policy link the site has, for the footer, in LEGAL_KINDS order. */
export const legalLinks = (value: unknown, isSafe: HrefCheck) =>
  pick(value, isSafe, LEGAL_KINDS);

/** The Terms and Refund policy, for just above a buy button. */
export const checkoutLinks = (value: unknown, isSafe: HrefCheck) =>
  pick(value, isSafe, ['terms', 'refund']);

/** The Privacy policy, for beside a form or a newsletter sign-up. */
export const formLinks = (value: unknown, isSafe: HrefCheck) =>
  pick(value, isSafe, ['privacy']);

/** What the policies form sends: one text per kind. */
export type LegalForm = Record<LegalKind, string>;

export const emptyLegalForm = (links: LegalLinks = {}): LegalForm =>
  Object.fromEntries(
    LEGAL_KINDS.map((kind) => [kind, links[kind] ?? ''])
  ) as LegalForm;

/**
 * Reads the policies form: an empty box takes that link off, anything else
 * has to be a full https link. Answers the links to keep, or what to fix in
 * each box that can't be kept.
 */
export function checkLegalForm(
  form: Partial<Record<string, unknown>>,
  isSafe: HrefCheck
):
  | { links: LegalLinks; errors?: undefined }
  | { links?: undefined; errors: Partial<Record<LegalKind, string>> } {
  const links: LegalLinks = {};
  const errors: Partial<Record<LegalKind, string>> = {};
  for (const kind of LEGAL_KINDS) {
    const raw = form[kind];
    const value = typeof raw === 'string' ? raw.trim() : '';
    if (!value) continue;
    if (value.length > MAX_LEGAL_HREF)
      errors[kind] =
        `This link is too long. Use one of up to ${MAX_LEGAL_HREF} characters.`;
    else if (!isLegalHref(value, isSafe))
      errors[kind] =
        'Use a full link to the page, starting with https://, such as https://yoursite.com/privacy.';
    else links[kind] = value;
  }
  return Object.keys(errors).length ? { errors } : { links };
}

/** What a block asks of visitors: their money, their details, or neither. */
export type DetailsKind = 'sells' | 'collects' | null;

/**
 * Whether a block sells (takes a payment) or collects visitors' details (a
 * form or a newsletter sign-up), from its @levuche/ui registry entry: the
 * props the app fills in say so (`onSubmit` for a form, `sellState` or
 * `renderBuy` for a buy button).
 */
export function detailsKindOf(
  info: { group: string; appOnly: readonly string[] } | undefined
): DetailsKind {
  if (!info) return null;
  const sells =
    info.appOnly.includes('sellState') ||
    info.appOnly.includes('renderBuy') ||
    (info.group === 'selling' && info.appOnly.includes('onSubmit'));
  if (sells) return 'sells';
  return info.appOnly.includes('onSubmit') ? 'collects' : null;
}

/**
 * A policy written in Levuche, as much as the checks here need: its kind
 * and its newest published version, if it has one (PolicySummary in
 * src/lib/policy-store.ts).
 */
export interface WrittenPolicy {
  kind: string;
  newest: object | null;
}

/**
 * How many policies the site has, for First steps: the written ones, and
 * the links for kinds it hasn't written, as the footer shows them.
 */
export function policyCount(
  legal: unknown,
  isSafe: HrefCheck,
  written: readonly Pick<WrittenPolicy, 'kind'>[] = []
): number {
  const kinds = new Set(written.map((one) => one.kind));
  return (
    written.length +
    legalLinks(legal, isSafe).filter((one) => !kinds.has(one.kind)).length
  );
}

/**
 * What the creator is reminded of before publishing: a page that sells or
 * collects visitors' details with no Privacy policy, linked or written, to
 * show. A written one counts once a version of it is published, as only
 * those go out with the page. A reminder, never a block on publishing.
 * Null when there's nothing to say.
 */
export function privacyReminder(
  blockTypes: readonly string[],
  legal: unknown,
  kindOf: (type: string) => DetailsKind,
  isSafe: HrefCheck,
  written: readonly WrittenPolicy[] = []
): 'sells' | 'collects' | null {
  if (formLinks(legal, isSafe).length) return null;
  if (written.some((one) => one.kind === 'privacy' && one.newest)) return null;
  const kinds = blockTypes.map(kindOf);
  if (kinds.includes('sells')) return 'sells';
  return kinds.includes('collects') ? 'collects' : null;
}
