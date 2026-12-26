// The pages of a site's draft (#22): adding, naming, hiding, moving, copying
// and removing them. Like siteStore (db.ts), it only ever sees one Buildbase
// workspace's rows. What's in a page (its sections and arrangements) and
// publishing stay in siteStore; the rules a name and an address keep are in
// site-pages.ts. A page's address is unique on its site, removed pages
// counted: one that's removed gives its address up when another wants it.
import type {
  D1Database,
  D1PreparedStatement,
} from '@cloudflare/workers-types';
import type { Page } from './db.ts';
import { policyStore } from './policy-store.ts';
import { copyTitle, freePagePath, MAX_PAGES, pathParts } from './site-pages.ts';
import type { StarterBlock } from './starter.ts';

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";
/** The workspace's (?1) sites that can still change. */
const OWN = `site_id IN (SELECT id FROM sites
  WHERE workspace_id = ?1 AND status != 'deleted')`;

/**
 * What of a page its settings change: what a save saw, and what it writes.
 * Its words for search and sharing (#7) are left as they are when left out.
 */
export type PageFields = Pick<Page, 'title' | 'path' | 'hidden'> &
  Partial<Pick<Page, 'shareTitle' | 'shareDescription'>>;

/** A page as the live version holds it. */
export interface LivePage {
  id: string;
  path: string;
  title: string;
  hidden: boolean;
}

const taken = (error: unknown) =>
  /UNIQUE constraint failed: pages/.test(String(error));

