/*
 * Where the free font catalogue is served (#1137): the levuche-fonts R2
 * bucket on its own domain, so a font loads without starting the app or the
 * levuche.page Worker. Files are named by their content and cached for a
 * year; the bucket lets any site read them (CORS), as creator pages live on
 * levuche.page and their own domains. scripts/fonts/build.py makes the files
 * and the Fonts workflow uploads them (docs/FONTS.md).
 *
 * The same address serves dev and production: the catalogue is the same
 * free fonts for both.
 */

/** The origin catalogue fonts load from, for CSP font-src and font URLs. */
export const CATALOGUE_FONT_ORIGIN = 'https://fonts.levuche.page';

/**
 * A catalogue file's address, from its `file` in font-catalogue.json
 * (`<family id>/<name>.<hash>.woff2`). Anything else gives null, so a bad
 * value never becomes an address on another site.
 */
export function catalogueFontUrl(file: string): string | null {
  if (!/^[a-z0-9-]+\/[a-z0-9.-]+\.woff2$/.test(file) || file.includes('..'))
    return null;
  return `${CATALOGUE_FONT_ORIGIN}/${file}`;
}
