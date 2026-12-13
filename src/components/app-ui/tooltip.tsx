import { cloneElement, isValidElement, type ReactElement } from 'react';

export { TipLayer } from './tip-layer';

/*
 * Tooltips (app#840, app#929). Every tooltip in the app comes from here,
 * so its look, its timing and the pointer it shows live in one place:
 *
 *   <Tip side="right" keys="[">
 *     <button aria-label="Unfold menu">…</button>
 *   </Tip>
 *
 * `Tip` wraps one control and passes it the tooltip's words; `TipLayer`,
 * mounted once in the root layout, draws whichever tooltip is showing.
 * IconButton and IconLink carry a Tip already. A control with a Tip shows
 * the pointer (globals.css), and the end-to-end accessibility check fails
 * on a control that has no visible name and no Tip (e2e/a11y.ts).
 *
 * Tooltips name a control whose name isn't fully shown, or say why it's
 * disabled. They never hold what someone must read to finish a task: that
 * goes in a hint. They only repeat or shorten the control's own name,
 * which screen readers already hear, so they're hidden from them.
 */

export type TipSide = 'top' | 'bottom' | 'right' | 'left';

type TipProps = {
  /**
   * The tooltip's words: the control's name, or a shorter form of it.
   * Leave it out to use the control's own `aria-label`.
   */
  label?: string;
  /** Where it shows; it flips or slides to stay on screen. Top by default. */
  side?: TipSide;
  /** A keyboard shortcut to show beside the words, such as "[". */
  keys?: string;
  /**
   * Show it only while the control's own words (its `data-tip-words`, or
   * on the side menu `data-rail-hide`, part) are hidden or cut short, as
   * on the folded side menu or a button whose words hide on phones.
   */
  whenWordsHidden?: boolean;
  /** One control: an element, a Link, or a component that passes data-* props on. */
  children: ReactElement<Record<string, unknown>>;
};

/** Gives one control a tooltip. The only way to add one. */
export function Tip({
  label,
  side,
  keys,
  whenWordsHidden,
  children,
}: TipProps) {
  if (!isValidElement(children)) return children;
  const words = label ?? children.props['aria-label'];
  if (typeof words !== 'string' || !words) return children;
  return cloneElement(children, {
    'data-tip': words,
    'data-tip-side': side && side !== 'top' ? side : undefined,
    'data-tip-keys': keys,
    'data-tip-rail': whenWordsHidden ? '' : undefined,
  });
}
