/*
 * A page's style presets in D1 (#730, migrations/0037). Like siteStore,
 * every call is scoped to one Buildbase workspace: another workspace's
 * preset or section reads as missing and can't be changed. A preset is the
 * editor's only: picking or changing one writes the look into each
 * section's own settings (style-presets.ts), so live pages never read it.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { NEXT_UPDATED_AT } from './db.ts';
import {
  followPreset,
  MAX_STYLE_PRESETS,
  presetProps,
  type StylePreset,
} from './style-presets.ts';

/** A site of the workspace (?1) that isn't deleted. */
const OWN_SITE = `SELECT id FROM sites WHERE workspace_id = ?1 AND status != 'deleted'`;

type Row = Omit<StylePreset, 'props' | 'sections'> & {
  props: string;
  sections: string | null;
};

const COLUMNS = `p.id, p.name, p.block_type AS type, p.props,
  p.updated_at AS updatedAt,
  (SELECT json_group_array(s.block_id) FROM style_preset_sections s
   WHERE s.preset_id = p.id) AS sections`;

const toPreset = (row: Row): StylePreset => ({
  id: row.id,
  name: row.name,
  type: row.type,
  props: JSON.parse(row.props),
  sections: row.sections ? (JSON.parse(row.sections) as string[]) : [],
  updatedAt: row.updatedAt,
});

/** A section a preset's change saved: its new settings and saved time. */
export interface FollowedSection {
  id: string;
  props: Record<string, unknown>;
  updatedAt: string;
}

