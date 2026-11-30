/*
 * The checks a site's draft passes before it's published (#21). Anything
 * listed here shows as "Needs a fix", with a link to the block in the
 * editor, and publishing waits until the list is empty.
 */
import { isSafeHref } from '@levuche/ui';
import { blockPanel, blockProblems, detailsKind } from './blocks';
import type { SiteSnapshot } from './db';
import { privacyReminder } from './legal';

export interface NeedsFix {
  /** The block to fix, or null for the page as a whole. */
  blockId: string | null;
  /** The block's name in the editor, or the page's title. */
  label: string;
  problems: string[];
}

export function publishProblems(draft: SiteSnapshot): NeedsFix[] {
  const fixes: NeedsFix[] = [];
  for (const page of draft.pages) {
    for (const block of page.blocks) {
      const problems = blockProblems(block.type, block.props);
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
  return fixes;
}

/**
 * Whether to remind the creator to link a Privacy policy before the draft
 * goes live (#10): 'sells' or 'collects' when a block takes payments or
 * visitors' details and the site has no Privacy policy link. Never a reason
 * to hold back a publish.
 */
export const draftPrivacyReminder = (draft: SiteSnapshot) =>
  privacyReminder(
    draft.pages.flatMap((page) => page.blocks.map((block) => block.type)),
    draft.legal,
    detailsKind,
    isSafeHref
  );
