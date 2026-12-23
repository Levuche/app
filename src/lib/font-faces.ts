/*
 * The name, weight and style of a font a creator uploads (C11), as the
 * design keeps them: checked with @levuche/ui's own rules, so a name that
 * could break the page's CSS is never kept. fonts.ts has the file checks.
 */
import {
  isSafeFontFamily,
  type FontFormat,
  type SiteFontFace,
} from '@levuche/ui';
import {
  FONT_WEIGHTS,
  type FontWeightId,
  fontUrl,
  publicFontUrl,
} from './fonts.ts';
import { appUrl } from './site.ts';

/** The font's name as a creator typed it, tidied, or null if it can't be one. */
export function cleanFontName(name: unknown): string | null {
  if (typeof name !== 'string') return null;
  const tidy = name.normalize('NFC').trim().replace(/\s+/g, ' ');
  return isSafeFontFamily(tidy) ? tidy : null;
}

/**
 * The face a design keeps for a kept font file: for one weight from the
 * Design tab's list, or for the weights the file itself gives (app#1146),
 * at fonts.levuche.page when the file is there too.
 */
export function fontFace(font: {
  id: string;
  format: FontFormat;
  family: string;
  weight: FontWeightId | { from: number; to: number };
  italic?: boolean;
  /**
   * Whether the file is also on fonts.levuche.page (app#1148): its bucket
   * says so (`FileBucket.publicFonts`). Otherwise it's served by the app.
   */
  public?: boolean;
}): SiteFontFace {
  const weight =
    typeof font.weight === 'object'
      ? font.weight
      : (FONT_WEIGHTS.find((one) => one.id === font.weight) ?? FONT_WEIGHTS[4]);
  return {
    family: font.family,
    src: font.public
      ? publicFontUrl(font.id, font.format)
      : fontUrl(appUrl, font.id, font.format),
    format: font.format,
    weight: weight.from,
    weightTo: weight.to,
    style: font.italic ? 'italic' : 'normal',
  };
}
