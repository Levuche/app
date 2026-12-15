/*
 * What a draft changes from the live version, part by part (app#1061).
 *
 * The draft is the site's own rows and a published version is one frozen
 * copy of them (SiteSnapshot), with each section's id kept. So the two can
 * be compared part by part: a section added, changed or removed, the order
 * of sections, a screen's arrangement, the design and the settings that go
 * live with a publish. Discard changes writes the live version back over
 * the draft (siteStore.discardDraft) and uses this to say what that puts
 * back and whose open screens it reaches.
 *
 * Plain data and functions with relative imports only, so node's test
 * runner loads it.
 */
import type { PageSnapshot, SiteSnapshot } from './db.ts';
import { PART, type Part } from './draft-saves.ts';
import type { LegalLinks } from './legal.ts';
import { sameJson } from './same-json.ts';

/** One part of the draft that differs from the live version. */
export interface DraftChange {
  /** Picks the part out: `block:<id>`, `order:<page>`, `design`… */
  key: string;
  kind:
    | 'section-added'
    | 'section-changed'
    | 'section-removed'
    | 'order'
    | 'arrangement'
    | 'frame'
    | 'page'
    | 'design'
    | 'footer'
    | 'policy-links'
    | 'sharing'
    | 'sharing-look'
    | 'tag-links';
  pageId?: string;
  blockId?: string;
  /** The section's @levuche/ui type, for its name. */
  blockType?: string;
  /** The screen an arrangement is for: phone, tablet or desktop. */
  screen?: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * The policy links alone: without the footer, which is its own part, and
 * without the contact details buyers see, which are a selling setting and
 * never part of a discard.
 */
function policyLinks(legal: LegalLinks | undefined) {
  const links: Record<string, unknown> = { ...legal };
  delete links.footer;
  delete links.contact;
  // No links to other pages and an empty list of them are the same.
  if (Array.isArray(links.custom) && links.custom.length === 0)
    delete links.custom;
  return links;
}

/** The sharing look as saved: unset and missing are the same. */
const sharingLook = (settings: SiteSnapshot['settings']) => ({
  sharePicture: settings?.sharePicture ?? null,
  barColor: settings?.barColor ?? null,
  siteIcon: settings?.siteIcon ?? null,
});

/**
 * A section's settings without a cover that was only copied at publish
 * (#262, withCovers in db.ts): `covers` are the ids of the site's copied
 * covers, and a poster that is one of them was never the creator's.
 */
function withoutCopiedCover(
  block: PageSnapshot['blocks'][number],
  covers: ReadonlySet<string>
) {
  const { poster } = block.props;
  if (block.type !== 'youtube-video' || typeof poster !== 'string')
    return block;
  const file = poster.split('/').at(-1) ?? '';
  if (!covers.has(file)) return block;
  const props = { ...block.props };
  delete props.poster;
  return { ...block, props };
}

/**
 * The live version as the draft would hold it, to compare the draft with
 * and to write back over it.
 *
 * - A cover copied for a YouTube section at publish isn't the creator's, so
 *   it's left out (`covers`: the ids of the site's copied covers).
 * - A part an older version doesn't hold (policy links, sharing words and
 *   look, link tagging) is the draft's own: there's no live one to go back
 *   to.
 * - The contact details buyers see stay the draft's: they're a selling
 *   setting with their own screen.
 * - A page the draft no longer has, or one the version never had, is left
 *   out; the caller checks the pages match before it writes anything.
 */
export function liveAsDraft(
  live: SiteSnapshot,
  draft: SiteSnapshot,
  covers: ReadonlySet<string> = new Set()
): SiteSnapshot {
  const drafted = new Map(draft.pages.map((page) => [page.id, page]));
  const legal: LegalLinks = { ...(live.legal ?? draft.legal ?? {}) };
  if (draft.legal?.contact === undefined) delete legal.contact;
  else legal.contact = draft.legal.contact;
  return {
    theme: live.theme,
    legal,
    settings: live.settings
      ? {
          tagLinks: live.settings.tagLinks ?? draft.settings?.tagLinks,
          ...(live.settings.sharePicture
            ? { sharePicture: live.settings.sharePicture }
            : {}),
          ...(live.settings.barColor
            ? { barColor: live.settings.barColor }
            : {}),
          ...(live.settings.siteIcon
            ? { siteIcon: live.settings.siteIcon }
            : {}),
        }
      : draft.settings,
    pages: live.pages.flatMap((page) => {
      const now = drafted.get(page.id);
      if (!now) return [];
      return [
        {
          id: page.id,
          path: now.path,
          title: page.title ?? now.title,
          frame: page.frame ?? now.frame,
          hidden: page.hidden ?? now.hidden,
          shareTitle:
            page.shareTitle === undefined
              ? (now.shareTitle ?? null)
              : page.shareTitle,
          shareDescription:
            page.shareDescription === undefined
              ? (now.shareDescription ?? null)
              : page.shareDescription,
          blocks: page.blocks.map((block) =>
            withoutCopiedCover(
              isRecord(block.props) ? block : { ...block, props: {} },
              covers
            )
          ),
          layouts: page.layouts ?? {},
        },
      ];
    }),
  };
}

/** Whether both hold the same pages, by id: only then can one be written over the other. */
export function samePages(a: SiteSnapshot, b: SiteSnapshot) {
  const ids = (snapshot: SiteSnapshot) =>
    snapshot.pages
      .map((page) => page.id)
      .sort()
      .join(' ');
  return ids(a) === ids(b);
}

/**
 * Every part of `draft` that differs from `live` (liveAsDraft's answer),
 * page by page in reading order, then the parts that belong to the whole
 * site. Empty when the two are the same.
 */
export function draftChanges(
  draft: SiteSnapshot,
  live: SiteSnapshot
): DraftChange[] {
  const changes: DraftChange[] = [];
  const lives = new Map(live.pages.map((page) => [page.id, page]));
  for (const page of draft.pages) {
    const was = lives.get(page.id);
    if (!was) continue;
    const pageId = page.id;
    const before = new Map(was.blocks.map((block) => [block.id, block]));
    const now = new Map(page.blocks.map((block) => [block.id, block]));
    for (const block of page.blocks) {
      const old = before.get(block.id);
      if (!old)
        changes.push({
          key: `block:${block.id}`,
          kind: 'section-added',
          pageId,
          blockId: block.id,
          blockType: block.type,
        });
      else if (old.type !== block.type || !sameJson(old.props, block.props))
        changes.push({
          key: `block:${block.id}`,
          kind: 'section-changed',
          pageId,
          blockId: block.id,
          blockType: block.type,
        });
    }
    for (const block of was.blocks)
      if (!now.has(block.id))
        changes.push({
          key: `block:${block.id}`,
          kind: 'section-removed',
          pageId,
          blockId: block.id,
          blockType: block.type,
        });
    // The order of the sections both have: adding or removing one doesn't
    // reorder the rest.
    const kept = (
      blocks: PageSnapshot['blocks'],
      other: Map<string, unknown>
    ) => blocks.filter((block) => other.has(block.id)).map((block) => block.id);
    if (kept(page.blocks, before).join() !== kept(was.blocks, now).join())
      changes.push({ key: `order:${pageId}`, kind: 'order', pageId });
    for (const screen of ['phone', 'tablet', 'desktop'])
      if (!sameJson(page.layouts[screen] ?? null, was.layouts[screen] ?? null))
        changes.push({
          key: `layout:${pageId}:${screen}`,
          kind: 'arrangement',
          pageId,
          screen,
        });
    if (page.frame !== was.frame)
      changes.push({ key: `frame:${pageId}`, kind: 'frame', pageId });
    if (page.title !== was.title || page.hidden !== was.hidden)
      changes.push({ key: `page:${pageId}`, kind: 'page', pageId });
    if (
      (page.shareTitle ?? null) !== (was.shareTitle ?? null) ||
      (page.shareDescription ?? null) !== (was.shareDescription ?? null)
    )
      changes.push({ key: `sharing:${pageId}`, kind: 'sharing', pageId });
  }
  if (!sameJson(draft.theme, live.theme))
    changes.push({ key: 'design', kind: 'design' });
  if (!sameJson(draft.legal?.footer ?? null, live.legal?.footer ?? null))
    changes.push({ key: 'footer', kind: 'footer' });
  if (!sameJson(policyLinks(draft.legal), policyLinks(live.legal)))
    changes.push({ key: 'policy-links', kind: 'policy-links' });
  if (!sameJson(sharingLook(draft.settings), sharingLook(live.settings)))
    changes.push({ key: 'sharing-look', kind: 'sharing-look' });
  if (Boolean(draft.settings?.tagLinks) !== Boolean(live.settings?.tagLinks))
    changes.push({ key: 'tag-links', kind: 'tag-links' });
  return changes;
}

/**
 * The parts of the draft a write over these changes saves again, as
 * draft_saves names them (#437): a teammate whose open screen then saves
 * over one of them is refused, and told who changed it. A page's title has
 * no such part.
 */
export function changedParts(changes: readonly DraftChange[]): Part[] {
  const parts = new Map<string, Part>();
  const add = (part: Part) => parts.set(part.what, part);
  for (const change of changes) {
    if (change.blockId) add(PART.block(change.blockId));
    if (
      change.pageId &&
      (change.kind === 'order' ||
        change.kind === 'section-added' ||
        change.kind === 'section-removed')
    )
      add(PART.order(change.pageId));
    if (change.kind === 'arrangement' && change.pageId && change.screen)
      add(PART.arrangement(change.pageId, change.screen));
    if (change.kind === 'frame' && change.pageId)
      add(PART.frame(change.pageId));
    if (change.kind === 'design') add(PART.design());
    if (change.kind === 'footer') add(PART.footer());
    if (change.kind === 'policy-links') add(PART.policyLinks());
    if (change.kind === 'sharing' || change.kind === 'sharing-look')
      add(PART.sharing());
    if (change.kind === 'tag-links') add(PART.tagLinks());
  }
  return [...parts.values()];
}

/** Words as a sentence lists them: "a", "a and b", "a, b and c". */
const listed = (words: string[]) =>
  words.length < 2
    ? words.join('')
    : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;

/**
 * What the changes are, in a few words for the end of a sentence: "3
 * sections, the order of sections and the design". Empty for no changes.
 */
export function changesInWords(changes: readonly DraftChange[]): string {
  const has = (...kinds: DraftChange['kind'][]) =>
    changes.some((change) => kinds.includes(change.kind));
  const sections = new Set(
    changes.flatMap((change) => (change.blockId ? [change.blockId] : []))
  ).size;
  return listed(
    [
      sections === 1 ? '1 section' : sections ? `${sections} sections` : '',
      has('order') ? 'the order of sections' : '',
      has('arrangement') ? 'how sections are arranged' : '',
      has('frame') ? 'the page layout' : '',
      has('page') ? 'the page’s name' : '',
      has('design') ? 'the design' : '',
      has('footer') ? 'the footer' : '',
      has('policy-links') ? 'the policy links' : '',
      has('sharing', 'sharing-look') ? 'the search and sharing settings' : '',
      has('tag-links') ? 'link tagging' : '',
    ].filter(Boolean)
  );
}
