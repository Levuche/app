'use client';

import { BuildBaseTracking } from '@buildbase/sdk/tracking';
import { ConsentBanner } from '@/components/buildbase-provider';
import { PrivacySignal } from '@/components/privacy-signal';
import { buildbase } from '@/lib/buildbase-config';

/**
 * The app's tags on a permanent showcase (an example page the Levuche team
 * keeps), so a visitor from an ad is counted the way the rest of the app
 * counts them (owner, 20 Dec 2026): the tags attached to the app's sign-in
 * client in the Buildbase console (Settings > Tracking & tags), with the
 * same cookie banner and the same regional consent as every other screen.
 * Only the tags: no sign-in, referral or error tracking, which the other
 * showcase pages leave out too (src/lib/private-paths.ts).
 *
 * Never on a showcase made for a creator who hasn't said yes: its link is
 * private, and a tag would send it on (showcase-view.tsx mounts this only
 * when the showcase is permanent).
 *
 * The cookie banner takes its own place here, at the foot of the stack
 * showcase-view.tsx keeps at the bottom of the screen: fixed over the page
 * as elsewhere, it hid "Make a page like this" on a phone until it was
 * answered (22 Dec 2026).
 */
export function ShowcaseTags() {
  if (!/^[0-9a-f]{24}$/i.test(buildbase.orgId) || !buildbase.clientId)
    return null;
  return (
    <BuildBaseTracking
      serverUrl={buildbase.serverUrl}
      orgId={buildbase.orgId}
      environment={buildbase.environment}
      clientId={buildbase.clientId}
    >
      <PrivacySignal />
      <ConsentBanner fixed={false} />
    </BuildBaseTracking>
  );
}
