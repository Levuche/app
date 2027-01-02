/*
 * Removing deleted sites for good (#26). A site the creator deleted stays,
 * whole, for RESTORE_DAYS so it can be brought back (siteStore.deleteSite
 * and restoreSite in src/lib/db.ts). After that, purgeDeletedSites removes
 * its pages, blocks, layouts, versions, pictures and fonts (rows and R2
 * bytes), fans' messages with tips,
 * upload addresses and reports, and frees its address. The site row stays,
 * emptied, so the moderation log keeps its history; the Buildbase workspace
 * is deleted the next time one of its admins signs in (listSites), since
 * only their session can.
 *
 * A site with a product that was ever put on sale is left alone, whole, and
 * so is its workspace: buyers keep what they paid for. Only a press on Put
 * on sale makes a product buyable, so no press means nothing was sold; the
 * day of the first order says the same of a site that did.
 *
 * There's no scheduled job: the app calls this now and then while creators
 * use it, a few sites at a time. The database and the bucket are passed in,
 * so this runs in tests too.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { RESTORE_DAYS, siteStore } from './db.ts';
import { type FileBucket, fileKey, fontKey } from './files.ts';
import { sellingDb, type SellingEnv } from './selling/db.ts';
import { serviceFileKey } from './selling/service-progress.ts';

/** How many sites one call removes, so a page load never waits long. */
export const PURGE_BATCH = 5;

/**
 * Removes the content of up to PURGE_BATCH sites deleted more than
 * RESTORE_DAYS before `now`, oldest first. Returns how many went. Sites
 * that were put on sale are left out in the query, so they never fill the
 * batch.
 */
