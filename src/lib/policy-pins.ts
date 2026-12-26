/*
 * The policies a page shows to visitors (#10): the versions a published
 * page version pins, read by levuche.page, reports and the footer; and the
 * newest version of each, drafts included, for the private preview link.
 * Plain TS with no React, so the sites Worker can use it too.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { LEGAL_KINDS } from './legal.ts';
import type { PolicyKind } from './policies.ts';

/** One policy as a visitor reads it, at the version a page shows. */
export interface ShownPolicy {
  policyId: string;
  kind: PolicyKind;
  title: string;
  description: string;
  /** Its address after the page's handle, such as 'privacy'. */
  slug: string;
  /** The text, in @levuche/ui's rich text format with headings. */
  body: string;
  /** Null for a draft (the preview link only). */
  number: number | null;
  /** When it was published; null for a draft. */
  publishedAt: string | null;
}

/** One a published version pins, with that policy version's own id. */
export interface PinnedPolicy extends ShownPolicy {
  versionId: string;
}

const SHOWN = `p.id AS policyId, coalesce(p.topic, p.kind) AS kind, pv.title, pv.description, pv.slug,
  pv.body, pv.number, pv.published_at AS publishedAt`;

/** The policy versions a page version shows, in footer order. */
export async function pinnedPolicies(
  db: D1Database,
  siteId: string,
  version: number
): Promise<PinnedPolicy[]> {
  const { results } = await db
    .prepare(
      `SELECT ${SHOWN}, pv.id AS versionId
       FROM version_policies vp
       JOIN policies p ON p.id = vp.policy_id
       JOIN policy_versions pv ON pv.id = vp.policy_version_id
       WHERE vp.site_id = ?1 AND vp.version = ?2
       ORDER BY p.position, p.created_at`
    )
    .bind(siteId, version)
    .all<PinnedPolicy>();
  return results;
}

/**
 * Where a policy the page shows lives now, when `slug` was its address in
 * an earlier published version: a live policy whose address changed keeps
 * its old one, which sends visitors on (#10). Null when no shown policy
 * ever had it.
 */
export async function movedPolicy(
  db: D1Database,
  siteId: string,
  version: number,
  slug: string
): Promise<string | null> {
  const row = await db
    .prepare(
      `SELECT now.slug FROM version_policies vp
       JOIN policy_versions now ON now.id = vp.policy_version_id
       JOIN policy_versions old ON old.policy_id = vp.policy_id
         AND old.status = 'published' AND old.slug = ?3
       WHERE vp.site_id = ?1 AND vp.version = ?2 AND now.slug != ?3
       LIMIT 1`
    )
    .bind(siteId, version, slug)
    .first<{ slug: string }>();
  return row?.slug ?? null;
}

/**
 * Each policy's newest version, its draft where it has one, for the
 * private preview link (#21): what the page would show once both are
 * published. Removed policies are left out.
 */
export async function newestPolicies(
  db: D1Database,
  siteId: string
): Promise<ShownPolicy[]> {
  const { results } = await db
    .prepare(
      `SELECT ${SHOWN}
       FROM policies p
       JOIN policy_versions pv ON pv.id = (
         SELECT id FROM policy_versions
         WHERE policy_id = p.id
         ORDER BY status = 'draft' DESC, number DESC
         LIMIT 1
       )
       WHERE p.site_id = ?1 AND p.removed_at IS NULL
       ORDER BY p.position, p.created_at`
    )
    .bind(siteId)
    .all<ShownPolicy>();
  return results;
}

/** A link in the page's footer. */
export interface FooterLink {
  label: string;
  href: string;
}

/**
 * The footer's policy links (#10), in the order Settings lists them: the
 * four kinds in LEGAL_KINDS order (Privacy policy, Terms, Refund policy,
 * Legal notice), each the written one when the page shows one at
 * `${base}/${slug}` or else the creator's link to their own; then the
 * other written pages the page shows; then links to the creator's other
 * pages (`custom`).
 */
export function footerPolicyLinks(
  shown: Pick<ShownPolicy, 'kind' | 'title' | 'slug'>[],
  linked: { kind: string; label: string; href: string }[],
  base: string,
  custom: { title: string; href: string }[] = []
): FooterLink[] {
  const page = (one: Pick<ShownPolicy, 'title' | 'slug'>) => ({
    label: one.title,
    href: `${base}/${one.slug}`,
  });
  const kinds: FooterLink[] = LEGAL_KINDS.flatMap((kind) => {
    const written = shown.find((one) => one.kind === kind);
    if (written) return [page(written)];
    const link = linked.find((one) => one.kind === kind);
    return link ? [{ label: link.label, href: link.href }] : [];
  });
  return [
    ...kinds,
    ...shown
      .filter((one) => !(LEGAL_KINDS as readonly string[]).includes(one.kind))
      .map(page),
    ...custom.map(({ title, href }) => ({ label: title, href })),
  ];
}

/** What a form shows under it about visitors' details (#10, #662). */
export interface FormPrivacy extends FooterLink {
  /** True when it's Levuche's policy, because the page has none. */
  levuche?: boolean;
  /**
   * True for the creator's link to a policy kept elsewhere: it has no title
   * of its own, so it's named in the page's language (#1335).
   */
  linked?: boolean;
}

/**
 * The line under a form (#662): the page's own Privacy policy
 * (privacyPolicyLink), or, when the creator has none, Levuche's on this
 * environment's website, so a visitor is never asked for details with no
 * notice at all. Publishing is never stopped for it.
 */
export function formPrivacyLink(
  own: FormPrivacy | null,
  website: string
): FormPrivacy {
  return (
    own ?? {
      label: 'Levuche Privacy',
      href: `${website.replace(/\/+$/, '')}/privacy`,
      levuche: true,
    }
  );
}

/**
 * The page's Privacy policy, for under its forms and newsletter sign-ups
 * (#10): a written one at its address on the page, else the link the
 * creator pasted, as the footer has it. Null when there's neither.
 */
export function privacyPolicyLink(
  shown: Pick<ShownPolicy, 'kind' | 'title' | 'slug'>[],
  linked: { kind: string; label: string; href: string }[],
  base: string
): FormPrivacy | null {
  const written = shown.some((one) => one.kind === 'privacy');
  const [link] = footerPolicyLinks(
    shown.filter((one) => one.kind === 'privacy'),
    linked.filter((one) => one.kind === 'privacy'),
    base
  );
  if (!link) return null;
  return written ? link : { ...link, linked: true };
}
