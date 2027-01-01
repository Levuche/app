import type { ChipTone } from '../../app-ui.ts';
import type { CourseState } from '../words.ts';

/** How a course's state is drawn beside its name. */
const TONES: Record<CourseState, ChipTone> = {
  draft: 'draft',
  published: 'live',
  closed_to_new: 'plain',
  ending: 'info',
  ended: 'plain',
  taken_down: 'fix',
};
export const stateTone = (state: CourseState): ChipTone => TONES[state];
