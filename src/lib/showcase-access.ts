import type { D1Database } from '@cloudflare/workers-types';
import { allowed, type Membership } from './permissions.ts';

/**
 * Whether a team member may make this page a showcase, or link it to a
 * lead to do so: only a page they may edit, as an agent must for them
 * (docs/ROLES.md). Being on the Levuche team is no way into a creator's
 * page. A page that is a showcase already is the team's to work on, so any
 * team member may. A page that doesn't exist answers true: the caller's
 * own check says what is wrong with it.
 *
 * `permissions` asks Buildbase, as the team member, what they may do in the
 * page's workspace; its 403 or 404 means they aren't in it.
 */
export async function mayMakeShowcase(
  db: D1Database,
  siteId: string,
  permissions: (workspaceId: string) => Promise<Membership>
): Promise<boolean> {
  const site = await db
    .prepare(
      `SELECT workspace_id AS workspaceId, showcase_for AS showcaseFor
       FROM sites WHERE id = ?1`
    )
    .bind(siteId)
    .first<{ workspaceId: string; showcaseFor: string | null }>();
  if (!site || site.showcaseFor) return true;
  try {
    return allowed(await permissions(site.workspaceId), 'edit');
  } catch (error) {
    const { status } = error as { status?: number };
    if (status === 403 || status === 404) return false;
    throw error;
  }
}
