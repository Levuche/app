/*
 * Who last saved each shared part of a site's draft (#437, migrations/0025).
 *
 * Teammates and their AI agents can change the same draft at once. There's
 * no locking: a save that would overwrite a part someone else saved since
 * the screen was drawn is refused (each store checks what it replaces), and
 * this module says who it was ("Sam changed this section a minute ago").
 * The Publish screen reads the same rows to note when someone else changed
 * the draft in the last few minutes.
 *
 * Every save of a part goes through one place on each side: savePart
 * (src/lib/saved-part.ts) for the dashboard's actions, and recordAgentChange
 * (src/lib/db.ts) for AI agents. Plain TypeScript with relative imports, so
 * node's test runner loads it.
 */
import type { D1Database } from '@cloudflare/workers-types';

/** One shared part of the draft, and how a sentence names it. */
export interface Part {
  /** The row's key in draft_saves. */
  what: string;
  /** "changed {thing}": "this section", "the design". */
  thing: string;
}

/** Every part a save can name: the one list of keys and their words. */
export const PART = {
  block: (blockId: string): Part => ({
    what: `block:${blockId}`,
    thing: 'this section',
  }),
  order: (pageId: string): Part => ({
    what: `order:${pageId}`,
    thing: 'the order of sections',
  }),
  arrangement: (pageId: string, screen: string): Part => ({
    what: `layout:${pageId}:${screen}`,
    thing: 'this screen’s arrangement',
  }),
  page: (pageId: string): Part => ({
    what: `page:${pageId}`,
    thing: 'this page’s settings',
  }),
  pages: (): Part => ({ what: 'pages', thing: 'the list of pages' }),
  frame: (pageId: string): Part => ({
    what: `frame:${pageId}`,
    thing: 'the page layout',
  }),
  design: (): Part => ({ what: 'design', thing: 'the design' }),
  sharing: (): Part => ({ what: 'sharing', thing: 'the sharing settings' }),
  tagLinks: (): Part => ({ what: 'tag-links', thing: 'link tagging' }),
  footer: (): Part => ({ what: 'footer', thing: 'the footer' }),
  sellerContact: (): Part => ({
    what: 'seller-contact',
    thing: 'the contact details buyers see',
  }),
  badge: (): Part => ({ what: 'badge', thing: 'the Levuche badge' }),
  policyLinks: (): Part => ({
    what: 'policy-links',
    thing: 'the policy links',
  }),
  policy: (policyId: string): Part => ({
    what: `policy:${policyId}`,
    thing: 'this policy',
  }),
  shortLink: (linkId: string): Part => ({
    what: `short-link:${linkId}`,
    thing: 'this short link',
  }),
} as const;

/**
 * A person saving on a screen, an AI agent saving for them, or Levuche's
 * link-card refresh (#5, link-card-refresh.ts), which saves as user
 * `REFRESH_USER`.
 */
export type SavedVia = 'person' | 'agent' | 'refresh';

/** The user id draft_saves holds for a save made by the link-card refresh. */
export const REFRESH_USER = 'levuche';

/** The last save of one part. */
export interface DraftSave {
  what: string;
  userId: string;
  via: SavedVia;
  savedAt: string;
}

/** How long a teammate's save counts as "may still be working on it". */
export const RECENT_MINUTES = 10;

/**
 * How long ago `at` was, from `now`, in words: "just now", "a minute ago",
 * "5 minutes ago", "an hour ago", "3 hours ago", "yesterday", "4 days ago".
 */
