'use server';

import { requireUser } from '@/lib/buildbase';
import { isGuest } from '@/lib/guest';
import { refreshMyAffiliate } from '@/lib/my-affiliate';

/**
 * Right after someone joins the affiliate program on /affiliates: asks
 * Buildbase for their own code with their session and puts it on the badge
 * of every page they own (src/lib/my-affiliate.ts). It takes nothing from
 * the browser, so nobody can put a code of their choosing on a page.
 */
export async function affiliateJoined(): Promise<void> {
  // A guest joins once they've given an email (#1265, #1276).
  if (isGuest(await requireUser())) return;
  await refreshMyAffiliate({ pages: 'always' });
}
