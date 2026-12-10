import type { SettingNoteText } from '@/components/settings/setting-note';
import type { PageFrame } from './page-layout';

/** What the editor knows about the page around a section. */
export type NoteContext = { frame: PageFrame };

/**
 * The note under a section's setting at `path`, or null (#755). Only the
 * page around the section decides it, so it doesn't change the setting.
 *
 * - space: a section's own space above and below applies on a one-column
 *   page only; with the profile beside the rest, tiles keep the page's
 *   space, so say why nothing moves.
 */
export function sectionSettingNote(
  path: string,
  { frame }: NoteContext
): SettingNoteText | null {
  if (path === 'space' && frame === 'beside')
    return {
      tone: 'note',
      text: 'Your page has the profile beside the rest, so sections keep the page’s space and this isn’t used. Pick One column under Design to use it.',
    };
  return null;
}
