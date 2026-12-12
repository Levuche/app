/*
 * The editor's checks on a section's own style groups (#753, after #755):
 * one list of checks, each naming the group it reads and how to read it on
 * the page's colours, so the Style tab (a line under the group), the agent
 * tools (warnings with update_section and add_section) and anything after
 * them say the same thing. A check only warns: nothing here stops a save or
 * a publish. Each later style check (text styles, card style, rows,
 * prices) is one more entry in STYLE_CHECKS.
 */
import {
  buttonStyleIssue,
  priceStyleIssue,
  SCHEME_COLORS,
  surfaceIssue,
  type SiteColors,
} from '@levuche/ui';
import {
  designColors,
  designScheme,
  type DesignVersion,
  type PageDesign,
} from './design.ts';

/** One style group's check: what's wrong on these colours, or null. */
type StyleCheck = {
  /** The group's setting name, at the top of a section or in its list items. */
  name: string;
  check: (value: unknown, colors: SiteColors) => string | null;
};

export const STYLE_CHECKS: readonly StyleCheck[] = [
  {
    // A filled button's words on its fill. A colour the creator didn't set
    // is the page's: buttons are the accent with its own words colour.
    name: 'buttonStyle',
    check: (value, colors) =>
      buttonStyleIssue(value, { fill: colors.accent, ink: colors.onAccent })
        ?.message ?? null,
  },
  {
    // A card in the creator's exact colours (#754): Levuche no longer
    // adjusts them, so its words may be too faint on the fill or on either
    // end of a gradient. A card Levuche adjusts always reads well.
    name: 'surface',
    check: (value) => surfaceIssue(value)?.message ?? null,
  },
  {
    // A price pill's own words on its own fill (#760). Only when both are
    // set: one left out follows the page or the fill, and reads well.
    name: 'priceStyle',
    check: (value) => priceStyleIssue(value),
  },
];

/** What a check found, by the setting's path ("buttonStyle", "links.0.buttonStyle"). */
export type StyleWarning = { setting: string; message: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Whether a section's settings hold any group STYLE_CHECKS reads, so a caller can skip reading the design. */
export function hasStyleChecks(props: unknown): boolean {
  if (!isRecord(props)) return false;
  const names = new Set(STYLE_CHECKS.map((one) => one.name));
  return Object.entries(props).some(
    ([key, value]) =>
      (names.has(key) && value != null) ||
      (Array.isArray(value) &&
        value.some(
          (item) =>
            isRecord(item) && Object.keys(item).some((name) => names.has(name))
        ))
  );
}

/** The page's colours to check on: light, dark, or both for a page that follows the device. */
function versions(design: PageDesign): DesignVersion[] {
  if (design.scheme === 'auto') return ['light', 'dark'];
  return [designScheme(design) === 'dark' ? 'dark' : 'light'];
}

/**
 * Every style warning on a section's settings, on the page's colours. A
 * page that follows the device is checked light and dark, and a warning
 * that only shows in one says which.
 */
export function styleWarnings(
  props: unknown,
  design: PageDesign
): StyleWarning[] {
  if (!isRecord(props)) return [];
  const shown = versions(design);
  const places: [string, unknown][] = [];
  for (const [key, value] of Object.entries(props)) {
    places.push([key, value]);
    if (Array.isArray(value))
      value.forEach((item, i) => {
        if (isRecord(item))
          for (const [name, inner] of Object.entries(item))
            places.push([`${key}.${i}.${name}`, inner]);
      });
  }
  const warnings: StyleWarning[] = [];
  for (const [setting, value] of places) {
    const name = setting.split('.').pop();
    const check = STYLE_CHECKS.find((one) => one.name === name);
    if (!check || value === undefined || value === null) continue;
    const found = shown
      .map((version) => ({
        version,
        // A colour the page doesn't set is its scheme's own, as drawn.
        message: check.check(value, {
          ...SCHEME_COLORS[version],
          ...designColors(design, version),
        }),
      }))
      .filter((one) => one.message);
    if (!found.length) continue;
    const message = found[0].message as string;
    warnings.push({
      setting,
      message:
        shown.length > 1 && found.length === 1
          ? `${message} (on your page in ${found[0].version})`
          : message,
    });
  }
  return warnings;
}

/**
 * The same warnings on the page's look for every section (#770,
 * theme.sectionDefaults), by its setting ("buttonStyle"): what every
 * section without its own would draw.
 */
export const pageStyleWarnings = (design: PageDesign): StyleWarning[] =>
  styleWarnings(design.sectionDefaults, design);
