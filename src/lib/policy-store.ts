/*
 * A site's policies and their versions in D1 (#10, migrations/0009). Like
 * siteStore, every call is scoped to one Buildbase workspace: a policy of
 * another workspace's site reads as missing and can't be changed, and a
 * deleted site's policies can't be changed until it's brought back.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { NEXT_UPDATED_AT, type Site } from './db.ts';
import {
  MAX_POLICIES,
  type PolicyFields,
  type PolicyKind,
} from './policies.ts';

/** A published version's number and date. */
export interface PolicyStamp {
  number: number;
  publishedAt: string;
}

/** A policy as the Policies list shows it. */
export interface PolicySummary {
  id: string;
  kind: PolicyKind;
  /** Its newest version's: the draft's if it has one. */
  title: string;
  slug: string;
  description: string;
  draft: boolean;
  /** Its newest published version. */
  newest: PolicyStamp | null;
  /** The version the live page shows. */
  live: PolicyStamp | null;
}

export interface PolicyVersion extends PolicyFields {
  id: string;
  policyId: string;
  status: 'draft' | 'published';
  number: number | null;
  note: string | null;
  publishedBy: string | null;
  publishedAt: string | null;
  updatedAt: string;
}

/** A published version in the history, without its text. */
export type PolicyHistoryEntry = Pick<
  PolicyVersion,
  'id' | 'title' | 'slug' | 'note' | 'publishedBy'
> &
  PolicyStamp;

/**
 * Whether "Put it on my live page now" can make a new page version: the
 * page has a live version and is live or taken down, ready to go back.
 */
export const canRepublish = (site: Pick<Site, 'status' | 'liveVersion'>) =>
  site.liveVersion !== null && ['live', 'offline'].includes(site.status);

/**
 * Whether the next page publish would change the policies visitors see:
 * a policy whose newest published version isn't the one the live page
 * shows. Ticking one off in the Publish sheet is a change too.
 */
export const policiesChanged = (policies: PolicySummary[]) =>
  policies.some((one) => one.newest?.number !== one.live?.number);

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

/**
 * A policy's kind as the app has it: one kept as 'other' with a topic
 * (migration 0066) reads as that topic, 'shipping'.
 */
export const POLICY_KIND = 'coalesce(p.topic, p.kind)';

/** A site of the workspace (?1) that isn't deleted. */
const OWN_SITE = `SELECT id FROM sites WHERE workspace_id = ?1 AND status != 'deleted'`;

/** A policy (?3) of the workspace's (?1) site (?2) that isn't removed. */
const OWN_POLICY = `SELECT p.id FROM policies p WHERE p.id = ?3 AND p.site_id = ?2
  AND p.removed_at IS NULL AND p.site_id IN (${OWN_SITE})`;

const VERSION_COLUMNS = `v.id, v.policy_id AS policyId, v.status, v.number,
  v.title, v.description, v.slug, v.body, v.note,
  v.published_by AS publishedBy, v.published_at AS publishedAt,
  v.updated_at AS updatedAt`;

/** The newest version of policy p: its draft, else its highest number. */
const NEWEST = `(SELECT v.id FROM policy_versions v WHERE v.policy_id = p.id
  ORDER BY v.status = 'draft' DESC, v.number DESC LIMIT 1)`;

