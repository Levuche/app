/*
 * Which tab of an open section a setting sits on (#175): Content for what
 * the section shows, Style for how it looks, More for the rest (words for
 * screen readers, how links open, Hide on). Plain data, so it runs in the
 * editor and in tests (setting-panels.test.ts covers every section).
 */
import type { SettingField } from '@levuche/ui';
import { blockPanel } from './blocks.ts';

export const PANELS = ['content', 'style', 'more'] as const;
export type Panel = (typeof PANELS)[number];

/** The tabs' names, in creators' words. */
export const PANEL_LABELS: Record<Panel, string> = {
  content: 'Content',
  style: 'Style',
  more: 'More',
};

/**
 * Settings that go on More whatever their type: how a link opens, words
 * only screen readers hear, and the rarely changed rest.
 */
const MORE = new Set([
  'newTab',
  'sponsored',
  'nofollow',
  'hideOn',
  'playLabel',
  'id',
  'fileName',
  'hideFromSource',
  'lat',
  'lng',
  'level',
  'services',
]);

/** Settings that go on Style though they're words or on/off. */
const STYLE = new Set(['avatarRing', 'tint', 'arrow', 'line', 'vertical']);

/**
 * Numbers and choices that are what the section shows, not its look, and
 * the tick's words, which show right under the tick once it's on (#177).
 */
const CONTENT = new Set([
  'followers',
  'start',
  'defaultOpen',
  'buttonAction',
  'verifiedLabel',
]);

/** The tab a section's setting (or a shared look setting) sits on. */
export function settingPanel(field: SettingField): Panel {
  // ui's own hint (Levuche/ui#133), once it ships one.
  const hint = (field as { panel?: unknown }).panel;
  if (hint === 'content' || hint === 'style' || hint === 'more') return hint;
  if (CONTENT.has(field.name)) return 'content';
  if (MORE.has(field.name) || /screen reader/i.test(field.label)) return 'more';
  if (STYLE.has(field.name)) return 'style';
  switch (field.type) {
    case 'colour':
    case 'number':
      return 'style';
    case 'choice':
      // A choice the section can't be without (which store, which network)
      // is what it shows; the rest are how it looks.
      return field.required ? 'content' : 'style';
    default:
      return 'content';
  }
}

/**
 * The tab that holds the setting at `path` ("links.0.label" is on the tab
 * of `links`) in a section of `type`, or undefined for a path it doesn't
 * have.
 */
export function panelOfPath(type: string, path: string): Panel | undefined {
  const info = blockPanel(type);
  const name = path.split('.')[0];
  const field = [...(info?.settings ?? []), ...(info?.look ?? [])].find(
    (f) => f.name === name
  );
  return field ? settingPanel(field) : undefined;
}

/** A section's settings and look, split by tab, without empty tabs. */
export function splitByPanel(
  settings: readonly SettingField[],
  look: readonly SettingField[]
) {
  return PANELS.map((panel) => ({
    panel,
    settings: settings.filter((f) => settingPanel(f) === panel),
    look: look.filter((f) => settingPanel(f) === panel),
  })).filter((tab) => tab.settings.length + tab.look.length > 0);
}
