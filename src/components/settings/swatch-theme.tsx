'use client';

import { siteThemeStyle, type SiteTheme } from '@levuche/ui';
import {
  createContext,
  useContext,
  type CSSProperties,
  type ReactNode,
} from 'react';

/*
 * The page's theme for the colour swatches of a choice (#176), so Card,
 * Accent or Band show the creator's own colours. Given by the editor; left
 * out, swatches show the default theme's colours.
 */
const SwatchTheme = createContext<SiteTheme | null>(null);

export const SwatchThemeProvider = SwatchTheme.Provider;

/** Only the --site-* colours of a theme, none of its page background. */
function colours(theme: SiteTheme | null): CSSProperties {
  const all = siteThemeStyle(theme ?? {}) as Record<string, string>;
  return Object.fromEntries(
    Object.entries(all).filter(
      ([name]) =>
        name.startsWith('--site-') &&
        !name.startsWith('--site-page') &&
        !name.includes('font')
    )
  ) as CSSProperties;
}

/**
 * Puts the page's colour variables around the swatches, without a box of
 * its own (`contents`), so nothing of the page's look shows but the colours.
 */
export function InPageColours({ children }: { children: ReactNode }) {
  const theme = useContext(SwatchTheme);
  return (
    <div
      data-site={theme?.scheme ?? 'light'}
      style={colours(theme)}
      className="contents"
    >
      {children}
    </div>
  );
}

const mix = (percent: number) =>
  `color-mix(in oklab, var(--site-text) ${percent}%, var(--site-bg))`;

/** How each colour option looks, as the section's tone or a text colour. */
const SWATCHES: Record<string, Record<string, CSSProperties>> = {
  tone: {
    surface: { background: 'var(--site-surface)', color: 'var(--site-text)' },
    muted: { background: mix(6), color: 'var(--site-text)' },
    inset: {
      background: mix(8),
      color: 'var(--site-text)',
      boxShadow: 'inset 0 2px 4px rgb(0 0 0 / 0.25)',
    },
    accent: {
      background: 'var(--site-accent)',
      color: 'var(--site-on-accent)',
    },
    band: { background: 'var(--site-band)', color: 'var(--site-on-band)' },
    notice: {
      background: 'var(--site-notice)',
      color: 'var(--site-on-notice)',
    },
    outline: {
      background: 'var(--site-bg)',
      color: 'var(--site-text)',
      border: '2px solid var(--site-border)',
    },
    plain: { background: 'var(--site-bg)', color: 'var(--site-text)' },
  },
  text: {
    text: { background: 'var(--site-text)', color: 'var(--site-bg)' },
    accent: {
      background: 'var(--site-accent)',
      color: 'var(--site-on-accent)',
    },
    link: { background: 'var(--site-link)', color: 'var(--site-bg)' },
  },
};

/** The swatch of `option` of the colour choice `name`. */
export const swatchOf = (name: string, option: string) =>
  SWATCHES[name === 'tone' ? 'tone' : 'text'][option];
