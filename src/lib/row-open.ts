/**
 * A table row that opens something (a product, an order) opens from a
 * click anywhere in it (app#1065), with two exceptions a person would
 * expect: a control of the row's own keeps its own job, and the end of a
 * text selection isn't a click. The row's first cell stays a real button,
 * which is how a keyboard and a screen reader open it.
 */

/** What acts for itself inside a row. `data-row-own` marks anything else. */
export const ROW_CONTROLS = [
  'a',
  'button',
  'input',
  'select',
  'textarea',
  'label',
  'summary',
  '[role="button"]',
  '[role="link"]',
  '[role="checkbox"]',
  '[role="menuitem"]',
  '[role="switch"]',
  '[contenteditable]',
  '[data-row-own]',
].join(', ');

/** The part of a click target this needs: an Element has it. */
export type RowClickTarget = { closest(selector: string): unknown };

export function clickOpensRow(click: {
  /** Where the click landed. */
  target: RowClickTarget | null;
  /** The text selected when the button came up. */
  selection?: string;
  /** The mouse button: 0 is the main one. */
  button?: number;
  /** Something inside already handled it. */
  handled?: boolean;
}): boolean {
  if (click.handled) return false;
  if ((click.button ?? 0) !== 0) return false;
  if (!click.target) return false;
  if (click.target.closest(ROW_CONTROLS)) return false;
  // Dragging across a cell to copy an order number or an email ends in a
  // click on the row: that isn't asking to open it.
  if ((click.selection ?? '').trim() !== '') return false;
  return true;
}
