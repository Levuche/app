// A creator's sites in D1 (tables in migrations/, explained in
// docs/DATABASE.md). Every read and change goes through siteStore, which
// only ever sees one Buildbase workspace's rows, so one creator can't read
// or change another's.
import type {
  D1Database,
  D1PreparedStatement,
  D1Result,
} from '@cloudflare/workers-types';
import type { LegalLinks } from './legal';
import type { PageFrame } from './page-layout';
import { type ToolOn, toolsColumns, toolsOn } from './page-tools.ts';
import { sameLook, type ShareWords, type SharingLook } from './sharing.ts';
import {
  changedParts,
  type DraftChange,
  draftChanges,
  liveAsDraft,
  withoutChanges,
} from './draft-changes.ts';
import { draftSaveStore, PART, type Part } from './draft-saves.ts';
import { KEPT_VERSION_SQL } from './versions-kept.ts';
import {
  keptSourcesOf,
  keptSourcesRead,
  type LeftOutPictures,
  unkeptPictures,
} from './kept-copies.ts';
import { UI_VERSION } from './ui-version.ts';
import {
  DAY_MS,
  newPreviewCode,
  type PreviewDays,
  type PreviewLink,
} from './preview-link.ts';
import { sellingRecords } from './selling/records.ts';
import { ORDER_OF_PAGES } from './site-pages.ts';
import type { StarterBlock } from './starter';

export type SiteStatus =
  'unpublished' | 'live' | 'offline' | 'paused' | 'deleted';

export interface Site {
  id: string;
  /** The address on levuche.page. */
  handle: string;
  status: SiteStatus;
  /** The version visitors see, while live. */
  liveVersion: number | null;
  /** Newer than the live version's publish time: live with draft changes. */
  draftChangedAt: string;
  /** When the live version was published; null before the first publish. */
  livePublishedAt: string | null;
  createdAt: string;
  /**
   * Links to other sites carry a tag saying the visit came from this page
   * (#7). Part of the draft: it goes live with the next publish.
   */
  tagLinks: boolean;
  /** The live site asks search engines not to list it (#7). Applies at once. */
  hideFromSearch: boolean;
  /**
   * Google Search Console's code for the page (src/lib/search-console.ts),
   * on its live Home. Applies at once, like hideFromSearch.
   */
  searchConsoleCode: string | null;
  /**
   * The live page shows the floating "Get your own page" badge (#8). On
   * unless the page holds the no-badge add-on and the creator switched it
   * off. Applies at once, like hideFromSearch.
   */
  showBadge: boolean;
  /** When it was deleted (#26); null unless its status is 'deleted'. */
  deletedAt: string | null;
  /**
   * The page is in the selling pilot (#186): staff turn it on. Off, it
   * shows no selling sections (src/lib/selling/switches.ts).
   */
  sellingAllowed: boolean;
  /** Buildbase's seller id, once the page has started selling (D3). */
  sellerRef: string | null;
  /** The day of its first order, paid or free (noteFirstOrder); it stays. */
  firstOrderAt: string | null;
  /**
   * The seller's account holder (D3): the Buildbase user who agreed and
   * did Stripe's form. Null before selling starts.
   */
  sellingHolder: string | null;
  /**
   * The account a showcase page was made for (#565), as
   * '<platform>:<handle>', or null for an ordinary page. A showcase can't
   * be published or have a private preview link (src/lib/showcase.ts).
   */
  showcaseFor: string | null;
}

/** How long a deleted site can be brought back as it was (#26). */
export const RESTORE_DAYS = 30;

/**
 * How long a site's old address sends visitors on to its new one after
 * the handle changes (#31), before anyone can take it.
 */
export const HOLD_DAYS = 90;

/** How many old addresses a site holds at once (#31). */
export const MAX_HELD_HANDLES = 3;

/** Why a handle change didn't happen. */
export type HandleChangeProblem = 'same' | 'taken' | 'too-many' | 'not-now';

/** Frees handles held past their time (?1 is now), so they can be taken. */
const FREE_HELD = `DELETE FROM handles WHERE kind = 'held' AND free_at <= ?1`;

/** The last moment a site deleted at `deletedAt` can be brought back. */
export const restoreUntil = (deletedAt: string) =>
  new Date(Date.parse(deletedAt) + RESTORE_DAYS * 86_400_000).toISOString();

/** A deleted site that can still be brought back. */
export const canRestore = (site: Pick<Site, 'status' | 'deletedAt'>) =>
  site.status === 'deleted' &&
  site.deletedAt !== null &&
  restoreUntil(site.deletedAt) > new Date().toISOString();

export interface Page {
  id: string;
  /** The address after the handle: '' for the home page. */
  path: string;
  title: string;
  position: number;
  isHome: boolean;
  /** Link only: not in the menu and not indexed. */
  hidden: boolean;
  /** Gone from the site at the next publish. */
  removed: boolean;
  frame: PageFrame;
  /** The title search engines and apps show; null: the profile's name. */
  shareTitle: string | null;
  /** The description they show; null: the profile's tagline. */
  shareDescription: string | null;
}

export interface Block {
  id: string;
  /** A @levuche/ui block id, as 'link-list'. */
  type: string;
  /** Its settings, as the block's settings panel describes them. */
  props: Record<string, unknown>;
  /** Reading order on the page, from 0. */
  position: number;
  /**
   * When its settings were last saved. A save names the time it last saw,
   * so a change made elsewhere meanwhile (an AI agent, another tab) isn't
   * quietly overwritten (updateBlockIf).
   */
  updatedAt: string;
}

/** A page and its blocks in reading order, by id (siteStore.blockOrder). */
export interface BlockOrder {
  pageId: string;
  ids: string[];
}

/** What a conditional block save did (updateBlockIf). */
export type BlockSave =
  { ok: true; updatedAt: string } | { ok: false; reason: 'gone' | 'changed' };

/**
 * A row's new saved time: now, or a millisecond after the last one when a
 * save lands within the same millisecond, so each save gets its own time
 * and a save naming the time it saw can't match a newer one (blocks here,
 * policy drafts in policy-store.ts).
 */
export const NEXT_UPDATED_AT = `CASE
  WHEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now') > updated_at
  THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  ELSE strftime('%Y-%m-%dT%H:%M:%fZ', updated_at, '+0.001 seconds') END`;

/** A block's columns, from `blocks b`. */
const BLOCK_COLUMNS =
  'b.id, b.type, b.props, b.position, b.updated_at AS updatedAt';
type BlockRow = Omit<Block, 'props'> & { props: string };
const toBlock = (row: BlockRow): Block => ({
  ...row,
  props: JSON.parse(row.props),
});

type PageRow = Omit<Page, 'isHome' | 'hidden' | 'removed'> &
  Record<'isHome' | 'hidden' | 'removed', 0 | 1>;

const SITE_COLUMNS = `s.id, h.handle, s.status, s.live_version AS liveVersion,
  s.draft_changed_at AS draftChangedAt, s.created_at AS createdAt,
  s.tag_links AS tagLinks, s.hide_from_search AS hideFromSearch,
  s.show_badge AS showBadge, s.search_console_code AS searchConsoleCode,
  s.deleted_at AS deletedAt, s.selling_allowed AS sellingAllowed,
  s.seller_ref AS sellerRef, s.selling_holder AS sellingHolder,
  s.first_order_at AS firstOrderAt,
  s.showcase_for AS showcaseFor,
  (SELECT v.published_at FROM versions v WHERE v.site_id = s.id
   AND v.number = s.live_version) AS livePublishedAt`;
const SITE_TABLES = `sites s JOIN handles h ON h.site_id = s.id AND h.kind = 'site'`;

const SITES = `SELECT ${SITE_COLUMNS} FROM ${SITE_TABLES}
  WHERE s.workspace_id = ?1`;

const OWN_SITE = 'site_id IN (SELECT id FROM sites WHERE workspace_id = ?1)';

type Flags = 'tagLinks' | 'hideFromSearch' | 'showBadge' | 'sellingAllowed';
type SiteRow = Omit<Site, Flags> & Record<Flags, 0 | 1>;

const toSite = (row: SiteRow): Site => ({
  ...row,
  tagLinks: row.tagLinks === 1,
  hideFromSearch: row.hideFromSearch === 1,
  showBadge: row.showBadge === 1,
  sellingAllowed: row.sellingAllowed === 1,
});

/**
 * Each workspace's site, as siteStore's `current()` answers it, for a list
 * of workspaces in one read, however many there are. A workspace with no
 * site isn't in the map. Only for workspaces Buildbase says the signed-in
 * person is on (listSites).
 */
export async function sitesByWorkspace(
  db: D1Database,
  workspaceIds: readonly string[]
): Promise<Map<string, Site>> {
  const sites = new Map<string, Site>();
  if (workspaceIds.length === 0) return sites;
  const { results } = await db
    .prepare(
      `SELECT s.workspace_id AS workspaceId, ${SITE_COLUMNS} FROM ${SITE_TABLES}
       WHERE s.workspace_id IN (SELECT value FROM json_each(?1))
       ORDER BY s.created_at`
    )
    .bind(JSON.stringify(workspaceIds))
    .all<SiteRow & { workspaceId: string }>();
  for (const { workspaceId, ...row } of results)
    if (!sites.has(workspaceId)) sites.set(workspaceId, toSite(row));
  return sites;
}

/**
 * Puts one person's affiliate code on the pages of every workspace they own
 * (`sites.badge_ref`), or takes it off with null, in one write. Only for
 * the owner's code, which the caller read from Buildbase, and workspaces it
 * checked are theirs (src/lib/my-affiliate.ts); showcases never carry one.
 */
export async function setBadgeRefs(
  db: D1Database,
  workspaceIds: readonly string[],
  code: string | null
) {
  if (workspaceIds.length === 0) return;
  await db
    .prepare(
      `UPDATE sites SET badge_ref = ?2
       WHERE workspace_id IN (SELECT value FROM json_each(?1))
         AND showcase_for IS NULL AND badge_ref IS NOT ?2`
    )
    .bind(JSON.stringify(workspaceIds), code)
    .run();
}

/** The most blocks one page can hold. */
export const MAX_BLOCKS = 60;

/** One page of a site as it's published: its settings, blocks and layouts. */
export interface PageSnapshot extends Pick<
  Page,
  'id' | 'path' | 'title' | 'frame' | 'hidden'
> {
  /** Missing from versions published before #7: the profile's are used. */
  shareTitle?: string | null;
  shareDescription?: string | null;
  blocks: Pick<Block, 'id' | 'type' | 'props'>[];
  /** The creator's own grid arrangements, by screen, where they saved any. */
  layouts: Record<string, unknown>;
}

/**
 * Covers copied for YouTube sections at publish (#262, video-covers.ts), by
 * section id: the video setting they were copied for, and the picture.
 */
export type VideoCovers = Readonly<
  Record<string, { video: string; poster: string }>
>;

/**
 * `snapshot` with each YouTube section in `covers` showing its cover, while
 * it still has the same video and no cover of the creator's.
 */
function withCovers(snapshot: SiteSnapshot, covers: VideoCovers): SiteSnapshot {
  if (Object.keys(covers).length === 0) return snapshot;
  return {
    ...snapshot,
    pages: snapshot.pages.map((page) => ({
      ...page,
      blocks: page.blocks.map((block) => {
        const cover = covers[block.id];
        const props = block.props;
        return cover &&
          block.type === 'youtube-video' &&
          props.video === cover.video &&
          !(typeof props.poster === 'string' && props.poster.trim())
          ? { ...block, props: { ...props, poster: cover.poster } }
          : block;
      }),
    })),
  };
}

/** A whole site, frozen: what a version holds and what the draft is now. */
export interface SiteSnapshot {
  theme: Record<string, unknown>;
  pages: PageSnapshot[];
  /**
   * What publishing left out because a picture from another site couldn't
   * be copied, as the draft had it (kept-pictures.ts): read back by
   * unkeptPictures, so it's never a change to discard. Not drawn.
   */
  leftOut?: LeftOutPictures;
  /**
   * The creator's own policy links (#10), as saved: read them with
   * readLegal (src/lib/legal.ts). Versions published before policies came
   * have none.
   */
  legal?: LegalLinks;
  /**
   * Site-wide settings that go live with a publish (#7), and the creator's
   * own sharing look (C17), each only when set: read that with
   * readSharingLook (src/lib/sharing.ts).
   */
  settings?: {
    tagLinks?: boolean;
    sharePicture?: string;
    barColor?: string;
    siteIcon?: string;
  };
}

/** A change an AI agent made to a draft (migration 0013). */
export interface AgentChange {
  pageId: string;
  /** The section, or null when the change is to a page or the site. */
  blockId: string | null;
  blockType: string | null;
  /**
   * A section added, changed or removed; a page's order or layout; the
   * site's design (pageId is the home page); the search and sharing words
   * or link tagging; the links to the creator's own policy pages
   * (migration 0015); the site's own footer (migration 0054, app#1171).
   * With no section, `added`, `changed` and `removed` are the page itself
   * (#1499), and `reordered` with ORDER_OF_PAGES is the order of pages.
   */
  action:
    | 'added'
    | 'changed'
    | 'removed'
    | 'reordered'
    | 'design'
    | 'layout'
    | 'sharing'
    | 'policy'
    | 'footer';
  clientId: string;
  changedAt: string;
}

