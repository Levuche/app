import type { SettingNoteText } from '@/components/settings/setting-note';
import type { SectionDefaults } from '@levuche/ui';
import type { PageFrame } from './page-layout';
import type { StyleWarning } from './style-checks';

/** What the editor knows about the page around a section. */
export type NoteContext = {
  frame: PageFrame;
  /** The section's style warnings (styleWarnings), by setting. */
  warnings?: readonly StyleWarning[];
  /** The page's own look for every section (#770), if it sets one. */
  sectionDefaults?: SectionDefaults;
  /** The section's own settings, to tell a blank one from its own. */
  values?: Record<string, unknown>;
  /** Set when this section just took Catch the eye from others (#785). */
  attentionMoved?: string;
};

/** A section's look setting the page can set for every section (#770). */
const EVERY_SECTION: Record<string, keyof SectionDefaults> = {
  shadow: 'shadow',
  surface: 'surface',
  buttonStyle: 'buttonStyle',
};

const blank = (value: unknown) =>
  value === undefined ||
  value === null ||
  value === '' ||
  (typeof value === 'object' && !Object.keys(value as object).length);

/**
 * The note under a section's setting at `path`, or null (#755). Only the
 * page around the section decides it, so it doesn't change the setting.
 *
 * - space: a section's own space above and below applies on a one-column
 *   page only; with the profile beside the rest, tiles keep the page's
 *   space, so say why nothing moves.
 * - a style group (buttonStyle, …): what styleWarnings found under it, as
 *   a warning, since it never stops a save or a publish.
 * - shadow, surface, buttonStyle left blank on a page that sets its own
 *   for every section (#770): the section follows the page's, so say where
 *   that is. tag (a badge): the parts left unset follow the page's.
 * - attention: when picking Catch the eye here took it off another section,
 *   since it plays on one section per page.
 */
export function sectionSettingNote(
  path: string,
  {
    frame,
    warnings = [],
    sectionDefaults,
    values = {},
    attentionMoved,
  }: NoteContext
): SettingNoteText | null {
  if (path === 'attention' && attentionMoved)
    return { tone: 'note', text: attentionMoved };
  if (path === 'space' && frame === 'beside')
    return {
      tone: 'note',
      text: 'Your page has the profile beside the rest, so sections keep the page’s space and this isn’t used. Pick One column under Design to use it.',
    };
  const warning = warnings.find((one) => one.setting === path);
  if (warning) return { tone: 'warning', text: warning.message };
  const page = EVERY_SECTION[path];
  if (page && sectionDefaults?.[page] !== undefined && blank(values[path]))
    return {
      tone: 'note',
      text: 'Left blank, this follows your page’s look for every section, under Design, Every section.',
    };
  if (path === 'tag' && sectionDefaults?.badge && !blank(values.tag))
    return {
      tone: 'note',
      text: 'What you leave unset on this badge follows your page’s Badge style, under Design, Every section.',
    };
  return null;
}
