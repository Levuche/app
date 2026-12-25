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
import { freePagePath } from './site-pages.ts';

/** One part of the draft that differs from the live version. */
export interface DraftChange {
  /** Picks the part out: `block:<id>`, `order:<page>`, `home`, `design`… */
  key: string;
  kind:
    | 'section-added'
    | 'section-changed'
    | 'section-removed'
    | 'order'
    | 'arrangement'
    | 'frame'
    | 'page'
    | 'page-added'
    | 'page-removed'
    | 'page-order'
    | 'home'
    | 'design'
    | 'footer'
    | 'policy-links'
    | 'sharing'
    | 'sharing-look'
    | 'tag-links';
  pageId?: string;
  /** The page that was Home, for a change of Home. */
  oldHomeId?: string;
  /** The page's name, for a change to the settings of one that isn't Home. */
  page?: string;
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
 * - A page the draft no longer has is there as the version holds it, and
 *   one the version never had isn't (#22).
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
    pages: live.pages.map((page) => {
      const now = drafted.get(page.id);
      return {
        id: page.id,
        path: page.path ?? now?.path ?? '',
        title: page.title ?? now?.title ?? '',
        frame: page.frame ?? now?.frame ?? 'beside',
        hidden: page.hidden ?? now?.hidden ?? false,
        shareTitle:
          page.shareTitle === undefined
            ? (now?.shareTitle ?? null)
            : page.shareTitle,
        shareDescription:
          page.shareDescription === undefined
            ? (now?.shareDescription ?? null)
            : page.shareDescription,
        blocks: page.blocks.map((block) =>
          withoutCopiedCover(
            isRecord(block.props) ? block : { ...block, props: {} },
            covers
          )
        ),
        layouts: page.layouts ?? {},
      };
    }),
  };
}

/** The ids both lists of pages have, in the order `pages` has them. */
const shared = (pages: PageSnapshot[], others: PageSnapshot[]) => {
  const there = new Set(others.map((page) => page.id));
  return pages.flatMap((page) => (there.has(page.id) ? [page.id] : []));
};

/** The page at the site's own address. */
const homeOf = (site: SiteSnapshot) =>
  site.pages.find((page) => page.path === '');

/** The Home of each when they aren't the same page, or null (#22). */
function homesOf(draft: SiteSnapshot, live: SiteSnapshot) {
  const [now, was] = [homeOf(draft), homeOf(live)];
  return now && was && now.id !== was.id ? { now, was } : null;
}

/**
 * Every part of `draft` that differs from `live` (liveAsDraft's answer),
 * page by page in reading order, then the parts that belong to the whole
 * site. Empty when the two are the same. A page only one of them has is one
 * change, whatever is on it. Another page as Home is one change too, with
 * the addresses and the places the two pages swap.
 */
