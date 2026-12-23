/*
 * See what buyers see (#189, BuyerPreviewFlow): what the creator's preview
 * of a selling section's buyer journey needs, worked out the way the buy
 * page (sites/src/render.tsx) works it out, so the preview and the live
 * page can't disagree. Plain data and functions, for node's test runner.
 */
import { type HrefCheck, legalLinks } from '../legal.ts';

/** A written policy, as the policy store lists it. */
export interface PreviewPolicy {
  kind: string;
  slug: string;
  /** Its newest published version; null while it's only a draft. */
  newest: object | null;
}

export type PreviewPolicyKind = 'terms' | 'refund' | 'privacy' | 'shipping';

/**
 * The page's Terms, Refund and Privacy policy addresses, as the buy page
 * links them: a written policy at its address on the page (once it has a
 * published version), else the link the creator pasted, else none.
 * `base` is the live page's address, with https and no slash at the end;
 * `isSafe` is ui's isSafeHref, passed in so node's tests need no ui.
 */
export function previewPolicyHrefs(
  legal: unknown,
  written: readonly PreviewPolicy[],
  base: string,
  isSafe: HrefCheck
): Partial<Record<PreviewPolicyKind, string>> {
  const linked = legalLinks(legal, isSafe);
  const hrefs: Partial<Record<PreviewPolicyKind, string>> = {};
  for (const kind of ['terms', 'refund', 'privacy', 'shipping'] as const) {
    const own = written.find(
      (one) => one.kind === kind && one.newest !== null && one.slug
    );
    const href = own
      ? `${base}/${own.slug}`
      : linked.find((one) => one.kind === kind)?.href;
    if (href) hrefs[kind] = href;
  }
  return hrefs;
}

/**
 * The seller's name a buyer reads, as the buy page picks it: the name the
 * seller gave Buildbase, else the page's name.
 */
export const previewSeller = (sellerName: string | null, pageName: string) =>
  sellerName?.trim() || pageName;
