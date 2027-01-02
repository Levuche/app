---
name: app-data
description: The app's data layer - D1 tables and migrations 0001-0118, siteStore and the workspace-scoping rule, publish/rollback/offline/delete as data, handles and reserved names, picture uploads into R2 and the sweep, the terms archive (R2 TERMS_ARCHIVE), reports and pauses (moderation), staff, D1 tests, and how to change a table or restore data. Use before writing a query, adding a column or migration, touching uploads, recording a text someone agrees to, or changing reports and moderation.
---

# App data: D1, R2, moderation

Doc: `docs/DATABASE.md` (keep its table list current). D1 `levuche-app`
(production) and `levuche-app-dev` (dev and every preview), binding `DB`.
Only Buildbase ids are stored (workspace, user); never names, emails or
payment details.

## Tables

| Migration                     | Adds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0001_sites_pages_versions`   | `sites` (status unpublished/live/offline/paused/deleted, `live_version`, `theme`, `draft_changed_at`), `handles` (site/held/reserved), `pages`, `blocks`, `layouts`, `versions` (`snapshot` JSON), triggers that bump `draft_changed_at`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `0002_block_order`            | `blocks.position`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `0003_preview_link`           | `sites.preview_token`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `0004_reports_and_pauses`     | `reports`, `moderation_log` (append-only)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `0005_files`                  | `files`, `uploads` (token hash, expiry)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `0006_sharing_and_search`     | `pages.share_title`, `pages.share_description` (draft), `sites.tag_links` (draft), `sites.hide_from_search` (applies at once)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `0007_legal_links`            | `sites.legal` (JSON, the creator's policy links by kind; part of the draft and the snapshot).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `0008_delete_site`            | `sites.deleted_at`, `status_before_delete`, `purged_at` (#26: deleted, restorable for 30 days, then emptied).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `0009_policies`               | `policies` (kind, position, `removed_at`), `policy_versions` (draft or published, number, title, slug, body, note; a trigger freezes published rows), `version_policies` (a page version's pins).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `0010_short_links`            | `short_links` (#30: `name` unique per site, `target` https only, `source`/`medium`/`campaign` tags, `clicks`). Not versioned: works at once while live.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `0011_report_alerts`          | `report_alerts` (site, UTC day): the team was emailed about that reported site that day; cleared after a week (docs/SITES.md).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `0012_agent_revocations`      | `agent_revocations` (user id, agent client id, reason, `revoked_at`): an AI agent a creator disconnected; tokens minted before then are refused (docs/AGENTS.md). Buildbase ids only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `0013_agent_changes`          | `agent_changes` (site, page, section and its type, `added`/`changed`/`removed`/`reordered`, agent client id, user id, `changed_at`): what AI agents changed in a draft, listed on Publish since the live version (`siteStore.recordAgentChange`, `agentChanges`). Purged with the site.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `0015_agent_page_changes`     | `agent_changes` made again with four more kinds: `design` (the site's design; `page_id` is home's), `layout` (a page's frame) and `sharing` (home's sharing words or link tagging), from the design tools, and `policy` (links to the creator's own policy pages, from `set_policy_link`). SQLite can't widen a CHECK in place, so the table is rebuilt and its rows copied.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `0014_agent_uploads`          | `agent_uploads` (site, request key, file id, user id, `created_at`): the picture `upload_picture` kept for that key, so a retry answers with it; a swept picture drops out through the join. Purged with the site.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `0016_agent_requests`         | `agent_requests` (128-bit hex id, user, agent client, workspace, tool, group `live`/`manage`/`delete`/`team`/`billing`, checked `args` JSON, server-written `summary`, `basis` JSON, request key unique per user and agent, `ask`/`allow`, status, `outcome`, 24 h `expires_at`): what an agent asked for beyond the draft, waiting for the creator's Confirm or run at once; one table is the record of what agents did. `agent_settings` (user, group, mode): no row means ask; `billing` has no row. Store: `src/lib/agent/requests.ts` (only the creator's own rows come back; `claim` moves pending to running once; at most `MAX_WAITING` per agent; a disconnect cancels; rows go after 30 days in `purgeOldSites`).                                                                                                                                                                                                                                         |
| `0017_selling`                | #186. Insert-only (triggers abort UPDATE and DELETE): `consents` (site, user, kind `seller-terms`, doc slug, version, sha256 `text_hash`, `accepted_at`, 2-letter country or NULL, `via` CHECK `dashboard`), `sale_confirmations` (a Put on sale press: block, item, variant, price, amount in minor units, lower-case currency, type, `fee_rule_hash`, `terms_version`, user), `buyer_consents` (order, site, block, item, kind, wording version; UNIQUE(order, kind); no email, name, address or IP), `selling_switches` (log: `ops_flags.selling` or `sites.selling_allowed`, value, actor, at). Pins: `version_sales` (site, version, confirmation; cascades with versions). Switches: `sites.selling_allowed` (0/1, the pilot), `sites.seller_ref`, `sites.selling_holder`, `ops_flags` (only `selling`, the kill switch, seeded 0). Store: `siteStore(...).selling` (`src/lib/selling/records.ts`, reads and inserts only) and `src/lib/selling/switches.ts`. |
| `0018_terms_fee_versions`     | #198. `consents` gains `fee_rule_hash` (sha256 hex or NULL) and `fee_rule` (Buildbase's fee rule as `feeRuleText` writes it, JSON ≤ 2000 chars, or NULL): the fee shown when the creator agreed, kept so the Home card can show "before" nets. Still insert-only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `0019_video_covers`           | #262. `video_covers` (site → `sites` ON DELETE CASCADE, YouTube `video_id` 1–64 chars, `file_id`, `created_at`; key site and video): the copy of YouTube's cover that `videoCovers` (`src/lib/video-covers.ts`) kept with `keepPicture` at publish, reused by the next publish. Read JOINed with `files`, so a swept copy drops out and is made again. `purgeDeletedSites` deletes its rows.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `0021_site_fonts`             | C11. `site_fonts` (site → `sites` ON DELETE CASCADE, `format` woff2/woff/truetype/opentype, `bytes` 1–2 MB, `uploaded_by`, `created_at`): a font a creator uploaded, kept in R2 at `fonts/<id>` by `keepFont` and served at `/fonts/<id>.<ending>`. Counts toward the site's storage; `sweepFiles` removes ones no theme or version names after an hour; `purgeDeletedSites` deletes rows and keys.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `0022_billing_events`         | #282. `billing_events` (Buildbase `evt_` id as key, event name, `event_at`, workspace, site, add-on `feature`, `offer_slug`, `reason`, `outcome` CHECKed to `OUTCOMES` in `src/lib/billing-events.ts`; insert-only by trigger) and `sites.billing_hold`/`billing_hold_at` (Buildbase's reason a page was taken offline for its payment; cleared by `setOffline`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `0023_sharing_look`           | C17. `sites.share_picture`, `bar_color`, `site_icon` (draft; NULL = as before). `readDraft` puts them in `settings` only when set; `sharingLook`/`setSharingLook` (bumps `draft_changed_at` only on change); the sweep keeps their files.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `0024_page_stats_daily`       | #460. `page_stats_daily` (site, UTC day, kind, dim, value, count; PK on all but count; index on day, kind, dim): the nightly rollup of Analytics Engine (`src/lib/page-stats-rollup.ts`), top 50 values plus `(other)`, kept 25 months; written 16 rows to an INSERT and 100 INSERTs to a batch, duplicates of a key dropped first (an upsert can't touch a row twice in one statement), so a busy night stays far under a Worker's 1,000 D1 queries; `purgeDeletedSites` deletes a site's rows (sites aren't deleted, so the FK cascade never fires).                                                                                                                                                                                                                                                                                                                                                                                                              |
| `0025_draft_saves`            | #437. `draft_saves` (site, `what`, user, `person`/`agent`, saved_at; PK site+what): who last saved each part of the draft, for named refusals and the Publish note (`src/lib/draft-saves.ts`). `purgeDeletedSites` deletes a site's rows.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `0026_showcases`              | #565. `sites.showcase_for` ('instagram:<handle>' or NULL), `showcase_by` (staff user id), `showcase_ends_at` (30 days); `showcase_links` (token SHA-256 as key, site → `sites` ON DELETE CASCADE, `made_by`, `made_at`, `ends_at`, 24 h then, 15 days since 0039). Store: `src/lib/showcase-store.ts` (staff-only writes, across workspaces; `showcaseByToken` is the one public read). `siteStore.publish` and `setPreview` refuse a showcase in SQL; `purgeDeletedSites` deletes its links.                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `0027_site_domains`           | #591. `site_domains`: one own domain per page (`site_id` PK → `sites` ON DELETE CASCADE, `hostname` UNIQUE lowercase, `verify_code` for the TXT record, `verified_at`, `cloudflare_id`, `hostname_status`, `ssl_status`, `problem`, `checked_at`, `live_at`, `paid_until`). Store: `src/lib/domain-store.ts` (dashboard by checked site id; `byHostname` for the sites Worker). `paid_until` is copied from Buildbase's held `domain` rows whenever the Domain page loads, and cut to now by `addon.revoked` (`lapseDomain`, batched with the log row). Also rebuilds `billing_events` (copy, drop, rename; same indexes and triggers) to allow outcome `domain-lapsed`: SQLite can't change a CHECK in place.                                                                                                                                                                                                                                                      |
| `0028_showcase_claims`        | #566, #569. `sites.showcase_removed_at` (the creator removed it: never a showcase for that account again); `showcase_claims` (id, site → `sites` ON DELETE CASCADE, `user_id`, `workspace_id` the claimer's new one, `from_workspace_id` the team's, status paying/claimed/lost, `created_at`, `done_at`). `finishClaim` moves the site with one guarded UPDATE of `workspace_id` (Buildbase can't transfer a workspace); a claim that loses the race is 'lost' and is refunded by hand.                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `0029_page_badge`             | #8. `sites.show_badge` (1 default, applies at once, not in the draft; `setShowBadge(siteId, on, seen)`); `billing_events` rebuilt with outcome `badge-back` (SQLite can't alter a CHECK: copy, drop, rename, recreate indexes and insert-only triggers).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `0030_showcase_claim_history` | `showcase_claims.made_for` and `made_by`, copied from the site by `startClaim`'s INSERT … SELECT, since a claim clears the site's showcase columns. `showcaseList` reads them for the team's table.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `0031_domain_reminders`       | #590. `site_domains.reminded` ('30', '7' or 'ended') and `reminded_for` (the `paid_until` it was about): the own-domain reminder emails go once per step per paid year (`src/lib/domain-reminders.ts`, sites Worker nightly job).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `0032_inspired_by`            | #8. `sites.inspired_by` (source site id, no foreign key) and a partial index: the live page a new page came from through its badge. `setInspiredBy(siteId, sourceId)` sets it once, never to itself; `inspiredCount(siteId)` counts non-deleted pages, only for the source's own workspace. Shown as a number only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `0033_site_referral`          | Affiliate program. `sites.referral_code` (upper case) and `referral_clicked_at` (ISO): the affiliate code the creator's browser kept (Buildbase `getReferral`) when they made the page, sent by Make a page as hidden `ref`/`refAt` and checked by `referralFrom` (src/lib/affiliate-referral.ts). `setReferral` sets it once, own workspace only. Buildbase pays affiliates, not this column: it keeps early referrals until add-on purchases carry them. Never shown in the app.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `0034_showcase_claim_hold`    | `showcase_claims.held_until`: one claimer at a time. `startClaim` inserts only while nobody else's paying claim is held, `renewHold` extends your own, `heldByOther` tells the claim screen.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `0036_showcase_permanent`     | Owner, 9 Dec 2026. `sites.showcase_permanent` (0/1): a showcase kept as an example on levuche.com/showcases. `setShowcasePermanent` turns it on (links still working get `FOREVER`, 9999-12-31, as do new ones, so every "still working" check stays one string comparison) or off (since 0041: its links are deleted at once, as they may be on a public page). Reads check `(showcase_permanent = 1 OR showcase_ends_at > now)`; `startClaim`, `finishClaim` and `removeShowcase` refuse a permanent one. `showcase-copy.ts` copies one into a new page, pictures and fonts kept again under the new site (a borrowed file id would be swept with its old site).                                                                                                                                                                                                                                                                                                  |
| `0037_style_presets`          | Owner, 9 Dec 2026 (#730). `style_presets` (one page's named looks: `block_type`, `props` = the section's Style-tab settings) and `style_preset_sections` (block → preset, one each; cascades from both). Editor-only: picking or changing a preset writes the look into each section's own `props` (`style-presets.ts`), so publishing, versions and the sites Worker never read these tables. `stylePresetStore` (`style-preset-store.ts`) is workspace-scoped; `update` rewrites following blocks in one batch, keeping each block's own values.                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `0038_showcase_takedowns`     | Owner, 9 Dec 2026. `showcase_takedowns` (who removed a showcase: `by_team`, `user_id`, time, site, account, `ends_before`, undo hash and time, how it was cleared) and the append-only `showcase_takedown_log`. `sites.showcase_removed_at` stays the flag reads check; `bringBack` (`showcase-takedowns.ts`) clears both in one guarded batch. No foreign key on `site_id`, so a takedown protects its account even if the site row goes; `makeShowcase` checks both. Old removals backfilled as not the team's.                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `0039_showcase_link_token`    | Owner, 10 Dec 2026. `showcase_links.token`: the share token itself, so `/staff/showcases` and `share_showcase_link` show the working link again instead of making one each time (`currentShowcaseLink`, `showcaseList`'s `link`). Visits still match `token_hash`. Older rows have no token and can't be shown. Every Levuche team member can read them. Links then ended after 15 days; since 0041 they don't end.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `0040_leads`                  | Owner's lead dashboard plan, 10 Dec 2026, phase 1. `leads` (14 statuses in a CHECK, a reason required by a table CHECK for rejected, on_hold and do_not_contact), `lead_accounts` (UNIQUE `(platform, handle)`: the duplicate guard, handles normalized by `src/lib/leads.ts`), `lead_events` (append-only by trigger; a delete is refused while its lead exists, so a creator's data can still be deleted lead first) and `research_batches`. Store: `src/lib/lead-store.ts` (Levuche team only, not workspace-scoped; every write adds one `lead_events` row; `listLeads` filters and pages in SQL; `overWriteLimit` stops one person at 60 writes a minute). Every status move also posts to the team's Slack with `tellTeamLeadMoved` (`src/lib/team-slack.ts`, secret `TEAM_SLACK_WEBHOOK_URL`, unset posts nothing): today `setStatus`, `linkSite` and `syncLeadShowcases`; a new place that moves a lead's status calls it too.                              |
| `0041_showcase_no_end`        | Owner, 10 Dec 2026. Showcases and their share links don't end: every end is `FOREVER` (`makeShowcase`, `shareShowcase`, `setShowcasePermanent`, restores), so the `ends_at > now` checks stay as they were and removal still ends a showcase by setting its end to now. Links still working got `FOREVER`; showcases not removed or claimed got `FOREVER` too (one past its 30 days opens at no link until a new one). `sites.showcase_made_at` (filled from the old end less 30 days) sorts the team's table. One working link per showcase: `shareShowcase` deletes the older ones in the same batch; `turnOffShowcaseLinks` deletes them with no new one (team only, `/staff/showcases` Turn off links).                                                                                                                                                                                                                                                         |
| `0042_lead_showcases`         | Leads phase 2 (numbered after dev's `0041_showcase_no_end`). `leads` gains `showcase_tested_at`, `showcase_tested_by`, `showcase_test_notes`; `lead_events` is copied into a new table (SQLite can't change a CHECK: triggers dropped first, rows copied, indexes and both triggers made again) to add the types `site_linked`, `site_unlinked`, `showcase_made`, `showcase_tested`, `share_link_made` and `via = 'system'`. The showcase, its links and its claim stay in `sites`, `showcase_links` and `showcase_claims`: `src/lib/lead-pages.ts` reads them through `leads.site_id`, so nothing is kept twice. `syncLeadShowcases` sets claimed (a `claimed` claim on the page, never over do_not_contact) and expired (showcase ended unclaimed while showcase_ready, messaged or replied) as user `system`. `showcase_for` now holds any lead platform (`platform:handle` as `lead_accounts` normalizes it).                                                   |
| `0043_agent_request_routing`  | #786. `agent_requests` copied into a new table (SQLite can't change a CHECK) to add the `selling` group and `waiting_on` (`you`, `owner`, `owner_or_admin`, default `you`), `waiting_outside` (`stripe`, `buildbase` or NULL), `agent_name` (≤80) and `decided_by` (filled from `user_id` for decided rows); indexes made again plus `agent_requests_by_page` for a page's waiting requests. `consents` and `sale_confirmations` gain `request_id` (32 hex or NULL) and `agent_name` (≤80 or NULL) with ADD COLUMN, so their insert-only triggers stay.                                                                                                                                                                                                                                                                                                                                                                                                             |
| `0044_background_clips`       | app#999. `files` and `uploads` copied into new tables (SQLite can't change a CHECK) to add `video/mp4` and `video/webm`: clips for a video background are kept beside the pictures, so storage, `keptFiles`, `sweepFiles` and `purgeDeletedSites` count them. No table refers to either.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `0045_discarded_drafts`       | app#1061. `discarded_drafts` (site as key → `sites` ON DELETE CASCADE, `snapshot` JSON in a version's shape, `discarded_by`, `discarded_at`, `draft_changed_at`): the draft as it was when Discard changes put it back to the live version, one per site. It counts only while `sites.draft_changed_at` still equals its `draft_changed_at` and that is the live version's `published_at`; `sweepFiles` deletes the rest and keeps a counted one's pictures and fonts; `purgeDeletedSites` deletes its row. `agent_changes` gains `discarded_at` (NULL, or the discard that put the change back): `agentChanges` leaves those out.                                                                                                                                                                                                                                                                                                                                  |
| `0046_discarded_live`         | app#1062. `discarded_drafts.live_version` (NULL in rows from before: a discard of every change), the version that was live at the discard. A kept draft counts only while that version is still live and `sites.draft_changed_at` equals the row's `draft_changed_at` (`KEPT_FITS` in `db.ts`), so a discard of one part, which leaves the draft changed, can be put back too, and a rollback or a publish ends it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `0047_link_card_refresh`      | #5. `link_card_reads` (block PK, site, href, `state` JSON per field: what the page last gave and what the card held from it, `read_at`, `misses`; both FKs cascade, `purgeDeletedSites` deletes it first) for the sites Worker's weekly-a-card link-card refresh (`src/lib/link-card-refresh.ts`, draft only); and `draft_saves` made again so `via` takes 'refresh' (user 'levuche'). SQLite can't change a CHECK: copy into `_new`, drop, rename, index again.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `0048_discarded_by_agent`     | app#1083. `discarded_drafts.agent_client` (NULL for a person's discard): the client id of the AI agent that discarded for `discarded_by`. `discardDraft`'s fifth argument writes it, `discarded()` answers it as `agent`, and Publish then says an AI agent discarded.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `0049_affiliate_badge`        | `affiliate_codes` (Buildbase user id PK, `code` or NULL, `read_at`): the person's own active Levuche affiliate code, read on the server with their session (`src/lib/my-affiliate.ts`, `keepCode`/`keptCode` in `src/lib/affiliate-codes.ts`), never from the browser. `sites.badge_ref`: the workspace owner's code for the live badge and Made with Levuche (`setBadgeRefs` on their own workspaces, `takeBadgeRef` on a new page, `finishClaim` on a claim; never a showcase). Both CHECK 3–32 of `A-Z0-9_-`. The sites Worker reads `badge_ref` with the site and puts it in the ETag and cache key.                                                                                                                                                                                                                                                                                                                                                            |
| `0054_agent_footer_changes`   | app#1171. `agent_changes` made again (as in 0015, keeping `discarded_at` from 0045) with one more kind, `footer`: the site's own footer, from `set_footer` (`page_id` is home's). It was noted as `policy`, so Publish called it Policy links and a discard of the Footer part left the line standing. `agentPart` maps it to `PART.footer()`, and `agentChangesOf` sets it aside when the footer is discarded. Rows noted as `policy` before stay as they are.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `0035_sale_card_price_mode`   | #357. `sale_confirmations` gains `price_mode` (`fixed` default, or `pwyw`), `minimum`, `suggested` and `maximum` (minor units ≥ 0, NULL for a fixed price or none): how a Put on sale press's price is paid. For pay what you want `amount` is the minimum too. Numbered after dev's `0034_showcase_claim_hold`. `CONFIRMATION`, `recordSaleConfirmation` and `pinnedSales` read and write them; `versionSales` (sites) reads them. A free press (#365, Free download) is kept as `fixed` with `amount` 0, since the CHECK takes fixed or pwyw and the table is insert-only (no migration): `storedMode` writes it, `modeOf` (`src/lib/selling/current.ts`) reads fixed at 0 back as free, and nothing else is ever sold at 0.                                                                                                                                                                                                                                      |
| `0055_selling_events`         | #351. `selling_events` (Buildbase `evt_` id as key, `event` CHECKed to `SELLING_EVENTS` in `src/lib/selling-events.ts`, `event_at` Buildbase's time, `site_id` no FK, `order_id`, `payout_id`, `seller_id`, `state` one lower-case word, `outcome` `recorded`/`no-site`; insert-only by trigger). Never the buyer. Purge keeps it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `0056_tip_messages`           | #361. `tip_messages` (order id PK, 24 hex; site → `sites`; message 1–300 characters; `created_at`; index by site): a fan's private message with a tip, written by `/buy` only after Buildbase answers the checkout. No email, name or IP. Shown only beside paid orders. Deleted with the site (`delete-site.ts`). No agent reads it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `0058_kept_pictures`          | `kept_pictures` (site → `sites` ON DELETE CASCADE, `source` address 9–2048 chars, `file_id`, `created_at`; key site and source; index site and file): the copy of a picture from another site that `keepOutsidePictures` (`src/lib/kept-pictures.ts`) kept with `keepPicture` at publish, reused by the next publish, as `video_covers` is. Read JOINed with `files`, so a swept copy drops out and is made again. `keptSources` maps each copy back to its address for `sinceLive` (Discard changes). `purgeDeletedSites` deletes its rows.                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `0057_version_ui`             | app#1177. `versions.ui_version`: the @levuche/ui a version went out with (`UI_VERSION`, `src/lib/ui-version.ts`), written by `publish` and `republish`; NULL before. See the app-sites skill, Sample page drawings.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `0059_font_details`           | app#1146. `site_fonts` gains `family`, `weight_from`, `weight_to`, `italic`, `axes` and `scripts` (JSON), read from the file by `src/lib/font-meta.ts` in `keepFont`, and `licence_by`/`licence_at`: who ticked "I may use this font on a web page" (empty for a showcase copy). Older rows have none. `keepFont` refuses a font whose `fsType` forbids embedding (`restricted`) or whose tables can't be read (`broken`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `0060_font_uploads`           | app#1144, app#1147. `font_uploads`: one row per font upload, with the hash of the app's own one-time address (`token_hash`, empty once used), `status` (`waiting`, `checking`, `done`, `refused`), `bytes` (at most 10 MB), the creator's `name`/`weight`/`italic`, `licence_by`, and once done `font_id`, `face` and `found` (JSON), or `reason`. `startFontUpload` counts a site's rows in the last hour against `FONT_UPLOADS_PER_HOUR`; `storageUsed` counts waiting and checking ones; `sweepFiles` clears rows over a day old and their `font-uploads/<id>` files. `keepFont` also refuses a 21st family (`too-many-families`).                                                                                                                                                                                                                                                                                                                               |
| `0061_preview_links`          | `preview_links` (code 32 chars, site → `sites` ON DELETE CASCADE, the workspace that made it, `version` NULL for the draft, `made_by`, `made_at`, `ends_at`); `sites.preview_token_ends_at`, set to 7 days after the migration for a token already on. A link works only while `ends_at` is ahead and the site is still in its workspace, not paused, deleted or a showcase (`previewByCode`). A token with no end no longer opens `/draft`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `0066_shipped_products`       | `sale_confirmations.choices` (`variant:price:amount`, comma-joined and sorted; null unless the item ships; insert-only like the rest of the row) and `policies.topic` (`shipping` or null, one live per site by `policies_one_per_topic`): the Shipping and returns policy is kind `other` in the table and kind `shipping` in code (`POLICY_KIND`, `src/lib/policy-store.ts`), so read a policy's kind through the store, never `policies.kind`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `0062_sale_card_minutes`      | #369. `sale_confirmations.minutes`: how long one booking of a call lasts, as its Put on sale press confirmed it; NULL for anything not booked by time and every press before it. Part of `CARD_KEYS`, so a new length makes the press stale.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `0063_booking_feeds`          | #372. `booking_feeds` (code PK 32 chars, site → `sites` ON DELETE CASCADE, the workspace that made it, `made_by`, `made_at`, `ended_at`; one open per site by a partial unique index): the private address a creator's calendar app reads bookings from (`src/lib/selling/booking-feed.ts`). No booking is kept.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `0065_buyer_emails`           | #279. `buyer_emails` (site, `sent_by`, `seller_name`, subject 1–120, body 1–5000, `item_id` NULL for all, status queued/sending/sent/cancelled/stopped, `send_after`), `buyer_email_recipients` (id = 32-hex stop code, email, site, order, `yes_at`, status waiting/sent/skipped/failed, `tries`, `email_key`; UNIQUE(email, order)), `buyer_email_stops` (PK site + `email_key`). `email_key` is `emailKeyOf(site, address)`, a sha256; never an address. Store: `src/lib/selling/buyer-email-store.ts`. Limits are checked inside `queue`'s INSERT. `purgeDeletedSites` deletes all three.                                                                                                                                                                                                                                                                                                                                                                       |
| `0067_owner_programs`         | app#1018. `owner_programs` (Buildbase program id 24 hex, site → `sites` ON DELETE CASCADE, `seen_at`): which page a page owner's own affiliate program is for, written only from Buildbase's list for the page's workspace (`keepOwnerPrograms`); read as `pagesOfPrograms`, live pages only. (0064 is unused; services start at 0080.)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `0068_fan_agreements`         | app#1018. `fan_agreements` (`user_id`, `program_id`, doc slug, version, `text_hash`, country, `accepted_at`; insert-only): a fan's yes to the fans' terms before joining a page owner's program. Written only by `fanAgreements` in `src/lib/selling/affiliate-terms.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `0073_lookup_indexes`         | Indexes only: `policy_versions_by_policy` (policy, status, number), `handles_held` (partial, held ones) and `reports_by_site`. 0009's two on `policy_versions` are partial, so `policy_id = ?` alone could use neither and every screen read every creator's versions. After adding a query, run `EXPLAIN QUERY PLAN` on it: a `SCAN` of a table that grows with creators needs an index (`policy-store.test.ts` shows how to test it). On a screen, read the policy list with `sitePolicies` (`src/lib/sites.ts`), once per request for the shell and the screen.                                                                                                                                                                                                                                                                                                                                                                                                  |
| `0080_services`               | #348. `sale_confirmations` gains `service` (JSON text of 2 to 20000 characters, or NULL for anything but a service): the packages, deposit, delivery time and questions a Put on sale press showed (`serviceText`, `src/lib/selling/services.ts`). No buyer's details.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `0081_service_orders`         | #395. `service_orders` (Buildbase order id PK, 24 hex; site → `sites`; section, title, package, `delivery_days` 1–60, `order_token`) and `order_answers` (order → `service_orders` ON DELETE CASCADE, position 0–4, question key and words, answer 1–2000 characters): what a buyer of custom work answered on `/buy`. No name or email. Written together by `serviceOrderStore.start` after the checkout answers. Deleted with the site. No agent reads them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `0082_service_progress`       | #395. `service_orders` gains how the work is going: `paid_at`, `due_at` (paid plus whole days), `started_at`, `start_note`, `delivered_at`, `delivery_note`, `delivery_link` (https), `file_id`/`file_name`/`file_type`/`file_bytes` (bytes in R2 at `serviceFileKey`, deleted with the site), `file_replaced_at`, `declined_at`, `decline_note`, `refunded_at`. Notes are 1–500 characters.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `0083_service_mails`          | #395. `service_mails` (order → `service_orders` ON DELETE CASCADE, `kind` CHECKed to new, due, late (creator), requested, ready, rest, declined (buyer); `sent_at`; key both): each email about an order of custom work once, noted after Buildbase took it (`noteMail`). No address.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `0084_owner_program_page`     | app#1018. `owner_programs.is_open` (0 or 1, 0 for rows from before): anyone could join the program when Buildbase last listed it. `keepOwnerPrograms` sets it from the whole list (one no longer listed closes), each time Selling > Affiliates opens; `findSite` reads it as `hasProgram`, `openProgramsOf` gives the ids.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `0090_page_addresses`         | #22. `page_addresses` (site and path as key, `page_id` with no foreign key): every address a page went out at, upserted by `publish` for sites with several pages. `movedPage` (`src/lib/page-store.ts`) finds where that page is in the version being served; the sites Worker asks only when no page or policy is at the address, and answers 301. (0084 to 0089 are left for work already open.)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `0091_buyer_access`           | #381. `buyer_access` (`hash` key, `kind` CHECKed to link, out, sent; site → `sites` ON DELETE CASCADE; `expires_at`): keyed hashes of links used, cookies signed out of and links emailed this hour (`src/lib/selling/buyer-access.ts`). Never an email. The nightly job deletes ended rows (`clearBuyerAccess`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `0093_answers_keep_days`      | #663. `sites.answers_keep_days` (CHECKed to 30, 90, 180, 365, 730; NULL, the default, keeps answers until someone deletes them), with a partial index for the nightly job, which deletes older `form_answers` (`clearOldAnswers`, `src/lib/answers-keep.ts`). Not part of the draft: it applies at once.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `0094_selling_groundwork`     | `sites.first_order_at` (set once by `noteFirstOrder`, `src/lib/selling/first-order.ts`, on `order.paid` and a free claim's answer; a deleted site comes back offline with `close_reason` 'owner_deleted'), `close_reason`, `seller_country_asked` and `_at` (no writer yet); `site_sellers` (seller id PK, site, `from_at`, `to_at` NULL while it sells there; one open row a site, a trigger aborts DELETE); unique `seller_ref`; `sale_confirmations` by item.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `0100_order_origins`          | `order_origins`, one insert-only row an order (a selling table, no foreign key): page, section, version, press, language, seller, policies and buying terms by hash. Written by the buy page alone, `recordOrderOrigin` (`src/lib/selling/order-origins.ts`): whole or not at all, and a failure never stops the sale. 0095 to 0099 are left for work already open.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `0101_search_console_code`    | #1620. `sites.search_console_code` (NULL, or 20 to 100 of A-Z a-z 0-9 _ -, by CHECK): Google Search Console's code, on the live Home at once (`setSearchConsoleCode`, refused on a showcase; `searchConsoleCode()` in `src/lib/search-console.ts` reads it out of the pasted tag). `purgeDeletedSites` clears it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `0102_search_engines_told`    | #1620. `sites.search_told` (`host#version`, `host#off` once gone, NULL never): what search engines were last told, written only by the sites Worker's 15-minute run (`sites/src/search-engines.ts`). Set it to NULL to have a site told again.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `0103_showcase_removed_link`  | `showcase_takedowns.link_hash`: SHA-256 of the share link a showcase was removed from (NULL before it), so that link can say so and bring the page back (`removedShowcaseAtLink`, `bringBackFromLink` in `showcase-takedowns.ts`). Not unique: a link can be removed, brought back and removed again.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `0104_news_and_reminders`     | #279. `news_signups` (site, `answer_id` → `form_answers` ON DELETE CASCADE, `email_key`, seller name, words version, `asked_at`, `confirmed_at`; the id is the confirm link's code): only a confirmed one gets a creator's news, its address read from the answer. `buyer_emails.audience`, `buyer_email_recipients.person` (`order` or `signup`). `checkout_reminders` (a selling table: order, stop code, site, hash, status, tries): the one reminder a buyer ticked for (`buyer_consents` kind `checkout-reminder`).                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `0105_cancellations`          | `cancellations` (`src/lib/cancel-store.ts`): something bought from Levuche that its creator cancelled within 14 days of paying. One row per purchase (`UNIQUE (workspace_id, grant_id)`), written by `askCancel`, settled by Buildbase's `addon.revoked` (`settleRefunded` in the webhook's batch) or by the team (`closeCancellation`). Buildbase ids only: no name, email or amount. No foreign key, and kept by the purge: a payment's record.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `0107_memberships`            | #346. `sale_confirmations` gains `membership` (JSON text of 2 to 20000 characters, or NULL for anything but a membership): the tiers, monthly and yearly prices, perks and free trial a Put on sale press showed (`membershipText`, `src/lib/selling/memberships.ts`). No buyer's details.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `0108_member_notices`         | #385. `member_notices` (a selling table: id, `kind`, `about`, `made_at`, `tries`, `done_at`): what a membership's events still have to do, written before it's done. Ids and one word only; read and written by `src/lib/selling/member-notices.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `0111_buyer_erasures`         | #1572. `buyer_erasures` (a selling table: `<run>-<part>`, `orders`, `heard_by` event or list, `done_at`): parts of Buildbase's erasures whose orders were forgotten here. Written last by `eraseOrders`; no order id or buyer in it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `0106_discount_codes`         | `sites.codes_until`: until when the page has a discount code that works (#263), null for none, written by `keepCodesUntil` from Selling > Discount codes; `/buy` asks for a code by it. The codes are Buildbase's.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `0115_email_tools`            | #1936. `email_tools` (one of each tool a page: the key sealed by `email-tool-keys.ts` with the row's and page's id, `key_end`, the list, `stopped_for` key, access or list) and `email_tool_sends` (a sign-up by its `form_answers` id, never the email; `email_key`, the hash of `news_signups`, while it may go; `leased_until` apart from `next_at`). Store `src/lib/email-tools.ts`. `deleteSite` deletes both at once, before the purge, and `finishClaim` when a showcase changes hands, as a key opens someone's account elsewhere: do the same for any new kept key.                                                                                                                                                                                                                                                                                                                                                                                        |
| `0116_courses`                | Courses. `courses`, `course_items`, `course_item_versions` and `course_releases` (frozen by triggers), `course_runs`, `course_offers`, `course_prices`, `course_certificates`, `course_media`, `course_media_tracks`, `course_media_uses`. Stores in `src/lib/courses/` only; details in `docs/COURSES.md`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `0117_course_selling`         | `sale_confirmations.course` (JSON text or NULL, not written yet). `ops_flags` and `selling_switches` made again so a new switch needs no migration: `ops_flags.courses`, off.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `0118_course_files`           | `course_media.unused_since` (`noteUnused`, nightly) and `course_limits` (a page's own video and file limits; NULL is everybody's, `PAGE_LIMITS`). Learners' `0002_video_use_warnings`: each warning sent, once a month.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

