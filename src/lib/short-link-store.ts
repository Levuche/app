/*
 * A site's short links in D1 (#30, migrations/0010). Like siteStore, every
 * call the app makes is scoped to one Buildbase workspace: a link of another
 * workspace's site reads as missing and can't be changed, and a deleted
 * site's links can't be changed until it's brought back. The sites Worker
 * reads a live site's link by name (shortLinkFor) and counts its clicks.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { MAX_SHORT_LINKS, type ShortLinkFields } from './short-links.ts';

export interface ShortLink extends ShortLinkFields {
  id: string;
  clicks: number;
  createdAt: string;
  /** When it was last changed: the time a save names as what it replaces. */
  updatedAt: string;
}

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

/** A site of the workspace (?1) that isn't deleted. */
const OWN_SITE = `SELECT id FROM sites WHERE workspace_id = ?1 AND status != 'deleted'`;

const COLUMNS = `id, name, target, source, medium, campaign, clicks,
  created_at AS createdAt, updated_at AS updatedAt`;

export function shortLinkStore(
  db: D1Database,
  { workspaceId }: { workspaceId: string }
) {
  return {
    /** The site's short links, newest first. */
    async list(siteId: string): Promise<ShortLink[]> {
      const { results } = await db
        .prepare(
          `SELECT ${COLUMNS} FROM short_links
           WHERE site_id = ?2 AND site_id IN (
             SELECT id FROM sites WHERE workspace_id = ?1)
           ORDER BY created_at DESC, name`
        )
        .bind(workspaceId, siteId)
        .all<ShortLink>();
      return results;
    },

    /** The names the site's short links use. */
    async names(siteId: string): Promise<Set<string>> {
      return new Set((await this.list(siteId)).map((link) => link.name));
    },

    /**
     * Makes a short link. 'full' when the site has MAX_SHORT_LINKS, 'taken'
     * when another has its name, null when the site isn't this workspace's.
     */
    async create(
      siteId: string,
      fields: ShortLinkFields,
      by: string
    ): Promise<ShortLink | 'full' | 'taken' | null> {
      const site = await db
        .prepare(
          `SELECT s.id, (SELECT count(*) FROM short_links l
             WHERE l.site_id = s.id) AS count
           FROM sites s WHERE s.id = ?2 AND s.id IN (${OWN_SITE})`
        )
        .bind(workspaceId, siteId)
        .first<{ id: string; count: number }>();
      if (!site) return null;
      if (site.count >= MAX_SHORT_LINKS) return 'full';
      const id = crypto.randomUUID();
      const made = await db
        .prepare(
          `INSERT INTO short_links
             (id, site_id, name, target, source, medium, campaign, created_by)
           SELECT ?3, ?2, ?4, ?5, ?6, ?7, ?8, ?9
           WHERE ?2 IN (${OWN_SITE})
           ON CONFLICT (site_id, name) DO NOTHING
           RETURNING ${COLUMNS}`
        )
        .bind(
          workspaceId,
          siteId,
          id,
          fields.name,
          fields.target,
          fields.source,
          fields.medium,
          fields.campaign,
          by
        )
        .first<ShortLink>();
      return made ?? 'taken';
    },

    /** One link's last change time; null when it's gone. */
    async changedAt(siteId: string, linkId: string): Promise<string | null> {
      const row = await db
        .prepare(
          `SELECT updated_at AS at FROM short_links
           WHERE id = ?3 AND site_id = ?2 AND site_id IN (${OWN_SITE})`
        )
        .bind(workspaceId, siteId, linkId)
        .first<{ at: string }>();
      return row?.at ?? null;
    },

    /**
     * Changes where a link goes and its tags. Its name stays. With `seen`,
     * the link's updatedAt the screen showed, it changes only that same
     * link and says 'changed' when someone else saved it meanwhile (#437).
     * Gives back the link's new updatedAt; false when it's gone.
     */
    async update(
      siteId: string,
      linkId: string,
      fields: Omit<ShortLinkFields, 'name'>,
      seen?: string
    ): Promise<string | false | 'changed'> {
      const row = await db
        .prepare(
          `UPDATE short_links SET target = ?4, source = ?5, medium = ?6,
             campaign = ?7, updated_at = ${NOW}
           WHERE id = ?3 AND site_id = ?2 AND site_id IN (${OWN_SITE})
           AND (?8 IS NULL OR updated_at = ?8)
           RETURNING updated_at AS at`
        )
        .bind(
          workspaceId,
          siteId,
          linkId,
          fields.target,
          fields.source,
          fields.medium,
          fields.campaign,
          seen ?? null
        )
        .first<{ at: string }>();
      if (row) return row.at;
      return (await this.changedAt(siteId, linkId)) ? 'changed' : false;
    },

    /**
     * Removes a link. Its address then shows the page's "no page" note.
     * With `seen`, as for update, it says 'changed' rather than remove a
     * link someone else changed meanwhile.
     */
    async remove(
      siteId: string,
      linkId: string,
      seen?: string
    ): Promise<boolean | 'changed'> {
      const result = await db
        .prepare(
          `DELETE FROM short_links
           WHERE id = ?3 AND site_id = ?2 AND site_id IN (${OWN_SITE})
           AND (?4 IS NULL OR updated_at = ?4)`
        )
        .bind(workspaceId, siteId, linkId, seen ?? null)
        .run();
      if (result.meta.changes > 0) return true;
      return (await this.changedAt(siteId, linkId)) ? 'changed' : false;
    },
  };
}

/**
 * A site's short link by name, for the sites Worker. The Worker only asks
 * for a site it has already found live.
 */
export async function shortLinkFor(
  db: D1Database,
  siteId: string,
  name: string
) {
  return db
    .prepare(
      `SELECT id, target, source, medium, campaign FROM short_links
       WHERE site_id = ?1 AND name = ?2`
    )
    .bind(siteId, name)
    .first<
      Pick<ShortLink, 'id' | 'target' | 'source' | 'medium' | 'campaign'>
    >();
}

/** Adds one to a short link's clicks. */
export async function countClick(db: D1Database, linkId: string) {
  await db
    .prepare('UPDATE short_links SET clicks = clicks + 1 WHERE id = ?1')
    .bind(linkId)
    .run();
}