/** The draft part an AI agent's change saved, for draft_saves (#437). */
export function agentPart(
  change: Pick<AgentChange, 'action' | 'pageId' | 'blockId'> &
    Partial<Pick<AgentChange, 'blockType'>>
): Part {
  switch (change.action) {
    case 'reordered':
      return change.blockType === ORDER_OF_PAGES
        ? PART.pages()
        : PART.order(change.pageId);
    case 'design':
      return PART.design();
    case 'layout':
      return PART.frame(change.pageId);
    case 'sharing':
      return PART.sharing();
    case 'policy':
      return PART.policyLinks();
    case 'footer':
      return PART.footer();
    default:
      return change.blockId
        ? PART.block(change.blockId)
        : change.action === 'changed'
          ? PART.page(change.pageId)
          : PART.pages();
  }
}

export interface VersionInfo {
  number: number;
  note: string | null;
  /** The Buildbase user who published it. */
  publishedBy: string;
  publishedAt: string;
  /** The policy versions it shows (#10), in footer order. */
  policies: { title: string; number: number }[];
  /**
   * One of the last ten versions or the live one (KEPT_VERSIONS, #1201):
   * it keeps its pictures and can go live again. Older ones can't.
   */
  canGoBack: boolean;
}

/** True while the draft differs from what visitors see (or nothing is live). */
export const hasDraftChanges = (site: Site) =>
  !site.livePublishedAt || site.draftChangedAt > site.livePublishedAt;

/** Policy p's newest published version (#10), or null. */
const NEWEST_PUBLISHED = `(SELECT pv.id FROM policy_versions pv
  WHERE pv.policy_id = p.id AND pv.status = 'published'
  ORDER BY pv.number DESC LIMIT 1)`;

/** Sites a version can be published to or made live on. */
const PUBLISHABLE = "('unpublished', 'live', 'offline')";

/**
 * Ends a site's preview links and its old /draft link, kept to its
 * workspace: a link's end moves to `at`. The second statement changes the
 * workspace's site row even with no link to end, so it says whether the
 * site was theirs.
 */
const endPreviews = (
  db: D1Database,
  workspaceId: string,
  siteId: string,
  at: string
) => [
  db
    .prepare(
      `UPDATE preview_links SET ends_at = ?3
       WHERE site_id = ?2 AND workspace_id = ?1 AND ends_at > ?3`
    )
    .bind(workspaceId, siteId, at),
  db
    .prepare(
      `UPDATE sites SET preview_token = NULL, preview_token_ends_at = NULL
       WHERE id = ?2 AND workspace_id = ?1`
    )
    .bind(workspaceId, siteId),
];

/**
 * Ends every preview link of a site, whichever workspace made it: for a
 * page that becomes a showcase (showcase-store.ts).
 */
export async function endPreviewLinks(
  db: D1Database,
  siteId: string,
  now = new Date()
) {
  const at = now.toISOString();
  await db
    .prepare(
      'UPDATE preview_links SET ends_at = ?2 WHERE site_id = ?1 AND ends_at > ?2'
    )
    .bind(siteId, at)
    .run();
}

/** Reads a site's draft: every page not removed, its blocks and layouts. */
export async function readDraft(
  db: D1Database,
  siteId: string
): Promise<SiteSnapshot | null> {
  return draftOf(
    await db.batch<Record<string, unknown>>(draftReads(db, siteId))
  );
}

/** How many sites' drafts go in one trip to the database. */
const DRAFTS_A_TRIP = 25;

/**
 * Many sites' drafts, each as readDraft answers it, without a trip to the
 * database for each. A site that isn't there isn't in the map. Only for
 * sites the caller checked are the person's to read.
 */
export async function readDrafts(
  db: D1Database,
  siteIds: readonly string[]
): Promise<Map<string, SiteSnapshot>> {
  const drafts = new Map<string, SiteSnapshot>();
  const trips: string[][] = [];
  for (let at = 0; at < siteIds.length; at += DRAFTS_A_TRIP)
    trips.push(siteIds.slice(at, at + DRAFTS_A_TRIP));
  await Promise.all(
    trips.map(async (ids) => {
      const reads = ids.map((id) => draftReads(db, id));
      const answers = await db.batch<Record<string, unknown>>(reads.flat());
      let next = 0;
      for (const [at, id] of ids.entries()) {
        const draft = draftOf(answers.slice(next, next + reads[at].length));
        next += reads[at].length;
        if (draft) drafts.set(id, draft);
      }
    })
  );
  return drafts;
}

/** What a draft is made of: the site, its pages, blocks and layouts. */
function draftReads(db: D1Database, siteId: string) {
  return [
    db
      .prepare(
        `SELECT theme, legal, tag_links AS tagLinks,
         share_picture AS sharePicture, bar_color AS barColor,
         site_icon AS siteIcon FROM sites WHERE id = ?1`
      )
      .bind(siteId),
    db
      .prepare(
        `SELECT id, path, title, frame, hidden, share_title AS shareTitle,
         share_description AS shareDescription FROM pages
         WHERE site_id = ?1 AND removed = 0 ORDER BY position, created_at`
      )
      .bind(siteId),
    db
      .prepare(
        `SELECT b.id, b.type, b.props, b.page_id AS pageId FROM blocks b
         JOIN pages p ON p.id = b.page_id
         WHERE p.site_id = ?1 AND p.removed = 0
         ORDER BY b.position, b.created_at`
      )
      .bind(siteId),
    db
      .prepare(
        `SELECT l.page_id AS pageId, l.screen, l.items FROM layouts l
         JOIN pages p ON p.id = l.page_id WHERE p.site_id = ?1`
      )
      .bind(siteId),
  ];
}

/** The draft from what draftReads answered, in its order. */
function draftOf([sites, pages, blocks, layouts]: D1Result<
  Record<string, unknown>
>[]): SiteSnapshot | null {
  const site = sites.results[0] as
    | {
        theme: string;
        legal: string;
        tagLinks: 0 | 1;
        sharePicture: string | null;
        barColor: string | null;
        siteIcon: string | null;
      }
    | undefined;
  if (!site) return null;
  return {
    theme: JSON.parse(site.theme),
    legal: JSON.parse(site.legal),
    settings: {
      tagLinks: site.tagLinks === 1,
      // Only what's set, so a draft without them is as it was before C17.
      ...(site.sharePicture ? { sharePicture: site.sharePicture } : {}),
      ...(site.barColor ? { barColor: site.barColor } : {}),
      ...(site.siteIcon ? { siteIcon: site.siteIcon } : {}),
    },
    pages: (
      pages.results as unknown as (Omit<PageSnapshot, 'hidden'> & {
        hidden: 0 | 1;
      })[]
    ).map((page) => ({
      id: page.id,
      path: page.path,
      title: page.title,
      frame: page.frame,
      hidden: page.hidden === 1,
      shareTitle: page.shareTitle ?? null,
      shareDescription: page.shareDescription ?? null,
      blocks: (
        blocks.results as unknown as {
          id: string;
          type: string;
          props: string;
          pageId: string;
        }[]
      )
        .filter((block) => block.pageId === page.id)
        .map(({ id, type, props }) => ({ id, type, props: JSON.parse(props) })),
      layouts: Object.fromEntries(
        (
          layouts.results as unknown as {
            pageId: string;
            screen: string;
            items: string;
          }[]
        )
          .filter((layout) => layout.pageId === page.id)
          .map((layout) => [layout.screen, JSON.parse(layout.items)])
      ),
    })),
  };
}

/** What became of a write over the whole draft (discardDraft, putBackDraft). */
export type DraftWrite =
  | {
      ok: true;
      /** The changes written over. */
      changes: DraftChange[];
      /** What the draft still changes from the live version afterwards. */
      left: DraftChange[];
    }
  | {
      ok: false;
      /**
       * `nothing`: the draft already is what it would become. `changed`:
       * the draft isn't the one the person was shown any more. `busy`: the
       * draft kept changing while it was read. `gone`: there's nothing to
       * write it from (no live version, no discarded draft that still
       * fits) or it isn't this workspace's. Nothing was written.
       */
      reason: 'nothing' | 'changed' | 'busy' | 'gone';
    };

/** A discarded draft that can still be put back (siteStore.discarded). */
export interface DiscardedDraft {
  /** The Buildbase user who discarded. */
  by: string;
  /**
   * The AI agent that discarded for them (its client id), when one did
   * (app#1083): the screen then says an agent did it, not the person.
   */
  agent: string | null;
  at: string;
  /** What putting it back would change in the draft as it is now. */
  changes: DraftChange[];
}

/**
 * The AI agents' changes a discard of `picked` sets aside (app#1062), as
 * one WHERE clause over agent_changes and its values, bound from ?4 on: a
 * section's by its id, a page's order and layout by the page, and the
 * site's by what changed. The sharing words, the sharing look and link
 * tagging are one line on the Publish screen, so it goes only when none
 * of the three still differs (`left`). Null when it names none.
 */
function agentChangesOf(
  picked: readonly DraftChange[],
  left: readonly DraftChange[]
): { where: string; values: string[] } | null {
  const SHARING = ['sharing', 'sharing-look', 'tag-links'];
  const blocks = picked.flatMap((change) =>
    change.blockId ? [change.blockId] : []
  );
  const pages = (kind: DraftChange['kind']) =>
    picked.flatMap((change) =>
      change.kind === kind && change.pageId ? [change.pageId] : []
    );
  const actions = [
    picked.some((change) => change.kind === 'design') ? 'design' : '',
    picked.some((change) => change.kind === 'policy-links') ? 'policy' : '',
    picked.some((change) => change.kind === 'footer') ? 'footer' : '',
    picked.some((change) => SHARING.includes(change.kind)) &&
    !left.some((change) => SHARING.includes(change.kind))
      ? 'sharing'
      : '',
  ].filter(Boolean);
  const lists = [
    {
      where: `(action != 'reordered' AND block_id IN ?)`,
      ids: blocks,
    },
    {
      where: `(action = 'reordered' AND block_type IS NULL AND page_id IN ?)`,
      ids: pages('order'),
    },
    {
      // The page itself (#1499): its name, address, place in the menu
      // or being Home.
      where: `(block_id IS NULL AND action = 'changed' AND page_id IN ?)`,
      ids: [...pages('page'), ...pages('home')],
    },
    {
      where: `(block_id IS NULL AND action = 'removed' AND page_id IN ?)`,
      ids: pages('page-removed'),
    },
    {
      where: `(action = 'reordered' AND block_type IN ?)`,
      ids: picked.some((change) => change.kind === 'page-order')
        ? [ORDER_OF_PAGES]
        : [],
    },
    { where: `(action = 'layout' AND page_id IN ?)`, ids: pages('frame') },
    // Everything an agent did on a page that's taken off with the discard.
    { where: 'page_id IN ?', ids: pages('page-added') },
    { where: 'action IN ?', ids: actions },
  ].filter((list) => list.ids.length);
  if (lists.length === 0) return null;
  return {
    // Each list is one value, from ?4 on.
    where: lists
      .map((list, index) =>
        list.where.replace('?', `(SELECT value FROM json_each(?${index + 4}))`)
      )
      .join(' OR '),
    values: lists.map((list) => JSON.stringify(list.ids)),
  };
}

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

/**
 * Stops a batch, and so undoes all of it, unless the site's draft and live
 * version are still the ones the caller read (`seen`): json() refuses
 * anything that isn't JSON, which is the only way a statement can stop the
 * batch it's in. So a write worked out from a read of the draft lands only
 * on that same draft, never over a save that came in between.
 */
const UNCHANGED = `SELECT json(CASE WHEN EXISTS (
  SELECT 1 FROM sites WHERE id = ?2 AND workspace_id = ?1
  AND status != 'deleted' AND draft_changed_at = ?3 AND live_version IS ?4)
  THEN '1' ELSE 'the draft changed' END)`;

/**
 * Whether a discarded draft (d) can still be put back over its site (s):
 * nothing has changed the draft since that discard, and the version that
 * was live then still is. A row from before live_version (migration 0046)
 * was a discard of every change, which left the draft as old as that
 * version's publish.
 */
const KEPT_FITS = `s.draft_changed_at = d.draft_changed_at
  AND (d.live_version = s.live_version OR (d.live_version IS NULL
    AND d.draft_changed_at = (SELECT v.published_at FROM versions v
      WHERE v.site_id = s.id AND v.number = s.live_version)))`;

/** Whether a batch stopped at UNCHANGED. */
const stoppedAsChanged = (error: unknown) =>
  /malformed JSON/i.test(String(error));

const SCREENS = ['phone', 'tablet', 'desktop'];

/**
 * The statements that turn the draft `from` into `to`, for one batch behind
 * UNCHANGED: only the parts that differ are written. A section both have
 * is changed in place, so what follows it by id (its style preset, its
 * sale) still does; one only `to` has comes back under its own id. A page
 * only `from` has goes at the next publish (`removed`), and one only `to`
 * has comes back under its own id with everything on it (#22).
 */
