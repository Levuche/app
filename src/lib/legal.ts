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

/**
 * A link to a page of the creator's own that isn't one of LEGAL_KINDS, such
 * as Shipping or House rules, with the title the footer shows for it.
 */
export interface CustomLink {
  /** Picks it out to change or remove; small letters and digits. */
  id: string;
  title: string;
  href: string;
}

/**
 * A site's policy links, by kind (a kind with no link is left out), then
 * links to other pages of the creator's own (`custom`), in their order.
 */
export type LegalLinks = Partial<Record<LegalKind, string>> & {
  custom?: CustomLink[];
  /**
   * The creator's own footer (C13): small links, copyright and credits.
   * Read and written with src/lib/footer.ts (readFooter, withFooter);
   * readLegal leaves it out, and withLegalLink keeps it as saved.
   */
  footer?: Record<string, unknown>;
  /**
   * How buyers reach the seller: the email and the address they see, and
   * who sells by law (legal name, person or business; #1554).
   * Read and written with src/lib/seller-contact.ts (readSellerContact,
   * withSellerContact); readLegal leaves it out, and every other save
   * keeps it as saved.
   */
  contact?: Record<string, unknown>;
};

/** The most links to other pages a site keeps. */
export const MAX_CUSTOM_LINKS = 10;
/** The longest title of a link to another page. */
export const MAX_CUSTOM_TITLE = 80;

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
 * Levuche's own policies, in small print at the foot of every creator page,
 * after the creator's own. A creator can't remove them. `website` is the
 * environment's website, with no slash at the end: levuche.com for
 * production pages, dev.levuche.com for dev pages (#292).
 */
export const levucheLegal = (
  website: string,
  words: Pick<FooterPolicyWords, LevucheLegalWord> = ENGLISH_FOOTER_WORDS
): ReadonlyArray<{ label: string; href: string }> => [
  { label: words.levucheTerms, href: `${website}/terms` },
  { label: words.levuchePrivacy, href: `${website}/privacy` },
  { label: words.cookiePolicy, href: `${website}/cookies` },
];

/**
 * The page-words key (@levuche/ui's `props` group) that names each kind of
 * the creator's own policy links in their page's footer, in the page's
 * language (#10).
 */
export const LEGAL_WORD_KEYS = {
  privacy: 'privacyPolicy',
  terms: 'termsPolicy',
  refund: 'refundPolicy',
  notice: 'legalNotice',
} as const satisfies Record<LegalKind, string>;

type LevucheLegalWord = 'levucheTerms' | 'levuchePrivacy' | 'cookiePolicy';

/**
 * The footer's policy words, as @levuche/ui's page words (`props`) give
 * them in the page's language. Kept as a plain type so node's tests need no ui.
 */
export type FooterPolicyWords = Record<
  (typeof LEGAL_WORD_KEYS)[LegalKind] | LevucheLegalWord,
  string
>;

/** The footer's policy words in English, as ui's WORDS_EN has them. */
export const ENGLISH_FOOTER_WORDS: FooterPolicyWords = {
  privacyPolicy: 'Privacy policy',
  termsPolicy: 'Terms',
  refundPolicy: 'Refund policy',
  legalNotice: 'Legal notice',
  levucheTerms: 'Levuche Terms',
  levuchePrivacy: 'Levuche Privacy',
  cookiePolicy: 'Cookie policy',
};

/**
 * The creator's linked policies named in the page's language (#10): a
 * German page's footer says "Impressum", not "Legal notice". Only the
 * kinds' own names change; a page the creator wrote keeps its title.
 */
export const inPageLanguage = (
  links: LegalLink[],
  words: Pick<FooterPolicyWords, (typeof LEGAL_WORD_KEYS)[LegalKind]>
): LegalLink[] =>
  links.map((one) => ({ ...one, label: words[LEGAL_WORD_KEYS[one.kind]] }));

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

const CUSTOM_ID = /^[a-z0-9]{1,24}$/;

/**
 * The links to other pages in `value` that pass: an id, a title of up to
 * MAX_CUSTOM_TITLE and a link isLegalHref passes, the first
 * MAX_CUSTOM_LINKS of them, each id once.
 */
export function customLinks(value: unknown, isSafe: HrefCheck): CustomLink[] {
  if (!isRecord(value) || !Array.isArray(value.custom)) return [];
  const seen = new Set<string>();
  const links: CustomLink[] = [];
  for (const one of value.custom) {
    if (!isRecord(one)) continue;
    const { id, title, href } = one;
    if (typeof id !== 'string' || !CUSTOM_ID.test(id) || seen.has(id)) continue;
    if (typeof title !== 'string') continue;
    const name = title.replace(/\s+/g, ' ').trim();
    if (!name || name.length > MAX_CUSTOM_TITLE) continue;
    if (!isLegalHref(href, isSafe)) continue;
    seen.add(id);
    links.push({ id, title: name, href: href.trim() });
    if (links.length === MAX_CUSTOM_LINKS) break;
  }
  return links;
}

/** The policy links in `value` that pass, kinds Levuche doesn't know left out. */
export function readLegal(value: unknown, isSafe: HrefCheck): LegalLinks {
  if (!isRecord(value)) return {};
  const links: LegalLinks = {};
  for (const kind of LEGAL_KINDS) {
    const href = value[kind];
    if (isLegalHref(href, isSafe)) links[kind] = href.trim();
  }
  const custom = customLinks(value, isSafe);
  if (custom.length) links.custom = custom;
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

/**
 * True when a page that sells has both a Terms and a Refund policy, each
 * written (one of `written`, the policy kinds the page version shows) or
 * linked. The buy page says the buyer agrees to both, so without them it
 * takes no orders (app#815). The publish check asks the same (gates.ts).
 */
export function hasCheckoutPolicies(
  legal: unknown,
  written: readonly string[],
  isSafe: HrefCheck
): boolean {
  const linked = new Set(checkoutLinks(legal, isSafe).map((one) => one.kind));
  return (['terms', 'refund'] as const).every(
    (kind) => linked.has(kind) || written.includes(kind)
  );
}

/** The Privacy policy, for beside a form or a newsletter sign-up. */
export const formLinks = (value: unknown, isSafe: HrefCheck) =>
  pick(value, isSafe, ['privacy']);

/** True for one of the four kinds a page can link (LEGAL_KINDS). */
export const isLegalKind = (value: unknown): value is LegalKind =>
  LEGAL_KINDS.includes(value as LegalKind);

/**
 * Reads a link a creator pasted for one of their policies: it has to be a
 * full https link isLegalHref passes. Answers the link, or what to fix.
 */
export function checkLegalHref(
  value: unknown,
  isSafe: HrefCheck
): { href: string; error?: undefined } | { href?: undefined; error: string } {
  const href = typeof value === 'string' ? value.trim() : '';
  if (!href)
    return {
      error:
        'Paste the link to yours, starting with https://, or choose Write one here.',
    };
  if (href.length > MAX_LEGAL_HREF)
    return {
      error: `This link is too long. Use one of up to ${MAX_LEGAL_HREF} characters.`,
    };
  if (!isLegalHref(href, isSafe))
    return {
      error:
        'Use a full link to the page, starting with https://, such as https://yoursite.com/privacy.',
    };
  return { href };
}

/**
 * `links` with one link set, changed or taken off (`href` null): one of
 * the four kinds by name, or a link to another page by its id. A new
 * other page goes at the end with `id` and `title`. Answers null when that
 * other page isn't there to change, or there are MAX_CUSTOM_LINKS already.
 */
export function withLegalLink(
  links: LegalLinks,
  slot: LegalKind | { id: string; title?: string },
  href: string | null
): LegalLinks | null {
  const next: LegalLinks = { ...links };
  if (typeof slot === 'string') {
    if (href) next[slot] = href;
    else delete next[slot];
    return next;
  }
  const custom = [...(links.custom ?? [])];
  const at = custom.findIndex((one) => one.id === slot.id);
  if (!href) {
    if (at < 0) return null;
    custom.splice(at, 1);
  } else if (at >= 0) {
    custom[at] = {
      ...custom[at],
      title: slot.title ?? custom[at].title,
      href,
    };
  } else {
    if (!slot.title || custom.length >= MAX_CUSTOM_LINKS) return null;
    custom.push({ id: slot.id, title: slot.title, href });
  }
  if (custom.length) next.custom = custom;
  else delete next.custom;
  return next;
}

/** What a block asks of visitors: their money, their details, or neither. */
export type DetailsKind = 'sells' | 'collects' | null;

/**
 * Whether a block sells (takes a payment) or collects visitors' details (a
 * form or a newsletter sign-up), from its @levuche/ui registry entry: the
 * props the app fills in say what it can do (`onSubmit` for a form,
 * `sellState` or `renderBuy` for a buy button).
 *
 * `linked` says whether the block is linked to a real product
 * (`sellsProduct` in src/lib/blocks.ts). A block that can sell but isn't
 * linked sells nothing: a booking or membership card with a typed price and
 * a link elsewhere takes no payment here (B4). Left out when the caller
 * can't tell, as for a block that sells without a product setting: then a
 * block that can sell counts as selling, as before.
 */
export function detailsKindOf(
  info: { group: string; appOnly: readonly string[] } | undefined,
  linked?: boolean
): DetailsKind {
  if (!info) return null;
  const sellingForm =
    info.group === 'selling' && info.appOnly.includes('onSubmit');
  const canSell =
    info.appOnly.includes('sellState') ||
    info.appOnly.includes('renderBuy') ||
    sellingForm;
  if (canSell && linked !== false) return 'sells';
  // A checkout form with nothing to sell asks for nothing either.
  return info.appOnly.includes('onSubmit') && !sellingForm ? 'collects' : null;
}

/** The words of the reminder to add a Privacy policy, by why it shows. */
export const PRIVACY_REMINDER_WORDS = {
  sells:
    'Your page sells to visitors. Add your Privacy policy before it goes live, so buyers know how you use their details.',
  collects:
    'Your page asks visitors for their details. Add your Privacy policy before it goes live, so they know how you use them.',
} as const;

/**
 * A policy written in Levuche, as much as the checks here need: its kind
 * and its newest published version, if it has one (PolicySummary in
 * src/lib/policy-store.ts).
 */
export interface WrittenPolicy {
  kind: string;
  newest: object | null;
  /** It has a draft waiting to be published. */
  draft?: boolean;
}

/**
 * How many policies the site has, for First steps, as its footer shows
 * them once published: the written ones with a published version (a draft
 * never goes out), the links for kinds none of those covers, and the
 * links to other pages.
 */
export function policyCount(
  legal: unknown,
  isSafe: HrefCheck,
  written: readonly WrittenPolicy[] = []
): number {
  const published = written.filter((one) => one.newest);
  const kinds = new Set(published.map((one) => one.kind));
  return (
    published.length +
    legalLinks(legal, isSafe).filter((one) => !kinds.has(one.kind)).length +
    customLinks(legal, isSafe).length
  );
}

/**
 * What the Publish screen says to a page that shows prices without a Refund
 * policy or a Legal notice (#664; owner, 24 Dec 2026), by what's missing. A
 * reminder like the Privacy policy's, never a block. Whether the law asks a
 * creator for a Legal notice depends on where they are, so it says so.
 */
export const PRICE_REMINDER_WORDS = {
  both: 'Your page shows prices. Add a Refund policy, so buyers know when they can get their money back, and a Legal notice, if your country asks for one.',
  refund:
    'Your page shows prices. Add a Refund policy, so buyers know when they can get their money back.',
  notice:
    'Your page shows prices. If your country asks sellers for a Legal notice, add yours.',
} as const;

/**
 * Which of the two a page that shows prices has no link and no published
 * written policy for, or null when it has both. The caller says whether it
 * shows prices (showsOwnPrice in src/lib/shown-prices.ts).
 */
export function priceReminder(
  legal: unknown,
  isSafe: HrefCheck,
  written: readonly WrittenPolicy[] = []
): keyof typeof PRICE_REMINDER_WORDS | null {
  const linked = readLegal(legal, isSafe);
  const has = (kind: 'refund' | 'notice') =>
    Boolean(linked[kind]) ||
    written.some((one) => one.kind === kind && one.newest);
  if (has('refund')) return has('notice') ? null : 'notice';
  return has('notice') ? 'refund' : 'both';
}

/** A section as the reminder reads it: its type and saved settings. */
export interface ReminderBlock {
  type: string;
  props?: unknown;
}

/**
 * What the creator is reminded of before publishing: a page that sells or
 * collects visitors' details with no Privacy policy, linked or written, to
 * show. A written one counts once a version of it is published, as only
 * those go out with the page. `kindOf` reads each section as saved, so a
 * section that could sell counts only once it's linked to a product. A
 * reminder, never a block on publishing. Null when there's nothing to say.
 */
export function privacyReminder(
  blocks: readonly ReminderBlock[],
  legal: unknown,
  kindOf: (block: ReminderBlock) => DetailsKind,
  isSafe: HrefCheck,
  written: readonly WrittenPolicy[] = []
): 'sells' | 'collects' | null {
  if (formLinks(legal, isSafe).length) return null;
  if (written.some((one) => one.kind === 'privacy' && one.newest)) return null;
  const kinds = blocks.map(kindOf);
  if (kinds.includes('sells')) return 'sells';
  return kinds.includes('collects') ? 'collects' : null;
}