export function ago(at: string, now: Date = new Date()) {
  const minutes = Math.floor((now.getTime() - Date.parse(at)) / 60_000);
  if (!(minutes >= 1)) return 'just now';
  if (minutes < 2) return 'a minute ago';
  if (minutes < 60) return `${minutes} minutes ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 2) return 'an hour ago';
  if (hours < 24) return `${hours} hours ago`;
  const days = Math.floor(hours / 24);
  return days < 2 ? 'yesterday' : `${days} days ago`;
}

const capital = (words: string) =>
  words.charAt(0).toUpperCase() + words.slice(1);

/**
 * Who made a save, for the start of a sentence: "Sam", "Sam’s AI agent",
 * "You, in another tab or window,", "Your AI agent", "A former teammate",
 * "Levuche’s link-card refresh".
 * `who` is getSite's: "you", a teammate's name or "a former teammate".
 */
export function saver(save: DraftSave, who: (userId: string) => string) {
  if (save.via === 'refresh') return 'Levuche’s link-card refresh';
  const name = who(save.userId);
  if (save.via === 'agent')
    return name === 'you'
      ? 'Your AI assistant'
      : `${capital(name)}’s AI assistant`;
  return name === 'you' ? 'You, in another tab or window,' : capital(name);
}

/**
 * Why a save wasn't made, naming who changed the part meanwhile when it's
 * known (#437): "Sam changed this section a minute ago, so your last
 * change wasn’t saved. Copy anything you want to keep, then reload to see
 * theirs."
 */
export function changedMeanwhile(
  part: Part,
  save: DraftSave | null,
  who: (userId: string) => string,
  now: Date = new Date()
) {
  const by = save
    ? `${saver(save, who)} changed ${part.thing} ${ago(save.savedAt, now)}`
    : `Someone else changed ${part.thing} since you opened it`;
  return `${by}, so your last change wasn’t saved. Copy anything you want to keep, then reload to see the latest.`;
}

/**
 * The teammates who changed the draft in the last RECENT_MINUTES, newest
 * first, one line each, for the Publish screen. Not `me`, and not AI
 * agents: the Publish screen lists what agents changed on its own.
 */
export function recentTeammates(
  saves: DraftSave[],
  me: string,
  now: Date = new Date()
): DraftSave[] {
  const since = now.getTime() - RECENT_MINUTES * 60_000;
  const newest = new Map<string, DraftSave>();
  for (const save of saves) {
    if (save.via !== 'person' || save.userId === me) continue;
    if (Date.parse(save.savedAt) < since) continue;
    const known = newest.get(save.userId);
    if (!known || known.savedAt < save.savedAt) newest.set(save.userId, save);
  }
  return [...newest.values()].sort((a, b) =>
    b.savedAt.localeCompare(a.savedAt)
  );
}

/** Names as a sentence lists them: "Sam", "Sam and Ana", "Sam, Ana and Lee". */
const listed = (names: string[]) =>
  names.length < 2
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/**
 * The Publish screen's note when teammates changed the draft in the last
 * RECENT_MINUTES (#437), or null when none did. Publishing isn't blocked:
 * it only says whose saved changes go live too.
 */
export function teammatesNote(
  saves: DraftSave[],
  me: string,
  who: (userId: string) => string,
  now: Date = new Date()
): string | null {
  const recent = recentTeammates(saves, me, now);
  if (!recent.length) return null;
  const names = recent.map((save) => capital(who(save.userId)));
  const when =
    recent.length === 1
      ? ago(recent[0].savedAt, now)
      : `in the last ${RECENT_MINUTES} minutes`;
  const they = recent.length === 1 ? 'They' : 'They each';
  return `${listed(names)} changed this draft ${when}. ${they} may still be working on it: publishing puts what they’ve saved live too.`;
}

/** A site of the workspace (?1). */
const OWN_SITE = 'SELECT id FROM sites WHERE workspace_id = ?1';

const COLUMNS =
  'what, user_id AS userId, via, saved_at AS savedAt FROM draft_saves';

/**
 * The draft_saves rows of one workspace's site. Like siteStore, another
 * workspace's site reads as having none and can't be written.
 */
export function draftSaveStore(
  db: D1Database,
  { workspaceId }: { workspaceId: string }
) {
  return {
    /** Notes that `userId` (or their AI agent) just saved `part`. */
    async stamp(siteId: string, part: Part, userId: string, via: SavedVia) {
      await db
        .prepare(
          `INSERT INTO draft_saves (site_id, what, user_id, via)
           SELECT id, ?3, ?4, ?5 FROM sites WHERE id = ?2 AND workspace_id = ?1
           ON CONFLICT (site_id, what) DO UPDATE SET user_id = excluded.user_id,
             via = excluded.via, saved_at = excluded.saved_at`
        )
        .bind(workspaceId, siteId, part.what, userId, via)
        .run();
    },

    /**
     * The statement that notes `userId` as the one who just saved `part`,
     * for the batch that saves it: it goes right after the statement that
     * saves, and notes nothing when that changed nothing.
     */
    stampIfChanged: (siteId: string, part: Part, userId: string) =>
      db
        .prepare(
          `INSERT INTO draft_saves (site_id, what, user_id, via)
           SELECT id, ?3, ?4, 'person' FROM sites
           WHERE id = ?2 AND workspace_id = ?1 AND changes() > 0
           ON CONFLICT (site_id, what) DO UPDATE SET user_id = excluded.user_id,
             via = excluded.via, saved_at = excluded.saved_at`
        )
        .bind(workspaceId, siteId, part.what, userId),

    /**
     * The statements that note `userId` as the one who just saved each of
     * `parts`, for a batch that writes them all at once (discardDraft): one
     * statement, or none when there are no parts. The caller has checked
     * the site is this workspace's.
     */
    stamps(siteId: string, parts: readonly Part[], userId: string) {
      if (parts.length === 0) return [];
      return [
        db
          .prepare(
            `INSERT INTO draft_saves (site_id, what, user_id, via)
             SELECT s.id, p.value, ?4, 'person' FROM sites s, json_each(?3) p
             WHERE s.id = ?2 AND s.workspace_id = ?1
             ON CONFLICT (site_id, what) DO UPDATE SET user_id = excluded.user_id,
               via = excluded.via, saved_at = excluded.saved_at`
          )
          .bind(
            workspaceId,
            siteId,
            JSON.stringify(parts.map((part) => part.what)),
            userId
          ),
      ];
    },

    /** The last save of `part`; null when none is known. */
    async last(siteId: string, part: Part): Promise<DraftSave | null> {
      return db
        .prepare(
          `SELECT ${COLUMNS}
           WHERE site_id = ?2 AND what = ?3 AND site_id IN (${OWN_SITE})`
        )
        .bind(workspaceId, siteId, part.what)
        .first<DraftSave>();
    },

    /** The saves after `since`, newest first: at most 100. */
    async since(siteId: string, since: string): Promise<DraftSave[]> {
      const { results } = await db
        .prepare(
          `SELECT ${COLUMNS}
           WHERE site_id = ?2 AND saved_at > ?3 AND site_id IN (${OWN_SITE})
           ORDER BY saved_at DESC LIMIT 100`
        )
        .bind(workspaceId, siteId, since)
        .all<DraftSave>();
      return results;
    },
  };
}
