import { requireUser } from '@/lib/buildbase';
import { isGuest, newestOwnPage, savePageHref } from '@/lib/guest';
import { listSites } from '@/lib/sites';

/**
 * Where Save my page goes for the signed-in guest (#1261): the email step
 * of the page that's open, or of the newest page they made on a screen that
 * isn't a page's own. Null for a guest with no page yet, and for everyone
 * who has an account.
 */
export async function guestSaveHref(
  workspaceId?: string | null
): Promise<string | null> {
  if (!isGuest(await requireUser())) return null;
  const id = workspaceId || newestOwnPage(await listSites());
  return id ? savePageHref(id) : null;
}
