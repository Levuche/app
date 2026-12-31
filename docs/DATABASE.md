# The database

Buildbase keeps accounts, workspaces, teammates, billing and selling. A
creator's sites, pages, blocks, layouts and published versions live in a
Cloudflare D1 database of the app's own, next to the Workers that serve the
app and, later, the live sites on levuche.page.

## Why D1

The pages have to be read at the edge by every live site, as fast as the
site itself. Buildbase collections were looked at first: they're org-wide,
read with a server token only and hold flat fields, so they don't suit
nested page data that thousands of sites read. D1 runs inside the same
Cloudflare account as the Workers, needs no keys at run time (it's a
binding) and keeps up to 30 days of history for restores.

Only Buildbase ids are stored here (a workspace id, the user id of whoever
published), never names, emails or payment details.

## Databases

| Database               | Used by                                                      | Binding       |
| ---------------------- | ------------------------------------------------------------ | ------------- |
| `levuche-app-dev`      | app-dev.levuche.com and every pull request preview           | `DB`          |
| `levuche-app`          | app.levuche.com                                              | `DB`          |
| `levuche-learning-dev` | app-dev.levuche.com and previews: who learns what in courses | `LEARNING_DB` |
| `levuche-learning`     | app.levuche.com and creators' pages: the same                | `LEARNING_DB` |

All are in the levuche.com Cloudflare account and bound in
`wrangler.jsonc`. Previews share the dev databases, so a pull request's new
migration reaches them only once the pull request is merged.

### Two databases

`LEARNING_DB` keeps who learns what in creators' courses
([COURSES.md](COURSES.md)). It grows with every lesson watched, so it is a
database of its own, with migrations of its own in `migrations-learning/`.

- No statement and no batch names tables of both: D1 can't. Read one, then the
  other. `src/lib/selling/selling-db.test.ts` reads every SQL text for it.
- All code reaches it through `learningDb(env)` (`src/lib/courses/learning-db.ts`)
  and calls what it answers `learning`. Without the binding that throws;
  `orTryAgain` turns it into "try again" for a page.
- **Its id isn't in the repository.** Each deploy runs
  `scripts/learning-database.mjs`, which finds the database by its name, makes
  it the first time, and fills the id into that run's own copy of both
  `wrangler.jsonc` files. Previews and the backup run it with `--find`, which
  makes nothing and takes the binding out when there is no database. Local
  runs, tests and `wrangler deploy --dry-run` need no id.
- A change over both writes the learners' first and the app's last, and can
  run again.

## Tables

