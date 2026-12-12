import type { SettingNoteText } from '@/components/settings/setting-note';
import type { PageFrame } from './page-layout';
import type { StyleWarning } from './style-checks';

/** What the editor knows about the page around a section. */
export type NoteContext = {
  frame: PageFrame;
  /** The section's style warnings (styleWarnings), by setting. */
  warnings?: readonly StyleWarning[];
  /** Set when this section just took Catch the eye from others (#785). */
  attentionMoved?: string;
};

/**
 * The note under a section's setting at `path`, or null (#755). Only the
 * page around the section decides it, so it doesn't change the setting.
 *
 * - space: a section's own space above and below applies on a one-column
 *   page only; with the profile beside the rest, tiles keep the page's
 *   space, so say why nothing moves.
 * - a style group (buttonStyle, …): what styleWarnings found under it, as
 *   a warning, since it never stops a save or a publish.
 * - attention: when picking Catch the eye here took it off another section,
 *   since it plays on one section per page.
 */
export function sectionSettingNote(
  path: string,
  { frame, warnings = [], attentionMoved }: NoteContext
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
  return null;
}