Conventions: TEXT ids, ISO timestamps
(`strftime('%Y-%m-%dT%H:%M:%fZ','now')`), JSON columns with
`CHECK (json_valid(...))`, a comment on each column.

## Rules for queries (`src/lib/db.ts`)

- **Every query goes through `siteStore(db, { workspaceId })`**, which sees
  only that workspace's rows. Never query a table by id alone elsewhere.
  Exceptions: `takenHandles`, `draftByPreviewToken`, `src/lib/moderation.ts`,
  `src/lib/agent/revocations.ts` and `src/lib/affiliate-codes.ts` (not
  site data, Buildbase ids only),
  `src/lib/billing-events.ts` and `src/lib/billing-email.ts` (a signed
  Buildbase event names the workspace; they find the site by
  `workspace_id`, and the email's read checks `id` and `workspace_id`),
  and the sites Worker's `shortLinkFor`/`countClick` (only for a site it
  found live).
- Publish copies the whole draft (pages, blocks, layouts, theme) into the
  next `versions` row and points `live_version` at it in one batch;
  rollback only moves `live_version`; offline only switches live ↔ offline.
  `rollbackSite` first reads the version with `versionSnapshot` and runs
  the publish checks over it (a showcase never; pack and selling sections
  through `loadSellingContext`, no answer counting as a no), so a version
  only goes live again when it could be published now.
  Two publishes at once both land: the loser of the version number retries
  (up to 3 times) and takes the next one, so the newer is live. Covered by
  db.test "two publishes at once…" and e2e publish.spec "two people who
  publish at once…" (two browser contexts, an admin and an editor).