export function pageStore(
  db: D1Database,
  { workspaceId }: { workspaceId: string }
) {
  /** A page and its site, when they're this workspace's. */
  const find = (pageId: string) =>
    db
      .prepare(
        `SELECT id, site_id AS siteId, path, title, position, is_home AS isHome,
         hidden, removed, frame FROM pages WHERE id = ?2 AND ${OWN}`
      )
      .bind(workspaceId, pageId)
      .first<
        { siteId: string; id: string; path: string; title: string } & {
          position: number;
          isHome: 0 | 1;
          hidden: 0 | 1;
          removed: 0 | 1;
          frame: Page['frame'];
        }
      >();

  /** Takes `path` from a page that's removed, so another can have it. */
  const freed = (siteId: string, path: string) =>
    db
      .prepare(
        `UPDATE pages SET path = '~' || id
         WHERE site_id = ?2 AND path = ?3 AND removed = 1 AND ${OWN}`
      )
      .bind(workspaceId, siteId, path);

  /** Numbers a site's pages 0, 1, 2… in the order of `ids`. */
  const inOrder = (siteId: string, ids: string[]) =>
    ids.map((id, position) =>
      db
        .prepare(
          `UPDATE pages SET position = ?4
           WHERE id = ?3 AND site_id = ?2 AND position != ?4 AND ${OWN}`
        )
        .bind(workspaceId, siteId, id, position)
    );

  /** A site's pages in menu order, removed ones too. */
  const listed = async (siteId: string) =>
    (
      await db
        .prepare(
          `SELECT id, title, is_home AS isHome, removed FROM pages
           WHERE site_id = ?2 AND ${OWN} ORDER BY position, created_at`
        )
        .bind(workspaceId, siteId)
        .all<{ id: string; title: string; isHome: 0 | 1; removed: 0 | 1 }>()
    ).results;

  const insert = (
    siteId: string,
    id: string,
    page: { title: string; path: string; frame: Page['frame'] }
  ) =>
    db
      .prepare(
        `INSERT INTO pages (id, site_id, path, title, position, hidden, frame)
         SELECT ?3, s.id, ?4, ?5,
           (SELECT coalesce(max(position), 0) + 1 FROM pages WHERE site_id = s.id),
           1, ?6
         FROM sites s WHERE s.id = ?2 AND s.workspace_id = ?1
         AND s.status != 'deleted'
         AND (SELECT count(*) FROM pages
           WHERE site_id = s.id AND removed = 0) < ?7`
      )
      .bind(
        workspaceId,
        siteId,
        id,
        page.path,
        page.title,
        page.frame,
        MAX_PAGES
      );

  return {
    /**
     * Addresses a page of the site can't take: its other pages' and its
     * policies'. A page's own (`except`) is free to it.
     */
    async taken(siteId: string, except?: string) {
      const all = await policyStore(db, { workspaceId }).takenSlugs(siteId);
      const own = except ? await find(except) : null;
      if (own && !own.removed) all.delete(own.path);
      return all;
    },

    /**
     * Every address on the site that opens something once the draft is
     * published (own-links.ts): its pages', its policies', and the old
     * addresses of pages it still has, which send visitors on.
     */
    async linkable(siteId: string): Promise<string[]> {
      const [all, old] = await Promise.all([
        this.taken(siteId),
        db
          .prepare(
            `SELECT a.path FROM page_addresses a JOIN pages p ON p.id = a.page_id
             WHERE a.site_id = ?2 AND p.removed = 0 AND p.${OWN}
             AND (SELECT count(*) FROM pages q
               WHERE q.site_id = ?2 AND q.removed = 0) > 1`
          )
          .bind(workspaceId, siteId)
          .all<{ path: string }>(),
      ]);
      return [...new Set([...all, ...old.results.map((row) => row.path)])];
    },

    /**
     * Adds a page after the others, hidden until its creator shows it, with
     * `blocks` on it: all of it or nothing. 'full' at MAX_PAGES, 'taken'
     * when the address is another page's, null for another workspace's site.
     * `note` goes right after the page in the same batch (savePart).
     */
    async add(
      siteId: string,
      page: { title: string; path: string },
      blocks: readonly StarterBlock[],
      note?: D1PreparedStatement
    ): Promise<{ id: string } | 'full' | 'taken' | null> {
      const pages = await listed(siteId);
      if (pages.length === 0) return null;
      const id = crypto.randomUUID();
      try {
        const answers = await db.batch([
          freed(siteId, page.path),
          insert(siteId, id, { ...page, frame: 'beside' }),
          ...(note ? [note] : []),
          ...blocks.map((block, position) =>
            db
              .prepare(
                `INSERT INTO blocks (id, page_id, type, props, position)
                 SELECT ?2, id, ?3, ?4, ?5 FROM pages WHERE id = ?1`
              )
              .bind(
                id,
                crypto.randomUUID(),
                block.type,
                JSON.stringify(block.props),
                position
              )
          ),
        ]);
        return answers[1].meta.changes > 0 ? { id } : 'full';
      } catch (error) {
        if (taken(error)) return 'taken';
        throw error;
      }
    },

    /**
     * Copies a page with its sections and arrangements, under a free name
     * and address, hidden, right after the one it copies. Answers as add.
     */
    async copy(
      pageId: string,
      note?: D1PreparedStatement
    ): Promise<{ id: string } | 'full' | 'taken' | null> {
      const from = await find(pageId);
      if (!from || from.removed) return null;
      const all = await listed(from.siteId);
      const title = copyTitle(
        from.title,
        new Set(all.map((page) => page.title))
      );
      const path = freePagePath(
        title,
        await this.taken(from.siteId),
        pathParts(from.path).inside
      );
      const [blocks, layouts] = await db.batch<{
        id: string;
        type: string;
        props: string;
        position: number;
        screen: string;
        items: string;
      }>([
        db
          .prepare(
            'SELECT id, type, props, position FROM blocks WHERE page_id = ?1 ORDER BY position, created_at'
          )
          .bind(pageId),
        db
          .prepare('SELECT screen, items FROM layouts WHERE page_id = ?1')
          .bind(pageId),
      ]);
      const id = crypto.randomUUID();
      const now = new Map(
        blocks.results.map((block) => [block.id, crypto.randomUUID()] as const)
      );
      const ids = all.map((page) => page.id);
      ids.splice(ids.indexOf(pageId) + 1, 0, id);
      try {
        const answers = await db.batch([
          freed(from.siteId, path),
          insert(from.siteId, id, { title, path, frame: from.frame }),
          ...(note ? [note] : []),
          ...blocks.results.map((block) =>
            db
              .prepare(
                `INSERT INTO blocks (id, page_id, type, props, position)
                 SELECT ?2, id, ?3, ?4, ?5 FROM pages WHERE id = ?1`
              )
              .bind(
                id,
                now.get(block.id),
                block.type,
                // What it sells was put on sale where it stands: a copy
                // starts with no product, as a copied section does.
                JSON.stringify(withoutSale(JSON.parse(block.props))),
                block.position
              )
          ),
          ...layouts.results.map((layout) =>
            db
              .prepare(
                `INSERT INTO layouts (page_id, screen, items)
                 SELECT id, ?2, ?3 FROM pages WHERE id = ?1`
              )
              .bind(
                id,
                layout.screen,
                JSON.stringify(
                  (JSON.parse(layout.items) as { i: string }[]).flatMap(
                    (item) => {
                      const i = now.get(item.i);
                      return i ? [{ ...item, i }] : [];
                    }
                  )
                )
              )
          ),
          ...inOrder(from.siteId, ids),
        ]);
        return answers[1].meta.changes > 0 ? { id } : 'full';
      } catch (error) {
        if (taken(error)) return 'taken';
        throw error;
      }
    },

    /**
     * Saves a page's name, address, whether it's hidden and its words for
     * search and sharing, only over what the screen showed (`seen`): 'changed' when a teammate changed them
     * since, 'taken' when the address is another page's, false when the
     * page is gone. Home keeps its address and is always shown. The pages
     * inside it (shop/cakes) go with it to its new address.
     */
    async save(
      pageId: string,
      fields: PageFields,
      seen: PageFields,
      note?: D1PreparedStatement
    ): Promise<true | 'changed' | 'taken' | false> {
      const page = await find(pageId);
      if (!page || page.removed) return false;
      const path = page.isHome ? '' : fields.path;
      const hidden = page.isHome ? 0 : Number(fields.hidden);
      const words = fields.shareTitle !== undefined;
      try {
        const answers = await db.batch([
          ...(path && path !== page.path ? [freed(page.siteId, path)] : []),
          db
            .prepare(
              `UPDATE pages SET title = ?3, path = ?4, hidden = ?5,
               share_title = iif(?9, ?10, share_title),
               share_description = iif(?9, ?11, share_description),
               updated_at = ${NOW}
               WHERE id = ?2 AND removed = 0 AND ${OWN}
               AND title = ?6 AND path = ?7 AND hidden = ?8
               AND (?9 = 0 OR (share_title IS ?12
                 AND share_description IS ?13))`
            )
            .bind(
              workspaceId,
              pageId,
              fields.title,
              path,
              hidden,
              seen.title,
              seen.path,
              Number(seen.hidden),
              Number(words),
              fields.shareTitle ?? null,
              fields.shareDescription ?? null,
              seen.shareTitle ?? null,
              seen.shareDescription ?? null
            ),
          ...(note ? [note] : []),
          ...(page.path && path !== page.path
            ? [
                // Only once the page itself has moved.
                db
                  .prepare(
                    `UPDATE pages SET path = ?4 || substr(path, length(?3) + 1),
                     updated_at = ${NOW}
                     WHERE site_id = ?2 AND ${OWN}
                     AND substr(path, 1, length(?3) + 1) = ?3 || '/'
                     AND EXISTS (SELECT 1 FROM pages p
                       WHERE p.id = ?5 AND p.path = ?4)`
                  )
                  .bind(workspaceId, page.siteId, page.path, path, pageId),
              ]
            : []),
        ]);
        const saved = answers[path && path !== page.path ? 1 : 0];
        return saved && saved.meta.changes > 0 ? true : 'changed';
      } catch (error) {
        if (taken(error)) return 'taken';
        throw error;
      }
    },

    /**
     * Moves a page to `to` among the site's pages (from 0, Home counted).
     * Home stays first. False when it isn't this workspace's or is Home.
     */
    async move(pageId: string, to: number, note?: D1PreparedStatement) {
      const page = await find(pageId);
      if (!page || page.isHome || page.removed) return false;
      const pages = await listed(page.siteId);
      const kept = pages.filter((one) => !one.removed && one.id !== pageId);
      const at = Math.max(1, Math.min(kept.length, Math.trunc(to)));
      kept.splice(at, 0, {
        id: pageId,
        title: page.title,
        isHome: 0,
        removed: 0,
      });
      await db.batch([
        // The removed ones after them: they're in no menu.
        ...inOrder(page.siteId, [
          ...kept.map((one) => one.id),
          ...pages.filter((one) => one.removed).map((one) => one.id),
        ]),
        ...(note ? [note] : []),
      ]);
      return true;
    },

    /**
     * Makes a page the site's Home (#22): it opens at the site's own address,
     * first and in the menu, and the Home until now becomes a page like the
     * others, right after it. That one gets back the address it's live at,
     * or a free one from its name. False when the page is gone or somebody
     * chose another Home meanwhile; true for the page that is Home already.
     */
    async makeHome(
      pageId: string,
      note?: D1PreparedStatement
    ): Promise<boolean> {
      const page = await find(pageId);
      if (!page || page.removed) return false;
      if (page.isHome) return true;
      const pages = await listed(page.siteId);
      const old = pages.find((one) => one.isHome);
      if (!old) return false;
      const [used, live] = await Promise.all([
        this.taken(page.siteId),
        this.live(page.siteId),
      ]);
      used.delete(page.path);
      const was = live.find((one) => one.id === old.id)?.path;
      const path = was && !used.has(was) ? was : freePagePath(old.title, used);
      try {
        const answers = await db.batch([
          freed(page.siteId, path),
          // Out of the way first: an address, and Home, is one page's only.
          db
            .prepare(
              `UPDATE pages SET is_home = 0, path = '~' || id,
               updated_at = ${NOW}
               WHERE id = ?2 AND is_home = 1 AND ${OWN}
               AND EXISTS (SELECT 1 FROM pages p WHERE p.id = ?3
                 AND p.site_id = pages.site_id AND p.removed = 0)`
            )
            .bind(workspaceId, old.id, pageId),
          db
            .prepare(
              `UPDATE pages SET is_home = 1, path = '', hidden = 0,
               updated_at = ${NOW}
               WHERE id = ?2 AND removed = 0 AND ${OWN}
               AND NOT EXISTS (SELECT 1 FROM pages p
                 WHERE p.site_id = pages.site_id AND p.is_home = 1)`
            )
            .bind(workspaceId, pageId),
          ...(note ? [note] : []),
          db
            .prepare(
              `UPDATE pages SET path = ?3
               WHERE id = ?2 AND path = '~' || id AND removed = 0 AND ${OWN}`
            )
            .bind(workspaceId, old.id, path),
          // Only behind the new Home: not when another got there first.
          ...[pageId, ...pages.map((one) => one.id)]
            .filter((one, at) => at === 0 || one !== pageId)
            .map((one, position) =>
              db
                .prepare(
                  `UPDATE pages SET position = ?4
                   WHERE id = ?3 AND site_id = ?2 AND position != ?4 AND ${OWN}
                   AND EXISTS (SELECT 1 FROM pages p
                     WHERE p.id = ?5 AND p.is_home = 1)`
                )
                .bind(workspaceId, page.siteId, one, position, pageId)
            ),
        ]);
        return answers[2].meta.changes > 0;
      } catch (error) {
        if (taken(error)) return false;
        throw error;
      }
    },

    /**
     * Takes a page off the site at the next publish, or puts it back. Its
     * sections stay until then. A page put back whose address another took
     * meanwhile gets a free one; 'full' when the site has MAX_PAGES others.
     * Home can't be removed.
     */
    async setRemoved(
      pageId: string,
      removed: boolean,
      note?: D1PreparedStatement
    ): Promise<boolean | 'full'> {
      const page = await find(pageId);
      if (!page || page.isHome) return false;
      if (Boolean(page.removed) === removed) return true;
      const others = await this.taken(page.siteId);
      const path =
        !removed && (page.path.startsWith('~') || others.has(page.path))
          ? freePagePath(page.title, others)
          : page.path;
      const answers = await db.batch([
        db
          .prepare(
            `UPDATE pages SET removed = ?3, path = ?4, updated_at = ${NOW}
             WHERE id = ?2 AND ${OWN} AND (?3 = 1 OR (SELECT count(*)
               FROM pages p WHERE p.site_id = pages.site_id
               AND p.removed = 0) < ?5)`
          )
          .bind(workspaceId, pageId, Number(removed), path, MAX_PAGES),
        ...(note ? [note] : []),
      ]);
      return answers[0].meta.changes > 0 ? true : 'full';
    },

    /** The pages the live version holds; none while nothing is live. */
    async live(siteId: string): Promise<LivePage[]> {
      const { results } = await db
        .prepare(
          `SELECT json_extract(p.value, '$.id') AS id,
             json_extract(p.value, '$.path') AS path,
             json_extract(p.value, '$.title') AS title,
             coalesce(json_extract(p.value, '$.hidden'), 0) AS hidden
           FROM sites s
           JOIN versions v ON v.site_id = s.id AND v.number = s.live_version,
           json_each(v.snapshot, '$.pages') p
           WHERE s.id = ?2 AND s.workspace_id = ?1`
        )
        .bind(workspaceId, siteId)
        .all<Omit<LivePage, 'hidden'> & { hidden: 0 | 1 }>();
      return results.map((page) => ({ ...page, hidden: page.hidden === 1 }));
    },
  };
}

/**
 * Where the page that once had `path` on a site is in `pages`, the version
 * being served, or null: a page that got a new address keeps sending
 * visitors on from its old ones (#22). '' for one that's Home now. Any
 * site's: the sites Worker's read.
 */
export async function movedPage(
  db: D1Database,
  siteId: string,
  pages: readonly { id: string; path: string }[],
  path: string
): Promise<string | null> {
  if (pages.length < 2) return null;
  const row = await db
    .prepare(
      'SELECT page_id AS id FROM page_addresses WHERE site_id = ?1 AND path = ?2'
    )
    .bind(siteId, path)
    .first<{ id: string }>();
  return (row && pages.find((page) => page.id === row.id)?.path) ?? null;
}

/** A copied section's settings with no product in them. */
function withoutSale(props: Record<string, unknown>) {
  const copy = { ...props };
  delete copy.sell;
  return copy;
}