function draftWrites(
  db: D1Database,
  siteId: string,
  from: SiteSnapshot,
  to: SiteSnapshot
) {
  const own = 'page_id IN (SELECT id FROM pages WHERE site_id = ?1)';
  const before = new Map(from.pages.map((page) => [page.id, page]));
  const listed = (snapshot: SiteSnapshot) =>
    snapshot.pages.map((page) => page.id).join();
  const pageSet = listed(from) !== listed(to);
  const keepsAddress = to.pages.filter(
    (page) => before.get(page.id)?.path === page.path
  );
  const statements = to.pages.flatMap((page, at) => {
    const there = before.get(page.id);
    const was = there ?? { ...page, blocks: [], layouts: {} };
    const old = new Map(
      was.blocks.map((block, position) => [block.id, { block, position }])
    );
    const kept = new Set(page.blocks.map((block) => block.id));
    return [
      // A page that comes back may still have its row, waiting to go.
      ...(there
        ? []
        : [
            db
              .prepare(
                `INSERT INTO pages (id, site_id, path, title, position)
                 VALUES (?2, ?1, ?3, ?4, ?5) ON CONFLICT (id) DO UPDATE
                 SET removed = 0, path = excluded.path
                 WHERE site_id = excluded.site_id`
              )
              .bind(siteId, page.id, page.path, page.title, at),
            db
              .prepare(`DELETE FROM layouts WHERE page_id = ?2 AND ${own}`)
              .bind(siteId, page.id),
          ]),
      db
        .prepare(
          `UPDATE pages SET title = ?3, hidden = ?4, frame = ?5,
           share_title = ?6, share_description = ?7, path = ?8,
           updated_at = ${NOW}
           WHERE id = ?2 AND site_id = ?1 AND (title != ?3 OR hidden != ?4
             OR frame != ?5 OR share_title IS NOT ?6
             OR share_description IS NOT ?7 OR path != ?8)`
        )
        .bind(
          siteId,
          page.id,
          page.title,
          Number(page.hidden),
          page.frame,
          page.shareTitle ?? null,
          page.shareDescription ?? null,
          page.path
        ),
      ...(pageSet
        ? [
            db
              .prepare(
                `UPDATE pages SET position = ?3
                 WHERE id = ?2 AND site_id = ?1 AND position != ?3`
              )
              .bind(siteId, page.id, at),
          ]
        : []),
      ...(!there || was.blocks.some((block) => !kept.has(block.id))
        ? [
            db
              .prepare(
                `DELETE FROM blocks WHERE page_id = ?2 AND ${own}
                 AND id NOT IN (SELECT value FROM json_each(?3))`
              )
              .bind(siteId, page.id, JSON.stringify([...kept])),
          ]
        : []),
      ...page.blocks.flatMap((block, position) => {
        const now = old.get(block.id);
        const props = JSON.stringify(block.props);
        if (
          now &&
          now.position === position &&
          now.block.type === block.type &&
          JSON.stringify(now.block.props) === props
        )
          return [];
        return [
          db
            .prepare(
              `INSERT INTO blocks (id, page_id, type, props, position)
               SELECT ?3, id, ?4, ?5, ?6 FROM pages
               WHERE id = ?2 AND site_id = ?1
               ON CONFLICT (id) DO UPDATE SET type = excluded.type,
                 props = excluded.props, position = excluded.position,
                 updated_at = CASE
                   WHEN type = excluded.type AND props = excluded.props
                   THEN updated_at ELSE ${NEXT_UPDATED_AT} END
               WHERE page_id = excluded.page_id`
            )
            .bind(siteId, page.id, block.id, block.type, props, position),
        ];
      }),
      ...SCREENS.flatMap((screen) => {
        const items = page.layouts[screen];
        const json = items === undefined ? null : JSON.stringify(items);
        const had = was.layouts[screen];
        if (json === (had === undefined ? null : JSON.stringify(had)))
          return [];
        return [
          json === null
            ? db
                .prepare(
                  `DELETE FROM layouts WHERE page_id = ?2 AND screen = ?3
                   AND ${own}`
                )
                .bind(siteId, page.id, screen)
            : db
                .prepare(
                  `INSERT INTO layouts (page_id, screen, items)
                   SELECT id, ?3, ?4 FROM pages WHERE id = ?2 AND site_id = ?1
                   ON CONFLICT (page_id, screen) DO UPDATE
                   SET items = excluded.items, updated_at = ${NOW}`
                )
                .bind(siteId, page.id, screen, json),
        ];
      }),
    ];
  });
  const homeOf = (snapshot: SiteSnapshot) =>
    snapshot.pages.find((page) => page.path === '')?.id;
  const home = homeOf(to);
  const newHome = home !== undefined && home !== homeOf(from);
  const look = to.settings ?? {};
  const gone = from.pages.filter(
    (page) => !to.pages.some((one) => one.id === page.id)
  );
  return [
    // One Home at a time: the old one steps down first (#22).
    ...(newHome
      ? [
          db
            .prepare(
              'UPDATE pages SET is_home = 0 WHERE site_id = ?1 AND is_home = 1'
            )
            .bind(siteId),
        ]
      : []),
    ...(gone.length
      ? [
          db
            .prepare(
              `UPDATE pages SET removed = 1, updated_at = ${NOW}
               WHERE site_id = ?1 AND is_home = 0
               AND id IN (SELECT value FROM json_each(?2))`
            )
            .bind(siteId, JSON.stringify(gone.map((page) => page.id))),
        ]
      : []),
    // Addresses are unique at every step, so pages that swap theirs, or
    // take one from a page that goes, give them up before any is written.
    ...(keepsAddress.length < to.pages.length
      ? [
          db
            .prepare(
              `UPDATE pages SET path = '~' || id
               WHERE site_id = ?1 AND is_home = 0
               AND id NOT IN (SELECT value FROM json_each(?2))
               AND (removed = 0 OR path IN (SELECT value FROM json_each(?3)))`
            )
            .bind(
              siteId,
              JSON.stringify(keepsAddress.map((page) => page.id)),
              JSON.stringify(to.pages.map((page) => page.path))
            ),
        ]
      : []),
    ...statements,
    ...(newHome
      ? [
          db
            .prepare(
              'UPDATE pages SET is_home = 1 WHERE site_id = ?1 AND id = ?2'
            )
            .bind(siteId, home),
        ]
      : []),
    db
      .prepare(
        `UPDATE sites SET theme = ?2, legal = ?3, tag_links = ?4,
         share_picture = ?5, bar_color = ?6, site_icon = ?7,
         updated_at = ${NOW} WHERE id = ?1`
      )
      .bind(
        siteId,
        JSON.stringify(to.theme),
        JSON.stringify(to.legal ?? {}),
        Number(Boolean(look.tagLinks)),
        look.sharePicture ?? null,
        look.barColor ?? null,
        look.siteIcon ?? null
      ),
  ];
}

