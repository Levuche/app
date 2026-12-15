/**
 * CSV for a spreadsheet: cells a spreadsheet keeps as text, never runs as
 * a formula, and a byte-order mark so Excel reads accents and other
 * alphabets right. No imports, so node tests load it.
 */

/** A cell a spreadsheet keeps as text, never runs as a formula. */
export const csvCell = (value: string) => {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** Rows as a CSV file's text. */
export const toCsv = (rows: readonly (readonly string[])[]) =>
  `﻿${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
