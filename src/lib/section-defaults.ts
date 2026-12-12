/*
 * Every section's look, set once for the page (#770, ui#323): a shadow, a
 * card style, a button style and a badge's look, saved in the theme as
 * `sectionDefaults`. A section with its own value keeps it; with nothing
 * set, every section draws exactly as before.
 *
 * The fields are ui's own (PAGE_SECTION_DEFAULT_SETTINGS), the same a
 * section's Style tab shows, so the Design tab, set_design and get_design
 * read and check them the way a section's are (blocks.ts).
 *
 * Style presets don't carry these: a preset holds one section's own look,
 * and the page's sits under every section, preset or not.
 */
import {
  buttonStyleIssue,
  hasSectionDefaults,
  PAGE_SECTION_DEFAULT_SETTINGS,
  surfaceIssue,
  type SectionDefaults,
} from '@levuche/ui';
import { fieldProblems, readSettings } from './blocks.ts';

/** The page's section defaults, by name: shadow, surface, buttonStyle, badge. */
export const SECTION_DEFAULT_KEYS = PAGE_SECTION_DEFAULT_SETTINGS.map(
  (field) => field.name
);
export type SectionDefaultKey = (typeof SECTION_DEFAULT_KEYS)[number];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Saved section defaults as the page may use them: each field read as a
 * section's would be, an empty group left out. Undefined when none is set.
 */
export function readSectionDefaults(raw: unknown): SectionDefaults | undefined {
  const read = readSettings(PAGE_SECTION_DEFAULT_SETTINGS, raw);
  for (const [key, value] of Object.entries(read))
    if (isRecord(value) && !Object.keys(value).length) delete read[key];
  return hasSectionDefaults(read) ? (read as SectionDefaults) : undefined;
}

/**
 * What's wrong with section defaults an agent sends (set_design's
 * section_defaults): the same checks a section's own Shadow, Card style,
 * Button style and Badge style get.
 */
export const sectionDefaultsProblems = (sent: unknown): string[] =>
  fieldProblems(PAGE_SECTION_DEFAULT_SETTINGS, sent, 'section_defaults');

/**
 * Words too faint to read in the page's card or button style, as ui words
 * them for a section's own (surfaceIssue, buttonStyleIssue). Never a reason
 * to refuse: a section's own card and buttons are only warned about too.
 * `buttons` is the page's own button colours, for a style that sets one.
 */
export function sectionDefaultsNotes(
  defaults: SectionDefaults | undefined,
  buttons: { fill?: string; ink?: string } = {}
): string[] {
  if (!defaults) return [];
  const notes: string[] = [];
  const surface = surfaceIssue(defaults.surface);
  if (surface) notes.push(`Card style: ${surface.message}`);
  const button = buttonStyleIssue(defaults.buttonStyle, buttons);
  if (button) notes.push(`Button style: ${button.message}`);
  return notes;
}