export function siteStore(
  db: D1Database,
  { workspaceId }: { workspaceId: string }
) {
  const get = async (siteId: string) => {
    const row = await db
      .prepare(`${SITES} AND s.id = ?2`)
      .bind(workspaceId, siteId)
      .first<SiteRow>();
    return row ? toSite(row) : null;
  };
  /** The statements that number a page's blocks 0, 1, 2… as in `ids`. */
  const inOrder = (pageId: string, ids: string[]) =>
    ids.map((id, position) =>
      db
        .prepare(
          `UPDATE blocks SET position = ?4 WHERE id = ?3 AND page_id = ?2
           AND page_id IN (SELECT id FROM pages WHERE ${OWN_SITE})
           AND position != ?4`
        )
        .bind(workspaceId, pageId, id, position)
    );
  /**
   * The site beside its draft, and what `more` reads, all as they are at one
   * moment and in one trip to the database: nobody's save lands between
   * them. Null when the site isn't this workspace's.
   */
  const withDraft = async (
    siteId: string,
    more: readonly D1PreparedStatement[] = []
  ) => {
    const [row, ...answers] = await db.batch<Record<string, unknown>>([
      db.prepare(`${SITES} AND s.id = ?2`).bind(workspaceId, siteId),
      ...more,
      ...draftReads(db, siteId),
    ]);
    if (!row.results[0]) return null;
    return {
      site: toSite(row.results[0] as unknown as SiteRow),
      more: answers.slice(0, more.length),
      draft: draftOf(answers.slice(more.length)),
    };
  };

  return {
    get,

    /**
     * The selling records (#186): insert and read only, and refused for an
     * agent (src/lib/selling/records.ts).
     */
    selling: sellingRecords(db, workspaceId),

    /** The workspace's sites, oldest first, leaving out deleted ones. */
    list: async () =>
      (
        await db
          .prepare(`${SITES} AND s.status != 'deleted' ORDER BY s.created_at`)
          .bind(workspaceId)
          .all<SiteRow>()
      ).results.map(toSite),

    /**
     * The workspace's site, a deleted one too until its content is removed
     * for good (#26), when its address goes with it. Undefined when none.
     */
    current: async () => {
      const row = await db
        .prepare(`${SITES} ORDER BY s.created_at LIMIT 1`)
        .bind(workspaceId)
        .first<SiteRow>();
      return row ? toSite(row) : undefined;
    },

    /**
     * Whether the workspace's site was deleted and its content removed for
     * good (#26), so the Buildbase workspace has nothing left to hold.
     * Never for a workspace that put a product on sale: its orders are there.
     */
    async purged() {
      const row = await db
        .prepare(
          `SELECT 1 AS yes FROM sites WHERE workspace_id = ?1
           AND purged_at IS NOT NULL AND first_order_at IS NULL
           AND NOT EXISTS (
             SELECT 1 FROM sale_confirmations c
             JOIN sites s ON s.id = c.site_id WHERE s.workspace_id = ?1
           )`
        )
        .bind(workspaceId)
        .first<{ yes: 1 }>();
      return row !== null;
    },

    /**
     * Deletes a site (#26): visitors see at once that it was removed, and
     * nothing of it can be changed until it's brought back. Its address,
     * pages, versions and pictures stay for RESTORE_DAYS, then go for good.
     * The keys to its email tools (src/lib/email-tools.ts) go at once: they
     * open someone's account elsewhere, so a page brought back connects again.
     * False when the site isn't this workspace's or is already deleted.
     * With `unlessSold` it asks for the first order in the same statement, so
     * one that came since the site was read keeps it too.
     */
    async deleteSite(siteId: string, { unlessSold = false } = {}) {
      const [{ meta }] = await db.batch([
        db
          .prepare(
            `UPDATE sites SET status_before_delete = status,
             status = 'deleted',
             deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
             WHERE id = ?2 AND workspace_id = ?1 AND status != 'deleted'
             ${unlessSold ? 'AND first_order_at IS NULL' : ''}`
          )
          .bind(workspaceId, siteId),
        db
          .prepare(`DELETE FROM uploads WHERE ${OWN_SITE} AND site_id = ?2`)
          .bind(workspaceId, siteId),
        // Only of a page that was deleted just above, not of one kept
        // because it sold.
        ...['email_tool_sends', 'email_tools'].map((table) =>
          db
            .prepare(
              `DELETE FROM ${table} WHERE site_id IN (
                 SELECT id FROM sites
                 WHERE id = ?2 AND workspace_id = ?1 AND status = 'deleted'
               )`
            )
            .bind(workspaceId, siteId)
        ),
      ]);
      return meta.changes > 0;
    },

    /**
     * Brings a deleted site back as it was: the status it had, so a live
     * site is live again. Only within RESTORE_DAYS of deleting it. False
     * when the site isn't this workspace's, isn't deleted or is too old.
     */
    async restoreSite(siteId: string) {
      const since = new Date(
        Date.now() - RESTORE_DAYS * 86_400_000
      ).toISOString();
      const { meta } = await db
        .prepare(
          `UPDATE sites SET status = coalesce(status_before_delete, 'unpublished'),
           status_before_delete = NULL, deleted_at = NULL,
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE id = ?2 AND workspace_id = ?1 AND status = 'deleted'
           AND purged_at IS NULL AND deleted_at > ?3`
        )
        .bind(workspaceId, siteId, since)
        .run();
      return meta.changes > 0;
    },

    /**
     * A new, unpublished site at `handle` (already checked against the
     * handle rules) with a home page holding `blocks`, in that order. Null
     * when the handle is taken, held or reserved.
     */
    async create(handle: string, blocks: StarterBlock[] = []) {
      const id = crypto.randomUUID();
      const homeId = crypto.randomUUID();
      try {
        await db.batch([
          db.prepare(FREE_HELD).bind(new Date().toISOString()),
          db
            // Tag links starts on for new pages (#459, D3); pages made
            // before keep their choice. Selling is open to every page
            // (#186, migration 0050): staff can still turn it off for one.
            .prepare(
              'INSERT INTO sites (id, workspace_id, tag_links, selling_allowed) VALUES (?1, ?2, 1, 1)'
            )
            .bind(id, workspaceId),
          db
            .prepare(
              "INSERT INTO handles (handle, site_id, kind) VALUES (?1, ?2, 'site')"
            )
            .bind(handle, id),
          db
            .prepare(
              "INSERT INTO pages (id, site_id, path, title, position, is_home) VALUES (?1, ?2, '', 'Home', 0, 1)"
            )
            .bind(homeId, id),
          ...blocks.map((block, position) =>
            db
              .prepare(
                'INSERT INTO blocks (id, page_id, type, props, position) VALUES (?1, ?2, ?3, ?4, ?5)'
              )
              .bind(
                crypto.randomUUID(),
                homeId,
                block.type,
                JSON.stringify(block.props),
                position
              )
          ),
        ]);
      } catch (error) {
        if (/UNIQUE constraint failed: handles\.handle/.test(String(error)))
          return null;
        throw error;
      }
      return get(id);
    },

    /**
     * The site's old addresses that still send visitors on (#31), with
     * when each is freed, soonest first.
     */
    async heldHandles(siteId: string) {
      const { results } = await db
        .prepare(
          `SELECT handle, free_at AS freeAt FROM handles
           WHERE kind = 'held' AND site_id = ?2 AND free_at > ?3
           AND ${OWN_SITE} ORDER BY free_at`
        )
        .bind(workspaceId, siteId, new Date().toISOString())
        .all<{ handle: string; freeAt: string }>();
      return results;
    },

    /**
     * Gives the site a new handle (already checked against the handle
     * rules) (#31). The old one is held for HOLD_DAYS, sending visitors on
     * to the new address, then freed. One of the site's own held handles
     * can be taken back. Null when the site isn't this workspace's; 'not-now'
     * while it's paused or deleted.
     */
    async changeHandle(
      siteId: string,
      handle: string
    ): Promise<true | HandleChangeProblem | null> {
      const site = await get(siteId);
      if (!site) return null;
      if (site.status === 'paused' || site.status === 'deleted')
        return 'not-now';
      if (site.handle === handle) return 'same';
      const held = await this.heldHandles(siteId);
      const takingBack = held.some((one) => one.handle === handle);
      if (!takingBack && held.length >= MAX_HELD_HANDLES) return 'too-many';
      const now = new Date();
      const freeAt = new Date(
        now.getTime() + HOLD_DAYS * 86_400_000
      ).toISOString();
      try {
        const results = await db.batch([
          db.prepare(FREE_HELD).bind(now.toISOString()),
          db
            .prepare(
              `DELETE FROM handles WHERE handle = ?3 AND kind = 'held'
               AND site_id = ?2 AND ${OWN_SITE}`
            )
            .bind(workspaceId, siteId, handle),
          db
            .prepare(
              `UPDATE handles SET kind = 'held', free_at = ?3
               WHERE site_id = ?2 AND kind = 'site' AND ${OWN_SITE}`
            )
            .bind(workspaceId, siteId, freeAt),
          db
            .prepare(
              `INSERT INTO handles (handle, site_id, kind)
               SELECT ?3, ?2, 'site' WHERE ?2 IN (
                 SELECT id FROM sites WHERE workspace_id = ?1)`
            )
            .bind(workspaceId, siteId, handle),
        ]);
        return results[3].meta.changes > 0 ? true : null;
      } catch (error) {
        if (/UNIQUE constraint failed: handles\.handle/.test(String(error)))
          return 'taken';
        throw error;
      }
    },

    /** A site's pages in menu order; none for another workspace's site. */
    pages: async (siteId: string): Promise<Page[]> =>
      (
        await db
          .prepare(
            `SELECT id, path, title, position, is_home AS isHome, hidden,
             removed, frame, share_title AS shareTitle,
             share_description AS shareDescription
             FROM pages WHERE ${OWN_SITE} AND site_id = ?2
             ORDER BY position, created_at`
          )
          .bind(workspaceId, siteId)
          .all<PageRow>()
      ).results.map((row) => ({
        ...row,
        isHome: row.isHome === 1,
        hidden: row.hidden === 1,
        removed: row.removed === 1,
      })),

    /** A page's blocks in reading order; none for another workspace's page. */
    blocks: async (pageId: string): Promise<Block[]> =>
      (
        await db
          .prepare(
            `SELECT ${BLOCK_COLUMNS} FROM blocks b
             JOIN pages p ON p.id = b.page_id
             WHERE b.page_id = ?2 AND p.${OWN_SITE}
             ORDER BY b.position, b.created_at`
          )
          .bind(workspaceId, pageId)
          .all<BlockRow>()
      ).results.map(toBlock),

    /** One block as saved; null when it isn't this workspace's. */
    async block(blockId: string): Promise<Block | null> {
      const row = await db
        .prepare(
          `SELECT ${BLOCK_COLUMNS} FROM blocks b
           JOIN pages p ON p.id = b.page_id
           WHERE b.id = ?2 AND p.${OWN_SITE}`
        )
        .bind(workspaceId, blockId)
        .first<BlockRow>();
      return row ? toBlock(row) : null;
    },

    /**
     * The page a block is on and that page's blocks in reading order, by
     * id; null when the block isn't this workspace's.
     */
    async blockOrder(blockId: string): Promise<BlockOrder | null> {
      const { results } = await db
        .prepare(
          `SELECT b.id, b.page_id AS pageId FROM blocks b
           JOIN pages p ON p.id = b.page_id
           WHERE b.page_id = (SELECT page_id FROM blocks WHERE id = ?2)
           AND p.${OWN_SITE} ORDER BY b.position, b.created_at`
        )
        .bind(workspaceId, blockId)
        .all<{ id: string; pageId: string }>();
      return results.length
        ? { pageId: results[0].pageId, ids: results.map((row) => row.id) }
        : null;
    },

    /** The page a block is on, when the block is this workspace's. */
    async blockPage(blockId: string) {
      const row = await db
        .prepare(
          `SELECT b.page_id AS pageId FROM blocks b
           JOIN pages p ON p.id = b.page_id
           WHERE b.id = ?2 AND p.${OWN_SITE}`
        )
        .bind(workspaceId, blockId)
        .first<{ pageId: string }>();
      return row?.pageId ?? null;
    },

    /**
     * Adds a block with its settings, at the end of a page or at `at` in its
     * reading order (from 0; clamped to the page), all in one batch (#1184):
     * the section is saved filled in and in its place, or not at all. Null
     * when the page isn't this workspace's or already holds MAX_BLOCKS.
     * `note` goes right after the section in the same batch (savePart).
     */
    async addBlock(
      pageId: string,
      type: string,
      props: Record<string, unknown>,
      at?: number,
      note?: D1PreparedStatement
    ): Promise<Block | null> {
      const id = crypto.randomUUID();
      const insert = db
        .prepare(
          `INSERT INTO blocks (id, page_id, type, props, position)
           SELECT ?3, p.id, ?4, ?5, coalesce(
             (SELECT max(position) + 1 FROM blocks WHERE page_id = p.id), 0)
           FROM pages p WHERE p.id = ?2 AND p.${OWN_SITE}
           AND (SELECT count(*) FROM blocks WHERE page_id = p.id) < ?6`
        )
        .bind(workspaceId, pageId, id, type, JSON.stringify(props), MAX_BLOCKS);
      const ids: string[] = [];
      if (at !== undefined && Number.isFinite(at)) {
        ids.push(...(await this.blocks(pageId)).map((b) => b.id));
        ids.splice(Math.max(0, Math.min(ids.length, Math.trunc(at))), 0, id);
      }
      const answers = await db.batch<BlockRow>([
        insert,
        ...(note ? [note] : []),
        // Numbers the page around the new block only if it went in.
        ...ids.map((one, position) =>
          db
            .prepare(
              `UPDATE blocks SET position = ?4 WHERE id = ?3 AND page_id = ?2
               AND page_id IN (SELECT id FROM pages WHERE ${OWN_SITE})
               AND position != ?4
               AND EXISTS (SELECT 1 FROM blocks WHERE id = ?5)`
            )
            .bind(workspaceId, pageId, one, position, id)
        ),
        // The block as it was saved, or nothing when it didn't go in.
        db
          .prepare(`SELECT ${BLOCK_COLUMNS} FROM blocks b WHERE b.id = ?1`)
          .bind(id),
      ]);
      const row = answers.at(-1)?.results[0];
      return row ? toBlock(row) : null;
    },

    /**
     * Replaces every block on a page with `blocks`, in that order, and takes
     * off the page's own arrangements (#9), which named the old blocks, all
     * in one batch: applying an example in place of the page (#581). Null
     * when the page isn't this workspace's or `blocks` is over MAX_BLOCKS.
     */
    async replaceBlocks(
      pageId: string,
      blocks: StarterBlock[]
    ): Promise<Block[] | null> {
      if (blocks.length > MAX_BLOCKS) return null;
      const page = await db
        .prepare(`SELECT id FROM pages WHERE id = ?2 AND ${OWN_SITE}`)
        .bind(workspaceId, pageId)
        .first<{ id: string }>();
      if (!page) return null;
      await db.batch([
        db.prepare('DELETE FROM blocks WHERE page_id = ?1').bind(pageId),
        db.prepare('DELETE FROM layouts WHERE page_id = ?1').bind(pageId),
        ...blocks.map((block, position) =>
          db
            .prepare(
              'INSERT INTO blocks (id, page_id, type, props, position) VALUES (?1, ?2, ?3, ?4, ?5)'
            )
            .bind(
              crypto.randomUUID(),
              pageId,
              block.type,
              JSON.stringify(block.props),
              position
            )
        ),
      ]);
      return this.blocks(pageId);
    },

    /** Replaces a block's settings. False when it isn't this workspace's. */
    async updateBlock(blockId: string, props: Record<string, unknown>) {
      const { meta } = await db
        .prepare(
          `UPDATE blocks SET props = ?3, updated_at = ${NEXT_UPDATED_AT}
           WHERE id = ?2 AND page_id IN
             (SELECT id FROM pages WHERE ${OWN_SITE})`
        )
        .bind(workspaceId, blockId, JSON.stringify(props))
        .run();
      return meta.changes > 0;
    },

    /**
     * Replaces a block's settings only if it was last saved at `savedAt`,
     * the time the one saving last saw (Block.updatedAt). Otherwise says
     * whether the block is gone or was changed elsewhere meanwhile, and
     * changes nothing. `note` goes right after it in the same batch
     * (savePart).
     */
    async updateBlockIf(
      blockId: string,
      props: Record<string, unknown>,
      savedAt: string,
      note?: D1PreparedStatement
    ): Promise<BlockSave> {
      const save = db
        .prepare(
          `UPDATE blocks SET props = ?3, updated_at = ${NEXT_UPDATED_AT}
           WHERE id = ?2 AND updated_at = ?4 AND page_id IN
             (SELECT id FROM pages WHERE ${OWN_SITE})
           RETURNING updated_at AS updatedAt`
        )
        .bind(workspaceId, blockId, JSON.stringify(props), savedAt);
      const [saved] = await db.batch<{ updatedAt: string }>(
        note ? [save, note] : [save]
      );
      const row = saved.results[0];
      if (row) return { ok: true, updatedAt: row.updatedAt };
      return {
        ok: false,
        reason: (await this.blockPage(blockId)) ? 'changed' : 'gone',
      };
    },

    /**
     * Takes a block off its page. False when it isn't this workspace's.
     * `note` goes right after it in the same batch (savePart).
     */
    async removeBlock(blockId: string, note?: D1PreparedStatement) {
      const order = await this.blockOrder(blockId);
      if (!order) return false;
      const [removed] = await db.batch([
        db
          .prepare(
            `DELETE FROM blocks WHERE id = ?2 AND page_id IN
               (SELECT id FROM pages WHERE ${OWN_SITE})`
          )
          .bind(workspaceId, blockId),
        ...(note ? [note] : []),
        ...inOrder(
          order.pageId,
          order.ids.filter((id) => id !== blockId)
        ),
      ]);
      return removed.meta.changes > 0;
    },

    /**
     * Moves a block to `to` in its page's reading order (from 0; clamped to
     * the page). False when it isn't this workspace's. `order` is
     * blockOrder's answer, when the caller has it; `note` goes in the same
     * batch (savePart).
     */
    async moveBlock(
      blockId: string,
      to: number,
      { order, note }: { order?: BlockOrder; note?: D1PreparedStatement } = {}
    ) {
      const page = order ?? (await this.blockOrder(blockId));
      if (!page) return false;
      const ids = page.ids.filter((id) => id !== blockId);
      const at = Math.max(0, Math.min(ids.length, Math.trunc(to)));
      ids.splice(at, 0, blockId);
      await db.batch([...inOrder(page.pageId, ids), ...(note ? [note] : [])]);
      return true;
    },

    /** Numbers a page's blocks 0, 1, 2… in the order of `ids`. */
    async orderBlocks(pageId: string, ids: string[]) {
      if (ids.length === 0) return;
      await db.batch(inOrder(pageId, ids));
    },

    /**
     * How many pages the site's live version has, which is what comes back
     * when it's put online again (#6): 1 while it has none.
     */
    async livePageCount(siteId: string): Promise<number> {
      const row = await db
        .prepare(
          `SELECT json_array_length(v.snapshot, '$.pages') AS pages
           FROM sites s
           JOIN versions v ON v.site_id = s.id AND v.number = s.live_version
           WHERE s.id = ?2 AND s.workspace_id = ?1`
        )
        .bind(workspaceId, siteId)
        .first<{ pages: number | null }>();
      return row?.pages ?? 1;
    },

    /**
     * Takes a live site offline, or puts an offline one back live with the
     * version it had. Paused (by the Levuche team), unpublished and deleted
     * sites don't change. True when the site changed. Either way clears a
     * billing hold (#282): putting a page back online needs it bought, which
     * the caller checks, and taking it down is the creator's own choice.
     */
    async setOffline(siteId: string, offline: boolean) {
      const { meta } = await db
        .prepare(
          `UPDATE sites SET status = ?3,
           billing_hold = NULL, billing_hold_at = NULL,
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE id = ?2 AND workspace_id = ?1 AND status = ?4
           AND live_version IS NOT NULL`
        )
        .bind(
          workspaceId,
          siteId,
          offline ? 'offline' : 'live',
          offline ? 'live' : 'offline'
        )
        .run();
      return meta.changes > 0;
    },

    /**
     * Notes a change an AI agent made to this workspace's site, for the
     * Publish sheet, and as the last save of that part (draft_saves).
     * Never the settings themselves.
     */
    async recordAgentChange(
      siteId: string,
      change: Omit<AgentChange, 'changedAt'> & { userId: string }
    ) {
      await db
        .prepare(
          `INSERT INTO agent_changes
           (site_id, page_id, block_id, block_type, action, client_id, user_id)
           SELECT id, ?3, ?4, ?5, ?6, ?7, ?8 FROM sites
           WHERE id = ?2 AND workspace_id = ?1`
        )
        .bind(
          workspaceId,
          siteId,
          change.pageId,
          change.blockId,
          change.blockType,
          change.action,
          change.clientId,
          change.userId
        )
        .run();
      // And who saved that part last, so a teammate's refused save can say
      // it was this person's AI agent (#437).
      await draftSaveStore(db, { workspaceId }).stamp(
        siteId,
        agentPart(change),
        change.userId,
        'agent'
      );
    },

    /**
     * What AI agents changed in the draft after `since` (the live version's
     * time; null for every change), oldest first: the newest 500. Changes
     * the creator has since discarded (discardDraft) are left out.
     */
    agentChanges: async (
      siteId: string,
      since: string | null
    ): Promise<AgentChange[]> =>
      (
        await db
          .prepare(
            `SELECT page_id AS pageId, block_id AS blockId,
             block_type AS blockType, action, client_id AS clientId,
             changed_at AS changedAt FROM agent_changes
             WHERE ${OWN_SITE} AND site_id = ?2 AND changed_at > ?3
             AND discarded_at IS NULL
             ORDER BY changed_at DESC, id DESC LIMIT 500`
          )
          .bind(workspaceId, siteId, since ?? '')
          .all<AgentChange>()
      ).results.reverse(),

    /** The site's draft as it would be published; null for another's site. */
    async draft(siteId: string) {
      return (await withDraft(siteId))?.draft ?? null;
    },

    /**
     * Copies the whole draft into the next numbered version and makes it the
     * live one. An offline site stays offline, with the new version ready
     * for when it's put back. Null when the site isn't this workspace's or
     * can't be published (paused or deleted). Two publishes at once each
     * get their own number.
     */
    async publish(
      siteId: string,
      publishedBy: string,
      note: string | null,
      /**
       * The policies it shows (#10), each at its newest published version.
       * Left out: every policy that has a published version.
       */
      policyIds?: string[],
      /**
       * The Put on sale presses the version carries (#192): the selling
       * checks' current confirmations, pinned in version_sales. Only this
       * site's records are pinned.
       */
      confirmationIds: readonly string[] = [],
      /**
       * YouTube's covers, copied for the sections that have none (#262):
       * the version shows them; the draft stays as the creator left it.
       */
      covers: VideoCovers = {},
      /**
       * The pictures from other sites swapped for their copies
       * (kept-pictures.ts, withKeptPictures): the version shows them, and
       * leaves out one with no copy. Left as given when not passed.
       */
      pictures?: (snapshot: SiteSnapshot) => SiteSnapshot
    ): Promise<number | null> {
      for (let attempt = 0; attempt < 3; attempt++) {
        const read = await withDraft(siteId, [
          db
            .prepare(
              'SELECT coalesce(max(number), 0) + 1 AS next FROM versions WHERE site_id = ?1'
            )
            .bind(siteId),
        ]);
        if (
          !read ||
          !['unpublished', 'live', 'offline'].includes(read.site.status)
        )
          return null;
        // A showcase (#565) is never public before it's claimed.
        if (read.site.showcaseFor || !read.draft) return null;
        const covered = withCovers(read.draft, covers);
        const snapshot = pictures ? pictures(covered) : covered;
        const number = Number(read.more[0].results[0]?.next ?? 1);
        try {
          const [inserted] = await db.batch([
            db
              .prepare(
                `INSERT INTO versions (site_id, number, snapshot, note, published_by, ui_version)
                 SELECT id, ?3, ?4, ?5, ?6, ?7 FROM sites
                 WHERE id = ?2 AND workspace_id = ?1 AND status IN ${PUBLISHABLE}
                 AND showcase_for IS NULL`
              )
              .bind(
                workspaceId,
                siteId,
                number,
                JSON.stringify(snapshot),
                note,
                publishedBy,
                UI_VERSION
              ),
            // Pages taken off the site go with this publish (#22), before
            // the draft's time is set below.
            db
              .prepare(
                `DELETE FROM pages WHERE site_id = ?2 AND removed = 1
                 AND ${OWN_SITE}
                 AND EXISTS (SELECT 1 FROM versions WHERE site_id = ?2 AND number = ?3)`
              )
              .bind(workspaceId, siteId, number),
            db
              .prepare(
                `UPDATE sites SET live_version = ?3,
                 status = CASE status WHEN 'offline' THEN 'offline' ELSE 'live' END,
                 -- The draft is what just went out, even after republish
                 -- moved this a moment ahead.
                 draft_changed_at = min(draft_changed_at, (SELECT published_at
                   FROM versions WHERE site_id = ?2 AND number = ?3)),
                 updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
                 WHERE id = ?2 AND workspace_id = ?1 AND status IN ${PUBLISHABLE}
                 AND EXISTS (SELECT 1 FROM versions WHERE site_id = ?2 AND number = ?3)`
              )
              .bind(workspaceId, siteId, number),
            db
              .prepare(
                `INSERT INTO version_policies (site_id, version, policy_id, policy_version_id)
                 SELECT p.site_id, ?3, p.id, ${NEWEST_PUBLISHED}
                 FROM policies p
                 WHERE p.site_id = ?2 AND p.removed_at IS NULL
                 AND p.site_id IN (SELECT id FROM sites WHERE workspace_id = ?1)
                 AND ${NEWEST_PUBLISHED} IS NOT NULL
                 AND (?4 IS NULL OR p.id IN (SELECT value FROM json_each(?4)))
                 AND EXISTS (SELECT 1 FROM versions WHERE site_id = ?2 AND number = ?3)`
              )
              .bind(
                workspaceId,
                siteId,
                number,
                policyIds ? JSON.stringify(policyIds) : null
              ),
            db
              .prepare(
                `INSERT INTO version_sales (site_id, version, confirmation_id)
                 SELECT c.site_id, ?3, c.id FROM sale_confirmations c
                 WHERE c.site_id = ?2
                 AND c.site_id IN (SELECT id FROM sites WHERE workspace_id = ?1)
                 AND c.id IN (SELECT value FROM json_each(?4))
                 AND EXISTS (SELECT 1 FROM versions WHERE site_id = ?2 AND number = ?3)`
              )
              .bind(
                workspaceId,
                siteId,
                number,
                JSON.stringify(confirmationIds)
              ),
            // Where each page went out, so its old addresses go on (#22).
            ...(snapshot.pages.length > 1
              ? [
                  db
                    .prepare(
                      `INSERT INTO page_addresses (site_id, path, page_id)
                       SELECT ?2, json_extract(p.value, '$.path'),
                         json_extract(p.value, '$.id')
                       FROM versions v, json_each(v.snapshot, '$.pages') p
                       WHERE v.site_id = ?2 AND v.number = ?3
                       AND v.site_id IN (SELECT id FROM sites
                         WHERE workspace_id = ?1)
                       AND json_extract(p.value, '$.path') != ''
                       ON CONFLICT (site_id, path)
                       DO UPDATE SET page_id = excluded.page_id`
                    )
                    .bind(workspaceId, siteId, number),
                ]
              : []),
          ]);
          return inserted.meta.changes > 0 ? number : null;
        } catch (error) {
          // Someone else took this number first: try the next one.
          if (!/UNIQUE constraint failed: versions/.test(String(error)))
            throw error;
        }
      }
      throw new Error('Too many publishes at once. Try again.');
    },

    /**
     * The site's versions, newest first, each with the policy versions it
     * shows; none for another's site.
     */
    async versions(siteId: string): Promise<VersionInfo[]> {
      const [versions, pins] = await db.batch([
        db
          .prepare(
            `SELECT v.number, v.note, v.published_by AS publishedBy,
             v.published_at AS publishedAt,
             ${KEPT_VERSION_SQL} AS canGoBack FROM versions v
             JOIN sites s ON s.id = v.site_id
             WHERE v.site_id = ?2 AND s.workspace_id = ?1
             ORDER BY v.number DESC`
          )
          .bind(workspaceId, siteId),
        db
          .prepare(
            `SELECT vp.version, pv.title, pv.number FROM version_policies vp
             JOIN sites s ON s.id = vp.site_id
             JOIN policies p ON p.id = vp.policy_id
             JOIN policy_versions pv ON pv.id = vp.policy_version_id
             WHERE vp.site_id = ?2 AND s.workspace_id = ?1
             ORDER BY p.position, p.created_at`
          )
          .bind(workspaceId, siteId),
      ]);
      const shown = new Map<number, VersionInfo['policies']>();
      for (const pin of pins.results as {
        version: number;
        title: string;
        number: number;
      }[])
        shown.set(pin.version, [
          ...(shown.get(pin.version) ?? []),
          { title: pin.title, number: pin.number },
        ]);
      return (
        versions.results as (Omit<VersionInfo, 'policies' | 'canGoBack'> & {
          canGoBack: number;
        })[]
      ).map((version) => ({
        ...version,
        canGoBack: Boolean(version.canGoBack),
        policies: shown.get(version.number) ?? [],
      }));
    },

    /**
     * "Put it on my live page now" (#10): a new version that is the live
     * one with only `policyId` changed, at its newest published version, or
     * taken off when `keep` is false. Unfinished page edits never go out
     * this way, and the draft still shows as changed if it was. Null when
     * nothing is live, the site isn't this workspace's or can't change, or
     * the live version moved meanwhile.
     */
    async republish(
      siteId: string,
      publishedBy: string,
      note: string | null,
      { policyId, keep }: { policyId: string; keep: boolean }
    ): Promise<number | null> {
      for (let attempt = 0; attempt < 3; attempt++) {
        const site = await get(siteId);
        if (!site || site.liveVersion === null) return null;
        if (!['live', 'offline'].includes(site.status)) return null;
        const live = site.liveVersion;
        const row = await db
          .prepare(
            'SELECT coalesce(max(number), 0) + 1 AS next FROM versions WHERE site_id = ?1'
          )
          .bind(siteId)
          .first<{ next: number }>();
        const number = row?.next ?? 1;
        const made = `EXISTS (SELECT 1 FROM versions WHERE site_id = ?2 AND number = ?3)`;
        try {
          const [inserted] = await db.batch([
            db
              .prepare(
                `INSERT INTO versions (site_id, number, snapshot, note, published_by, ui_version)
                 SELECT s.id, ?3, v.snapshot, ?5, ?6, ?7 FROM sites s
                 JOIN versions v ON v.site_id = s.id AND v.number = s.live_version
                 WHERE s.id = ?2 AND s.workspace_id = ?1 AND s.live_version = ?4
                 AND s.status IN ('live', 'offline')`
              )
              .bind(
                workspaceId,
                siteId,
                number,
                live,
                note,
                publishedBy,
                UI_VERSION
              ),
            db
              .prepare(
                `INSERT INTO version_policies (site_id, version, policy_id, policy_version_id)
                 SELECT site_id, ?3, policy_id, policy_version_id
                 FROM version_policies
                 WHERE site_id = ?2 AND version = ?4 AND policy_id != ?5
                 AND ?1 IS NOT NULL AND ${made}`
              )
              .bind(workspaceId, siteId, number, live, policyId),
            db
              .prepare(
                `INSERT INTO version_policies (site_id, version, policy_id, policy_version_id)
                 SELECT p.site_id, ?3, p.id, ${NEWEST_PUBLISHED}
                 FROM policies p
                 WHERE p.id = ?4 AND p.site_id = ?2 AND p.removed_at IS NULL
                 AND ?5 = 1 AND ${NEWEST_PUBLISHED} IS NOT NULL
                 AND ?1 IS NOT NULL AND ${made}`
              )
              .bind(workspaceId, siteId, number, policyId, keep ? 1 : 0),
            // What the live version had on sale stays on sale (#192).
            db
              .prepare(
                `INSERT INTO version_sales (site_id, version, confirmation_id)
                 SELECT site_id, ?3, confirmation_id FROM version_sales
                 WHERE site_id = ?2 AND version = ?4
                 AND ?1 IS NOT NULL AND ${made}`
              )
              .bind(workspaceId, siteId, number, live),
            // A draft that differed from the live version still differs
            // from the new one, which is published a moment after it.
            db
              .prepare(
                `UPDATE sites SET live_version = ?3,
                 draft_changed_at = CASE
                   WHEN draft_changed_at > (SELECT published_at FROM versions
                     WHERE site_id = ?2 AND number = ?4)
                   THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+1 seconds')
                   ELSE draft_changed_at END,
                 updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
                 WHERE id = ?2 AND workspace_id = ?1 AND live_version = ?4
                 AND ${made}`
              )
              .bind(workspaceId, siteId, number, live),
          ]);
          return inserted.meta.changes > 0 ? number : null;
        } catch (error) {
          if (!/UNIQUE constraint failed: versions/.test(String(error)))
            throw error;
        }
      }
      throw new Error('Too many publishes at once. Try again.');
    },

    /**
     * What version `number` of the site holds, when it is one rollback can
     * still go back to (KEPT_VERSIONS, #1201); null otherwise. Rollback runs
     * the publish checks over it before it goes live again.
     */
    async versionSnapshot(
      siteId: string,
      number: number
    ): Promise<SiteSnapshot | null> {
      const row = await db
        .prepare(
          `SELECT v.snapshot FROM versions v JOIN sites s ON s.id = v.site_id
           WHERE s.id = ?2 AND s.workspace_id = ?1 AND v.number = ?3
           AND ${KEPT_VERSION_SQL}`
        )
        .bind(workspaceId, siteId, number)
        .first<{ snapshot: string }>();
      return row ? (JSON.parse(row.snapshot) as SiteSnapshot) : null;
    },

    /**
     * What the Preview screen shows (src/lib/page-view.ts): the draft, the
     * live version, or version `shown` when it's one that keeps its
     * pictures (KEPT_VERSIONS, #1201), as it would go live again. `none`
     * when nothing is live yet or there's no such version, `too-old` for a
     * version whose pictures are cleared. Null for another's site.
     */
    async shown(
      siteId: string,
      shown: 'draft' | 'live' | number
    ): Promise<
      | null
      | { kind: 'none' | 'too-old' }
      | { kind: 'shown'; snapshot: SiteSnapshot; version: number | null }
    > {
      const site = await get(siteId);
      if (!site || site.status === 'deleted') return null;
      if (shown === 'draft') {
        const snapshot = await readDraft(db, siteId);
        return snapshot
          ? { kind: 'shown', snapshot, version: null }
          : { kind: 'none' };
      }
      const number = shown === 'live' ? site.liveVersion : shown;
      if (number === null) return { kind: 'none' };
      const row = await db
        .prepare(
          `SELECT v.snapshot, ${KEPT_VERSION_SQL} AS kept FROM versions v
           WHERE v.site_id = ?1 AND v.number = ?2`
        )
        .bind(siteId, number)
        .first<{ snapshot: string; kept: number }>();
      if (!row) return { kind: 'none' };
      if (!row.kept) return { kind: 'too-old' };
      return {
        kind: 'shown',
        snapshot: JSON.parse(row.snapshot) as SiteSnapshot,
        version: number,
      };
    },

    /**
     * Makes an older (or newer) version the live one. The draft stays as it
     * is. False when there's no such version, it is too old to keep its
     * pictures (KEPT_VERSIONS, #1201), or the site can't change.
     */
    async rollback(siteId: string, number: number) {
      const { meta } = await db
        .prepare(
          `UPDATE sites SET live_version = ?3,
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE id = ?2 AND workspace_id = ?1 AND status IN ('live', 'offline')
           AND EXISTS (SELECT 1 FROM versions v
             WHERE v.site_id = ?2 AND v.number = ?3 AND ${KEPT_VERSION_SQL})`
        )
        .bind(workspaceId, siteId, number)
        .run();
      return meta.changes > 0;
    },

    /**
     * The site's draft beside the live version as the draft would hold it
     * (liveAsDraft), and each part of the draft that differs from it. Null
     * when nothing is live or the site isn't this workspace's.
     */
    async sinceLive(siteId: string) {
      // One moment's read: what's discarded is told by the site's changed
      // time, so that time has to be this draft's.
      const read = await withDraft(siteId, [
        db
          .prepare(
            `SELECT v.snapshot FROM versions v JOIN sites s
             ON s.id = v.site_id AND s.live_version = v.number
             WHERE s.id = ?2 AND s.workspace_id = ?1`
          )
          .bind(workspaceId, siteId),
        db
          .prepare(
            'SELECT file_id AS file FROM video_covers WHERE site_id = ?1'
          )
          .bind(siteId),
        keptSourcesRead(db, siteId),
      ]);
      if (!read) return null;
      const { site, draft } = read;
      if (site.status === 'deleted' || site.liveVersion === null) return null;
      const [version, covers, kept] = read.more;
      const snapshot = version.results[0]?.snapshot as string | undefined;
      if (!snapshot || !draft) return null;
      const live = liveAsDraft(
        unkeptPictures(
          JSON.parse(snapshot) as SiteSnapshot,
          keptSourcesOf(kept.results as { source: string; file: string }[])
        ),
        draft,
        new Set(covers.results.map((row) => String(row.file)))
      );
      return { site, draft, live, changes: draftChanges(draft, live) };
    },

    /**
     * Discard changes (app#1061): puts the whole draft back to the live
     * version, in one batch, and keeps the draft as it was so putBackDraft
     * can undo it. Afterwards the draft no longer differs from what
     * visitors see (hasDraftChanges).
     *
     * With `keys` (app#1062), only those changes are put back
     * (withoutChanges) and the rest of the draft stays: Discard on one
     * line of What changed. The draft still reads as changed unless they
     * were all of it. A key that names no change now is left out, and
     * with none that does the answer is `nothing`.
     *
     * Not touched: a policy's own draft, selling settings (the contact
     * details buyers see among them) and anything that isn't part of the
     * draft. What AI agents changed and is now discarded leaves
     * agentChanges. Each part put back is noted as saved by `by`
     * (draft_saves), so a teammate's open screen that then saves over one
     * is refused and told who changed it.
     *
     * The write lands only on the draft it was worked out from: a save
     * that comes in meanwhile makes it read again, and after three tries
     * it answers `busy` with nothing changed. With `seen`, the draft's
     * changed time as the person's screen showed it, a draft that has
     * moved on since isn't discarded at all (`changed`): they confirmed
     * what they saw, not what someone saved after.
     *
     * `agent` is the client id of the AI agent that discards for `by`
     * (app#1083, discard_draft_changes), kept with the copy so the Publish
     * screen can say who did it.
     */
    async discardDraft(
      siteId: string,
      by: string,
      seen?: string,
      keys?: readonly string[],
      agent?: string
    ): Promise<DraftWrite> {
      for (let attempt = 0; attempt < 3; attempt++) {
        const found = await this.sinceLive(siteId);
        if (!found || !found.site.livePublishedAt)
          return { ok: false, reason: 'gone' };
        const { site, draft, live } = found;
        const changes = keys
          ? found.changes.filter((change) => keys.includes(change.key))
          : found.changes;
        // Nothing to discard comes first: the second of two people who
        // discard at once is told just that, not that the draft changed.
        if (changes.length === 0) return { ok: false, reason: 'nothing' };
        if (seen !== undefined && site.draftChangedAt !== seen)
          return { ok: false, reason: 'changed' };
        const target = keys
          ? withoutChanges(
              draft,
              live,
              changes.map((change) => change.key)
            )
          : live;
        const left = keys ? draftChanges(target, live) : [];
        const agents = left.length ? agentChangesOf(changes, left) : null;
        const at = new Date().toISOString();
        try {
          await db.batch([
            db
              .prepare(UNCHANGED)
              .bind(workspaceId, siteId, site.draftChangedAt, site.liveVersion),
            db
              .prepare(
                `INSERT INTO discarded_drafts
                 (site_id, snapshot, discarded_by, discarded_at,
                  draft_changed_at, live_version, agent_client)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
                 ON CONFLICT (site_id) DO UPDATE SET snapshot = excluded.snapshot,
                   discarded_by = excluded.discarded_by,
                   discarded_at = excluded.discarded_at,
                   draft_changed_at = excluded.draft_changed_at,
                   live_version = excluded.live_version,
                   agent_client = excluded.agent_client`
              )
              .bind(
                siteId,
                JSON.stringify(draft),
                by,
                at,
                site.livePublishedAt,
                site.liveVersion,
                agent ?? null
              ),
            ...draftWrites(db, siteId, draft, target),
            ...(left.length === 0
              ? [
                  db
                    .prepare(
                      `UPDATE agent_changes SET discarded_at = ?2
                       WHERE site_id = ?1 AND discarded_at IS NULL
                       AND changed_at > ?3`
                    )
                    .bind(siteId, at, site.livePublishedAt),
                ]
              : agents
                ? [
                    db
                      .prepare(
                        `UPDATE agent_changes SET discarded_at = ?2
                         WHERE site_id = ?1 AND discarded_at IS NULL
                         AND changed_at > ?3 AND (${agents.where})`
                      )
                      .bind(siteId, at, site.livePublishedAt, ...agents.values),
                  ]
                : []),
            ...draftSaveStore(db, { workspaceId }).stamps(
              siteId,
              changedParts(changes),
              by
            ),
            // Last, after the triggers on its pages and sections. With
            // nothing left changed the draft is the live version again, as
            // old as its publish. Otherwise it changed just now, and never
            // before that publish, so it still reads as changed.
            ...(left.length === 0
              ? [
                  db
                    .prepare(
                      'UPDATE sites SET draft_changed_at = ?2 WHERE id = ?1'
                    )
                    .bind(siteId, site.livePublishedAt),
                ]
              : [
                  db
                    .prepare(
                      `UPDATE sites SET draft_changed_at = max(${NOW},
                         strftime('%Y-%m-%dT%H:%M:%fZ', ?2, '+0.001 seconds'))
                       WHERE id = ?1`
                    )
                    .bind(siteId, site.livePublishedAt),
                  // The kept draft can be put back while the draft is as
                  // this discard left it.
                  db
                    .prepare(
                      `UPDATE discarded_drafts SET draft_changed_at =
                         (SELECT draft_changed_at FROM sites WHERE id = ?1)
                       WHERE site_id = ?1`
                    )
                    .bind(siteId),
                ]),
          ]);
          return { ok: true, changes, left };
        } catch (error) {
          if (!stoppedAsChanged(error)) throw error;
        }
      }
      return { ok: false, reason: 'busy' };
    },

    /**
     * The draft the last discard kept, while it can still be put back: only
     * until the draft is changed again or another version goes live. Null
     * otherwise, and for another workspace's site (KEPT_FITS). With what
     * putting it back would change, so the screen can say what that is.
     */
    async discarded(siteId: string): Promise<DiscardedDraft | null> {
      const kept = await db
        .prepare(
          `SELECT d.discarded_by AS by, d.discarded_at AS at, d.snapshot,
             d.agent_client AS agent
           FROM discarded_drafts d JOIN sites s ON s.id = d.site_id
           WHERE d.site_id = ?2 AND s.workspace_id = ?1
           AND s.status != 'deleted'
           AND ${KEPT_FITS}`
        )
        .bind(workspaceId, siteId)
        .first<{
          by: string;
          at: string;
          snapshot: string;
          agent: string | null;
        }>();
      const draft = kept ? await readDraft(db, siteId) : null;
      if (!kept || !draft) return null;
      const back = JSON.parse(kept.snapshot) as SiteSnapshot;
      return {
        by: kept.by,
        agent: kept.agent ?? null,
        at: kept.at,
        changes: draftChanges(back, draft),
      };
    },

    /**
     * Put my changes back (app#1061): writes the draft the last discard
     * kept over the draft again, in one batch, and forgets the copy. Only
     * while nothing has changed the draft since that discard (`gone`
     * otherwise). The contact details buyers see stay as they are now. The
     * AI agents' changes that discard set aside count again.
     */
    async putBackDraft(siteId: string, by: string): Promise<DraftWrite> {
      const site = await get(siteId);
      if (!site || site.status === 'deleted')
        return { ok: false, reason: 'gone' };
      const kept = await db
        .prepare(
          `SELECT d.snapshot, d.discarded_at AS at
           FROM discarded_drafts d JOIN sites s ON s.id = d.site_id
           WHERE d.site_id = ?1 AND s.draft_changed_at = ?2
           AND s.live_version IS ?3 AND ${KEPT_FITS}`
        )
        .bind(siteId, site.draftChangedAt, site.liveVersion)
        .first<{ snapshot: string; at: string }>();
      const draft = await readDraft(db, siteId);
      if (!kept || !draft) return { ok: false, reason: 'gone' };
      const back = JSON.parse(kept.snapshot) as SiteSnapshot;
      const legal: LegalLinks = { ...(back.legal ?? {}) };
      if (draft.legal?.contact === undefined) delete legal.contact;
      else legal.contact = draft.legal.contact;
      const target = { ...back, legal };
      const changes = draftChanges(target, draft);
      try {
        await db.batch([
          db
            .prepare(UNCHANGED)
            .bind(workspaceId, siteId, site.draftChangedAt, site.liveVersion),
          ...draftWrites(db, siteId, draft, target),
          db
            .prepare(
              `UPDATE agent_changes SET discarded_at = NULL
               WHERE site_id = ?1 AND discarded_at = ?2`
            )
            .bind(siteId, kept.at),
          db
            .prepare('DELETE FROM discarded_drafts WHERE site_id = ?1')
            .bind(siteId),
          ...draftSaveStore(db, { workspaceId }).stamps(
            siteId,
            changedParts(changes),
            by
          ),
          db
            .prepare(`UPDATE sites SET draft_changed_at = ${NOW} WHERE id = ?1`)
            .bind(siteId),
        ]);
        return { ok: true, changes, left: [] };
      } catch (error) {
        if (!stoppedAsChanged(error)) throw error;
        return { ok: false, reason: 'busy' };
      }
    },

    /**
     * The site's preview link that's working now (sites/src/preview.ts), or
     * null: none was made, it ended, or the site is another workspace's.
     */
    async previewLink(
      siteId: string,
      now = new Date()
    ): Promise<PreviewLink | null> {
      return db
        .prepare(
          `SELECT l.code, l.made_at AS madeAt, l.ends_at AS endsAt
           FROM preview_links l JOIN sites s ON s.id = l.site_id
           WHERE l.site_id = ?2 AND s.workspace_id = ?1
           AND l.workspace_id = ?1 AND l.ends_at > ?3
           ORDER BY l.ends_at DESC LIMIT 1`
        )
        .bind(workspaceId, siteId, now.toISOString())
        .first<PreviewLink>();
    },

    /**
     * A new preview link, working for `days` (PREVIEW_DAYS): a new code,
     * and the one before ends at once, as does an old private link at the
     * app's /draft address. Null for a showcase (#565), which is seen only
     * at its share links, or another workspace's site.
     */
    async makePreviewLink(
      siteId: string,
      {
        days,
        by,
        now = new Date(),
      }: { days: PreviewDays; by: string; now?: Date }
    ): Promise<PreviewLink | null> {
      const code = newPreviewCode();
      const madeAt = now.toISOString();
      const endsAt = new Date(now.getTime() + days * DAY_MS).toISOString();
      const [, , made] = await db.batch([
        ...endPreviews(db, workspaceId, siteId, madeAt),
        db
          .prepare(
            `INSERT INTO preview_links
             (code, site_id, workspace_id, made_by, made_at, ends_at)
             SELECT ?3, id, workspace_id, ?4, ?5, ?6 FROM sites
             WHERE id = ?2 AND workspace_id = ?1 AND showcase_for IS NULL`
          )
          .bind(workspaceId, siteId, code, by, madeAt, endsAt),
      ]);
      return made.meta.changes > 0 ? { code, madeAt, endsAt } : null;
    },

    /**
     * The preview link working now, or a new one for a day when there's
     * none (the Preview button): pressing Preview again never ends a link
     * already shared. Null where makePreviewLink refuses.
     */
    async openPreview(
      siteId: string,
      by: string,
      now = new Date()
    ): Promise<PreviewLink | null> {
      return (
        (await this.previewLink(siteId, now)) ??
        this.makePreviewLink(siteId, { days: 1, by, now })
      );
    },

    /**
     * Ends the preview link now, and an old private link at /draft with
     * it. False for another workspace's site.
     */
    async endPreviewLink(siteId: string, now = new Date()) {
      const [, site] = await db.batch(
        endPreviews(db, workspaceId, siteId, now.toISOString())
      );
      return site.meta.changes > 0;
    },

    /**
     * An old private link at the app's /draft/<token> that still works,
     * for the notice in Settings: it ends 7 days after preview links came
     * (migration 0061). Null once it's ended or off.
     */
    async oldPreviewLink(
      siteId: string,
      now = new Date()
    ): Promise<{ token: string; endsAt: string } | null> {
      return db
        .prepare(
          `SELECT preview_token AS token, preview_token_ends_at AS endsAt
           FROM sites WHERE id = ?2 AND workspace_id = ?1
           AND preview_token IS NOT NULL AND preview_token_ends_at > ?3`
        )
        .bind(workspaceId, siteId, now.toISOString())
        .first<{ token: string; endsAt: string }>();
    },

    /**
     * The site's own policy links (#10) as saved in the draft; empty for
     * another workspace's site. Read them with readLegal before showing.
     */
    async legal(siteId: string): Promise<LegalLinks> {
      const row = await db
        .prepare('SELECT legal FROM sites WHERE id = ?2 AND workspace_id = ?1')
        .bind(workspaceId, siteId)
        .first<{ legal: string }>();
      return row ? JSON.parse(row.legal) : {};
    },

    /**
     * Replaces the site's policy links in the draft (checked by
     * checkLegalHref first), so they go live with the next publish. False
     * when the site isn't this workspace's or is deleted.
     */
    async setLegal(siteId: string, links: LegalLinks) {
      const { meta } = await db
        .prepare(
          `UPDATE sites SET legal = ?3,
           draft_changed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE id = ?2 AND workspace_id = ?1 AND status != 'deleted'`
        )
        .bind(workspaceId, siteId, JSON.stringify(links))
        .run();
      return meta.changes > 0;
    },

    /**
     * Changes the site's policy links in the draft one at a time (#10):
     * `change` gets the saved links and answers the new ones, or null to
     * leave them. The write only lands if nobody saved in between, else it
     * reads again and retries, so two tabs saving different links both
     * keep theirs. Answers the links saved, null when `change` declined,
     * or false when the site isn't this workspace's or is deleted.
     */
    async changeLegal(
      siteId: string,
      change: (links: LegalLinks) => LegalLinks | null
    ): Promise<LegalLinks | null | false> {
      for (let tries = 0; tries < 3; tries++) {
        const row = await db
          .prepare(
            `SELECT legal FROM sites
             WHERE id = ?2 AND workspace_id = ?1 AND status != 'deleted'`
          )
          .bind(workspaceId, siteId)
          .first<{ legal: string }>();
        if (!row) return false;
        const next = change(JSON.parse(row.legal) as LegalLinks);
        if (!next) return null;
        const { meta } = await db
          .prepare(
            `UPDATE sites SET legal = ?4,
             draft_changed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
             WHERE id = ?2 AND workspace_id = ?1 AND status != 'deleted'
             AND legal = ?3`
          )
          .bind(workspaceId, siteId, row.legal, JSON.stringify(next))
          .run();
        if (meta.changes > 0) return next;
      }
      return false;
    },

    /** A page's own title and description for search and sharing (#7). */
    async pageSharing(pageId: string): Promise<ShareWords | null> {
      return db
        .prepare(
          `SELECT share_title AS title, share_description AS description
           FROM pages WHERE id = ?2 AND ${OWN_SITE}`
        )
        .bind(workspaceId, pageId)
        .first<ShareWords>();
    },

    /**
     * Sets a page's own title and description for search and sharing (#7),
     * as the draft; null goes back to the profile's. False when it isn't
     * this workspace's page.
     *
     * With `seen`, the words the screen last knew were saved, it saves only
     * over those same words, and says 'changed' when someone else saved
     * others meanwhile (#437).
     */
    async setPageSharing(
      pageId: string,
      { title, description }: ShareWords,
      seen?: ShareWords
    ): Promise<boolean | 'changed'> {
      // Only a real change touches the page, so saving the same words
      // doesn't mark the draft as changed.
      await db
        .prepare(
          `UPDATE pages SET share_title = ?3, share_description = ?4,
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE id = ?2 AND ${OWN_SITE}
           AND (share_title IS NOT ?3 OR share_description IS NOT ?4)
           AND (?5 = 0 OR (share_title IS ?6 AND share_description IS ?7))`
        )
        .bind(
          workspaceId,
          pageId,
          title,
          description,
          Number(seen !== undefined),
          seen?.title ?? null,
          seen?.description ?? null
        )
        .run();
      const now = await this.pageSharing(pageId);
      if (!now) return false;
      return (
        seen === undefined ||
        (now.title === title && now.description === description) ||
        'changed'
      );
    },

    /** The site's theme as saved in the draft (#3); read it with readDesign. */
    async theme(siteId: string): Promise<unknown> {
      const saved = await this.savedTheme(siteId);
      return saved === null ? {} : JSON.parse(saved);
    },

    /**
     * The site's theme exactly as stored, to hand back to setTheme as the
     * theme a save expects to replace (#437). Null when it isn't this
     * workspace's.
     */
    async savedTheme(siteId: string): Promise<string | null> {
      const row = await db
        .prepare('SELECT theme FROM sites WHERE id = ?2 AND workspace_id = ?1')
        .bind(workspaceId, siteId)
        .first<{ theme: string }>();
      return row?.theme ?? null;
    },

    /**
     * Replaces the site's theme in the draft (#3), as readDesign
     * (src/lib/design.ts) leaves it, so it goes live with the next publish.
     * Saving the same theme again doesn't mark the draft as changed. False
     * when the site isn't this workspace's or is deleted.
     *
     * With `replacing`, the stored theme (savedTheme) the save was checked
     * against, it saves only over that same theme, in the one statement, and
     * says 'changed' when someone else saved one meanwhile (#437).
     */
    async setTheme(
      siteId: string,
      theme: Record<string, unknown>,
      replacing?: string
    ): Promise<boolean | 'changed'> {
      const json = JSON.stringify(theme);
      const [, stored] = await db.batch<{ theme: string }>([
        db
          .prepare(
            `UPDATE sites SET theme = ?3,
           draft_changed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE id = ?2 AND workspace_id = ?1 AND status != 'deleted'
           AND theme != ?3 AND (?4 IS NULL OR theme = ?4)`
          )
          .bind(workspaceId, siteId, json, replacing ?? null),
        db
          .prepare(
            `SELECT theme FROM sites
           WHERE id = ?2 AND workspace_id = ?1 AND status != 'deleted'`
          )
          .bind(workspaceId, siteId),
      ]);
      const row = stored.results[0];
      if (!row) return false;
      return replacing === undefined || row.theme === json || 'changed';
    },

    /**
     * Turns tagging links to other sites on or off (#7), as the draft: it
     * goes live with the next publish, so the draft shows as changed. False
     * when the site isn't this workspace's. With `seen`, the setting the
     * screen showed, it says 'changed' when someone else switched it
     * meanwhile (#437).
     */
    async setTagLinks(
      siteId: string,
      on: boolean,
      seen?: boolean
    ): Promise<boolean | 'changed'> {
      await db
        .prepare(
          `UPDATE sites SET tag_links = ?3,
           draft_changed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE id = ?2 AND workspace_id = ?1 AND tag_links != ?3
           AND (?4 IS NULL OR tag_links = ?4)`
        )
        .bind(
          workspaceId,
          siteId,
          Number(on),
          seen === undefined ? null : Number(seen)
        )
        .run();
      const site = await get(siteId);
      if (!site) return false;
      return seen === undefined || site.tagLinks === on || 'changed';
    },

    /**
     * The site's own sharing picture, browser bar colour and icon (C17), as
     * the draft has them; null for each one not set. Null when the site
     * isn't this workspace's.
     */
    async sharingLook(siteId: string): Promise<SharingLook | null> {
      const row = await db
        .prepare(
          `SELECT share_picture AS picture, bar_color AS barColor,
           site_icon AS icon FROM sites WHERE id = ?2 AND workspace_id = ?1`
        )
        .bind(workspaceId, siteId)
        .first<SharingLook>();
      return row
        ? {
            picture: row.picture ?? null,
            barColor: row.barColor ?? null,
            icon: row.icon ?? null,
          }
        : null;
    },

    /**
     * Sets the site's own sharing picture, browser bar colour and icon
     * (C17) in the draft, already checked (the picture addresses with
     * isPictureAddress, the colour with barColorHex); null takes one away.
     * Only a real change marks the draft as changed. False when the site
     * isn't this workspace's or is deleted. With `seen`, the look the
     * screen last knew was saved, it says 'changed' when someone else saved
     * another meanwhile (#437).
     */
    async setSharingLook(
      siteId: string,
      look: SharingLook,
      seen?: SharingLook
    ): Promise<boolean | 'changed'> {
      await db
        .prepare(
          `UPDATE sites SET share_picture = ?3, bar_color = ?4, site_icon = ?5,
           draft_changed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE id = ?2 AND workspace_id = ?1 AND status != 'deleted'
           AND (share_picture IS NOT ?3 OR bar_color IS NOT ?4
             OR site_icon IS NOT ?5)
           AND (?6 = 0 OR (share_picture IS ?7 AND bar_color IS ?8
             AND site_icon IS ?9))`
        )
        .bind(
          workspaceId,
          siteId,
          look.picture,
          look.barColor,
          look.icon,
          Number(seen !== undefined),
          seen?.picture ?? null,
          seen?.barColor ?? null,
          seen?.icon ?? null
        )
        .run();
      const site = await get(siteId);
      if (!site || site.status === 'deleted') return false;
      if (seen === undefined) return true;
      const now = await this.sharingLook(siteId);
      return sameLook(now, look) || 'changed';
    },

    /**
     * Hides the site from search engines, or lets them list it again (#7).
     * Not part of the draft: the live site follows at once. False when the
     * site isn't this workspace's.
     */
    /**
     * Shows or hides the "Get your own page" badge (#8) on the live page, at
     * once, like hiding from search. The caller checks the page holds the
     * no-badge add-on before hiding it. With `seen`, the setting the screen
     * showed, it says 'changed' when someone else switched it meanwhile
     * (#437). False when the site isn't this workspace's.
     */
    async setShowBadge(
      siteId: string,
      on: boolean,
      seen?: boolean
    ): Promise<boolean | 'changed'> {
      await db
        .prepare(
          `UPDATE sites SET show_badge = ?3,
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE id = ?2 AND workspace_id = ?1 AND show_badge != ?3
           AND (?4 IS NULL OR show_badge = ?4)`
        )
        .bind(
          workspaceId,
          siteId,
          Number(on),
          seen === undefined ? null : Number(seen)
        )
        .run();
      const site = await get(siteId);
      if (!site) return false;
      return seen === undefined || site.showBadge === on || 'changed';
    },

    /**
     * Records the live page a new page started from (#8, `like=`): the
     * source site's id, once, on a page of this workspace. Never the page
     * itself.
     */
    async setInspiredBy(siteId: string, sourceId: string) {
      if (siteId === sourceId) return;
      await db
        .prepare(
          `UPDATE sites SET inspired_by = ?3
           WHERE id = ?2 AND workspace_id = ?1 AND inspired_by IS NULL`
        )
        .bind(workspaceId, siteId, sourceId)
        .run();
    },

    /**
     * Records the permanent showcase a new page is a quick copy of
     * (#1110), and who made it, once, on a page of this workspace. Never
     * the showcase itself. `ownCopyOf` reads it back.
     */
    async setCopiedFrom(siteId: string, sourceId: string, userId: string) {
      if (siteId === sourceId || !userId) return;
      await db
        .prepare(
          `UPDATE sites SET copied_from = ?3, copied_by = ?4
           WHERE id = ?2 AND workspace_id = ?1 AND copied_from IS NULL`
        )
        .bind(workspaceId, siteId, sourceId, userId)
        .run();
    },

    /**
     * Records the affiliate who brought this new page (Levuche affiliate
     * program): their code and when their link was followed, once, on a
     * page of this workspace. Never read back in the app's screens.
     */
    async setReferral(
      siteId: string,
      referral: { code: string; clickedAt: string }
    ) {
      await db
        .prepare(
          `UPDATE sites SET referral_code = ?3, referral_clicked_at = ?4
           WHERE id = ?2 AND workspace_id = ?1 AND referral_code IS NULL`
        )
        .bind(workspaceId, siteId, referral.code, referral.clickedAt)
        .run();
    },

    /**
     * Gives a page just made, or just claimed, the code D1 keeps for its
     * owner (`affiliate_codes`), or none. The caller passes the workspace
     * owner's own user id: the person who made the workspace.
     */
    async takeBadgeRef(siteId: string, ownerId: string) {
      await db
        .prepare(
          `UPDATE sites SET badge_ref =
             (SELECT code FROM affiliate_codes WHERE user_id = ?3)
           WHERE id = ?2 AND workspace_id = ?1 AND showcase_for IS NULL`
        )
        .bind(workspaceId, siteId, ownerId)
        .run();
    },

    /**
     * How many pages, not deleted, were made from this page's badge (#8): a
     * number only, never which pages. 0 when the site isn't this
     * workspace's.
     */
    async inspiredCount(siteId: string): Promise<number> {
      const row = await db
        .prepare(
          `SELECT COUNT(*) AS n FROM sites
           WHERE inspired_by = ?2 AND status != 'deleted'
           AND EXISTS (SELECT 1 FROM sites o
             WHERE o.id = ?2 AND o.workspace_id = ?1)`
        )
        .bind(workspaceId, siteId)
        .first<{ n: number }>();
      return row?.n ?? 0;
    },

    /**
     * Puts Google Search Console's code on the live page's Home, or takes it
     * off with null. A showcase can't carry one: it isn't its maker's page.
     * False when the site isn't this workspace's.
     */
    async setSearchConsoleCode(siteId: string, code: string | null) {
      const { meta } = await db
        .prepare(
          `UPDATE sites SET search_console_code = ?3,
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE id = ?2 AND workspace_id = ?1 AND showcase_for IS NULL`
        )
        .bind(workspaceId, siteId, code)
        .run();
      return meta.changes > 0;
    },

    async setHiddenFromSearch(siteId: string, hidden: boolean) {
      const { meta } = await db
        .prepare(
          `UPDATE sites SET hide_from_search = ?3,
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE id = ?2 AND workspace_id = ?1`
        )
        .bind(workspaceId, siteId, Number(hidden))
        .run();
      return meta.changes > 0;
    },

    /**
     * A page's own arrangements on the grid (#9), by screen. A screen with
     * none uses the grid's starting one. Empty when the page isn't this
     * workspace's.
     */
    async layouts(pageId: string): Promise<Record<string, unknown>> {
      const { results } = await db
        .prepare(
          `SELECT screen, items FROM layouts WHERE page_id = ?2
           AND page_id IN (SELECT id FROM pages WHERE ${OWN_SITE})`
        )
        .bind(workspaceId, pageId)
        .all<{ screen: string; items: string }>();
      return Object.fromEntries(
        results.map((row) => [row.screen, JSON.parse(row.items)])
      );
    },

    /**
     * A page's arrangement on one screen exactly as stored, to hand back to
     * saveLayout as the one a save expects to replace (#437). Null when it
     * has none (the grid's starting one).
     */
    async savedLayout(pageId: string, screen: string): Promise<string | null> {
      const row = await db
        .prepare(
          `SELECT items FROM layouts WHERE page_id = ?2 AND screen = ?3
           AND page_id IN (SELECT id FROM pages WHERE ${OWN_SITE})`
        )
        .bind(workspaceId, pageId, screen)
        .first<{ items: string }>();
      return row?.items ?? null;
    },

    /**
     * Saves a page's arrangement on one screen in its draft (#9), checked
     * by the caller (readArrangement), or with null goes back to the grid's
     * starting one. False when it isn't this workspace's page.
     *
     * With `replacing`, the stored arrangement (savedLayout, null for none)
     * the save was checked against, it saves only over that same one and
     * says 'changed' when someone else saved one meanwhile (#437).
     */
    async saveLayout(
      pageId: string,
      screen: 'phone' | 'tablet' | 'desktop',
      items: { i: string; x: number; y: number; w: number; h: number }[] | null,
      replacing?: string | null
    ): Promise<boolean | 'changed'> {
      const json = items && JSON.stringify(items);
      const own = `SELECT id FROM pages WHERE id = ?2 AND ${OWN_SITE}`;
      const row = db
        .prepare(
          `SELECT p.id, l.items FROM pages p
           LEFT JOIN layouts l ON l.page_id = p.id AND l.screen = ?3
           WHERE p.id IN (${own})`
        )
        .bind(workspaceId, pageId, screen);
      const write =
        json === null
          ? db
              .prepare(
                `DELETE FROM layouts WHERE page_id IN (${own}) AND screen = ?3
                 AND (?4 = 0 OR items IS ?5)`
              )
              .bind(
                workspaceId,
                pageId,
                screen,
                replacing === undefined ? 0 : 1,
                replacing ?? null
              )
          : replacing === undefined
            ? db
                .prepare(
                  `INSERT INTO layouts (page_id, screen, items)
                   SELECT id, ?3, ?4 FROM pages WHERE id IN (${own})
                   ON CONFLICT (page_id, screen) DO UPDATE SET
                   items = excluded.items,
                   updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
                   WHERE items != excluded.items`
                )
                .bind(workspaceId, pageId, screen, json)
            : replacing === null
              ? db
                  .prepare(
                    `INSERT INTO layouts (page_id, screen, items)
                     SELECT id, ?3, ?4 FROM pages WHERE id IN (${own})
                     ON CONFLICT (page_id, screen) DO NOTHING`
                  )
                  .bind(workspaceId, pageId, screen, json)
              : db
                  .prepare(
                    `UPDATE layouts SET items = ?4,
                     updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
                     WHERE page_id IN (${own}) AND screen = ?3
                     AND items = ?5`
                  )
                  .bind(workspaceId, pageId, screen, json, replacing);
      // What's kept afterwards, read in the same trip, says how it went.
      const [, kept] = await db.batch<{ items: string | null }>([write, row]);
      if (kept.results.length === 0) return false;
      if (replacing === undefined) return true;
      return kept.results[0].items === json || 'changed';
    },

    /**
     * Sets how a page is laid out on bigger screens (beside or one column)
     * from the editor, only over the layout the screen showed (`seen`): it
     * says 'changed' when someone else picked another meanwhile (#437).
     * False when it isn't this workspace's page.
     */
    async setFrame(
      pageId: string,
      frame: PageFrame,
      seen: PageFrame
    ): Promise<boolean | 'changed'> {
      const [, stored] = await db.batch<{ frame: PageFrame }>([
        db
          .prepare(
            `UPDATE pages SET frame = ?3,
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE id = ?2 AND ${OWN_SITE} AND frame = ?4 AND frame != ?3`
          )
          .bind(workspaceId, pageId, frame, seen),
        db
          .prepare(`SELECT frame FROM pages WHERE id = ?2 AND ${OWN_SITE}`)
          .bind(workspaceId, pageId),
      ]);
      const row = stored.results[0];
      if (!row) return false;
      return row.frame === frame || 'changed';
    },

    /** Changes a page's draft. False when it isn't this workspace's page. */
    async updatePage(
      pageId: string,
      changes: Partial<Pick<Page, 'title' | 'hidden' | 'frame'>>
    ) {
      const { meta } = await db
        .prepare(
          `UPDATE pages SET title = coalesce(?3, title),
           hidden = coalesce(?4, hidden), frame = coalesce(?5, frame),
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE id = ?2 AND ${OWN_SITE}`
        )
        .bind(
          workspaceId,
          pageId,
          changes.title ?? null,
          changes.hidden === undefined ? null : Number(changes.hidden),
          changes.frame ?? null
        )
        .run();
      return meta.changes > 0;
    },
  };
}