export function policyStore(
  db: D1Database,
  { workspaceId }: { workspaceId: string }
) {
  /** Whether `policyId` is a policy of this workspace's site, not removed. */
  const owns = async (siteId: string, policyId: string) =>
    (await db
      .prepare(OWN_POLICY)
      .bind(workspaceId, siteId, policyId)
      .first()) !== null;

  return {
    /** The site's policies, in their footer order. */
    async list(siteId: string): Promise<PolicySummary[]> {
      const { results } = await db
        .prepare(
          `SELECT p.id, ${POLICY_KIND} AS kind, n.title, n.slug, n.description,
           EXISTS (SELECT 1 FROM policy_versions d WHERE d.policy_id = p.id
             AND d.status = 'draft') AS draft,
           (SELECT max(number) FROM policy_versions WHERE policy_id = p.id)
             AS newestNumber,
           (SELECT published_at FROM policy_versions WHERE policy_id = p.id
             AND number IS NOT NULL ORDER BY number DESC LIMIT 1) AS newestAt,
           l.number AS liveNumber, l.published_at AS liveAt
           FROM policies p
           JOIN sites s ON s.id = p.site_id
           JOIN policy_versions n ON n.id = ${NEWEST}
           LEFT JOIN version_policies vp ON vp.site_id = s.id
             AND vp.version = s.live_version AND vp.policy_id = p.id
           LEFT JOIN policy_versions l ON l.id = vp.policy_version_id
           WHERE s.workspace_id = ?1 AND s.id = ?2 AND p.removed_at IS NULL
           ORDER BY p.position, p.created_at`
        )
        .bind(workspaceId, siteId)
        .all<{
          id: string;
          kind: PolicyKind;
          title: string;
          slug: string;
          description: string;
          draft: 0 | 1;
          newestNumber: number | null;
          newestAt: string | null;
          liveNumber: number | null;
          liveAt: string | null;
        }>();
      return results.map((row) => ({
        id: row.id,
        kind: row.kind,
        title: row.title,
        slug: row.slug,
        description: row.description,
        draft: row.draft === 1,
        newest:
          row.newestNumber && row.newestAt
            ? { number: row.newestNumber, publishedAt: row.newestAt }
            : null,
        live:
          row.liveNumber && row.liveAt
            ? { number: row.liveNumber, publishedAt: row.liveAt }
            : null,
      }));
    },

    /**
     * One policy: its kind, its draft, its published versions newest first
     * (without their text) and the number the live page shows. Null when it
     * isn't this workspace's or was removed.
     */
    async get(siteId: string, policyId: string) {
      const policy = await db
        .prepare(
          `SELECT p.id, ${POLICY_KIND} AS kind, s.live_version AS liveVersion
           FROM policies p
           JOIN sites s ON s.id = p.site_id
           WHERE p.id = ?3 AND s.id = ?2 AND s.workspace_id = ?1
           AND p.removed_at IS NULL`
        )
        .bind(workspaceId, siteId, policyId)
        .first<{ id: string; kind: PolicyKind; liveVersion: number | null }>();
      if (!policy) return null;
      const [draft, history, live] = await db.batch<Record<string, unknown>>([
        db
          .prepare(
            `SELECT ${VERSION_COLUMNS} FROM policy_versions v
             WHERE v.policy_id = ?1 AND v.status = 'draft'`
          )
          .bind(policyId),
        db
          .prepare(
            `SELECT v.id, v.title, v.slug, v.note, v.number,
             v.published_by AS publishedBy, v.published_at AS publishedAt
             FROM policy_versions v
             WHERE v.policy_id = ?1 AND v.status = 'published'
             ORDER BY v.number DESC`
          )
          .bind(policyId),
        db
          .prepare(
            `SELECT pv.number FROM version_policies vp
             JOIN policy_versions pv ON pv.id = vp.policy_version_id
             WHERE vp.site_id = ?1 AND vp.version = ?2 AND vp.policy_id = ?3`
          )
          .bind(siteId, policy.liveVersion ?? -1, policyId),
      ]);
      return {
        id: policy.id,
        kind: policy.kind,
        draft: (draft.results[0] as unknown as PolicyVersion) ?? null,
        history: history.results as unknown as PolicyHistoryEntry[],
        liveNumber:
          (live.results[0] as { number: number } | undefined)?.number ?? null,
      };
    },

    /** A published version of the policy, with its text, or null. */
    async version(
      siteId: string,
      policyId: string,
      number: number
    ): Promise<PolicyVersion | null> {
      return db
        .prepare(
          `SELECT ${VERSION_COLUMNS} FROM policy_versions v
           JOIN policies p ON p.id = v.policy_id
           JOIN sites s ON s.id = p.site_id
           WHERE s.workspace_id = ?1 AND s.id = ?2 AND p.id = ?3
           AND p.removed_at IS NULL AND v.number = ?4`
        )
        .bind(workspaceId, siteId, policyId, number)
        .first<PolicyVersion>();
    },

    /**
     * Addresses another policy (any of its versions) or one of the site's
     * pages has, which a policy other than `exceptPolicyId` can't take.
     */
    async takenSlugs(siteId: string, exceptPolicyId?: string) {
      const [policies, pages] = await db.batch<{ slug: string }>([
        db
          .prepare(
            `SELECT DISTINCT v.slug FROM policy_versions v
             JOIN policies p ON p.id = v.policy_id
             JOIN sites s ON s.id = p.site_id
             WHERE s.workspace_id = ?1 AND s.id = ?2
             AND p.removed_at IS NULL AND p.id != ?3`
          )
          .bind(workspaceId, siteId, exceptPolicyId ?? ''),
        db
          .prepare(
            `SELECT pg.path AS slug FROM pages pg JOIN sites s ON s.id = pg.site_id
             WHERE s.workspace_id = ?1 AND s.id = ?2 AND pg.removed = 0
             AND pg.path != ''`
          )
          .bind(workspaceId, siteId),
      ]);
      return new Set(
        [...policies.results, ...pages.results].map((row) => row.slug)
      );
    },

    /** Every address a policy has had, which stay its own to keep. */
    async ownSlugs(siteId: string, policyId: string) {
      const { results } = await db
        .prepare(
          `SELECT DISTINCT v.slug FROM policy_versions v
           JOIN policies p ON p.id = v.policy_id
           JOIN sites s ON s.id = p.site_id
           WHERE s.workspace_id = ?1 AND s.id = ?2 AND p.id = ?3
           AND p.removed_at IS NULL`
        )
        .bind(workspaceId, siteId, policyId)
        .all<{ slug: string }>();
      return new Set(results.map((row) => row.slug));
    },

    /**
     * A new policy with `fields` (checked first) as its draft, at the end
     * of the list. 'full' at MAX_POLICIES, 'kind' when the page already has
     * a policy of that kind (other aside), null when the site isn't this
     * workspace's or is deleted.
     */
    async create(
      siteId: string,
      kind: PolicyKind,
      fields: PolicyFields
    ): Promise<{ id: string } | 'full' | 'kind' | null> {
      const site = await db
        .prepare(
          `SELECT
           (SELECT count(*) FROM policies WHERE site_id = s.id
             AND removed_at IS NULL) AS count,
           (SELECT count(*) FROM policies p WHERE p.site_id = s.id
             AND p.removed_at IS NULL AND ${POLICY_KIND} = ?3
             AND ?3 != 'other') AS same
           FROM sites s WHERE s.workspace_id = ?1 AND s.id = ?2
           AND s.status != 'deleted'`
        )
        .bind(workspaceId, siteId, kind)
        .first<{ count: number; same: number }>();
      if (!site) return null;
      if (site.count >= MAX_POLICIES) return 'full';
      if (site.same) return 'kind';
      const id = crypto.randomUUID();
      try {
        await db.batch([
          db
            .prepare(
              `INSERT INTO policies (id, site_id, kind, topic, position)
               SELECT ?2, ?1, ?3, ?4, coalesce(max(position) + 1, 0)
               FROM policies WHERE site_id = ?1 AND removed_at IS NULL`
            )
            .bind(
              siteId,
              id,
              kind === 'shipping' ? 'other' : kind,
              kind === 'shipping' ? kind : null
            ),
          db
            .prepare(
              `INSERT INTO policy_versions
               (id, policy_id, status, title, description, slug, body)
               VALUES (?1, ?2, 'draft', ?3, ?4, ?5, ?6)`
            )
            .bind(
              crypto.randomUUID(),
              id,
              fields.title,
              fields.description,
              fields.slug,
              fields.body
            ),
        ]);
      } catch {
        // Another tab made one of this kind at the same moment.
        return 'kind';
      }
      return { id };
    },

    /**
     * Saves `fields` (checked first) as the policy's draft, starting one
     * when it has none, and gives back the draft's new saved time. False
     * when the policy isn't this workspace's.
     *
     * With `savedAt`, the draft's saved time the editor last saw ('' when
     * it saw none), it saves only over that same draft (#437): when someone
     * else saved it meanwhile, or started one, it changes nothing and says
     * 'changed', so neither person's words are lost without a word. A draft
     * published meanwhile is no longer a draft, so the words start a new one.
     */
    async saveDraft(
      siteId: string,
      policyId: string,
      fields: PolicyFields,
      savedAt?: string
    ): Promise<{ updatedAt: string } | 'changed' | false> {
      if (!(await owns(siteId, policyId))) return false;
      const values = [
        fields.title,
        fields.description,
        fields.slug,
        fields.body,
      ] as const;
      const update = () =>
        db
          .prepare(
            `UPDATE policy_versions SET title = ?2, description = ?3, slug = ?4,
             body = ?5, updated_at = ${NEXT_UPDATED_AT}
             WHERE policy_id = ?1 AND status = 'draft'
               AND (?6 IS NULL OR updated_at = ?6)
             RETURNING updated_at AS updatedAt`
          )
          .bind(policyId, ...values, savedAt ?? null)
          .first<{ updatedAt: string }>();
      const saved = await update();
      if (saved) return saved;
      const started = await db
        .prepare(
          `INSERT INTO policy_versions
           (id, policy_id, status, title, description, slug, body)
           VALUES (?1, ?2, 'draft', ?3, ?4, ?5, ?6)
           ON CONFLICT DO NOTHING
           RETURNING updated_at AS updatedAt`
        )
        .bind(crypto.randomUUID(), policyId, ...values)
        .first<{ updatedAt: string }>();
      if (started) return started;
      // A draft is there that this save didn't see.
      if (savedAt !== undefined) return 'changed';
      return (await update()) ?? false;
    },

    /**
     * "Start a new version": a draft copied from the newest published one.
     * True when the policy has a draft now; false when it isn't this
     * workspace's.
     */
    async startDraft(siteId: string, policyId: string) {
      if (!(await owns(siteId, policyId))) return false;
      await db
        .prepare(
          `INSERT INTO policy_versions
           (id, policy_id, status, title, description, slug, body)
           SELECT ?2, policy_id, 'draft', title, description, slug, body
           FROM policy_versions WHERE policy_id = ?1 AND status = 'published'
           ORDER BY number DESC LIMIT 1
           ON CONFLICT DO NOTHING`
        )
        .bind(policyId, crypto.randomUUID())
        .run();
      return true;
    },

    /**
     * Throws the draft away, when the policy has a published version to
     * fall back on. False when there's no such draft to throw away.
     */
    async discardDraft(siteId: string, policyId: string) {
      if (!(await owns(siteId, policyId))) return false;
      const { meta } = await db
        .prepare(
          `DELETE FROM policy_versions WHERE policy_id = ?1
           AND status = 'draft' AND EXISTS (SELECT 1 FROM policy_versions
             WHERE policy_id = ?1 AND status = 'published')`
        )
        .bind(policyId)
        .run();
      return meta.changes > 0;
    },

    /**
     * "Publish this version": freezes the draft as the next number, dated
     * now, with `note`. Answers the new number, or null when there's no
     * draft or the policy isn't this workspace's. It reaches visitors only
     * when a page version that pins it is published.
     */
    async publish(
      siteId: string,
      policyId: string,
      { note, by }: { note: string | null; by: string }
    ): Promise<number | null> {
      if (!(await owns(siteId, policyId))) return null;
      const row = await db
        .prepare(
          `UPDATE policy_versions SET status = 'published',
           number = (SELECT coalesce(max(number), 0) + 1 FROM policy_versions
             WHERE policy_id = ?1),
           note = ?2, published_by = ?3, published_at = ${NOW},
           updated_at = ${NOW}
           WHERE policy_id = ?1 AND status = 'draft' RETURNING number`
        )
        .bind(policyId, note, by)
        .first<{ number: number }>();
      return row?.number ?? null;
    },

    /**
     * Removes the policy. Refused ('live') while the live page shows it: it
     * comes off with the next publish first. One no page version shows goes
     * for good; one an older page version shows is kept, hidden, for going
     * back to it. Null when it isn't this workspace's.
     */
    async remove(
      siteId: string,
      policyId: string
    ): Promise<'removed' | 'live' | null> {
      if (!(await owns(siteId, policyId))) return null;
      const pins = await db
        .prepare(
          `SELECT
           EXISTS (SELECT 1 FROM version_policies vp JOIN sites s
             ON s.id = vp.site_id AND vp.version = s.live_version
             WHERE vp.policy_id = ?1) AS live,
           EXISTS (SELECT 1 FROM version_policies WHERE policy_id = ?1) AS any`
        )
        .bind(policyId)
        .first<{ live: 0 | 1; any: 0 | 1 }>();
      if (pins?.live) return 'live';
      await db
        .prepare(
          pins?.any
            ? `UPDATE policies SET removed_at = ${NOW}, updated_at = ${NOW}
               WHERE id = ?1`
            : 'DELETE FROM policies WHERE id = ?1'
        )
        .bind(policyId)
        .run();
      return 'removed';
    },
  };
}
