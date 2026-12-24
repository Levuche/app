'use client';

import Link from 'next/link';
import { useSyncExternalStore } from 'react';
import type { Range } from '@/lib/page-stats';
import { isZone, zoneNow } from '@/lib/selling/calls';
import { sameClock } from '@/lib/stats-words';
import { statsHref } from './stats-href';

/** A device's time zone doesn't change while a page is open. */
const noChanges = () => () => {};
const deviceZone = () => {
  const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
  return isZone(zone) ? zoneNow(zone) : '';
};

/**
 * Stats start in the time zone Cloudflare sees the person in, which a VPN
 * or a work network can get wrong. When their device's clock says another
 * time, this offers the device's zone (#689). Nothing shows while they
 * agree, and before the script runs.
 */
export function ZoneSwitch({
  workspaceId,
  range,
  zone,
}: {
  workspaceId: string;
  range: Range;
  zone: string;
}) {
  const device = useSyncExternalStore(noChanges, deviceZone, () => '');
  if (!device || sameClock(device, zone)) return null;
  return (
    <p data-stats-zone-switch className="text-app-small m-0">
      <Link
        href={statsHref(workspaceId, range, device)}
        className="text-lv-link"
      >
        Use your device’s time zone, {device.replaceAll('_', ' ')}
      </Link>
    </p>
  );
}