/**
 * The workspace of the newest page this person made as a quick copy of a
 * showcase (#1110), so a second "Make a page like this" opens it rather
 * than making another. Null when they have none, or it was deleted. Read
 * by the person's own Buildbase id, from their session, never a form; the
 * screens it opens check membership as always.
 */
export async function ownCopyOf(
  db: D1Database,
  userId: string,
  sourceId: string
): Promise<string | null> {
  if (!userId || !sourceId) return null;
  const row = await db
    .prepare(
      `SELECT workspace_id FROM sites
       WHERE copied_by = ?1 AND copied_from = ?2 AND status != 'deleted'
       ORDER BY created_at DESC LIMIT 1`
    )
    .bind(userId, sourceId)
    .first<{ workspace_id: string }>();
  return row?.workspace_id ?? null;
}

/**
 * Which of `handles` are already in use: a site's, an old one still held
 * after its site changed handle (#31), or reserved by the Levuche team. A
 * held handle past its time is free. Handles are public addresses, so this
 * is the one read that isn't kept to one workspace; it returns nothing else
 * about the sites behind them.
 */
export async function takenHandles(
  db: D1Database,
  handles: string[]
): Promise<Set<string>> {
  if (handles.length === 0) return new Set();
  const now = handles.length + 1;
  const { results } = await db
    .prepare(
      `SELECT handle FROM handles WHERE handle IN (${handles.map((_, i) => `?${i + 1}`).join(', ')})
       AND NOT (kind = 'held' AND free_at <= ?${now})`
    )
    .bind(...handles, new Date().toISOString())
    .all<{ handle: string }>();
  return new Set(results.map((row) => row.handle));
}

