import type { Range } from '@/lib/page-stats';

/** The Stats tab at a range, in a time zone when one was chosen. */
export const statsHref = (workspaceId: string, range: Range, zone?: string) =>
  `/sites/${workspaceId}/stats?${new URLSearchParams({
    range: String(range),
    ...(zone ? { tz: zone } : {}),
  })}`;
