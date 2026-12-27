// The features the app knows as Buildbase add-ons, and the four section
// packs' names. Section packs (#196) aren't sold any more: every section the
// panel offers is free, and the screens for buying a pack are gone (owner,
// 27 Dec 2026). Buildbase can still send an event about a `pack-<name>`
// add-on, so the billing events keep knowing one (src/lib/billing-events.ts).
// Plain functions with no Buildbase client and no @levuche/ui.
import { NO_BADGE_FEATURE, PAGES_FEATURE, SITE_FEATURE } from './billing.ts';
import { DOMAIN_FEATURE } from './domains.ts';

/** The packs Buildbase may still name. */
export const PACKS = ['growth', 'media', 'feeds', 'developer'] as const;
export type Pack = (typeof PACKS)[number];

/** Each pack's name, for a purchase made while packs were sold. */
export const PACK_NAMES: Record<Pack, string> = {
  growth: 'Growth pack',
  media: 'Media pack',
  feeds: 'Feeds pack',
  developer: 'Developer pack',
};

/** The pack a feature (`pack-<name>`) belongs to, or null for any other. */
export function packOfFeature(feature: string): Pack | null {
  const pack = feature.startsWith('pack-') ? feature.slice(5) : '';
  return (PACKS as readonly string[]).includes(pack) ? (pack as Pack) : null;
}

/**
 * The features the app sells as add-ons: the page itself (`site`), several
 * pages on one site (`pages`, #6), the yearly own domain (`domain`, #590)
 * and hiding the badge (`no-badge`, #8). buyAddOn refuses anything else,
 * whatever a form sends.
 */
export const isSoldFeature = (feature: unknown): feature is string =>
  feature === SITE_FEATURE ||
  feature === PAGES_FEATURE ||
  feature === NO_BADGE_FEATURE ||
  feature === DOMAIN_FEATURE;

/** The features an event can be about: the ones sold now, and the packs. */
export const isAddOnFeature = (feature: unknown): feature is string =>
  isSoldFeature(feature) ||
  (typeof feature === 'string' && packOfFeature(feature) !== null);