/**
 * The draft behind a private preview link, for /draft/<token>, which
 * anyone with the link can open. Like takenHandles, this one read isn't kept
 * to one workspace: the token is the key. Null for an unknown token and
 * for a site that's paused or deleted. Since preview links (migration
 * 0061) no new token is made, and one already shared ends 7 days after.
 */
export async function draftByPreviewToken(
  db: D1Database,
  token: string,
  now = new Date()
): Promise<{
  siteId: string;
  handle: string;
  draft: SiteSnapshot;
  /** The live page's badge and "Made with Levuche" (#8, #659). */
  showBadge: boolean;
} | null> {
  if (!/^[0-9a-z]{64}$/.test(token)) return null;
  const site = await db
    .prepare(
      `SELECT s.id, h.handle, s.show_badge AS showBadge FROM sites s
       JOIN handles h ON h.site_id = s.id AND h.kind = 'site'
       WHERE s.preview_token = ?1 AND s.status NOT IN ('paused', 'deleted')
       AND s.showcase_for IS NULL AND s.preview_token_ends_at > ?2`
    )
    .bind(token, now.toISOString())
    .first<{ id: string; handle: string; showBadge: number }>();
  if (!site) return null;
  const draft = await readDraft(db, site.id);
  return (
    draft && {
      siteId: site.id,
      handle: site.handle,
      draft,
      showBadge: site.showBadge !== 0,
    }
  );
}

