/*
 * The checks a site's draft passes before it's published (#21). Anything
 * listed here shows as "Needs a fix", with a link to the block in the
 * editor (or its Design tab), and publishing waits until the list is empty.
 */
import {
  anchorId,
  contrastIssues,
  isSafeHref,
  PAGE_CUSTOM_STYLE_SETTING,
  pageBackgroundIssues,
} from '@levuche/ui';
import {
  blockPanel,
  blockProblems,
  detailsKind,
  linkAddresses,
  sellsProduct,
} from './blocks.ts';
import { styleProblems } from './custom-style.ts';
import type { AgentChange, SiteSnapshot } from './db.ts';
import {
  designTheme,
  highlightColorProblem,
  readDesign,
  type PageDesign,
} from './design.ts';
import { priceReminder, privacyReminder, type WrittenPolicy } from './legal.ts';
import { saleNote } from './selling/sale-note.ts';
import { showsOwnPrice } from './shown-prices.ts';
import { appUrl } from './site.ts';
import { ORDER_OF_PAGES } from './site-pages.ts';

export interface NeedsFix {
  /** The block to fix, or null for the page as a whole. */
  blockId: string | null;
  /** The block's name in the editor, or the page's title. */
  label: string;
  problems: string[];
  /** The page it's on, when the site has several (#22). */
  page?: { id: string; title: string };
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
 * Every uploaded picture the draft shows, its background picture, sharing
 * picture and site icon included, to look up with keptFiles.
 */
export const draftFiles = (draft: SiteSnapshot) => [
  ...ownFiles(readDesign(draft.theme).background),
  // The sharing picture and site icon (C17).
  ...ownFiles([draft.settings?.sharePicture, draft.settings?.siteIcon]),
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
  return [
    ...[...contrastIssues(theme), ...pageBackgroundIssues(theme)].map(
      (issue) =>
        // "Links on cards are…", "Text on cards is…": the first word decides.
        `${issue.label} ${/^\S+s /.test(issue.label) ? 'are' : 'is'} too faint to read.`
    ),
    // The site's custom style, line by line, until ui draws it (C19).
    ...styleProblems(design.customCss, 'site', PAGE_CUSTOM_STYLE_SETTING.label),
  ];
}

/**
 * The name a jump link (#name) uses to reach this section, as the live page
 * writes it, or '' when the section has none.
 */
export function linkName(type: string, props: unknown): string {
  const field = blockPanel(type)?.settings.find((one) => one.name === 'id');
  const value =
    field && props && typeof props === 'object'
      ? (props as Record<string, unknown>).id
      : undefined;
  return typeof value === 'string' ? anchorId(value) : '';
}

/**
 * What to say when a section's own colour for words set apart is too faint
 * even for a title, by the rule the page's own goes by (#731), or null. The
 * editor's Publish sheet says it too.
 */
export function sectionHighlightProblem(
  design: PageDesign,
  props: unknown
): string | null {
  const look = (props ?? {}) as Record<string, unknown>;
  const unread =
    typeof look.highlightColor === 'string'
      ? highlightColorProblem(design, look.highlightColor, look)
      : null;
  return unread
    ? `Words set apart in its colour read at ${unread.ratio} to 1 on this section${design.scheme === 'auto' ? ` (${unread.version})` : ''}. Pick a colour that reads at ${unread.needed} to 1, or take it off.`
    : null;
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
  const theme = readDesign(draft.theme);
  const several = draft.pages.length > 1;
  for (const page of draft.pages) {
    const on = several ? { page: { id: page.id, title: page.title } } : {};
    // A jump link reaches only the first section with its name (#246).
    const anchors = new Set<string>();
    for (const block of page.blocks) {
      const problems = [...blockProblems(block.type, block.props)];
      const anchor = linkName(block.type, block.props);
      if (anchor && anchors.has(anchor))
        problems.push(
          `“#${anchor}” already takes visitors to another section on this page. Give this one another name for links.`
        );
      if (anchor) anchors.add(anchor);
      const unread = sectionHighlightProblem(theme, block.props);
      if (unread) problems.push(unread);
      if (kept && ownFiles(block.props).some((id) => !kept.has(id)))
        problems.push(MISSING_PICTURE);
      if (problems.length)
        fixes.push({
          blockId: block.id,
          label: blockPanel(block.type)?.label ?? block.type,
          problems,
          ...on,
        });
    }
    if (page.blocks.length === 0)
      fixes.push({
        blockId: null,
        label: page.title,
        problems: ['Add at least one section to your page.'],
        ...on,
      });
  }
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
    draft.pages.flatMap((page) => page.blocks),
    draft.legal,
    detailsKind,
    isSafeHref,
    written
  );

/**
 * Whether to remind the creator of a Refund policy and a Legal notice
 * before the draft goes live (#664): a section shows a price Levuche doesn't
 * sell at, and one of them is missing. Never a reason to hold back a publish.
 */
export const draftPriceReminder = (
  draft: SiteSnapshot,
  written: readonly WrittenPolicy[] = []
) =>
  draft.pages.some((page) =>
    page.blocks.some((block) => showsOwnPrice(block, sellsProduct))
  )
    ? priceReminder(draft.legal, isSafeHref, written)
    : null;

/** One line of the Publish sheet's list of what AI agents changed. */
export interface AgentChangeLine {
  /** The section, to link to it in the editor; null for a page or the site. */
  blockId: string | null;
  /** The section's name in the editor, the page's title, or what changed. */
  label: string;
  /** The page it's on, by title; empty for the whole site. */
  page: string;
  what: 'added' | 'changed' | 'removed' | 'reordered' | 'layout' | 'site';
  /** Where the section's links really go, so nothing hides behind words. */
  links: string[];
  /**
   * A selling section that isn't on sale (#193): "Not on sale yet · added
   * by your assistant" for one an agent added, else "Not on sale yet".
   */
  sale?: string;
}

/** The most links shown for one section on the Publish sheet. */
export const AGENT_LINKS_SHOWN = 5;

/**
 * What the Publish screen showed of AI agents' work on the draft, for its
 * form to carry and publishSite to compare (docs/AGENTS.md): the newest
 * change an agent made and, while one stands, the agent's last discard
 * (app#1083). A discard leaves no line in the list, since it only puts
 * parts back to the live version, but it changes what a publish sends out,
 * so one made after the screen was drawn stops the publish as a change does.
 */
export function agentSeenMark(
  newestChange: string | undefined,
  discarded: { agent: string | null; at: string } | null
): string {
  const change = newestChange ?? '';
  return discarded?.agent ? `${change}|${discarded.at}` : change;
}

/**
 * What AI agents changed since the live version, as the creator should see
 * it before publishing (docs/AGENTS.md): one line per section, by what it
 * comes to now (added, then changed, is "added"; added, then removed, is
 * nothing), with each section's links, and one line per page put in a new
 * order. `changes` come from siteStore.agentChanges, oldest first.
 */
export function agentChangeLines(
  changes: readonly AgentChange[],
  draft: SiteSnapshot
): AgentChangeLine[] {
  const pages = new Map(draft.pages.map((page) => [page.id, page]));
  const blocks = new Map(
    draft.pages.flatMap((page) =>
      page.blocks.map((block) => [block.id, { block, page }] as const)
    )
  );
  const lines = new Map<string, AgentChangeLine>();
  // Sections an agent added since the live version: they aren't live yet.
  const added = new Set<string>();
  for (const change of changes) {
    const page = pages.get(change.pageId);
    if (
      change.action === 'design' ||
      change.action === 'sharing' ||
      change.action === 'policy' ||
      change.action === 'footer'
    ) {
      lines.set(change.action, {
        blockId: null,
        label:
          change.action === 'design'
            ? 'Design'
            : change.action === 'policy'
              ? 'Policy links'
              : change.action === 'footer'
                ? 'Footer'
                : 'Search and sharing, and link tagging',
        page: '',
        what: 'site',
        links: [],
      });
      continue;
    }
    if (change.action === 'layout') {
      if (page)
        lines.set(`layout:${page.id}`, {
          blockId: null,
          label: page.title,
          page: page.title,
          what: 'layout',
          links: [],
        });
      continue;
    }
    if (change.action === 'reordered' && change.blockType === ORDER_OF_PAGES) {
      lines.set('pages', {
        blockId: null,
        label: 'Order of pages',
        page: '',
        what: 'site',
        links: [],
      });
      continue;
    }
    if (!change.blockId && change.action !== 'reordered') {
      // The page itself (#1499), by what it comes to now.
      const key = `page:${change.pageId}`;
      if (change.action === 'added') added.add(change.pageId);
      const isNew = added.has(change.pageId);
      // Added then removed, or removed then put back, comes to nothing.
      if (page && change.action === 'removed') continue;
      if (!page && isNew) lines.delete(key);
      else
        lines.set(key, {
          blockId: null,
          label: page ? `${page.title} page` : 'A page',
          page: '',
          what: isNew ? 'added' : page ? 'changed' : 'removed',
          links: [],
        });
      continue;
    }
    if (change.action === 'reordered' || !change.blockId) {
      if (page)
        lines.set(`order:${page.id}`, {
          blockId: null,
          label: page.title,
          page: page.title,
          what: 'reordered',
          links: [],
        });
      continue;
    }
    const key = `block:${change.blockId}`;
    if (change.action === 'added') added.add(change.blockId);
    const isNew = added.has(change.blockId);
    const now = blocks.get(change.blockId);
    if (!now) {
      // Gone from the draft: nothing to say if an agent also added it.
      if (isNew) lines.delete(key);
      else
        lines.set(key, {
          blockId: null,
          label:
            blockPanel(change.blockType ?? '')?.label ??
            change.blockType ??
            'A section',
          page: page?.title ?? '',
          what: 'removed',
          links: [],
        });
      continue;
    }
    lines.set(key, {
      blockId: change.blockId,
      label: blockPanel(now.block.type)?.label ?? now.block.type,
      page: now.page.title,
      what: isNew ? 'added' : 'changed',
      links: [],
    });
  }
  return [...lines.values()].map((line) => {
    const now = line.blockId ? blocks.get(line.blockId) : undefined;
    if (!now) return line;
    const sale = saleNote(now.block, line.what === 'added');
    return {
      ...line,
      links: [...new Set(linkAddresses(now.block.type, now.block.props))].slice(
        0,
        AGENT_LINKS_SHOWN
      ),
      ...(sale ? { sale } : {}),
    };
  });
}