export async function purgeDeletedSites(
  env: SellingEnv,
  bucket: FileBucket,
  now = new Date()
): Promise<number> {
  const db = env.DB;
  const selling = sellingDb(env);
  const before = new Date(
    now.getTime() - RESTORE_DAYS * 86_400_000
  ).toISOString();
  const { results: sites } = await db
    .prepare(
      `SELECT id FROM sites WHERE status = 'deleted' AND purged_at IS NULL
       AND deleted_at <= ?1 AND first_order_at IS NULL
       AND NOT EXISTS (
         SELECT 1 FROM sale_confirmations c WHERE c.site_id = sites.id
       )
       ORDER BY deleted_at LIMIT ?2`
    )
    .bind(before, PURGE_BATCH)
    .all<{ id: string }>();

  for (const { id } of sites) {
    const { results: files } = await db
      .prepare('SELECT id FROM files WHERE site_id = ?1')
      .bind(id)
      .all<{ id: string }>();
    const { results: fonts } = await db
      .prepare('SELECT id FROM site_fonts WHERE site_id = ?1')
      .bind(id)
      .all<{ id: string }>();
    // Files creators delivered for custom work (#395).
    const { results: work } = await selling
      .prepare(
        `SELECT file_id AS id FROM service_orders
         WHERE site_id = ?1 AND file_id IS NOT NULL`
      )
      .bind(id)
      .all<{ id: string }>();
    // The bytes first: if this stops halfway, the rows are still there to
    // find them by next time.
    if (files.length || fonts.length || work.length)
      await bucket.delete([
        ...files.map((file) => fileKey(file.id)),
        ...fonts.map((font) => fontKey(font.id)),
        ...work.map((file) => serviceFileKey(file.id)),
      ]);
    // The selling tables in a batch of their own, and first: if this stops
    // between the two, the site isn't marked as emptied and both run again.
    const gone = (sql: string) => selling.prepare(sql).bind(id);
    await selling.batch([
      // Fans' messages with tips (#361) aren't records: they go too.
      gone('DELETE FROM tip_messages WHERE site_id = ?1'),
      // A service's orders take their answers with them (#395).
      gone('DELETE FROM order_answers WHERE site_id = ?1'),
      gone('DELETE FROM service_orders WHERE site_id = ?1'),
      // Emails to buyers (#279) and who asked them to stop go too; the
      // yeses are buyer_consents, which are records and stay, as does
      // where an order came from (order_origins): ids and hashes only.
      gone('DELETE FROM buyer_email_recipients WHERE site_id = ?1'),
      gone('DELETE FROM buyer_emails WHERE site_id = ?1'),
      gone('DELETE FROM buyer_email_stops WHERE site_id = ?1'),
      gone('DELETE FROM checkout_reminders WHERE site_id = ?1'),
    ]);
    const pages = 'SELECT id FROM pages WHERE site_id = ?1';
    await db.batch([
      db.prepare('DELETE FROM link_card_reads WHERE site_id = ?1').bind(id),
      db.prepare('DELETE FROM live_reads WHERE site_id = ?1').bind(id),
      // What the built-in AI did on it, and the page it kept for Undo.
      db.prepare('DELETE FROM ai_undo WHERE site_id = ?1').bind(id),
      db.prepare('DELETE FROM ai_requests WHERE site_id = ?1').bind(id),
      db.prepare(`DELETE FROM layouts WHERE page_id IN (${pages})`).bind(id),
      db.prepare(`DELETE FROM blocks WHERE page_id IN (${pages})`).bind(id),
      db.prepare('DELETE FROM pages WHERE site_id = ?1').bind(id),
      // Its daily page stats (#460) go with it.
      db.prepare('DELETE FROM page_stats_daily WHERE site_id = ?1').bind(id),
      // The pins first, as they point at policy versions.
      db.prepare('DELETE FROM version_policies WHERE site_id = ?1').bind(id),
      // The sale pins too; the confirmations and consents they point at
      // are records and stay (migrations/0017_selling.sql).
      db.prepare('DELETE FROM version_sales WHERE site_id = ?1').bind(id),
      db.prepare('DELETE FROM policies WHERE site_id = ?1').bind(id),
      // Which page an owner's affiliate program was for (app#1018).
      db.prepare('DELETE FROM owner_programs WHERE site_id = ?1').bind(id),
      db.prepare('DELETE FROM page_addresses WHERE site_id = ?1').bind(id),
      db.prepare('DELETE FROM short_links WHERE site_id = ?1').bind(id),
      // Sign-ups to its news (#279) before the answers they point at.
      db.prepare('DELETE FROM news_signups WHERE site_id = ?1').bind(id),
      db.prepare('DELETE FROM form_answers WHERE site_id = ?1').bind(id),
      // Where its events went, the sends before the addresses they name.
      db.prepare('DELETE FROM event_sends WHERE site_id = ?1').bind(id),
      db.prepare('DELETE FROM event_addresses WHERE site_id = ?1').bind(id),
      // Its tools, who changed them, and a stop the team set for it alone.
      db.prepare('DELETE FROM page_tools WHERE site_id = ?1').bind(id),
      db.prepare('DELETE FROM page_tool_changes WHERE site_id = ?1').bind(id),
      db.prepare('DELETE FROM page_tool_wishes WHERE site_id = ?1').bind(id),
      db.prepare('DELETE FROM page_tool_tests WHERE site_id = ?1').bind(id),
      db
        .prepare(`DELETE FROM page_tool_stops WHERE what = 'site:' || ?1`)
        .bind(id),
      // Its email tools went when it was deleted (siteStore.deleteSite).
      db.prepare('DELETE FROM email_tool_sends WHERE site_id = ?1').bind(id),
      db.prepare('DELETE FROM email_tools WHERE site_id = ?1').bind(id),
      db.prepare('DELETE FROM versions WHERE site_id = ?1').bind(id),
      db.prepare('DELETE FROM files WHERE site_id = ?1').bind(id),
      db.prepare('DELETE FROM site_fonts WHERE site_id = ?1').bind(id),
      db.prepare('DELETE FROM uploads WHERE site_id = ?1').bind(id),
      db.prepare('DELETE FROM reports WHERE site_id = ?1').bind(id),
      db.prepare('DELETE FROM agent_changes WHERE site_id = ?1').bind(id),
      db.prepare('DELETE FROM draft_saves WHERE site_id = ?1').bind(id),
      // Which summary emails went, and who turned them off.
      db.prepare('DELETE FROM summary_runs WHERE site_id = ?1').bind(id),
      db.prepare('DELETE FROM summary_stops WHERE site_id = ?1').bind(id),
      db.prepare('DELETE FROM discarded_drafts WHERE site_id = ?1').bind(id),
      db.prepare('DELETE FROM showcase_links WHERE site_id = ?1').bind(id),
      db.prepare('DELETE FROM preview_links WHERE site_id = ?1').bind(id),
      db.prepare('DELETE FROM booking_feeds WHERE site_id = ?1').bind(id),
      db.prepare('DELETE FROM agent_uploads WHERE site_id = ?1').bind(id),
      db.prepare('DELETE FROM video_covers WHERE site_id = ?1').bind(id),
      db.prepare('DELETE FROM kept_pictures WHERE site_id = ?1').bind(id),
      db.prepare('DELETE FROM handles WHERE site_id = ?1').bind(id),
      db
        .prepare(
          `UPDATE sites SET purged_at = ?2, live_version = NULL,
           theme = '{}', legal = '{}', preview_token = NULL,
           search_console_code = NULL,
           updated_at = ?2 WHERE id = ?1`
        )
        .bind(id, now.toISOString()),
    ]);
  }
  return sites.length;
}

/**
 * Deletes the Buildbase workspace of a site whose content was removed for
 * good, with `remove`, the visiting creator's own call. When Buildbase
 * refuses (they aren't an admin) or doesn't answer, everything stays as it
 * is and the next admin visit tries again. Returns whether it went.
 */
export async function removePurgedWorkspace(
  db: D1Database,
  workspaceId: string,
  remove: (workspaceId: string) => Promise<unknown>
): Promise<boolean> {
  if (!(await siteStore(db, { workspaceId }).purged())) return false;
  try {
    await remove(workspaceId);
    return true;
  } catch (error) {
    // A warning: any member who isn't an admin gets this on every visit, and
    // an error would send the team mail each time.
    console.warn(
      JSON.stringify({
        message: 'Could not delete the workspace of a removed site',
        workspaceId,
        error: error instanceof Error ? error.message : 'unknown',
      })
    );
    return false;
  }
}
