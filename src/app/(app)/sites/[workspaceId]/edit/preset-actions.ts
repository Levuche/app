'use server';

import { savedProps, saveProblem } from '@/lib/blocks';
import { bb } from '@/lib/buildbase';
import { siteStore } from '@/lib/db';
import { draftSaveStore, PART } from '@/lib/draft-saves';
import { siteAccess } from '@/lib/ops/access';
import { savePart } from '@/lib/saved-part';
import { fromFirst } from '@/lib/site-action';
import { database, listSites, SITE_EDIT, siteAction } from '@/lib/sites';
import {
  type FollowedSection,
  stylePresetStore,
} from '@/lib/style-preset-store';
import {
  freeName,
  MAX_STYLE_PRESETS,
  presetNameProblem,
  type StylePreset,
  takesPresets,
  withPreset,
} from '@/lib/style-presets';
import type { EditResult } from './actions';

/*
 * Style presets in the page editor (#730). Each action is the page's edit
 * permission (app:site:edit: owner, admins and editors, docs/ROLES.md); a
 * copy to another page also needs that permission there. A preset belongs
 * to one page, so a change to it never reaches another.
 */

const EDIT = { workspace: fromFirst, refused: (error: string) => ({ error }) };
const GONE = 'This section is gone. Reload to see the latest.';
const NO_PRESET = 'That preset is gone. Reload to see the latest.';
const FULL = `A page holds up to ${MAX_STYLE_PRESETS} presets. Delete one you don’t use first.`;
const TAKEN = 'Another preset has that name. Pick another.';

const stores = async (workspaceId: string) => {
  const db = await database();
  return {
    sites: siteStore(db, { workspaceId }),
    presets: stylePresetStore(db, { workspaceId }),
  };
};

/** A section of this page, as saved, or null. */
const sectionOf = async (
  sites: ReturnType<typeof siteStore>,
  blockId: string
) => {
  const page = await sites.blockPage(blockId);
  if (!page) return null;
  return (await sites.blocks(page)).find((b) => b.id === blockId) ?? null;
};

/**
 * Saves a section's look as a new preset, named `name`, and makes the
 * section follow it. `props` is the section's settings as the editor has
 * them (its saves may still be on their way), checked as a save is.
 */
export const savePreset = siteAction(
  'edit',
  EDIT,
  async (
    access,
    workspaceId: string,
    blockId: string,
    props: unknown,
    name: unknown
  ): Promise<EditResult<StylePreset>> => {
    const problem = presetNameProblem(name);
    if (problem) return { error: problem };
    const { sites, presets } = await stores(access.site.workspaceId);
    const section = await sectionOf(sites, blockId);
    if (!section) return { error: GONE };
    if (!takesPresets(section.type))
      return { error: 'This section has no style to save.' };
    const typed = savedProps(section.type, props);
    if (!typed) return { error: saveProblem(section.type, props) };
    const made = await presets.create(
      access.site.id,
      { name: name as string, type: section.type, props: typed },
      access.userId
    );
    if (made === 'full') return { error: FULL };
    if (made === 'taken') return { error: TAKEN };
    if (!made) return { error: GONE };
    await presets.link(blockId, made.id);
    return { ok: { ...made, sections: [blockId] } };
  }
);

/**
 * Makes a section follow a preset: its look becomes the preset's, its
 * words stay. With null it stops following and keeps the look it has.
 * `savedAt` is the section's saved time the editor last saw, as saveBlock.
 */
export const pickPreset = siteAction(
  'edit',
  EDIT,
  async (
    access,
    workspaceId: string,
    blockId: string,
    presetId: string | null,
    savedAt: string
  ): Promise<
    EditResult<{ props: Record<string, unknown>; updatedAt: string } | null>
  > => {
    const { sites, presets } = await stores(access.site.workspaceId);
    const section = await sectionOf(sites, blockId);
    if (!section) return { error: GONE };
    if (presetId === null) {
      await presets.link(blockId, null);
      return { ok: null };
    }
    const preset = await presets.get(String(presetId));
    if (!preset || preset.siteId !== access.site.id)
      return { error: NO_PRESET };
    if (preset.type !== section.type)
      return { error: 'That preset is for another kind of section.' };
    const props = withPreset(section.type, section.props, preset.props);
    const typed = savedProps(section.type, props);
    if (!typed) return { error: saveProblem(section.type, props) };
    const saved = await savePart(access, PART.block(blockId), async () => {
      const done = await sites.updateBlockIf(blockId, typed, savedAt);
      return done.ok ? done.updatedAt : done.reason === 'changed' && 'changed';
    });
    if (!saved.ok) return { error: saved.changed ?? GONE };
    await presets.link(blockId, preset.id);
    return { ok: { props: typed, updatedAt: saved.value } };
  }
);