/** What a preview link's address shows (sites/src/preview.ts). */
export type PreviewFound =
  | {
      kind: 'open';
      siteId: string;
      handle: string;
      endsAt: string;
      draft: SiteSnapshot;
      /** The live page's badge and "Made with Levuche" (#8, #659). */
      showBadge: boolean;
    }
  /** It was made, and has ended; or its page is paused, deleted, a
   * showcase or in another workspace now. Nothing of the page is shown. */
  | { kind: 'ended' };

/**
 * The draft behind a preview link, for anyone with it. Like
 * draftByPreviewToken, not kept to one workspace: the code is the key, and
 * the handle in the address must be the page's own. Null for a code never
 * made for this handle, which shows as an address with no page.
 */
export async function previewByCode(
  db: D1Database,
  handle: string,
  code: string,
  now = new Date()
): Promise<PreviewFound | null> {
  if (!/^[0-9a-z]{32}$/.test(code)) return null;
  const row = await db
    .prepare(
      `SELECT s.id, h.handle, l.ends_at AS endsAt, s.show_badge AS showBadge,
       (l.ends_at > ?3 AND l.workspace_id = s.workspace_id
        AND s.status NOT IN ('paused', 'deleted')
        AND s.showcase_for IS NULL) AS open
       FROM preview_links l
       JOIN sites s ON s.id = l.site_id
       JOIN handles h ON h.site_id = s.id AND h.kind = 'site'
       WHERE l.code = ?1 AND h.handle = ?2`
    )
    .bind(code, handle, now.toISOString())
    .first<{
      id: string;
      handle: string;
      endsAt: string;
      showBadge: number;
      open: number;
    }>();
  if (!row) return null;
  if (!row.open) return { kind: 'ended' };
  const draft = await readDraft(db, row.id);
  if (!draft) return { kind: 'ended' };
  return {
    kind: 'open',
    siteId: row.id,
    handle: row.handle,
    endsAt: row.endsAt,
    draft,
    showBadge: row.showBadge !== 0,
  };
}

