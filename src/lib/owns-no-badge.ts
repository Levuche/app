// Whether a page holds the no-badge add-on (#8), from its workspace's
// entitlement. Server code only: it reads with the Buildbase SDK's own
// featureState, which the editor's client code mustn't bundle.
import {
  entitlementIsKnown,
  featureState,
  type IWorkspace,
} from '@buildbase/sdk';
import { NO_BADGE_FEATURE } from './billing.ts';

/**
 * Read with `strictAbsent`, so only an explicit yes counts (Buildbase's
 * entitlements otherwise fail open): true or false, or null when Buildbase
 * composed no entitlement. Callers fail closed: only `true` may hide the
 * badge.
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
