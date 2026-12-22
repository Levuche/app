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
  blockPaint,
  buttonStyleIssue,
  priceStyleIssue,
  rowStyleIssue,
  SCHEME_COLORS,
  sectionTextStyleIssues,
  TEXT_PART_LABELS,
  TEXT_SCRIPT_LABELS,
  languageScript,
  missingScripts,
  TYPE_ROLE_LABELS,
  typeScaleIssues,
  type TextPart,
  type TypeRole,
  schemeTheme,
  surfaceIssue,
  textStyleIssue,
  type SiteColors,
  type SiteTheme,
} from '@levuche/ui';
import {
  designBodyFont,
  designColors,
  designHeadingFont,
  designHighlightFont,
  designScheme,
  designTheme,
  type DesignVersion,
  type PageDesign,
} from './design.ts';

/**
 * Where a group is checked: the page's theme in the version being checked,
 * and the section's own settings, for a check that reads the card the group
 * sits on (its tone, colours and card style).
 */
type StyleContext = { theme: SiteTheme; section: Record<string, unknown> };

/** One style group's check: what's wrong on these colours, or null. */
type StyleCheck = {
  /** The group's setting name, at the top of a section or in its list items. */
  name: string;
  check: (
    value: unknown,
    colors: SiteColors,
    context: StyleContext
  ) => string | null;
};

/**
 * A text style's words on the card the section is drawn as (#748): each
 * fill of it (both ends of a gradient), with the card's own words colour
 * where the style sets only a strength. The first problem found, else null.
 */
/**
 * The fills of the card a section is drawn as, the colours a see-through
 * row or button fill is seen over (ui#365): both ends of a gradient.
 */
const cardFills = ({ theme, section }: StyleContext): string[] =>
  blockPaint(theme, {
    tone: section.tone as never,
    colors: section.colors as never,
    surface: section.surface as never,
  }).fills;

/** The first message a check gives over any of the card's fills, else null. */
const overEachFill = (
  context: StyleContext,
  check: (behind: string) => string | null | undefined
): string | null => {
  for (const behind of cardFills(context)) {
    const message = check(behind);
    if (message) return message;
  }
  return null;
};

const textOnCard =
  (words: 'text' | 'text2') =>
  (value: unknown, _colors: SiteColors, { theme, section }: StyleContext) => {
    const paint = blockPaint(theme, {
      tone: section.tone as never,
      colors: section.colors as never,
      surface: section.surface as never,
    });
    for (const fill of paint.fills) {
      const issue = textStyleIssue(value, { fill, ink: paint[words] });
      if (issue) return issue.message;
    }
    return null;
  };

export const STYLE_CHECKS: readonly StyleCheck[] = [
  {
    // A filled button's words on its fill. A colour the creator didn't set
    // is the page's: buttons are the accent with its own words colour. A
    // see-through fill is read over the card behind it (ui#365).
    name: 'buttonStyle',
    check: (value, colors, context) =>
      overEachFill(
        context,
        (behind) =>
          buttonStyleIssue(value, {
            fill: colors.accent,
            ink: colors.onAccent,
            behind,
          })?.message
      ),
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
  // A card's title and detail line in their own colour or strength (#748).
  { name: 'titleStyle', check: textOnCard('text') },
  { name: 'detailStyle', check: textOnCard('text2') },
  {
    // A section's own style for each kind of its words (ui#466, ui#467,
    // app#1142): too faint on the card, too small, too thin to read, or a
    // free font without the letters the page's language needs. The first
    // problem, named by the words it reaches.
    name: 'textStyles',
    check: (value, _colors, context) => {
      const { theme, section } = context;
      const paint = blockPaint(theme, {
        tone: section.tone as never,
        colors: section.colors as never,
        surface: section.surface as never,
      });
      for (const fill of paint.fills) {
        const found = sectionTextStyleIssues(value, {
          fill,
          ink: paint.text,
          language: theme.language,
        });
        for (const [part, issues] of Object.entries(found))
          if (issues?.length)
            return `${TEXT_PART_LABELS[part as TextPart]}: ${issues[0].message}`;
      }
      return null;
    },
  },
  {
    // A link row's own style (#758, ui#313): its icon on the list's icon
    // tile colour, which the page draws a shade deeper when under 3:1, and
    // the row's words on its own fill, a see-through one over the card
    // behind it (ui#365).
    name: 'rowStyle',
    check: (value, _colors, context) =>
      overEachFill(context, (behind) =>
        rowStyleIssue(value, {
          tile:
            typeof context.section.iconColor === 'string'
              ? context.section.iconColor
              : undefined,
          behind,
        })
      ),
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
  const theme = designTheme(design);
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
        message: check.check(
          value,
          { ...SCHEME_COLORS[version], ...designColors(design, version) },
          { theme: schemeTheme(theme, version), section: props }
        ),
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

/**
 * The same warnings on the page's own text styles (ui#465, app#1142,
 * theme.typeScale), by role ("typeScale.title"): words on the page's own
 * background, checked light and dark for a page that follows the device.
 */
export function typeScaleWarnings(design: PageDesign): StyleWarning[] {
  if (!design.typeScale) return [];
  const shown = versions(design);
  const byRole = new Map<string, { message: string; versions: string[] }>();
  for (const version of shown) {
    const colors = {
      ...SCHEME_COLORS[version],
      ...designColors(design, version),
    };
    const found = typeScaleIssues(design.typeScale, {
      fill: colors.bg,
      ink: colors.text,
      language: design.language,
    });
    for (const [role, issues] of Object.entries(found)) {
      if (!issues?.length) continue;
      const label = TYPE_ROLE_LABELS[role as TypeRole].label;
      const seen = byRole.get(role);
      if (seen) seen.versions.push(version);
      else
        byRole.set(role, {
          message: `${label}: ${issues[0].message}`,
          versions: [version],
        });
    }
  }
  return [...byRole].map(([role, { message, versions: where }]) => ({
    setting: `typeScale.${role}`,
    message:
      shown.length > 1 && where.length === 1
        ? `${message} (on your page in ${where[0]})`
        : message,
  }));
}

/**
 * A line for a page font (headings, words set apart or words) without the
 * letters the page's language is written in (ui#471), as "This font has no
 * Arabic letters, …", or null. Only a free font can be checked: a device or
 * uploaded font's letters aren't known here.
 */
export function fontScriptWarning(
  font: string | null | undefined,
  language: string | undefined
): string | null {
  const script = languageScript(language);
  if (!font || !script) return null;
  return missingScripts(font, [script]).length
    ? `This font has no ${TEXT_SCRIPT_LABELS[script]} letters, so words in your page’s language show in another font.`
    : null;
}

/**
 * The page fonts that lack the page language's letters (ui#471), by field,
 * for the Fonts group to open on and show under each font.
 */
export function pageFontWarnings(
  design: PageDesign
): Partial<Record<'heading' | 'highlight' | 'body', string>> {
  const language = design.language;
  const found: Partial<Record<'heading' | 'highlight' | 'body', string>> = {};
  const fonts = {
    heading: designHeadingFont(design),
    highlight: designHighlightFont(design),
    body: designBodyFont(design),
  };
  for (const [field, font] of Object.entries(fonts) as [
    keyof typeof fonts,
    string | null | undefined,
  ][]) {
    const warning = fontScriptWarning(font, language);
    if (warning) found[field] = warning;
  }
  return found;
}