export function draftChanges(
  draft: SiteSnapshot,
  live: SiteSnapshot
): DraftChange[] {
  const changes: DraftChange[] = [];
  const lives = new Map(live.pages.map((page) => [page.id, page]));
  const homes = homesOf(draft, live);
  for (const page of draft.pages) {
    const was = lives.get(page.id);
    const pageId = page.id;
    if (!was) {
      changes.push({ key: `page:${pageId}`, kind: 'page-added', pageId });
      continue;
    }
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
    if (
      page.title !== was.title ||
      (page.hidden !== was.hidden && pageId !== homes?.now.id) ||
      (page.path !== was.path &&
        pageId !== homes?.now.id &&
        pageId !== homes?.was.id)
    )
      changes.push({
        key: `page:${pageId}`,
        kind: 'page',
        pageId,
        ...(page.path ? { page: page.title } : {}),
      });
    if (
      (page.shareTitle ?? null) !== (was.shareTitle ?? null) ||
      (page.shareDescription ?? null) !== (was.shareDescription ?? null)
    )
      changes.push({ key: `sharing:${pageId}`, kind: 'sharing', pageId });
  }
  const drafted = new Set(draft.pages.map((page) => page.id));
  for (const page of live.pages)
    if (!drafted.has(page.id))
      changes.push({
        key: `page:${page.id}`,
        kind: 'page-removed',
        pageId: page.id,
      });
  if (homes)
    changes.push({
      key: 'home',
      kind: 'home',
      pageId: homes.now.id,
      oldHomeId: homes.was.id,
    });
  const apart = (ids: string[]) =>
    ids.filter((id) => id !== homes?.now.id && id !== homes?.was.id).join();
  if (
    apart(shared(draft.pages, live.pages)) !==
    apart(shared(live.pages, draft.pages))
  )
    changes.push({ key: 'pages', kind: 'page-order' });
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
 * `pages` with an address each: one that would share another's keeps the
 * address it has in `draft`, or takes the next free one (shop-2).
 */
function ownAddresses(
  pages: PageSnapshot[],
  draft: PageSnapshot[]
): PageSnapshot[] {
  const had = new Map(draft.map((page) => [page.id, page.path]));
  // Whoever has its address in the draft already has the first claim to it.
  const used = new Set(
    pages.flatMap((page) => (had.get(page.id) === page.path ? page.path : []))
  );
  return pages.map((page) => {
    if (had.get(page.id) === page.path) return page;
    const now = had.get(page.id);
    let path = page.path;
    // Nobody is given the site's own address: only its Home has that.
    if (used.has(path) && now && !used.has(now)) path = now;
    // One that was Home, back beside the Home there is now, has a name only.
    const base = page.path || freePagePath(page.title, used);
    if (used.has(path)) path = base;
    for (let n = 2; used.has(path); n++) path = `${base}-${n}`;
    used.add(path);
    return path === page.path ? page : { ...page, path };
  });
}

/**
 * The draft with only the changes named by `keys` put back to the live
 * version (app#1062): what Discard on one line of What changed writes.
 * `live` is liveAsDraft's answer and `keys` are DraftChange keys; a key
 * that names no change is ignored. With every change's key, the answer is
 * `live` itself.
 *
 * - A changed section becomes the live one, in the place it has now.
 * - An added section is taken off.
 * - A removed section comes back after the nearest section that came
 *   before it live and is on the page now, or first when none is.
 * - The order puts the sections both have back in their live order, in the
 *   places those sections hold now, so an added section stays where it is.
 *
 * The same goes for pages (#22): an added one is taken off, a removed one
 * comes back after the nearest page before it, with everything on it, and
 * their order is the live one again. An address another page of the draft
 * has now stays with that page. The live Home is Home again with `home`,
 * which a new page that is Home can't be taken off without.
 *
 * An arrangement may name a section that's gone or miss one that's back:
 * the page fits every arrangement before it's drawn (src/lib/arrange.ts).
 */
export function withoutChanges(
  draft: SiteSnapshot,
  live: SiteSnapshot,
  keys: readonly string[]
): SiteSnapshot {
  const picked = new Set(keys);
  const homes = homesOf(draft, live);
  if (homes) {
    const { now, was } = homes;
    if (
      picked.has(`page:${now.id}`) &&
      !live.pages.some((page) => page.id === now.id)
    )
      picked.add('home');
    if (picked.has('home') && !draft.pages.some((page) => page.id === was.id))
      picked.add(`page:${was.id}`);
  }
  const homeBack = homes && picked.has('home') ? homes : null;
  const lives = new Map(live.pages.map((page) => [page.id, page]));
  let pages = draft.pages.flatMap((page): PageSnapshot[] => {
    const was = lives.get(page.id);
    if (!was) {
      if (picked.has(`page:${page.id}`)) return [];
      return [
        // A new page that was to be Home keeps its place under its own name.
        page.id === homeBack?.now.id
          ? {
              ...page,
              path: freePagePath(
                page.title,
                new Set(draft.pages.map((one) => one.path))
              ),
            }
          : page,
      ];
    }
    const before = new Map(was.blocks.map((block) => [block.id, block]));
    let blocks = page.blocks.flatMap((block) => {
      if (!picked.has(`block:${block.id}`)) return [block];
      const old = before.get(block.id);
      return old ? [old] : [];
    });
    was.blocks.forEach((block, index) => {
      if (!picked.has(`block:${block.id}`)) return;
      if (blocks.some((now) => now.id === block.id)) return;
      let at = 0;
      for (let earlier = index - 1; earlier >= 0; earlier--) {
        const found = blocks.findIndex(
          (now) => now.id === was.blocks[earlier].id
        );
        if (found >= 0) {
          at = found + 1;
          break;
        }
      }
      blocks.splice(at, 0, block);
    });
    if (picked.has(`order:${page.id}`)) {
      const here = new Map(blocks.map((block) => [block.id, block]));
      const inLiveOrder = was.blocks.flatMap((block) => {
        const now = here.get(block.id);
        return now ? [now] : [];
      });
      let next = 0;
      blocks = blocks.map((block) =>
        before.has(block.id) ? inLiveOrder[next++] : block
      );
    }
    const layouts = { ...page.layouts };
    for (const screen of ['phone', 'tablet', 'desktop']) {
      if (!picked.has(`layout:${page.id}:${screen}`)) continue;
      if (was.layouts[screen] === undefined) delete layouts[screen];
      else layouts[screen] = was.layouts[screen];
    }
    const whole = picked.has(`page:${page.id}`);
    // Both addresses, and that the new Home shows, go with the Home.
    const isNow = page.id === homes?.now.id;
    const swaps = isNow || page.id === homes?.was.id;
    const sharing = picked.has(`sharing:${page.id}`);
    return [
      {
        ...page,
        title: whole ? was.title : page.title,
        path: swaps
          ? homeBack
            ? was.path
            : page.path
          : whole
            ? was.path
            : page.path,
        hidden: (isNow ? homeBack : whole) ? was.hidden : page.hidden,
        frame: picked.has(`frame:${page.id}`) ? was.frame : page.frame,
        shareTitle: sharing ? was.shareTitle : page.shareTitle,
        shareDescription: sharing
          ? was.shareDescription
          : page.shareDescription,
        blocks,
        layouts,
      },
    ];
  });
  live.pages.forEach((page, index) => {
    if (!picked.has(`page:${page.id}`)) return;
    if (pages.some((now) => now.id === page.id)) return;
    const before = live.pages
      .slice(0, index)
      .findLast((earlier) => pages.some((now) => now.id === earlier.id));
    pages.splice(
      before ? pages.findIndex((now) => now.id === before.id) + 1 : 0,
      0,
      page
    );
  });
  if (homeBack && lives.has(homeBack.now.id)) {
    // The page goes back to its live place among the others.
    const index = live.pages.findIndex((page) => page.id === homeBack.now.id);
    const [moved] = pages.splice(
      pages.findIndex((page) => page.id === homeBack.now.id),
      1
    );
    const before = live.pages
      .slice(0, index)
      .findLast((earlier) => pages.some((now) => now.id === earlier.id));
    pages.splice(
      before ? pages.findIndex((now) => now.id === before.id) + 1 : 0,
      0,
      moved
    );
  }
  if (picked.has('pages')) {
    const here = new Map(pages.map((page) => [page.id, page]));
    const inLiveOrder = live.pages.flatMap((page) => here.get(page.id) ?? []);
    let next = 0;
    pages = pages.map((page) =>
      lives.has(page.id) ? inLiveOrder[next++] : page
    );
  }
  pages = ownAddresses(pages, draft.pages);
  // Home is first whatever else goes back.
  pages = [
    ...pages.filter((page) => page.path === ''),
    ...pages.filter((page) => page.path !== ''),
  ];
  let legal: LegalLinks | undefined = draft.legal;
  if (picked.has('policy-links')) {
    // The live links, with the draft's own footer and contact details.
    legal = { ...(live.legal ?? {}) };
    if (draft.legal?.footer === undefined) delete legal.footer;
    else legal.footer = draft.legal.footer;
    if (draft.legal?.contact === undefined) delete legal.contact;
    else legal.contact = draft.legal.contact;
  }
  if (picked.has('footer')) {
    legal = { ...(legal ?? {}) };
    if (live.legal?.footer === undefined) delete legal.footer;
    else legal.footer = live.legal.footer;
  }
  let settings = draft.settings;
  if (picked.has('sharing-look')) {
    settings = { ...settings };
    for (const key of ['sharePicture', 'barColor', 'siteIcon'] as const) {
      const value = live.settings?.[key];
      if (value) settings[key] = value;
      else delete settings[key];
    }
  }
  if (picked.has('tag-links'))
    settings = { ...settings, tagLinks: Boolean(live.settings?.tagLinks) };
  return {
    ...draft,
    theme: picked.has('design') ? live.theme : draft.theme,
    legal,
    settings,
    pages,
  };
}

/**
 * The parts of the draft a write over these changes saves again, as
 * draft_saves names them (#437): a teammate whose open screen then saves
 * over one of them is refused, and told who changed it.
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
    if (
      change.pageId &&
      ['page', 'page-added', 'page-removed'].includes(change.kind)
    )
      add(PART.page(change.pageId));
    if (change.kind === 'page-order') add(PART.pages());
    if (change.kind === 'home' && change.pageId && change.oldHomeId) {
      add(PART.pages());
      add(PART.page(change.pageId));
      add(PART.page(change.oldHomeId));
    }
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
  const pages = changes.filter(
    (change) => change.kind === 'page-added' || change.kind === 'page-removed'
  ).length;
  const settings = changes.flatMap((change) => change.page ?? []);
  return listed(
    [
      pages === 1 ? '1 page' : pages ? `${pages} pages` : '',
      has('home') ? 'which page is Home' : '',
      has('page-order') ? 'the order of pages' : '',
      sections === 1 ? '1 section' : sections ? `${sections} sections` : '',
      has('order') ? 'the order of sections' : '',
      has('arrangement') ? 'how sections are arranged' : '',
      has('frame') ? 'the page layout' : '',
      changes.some((change) => change.kind === 'page' && !change.page)
        ? 'the page’s name'
        : '',
      settings.length === 1
        ? `the settings of ${settings[0]}`
        : settings.length
          ? `the settings of ${settings.length} pages`
          : '',
      has('design') ? 'the design' : '',
      has('footer') ? 'the footer' : '',
      has('policy-links') ? 'the policy links' : '',
      has('sharing', 'sharing-look') ? 'the search and sharing settings' : '',
      has('tag-links') ? 'link tagging' : '',
    ].filter(Boolean)
  );
}
