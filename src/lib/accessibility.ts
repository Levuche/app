// What on a page may be hard to read or use (#734): the list in the editor
// and on Publish. Reminders, never a reason to hold back a publish: what
// can't go live is in publish.ts. Each one names the setting that fixes it.
import {
  customStyleWarnings,
  PAGE_CUSTOM_STYLE_SETTING,
  pictureDescriptionIssues,
  sectionContrastIssues,
} from '@levuche/ui';
import { blockPanel } from './blocks.ts';
import type { SiteSnapshot } from './db.ts';
import { designTheme, readDesign, type PageDesign } from './design.ts';

export type AccessibilityKind = 'picture' | 'colour' | 'outline';

export interface AccessibilityNote {
  kind: AccessibilityKind;
  /** The section it's in, or null for the page's design. */
  blockId: string | null;
  /** The section's name in the editor, or "Design". */
  label: string;
  /** The setting that fixes it, as "pictures.0.alt". */
  setting: string;
  /** What's wrong and what to do, for the creator. */
  what: string;
  /** The page it's on, when the site has several. */
  page?: { id: string; title: string };
}

interface Section {
  id: string;
  type: string;
  props: unknown;
}

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

/** "Picture 2 has…" for one in a list, "The picture has…" for one alone. */
function pictureWords(path: readonly (string | number)[]): string {
  const at = path.findLast((key) => typeof key === 'number');
  const which = typeof at === 'number' ? `Picture ${at + 1}` : 'The picture';
  return `${which} has no description, so people who can’t see it won’t know it’s there. Say what it shows.`;
}

/** What one section has that's hard to read or use. */
function sectionNotes(block: Section, design: PageDesign): AccessibilityNote[] {
  const props = asRecord(block.props);
  const on = {
    blockId: block.id,
    label: blockPanel(block.type)?.label ?? block.type,
  };
  const auto = design.scheme === 'auto';
  // One line for each colour to change: a colour can fail in several places.
  const colours = new Map<string, AccessibilityNote>();
  for (const issue of sectionContrastIssues(designTheme(design), {
    colors: asRecord(props.colors),
    darkColors: asRecord(props.darkColors),
  })) {
    const setting = `${issue.inDark ? 'darkColors' : 'colors'}.${issue.change}`;
    if (colours.has(setting)) continue;
    const many = /^\S+s /.test(issue.label);
    colours.set(setting, {
      ...on,
      kind: 'colour',
      setting,
      what: `${issue.label} ${many ? 'read' : 'reads'} at ${issue.ratio} to 1${auto ? ` in ${issue.inDark ? 'dark' : 'light'} mode` : ''}, and ${many ? 'need' : 'needs'} ${issue.needed} to 1. ${issue.suggestion} would work.`,
    });
  }
  return [
    ...pictureDescriptionIssues(block.type, props).map(
      ({ path }): AccessibilityNote => ({
        ...on,
        kind: 'picture',
        setting: path.join('.'),
        what: pictureWords(path),
      })
    ),
    ...colours.values(),
    ...outlineNotes(props.customCss, 'Custom style', on),
  ];
}

const outlineNotes = (
  css: unknown,
  name: string,
  on: Pick<AccessibilityNote, 'blockId' | 'label'>
): AccessibilityNote[] =>
  customStyleWarnings(css).map(({ line, message }) => ({
    ...on,
    kind: 'outline',
    setting: 'customCss',
    what: `${name}, line ${line}: ${message}`,
  }));

/** The list for sections as they are now, with the page's design last. */
export const accessibilityNotes = (
  blocks: readonly Section[],
  design: PageDesign
): AccessibilityNote[] => [
  ...blocks.flatMap((block) => sectionNotes(block, design)),
  ...outlineNotes(design.customCss, PAGE_CUSTOM_STYLE_SETTING.label, {
    blockId: null,
    label: 'Design',
  }),
];

/** The list for a whole draft, each with its page where there are several. */
export function draftAccessibility(draft: SiteSnapshot): AccessibilityNote[] {
  const design = readDesign(draft.theme);
  const several = draft.pages.length > 1;
  return [
    ...draft.pages.flatMap((page) =>
      page.blocks.flatMap((block) =>
        sectionNotes(block, design).map((note) =>
          several ? { ...note, page: { id: page.id, title: page.title } } : note
        )
      )
    ),
    ...accessibilityNotes([], design),
  ];
}

/** The editor's address with the setting open. */
export const settingHref = (
  workspaceId: string,
  { blockId, setting }: Pick<AccessibilityNote, 'blockId' | 'setting'>
) =>
  `/sites/${workspaceId}/edit?${new URLSearchParams(
    blockId ? { block: blockId, setting } : { tab: 'design', setting }
  )}`;