- **Every trip to the database is a wait** (about a quarter of a second in
  production, Dec 2026), so a save reads once and writes once: put a write
  and the read that checks it in one `db.batch`, and read one section with
  `block(id)`, or its page's order with `blockOrder(id)`, not `blockPage`
  then `blocks`. `publish`, `draft` and `sinceLive` read the site, its draft
  and what they compare it with in one batch (`withDraft`), which is also
  one moment: a discard is checked against the changed time of the very
  draft it read. `save-trips.test.ts` counts the trips and fails on more.
- Block positions stay 0, 1, 2… through add, move and remove.
- `layouts` is written only by `siteStore.saveLayout(pageId, screen,
items | null)` (#9): an upsert per page and screen, null deletes it (back
  to the grid's own arrangement); `layouts(pageId)` reads them for the
  editor. Callers check items with `readArrangement` (`src/lib/arrange.ts`)
  first. Removed blocks' places stay until the next save; ui's `fitLayout`
  drops them when drawing.
- `setLegal` and `changeLegal` write `sites.legal` and move
  `draft_changed_at` themselves (no trigger watches `sites`), so policy
  changes show as "Draft has changes". Screens use `changeLegal`, which
  compares and sets the JSON (retrying) so two tabs can't wipe each other's
  links. `legal.custom` holds the creator's other linked pages
  (`{id,title,href}`, up to 10, read with `customLinks`). `legal.footer`
  holds the site's own footer (C13: small links, copyright, credits,
  layout); read it with `readFooter` and write it with `withFooter`
  (`src/lib/footer.ts`), which clean it with ui's `cleanFooter`.
  Old snapshots have no `legal`: read it with `readLegal`, never directly.
