'use client';

import { createContext, useContext } from 'react';

/*
 * Custom style tried before it's applied (#729). The page editor gives each
 * custom style box a way to show its typed CSS in the editor's preview, for
 * the page's own style (the Design tab) or one section's: the box passes
 * the typed CSS while it differs from the applied one, and null to go back
 * to what's applied. Nothing reaches the saved draft until Apply.
 *
 * Outside the editor (no provider) there's nothing to preview into, and the
 * box still checks as it's typed and applies on Apply.
 */
export type ShowStyle = (css: string | null) => void;

export const StylePreview = createContext<ShowStyle | null>(null);

/** How this box shows a style it hasn't applied yet, if anywhere. */
export const useStylePreview = () => useContext(StylePreview);

/**
 * The previews a page editor holds, by where they're shown: `site` for the
 * Design tab, a block's id for its section. Gives back `was` when nothing
 * changes, so a box that says the same twice doesn't draw the page again.
 */
export function withPreview(
  was: Readonly<Record<string, string>>,
  key: string,
  css: string | null
): Readonly<Record<string, string>> {
  if (css === null) {
    if (!(key in was)) return was;
    const next = { ...was };
    delete next[key];
    return next;
  }
  return was[key] === css ? was : { ...was, [key]: css };
}
