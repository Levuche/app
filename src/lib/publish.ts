/*
 * The checks a site's draft passes before it's published (#21). Anything
 * listed here shows as "Needs a fix", with a link to the block in the
 * editor (or its Design tab), and publishing waits until the list is empty.
 */
import { contrastIssues, isSafeHref, pageBackgroundIssues } from '@levuche/ui';
import { blockPanel, blockProblems, detailsKind } from './blocks.ts';
import type { SiteSnapshot } from './db.ts';
import { designTheme, readDesign, type PageDesign } from './design.ts';
import { privacyReminder, type WrittenPolicy } from './legal.ts';
import { appUrl } from './site.ts';

export interface NeedsFix {
  /** The block to fix, or null for the page as a whole. */
  blockId: string | null;
  /** The block's name in the editor, or the page's title. */
  label: string;
  problems: string[];
}

/** The label of the page's design in the list, linking to the Design tab. */
export const DESIGN_FIX = 'Design';

/** What the list says when a picture of this app's has gone. */
export const MISSING_PICTURE =
  'A picture here has gone. Upload it again or remove it.';

const OWN_FILE = new RegExp(
  `${appUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/files/([0-9a-f-]{36})`,
  'g'
);

/** The ids of the pictures uploaded to this app that `props` shows. */
export function ownFiles(props: unknown): string[] {
  const ids = new Set<string>();
  for (const found of JSON.stringify(props ?? null).matchAll(OWN_FILE))
    ids.add(found[1]);
  return [...ids];
}

/** What the list says when the page's background picture has gone. */
export const MISSING_BACKGROUND =
  'Your background picture has gone. Upload it again or pick another background.';

/**
 * Every uploaded picture the draft shows, its background picture
 * included, to look up with keptFiles.
 */
export const draftFiles = (draft: SiteSnapshot) => [
  ...ownFiles(readDesign(draft.theme).background),
  ...draft.pages.flatMap((page) =>
    page.blocks.flatMap((block) => ownFiles(block.props))
  ),
];

/**
 * Colours on the page too faint to read (#21), in a creator's words. The
 * Design tab fixes them as they're picked; a page saved before that, or a
 * look changed since, can still have some.
 */
export function designProblems(design: PageDesign): string[] {
  const theme = designTheme(design);
  return [...contrastIssues(theme), ...pageBackgroundIssues(theme)].map(
    (issue) =>
      // "Links on cards are…", "Text on cards is…": the first word decides.
      `${issue.label} ${/^\S+s /.test(issue.label) ? 'are' : 'is'} too faint to read.`
  );
}

/**
 * The draft's problems. `kept` is the uploaded pictures still kept for the
 * page (keptFiles); without it, pictures aren't checked.
 */
export function publishProblems(
  draft: SiteSnapshot,
  kept?: ReadonlySet<string>
): NeedsFix[] {
  const fixes: NeedsFix[] = [];
  for (const page of draft.pages) {
    for (const block of page.blocks) {
      const problems = [...blockProblems(block.type, block.props)];
      if (kept && ownFiles(block.props).some((id) => !kept.has(id)))
        problems.push(MISSING_PICTURE);
      if (problems.length)
        fixes.push({
          blockId: block.id,
          label: blockPanel(block.type)?.label ?? block.type,
          problems,
        });
    }
    if (page.blocks.length === 0)
      fixes.push({
        blockId: null,
        label: page.title,
        problems: ['Add at least one section to your page.'],
      });
  }
  const theme = readDesign(draft.theme);
  const design = designProblems(theme);
  if (kept && ownFiles(theme.background).some((id) => !kept.has(id)))
    design.unshift(MISSING_BACKGROUND);
  if (design.length)
    fixes.push({ blockId: null, label: DESIGN_FIX, problems: design });
  return fixes;
}

/**
 * Whether to remind the creator to add a Privacy policy before the draft
 * goes live (#10): 'sells' or 'collects' when a block takes payments or
 * visitors' details and the site has no Privacy policy link, and no written
 * one with a published version. Never a reason to hold back a publish.
 */
export const draftPrivacyReminder = (
  draft: SiteSnapshot,
  written: readonly WrittenPolicy[] = []
) =>
  privacyReminder(
    draft.pages.flatMap((page) => page.blocks.map((block) => block.type)),
    draft.legal,
    detailsKind,
    isSafeHref,
    written
  );