- Policies (#10) go through `policyStore(db, { workspaceId })`
  (`src/lib/policy-store.ts`), scoped the same way; writes refuse a deleted
  site. Check fields with `checkPolicyFields(form, await
store.takenSlugs(siteId, policyId))` before `create` or `saveDraft`.
  Publishing a version is `UPDATE … SET status = 'published'` on the
  draft; never update a published row (the trigger aborts). `remove`
  refuses while the live version pins it, deletes outright when nothing
  pins it, and otherwise only sets `removed_at`. Purging a site deletes
  `version_policies` before `policies`.
- Pins: `siteStore.publish(siteId, by, note, policyIds?)` pins each listed
  policy at its newest published version in the same batch (left out:
  every published one). `republish(siteId, by, note, { policyId, keep })`
  is "Put it on my live page now": a new version copying the live
  snapshot and pins with only that policy changed or dropped. It moves
  `draft_changed_at` a second ahead when the draft already differed, and
  `publish` clamps `draft_changed_at` to its own `published_at`, so
  `hasDraftChanges` stays right both ways. Rollback only moves
  `live_version`; the pins go with the version. `versions()` lists each
  version's policies; `reportCopy` gives a report's pinned policy versions
  (staff see the policy when the report's path is its address).
  `policiesChanged(list)` says a page publish would change the policies.
- Sharing (#7): `setPageSharing(pageId, { title, description })` (null =
  profile's; only a real change touches the row, so saving the same words
  doesn't mark the draft changed), `setTagLinks(siteId, on)` (bumps
  `draft_changed_at` itself: it's a `sites` column, no trigger),
  `setHiddenFromSearch(siteId, on)` (no draft bump). `Site` has
  `tagLinks`/`hideFromSearch` booleans (mapped from 0/1 by `toSite`);
  snapshots carry `settings.tagLinks` and per page `shareTitle`/
  `shareDescription` (optional: older versions lack them).
- Deleting (#26): `deleteSite` saves the status in `status_before_delete`
  and sets `deleted`; `restoreSite` gives it back within `RESTORE_DAYS`
  (30). Until purged the handle stays kind `site`, so `takenHandles` still
  counts it and the sites Worker shows "removed". `list()` leaves deleted
  sites out; `current()` includes them (the overview uses it).
  `sitesByWorkspace(db, ids)` is `current()` for many workspaces in one
  read: use it for a list, never `current()` in a loop; `readDrafts`,
  `domainsOf` and `setBadgeRefs` are the same for drafts, own domains and
  the badge's code. Each D1 trip took
  about 0.24 s from Singapore (measured live, Dec 2026), so what a screen
  waits for is how many trips run one after another, not how heavy each is.
  `getSite(id)` redirects a deleted site to its overview; only
  `getSite(id, true)` returns it. `purgeDeletedSites(db, bucket)` in
  `src/lib/delete-site.ts` empties sites past the window (5 per call, R2
  bytes first), deletes the handle and sets `purged_at`; the row stays for
  `moderation_log`. It runs from the overview with `after()`, there's no
  cron. A workspace whose site is purged is deleted in Buildbase by
  `listSites` (`removePurgedWorkspace`) with the admin's session. A site with
  a row in `sale_confirmations` is never emptied and its workspace never
  deleted: buyers keep what they paid for. The condition stands in the
  query, so such sites don't fill the batch. Anything that deletes a page
  asks `deleteStop` (`src/lib/selling/sold.ts`) first: where `WIND_DOWN` is
  on, a page that sold stays and the screen says why.
- Short links (#30) go through `shortLinkStore(db, { workspaceId })`
  (`src/lib/short-link-store.ts`), scoped like `policyStore`. Check with
  `checkShortLink(form, { isSafeHref, taken: await store.names(siteId) })`
  (`withName: false` when changing one: a name is fixed once made, as it
  may be printed). `create` answers `'full'` (50), `'taken'` or null (not
  this workspace's). The rules (`src/lib/short-links.ts`) have no imports,
  so the sites Worker uses them too; `shortLinkTarget` adds the tags as
  `utm_*` and refuses anything not https. Purging a site deletes them.
- Form answers (C7, migration 0020) live in `form_answers`, written only
  by the sites Worker and read through `src/lib/forms.ts`
  (`listFormAnswers`, `findFormAnswers` with an `AnswerFilter` and its
  total, `allFormAnswers` for the CSV, `answerSections`, `markAnswersRead`,
  `deleteFormAnswer(s)`; a search is LIKE on the stored JSON, with `%`, `_`
  and backslash escaped and the words JSON-encoded first, so a quote matches). One row per
  checked send: the answers as JSON, no IP, user agent or cookie.
  `delete-site.ts` deletes them with the site's other rows, and the
  foreign key cascades too. They're audience data: read them only after
  `can(ANSWERS_VIEW)` (`app:audience:view`, docs/ROLES.md).
- `blocks.updated_at` is a block's version: `updateBlock` and
  `updateBlockIf` set it with `NEXT_UPDATED_AT`, which always moves forward
  (a millisecond past the last value if the clock hasn't). `updateBlockIf(id,
props, savedAt)` saves only when it still equals `savedAt` and answers
  `{ ok, updatedAt }` or `{ ok: false, reason: 'changed' | 'gone' }`. The
  editor and agent tools use it, so neither overwrites the other unseen.
- The same check for what has no version column (#437): `savedTheme(siteId)`
  and `savedLayout(pageId, screen)` give the row as stored, and
  `setTheme(siteId, theme, replacing)` / `saveLayout(pageId, screen, items,
replacing)` write only over that same text, answering `'changed'`
  otherwise. Policy drafts use `updated_at`: `saveDraft(siteId, policyId,
fields, savedAt)` (`''` = saw no draft) answers `{ updatedAt }`,
  `'changed'` or false. Without the last argument each saves as before
  (AI agent tools). `sameJson` (`src/lib/same-json.ts`) and `sameDesign`
  compare what a screen saw with what's stored, whatever the key order.
- The rest of the draft's shared parts take a `seen` last argument too
  (#437), answering `'changed'` when someone saved another value
  meanwhile: `setPageSharing(pageId, words, seen)`, `setSharingLook(siteId,
look, seen)`, `setTagLinks(siteId, on, seen)`, `setFrame(pageId, frame,
seen)`, and on `shortLinkStore` `update(…, seen)` / `remove(…, seen)` with
  the link's `updatedAt` (`update` answers the new one). The footer checks
  `readFooter` against `seen` inside `changeLegal`'s change.
- Who saved each part (`draft_saves`, migration 0025, `src/lib/draft-saves.ts`):
  one row per site and part, keyed by `PART.*` (`block:<id>`, `order:<page>`,
  `layout:<page>:<screen>`, `frame:<page>`, `design`, `sharing`,
  `tag-links`, `footer`, `policy:<id>`, `policy-links`, `short-link:<id>`).
  Dashboard actions write through `savePart(access, PART.x(), write)`
  (`src/lib/saved-part.ts`), which stamps a save and words a `'changed'`
  from the row ("Sam changed the footer a minute ago…"). `write` is given
  `note()`, the stamp as a statement for its own batch, right after the
  statement that saves (`changes() > 0`, so a refused save notes nobody);
  a write that takes it spares a trip, any other is stamped after it. A
  section's saves, adds, moves and removals take it. AI agents stamp
  through `recordAgentChange` (`agentPart` maps the change). A new shared
  part gets its `PART` entry, a `seen` argument on its store write, and goes
  through `savePart`; `purgeDeletedSites` clears its rows.
- Writing the whole draft at once (app#1061, Discard changes):
  `siteStore.sinceLive(siteId)` gives the draft, the live version in the
  draft's shape (`liveAsDraft` drops the YouTube covers copied at publish
  and keeps the draft's own value for what an old version doesn't hold)
  and `draftChanges` between them (`src/lib/draft-changes.ts`, pure, keyed
  by block id). `discardDraft(siteId, by, seen?)` and `putBackDraft(siteId,
by)` write with `draftWrites(from, to)` in **one `db.batch`**, which D1
  runs as a transaction, and the batch's first statement is the `UNCHANGED`
  guard: `SELECT json(CASE WHEN EXISTS (…the site with the
draft_changed_at and live_version that were read…) THEN '1' ELSE 'the
draft changed' END)`. When someone saved meanwhile, `json()` raises
  "malformed JSON" and the whole batch rolls back (`stoppedAsChanged`), so
  a discard never mixes with a save. Use the same guard for any other
  write of many draft rows that must not land on a draft that moved. The
  batch ends by setting `sites.draft_changed_at` itself (the live version's
  `published_at` after a discard, now after a put back), after the
  triggers on `pages`, `blocks` and `layouts` have set it. Changed blocks
  get a new `updated_at`, so an editor screen still showing the old values
  is refused (`updateBlockIf`), and each changed part is stamped in
  `draft_saves` (`draftSaveStore.stamps`, one statement for the batch), so
  the refusal names who discarded. `legal.contact` is never written by
  either: it isn't part of a version. A new column that is part of the
  draft and of `SiteSnapshot` goes into `draftChanges`, `liveAsDraft`,
  `withoutChanges` and `draftWrites`, with a line in `discard-draft.test.ts`
  and a line in `change-lines.ts` (its words on Publish).
- A site's pages (#22): `pageStore(db, { workspaceId })`
  (`src/lib/page-store.ts`) adds, copies, saves, moves and removes them;
  `siteStore` keeps their sections, layouts and publishing. The rules for
  names, addresses and the 10-page limit are in `src/lib/site-pages.ts`.
  `removed` is a mark until the next publish deletes the row; a removed page
  gives its address up (`~<id>`) when another wants it, since the address is
  unique on a site, removed ones counted. `draftChanges` has `page-added`,
  `page-removed` and `page-order` for them, and `draftWrites` frees every
  address before it writes them, so two pages can swap. Compare pages by id,
  never by place or address.
- Discarding some of it (app#1062): `discardDraft(siteId, by, seen, keys)`
  takes `DraftChange` keys (`block:<id>`, `order:<page>`,
  `layout:<page>:<screen>`, `frame:<page>`, `page:<page>`,
  `sharing:<page>`, `pages`, `design`, `footer`, `policy-links`, `sharing-look`,
  `tag-links`) and writes `withoutChanges(draft, live, keys)`, the draft
  with just those parts as the live version has them, through the same
  `draftWrites` and guard. Keys the draft no longer differs in are
  ignored, and with none left it answers `nothing`. While other changes
  are left it sets `sites.draft_changed_at` to now, never earlier than a
  millisecond after the time it read, so the draft still reads as changed
  and every screen drawn before is stale; the kept row takes the same
  time. With nothing left it ends as a whole discard does. One row per
  site, so each discard, whole or part, replaces what could be put back.
  `discarded()` answers the difference the put back would bring
  (`draftChanges(kept, draft)`), for the words on Publish. Agents' rows
  get `discarded_at` only for the parts picked (`agentChangesOf`): a
  section's rows by block id, the order line, `layout`, `design`,
  `policy` (the policy links part), `footer` (the footer part, #1171), and
  `sharing` only once no sharing part is left changed.
- A discard an AI agent made (app#1083): `discardDraft(siteId, by, seen,
keys, agent)` takes the agent's client id as its fifth argument and keeps
  it in `discarded_drafts.agent_client` (migration 0048); a person's
  discard writes NULL there, so the next discard by a person clears it.
  `discarded()` answers it as `agent`. Nothing else about the write
  differs. An agent's standing discard is part of what the Publish form
  says it showed (`agentSeenMark` in `src/lib/publish.ts`), so `publishSite`
  refuses a screen drawn before it. The tools are in the skill `app-agents`.
- Limits: `MAX_BLOCKS = 60`, `MAX_SHORT_LINKS = 50`.

## Handles

`src/lib/handle.ts`: 3–30 chars, `[a-z0-9]+(-[a-z0-9]+)*`,
`RESERVED_HANDLES` (Levuche words, official-looking words, brands),
`looksLikeLevuche` (any handle with "levuche" in it, or read as it: look-alike
letters such as 1/i for l, and one letter changed, added or dropped, #251),
plus `reserved` rows. `createSite` creates the Buildbase workspace, then one D1
batch (site, handle, home page with starter blocks); if the handle is
taken the workspace is deleted again. `/api/handles?handle=` answers
availability and up to 3 suggestions.

Typing (#288): the server and the live check lowercase and trim; address
boxes use `TYPED_HANDLE_PATTERN` (the rule with capitals and spaces
around it), not `HANDLE.pattern`, so the browser doesn't block what the
check calls free. `handleFrom` makes any text a handle's shape (accents
dropped, dots, underscores and spaces as one hyphen); a name that isn't a
handle gets the one it makes, then names close to it, as suggestions.

Changing a handle (#31): `changeHandle(siteId, handle)` in one batch frees
expired held rows, takes back one of the site's own held rows if that's
the name, turns the current row into `held` with `free_at` = now +
`HOLD_DAYS` (90), and inserts the new `site` row. Answers true, `'same'`,
`'taken'`, `'too-many'` (`MAX_HELD_HANDLES`, 3), `'not-now'` (paused or
deleted) or null. `takenHandles` treats an expired held row as free and
`create` deletes expired held rows first, as the row is still in the
table. `heldHandles(siteId)` lists the ones still forwarding.

## Pictures (R2 `FILES`)

Browser shrinks to WebP (640 px avatar, 2000 otherwise) →
`startPictureUpload` (JPEG/PNG/WebP, ≤5 MB, ≤100 MB a site) → one-time
`/api/uploads/<token>` (10 min, only a hash stored; the body is read with
`readBodyUpTo` in `src/lib/read-body.ts`, which stops at the limit with
or without a Content-Length, as the font upload does: never
`request.arrayBuffer()` on a body a visitor sends) → server re-reads,
≤4096 px a side, strips Exif/XMP/IPTC → `files/<id>` + `files` row →
served at `/files/<id>` (immutable, `CSP: sandbox`; each data centre keeps a
copy in the Cache API for a day, keyed by the address without its query, and
`X-Edge-Cache: HIT|MISS` says which answered, since Worker responses have no
`cf-cache-status`; `?w=400|800` is a smaller AVIF/WebP copy from the
`IMAGES` binding, kept per width and Accept class, only widths ≤85% of the
picture's own (`src/lib/picture-sizes.ts`; any other `?w` is the original;
a copy Images won't make, such as past the free plan's 5,000 a month, sends
the original with `X-Picture-Copy: original`, never cached for a year).
On the real hosts the pictures Worker (`pictures/`, a route on
`<app>/files/*`) answers that address, near the visitor wherever the app
runs (docs/DEPLOY.md, "Pictures near the visitor"); in local runs and
previews the app's own route does. Both call `servePicture`
(`src/lib/serve-picture.ts`), so change that and never one of the two. A picture copied from a
linked page for a link card (#5), or YouTube's cover for a video section
with none, copied at publish (#262, `videoCovers`), skips the upload
address and goes straight to `keepPicture(db, bucket, { siteId, by, bytes })`, the same
checks `finishUpload` ends with (type from the bytes, ≤5 MB, ≤4096 px,
metadata out, room left). `sweepFiles` removes
unused pictures after uploads and publishes, in Next's `after()`, never
awaited by a route or server action (it searches every kept version; only
an upload refused for room waits for one, then tries once more,
`sweptIfFull`, and agent tools still await it). It keeps anything a draft,
kept version, theme, report's copy or discarded draft that can still be
put back names (app#1061), and anything under an hour old. Only the
last `KEPT_VERSIONS` (10) versions and the live one are kept
(`src/lib/versions-kept.ts`, #1201): `KEPT_VERSION_SQL` is the one rule,
used by `sweepFiles`, `versions()` (`canGoBack`) and `rollback`, which
refuses an older one. Version rows are never deleted (`version_policies`,
`version_sales` and reports point at them), so an old version stays in
the list as "Too old to go back to". `keptFiles(db,
siteId, ids)` says which pictures are this site's (publish checks: one
uploaded for another page, or gone, needs a fix). Buckets must exist
before a deploy; turning R2 on needs the owner's card.

Clips for a video background (app#999, `src/lib/clips.ts`) use the same
path: `startClipUpload` (`startUpload` with `clip: true`, MP4/WebM, ≤8 MB)
→ `/api/uploads/<token>` → `keepClip` reads the type, size and length from
the file's own headers (MP4 `mvhd`/`tkhd`/`hdlr`, WebM `Info`/`Tracks`;
≤15.5 s, ≤4096 px; no length written, as in a raw recording, is refused),
and blanks MP4 `udta`/`meta`/`uuid` boxes and WebM `Tags`, `Attachments`,
`Title` and `DateUTC` in place, at the same length, so no offset moves.
`/files/<id>` answers a clip's `Range` requests with 206 (Safari plays
video only from a server that does), read from R2 each time, never the
Cache API. ui's limits are copied into `clips.ts` (so `files.ts` loads
without ui); `clips.test.ts` checks they match. The editor reads the clip's
length and first frame in the browser first (`clip-uploader.ts`) and, when
the section has no Picture, uploads that frame as its still.

Fonts (C11) don't use the `files` table (its CHECK allows pictures and clips only).
The editor's flow (app#1144, `src/lib/font-uploads.ts`): `POST
/api/sites/<ws>/fonts/uploads` (JSON, `licence: true`, same-origin,
`SITE_EDIT`) → `startFontUpload` (≤10 MB sent, 30 an hour, room left) →
a presigned R2 PUT to `font-uploads/<id>` (`r2-presign.ts`), or the app's
own `PUT /api/font-uploads/<token>` without R2 keys → `POST
.../uploads/<id>` finishes → with `FONT_QUEUE` bound, the checker
(`fonts-checker/`, app#1145) runs OTS and fontTools in a container and
hands back a WOFF2, else the app checks it at once → `processFontUpload` →
`keepFont(db, bucket, { siteId, by, bytes })` reads the kind from the header
(`readFontFormat`: WOFF2, WOFF, TrueType, OpenType), ≤2 MB kept, ≤20
families (80 files) a site, room left → `fonts/<id>` + `site_fonts` row →
served at `/fonts/<id>.<ending>` (immutable, `Access-Control-Allow-Origin: *`,
CORP cross-origin, `CSP: sandbox`, nosniff). With the `PUBLIC_FONTS` binding
(app#1148, the `levuche-fonts` bucket), `fileBucket()` is
`withPublicFonts(FILES, PUBLIC_FONTS)`: every `fonts/<id>` put or delete
also puts or deletes `u/<id>.<ending>` there, the bucket says
`publicFonts`, and new faces get `https://fonts.levuche.page/u/<file>`
(`fontFace({ public })`, `isFontAddress` takes both). The old address then
copies a font kept before into it on first ask (`copyFontToPublic`) and
answers 301. The editor polls `GET
.../uploads/<id>` for `done` or `refused` (words in `font-upload-words.ts`).
The old raw-bytes `POST /api/sites/<ws>/fonts` still works. The name is
checked by ui's `isSafeFontFamily`; the face goes into `sites.theme.fonts`.

What the Dec 2026 stress test changed (`font-uploads.ts`, `font-meta.ts`,
`font-batch.ts`):

- `startFontUpload` answers `empty` for a file of no bytes and `bad-name`
  for a typed name `cleanFontName` won't take. Before, such a name was
  dropped without a word and the file's own name used. Neither starts a
  row, so neither counts against the hour.
- `readFontInfo` walks a TrueType font's outlines (`checkOutlines`: `loca`
  in order and inside `glyf`, each glyph's contours, flags and parts
  inside its bytes; for WOFF2 the packed glyf table's streams and counts).
  A file with every table in place and scrambled shapes is `broken`. It is
  a sanity check for when the container isn't asked (no `FONT_QUEUE`, or
  three failed tries), not OTS. CFF outlines aren't walked.
- A font refused as `no-name` after `keepFont` is taken away at once
  (`removeFont`), not at the next sweep.
- Names keep the marks that join letters (`\p{M}`: Hindi vowel signs, an
  accent typed apart) and are put together with NFC, in `tidyName` and
  `cleanFontName`; ui's `isSafeFontFamily` and `isSafeFont` take them.
- The Design tab sends several files one by one through `addFontFiles`: a
  refused file no longer stops the ones after it, and `fontBatchWords`
  says which were added and why the others weren't.
- Leftovers are by design, not leaks: `sweepFiles` (run once an upload
  has started and after a publish, in `after()`) removes a font no draft, kept version, report or
  discarded draft names once it's an hour old, and a `font_uploads` row
  with any `font-uploads/<id>` file after a day. A presigned address can
  be used again within its ten minutes, after `finish`; the file it leaves
  goes with that row.

The checker Worker (`fonts-checker/src/worker.ts`) reads the same D1 and
`FILES` bucket, imports `processFontUpload` and `refuseFontUpload` from
`src/lib`, and keeps a font as sent (the app's own checks) after
`CHECK_TRIES` failed container runs. Its Python is tested with `python3 -m
unittest discover fonts-checker/container`. Doc: `docs/DEPLOY.md`,
"Checking uploaded fonts".
Its deploy bundles that `src/lib` code (and `@levuche/ui`), so a change to
the font code reaches production uploads only once the **Font checker**
workflow runs for production from `main` after the release: DEPLOY.md,
"Redeploy the checker when the app's font code changes".

Free catalogue fonts (#1134, #1136) are a separate thing: not uploads, no D1
rows, not counted toward storage. `scripts/fonts/build.py` cuts the families
in `scripts/fonts/families.json` (Google Fonts at a pinned commit, all OFL)
into WOFF2 files per script (Latin, Latin-ext, Devanagari, Gujarati,
Bengali, Tamil, Arabic; Japanese in about 120 slices from
`scripts/fonts/cjk-slices.json`, app#1153), keeping the weight, width and
optical size axes (a family can `"pin"` one to stay under 400 KB a file)
and recording each family's `axes` and `features` (ui#472), named by their
content hash, and writes `src/lib/font-catalogue.json`. The by-hand
"Fonts" workflow checks the committed catalogue matches and uploads
`dist/fonts` to the `levuche-fonts` R2 bucket for `fonts.levuche.page`
(#1137). A catalogue change is a change to `families.json` plus a fresh
run of the script, never a hand edit of the JSON. Doc: `docs/FONTS.md`.

## Reports and pauses

`/report/<handle>`: no account; reasons spam, impersonation, hate, adult,
copyright, other; one report per site per visitor a day, 10 in all, keyed by
a daily hash of the address; each stores a copy of the live version. A
permanent showcase (never published, but public at its address) can be
reported too (app#828): its report stores the home page it shows, without
the blocks `leftOutOfShowcase` hides, as version `EXAMPLE_VERSION` (0), and
staff see "the showcase" in place of a version number.
`/staff` (the `STAFF_USER_IDS` secret, or a verified email at a `STAFF_EMAIL_DOMAINS` domain; `src/lib/staff.ts`): open reports, pause with
a reason the creator sees, close, unpause (restores the previous status),
log. Logic in `src/lib/moderation.ts`; `requireStaff()` → `notFound()`.
Staff get a "Reports (N)" header link (`openReportCount`). Alerts:
`claimReportAlert` (table `report_alerts`, one row per site per UTC day,
one INSERT OR IGNORE that also checks the cap, `ALERTS_PER_DAY` = 20 or
`REPORT_ALERTS_PER_DAY`, rows over a week old cleared; a failed send calls
`releaseReportAlert` so the next report retries)
then `sendReportAlert` (src/lib/report-alert.ts, on the shared
`sendTransactionalEmail` in `src/lib/transactional-email.ts`, which the
creator's billing email uses too) POSTs to Buildbase
`/api/v1/server/emails/send` with `BUILDBASE_API_TOKEN` and an
`Idempotency-Key` of `report-<siteId>-<day>`, run in `after()` from the
report action. Off unless `BUILDBASE_API_TOKEN` and `REPORT_ALERT_TO` are
set. Addresses in it come from the built-in `appUrl` and
`buildbase.serverUrl`, never `process.env.NEXT_PUBLIC_*` at run time (a
Worker's env doesn't hold build settings). Never put the visitor's details,
path or key in the email. The e2e
mock answers that route and lists sends at `GET /e2e/emails`.

e2e: a signed-out visit to any app page (the report page) makes the
Buildbase SDK save the address as its sign-in return note in localStorage
(10 minutes); the next page with a session follows it. A test that switches
people in one browser clears localStorage too (`signInAs` in
`e2e/report.spec.ts`), or the jump interrupts its next `page.goto`.

## Billing events (#282)

- `POST /api/webhooks/buildbase` hands each delivery to
  `handleBuildbaseWebhook` (`src/lib/billing-events.ts`, plain Node, tested
  in `billing-events.test.ts` against D1). Order: no
  `BUILDBASE_WEBHOOK_SECRET` → 503 before reading; signature (SDK
  `verifyWebhookSignature` on `x-buildbase-*`, `verifyStandardWebhook` when
  only `webhook-*` came) → 401; not an event / no `evt_` id / id differs
  from `x-buildbase-event-id` → 400.
- Replays: the `billing_events` row is the first statement of the batch
  that acts, so a second delivery of one id fails on the primary key and
  changes nothing (a SELECT first answers the common retry). Never act
  outside that batch.
- `addon.revoked` names only the offer: its feature (`site` or `pack-…`) is
  read from Buildbase's public catalog (`/api/v1/public/<org>/add-ons`, no
  session), found by what it grants, never by slug. Catalog unreadable →
  503, nothing written, Buildbase retries. `addon.expired` carries
  `itemSlug`.
- A `site` revoke takes a live page offline as `setOffline` does and sets
  `sites.billing_hold`; offline, paused and deleted pages get the hold too
  (`status_before_delete` live → offline in the same batch, and
  `unpauseSite` gives back offline when a hold is set). Unpublished pages
  get none. Reasons in `KEEPS` (`max_per_subject`, `upgraded`,
  `version_moved`, `included_in_plan`) and refunded upgrades
  (`restoredGrantIds`) change nothing; any other reason fails closed.
- Pack revokes only log: packs aren't sold any more and their sections are
  free. `payment.refunded` only logs: a
  charge can be a pack's, and Buildbase sends `addon.revoked` (reason
  `refunded`) when a refund takes an add-on back. Unknown events: 200,
  logged as `ignored`.
- Moving a guest's page (#1112, `moveGuestSite`): the guest's `draft_saves`
  rows become the real account's in the same move, or the editor and Publish
  say "A former teammate changed this draft" about the person's own edits
  (the guest account is gone from the team). Anything else keyed by the
  guest's user id on a moved page needs the same.
- Idle guests (#1113): `user.deleted` with `by: guest_expired`, and
  `workspace.deleted`, free pages whose `sites.guest_owner` is set and that
  never went live (`src/lib/guest-cleanup.ts`, outcome `freed`): they are
  marked deleted RESTORE_DAYS ago in the event's batch, and the route's
  `onFreed` runs `purgeDeletedSites` after the answer. `makeSite` marks a
  guest's page; `moveGuestSite` and `listSites` (a signed-in real account)
  clear the mark. Any other `by` only logs.
- The creator reads the hold with `billingHold(db, workspaceId, siteId)`
  (scoped like `pauseNotice`); staff read `billingEventLog`.
- Creator email: `handleBuildbaseWebhook` calls `onTakenOffline` only for
  a fresh `offline` outcome, after the batch, and swallows its throw (the
  answer stays 200). The route defers `tellCreatorOffline`
  (`src/lib/billing-email.ts`) with `after()`. It re-checks the page is
  still offline with its hold, reads the owner's address (else the first
  admin's) with the org key from `GET /api/workspaces/{id}` (org API,
  needs `workspaces` read on the key's role; returns `createdBy` and
  `users` with emails; the id is the workspace `_id` the app stores), then
  `sendTransactionalEmail` with key `billing-<eventId>-creator`. Never
  throws; logs the result, never an address. The app keeps no emails, and
  `billing_events` is insert-only, so the result isn't stored there.
  Tests use a fake `fetch` standing in for both Buildbase calls.
- e2e: `e2e/billing-events.spec.ts` signs events with the made-up
  `BUILDBASE_WEBHOOK_SECRET` in `e2e/e2e.env`; the stand-in answers the
  public catalog and `POST /e2e/unpaid`.

## Selling events (#351)

- Same endpoint and checks as the billing events: `handleBuildbaseWebhook`
  checks the secret, signature and body, then hands an event in
  `SELLING_EVENTS` (`order.paid`, `order.refunded`, `order.disputed`,
  `order.fulfilled`, `payout.failed`, `payout.paid`,
  `seller.status_changed`) to `takeSellingEvent`
  (`src/lib/selling-events.ts`, tested in `selling-events.test.ts` through
  the handler). Never write a selling event before that hand-off.
- Replays: a SELECT on `selling_events` answers the common retry; the
  INSERT's primary key settles two at once (the second answers
  `duplicate`). One statement, no batch: the event changes nothing else.
- Never read `order.buyer`: a guest's Buildbase id there is their email.
  Keep ids and one word of state only (dispute `open`/`won`/`lost`, refund
  `full`/`partial`, payout `failed`/`paid`, the seller's new status); no
  amounts or Stripe failure message, in the row or the log.
- The page: seller subject `workspace` → `sites.workspace_id`, else
  `sites.seller_ref`, else `sale_confirmations.item_id`. No page →
  `no-site`, 200, logged. A broken `data` reads as nulls, never a throw.
- `order.disputed` comes at open (`dispute.outcome` null) and at close.
  `sellingNotices` treats a dispute as open until a `won`/`lost` row for the
  same order exists, whichever arrived first; a failed payout stands until
  a `payout.paid` with a later `event_at` (same second: later
  `received_at`). Both reads join `sites` on the workspace.
- No sales counts table exists: `sellingCounts` counts distinct orders
  from the events. Add a counts table only with a reason; derive first.
- Home shows the notices only with `allows('seeSales')`, and draws without
  them when the read fails.

## Selling records and switches (#186)

- The four record tables are insert-only by trigger. Never add an UPDATE,
  DELETE or `INSERT OR REPLACE` on them (REPLACE deletes first and aborts);
  a correction is a new row, and the latest row wins.
- `siteStore(...).selling` has only reads and `record*` inserts; a test
  checks its method list. Each insert is `INSERT ... SELECT FROM sites WHERE
id AND workspace_id AND status != 'deleted'`, so another workspace's
  insert writes nothing and answers null.
- Every `record*` takes a `RecordActor`; `via: 'agent'` throws
  `AgentRefused` (status 403) before any query. `consents.via` is CHECKed to
  `dashboard` as a second guard. Agents never accept terms or press Put on
  sale.
- `recordBuyerConsent` (the /buy side) is outside the store, keyed by order,
  ON CONFLICT DO NOTHING: the first answer for an order stands. Not INSERT OR
  IGNORE, which also drops a row the table's checks refuse without a word.
  Pass the box's own words as `text` (`selling/consent-texts.ts`, the seller
  left as `{seller}`); their hash is kept once the column is there. Kinds are in
  `BUYER_CONSENTS`; `seller-news` (#279, `selling/buyer-news.ts`) is the
  buyer's tick for the seller's emails, asked only where `BUYER_EMAILS` is
  `on` and never on a free claim. No tick, no email, ever: go through
  `buyersToEmail`, which also drops refunds and stops.
- Never store an IP address or a buyer's email, name or address. The
  country on a consent is two capital letters or NULL.
- `tip_messages` (#361) is the one place a buyer's own words are kept:
  `tipMessageStore(db).save` keeps the first by Buildbase order id
  (24 hex, else nothing is written), after the checkout answers, so a
  refused checkout leaves nothing. Read it only through
  `tipMessageStore(db).read` for Selling > Orders (`seeSales`), and draw
  it only for `paid` orders. `purgeDeletedSites` deletes its rows before
  the site row, and an erased buyer's go by order (next point).
- An erased buyer (#1572): Buildbase sends `buyer.erased` with order ids, and
  lists every erasure at `GET /api/v1/server/commerce/erasures`. Both the
  webhook and the nightly job call `eraseOrders`
  (`src/lib/selling/erase-orders.ts`). **A new column or table that can hold
  a buyer's words, link or file by order gets a line there and in its test,
  in the same pull request.** Files go first, then the rows and the part's
  own row in `buyer_erasures` in one batch, so a half-done one is done again.
  Never delete a `service_orders` or `checkout_reminders` row there: the
  nightly jobs would make the reminder again, and creators would lose sight
  of work that was sold.
- Purging a deleted site keeps the records; only `version_sales` goes (with
  `versions`, and by an explicit delete in `purgeDeletedSites`).
- Whether a press or acceptance still holds is computed (`current.ts`:
  `cardCurrent`, `pageTermsCurrent`), never stored. `pageTermsCurrent`
  takes every Seller terms consent of the page (#198): agreeing to an
  announced version early is kept and counts from its date, and an older
  version's row still holds until then. `nextTermsToAgree` names the
  version the Home card asks about (none for a page that never agreed).
- A consent keeps the fee it was given with (#198): `recordConsent(...,
{ fee: { hash, rule } })`, the hash 64 hex (else the insert answers
  null), the rule from `src/lib/selling/fees.ts` `feeRuleText`. A Seller
  terms version names its fee by `feeRuleHash`
  (`src/lib/selling/decisions.ts`); "before" is the kept rule, "after" is
  Buildbase's live rule once its hash matches. Buildbase holds one live
  fee rule and charges it at once (no scheduled rule), so until the owner
  sets the new rule the sheet shows today's net only and Agree waits.
- Switches: `SELLING=on` (deploy), `sites.selling_allowed` (pilot, staff on
  `/staff`) and `ops_flags.selling` (kill switch, off when the row is
  missing). `sellingVisible` = deploy and pilot (sections show);
  `sellingOpen` = all three (orders taken). Both setters write
  `selling_switches` in the same batch. The log orders by `at DESC, rowid
DESC`: two flips in one millisecond keep their order.
- The open owner decisions (seller of record, who the seller is) live in
  `src/lib/selling/decisions.ts` only; no fee numbers or prices in app code.
- Staff pause of a page also pauses its seller in Buildbase
  (`pause-seller.ts`, `server.commerce.sellers.pause.create` with
  `BUILDBASE_API_TOKEN`, whose role then needs read and create on
  `marketplace_sellers`; never `/api/marketplace`, which refuses the app's
  app-server key); a 409 counts as already paused, and it never throws. Unpausing
  the page does not resume the seller.
- `setSeller` (`switches.ts`) writes `sites.seller_ref` (who sells now) and
  `site_sellers` (who sold when) in one batch, never one without the other;
  a seller of another site is refused and logged. `keepSellerRef` calls it
  while `seller_ref` is empty: from Start selling (`onSeller`, after the
  answer) and from the staff pause, which looks up a seller not kept yet
  (`findSeller`, matched by `subject.type === 'workspace'`). Events find the
  site through `site_sellers`, so a former seller's still do.
- A new row about a sale names its seller: take the id from
  `sellerForRow(env, siteId, answered)` and give it to the store, which adds
  the column with `sellerPart` once a migration has made it, and throws
  without a seller. A new store of such rows goes in `SELLER_ROWS`
  (`selling/db.ts`), so the nightly fill covers it. D1 takes at most five
  SELECTs in one UNION.

- Publishing pins what went on sale (#192): `publish(..., policyIds,
confirmationIds)` inserts `version_sales` rows for the selling checks'
  current confirmations, only this site's and only when the version was
  made; a policy republish copies the live version's pins. A free publish
  pins nothing. `sites.selling_holder` is read as `Site.sellingHolder`; the
  holder counts only while still a member of the workspace (no setter yet:
  Start selling, #187, records it).
- `SellingSources` (`src/lib/selling.ts`) are the checks' seams: Buildbase's
  seller and items, and `termsVersions()`, which reads
  (`SELLER_TERMS_VERSIONS`). Tests stub them; the D1 contract test is
  `src/lib/selling/publish-gates.test.ts`.

## Two groups of tables

`SELLING_TABLES` (`src/lib/selling/db.ts`) grow with orders and may move to
a database of their own: never name one in a statement or a `batch()` with
any other table; read twice instead, write the selling tables first.
Reach them only through `sellingDb(env)` and call the answer `selling`;
`selling-db.test.ts` fails otherwise. A new
table that grows with orders goes on that list. Tests: wrap the D1 with
`groupedD1` (`src/test/selling-groups.ts`), which throws on a mix. Details:
`docs/DATABASE.md`.

## Courses, and the learners' database

Load `docs/COURSES.md` first: rules, tables, every function. In short:

- Two databases: `DB` (what a creator writes and sells) and `LEARNING_DB`
  (who learns what, `migrations-learning/`). Never one statement or batch over
  both. Reach the second through `learningDb(env)`, call it `learning`, and
  wrap a page's reads in `orTryAgain`.
- No SQL for those tables outside `src/lib/courses/`. Creator stores take a
  workspace and see only what its seller of now made; `learningStore` takes a
  seller; `learningJobs`, `mediaJobs` and `courseReader` are held to neither, so
  never answer a person's request with them before settling who asks.
- The second one's id is in no file: `scripts/learning-database.mjs` finds it by
  name in each deploy. `git diff` showing an id in a `wrangler.jsonc` means it
  ran here: take it out before a commit.
- A word stored by a later release reads as shut (`read…` in `words.ts`). A new
  word, rule or column needs that case in a test.
- A publish and a save of a tier compare each other (`TIERS_OF`,
  `published_release_id`): keep both when changing either, or a tier's old
  buyers are lost.
- Files in lessons are `course_media`, never `files`: a new place that shows
  one writes `course_media_uses`, or `removeUnused` deletes it after 30 days.
- Their bytes wait at `course-files/incoming/<id>` and are copied to
  `course-files/<id>` by `checkFile` once ClamAV (`courses-checker/`) found them
  clean. Link only through `fileLink`; never write the second key yourself.
- A video's row changes through `syncVideo` alone, which reads its host again.
  `mediaJobs.update` with `from` keeps an old message from undoing a new one.

## Changing a table

1. `npx wrangler d1 migrations create DB short-name`. Never edit a
   migration that has reached any database; add a new one. Two PRs with the
   same number conflict: renumber before merge.
2. Write the SQL; `npm test` applies every migration to a throwaway local D1.
3. Locally: `npx wrangler d1 migrations apply DB --local`, and the same for
   `LEARNING_DB` (its migrations are in `migrations-learning/`).
4. Merge to dev applies it to the dev database before the dev deploy; the
   release applies it to production.
5. Update `docs/DATABASE.md`.

Previews share the dev database, so a PR's new column isn't there until
merge.

## Scripts on a database

Copies, fills and counts run only from the workflow "Run a data script",
never from a computer: a dry run unless `--write` is given, counts only in
the private report. Build one on `dataScript` (`scripts/data-script.mjs`) and
add its name to the workflow's list (docs/DATABASE.md, Scripts on a
database). `archive-legal` is one: it writes only to the terms archive,
never to the database, and the deploy runs it too with `--deploy`.
`fill-sellers` gives pages that sold before migration 0094's writers (26 Dec 2026) their seller and first order's day, from Buildbase; run it before
`WIND_DOWN` is on for that environment, or a page that sold can still be
deleted (28 Dec 2026: one page on dev was like that). It writes the day
itself and not through `noteFirstOrder`, which would bring a page its owner
deleted back.

## Terms archive (R2 `TERMS_ARCHIVE`, #1550)

Every text a person can agree to is kept for good by its sha256 before
anyone can agree to it: levuche.com's legal pages (`ARCHIVED_DOCS`), the
words of each buyer's box (`BOX_TEXTS` in `selling/consent-texts.ts`) and
each fee rule (`feeRuleText`). `src/lib/text-archive.ts` is the one door:
`saveText` (looks, then puts with `If-None-Match: *`; never overwrites),
`openText`/`hasText` (check the text is its hash), `keepTexts` (false on any
failure). The object is the exact hashed text at `texts/<sha256>`, metadata
kind, slug, version. Rules:

- **Nothing deletes there.** `ArchiveBucket` has no delete, the bucket has an
  indefinite lock rule, and `text-archive.test.ts` fails on any line that
  names the archive and a delete. Never add a lifecycle rule to it.
- **Wrangler makes a missing bound bucket by itself** (`versions upload` and
  `deploy` both provision it, empty, with no lock rule): a PR's preview made
  `levuche-terms-archive-dev` that way. So the script reads the bucket's lock
  rules (`lockKeepsForever`) before any write, and the deploy stops red
  without an indefinite rule covering `texts/`. Adding any R2 binding to
  `wrangler.jsonc` creates its bucket on the next preview.
- **Keep before you record.** Every agreement takes a `keep` (the app passes
  `keepBeforeAgreeing` from `src/lib/sites.ts`) and records nothing when it
  answers false: Start selling (terms body and fee rule), the Home card (fee
  rule; the version's text is kept by the deploy), a fan's join (terms
  body), Put on sale (fee rule, before the section's `sell` moves). A new
  thing to agree to does the same.
- **A new version or box** is a row in the code (`SELLER_TERMS_VERSIONS`,
  `BUYING_TERMS_VERSIONS`, `FAN_TERMS_VERSIONS`, `BOX_TEXTS`): the deploy's
  first step (`scripts/archive-legal.mjs <target> --write --deploy`) keeps it
  from Buildbase or levuche.com's drafts, and stops red when it can't (unless
  it's in `LOST_TEXTS`, `scripts/archive-terms.ts`). Only production stops
  for a listed version with no text; dev warns and goes on, because dev's
  Buildbase is often a version ahead of the code.
- **Never a creator's policy** (P1-67): only `ARCHIVED_DOCS`, the buyer
  consent kinds and `fee-rule` are taken, and `order_origins.policies` is
  never read for it.
- The script reaches the bucket with the environment's R2 key pair
  (`scripts/r2-items.mjs`, the only way a script or workflow uses a bucket);
  tests answer from `src/test/r2-stand-in.mjs`, started with `standInR2`
  (`src/test/r2.ts`). Don't
  set `WRANGLER_LOG=none` around `wrangler d1 execute --json`: it silences
  the JSON too.
- A test that spawns the script while serving stand-ins from the same
  process must use `spawn`, not `spawnSync` (the server can't answer), and
  answer with `connection: close` (Node closes idle sockets after 5 s, and
  the next fetch fails).

## Restoring

D1 Time Travel (30 days): `npx wrangler d1 time-travel info|restore
levuche-app --timestamp=…` (`levuche-learning` for the learners', whose restore
has steps after it: docs/DATABASE.md); keep the printed bookmark to undo. Exports
contain creator content: keep private, delete after. Restores are the
owner's call.

Nightly copies beyond 30 days (#560): the Database backup workflow puts a
checked, gzipped export of production and dev in the private bucket named
by `BACKUP_BUCKET`; `backupProblems` (`src/lib/backup-check.ts`) refuses an
export missing one of `NEEDED_TABLES`, with no sites, or one where a table
of 10 or more rows lost over half since the night before. A failure is red
and opens an issue. A new table we can't lose joins `NEEDED_TABLES` after its
migration ran on production; a dropped one joins `GONE_TABLES`; one a nightly
job trims by itself joins `TRIMMED_TABLES` (rows never compared), or a quiet
night's clean-up turns the run red: dev lost over half of `service_orders`
and `order_answers` when unpaid checkouts were forgotten (#1666). A failed
check leaves `latest.json` on the last good night, so every later run is red
until the cause is gone; the reason is in the bucket's `.problems.json`,
which the dashboard shows on the object's page. The key of the `backup`
environment needs **D1 Edit**: an export locks the database, and Cloudflare
answers a D1 Read key with code 10000 (D1 Read is enough for the size
check). The script tests need `npm ci` (`aws4fetch`, `wrangler`). That log is
public: a script there runs Wrangler through `scripts/quiet-wrangler.mjs`,
and counts go only in the bucket. Restore into a new empty
database, never over the live one (docs/DATABASE.md, Backups). Pictures in
R2 have no copy yet.

## Tests

`src/lib/db.test.ts`, `files.test.ts`, `moderation.test.ts`,
`delete-site.test.ts`, `discard-draft.test.ts`, `selling/records.test.ts` and the
other D1 tests (48 files in December 2026) copy a migrated local D1 into a
temp dir with `migratedD1(dir)` from `src/test/d1.ts`, then use
`getPlatformProxy`. Never run `wrangler d1 migrations apply` in a test
file: it takes most of a minute, and 48 files doing it made `npm test`
take 9 to 14 minutes in CI. `npm test` makes the template once (named by
a hash of `migrations/`, so a new migration makes a new one). Files they import must run in
plain Node (relative `.ts` imports, no Next). Plain Node can't load
@levuche/ui on `dev` (its loader comes with app#87), so a pure helper that
needs ui's link check takes it as a parameter: `src/lib/legal.ts` takes
`isSafe`, and the app passes ui's `isSafeHref`.

## When you learn something

Add it here in the same PR (see `levuche-skills`).