export function stylePresetStore(
  db: D1Database,
  { workspaceId }: { workspaceId: string }
) {
  const one = async (presetId: string) => {
    const row = await db
      .prepare(
        `SELECT ${COLUMNS}, p.site_id AS siteId FROM style_presets p
         WHERE p.id = ?2 AND p.site_id IN (${OWN_SITE})`
      )
      .bind(workspaceId, presetId)
      .first<Row & { siteId: string }>();
    return row ? { ...toPreset(row), siteId: row.siteId } : null;
  };

  return {
    /** The site's presets, by name. Empty for another workspace's site. */
    async list(siteId: string): Promise<StylePreset[]> {
      const { results } = await db
        .prepare(
          `SELECT ${COLUMNS} FROM style_presets p
           WHERE p.site_id = ?2 AND p.site_id IN (${OWN_SITE})
           ORDER BY p.name COLLATE NOCASE`
        )
        .bind(workspaceId, siteId)
        .all<Row>();
      return results.map(toPreset);
    },

    /** One preset, with the site it's on; null when it isn't this workspace's. */
    get: one,

    /**
     * Saves a look as a new preset of the site. 'full' at MAX_STYLE_PRESETS,
     * 'taken' when another has its name, null when the site isn't this
     * workspace's.
     */
    async create(
      siteId: string,
      preset: { name: string; type: string; props: Record<string, unknown> },
      by: string
    ): Promise<StylePreset | 'full' | 'taken' | null> {
      const site = await db
        .prepare(
          `SELECT s.id, (SELECT count(*) FROM style_presets p
             WHERE p.site_id = s.id) AS count
           FROM sites s WHERE s.id = ?2 AND s.id IN (${OWN_SITE})`
        )
        .bind(workspaceId, siteId)
        .first<{ id: string; count: number }>();
      if (!site) return null;
      if (site.count >= MAX_STYLE_PRESETS) return 'full';
      const id = crypto.randomUUID();
      const { meta } = await db
        .prepare(
          `INSERT INTO style_presets (id, site_id, name, block_type, props, created_by)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6)
           ON CONFLICT (site_id, name) DO NOTHING`
        )
        .bind(
          id,
          siteId,
          preset.name.trim(),
          preset.type,
          JSON.stringify(presetProps(preset.type, preset.props)),
          by
        )
        .run();
      if (meta.changes === 0) return 'taken';
      return one(id);
    },

    /**
     * Makes a section follow a preset, or none (null). The section's own
     * settings are saved by the caller (withPreset); this is only the link.
     * False when either isn't this workspace's, they're on different
     * sites, or the preset is for another kind of section.
     */
    async link(blockId: string, presetId: string | null): Promise<boolean> {
      if (presetId === null) {
        await db
          .prepare(
            `DELETE FROM style_preset_sections WHERE block_id = ?2
             AND preset_id IN (SELECT id FROM style_presets
               WHERE site_id IN (${OWN_SITE}))`
          )
          .bind(workspaceId, blockId)
          .run();
        return true;
      }
      const { meta } = await db
        .prepare(
          `INSERT INTO style_preset_sections (block_id, preset_id)
           SELECT b.id, p.id FROM blocks b
           JOIN pages g ON g.id = b.page_id
           JOIN style_presets p ON p.site_id = g.site_id
           WHERE b.id = ?2 AND p.id = ?3 AND p.block_type = b.type
           AND g.site_id IN (${OWN_SITE})
           ON CONFLICT (block_id) DO UPDATE SET preset_id = excluded.preset_id`
        )
        .bind(workspaceId, blockId, presetId)
        .run();
      return meta.changes > 0;
    },

    /**
     * Changes a preset's look and writes the change into every section that
     * follows it, keeping each section's own values (followPreset), in one
     * batch. Gives back the sections it saved; null when the preset isn't
     * this workspace's.
     */
    async update(
      presetId: string,
      props: Record<string, unknown>
    ): Promise<{ preset: StylePreset; saved: FollowedSection[] } | null> {
      const preset = await one(presetId);
      if (!preset) return null;
      const now = presetProps(preset.type, props);
      const { results } = preset.sections.length
        ? await db
            .prepare(
              `SELECT b.id, b.props FROM blocks b
               JOIN style_preset_sections s ON s.block_id = b.id
               WHERE s.preset_id = ?1`
            )
            .bind(presetId)
            .all<{ id: string; props: string }>()
        : { results: [] };
      const changes = results.flatMap((row) => {
        const next = followPreset(
          preset.type,
          JSON.parse(row.props),
          preset.props,
          now
        );
        return next ? [{ id: row.id, props: next }] : [];
      });
      const done = await db.batch<{ id: string; updatedAt: string }>([
        db
          .prepare(
            `UPDATE style_presets SET props = ?2, updated_at = ${NEXT_UPDATED_AT}
             WHERE id = ?1 RETURNING id, updated_at AS updatedAt`
          )
          .bind(presetId, JSON.stringify(now)),
        ...changes.map((change) =>
          db
            .prepare(
              `UPDATE blocks SET props = ?2, updated_at = ${NEXT_UPDATED_AT}
               WHERE id = ?1 RETURNING id, updated_at AS updatedAt`
            )
            .bind(change.id, JSON.stringify(change.props))
        ),
      ]);
      const saved = changes.map((change, i) => ({
        ...change,
        updatedAt: done[i + 1].results[0]?.updatedAt ?? '',
      }));
      return {
        preset: {
          ...preset,
          props: now,
          updatedAt: done[0].results[0]?.updatedAt ?? preset.updatedAt,
        },
        saved,
      };
    },

    /** Renames a preset. 'taken' when another has the name; false when missing. */
    async rename(presetId: string, name: string): Promise<boolean | 'taken'> {
      try {
        const { meta } = await db
          .prepare(
            `UPDATE style_presets SET name = ?3, updated_at = ${NEXT_UPDATED_AT}
             WHERE id = ?2 AND site_id IN (${OWN_SITE})`
          )
          .bind(workspaceId, presetId, name.trim())
          .run();
        return meta.changes > 0;
      } catch (error) {
        if (String(error).includes('UNIQUE')) return 'taken';
        throw error;
      }
    },

    /**
     * Deletes a preset. Its sections keep the look they have: only the link
     * goes (ON DELETE CASCADE). False when it isn't this workspace's.
     */
    async remove(presetId: string): Promise<boolean> {
      const { meta } = await db
        .prepare(
          `DELETE FROM style_presets WHERE id = ?2
           AND site_id IN (${OWN_SITE})`
        )
        .bind(workspaceId, presetId)
        .run();
      return meta.changes > 0;
    },
  };
}