From `migrations/0001_sites_pages_versions.sql`, `0002_block_order.sql`
for the order of blocks, `0003_preview_link.sql` for a site's private
preview link (`sites.preview_token`), `0004_reports_and_pauses.sql`
for reports and the team's pauses, `0005_files.sql` for pictures,
`0006_sharing_and_search.sql` for a page's own title and description
(`pages.share_title`, `pages.share_description`), tagging links
(`sites.tag_links`, part of the draft) and hiding a site from search
(`sites.hide_from_search`, applied at once), `0007_legal_links.sql`
for a site's own policy links (`sites.legal`, #10), and
`0008_delete_site.sql` for deleting a site (`sites.deleted_at`,
`status_before_delete` and `purged_at`, #26), `0009_policies.sql`
for the policies a creator writes in Levuche, with versions (#10),
`0010_short_links.sql` for short links under a site's address (#30),
`0027_site_domains.sql` for a page's own domain (`site_domains`, #591;
it also rebuilds `billing_events` to allow the outcome `domain-lapsed`),
`0011_report_alerts.sql` for the team's one email per reported site a day,
`0012_agent_revocations.sql` for AI agents a creator disconnected and
`0013_agent_changes.sql` for what AI agents changed in a draft, for the
Publish screen (`0015_agent_page_changes.sql` adds design, layout,
sharing and policy link changes), `0016_agent_requests.sql` for what agents asked
to do beyond the draft and each creator's Ask or Allow choice per group
(`0043_agent_request_routing.sql` adds who each request waits on, the
`selling` group, the agent's name and who decided, #786), `0014_agent_uploads.sql` for the pictures agents
copied in, by their request key ([AGENTS.md](AGENTS.md)), and
`0017_selling.sql` for selling's records and switches (#186),
`0018_terms_fee_versions.sql` for the fee kept with a Seller terms consent
(#198), `0019_video_covers.sql` for the copies of YouTube's covers kept
at publish (#262), `0058_kept_pictures.sql` for the copies of pictures from
other sites kept at publish, `0020_form_answers.sql` for the answers a form
section takes on a live page (C7), `0021_site_fonts.sql` for fonts
creators upload (C11), `0022_billing_events.sql` for Buildbase's billing
events and a page's billing hold (#282, [SITES.md](SITES.md#billing-events)),
`0023_sharing_look.sql` for a site's own sharing picture, browser bar
colour and icon (`sites.share_picture`, `bar_color`, `site_icon`, part of
the draft, [SITES.md](SITES.md#sharing-and-search)), and
`0024_page_stats_daily.sql` for page stats' daily totals (#460,
[ANALYTICS.md](ANALYTICS.md) section 7), and `0025_draft_saves.sql` for
who last saved each part of a draft (#437, [ROLES.md](ROLES.md)), and
`0026_showcases.sql` for showcase pages and their share links (#565,
[SITES.md](SITES.md#showcase-pages)), and `0028_showcase_claims.sql` for
claims and removed showcases (#566, #569), and `0029_page_badge.sql` for the
"Get your own page" badge switch (`sites.show_badge`, applies at once,
#8) and the billing log's `badge-back` outcome, and
`0030_showcase_claim_history.sql` so a claim keeps who the page was made
for and by, and `0032_inspired_by.sql` for `sites.inspired_by`, the live
page a new page came from through its badge (#8; read only as a count,
`inspiredCount`), and `0033_site_referral.sql` for `sites.referral_code`
and `referral_clicked_at`, the affiliate whose `?ref=` link brought a new
page (set once at Make a page by `setReferral`, never shown in the app), and
`0034_showcase_claim_hold.sql` for `showcase_claims.held_until`, the
one-claimer-at-a-time hold on a showcase, and `0045_discarded_drafts.sql`
for the draft kept when its changes are discarded (`discarded_drafts`) and
`agent_changes.discarded_at` (#1061, [SITES.md](SITES.md#publishing)), and
`0046_discarded_live.sql` for `discarded_drafts.live_version`, the
version that was live at the discard (#1062), and
`0047_link_card_refresh.sql` for `link_card_reads`, what the link-card
refresh last read for each link card, and `draft_saves.via` 'refresh' (#5,
[SITES.md](SITES.md#link-card-refresh)), and
`0093_answers_keep_days.sql` for `sites.answers_keep_days`, how long a page
keeps its form answers when its owner chose a time (#663, applies at once),
`0094_selling_groundwork.sql` for `site_sellers` and for
`sites.first_order_at`, `close_reason` and `seller_country_asked` (selling,
below), `0100_order_origins.sql` for `order_origins`, where each order came
from (below; 0095 to 0099 are left for work already open),
`0101_search_console_code.sql` for `sites.search_console_code`, Google
Search Console's code on a live Home (#1620, applies at once),
`0103_showcase_removed_link.sql` for `showcase_takedowns.link_hash`, the
share link a showcase was removed from ([SITES.md](SITES.md#showcase-pages)),
`0102_search_engines_told.sql` for `sites.search_told`, what search engines
were last told of a site (#1620),
`0048_discarded_by_agent.sql` for `discarded_drafts.agent_client`, the AI
agent that made the discard for its creator, NULL for a person's (#1083,
[AGENTS.md](AGENTS.md#discarding-draft-changes-1083)), and
`0049_affiliate_badge.sql` for `affiliate_codes`, each person's own Levuche
affiliate code as Buildbase last gave it, and `sites.badge_ref`, the owner's
code the live badge carries, and `0051_copied_from.sql` for
`sites.copied_from` and `copied_by`, the permanent showcase a page is a
quick copy of and who made it, so a second "Make a page like this" opens
the same copy (#1110, `setCopiedFrom`, `ownCopyOf`), and
`0052_move_tickets.sql` for `move_tickets`, a guest's one-time ticket to
move their page into the account they already have: the SHA-256 of the
secret the cookie holds, the guest's and page's ids, 30 minutes to use it,
and who used it and where the page went (#1112, `src/lib/move-ticket.ts`),
and `0053_guest_cleanup.sql` for `sites.guest_owner`, the Buildbase id of
the guest who made a page, so the pages an idle guest leaves behind are
freed when Buildbase removes them (#1113, `src/lib/guest-cleanup.ts`); it
also rebuilds `billing_events` to allow the outcome `freed` and keep
`user_id`, the account an account event names, and
`0054_agent_footer_changes.sql`, which makes `agent_changes` again so an
AI agent's change to the site's own footer has a kind of its own,
`footer`, and no longer counts as a policy link change (#1171), and
`0055_selling_events.sql` for `selling_events`, Buildbase's order, payout
and seller events (#351, `src/lib/selling-events.ts`, [SELLING.md](SELLING.md)),
`0056_tip_messages.sql` for `tip_messages`, a fan's optional private
message with a tip (#361, #342 decision 2.a; `src/lib/selling/tips.ts`),
and `0066_shipped_products.sql` for `sale_confirmations.choices`, every
price a shipped product's Put on sale press showed (`variant:price:amount`,
sorted; null for anything not shipped), and `policies.topic` (#349, #399).
`0065_buyer_emails.sql` holds the emails creators write to buyers (#279,
[SELLING.md](SELLING.md#emails-to-buyers-279)), and
`0104_news_and_reminders.sql` the people who signed up for them and
the reminders of unpaid checkouts. `0105_cancellations.sql` is for
`cancellations`, what creators cancelled within 14 days of paying Levuche
([SITES.md](SITES.md#cancelling-within-14-days)): Buildbase ids only, and
kept when the page is removed for good, as a payment's record.
`0107_memberships.sql` adds what a Membership's sale card showed, and
`0108_member_notices.sql` is for `member_notices`, what a membership's
events still have to do ([SELLING.md](SELLING.md#memberships-emails-and-ends-385)).
`0113_member_stops.sql` adds who ended many memberships at once to it.
`0116_courses.sql` is for creators' courses, the eleven tables starting with
`course` ([COURSES.md](COURSES.md#tables) has a line for each), and
`0117_course_selling.sql` adds what a course's sale card showed and lets
`ops_flags` hold more than selling's switch (`courses`).
`0118_course_files.sql` adds since when nothing shows a lesson's file, and
`course_limits`, a page's own limits where the team gave it others.
`0114_page_tools.sql` adds the tools on a page, who changed them and the
team’s stops ([SITES.md](SITES.md#tools-on-a-page)).
`0111_buyer_erasures.sql` is for `buyer_erasures`, which buyers' orders
were forgotten after Buildbase erased the buyer
([SELLING.md](SELLING.md#buyers-buildbase-erased-1572)).
`0106_discount_codes.sql` is for `sites.codes_until`, until when the page
has a discount code that works (#263; null for none): the codes themselves
are Buildbase's ([SELLING.md](SELLING.md#discount-codes-263)).
`0073_lookup_indexes.sql` adds no data, only indexes for reads that went
through a whole table to find one page's rows: a policy's versions, the
addresses a page holds and its reports:

| Table                    | One row per                                                                                                                                                                                                                                                                                                                              |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sites`                  | creator site (one per Buildbase workspace): status, live version, its policy links                                                                                                                                                                                                                                                       |
| `showcase_links`         | share link of a showcase page (#565): token SHA-256, the token (0039, shown again to the team), who made it, when it ends (never since 0041; one per showcase)                                                                                                                                                                           |
| `showcase_claims`        | claim of a showcase page (#566): who, their new workspace, the team's old one, 'paying', 'claimed' or 'lost' (paid too late: refund it)                                                                                                                                                                                                  |
| `move_tickets`           | guest's ticket to move their page into the account they already have (#1112): the secret's SHA-256, the guest, the page, its workspace, 30 minutes, used once                                                                                                                                                                            |
| `leads`                  | creator the Levuche team researches (0040): name, niche, status and why, priority, research batch, last contacted, its page (`site_id`, one lead per page) and the showcase check (0042)                                                                                                                                                 |
| `lead_accounts`          | social account of a lead: platform + normalized handle (unique), profile link, followers and where from                                                                                                                                                                                                                                  |
| `lead_events`            | change to a lead: what, from, to, who, person or agent or system (0042: claimed and expired from the showcase; pages, showcases and share links, never a token); append-only, goes only with its lead                                                                                                                                    |
| `research_batches`       | research request: the brief in the team member's words, who, when                                                                                                                                                                                                                                                                        |
| `handles`                | name on levuche.page: a site's current one, an old one held for a while, or reserved                                                                                                                                                                                                                                                     |
| `pages`                  | page of a site's draft: address, title, order, home, hidden, removed at next publish                                                                                                                                                                                                                                                     |
| `blocks`                 | block on a page: its @levuche/ui type, settings and reading order                                                                                                                                                                                                                                                                        |
| `layouts`                | page and screen (phone, tablet, desktop): where each block sits on the grid                                                                                                                                                                                                                                                              |
| `versions`               | publish: the whole site as published, with a note, who published it and when, and the @levuche/ui it went out with (`ui_version`, 0057, #1177)                                                                                                                                                                                           |
| `reports`                | visitor's report: reason, details and a copy of the live version at that moment                                                                                                                                                                                                                                                          |
| `moderation_log`         | pause, unpause, closed reports or creator's appeal: who, when and why                                                                                                                                                                                                                                                                    |
| `files`                  | uploaded picture: its site, type, size in bytes and pixels; the bytes are in R2                                                                                                                                                                                                                                                          |
| `site_fonts`             | uploaded font: its site, kind (WOFF2, WOFF, TrueType or OpenType), size in bytes, what the file says (family, weights, italic, axes, scripts; app#1146) and who ticked its licence; the bytes are in R2 under `fonts/<id>`                                                                                                               |
| `font_uploads`           | font upload (app#1144): its site, status (waiting, checking, done or refused), size promised, the creator's chosen name, weight and style, who ticked its licence, and once done the kept font and its face (or once refused, why); the file waits in R2 under `font-uploads/<id>`. Counts a page's uploads an hour; cleared after a day |
| `uploads`                | upload address not yet used: the hash of its token, the site, type and size promised                                                                                                                                                                                                                                                     |
| `policies`               | policy a creator writes: its kind, place in the footer, and when it was removed                                                                                                                                                                                                                                                          |
| `policy_versions`        | policy's draft (at most one) or published version: title, address, text, note                                                                                                                                                                                                                                                            |
| `version_policies`       | pin: which version of each policy a page version shows                                                                                                                                                                                                                                                                                   |
| `page_addresses`         | address a site's page went out at (0090, #22), so an old one sends visitors on to where the page is now; written at each publish                                                                                                                                                                                                         |
| `short_links`            | short link at `/go/<name>`: where it goes, its tracking tags and its clicks                                                                                                                                                                                                                                                              |
| `report_alerts`          | reported site and UTC day the team was emailed about; cleared after a week                                                                                                                                                                                                                                                               |
| `agent_revocations`      | creator and AI agent: when the agent was disconnected; older tokens are refused                                                                                                                                                                                                                                                          |
| `agent_changes`          | a section an AI agent added, changed or removed, a page it reordered or laid out, the design, sharing or policy links (0015), or the site's own footer (0054)                                                                                                                                                                            |
| `draft_saves`            | site and part of its draft (a section, the design, the footer, a short link…): who last saved it, by hand, through an AI agent or by the link-card refresh, and when                                                                                                                                                                     |
| `discarded_drafts`       | site: the draft as it was when all or one part of its changes was last discarded (#1061, #1062); put back only while `draft_changed_at` is what the discard left and `live_version` is still live                                                                                                                                        |
| `agent_uploads`          | site and request key: the picture an agent's upload_picture kept                                                                                                                                                                                                                                                                         |
| `agent_requests`         | creator, agent and request key: something an agent asked to do beyond the draft, its summary, status and outcome, who it waits on and who decided (0043) (30 days)                                                                                                                                                                       |
| `agent_settings`         | creator and group (live, manage, delete, team): "ask" or "allow"; no row means ask, buying always asks                                                                                                                                                                                                                                   |
| `consents`               | agreement a creator accepted for a page (the Seller terms): version, hash of the text shown, the fee rule shown and its hash, when, country, the agent's request it came from (0043); insert-only                                                                                                                                        |
| `sale_confirmations`     | Put on sale press on a section: the card shown (item, variant, price, amount, currency, type, a shipped product's every price as `choices`), fee rule hash, the agent's request it came from (0043), and a service's packages, deposit, delivery time and questions as one text (0080), or a membership's tiers (0107); insert-only      |
| `site_sellers`           | Buildbase seller: the site it sells or sold on, from when and until when (0094); never deleted                                                                                                                                                                                                                                           |
| `version_sales`          | pin: which Put on sale presses a page version carries                                                                                                                                                                                                                                                                                    |
| `buyer_consents`         | buyer's consent on /buy (the digital-content waiver; `seller-news`, a yes to the seller's emails, #279; `card-on-file`, a yes to the card being charged the rest of a deposit, #348; `start-now`, a UK buyer's to work starting at once; `renews`, #382): order, section, wording version; once per order; no buyer details              |
| `order_origins`          | order started on /buy: the page, section and version it came from, its Put on sale press, the page's language, the seller, and the policies and "Buying from a creator" shown, by version and text hash (0100); no buyer details; insert-only                                                                                            |
| `tip_messages`           | order of a tip that came with a fan's message (#361): page, the message (1 to 300 characters), when; written after checkout starts; no email or name; goes with the page                                                                                                                                                                 |
| `buyer_emails`           | email a creator wrote to buyers (#279): subject, message, seller's name, who it was for (`audience`), where it stands, when it may start                                                                                                                                                                                                 |
| `buyer_email_recipients` | copy of one: the order, or the sign-up (`person`), that said yes and when, where it stands, tries, and a one-way hash of page and address once sent; its id is the stop link's code; no address or name                                                                                                                                  |
| `buyer_email_stops`      | buyer who asked a page to stop, by that hash, and when                                                                                                                                                                                                                                                                                   |
| `member_notices`         | email about a membership, or end to ask Buildbase for (#385): its event or day, the kind, Buildbase's subscription, when, tries, when it was done and, for many ended at once, who did it; no address                                                                                                                                    |
| `checkout_reminders`     | unpaid checkout whose buyer asked for one reminder (#279): the order, when they asked, where it stands, tries, and the same hash once sent; its id is the stop link's code; no address                                                                                                                                                   |
| `buyer_erasures`         | part of an erasure at Buildbase whose orders were forgotten (#1572): its run and part, how many orders, whether the webhook or the nightly look heard of it, and when; no order, name or address; without a row it is still to do                                                                                                        |
| `ops_flags`              | the team's switch for every page at once: `selling`, the kill switch, and `courses` (0117), both off until turned on                                                                                                                                                                                                                     |
| `selling_switches`       | flip of one of those switches or of a page's place in the selling pilot: which, to what, who and when; insert-only                                                                                                                                                                                                                       |
| `video_covers`           | site and YouTube video: the copy of YouTube's cover a live page shows when the creator gave none (#262)                                                                                                                                                                                                                                  |
| `kept_pictures`          | site and address: the copy of a picture from another site a live page shows in its place (kept-pictures.ts)                                                                                                                                                                                                                              |
| `link_card_reads`        | link card in a draft: the link last read, when, misses in a row, and per field what the page gave and what the card held from it (#5)                                                                                                                                                                                                    |
| `affiliate_codes`        | signed-in person (Buildbase user id): their active Levuche affiliate code, or none, as read from Buildbase with their own session, and when                                                                                                                                                                                              |
| `owner_programs`         | a page owner's own affiliate program (Buildbase program id, app#1018): the page it is for, as Buildbase listed it for the page's workspace, when, and whether anyone could join it then (`is_open`, 0084: the page's footer links `/affiliates` while one is)                                                                            |
| `fan_agreements`         | someone agreeing to the terms for sharing a creator's page, for one program, before joining it (0068, app#1018): who, version, hash of the text shown, country, when; insert-only                                                                                                                                                        |
| `buyer_access`           | signing in as a buyer on a page (0091, #381): keyed hashes of links used, cookies signed out of and links sent this hour, and when each stops mattering; no email                                                                                                                                                                        |
| `live_reads`             | live section on a live page: what its link names, what was read from it since the publish, when that last changed, when it is read next and misses in a row (0092, #253)                                                                                                                                                                 |
| `form_answers`           | visitor's send through a form section: page, block, live version, the checked answers, how passing them on went; no IP or cookie (C7)                                                                                                                                                                                                    |
| `news_signups`           | newsletter sign-up asked to confirm by email (#279): its answer, a one-way hash of page and address, when it was asked and confirmed; its id is the confirm link's code; goes with the answer                                                                                                                                            |
| `event_addresses`        | address of another app a page sends events to (0109): which events, its secret (whole, as signing needs it; shown once) with when it was made and whether it only signs or is sent along (`check_by`, 0112), who added it, since when it fails, when it stopped and when its team was told; five a page                                  |
| `event_sends`            | event to one of those addresses: its name, the answer or Buildbase event it is about, ids and states only, tries, the next one and what the other app answered; kept 30 days, goes with the address                                                                                                                                      |
| `page_tools`             | tool a page's owner turned on by its ID (0114, [SITES.md](SITES.md#tools-on-a-page)): which, the ID (public, never code), on or off, who pasted it and when                                                                                                                                                                              |
| `page_tool_changes`      | change to a page's tools (0114): which tool, what was done, who and when; not the ID                                                                                                                                                                                                                                                     |
| `page_tool_stops`        | stop the Levuche team set from `/staff/tools` (0114): every tool, one tool or one page's, why, who and when; no row means they run                                                                                                                                                                                                       |
| `page_tool_tests`        | page's test link for its tools (0114), one a page, for a day: its code, the workspace, who made it and when it ends                                                                                                                                                                                                                      |
| `page_tool_wishes`       | page whose owner asked for tools without a domain (0114), once each                                                                                                                                                                                                                                                                      |
| `email_tools`            | email tool a page sends its newsletter sign-ups to (0115), one of each: its sealed key (`src/lib/email-tool-keys.ts`) and that key's last 4 characters, the account's name, the list, if the tool asks people to confirm, why it stopped, when it gave up on some and when we told its team; goes when the page is deleted or claimed    |
| `email_tool_sends`       | newsletter sign-up on its way to one of those tools (0115): the answer's id, never the email, a one-way hash of page and address while it may still go, tries, the next one, until when a Worker has it and what came of it in a word; kept 30 days, goes with the tool                                                                  |
| `summary_stops`          | person who turned a summary email off for a page (0110): which of `edits`, `week` and `month`; no row means they get it                                                                                                                                                                                                                  |
| `summary_runs`           | summary email that was made for a page (0110): which kind and the first day of what it was about, so it goes once; kept 60 days                                                                                                                                                                                                          |
| `billing_events`         | Buildbase billing or account event, by its id: name, workspace or user, site, add-on feature, reason and what the app did; replays change nothing; insert-only (#282, #1113)                                                                                                                                                             |
| `cancellations`          | purchase from Levuche its creator cancelled within 14 days (0105): page, who, the grant, when paid and asked, and how it was settled (`refunded` or `closed`)                                                                                                                                                                            |
| `selling_events`         | Buildbase selling event by its id: name, time, site, order, payout or seller id, one word of state, whether a page matched; never the buyer; replays change nothing; insert-only (#351)                                                                                                                                                  |

A site's status is one of `unpublished`, `live`, `offline` (taken down by
the creator, or by Levuche when Buildbase took its payment back:
`sites.billing_hold` then holds Buildbase's reason, #282), `paused` (by the
Levuche team) or `deleted`. Any change to a
page, block or layout moves the site's `draft_changed_at` (by triggers), so
a live site whose draft is newer than its live version shows as "live with
draft changes".

Deleting a site (#26) sets it `deleted` at once and keeps everything for
30 days (`RESTORE_DAYS`), its address included, so it can be brought back
with the status it had. After that, `purgeDeletedSites`
(`src/lib/delete-site.ts`) removes its pages, blocks, layouts, versions,
pictures (rows and R2 bytes), upload addresses, kept video covers, reports, policies, short links and form answers, and deletes its
handle, so the address is free. The `sites` row stays, emptied, with
`purged_at` set, so the moderation log keeps its history. There's no
scheduled job: a site's overview calls it after answering, a few sites at a
time. The Buildbase workspace is deleted when one of its admins next opens
the app (`listSites`), since only their session can. A site with a product that
was ever put on sale (a row in `sale_confirmations`), or with a first order
(`first_order_at`), is never emptied, and
its workspace is never deleted, because buyers keep what they paid for.

Policies (#10, `src/lib/policies.ts`, `src/lib/policy-store.ts`) have
versions of their own. A draft is edited freely; publishing it gives it
the next number, a date and an optional note, and a trigger refuses any
change to it after that ("Start a new version" copies it into a draft).
Title, description, address and text are on each version, so a page
version that pins one shows exactly what was published. The text is
@levuche/ui's rich text format with headings, never HTML. A page has at
most 30 policies and one each of privacy, terms, refund and notice, and
one Shipping and returns policy, kept as kind `other` with the topic
`shipping` (`0066_shipped_products.sql`) and read as the kind `shipping`
(`POLICY_KIND` in `src/lib/policy-store.ts`). A
removed policy goes for good unless an older page version pins it; then it
stays, hidden, for going back to that version.

Short links (#30, `src/lib/short-links.ts`, `src/lib/short-link-store.ts`)
aren't part of a version: a change works at once while the site is live.
A name is small letters, digits and dashes, unique on its site and fixed
once made; the target is a full https address that `isSafeHref` passes,
never another `/go/` link on levuche.page. A site has at most 50. The
sites Worker reads one by name (`shortLinkFor`) and adds to its `clicks`
(`countClick`), the one write it makes.

Selling (#186, `src/lib/selling/`) keeps what a creator and a buyer
agreed to, and nothing else. `consents`, `sale_confirmations`,
`buyer_consents`, `order_origins` and `selling_switches` are insert-only: triggers abort any
UPDATE or DELETE, and `siteStore(...).selling` has no method that changes
or removes a row. Purging a deleted site keeps them (only its
`version_sales` pins go with its versions). No row holds an IP address or a
buyer's email, name or address. Agents never write them: `consents.via` can
only be `dashboard`, and a write with an agent actor is refused with 403
(`AgentRefused`). When the person confirmed an agent's request in the app,
the row keeps that request's `request_id` and the agent's `agent_name`
(#786); the person is still the one who agreed. Whether a press or an acceptance still holds is worked
out each time (`src/lib/selling/current.ts`), never stored. Publishing a
page that puts things on sale pins the Put on sale presses it went live
with in `version_sales` (#192); a policy republish carries the live
version's pins over.

Three switches decide whether a page sells: the deploy's `SELLING=on`
setting, the page's `sites.selling_allowed` (on for every page unless
staff turned selling off for it on `/staff`; new pages start on, and
migration 0050 turned it on for pages made before, except any staff had
taken out) and the kill switch `ops_flags.selling` (staff, for every page;
off when its row is missing). Selling sections show in the editor with the
first two; orders are taken only with all three. `sites.seller_ref` is the
page's seller in Buildbase and `sites.selling_holder` its pinned holder
(plan D3); pausing a page also pauses that seller when there is one.
`setSeller` (`src/lib/selling/switches.ts`) writes `seller_ref`, who sells
now, and `site_sellers`, who sold when, in one batch; Start selling calls it
once Buildbase has a seller. `sites.first_order_at` is the day of the first
order, paid or free: `noteFirstOrder` (`src/lib/selling/first-order.ts`)
writes it once, on `order.paid` and on a free claim's answer, and it never
moves. An order paid after the page was deleted brings the page back as
offline, with `close_reason` `owner_deleted`. `seller_country_asked` has no
writer yet.

`tip_messages` (0056) is the one place selling keeps something a buyer
wrote: the optional message a fan leaves with a tip on `/buy`, up to 300
characters, by Buildbase order id. The buy page writes it only after
Buildbase answered the checkout with an order; nothing else writes it. Only
Selling > Orders reads it, for someone who may see the page's sales
(`seeSales`), and shows it only beside an order Buildbase says is paid now,
so a refund hides it. It is never on the live page, in a log, in analytics
or in any AI agent's tool. It is not a record: purging a deleted site
deletes its rows. When Buildbase erases a buyer it says which orders were
theirs, and their messages go with the rest
([SELLING.md](SELLING.md#buyers-buildbase-erased-1572)).

`service_orders` and `order_answers` (0081) keep what a buyer of custom work
answered (#395), because Buildbase's guest checkout has no field for it.
`service_orders` has the Buildbase order id, page, section, service and
package names, the delivery time the buyer was told, and the token that
opens the buyer's own order page (for the "your order is ready" email, never
shown or logged). `order_answers` has each question as it was asked and its
answer, up to 2000 characters. `service_orders` also has how the work is
going (0082): when it was paid, is due, started, delivered, turned down and
refunded, the creator's notes, and the delivered link and file (its bytes
are in R2 under `service-files/`). The buy page writes both together, after
Buildbase answered the checkout and before the buyer pays. No name, email or
address is kept, though a buyer may type one in an answer. Only someone who
may see the page's sales (`seeSales`), and the buyer on their own order page,
may read them, and no agent tool does. Purging a deleted site deletes them
and the delivered files. The daily job deletes answers 180 days after
delivery or a refund, and the whole row of a checkout nobody paid after 2
days. `service_mails` (0083) says which email went for which order, and
nothing else. `member_notices` (0108) says which email about a membership
went, or which end is still to be asked for: ids, one word and times. The
daily job deletes a row after 90 days, but keeps one that ends a whole
membership's or page's members, with the Buildbase id of who pressed
(`made_by`, 0113), while it holds.

`buyer_emails`, `buyer_email_recipients` and `buyer_email_stops` (0065) hold
no buyer's address or name: a copy names an order, and the address is read
from Buildbase as it's sent. What's kept of it is a SHA-256 of the page's id
and the address, so a stop outlives the order it came with. They aren't
records: purging a deleted site deletes their rows.

`page_stats_daily` holds one row per site, UTC day, kind (`view`,
`click`, `link`), dimension (`total`, or one of `DIMENSIONS` in
`src/lib/page-stats.ts`) and value, with its count: the top 50 values a
day and the rest as `(other)`, written by the sites Worker's nightly job
(`runRollup` in `src/lib/page-stats-rollup.ts`, 03:00 UTC) with
`INSERT … ON CONFLICT DO UPDATE`, so a re-run is safe. Only totals: no
time of day, nothing about one visit. Rows older than 25 months are
deleted by the same job (D4), and a purged site's go with it.

`affiliate_codes` (0049) keeps each person's own Levuche affiliate code
(upper case) or none, read on the server from Buildbase's `/me/affiliates`
with their session (`src/lib/my-affiliate.ts`), never from the browser:
when they join, open /affiliates, or open Home or Settings with a row older
than six hours. `sites.badge_ref` is the copy the sites Worker reads: the
workspace owner's code only, set on every page whose workspace Buildbase
says they own (`setBadgeRefs`), on a new page (`takeBadgeRef`) and on a
claimed showcase; never on a showcase. NULL means the badge carries no
`ref`.

Form entries get their own table in a later migration.

## Two groups of tables

The tables that grow with orders (`SELLING_TABLES` in
`src/lib/selling/db.ts`: `order_origins`, `buyer_consents`, `selling_events`,
`tip_messages`, `service_orders`, `order_answers`, `service_mails`, `member_notices` and the `buyer_email*`
ones, `checkout_reminders` and `buyer_erasures` today) may get a database of their own when this one grows large. So
that the move is small, the two groups are kept apart from now on:

- All code reaches the selling tables through `sellingDb(env)`, and calls
  what it answers `selling`. A function that needs both groups takes the
  `env` (in the app, `databases()` in `src/lib/sites.ts`).
- No statement names a selling table and any other table together, and no
  `batch()` holds both. Read one, then the other, by the site's id.
- A change over both writes the selling tables first and the others last,
  and can run again.
- `sites`, `consents`, `sale_confirmations`, `version_sales`,
  `owner_programs`, `booking_feeds` and `buyer_access` aren't in the group:
  they grow with sellers' own presses, and some are written in the same
  batch as a publish.
- A row an order leaves names its seller as well as its site, since a site
  can have another seller one day. A later migration adds `seller_id` to the
  six tables of `SELLER_ROWS`; the code works before and after it. The
  stores add the column's part with `sellerPart`, which asks once whether it
  is there and refuses a row without a seller; the seller comes from
  `sellerOf` (`src/lib/selling/seller-rows.ts`; `sellerForRow` asks only
  once the column is there): `sites.seller_ref`,
  else the one Buildbase's checkout answered, which the site then keeps. The
  sites Worker's 03:00 run fills rows written without one
  (`sites/src/fill-seller-ids.ts`) for a site that only ever had one seller,
  and logs the ids of the others as `unsure`. The same migration adds
  `text_hash` to `buyer_consents`, the hash of the words ticked
  (`src/lib/selling/consent-texts.ts`); a yes is kept without it until then.
- `order_origins` is written by the buy page alone (`recordOrderOrigin`,
  `src/lib/selling/order-origins.ts`), once Buildbase made the order. The
  row can't be changed, so one that can't be whole isn't written: it's
  logged and the sale goes on. Nothing reads it yet.

In tests, `addSellerColumn` (`src/test/seller-column.ts`) puts that column
there. `groupedD1` (`src/test/selling-groups.ts`) stands in for D1 and
throws on a statement or a batch over both; the end-to-end tests run on it
too. `src/lib/selling/selling-db.test.ts` reads every SQL text of the app,
the sites Worker and the scripts for the same, and for a selling table asked
past `sellingDb`.

## Reading and changing data

Every query goes through `siteStore(db, { workspaceId })` in
`src/lib/db.ts`, with the workspace the signed-in creator is working in.
It only ever sees that workspace's rows: another workspace's site reads as
not found and can't be changed. Don't query the tables by id alone
anywhere else. Two reads are the exception: `takenHandles(db, handles)`,
which answers only which of some public addresses are in use, for the
new-site form's live check, and `draftByPreviewToken(db, token)`, where the
private preview link's token is the key. Reports and pauses
(`src/lib/moderation.ts`) are the other exception: the public report form
reads only whether a handle is live, the staff screens read every site's
reports, and a creator's view of a pause is kept to their workspace.

Publishing copies the whole draft (pages with their title and description,
blocks, layouts, theme, tagging links and policy links) into
the next row of `versions` and points `live_version` at it, in one batch;
two publishes at once each get their own number. The same batch pins the
policies the creator ticked, each at its newest published version, in
`version_policies`. "Put it on my live page now" makes a new version from
the live one with only one policy's pin changed, so unfinished page edits
never go out. Rolling back only moves `live_version`, so the draft stays
as it is and the older version's policies come back with it.

`npm test` runs `src/lib/db.test.ts` against a local D1 with every
migration applied, and checks that one workspace can't read or change
another's rows, blocks and versions included (`addBlock`, `updateBlock`,
`moveBlock` and `removeBlock` keep a page's block positions numbered 0, 1,
2…).

The database tests don't apply the migrations themselves: `npm test` first
applies them once into a template local D1 (`src/test/d1.ts`, kept in the
system temp dir and named by a hash of `migrations/`, `wrangler.jsonc` and
the Wrangler version), and each test file copies it with
`migratedD1(dir)` before `getPlatformProxy`. A new D1 test does the same.
A changed migration makes a new template by itself.

## Changing the tables

For the learners' database, use `LEARNING_DB` for `DB` below, and
`migrations-learning/` for `migrations/`.

1. Add a migration, never edit one that has been applied:

   ```sh
   npx wrangler d1 migrations create DB short-name
   ```

2. Write the SQL in the new file, then `npm test`. Pull requests apply all
   migrations to a throwaway local database in CI.
3. Merging applies new migrations to the dev database before the dev app
   deploys; merging into `main` does the same for production
   (`.github/workflows/deploy.yml`). The deploy token needs D1: Edit
   ([DEPLOY.md](DEPLOY.md)).

For `npm run dev`, set up the local database once, and again after a new
migration:

```sh
npx wrangler d1 migrations apply DB --local
npx wrangler d1 migrations apply LEARNING_DB --local
```

## Scripts on a database

A script that copies, fills or counts rows runs only from the workflow
**Run a data script** (`.github/workflows/data-script.yml`: Actions > Run a
data script > Run workflow), so nobody needs a key on their own computer and
every run is written down. Choose the script and the database. Dev runs from
the `dev` branch, production from `main` only, and the owner presses that
one. Two runs on one database wait for each other.

- **It's a dry run unless the options say `--write`.** Run it once without,
  read the report, then run it again with it.
- **The log is public**, so it says only done or failed, which step, and the
  name of the report. Counts, ids and lists are in the report, at
  `scripts/<production|dev>/<time>-<script>.json` in a private bucket: the
  one `BACKUP_BUCKET` names for production, `levuche-files-dev` for dev. Open
  it with
  `npx wrangler r2 object get <bucket>/<name> --remote --pipe`.
- **Options are words and dashes only**, and a script refuses one it
  doesn't have.

| Script          | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `row-counts`    | Only reads: rows in each selling table, rows without a seller, and pages and sellers that don't name each other. Run it before and after a migration that touches these tables                                                                                                                                                                                                                                                                                                                                          |
| `archive-legal` | Keeps every text a person can agree to in the terms archive (docs/DEPLOY.md, Terms archive): every version levuche.com has listed and every hash `consents`, `buyer_consents`, `fan_agreements`, `sale_confirmations` and `order_origins` keep. Writes only to the archive, never to the database. Its report's `missing` is the owner's list. Every deploy runs it too, with `--deploy`                                                                                                                                |
| `fill-sellers`  | Gives pages that sold before 26 Dec 2026 their seller (`sites.seller_ref` and a row in `site_sellers`) and the day of their first order (`sites.first_order_at`), read from Buildbase. Fills only what is empty and never moves a day. Its report lists each page it changed, and under `withoutPage`, `emptied` and `otherSeller` what a person should look at. Run it before `WIND_DOWN` is turned on for that environment (docs/DEPLOY.md). Its key needs **read** on `marketplace_sellers` and `marketplace_orders` |

**A new script** goes on the list in its own pull request:

1. `scripts/<name>.mjs` calls `dataScript('<name>', work)` from
   `scripts/data-script.mjs`, which reads the database, the options and
   `--write`, keeps the log quiet and saves the report that `work` returns.
2. It writes only when `write` is true, and can run twice with the same end.
   It keeps the ids it changed in its report, so a change can be undone.
3. Its name goes in the workflow's list and in the table above. It tests
   with no option, with `--write` and a second time, like
   `src/test/data-script.test.ts`.

A script that asks Buildbase uses `BUILDBASE_SCRIPTS_TOKEN`, a key that only
reads. Until that is saved in the `development` and `production`
environments, the workflow gives it the environment's `BUILDBASE_API_TOKEN`.

## Backups and restoring

D1 keeps every change for 30 days on the Workers Paid plan, 7 on Free
(Time Travel). To put a database back to
how it was at a moment in that time, from a machine signed in to the
levuche.com account (`npx wrangler login`):

1. Pick the moment, in UTC, and check it:

   ```sh
   npx wrangler d1 time-travel info levuche-app --timestamp=2026-11-26T10:00:00Z
   ```

2. Restore it (`levuche-app-dev` for dev). This replaces the whole database:

   ```sh
   npx wrangler d1 time-travel restore levuche-app --timestamp=2026-11-26T10:00:00Z
   ```

3. Keep the "previous bookmark" it prints. Restoring with
   `--bookmark=<that bookmark>` undoes the restore.

The learners' database is `levuche-learning` (`levuche-learning-dev` for dev),
and is restored apart from the other. Then:

1. Buyers erased since that moment are back in it, while the app's database
   says they were forgotten. Take those rows out, and the night's look at
   Buildbase's list forgets them again:

   ```sh
   npx wrangler d1 execute levuche-app --remote --command "DELETE FROM buyer_erasures WHERE done_at >= '2026-11-26T10:00:00.000Z'"
   ```

2. Purchases and refunds since then are missing. Nobody was sold a course
   Buildbase doesn't know of, so they are read again from there: a job of the
   courses' part does it (`toRecheck`), not built yet. Until then, keep
   courses off for new buyers (`ops_flags.courses`).
3. Lessons done since then are gone. Nothing else has them.

### Nightly backups (#560)

Every night at 21:30 UTC the **Database backup** workflow
(`.github/workflows/backup.yml`, `scripts/backup-database.mjs`) exports
production's and dev's database, checks the export (`backupProblems` in
`src/lib/backup-check.ts`) and puts it, gzipped, at
`<production|dev>/<time>.sql.gz` in the private R2 bucket named by the
`BACKUP_BUCKET` repository variable. The check asks that every table in
`NEEDED_TABLES` is there, that `sites` has rows and that no table lost more
than half its rows since the night before. `<production|dev>/latest.json`
names the newest good copy and its row counts.

The learners' databases are copied after them, to folders of their own:
`learning-production/` and `learning-dev/`. Until the first deploy made one,
that says "not made yet" and passes; once there was a copy, a missing database
is a failure. What must be in it is `LEARNING_NEEDED_TABLES`.

Tables the app trims by itself are in `TRIMMED_TABLES` and their rows are
never compared: the nightly job forgets a checkout nobody paid after two
days, with its answers, so `service_orders` and `order_answers` can lose
half their rows in one night on a quiet database (#1666). So can
`tip_messages` and `buyer_email_recipients` when a buyer is erased (#1572).
A new nightly clean-up adds its table there in the same pull request.

A run that saved nothing or whose check failed is red, and so is one without
a bucket. A copy whose check failed is kept, with what was wrong and the
counts beside it in `<production|dev>/<time>.problems.json`, and
`latest.json` stays on the last good one. The run also opens the issue
**Database backup failed** (label `ops`), or adds a comment while it's open:
GitHub mails a failed schedule only to whoever last changed its time, so
watch this repository's issues.

When a check failed, read the `.problems.json` in the bucket (the dashboard
shows it on the object's page). Every later night compares with the same
`latest.json`, so the run stays red until the cause is gone: rows that
came back, or a change here for rows that left on purpose.

"couldn't export the database (Cloudflare code 10000)" means the key of the
`backup` environment can read D1 but not export it. An export locks the
database, so the key needs **D1 Edit**; **D1 Read** is enough only for the
size check.

The log and the issues are public: they say saved, failed and which step,
never a count, a size or what Wrangler said (`scripts/quiet-wrangler.mjs`).

The jobs run in the GitHub environment `backup`, with settings of their own
([DEPLOY.md](DEPLOY.md#workflow-settings)).

When a migration makes a table we can't lose, add it to `NEEDED_TABLES` once
the migration ran on production: the job runs from dev for both databases.
One that drops a table on purpose adds its name to `GONE_TABLES` in the same
pull request.

Owner setup, once: create a private R2 bucket (no public access, no
custom domain), add a lifecycle rule that deletes objects after the
number of days to keep, save the environment `backup`'s three secrets, and
set `BACKUP_BUCKET` to its name.

### Size

On Sundays at 22:30 UTC, and on every run by hand, the same workflow reads
the size of production's database (`scripts/database-size.mjs`) and compares
it with two lines, `sizeLinePassed`. Past one, the issue **The database
passed a size line** opens and names the line, not the size, and gets a
comment each week until it's below:

- **2 GB:** see which tables are the largest, and plan the move below.
- **3 GB:** the tables that grow with orders move to a database of their
  own. If `page_stats_daily` alone is over 2 GB, it moves first.

Cloudflare's end for one D1 database is 10 GB.

The learners' database is measured in the same run, with the same lines and an
issue of its own. There, `learning_events` and `play_progress` are the first
to look at: a course nobody may enter any more needs neither for long.

### Restoring a nightly copy

To restore from a nightly copy, on dev first:

```sh
npx wrangler r2 object get <bucket>/production/<time>.sql.gz --remote --file=backup.sql.gz
gunzip backup.sql.gz
npx wrangler d1 execute levuche-app-dev --remote --file=backup.sql
```

`d1 execute` adds to what's there, so restore into an empty database:
make one with `npx wrangler d1 create`, restore into it, compare its row
counts with `latest.json`, then point the Worker's `database_id` at it or
copy the rows you need. Delete the downloaded files when done.

A copy of the learners' database goes into a new, empty one the same way. The
deploy finds that database by its name, and D1 can't rename one, so give the
new one a name such as `levuche-learning-2`, and change the old name for it in
`scripts/learning-database.mjs`, `scripts/backup-database.mjs` and both
`wrangler.jsonc` files. The next deploy uses it. Then do the three steps for
the learners' database above.

For a copy outside Cloudflare, export the database:

```sh
npx wrangler d1 export levuche-app --remote --output=levuche-app.sql
```

The export holds creators' content, so keep it somewhere private and delete
it when done.
