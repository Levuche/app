/*
 * A creator's own footer (C13): a row of small links (other pages, a handle,
 * an email), a copyright line and their own credits, at the foot of every
 * page of the site, above their policy links and "Made with Levuche".
 * Kept beside the policy links in `sites.legal`, under `footer`, so it is
 * saved with the draft, goes live with the next publish, and reaches every
 * place that already draws the footer (SiteFooter) with no new column. The
 * fields and the cleaning come from @levuche/ui (FOOTER_SETTINGS,
 * FOOTER_LAYOUT_SETTING, cleanFooter), so the Settings screen, the agent's
 * set_footer and the page agree on what a footer holds.
 */
import {
  cleanFooter,
  FOOTER_LAYOUT_SETTING,
  FOOTER_LAYOUTS,
  FOOTER_LINK_LIMIT,
  FOOTER_SETTINGS,
  FOOTER_TEXT_LIMIT,
  type FooterContent,
  type FooterLink,
  isSafeHref,
  MAX_FOOTER_LINKS,
} from '@levuche/ui';
import type { LegalLinks } from './legal.ts';

export type { FooterContent };

/** The fields the Settings screen shows and set_footer takes, in order. */
export const FOOTER_FIELDS = [...FOOTER_SETTINGS, FOOTER_LAYOUT_SETTING];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The site's footer as saved (`sites.legal` or a published version's legal), cleaned. */
export const readFooter = (legal: unknown): FooterContent =>
  isRecord(legal) ? cleanFooter(legal.footer) : {};

/**
 * The site's policy links with `footer` in place of the old one, or without
 * one when it has nothing in it. Everything else is kept as saved.
 */
export function withFooter(
  links: LegalLinks,
  footer: FooterContent
): LegalLinks {
  const next: LegalLinks = { ...links };
  const clean = cleanFooter(footer);
  if (Object.keys(clean).length) next.footer = clean;
  else delete next.footer;
  return next;
}

/**
 * Checks a footer as typed or sent: every small link needs words of up to
 * FOOTER_LINK_LIMIT and an address the page can open, the copyright line
 * and credits are up to FOOTER_TEXT_LIMIT, the layout is one of
 * FOOTER_LAYOUTS, and the line above (`divider`) is on or off; only off is
 * saved, so a footer saved before it keeps its line. Answers the footer to save, or what to fix, by field.
 * Where the editor would quietly drop a bad link, this says so, so neither
 * the creator nor an agent loses one without knowing.
 */
export function checkFooter(
  value: unknown
):
  | { footer: FooterContent; errors?: undefined }
  | { footer?: undefined; errors: Record<string, string> } {
  if (!isRecord(value)) return { errors: { footer: 'Send the footer.' } };
  const errors: Record<string, string> = {};
  const menu: FooterLink[] = [];
  if (value.menu !== undefined && value.menu !== null) {
    if (!Array.isArray(value.menu)) {
      errors.menu = 'Small links are a list of words and an address.';
    } else if (value.menu.length > MAX_FOOTER_LINKS) {
      errors.menu = `Up to ${MAX_FOOTER_LINKS} small links.`;
    } else {
      value.menu.forEach((one, i) => {
        const at = `menu.${i}`;
        if (!isRecord(one)) {
          errors[at] = 'Give each link words and an address.';
          return;
        }
        const label =
          typeof one.label === 'string'
            ? one.label.replace(/\s+/g, ' ').trim()
            : '';
        const href = typeof one.href === 'string' ? one.href.trim() : '';
        if (!label) errors[`${at}.label`] = 'Give this link some words.';
        else if (label.length > FOOTER_LINK_LIMIT)
          errors[`${at}.label`] =
            `Use up to ${FOOTER_LINK_LIMIT} characters for a link's words.`;
        if (!href) errors[`${at}.href`] = 'Give this link an address.';
        else if (!isSafeHref(href))
          errors[`${at}.href`] =
            'Use a full address such as https://yoursite.com, a page of yours such as /guides, or mailto: with an email.';
        if (label && href) menu.push({ label, href });
      });
    }
  }
  const text = (name: 'copyright' | 'credits') => {
    const raw = value[name];
    if (raw === undefined || raw === null) return '';
    if (typeof raw !== 'string') {
      errors[name] = 'This is text.';
      return '';
    }
    const line = raw.replace(/\s+/g, ' ').trim();
    if (line.length > FOOTER_TEXT_LIMIT)
      errors[name] = `Use up to ${FOOTER_TEXT_LIMIT} characters.`;
    return line;
  };
  const copyright = text('copyright');
  const credits = text('credits');
  const layout = value.layout;
  if (
    layout !== undefined &&
    layout !== null &&
    !FOOTER_LAYOUTS.includes(layout as (typeof FOOTER_LAYOUTS)[number])
  )
    errors.layout = `Layout is one of ${FOOTER_LAYOUTS.join(', ')}.`;
  const divider = value.divider;
  if (divider !== undefined && divider !== null && typeof divider !== 'boolean')
    errors.divider = 'The line above is on (true) or off (false).';
  if (Object.keys(errors).length) return { errors };
  return {
    footer: cleanFooter({
      ...(menu.length ? { menu } : {}),
      ...(copyright ? { copyright } : {}),
      ...(credits ? { credits } : {}),
      ...(layout && layout !== 'spread' ? { layout } : {}),
      ...(divider === false ? { divider: false } : {}),
    }),
  };
}

/**
 * What CreatorFooter takes for the site's footer: the small links, with a
 * page of the site's own ("/guides") starting at `base`, as the policy
 * links do, the copyright and credits, `align` center for that layout,
 * and `divider` false when the creator turned the line above off.
 */
export function footerProps(footer: FooterContent, base = '') {
  return {
    ...(footer.menu
      ? {
          menu: footer.menu.map((link) => ({
            label: link.label,
            href: /^\/(?![/\\])/.test(link.href)
              ? `${base}${link.href}`
              : link.href,
          })),
        }
      : {}),
    ...(footer.copyright ? { copyright: footer.copyright } : {}),
    ...(footer.credits ? { credits: footer.credits } : {}),
    ...(footer.layout === 'center' ? { align: 'center' as const } : {}),
    ...(footer.divider === false ? { divider: false } : {}),
  };
}

/**
 * One line for the Settings row: what the footer shows now. `madeWith` is
 * false on a page that hides the badge and "Made with Levuche" (#659).
 */
export function footerSummary(footer: FooterContent, madeWith = true): string {
  const parts = [
    footer.menu?.length
      ? `${footer.menu.length} small link${footer.menu.length > 1 ? 's' : ''}`
      : '',
    footer.copyright ? 'copyright' : '',
    footer.credits ? 'credits' : '',
  ].filter(Boolean);
  if (!parts.length)
    return madeWith
      ? 'Only your policies and Made with Levuche'
      : 'Only your policies';
  const listed =
    parts.length > 1
      ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
      : parts[0];
  return listed.charAt(0).toUpperCase() + listed.slice(1);
}
