import { cn } from '@levuche/kit';
import {
  buttonBase,
  buttonLooks,
  buttonSizes,
  lookOf,
  type ButtonLook,
  type ButtonSize,
} from './app-ui';

/*
 * The app's buttons (app#840), in Levuche's product colours; creator pages
 * use the blocks' own SiteButton instead. 32 px tall (sm 28, lg 40), 44 px
 * on touch screens, 8 px corners: pills are for status chips.
 *
 * - primary: the one main action on a screen (Publish, Save, Make a page)
 * - secondary (and its older name outline): every other action
 * - ghost (and its older name quiet): cancel, toolbars, low-weight actions
 * - danger: opens or does something that can't be undone; red words
 * - danger-fill: the confirm button inside a destructive dialog
 *
 * Hover tints only on a real mouse (Tailwind 4's hover); a press scales to
 * 0.97 for 120 ms; the focus ring is 2 px with a 2 px gap. Disabled is 45%, and a busy button
 * (aria-busy) keeps its width and label for screen readers.
 */
export type { ButtonLook, ButtonSize };

export function buttonClasses(
  look: ButtonLook = 'primary',
  className?: string,
  size: ButtonSize = 'md'
) {
  return cn(
    ...buttonBase,
    buttonSizes[size],
    buttonLooks[lookOf(look)],
    className
  );
}
