// The section packs a page owns (#196), from its workspace's entitlement.
// Server code only: it reads with the Buildbase SDK's own featureState, which
// the editor's client code mustn't bundle (src/lib/packs.ts holds the rest).
import {
  entitlementIsKnown,
  featureState,
  type IWorkspace,
} from '@buildbase/sdk';
import { NO_BADGE_FEATURE } from './billing.ts';
import { type OwnedPacks, packFeature, PACKS } from './packs.ts';

/**
 * The packs a page owns, read with `strictAbsent`: only an explicit yes
 * owns a pack, and a pack the plan doesn't mention is locked, not
 * "unknown", which Buildbase would otherwise allow (entitlements fail
 * open). With no entitlement Buildbase composed (`standing` or a plan),
 * the answer is `known: false`, and every caller fails closed.
 */
export function ownedPacks(entitlement: IWorkspace['entitlement']): OwnedPacks {
  if (!entitlementIsKnown(entitlement)) return { known: false };
  return {
    known: true,
    owned: new Set(
      PACKS.filter(
        (pack) =>
          featureState(entitlement, packFeature(pack), {
            strictAbsent: true,
          }) === 'granted'
      )
    ),
  };
}

/**
 * Whether the page holds the no-badge add-on (#8), read with `strictAbsent`
 * like the packs: true or false, or null when Buildbase composed no
 * entitlement. Callers fail closed: only `true` may hide the badge.
 */
export function ownsNoBadge(
  entitlement: IWorkspace['entitlement']
): boolean | null {
  if (!entitlementIsKnown(entitlement)) return null;
  return (
    featureState(entitlement, NO_BADGE_FEATURE, { strictAbsent: true }) ===
    'granted'
  );
}