/**
 * The draft behind a tools test link (src/lib/page-tools.ts), with the tools
 * that run on it, or null when the link doesn't work any more: ended,
 * replaced, or its page paused, deleted or another team's now.
 */
export async function toolTestByCode(
  db: D1Database,
  handle: string,
  code: string,
  now = new Date()
): Promise<(PreviewFound & { kind: 'open'; tools: ToolOn[] }) | null> {
  if (!/^[0-9a-z]{32}$/.test(code)) return null;
  const row = await db
    .prepare(
      `SELECT s.id, h.handle, x.ends_at AS endsAt, s.show_badge AS showBadge,
         ${toolsColumns('s.id')}
       FROM page_tool_tests x
       JOIN sites s ON s.id = x.site_id AND s.workspace_id = x.workspace_id
       JOIN handles h ON h.site_id = s.id AND h.kind = 'site'
       WHERE x.code = ?1 AND h.handle = ?2 AND x.ends_at > ?3
         AND s.status NOT IN ('paused', 'deleted') AND s.showcase_for IS NULL`
    )
    .bind(code, handle, now.toISOString())
    .first<{
      id: string;
      handle: string;
      endsAt: string;
      showBadge: number;
      tools: string | null;
      toolStops: string | null;
    }>();
  const draft = row && (await readDraft(db, row.id));
  if (!row || !draft) return null;
  return {
    kind: 'open',
    siteId: row.id,
    handle: row.handle,
    endsAt: row.endsAt,
    draft,
    showBadge: row.showBadge !== 0,
    tools: toolsOn(row.tools, row.toolStops, row.id),
  };
}