/**
 * Changes a preset to the look of one of its sections, and writes the
 * change into every other section that follows it, keeping what each set
 * its own way. Gives back the sections it saved, for the editor to show.
 */
export const updatePreset = siteAction(
  'edit',
  EDIT,
  async (
    access,
    workspaceId: string,
    presetId: string,
    blockId: string,
    props: unknown
  ): Promise<EditResult<{ preset: StylePreset; saved: FollowedSection[] }>> => {
    const { sites, presets } = await stores(access.site.workspaceId);
    const preset = await presets.get(String(presetId));
    if (!preset || preset.siteId !== access.site.id)
      return { error: NO_PRESET };
    const section = await sectionOf(sites, blockId);
    if (!section || section.type !== preset.type) return { error: GONE };
    const typed = savedProps(section.type, props);
    if (!typed) return { error: saveProblem(section.type, props) };
    const done = await presets.update(preset.id, typed);
    if (!done) return { error: NO_PRESET };
    if (done.saved.length) {
      const saves = draftSaveStore(await database(), {
        workspaceId: access.site.workspaceId,
      });
      for (const one of done.saved)
        await saves.stamp(
          access.site.id,
          PART.block(one.id),
          access.userId,
          'person'
        );
    }
    return { ok: done };
  }
);

/** Renames a preset. */
export const renamePreset = siteAction(
  'edit',
  EDIT,
  async (
    access,
    workspaceId: string,
    presetId: string,
    name: unknown
  ): Promise<EditResult> => {
    const problem = presetNameProblem(name);
    if (problem) return { error: problem };
    const { presets } = await stores(access.site.workspaceId);
    const done = await presets.rename(String(presetId), name as string);
    if (done === 'taken') return { error: TAKEN };
    return done ? { ok: true } : { error: NO_PRESET };
  }
);

/** Deletes a preset. Its sections keep the look they have. */
export const deletePreset = siteAction(
  'edit',
  EDIT,
  async (
    access,
    workspaceId: string,
    presetId: string
  ): Promise<EditResult> => {
    const { presets } = await stores(access.site.workspaceId);
    return (await presets.remove(String(presetId)))
      ? { ok: true }
      : { error: NO_PRESET };
  }
);

/** The other pages this person may edit, to copy a preset to. */
export const copyTargets = siteAction(
  'edit',
  EDIT,
  async (
    access,
    workspaceId: string
  ): Promise<EditResult<{ workspaceId: string; name: string }[]>> => {
    const sites = await listSites();
    return {
      ok: sites
        .filter(
          (site) =>
            site.canEdit &&
            site.status !== 'deleted' &&
            // Not this page (the guard checked workspaceId is it).
            site.workspaceId !== workspaceId
        )
        .map((site) => ({ workspaceId: site.workspaceId, name: site.name })),
    };
  }
);

/**
 * Copies a preset to another page this person may also edit, as that
 * page's own preset (a name it already uses gets a number). Nothing on
 * either page changes but the new preset.
 */
export const copyPreset = siteAction(
  'edit',
  EDIT,
  async (
    access,
    workspaceId: string,
    presetId: string,
    toWorkspaceId: string
  ): Promise<EditResult<string>> => {
    const { presets } = await stores(access.site.workspaceId);
    const preset = await presets.get(String(presetId));
    if (!preset || preset.siteId !== access.site.id)
      return { error: NO_PRESET };
    // The other page's edit permission, as Buildbase answers it for them:
    // that one page's, not every page they have.
    const to = await siteAccess(
      { userId: access.userId, via: 'dashboard', workspace: bb.workspace },
      await database(),
      String(toWorkspaceId)
    );
    if (!to.ok || !to.can(SITE_EDIT))
      return { error: 'You can only copy a preset to a page you can edit.' };
    const target = to.site;
    const there = await stores(target.workspaceId);
    const taken = new Set(
      (await there.presets.list(target.id)).map((p) => p.name)
    );
    const made = await there.presets.create(
      target.id,
      {
        name: freeName(preset.name, taken),
        type: preset.type,
        props: preset.props,
      },
      access.userId
    );
    if (made === 'full') return { error: FULL };
    if (!made || made === 'taken')
      return { error: 'That page couldn’t take the preset. Try again.' };
    return { ok: made.name };
  }
);
