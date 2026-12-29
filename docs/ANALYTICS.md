# Two-way analytics on creator pages

**Status:** being built (6 Dec 2026): app#456 and app#458 (schema v2,
visit sources, short-link sources and QR scans), app#457 (link pings)
app#460 (reader and nightly totals) and app#461 (Stats tab and Home
summary, built from the design system without a design#51 board) are in
code; see each
issue's pull request for the rest. Parent issue
[app#455](https://github.com/Levuche/app/issues/455), 13 child issues.
This file is the whole plan, so an agent or a person with no other context
can pick up any child issue from here. If the code and this file disagree,
check the code, then fix this file in the same pull request.

Issue numbers: `app#N` is `github.com/Levuche/app/issues/N`; likewise
`website#N`, `ui#N`, `design#N`.

"Two-way" means:

1. **Visits in.** Someone opens `maya.levuche.page` from an Instagram bio,
   a TikTok profile, a newsletter or a QR code. Record where the visit came
   from (UTM tags, the referring site, the social app's own browser).
2. **Clicks out.** On the page, every link a visitor presses (each
   section's links, buttons, social icons, short links, footer links) is
   counted, with which section it's in and where it goes. Links to other
   sites carry UTM tags automatically when the creator didn't add their own.

Both show to the page's team (owner, admin, editor, viewer) and to the
Levuche team (a staff growth view).

## 0. Start here (any agent, any child issue)

1. Read the repo's `CLAUDE.md`, then the shared skills `levuche-skills` and
   `levuche-map`, then `app-roles`.
2. Read this file's sections 3 (rules), 4 (event schema) and 10 (privacy),
   then the section your issue points to (table below).
3. Read the child issue on GitHub. Its "Done when", "How to test" and
   "Corner cases" are the acceptance list; this file is the background.
4. Check the owner decisions your issue needs (section 14). All were
   answered on 6 Dec 2026.
5. Load the skill for the code you touch: `app-sites` (sites Worker),
   `app-data` (D1, migrations), `app-editor-dashboard` (Stats tab, Home),
   `app-agents` (agent tools), `cloudflare` (Analytics Engine, tokens).
6. Branch `type/short-name` from `dev`, open the pull request into `dev`,
   fill "Roles and permissions", and update the matching skill and this
   file in the same pull request (`CLAUDE.md`, "The rule").

| Issue                                                        | What                                                                       | Repo    | Phase  | Sections here  | Needs                                         |
| ------------------------------------------------------------ | -------------------------------------------------------------------------- | ------- | ------ | -------------- | --------------------------------------------- |
| [website#199](https://github.com/Levuche/website/issues/199) | Privacy and creator terms wording (approved)                               | website | 0, now | 10, Appendix A | owner publishes in Buildbase with website#126 |
| [app#456](https://github.com/Levuche/app/issues/456)         | Where each visit comes from; stop counting prefetches, scripts, own visits | app     | 1      | 2, 4, 5, 12    | D2, D5                                        |
| [app#458](https://github.com/Levuche/app/issues/458)         | Short links: sources and QR scans                                          | app     | 1      | 4.2, 6, 12     | app#456                                       |
| [ui#233](https://github.com/Levuche/ui/issues/233)           | Block ids on live page wrappers as a tested contract                       | ui      | 1      | 2 (gap 4), 6   | —                                             |
| [app#457](https://github.com/Levuche/app/issues/457)         | Count each link pressed, with the link's `ping`                            | app     | 2      | 6, 10.3, 12    | D1, D9 (decided), ui#233                      |
| [app#460](https://github.com/Levuche/app/issues/460)         | Reader (SQL API) and nightly totals in D1                                  | app     | 2      | 7, 11          | D4, D8, owner token                           |
| [design#51](https://github.com/Levuche/design/issues/51)     | Board for the Stats tab and Home summary                                   | design  | 2      | 8              | D6                                            |
| [app#461](https://github.com/Levuche/app/issues/461)         | Stats tab and Home summary                                                 | app     | 2      | 8, 12          | app#460, design#51, D6                        |
| [app#459](https://github.com/Levuche/app/issues/459)         | Outbound link tags on by default, with page and section                    | app     | 3      | 6, 12          | D3                                            |
| [app#462](https://github.com/Levuche/app/issues/462)         | Links for your bios: tagged addresses and QR codes                         | app     | 3      | 5, 4.1         | app#456                                       |
| [app#463](https://github.com/Levuche/app/issues/463)         | AI agents can read page stats                                              | app     | 3      | 7, 10.3        | app#460                                       |
| [app#464](https://github.com/Levuche/app/issues/464)         | Staff growth view                                                          | app     | 3      | 9              | app#460, D7, D10                              |
| [website#200](https://github.com/Levuche/website/issues/200) | Say "clicks by source" again once it's true                                | website | 3      | 1              | app#458, app#461                              |

The prototype of the visit-source helpers and its tests (14 checks, pass
against `dev` at f8bb3f3) are in Appendix B: start app#456 from them.

---

## 1. What's tracked today (checked in code)

| What                      | Where                                                                                                | How                                                                                                                                                                                    | Kept                                                                               |
| ------------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Creator page views        | sites Worker, `sites/src/stats.ts` `record()`                                                        | one Analytics Engine point per counted GET, dataset `levuche_page_stats` (`_dev` on dev), binding `PAGE_STATS` (app#167)                                                               | site id, kind `view`, path, country, device class, referrer **host**, live version |
| Short link clicks         | sites Worker `/go/<name>`                                                                            | `+1` on `short_links.clicks` in D1 **and** an AE point of kind `click`                                                                                                                 | total per link in D1; AE point as above                                            |
| Short link UTM            | `short_links.source/medium/campaign`                                                                 | added to the **target** address on the 302                                                                                                                                             | —                                                                                  |
| Outbound link tags        | `taggedHref` / `tagOutboundLinks` (`src/lib/sharing.ts`), applied at render (`sites/src/render.tsx`) | `utm_source=levuche&utm_medium=referral`, only when the site's **Tag links** is on (`sites.tag_links`, default **off**), skips links with any `utm_` or `ref`, skips `sponsored` links | —                                                                                  |
| Links to Levuche          | `levucheLink`                                                                                        | `utm_source=levuche_page&utm_medium=creator_page&utm_campaign=<slot>&utm_content=<handle>`                                                                                             | seen in GA4 on levuche.com and the app                                             |
| Editor funnel             | app, `src/lib/editor-events.ts`, Buildbase `track()` → GA4 (app#166)                                 | after the creator's cookie choice                                                                                                                                                      | GA4                                                                                |
| levuche.com / app traffic | Buildbase web analytics, GA4, Clarity (off until keys)                                               | Buildbase tags + cookie banner                                                                                                                                                         | GA4 / Clarity                                                                      |

**Not tracked at all today:**

- Where a visit came from beyond the referrer host: UTM tags are thrown
  away on purpose (`stats.ts`: "never … the query string").
- Which link on a page was pressed. A live page runs **no script** (CSP
  `default-src 'none'`, `form-action 'none'`), and every press on a live
  page is a plain link with a real address (`no-script-sections.test.ts`,
  app#254), so only short links (which go through the Worker) are counted.
- Short link clicks by source: D1 keeps one total; the AE point has the
  referrer host but nothing reads it.
- **Nothing reads the AE data yet.** The overview has no views (app#27 open,
  R3); the only number a creator sees is a short link's total clicks.

**Wrong or stale claims found:**

- levuche.com home says short links show "clicks by source". That's
  being corrected separately; website#200 brings the claim back once
  app#458 and app#461 make it true.
- app#27 says "ui's blocks already report clicks and form sign-ups
  through Buildbase tracking". That's ui's `useBlockActions` (ui#10), a
  script listener. It can't run on live pages, which run no script, so it
  doesn't count anything on levuche.page.

## 2. Gaps the checks found (Appendix B tests)

1. **Prefetches count as views.** `isCountedVisit` looks only at the user
   agent. Chrome's prefetch and prerender (`Sec-Purpose: prefetch`),
   Safari's (`Purpose: prefetch`) and app link previews that send
   `X-Purpose: preview` look like a person. Social apps prefetch bio links,
   so Instagram traffic is likely overcounted today.
2. **Scripted clients count.** `curl/8.7.1` and `python-requests/2.32.3`
   pass `isCountedVisit`.
3. **The creator's own visits count.** "Open your page" from the app is a
   view like any other.
4. **The two page frames mark blocks differently.** The `beside` frame's
   wrapper is `data-grid-block="<block id>"` (ui `SiteGrid`); the `column`
   frame's is `data-page-block="<block id>"` (app `creator-page.tsx`).
   Anything that attributes a link to its section must read both.
5. **Possible gap:** Threads' in-app browser may identify itself only as
   `Barcelona` (its code name); `inAppBrowser()` looks for `Threads`.
   Check with a real Threads visit.
6. **QR codes can't be told from typed visits.** The QR for a short link
   encodes its plain address, so a scan arrives with no referrer, like
   "direct".

## 3. Design principles (unchanged from today)

- **No script, no cookie, nothing stored on the visitor's device** on
  levuche.page. So no cookie banner on creator pages, ever. Every count
  is made by the sites Worker from the request it already gets.
- **No personal data kept.** Never the IP, the full user agent, the
  referrer's path or query, query parameters other than the five `utm_*`
  tags, or an ad click id's value. UTM values are cleaned and anything
  that looks like an email or an id is replaced with `(id)`.
- **One store for raw events** (Analytics Engine, 3 months), **one for
  history** (daily rollups in D1, kept longer), read only by the app.
- **Counts are aggregates.** Owners and staff see totals and top lists,
  never a single visit.

## 4. Event schema v2 (Analytics Engine)

Kept in the same datasets. Blobs 1 to 5 keep today's meaning so old rows
still read; new fields are appended and `blob20 = '2'` marks the version.
Analytics Engine allows 20 blobs, 20 doubles, one index (96 bytes) and
16 KB of blobs per point, 250 points per request, kept 3 months
(Cloudflare limits page, read 6 Dec 2026).

| Field   | Meaning                                                                                                                                  | Example                    |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| index1  | site id (the sampling key)                                                                                                               | `5b0c…`                    |
| blob1   | kind: `view`, `click` (short link), `link` (a link on the page). Reserved for selling, not built: `buy_view`, `checkout_start` (app#354) | `view`                     |
| blob2   | path of the page (for `link`, the page the link is on)                                                                                   | `/`, `/shop`, `/go/spring` |
| blob3   | country (`request.cf.country`)                                                                                                           | `GB`                       |
| blob4   | `phone`, `tablet`, `desktop`                                                                                                             | `phone`                    |
| blob5   | referrer host only                                                                                                                       | `l.instagram.com`          |
| blob6   | utm_source (cleaned)                                                                                                                     | `ig`                       |
| blob7   | utm_medium                                                                                                                               | `bio`                      |
| blob8   | utm_campaign                                                                                                                             | `spring`                   |
| blob9   | utm_content                                                                                                                              | ``                         |
| blob10  | utm_term                                                                                                                                 | ``                         |
| blob11  | in-app browser: `instagram`, `facebook`, `tiktok`, `threads`, `snapchat`, `linkedin`, `pinterest`, `line` or empty                       | `instagram`                |
| blob12  | channel (derived, see 4.1)                                                                                                               | `instagram`                |
| blob13  | ad click id seen, never its value: `meta`, `google`, `tiktok`, `microsoft` or empty                                                      | `meta`                     |
| blob14  | link key: `<block id>.<n>` for `link`, `footer.<slot>` for footer links, the short link's name for `click`                               | `b_7Kq2.1`                 |
| blob15  | block type from the registry (`link`)                                                                                                    | `link-list`                |
| blob16  | target host (`link`, `click`)                                                                                                            | `shop.example`             |
| blob17  | target path, no query or fragment, max 200 chars                                                                                         | `/hat`                     |
| blob18  | link label: the creator's own words on the link, max 100 chars                                                                           | `Shop my hats`             |
| blob19  | how it was counted: `get`, `ping`, `redirect`                                                                                            | `get`                      |
| blob20  | schema version                                                                                                                           | `2`                        |
| double1 | live version number                                                                                                                      | `7`                        |
| double2 | reserved (was GPC; GPC and DNT visits are now not counted at all, see 10.3)                                                              | `0`                        |

Count with `SUM(_sample_interval)`, never `COUNT()`.

### 4.1 Channel: one word for "where from"

First rule that answers:

1. `?lv=self` (added by the app's own "Open your page" links) → `self`
   (left out of the owner's totals, shown as "Your own visits").
2. `?lv=qr` (encoded in Levuche's QR codes) → `qr`.
3. A `utm_source` the creator set → a known name (`ig`, `instagram` →
   `instagram`, `tt` → `tiktok`, `yt` → `youtube`, `newsletter`,
   `email` → `email`, …), else `email` when `utm_medium=email`, else
   `other`.
4. The social app's own browser (blob11).
5. The referrer host: the site's own host → `internal`; another
   `*.levuche.page` or levuche.com → `levuche`; known hosts →
   `instagram`, `facebook`, `tiktok`, `threads`, `youtube`, `x`,
   `linkedin`, `pinterest`, `snapchat`, `whatsapp`, `telegram`, `reddit`,
   `search`, `email` (webmail); any other host → `other`.
6. Nothing → `direct`.

The raw fields stay beside the channel, so the dashboard can show
"Campaigns" (utm_source / medium / campaign) and "Referring sites" too.

### 4.2 Example points

Instagram bio, iPhone, creator tagged their bio link:

```
GET https://maya.levuche.page/?utm_source=ig&utm_medium=bio&fbclid=IwAR0…
Referer: https://l.instagram.com/
User-Agent: … Mobile/15E148 Instagram 357.0.0.25.101 (iPhone15,3; …)
→ view  /  GB phone l.instagram.com | ig bio - - - | instagram instagram meta | - - - - - get 2 | v7
```

A press on the second link of a Link list, from Android Chrome:

```
POST https://maya.levuche.page/_c/7/b_7Kq2.1     (the link's ping)
Ping-From: https://maya.levuche.page/   Ping-To: https://shop.example/hat?utm_source=levuche…
→ link  /  GB phone - | - - - - - | - - - | b_7Kq2.1 link-list shop.example /hat "Shop my hats" ping 2 | v7
```

A QR scan of the short link `/go/spring`:

```
GET https://maya.levuche.page/go/spring?lv=qr
→ click /go/spring  US phone - | … | - qr - | spring - shop.example /spring-sale "spring" redirect 2 | v7
```

## 5. Visits in: how and when

- **When.** Exactly when a view is counted today (a person's GET of a
  live page or policy, cached or not, 304 included), plus the new filters:
  not when `Sec-Purpose`/`Purpose`/`X-Purpose`/`X-Moz` says prefetch,
  prerender or preview; not when the user agent is a known script client
  (`curl`, `wget`, `python-requests`, `node-fetch`, `axios`, `Go-http`,
  `okhttp` without a browser token, `Java/`).
- **How.** `stats.ts` reads the request URL's `utm_*` (any case), the
  `lv` marker, the ad click id names, the in-app browser, and derives the
  channel. The cache key already ignores the query string
  (`serve.ts`: key is handle/version/path), so tagged links don't split
  the cache, and the page's canonical address has no query, so search
  engines don't see duplicates.
- **Where the tags come from.** The creator puts them on the address in
  their bio (a "Links for your bios" helper makes them, app#462), Levuche
  adds `lv=self` and `lv=qr` itself, and ad platforms add click ids.
- **Not done:** unique visitors. With no cookie and no IP, a reload is
  another view. The dashboard says "views", not "visitors". A cookie-less
  estimate (a daily hash of IP and user agent with a salt thrown away
  each day) is an owner decision with legal review (D2).

## 6. Clicks out: how and when

Every press on a live page is a link (app#254), so counting links covers
every section's clicks. Three kinds:

| Link                                                                    | Counted by                                    | Exact?                    |
| ----------------------------------------------------------------------- | --------------------------------------------- | ------------------------- |
| Short link `/go/<name>`                                                 | the Worker's redirect (today)                 | yes                       |
| Any other `http(s)` link in a section, social icons, buttons            | the link's `ping` attribute (recommended, D1) | most browsers (see below) |
| Footer links (creator's policies, Made with Levuche, Report)            | `ping`, key `footer.<slot>`                   | as above                  |
| `mailto:`, `tel:`, `sms:`, WhatsApp/`intent:` and calendar downloads    | `ping` where the browser sends it             | as above                  |
| In-page jumps (`#faq`), `<details>` toggles (FAQ, Add to calendar menu) | not counted (no request is made)              | —                         |
| Play on a player's cover (YouTube, Spotify, Amazon Music and the rest)  | not counted since ui 0.30.0 (see below)       | —                         |

**Plays aren't counted (app#1223, 21 Dec 2026).** Until ui 0.30.0 a
player's cover on a live page was a link to the player's own site, so a
press on it was counted by its `ping`. Now the cover is the `<summary>` of
a `<details>` and the player loads on the page itself, straight from the
player's site: no request reaches the Worker, so nothing is counted, and a
page's "what they press" list shows fewer presses for its players from
that release on. The link kept inside the player for a browser that can't
load it still pings, as does a Twitch video's cover, which stays a link.
Counting plays would need a request to the page's own host when the
`<details>` opens (for one, a lazy picture inside it), which is a ui
change and a privacy question of its own; not planned.

**How `ping` works.** `<a href="https://shop.example/hat" ping="/_c/7/b_7Kq2.1">`.
When the visitor follows the link, the browser sends a `POST` (body
`PING`) to the ping address on the page's own host, with `Ping-From` and
`Ping-To` headers. The link itself is untouched: hovering shows the real
address, there's no extra hop, search engines see a normal link. No
script runs. The CSP needs `connect-src 'self'` (MDN: connect-src
governs `<a ping>`); scripts stay blocked.

**Who sends pings** (caniuse, read 6 Dec 2026, ~95% of global use):
Chrome, Edge, Safari and iOS Safari, Samsung Internet, Android Chrome,
and the WebKit and Chromium web views Instagram, TikTok and Facebook use.
**Not** Firefox (off by default) and browsers or blockers that turn
"hyperlink auditing" off (Brave, uBlock Origin's default). So clicks
undercount by a few percent, mostly on desktop. The dashboard says so in
one line, and points to short links for an exact count: the total in
Settings (D1) counts every person, while Stats leaves out visitors who
asked not to be tracked, so Settings' number can be the higher one.

**Visits and pages opened (#22).** A view whose referrer is the same site
has the channel `internal`: someone going from page to page. `visitsOf`
(`src/lib/page-stats.ts`) leaves those out. When a site has any, Stats shows
Visits and Pages opened apart, counts the click rate by visit, and keeps
`internal` out of "Where visitors come from". The menu's links aren't
pinged, since the page they open is counted.

**How the Worker adds the pings.** Once per version per data centre,
when it draws the page (before it's cached), it runs the HTML through
`HTMLRewriter`: for each `a[href]` inside `[data-grid-block]` or
`[data-page-block]` it sets `ping="/_c/<version>/<block id>.<n>"`, where
`n` counts that block's links in order; footer links get
`footer.<slot>`. It also writes a small link table for that version
(key → block type, target host and path, label) into the Cache API next
to the page.

**What `/_c/<version>/<key>` does.** Accepts only `POST` with body
`PING`, `Ping-From` on the same host, and a live site. Looks the key up in
that version's link table (rebuilding it on a miss by drawing the page),
writes one `link` point, answers `204` with `no-store`. Unknown key,
wrong method, missing header, site not live → `204` and nothing counted
(never an error page, never a redirect). Not counted for robots,
prefetch or script clients (same filters as views).

**The alternative (D1, not recommended):** every outbound link goes
through `/l/<version>/<key>`, a Worker redirect, like short links. Exact
in every browser, and tags could change without a republish, but the
real address is hidden on hover and on long-press, every click takes an
extra hop, search engines no longer see the creator's own sites as
linked, and some affiliate programmes don't allow their links behind
another address. Short links already give an exact count where a creator
needs one.

**Outbound tags (D3).** Today: off by default, `utm_source=levuche`,
`utm_medium=referral`. Proposal: on by default for **new** pages
(existing pages keep their choice), and add `utm_campaign=<handle>` and
`utm_content=<block type>`, so the destination's analytics can tell which
page and which section sent the visit. Rules kept: never on links that
already carry any `utm_` or `ref`, never on `sponsored` links, never on
Levuche's own hosts or the site itself, share-tracking parts cleaned
first (app#290). Per-link tags (source/medium/campaign on one link, as short
links have) are a later option.

## 7. Storage and reading

- **Raw:** Analytics Engine, as today. Free on Workers Paid up to 10M
  points written and 1M read queries a month (docs/SITES.md, read
  2026-12-02). A page with 10k views and 3k clicks a month is 13k points.
- **Reader** (`src/lib/page-stats.ts` in the app): the SQL API
  (`POST /client/v4/accounts/<account>/analytics_engine/sql`, token with
  Account Analytics Read). Parameter-safe query builder (site ids are
  checked to be ids, never interpolated free text), `SUM(_sample_interval)`
  everywhere, results cached 5 minutes in the Cache API per site and
  range. Cloudflare announced a Workers binding for the SQL API (beta,
  Oct 2026) that needs no token; use it once it's out of beta (D8).
- **History:** a nightly job (Cron Trigger on the sites Worker, 03:00 UTC)
  queries yesterday's points grouped by site and dimension and writes
  `page_stats_daily` in D1:

  ```sql
  CREATE TABLE page_stats_daily (
    site_id TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
    day TEXT NOT NULL,            -- YYYY-MM-DD, UTC
    kind TEXT NOT NULL,           -- view | click | link
    dim TEXT NOT NULL,            -- total | channel | country | device | path | referrer | utm_source | utm_campaign | link
    value TEXT NOT NULL,          -- '' for total
    count INTEGER NOT NULL,
    PRIMARY KEY (site_id, day, kind, dim, value)
  );
  CREATE INDEX page_stats_daily_by_day ON page_stats_daily (day, kind, dim);
  ```

  Top 50 values per site, day, kind and dimension; the rest summed as
  `(other)`. Idempotent (`INSERT … ON CONFLICT DO UPDATE`), re-runnable
  for a missed day while AE still has it. Kept 25 months (D4), deleted
  with the site when `purgeOldSites` purges it.

- **Adding up** (#1503): D1 sums the range itself and answers with the day
  totals and the top 100 values of each list, the rest as `(other)`, so a
  busy site's year (over 100,000 rows) never comes into the Worker.
- **Which reads which:** last 7/30/90 days → AE (fresh to the minute);
  12 months and the staff view → D1 rollups plus today from AE.
- **Times** (#689): the last 7, 30 and 90 days are days in the creator's own
  time zone, as Analytics Engine keeps each moment: midnights are worked out
  in the app (`startOfDate`) and days grouped with `formatDateTime`'s time
  zone. The zone is `?tz=`, else Cloudflare's `cf.timezone`, else UTC
  (`requestZone`); nothing is stored, and `ZoneSwitch` offers the device's
  zone when its clock differs. The nightly totals stay UTC days, so 12
  months, the staff view and the fallback from D1 are in UTC, and the screen
  says so. A zone the SQL API turns down is read in UTC.
  `get_page_stats` takes `time_zone`, UTC if left out.

## 8. The owner's view (app)

A **Stats** tab (Home, Page, Brand, **Stats**, Settings; D6) and a small
summary on Home.

- **Range:** 7 days, 30 days, 90 days, 12 months.
- **Top line:** views, link clicks, click rate (link clicks ÷ views), each
  with the change against the range before.
- **Views by day** (chart; a dot on each day a version was published).
- **Where visitors come from:** channels (Instagram, TikTok, …), then
  Referring sites, then Campaigns (source / medium / campaign).
- **What they press:** links ranked by clicks: label, section, where it
  goes, clicks, share. Short links in the same list, marked, with their
  own sources (this makes "clicks by source" true). On a site with several
  pages each link says its page (#1502); the footer's links, on every page,
  are one row. Ten rows show, the rest open under "Show all".
- **Pages:** views per page (home, /shop, policies).
- **Where and on what:** countries, devices.
- **Your own visits:** shown apart, not in the totals.
- **Export:** CSV of the range.
- **Empty and low states:** "No visits yet. Share your page to see where
  visitors come from." Numbers are exact counts from sampled data; under
  ~100 a day they are exact, above that the page says "estimates".
- **Explainers:** one line on what's counted and what isn't (no cookies,
  some browsers don't report link clicks, a reload is another view).
- **Who:** everyone on the page's team (ROLES row "Open the page … traffic
  stats", membership). Selling numbers stay behind
  `workspace:selling:view` (app#354).
- **Home summary:** last 7 days' views and clicks, top channel, top link,
  "See all stats".

## 9. The Levuche team's view (staff)

`/staff/stats`, behind `requireStaff()` like `/staff`:

- Platform totals by day: views, link clicks, live pages, pages with a
  view (active), **activated** pages (FUNNEL.md: 10 views and 1 link
  click within 7 days of first publish, now measurable).
- **Growing pages:** handle, views this week vs last, growth, top channel.
  Links open the live page, never the creator's editor.
- **Where Levuche traffic comes from:** channel mix across all pages
  (how much is Instagram vs TikTok …), top referring sites.
- **Where creators send visitors:** top destination hosts and block types
  (product insight: which sections get pressed).
- **Levuche's own links:** Made with Levuche, Report, Get started clicks
  from pages (counted by ping, so without GA consent), next to GA4's
  `utm_source=levuche_page` sessions on levuche.com.
- Read from D1 rollups; nothing names a person.

- **Clicks that couldn't be saved** (#1506): a short link sends the visitor
  on first and adds one to its total in D1 after. When that fails, the sites
  Worker logs the site and link, and writes a point `missed-click` under
  that same index, with nothing else in it. Growth shows how many in the
  range. It's no site's id, so no page's stats and no nightly total has it.

## 10. Privacy, consent and the law (checked 6 Dec 2026)

Not legal advice. Sources are listed at the end of this section. D9
(link pings in Germany) was decided on 6 Dec 2026; the research is in
section 17.

### 10.1 What Levuche's own pages say today (levuche.com, all dated 26 Nov 2026)

| Page          | What it says                                                                                                                                        | Gap for this plan                                                                                                                                                                                           |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Privacy       | Controller Jagodana LLC; covers "levuche.com and every Levuche page"; EEA/UK legal bases; no selling, no ads; SCCs for transfers; not for under-16s | **Already a gap today:** the view and short-link counting that shipped in app#167 isn't described. No region-specific rights (California, India, Brazil), nothing on Global Privacy Control or Do Not Track |
| Cookies       | Lists levuche.com's cookies; consent first for EEA, UK and Switzerland                                                                              | Says nothing about levuche.page. Must say it sets no cookies and that link presses are counted with the browser's ping (a "similar technology")                                                             |
| Terms         | 18+ accounts, Wyoming law                                                                                                                           | Nothing on page stats, who controls visitor data, or what creators may do with tags                                                                                                                         |
| Subprocessors | Buildbase, Stripe, Cloudflare ("IP addresses, request logs"); 30 days' notice before a new one                                                      | **No change:** Analytics Engine is Cloudflare, already listed                                                                                                                                               |
| Creator rules | Nothing on tracking                                                                                                                                 | Should forbid using tags to pick out a single visitor                                                                                                                                                       |

### 10.2 Rules by region

| Where            | Rule                                                                                         | What it means here                                                                                                                                                                                                                                                                                                                         | Plan                                                                                                                                                            |
| ---------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| EU / EEA         | GDPR; data that can't identify anyone isn't personal data (Recital 26)                       | Daily totals are anonymous. Raw Analytics Engine points have no id but do have a time, page, country, device and tags, so in rare cases someone who already knows a visitor could pick them out                                                                                                                                            | Treat raw points as personal data: staff-only access through the reader, never exported, 3 months, legitimate interest (Art. 6(1)(f)) with a written assessment |
| EU / EEA         | ePrivacy Art. 5(3); EDPB Guidelines 2/2023 v2 (adopted 7 Oct 2024)                           | "Gaining access" includes a site instructing the browser to send information (paras 32–34) and tracking links and pixels (paras 47–51). Reading headers like the user agent "to collect information" can also fall in (para 43). Page views are the visitor's own request; the **ping is an instruction we add**, so it's the part at risk | A ping carries no id and nothing stored on the device, but the strict reading is possible. Hence D9: a per-country switch and an opt-out                        |
| France           | CNIL audience-measurement exemption                                                          | No consent needed when it's only for audience measurement, visitors are told and can object, it's limited to one publisher, no cross-checking with other data, IP not kept whole, tracker life at most 13 months                                                                                                                           | Meets it: first-party, no tracker at all, no IP kept, no cross-site data, opt-out by GPC/DNT, disclosed                                                         |
| Germany          | TDDDG §25                                                                                    | Applies whether or not data is personal; authorities treat most analytics as needing consent; header data the browser sends anyway is treated more leniently, but cookie-free analytics without consent stays contested                                                                                                                    | Highest risk. D9 lets the owner turn link pings off for DE (and any other country) with no code change, if counsel says so                                      |
| UK               | UK GDPR, PECR as changed by the Data (Use and Access) Act 2025, in force 5 Feb 2026          | Storage or access only for statistics about use of the service no longer needs consent, if there's clear information and a simple, free way to object                                                                                                                                                                                      | Meets it with the disclosure and GPC/DNT opt-out                                                                                                                |
| Switzerland      | nFADP, Telecoms Act art. 45c                                                                 | Opt-out with information                                                                                                                                                                                                                                                                                                                   | Same as UK                                                                                                                                                      |
| US, California   | CCPA/CPRA                                                                                    | Deidentified data is outside it if the business publicly commits not to re-identify it and contractually binds recipients not to. Thresholds (revenue, 100k consumers) likely not met yet                                                                                                                                                  | Privacy page commits to not re-identifying; creator terms forbid it. GPC honoured anyway                                                                        |
| US, other states | Virginia, Colorado, Connecticut, Texas, Oregon and others                                    | Similar deidentified-data carve-outs; universal opt-out signals (GPC) recognised in several                                                                                                                                                                                                                                                | Same as California                                                                                                                                              |
| US, children     | COPPA                                                                                        | Applies to collecting children's personal information                                                                                                                                                                                                                                                                                      | None collected                                                                                                                                                  |
| India            | DPDP Act 2023, Rules notified 13 Nov 2025                                                    | Notice, consent and retention duties start **13 May 2027**; no "legitimate interest" basis, but anonymous data isn't personal data                                                                                                                                                                                                         | Nothing stored identifies anyone; Levuche's code never reads the IP (country comes from Cloudflare). Revisit before May 2027                                    |
| Brazil           | LGPD Art. 12                                                                                 | Anonymised data isn't personal data                                                                                                                                                                                                                                                                                                        | Same                                                                                                                                                            |
| Canada, Quebec   | PIPEDA; Law 25 s. 8.1 (tech that can identify, locate or profile: off by default, disclosed) | Our counting can't identify, locate or profile                                                                                                                                                                                                                                                                                             | Disclose                                                                                                                                                        |
| Australia        | Privacy Act (APPs; turnover threshold)                                                       | Anonymous                                                                                                                                                                                                                                                                                                                                  | Disclose                                                                                                                                                        |

### 10.3 What changed in the plan after this check

1. **Opt-out (D5 changed):** a visit or press from a browser that sends
   `Sec-GPC: 1` or `DNT: 1` is **not counted at all** (no view, no link,
   no short-link source; the short link still redirects and its D1 total
   still counts, as today). Before this check the plan counted them
   without fields. Not counting is what CNIL, the UK exemption and the
   US opt-out signals ask for, and it costs a few percent of the count.
   The privacy page says how to opt out (turn on Global Privacy Control
   or Do Not Track, or turn off "hyperlink auditing").
2. **Per-country switch for pings (new D9):** Worker var
   `STATS_PING_OFF` (comma-separated country codes, empty by default).
   For a visitor whose country is listed, the Worker serves a copy of
   the page without `ping` attributes (cache key gets `:np`) and
   `/_c/` counts nothing from that country. Views still count. If
   counsel says Germany, or the EEA, needs consent for pings, the owner
   sets the var; no code change, no consent banner on a page that has
   no script.
3. **Raw points never leave the server (new):** owners, API keys and
   agents get daily totals only (from D1, or summed per day from
   Analytics Engine by the app's server for recent days). No time of
   day, no single visit, and the CSV export holds daily totals.
4. **Small counts (new D10):** owners see every tag value, but only as
   daily totals. In the staff view and in anything compared across
   pages, a value seen fewer than 5 times in the range is folded into
   `(other)`. Creator rules forbid making a tag for one person to see
   whether they visited.
5. **No ad-tool conversion events here:** app#269's third bullet
   (sending purchases or sign-ups from the Worker to Meta, Google or
   TikTok) shares personal data with ad networks. In the EU that needs
   consent, in California it's "sharing" with a "Do Not Sell or Share"
   link, and it contradicts the privacy page ("no ads"). It stays in
   app#269, on hold with selling, and needs its own legal review.
   For Levuche's **own** ads (Christmas 2026), sign-ups and purchases go
   to Meta and Google from the app through Buildbase's Tracking & tags,
   after the visitor's yes to marketing cookies (docs/DEPLOY.md, "Meta
   ads" and "Christmas ads"). The only part on levuche.page is
   `AD_TAGS_SITES` (`sites/src/ad-tags.ts`): on Levuche's own listed
   pages, an ad's utm\_ tags and click id are passed on to the page's
   links to levuche.com and the app, nothing stored. It ships empty, and
   is set only after the same legal review, because the privacy page
   says Levuche doesn't use data for ads.
6. **Levuche is the only controller of the counting:** Levuche decides
   what's counted and how; creators get anonymous totals. So creators
   don't need their own notice for Levuche's counting, and app#10's
   cookie notice isn't needed for it. If a creator adds their own tags
   or sells, their own policy (app#10) covers that.

### 10.4 Personal data, retention and policies

- Cloudflare sees the IP to answer and to give the country; Levuche's
  code never reads it. User agent → device class and app name only.
  Referrer → host only. Tag values cleaned; emails and long ids dropped.
  Ad click ids → which network, never the value.
- No cookie, no script, nothing stored on the device: tested rules (no
  `Set-Cookie`, CSP without `script-src`).
- Retention: raw points 3 months (fixed by Cloudflare, can't be deleted
  per site), daily totals 25 months, removed with the site.
- Wording for privacy, cookies, terms and creator rules: website#199
  (approved 6 Dec 2026, text in Appendix A), published with website#126.

### 10.5 Owner steps for the law

- D9 is decided (section 17). If a German authority, a court or counsel
  says pings need consent there, set `STATS_PING_OFF=DE`; no code change.
- A one-page legitimate-interest assessment and a record-of-processing
  entry for "levuche.page visit statistics" (kept privately, not in a
  public repo).
- Publish website#199's wording before app#456 ships (the counting of
  app#167 already needs it).

Sources (read 6 Dec 2026):

- EDPB Guidelines 2/2023 on the technical scope of Art. 5(3) ePrivacy, v2:
  https://edpb.europa.eu/system/files/2024-10/edpb_guidelines_202302_technical_scope_art_53_eprivacydirective_v2_en_0.pdf
- UK Data (Use and Access) Act in force:
  https://www.cliffordchance.com/insights/resources/blogs/talking-tech/en/articles/2026/02/key-aspects-of-the-data--use-and-access--act-take-effect.html
- CNIL, analytics without consent: https://www.cnil.fr/en/sheet-ndeg16-use-analytics-your-websites-and-applications
- Germany, statistics without consent: https://www.dr-datenschutz.de/webanalyse-datenschutz-nutzerstatistiken-ohne-einwilligung/
  and the Baden-Württemberg authority's FAQ: https://www.Baden-wuerttemberg.datenschutz.de/wp-content/uploads/2022/03/FAQ-Tracking-online.pdf
- India DPDP Rules 2025 timeline: https://www.hlc.com/en/publications/indias-digital-personal-data-protection-act-2023-brought-into-force-
- Levuche's own pages: levuche.com/privacy, /cookies, /terms, /subprocessors and the creator rules.

## 11. Config and owner steps

| What                                      | Where                                                                                          | Who                       | Needed by     |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------- | ------------- |
| `PAGE_STATS` binding                      | `sites/wrangler.jsonc` (exists, #167)                                                          | code                      | all           |
| `STATS_PING_OFF`                          | Worker var on `levuche-sites`, empty in the repo (D9)                                          | code; owner sets if asked | app#457       |
| `connect-src 'self'` in the page CSP      | `SECURITY_HEADERS` in `sites/src/visitor.ts`                                                   | code                      | app#457       |
| Cron Trigger 03:00 UTC                    | `sites/wrangler.jsonc` `triggers.crons`, dev and production                                    | code                      | app#460       |
| `CF_ANALYTICS_TOKEN`                      | Worker secret on `levuche-app` and `levuche-sites`, dev and production: Account Analytics Read | **owner**                 | app#460       |
| Account id for the SQL API                | from the existing `CLOUDFLARE_ACCOUNT_ID` GitHub variable at deploy, never written in the repo | code reads; owner has it  | app#460       |
| Rate limiting rule on `/_c/*` and `/go/*` | Cloudflare dashboard, levuche.page zone                                                        | **owner**                 | app#457       |
| Policy wording (Appendix A)               | Buildbase Docs (Legal), with website#126                                                       | **owner**                 | app#456       |
| Legitimate-interest assessment and record | private, not in a repo                                                                         | **owner**                 | before launch |

## 12. Corner cases

- **Visits.** Partial tags are kept as given; tags in any case are read;
  an organic `fbclid` means "came through a Meta link", not paid; an
  `android-app://` referrer gives an empty host; moving between the site's
  own pages is `internal`; another Levuche page is `levuche`; a cached
  page and a 304 still count; the cache key ignores the query, so tags
  never split the cache; webmail (`mail.google.com`) is `email`, not
  `search`.
- **Short links.** `lv` is never passed on to the target; old QR codes with
  no `lv` keep working (as `direct`); an opted-out click still redirects
  and adds to the D1 total, with no point; a prefetch is neither.
- **Link pings.** The same address twice in a block is two keys, grouped by
  label and target in the top list; `target="_blank"` still pings; a
  visitor with an older version open counts against that version's table;
  `SiteGrid` draws each block once, so a section hidden on a phone has its
  links once; `<details>` toggles, a player's play and `#` jumps aren't
  requests.
- **Reading.** Sampled data reads as estimates above about 100 a day; a
  reader failure is "unavailable", never an error page; days are
  the creator's own, or UTC for the kept totals (section 7).
- **Staff and cross-page views.** A value seen fewer than 5 times in the
  range folds into `(other)` (D10); deleted sites never show.

## 13. Testing

Every child adds tests in the same pull request:

- Unit (`npm test`, node --test): `sites/src/stats.test.ts` (filters,
  tags, channel, point shape), `sites/src/serve.test.ts` (the Worker's
  answers and points against a local D1 and a stand-in dataset),
  `src/lib/*.test.ts` for the app's helpers, the reader's SQL and the
  rollup.
- End-to-end (`npm run e2e:build && npm run e2e`): Playwright on desktop,
  phone and tablet with axe, against the stand-in Buildbase; the reader is
  stood in by fixtures, never the real SQL API.
- Live (after merge, `levuche-live-check`): a tagged visit and two presses
  on a dev page show in Analytics Engine and then in Stats.

## 14. Owner decisions

All answered on 6 Dec 2026: the owner took every recommendation below
(D9 was decided first, section 17).

| #   | Question                                                             | Decision                                                                 |
| --- | -------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| D1  | Link clicks by `ping` or by a redirect through the page              | `ping`; short links for exact counts                                     |
| D2  | Unique visitors                                                      | none for now: the dashboard says "views"                                 |
| D3  | Outbound tags on by default for new pages, with campaign and content | yes; existing pages keep their choice                                    |
| D4  | How long daily totals are kept                                       | 25 months                                                                |
| D5  | Global Privacy Control and Do Not Track                              | not counted at all                                                       |
| D6  | Where owners see stats                                               | a Stats tab plus a Home summary                                          |
| D7  | Staff see each page's totals                                         | yes, and the creator terms say so                                        |
| D8  | SQL API with a token now, or wait for the Workers binding            | token now                                                                |
| D9  | Link pings per country                                               | on everywhere, `STATS_PING_OFF` ships empty (section 17)                 |
| D10 | Rare tag values in staff and cross-page views                        | under 5 in the range fold into `(other)`; owners see all as daily totals |

## 15. Order of work

1. ui#233 (block ids contract), app#456 and app#458 (sources, schema v2).
2. app#457 (link pings), needs ui#233.
3. app#460 (reader and nightly totals), needs app#456.
4. app#461 (Stats tab and Home summary), needs app#460; design#51 is
   skipped by the owner's choice: the tab is built from the design system
   and checked with screenshots.
5. app#459 (outbound tags), app#462 (links for your bios), app#463 (agent
   tool), app#464 (staff view).
6. website#200 once app#458 and app#461 are live.

## 16. Existing issues and how this plan fits

| Issue                                                                                                       | State         | Overlap                                                                                                                               | What happens                                                                                                                                           |
| ----------------------------------------------------------------------------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| app#27 Views, clicks and sales on the overview (R3)                                                         | open          | Views and clicks on the overview. Its body says ui blocks report clicks through Buildbase, which isn't true on live pages (no script) | app#461 takes over views and clicks; app#354 has sales. Commented 6 Dec; close when app#461 ships                                                      |
| app#269 Where visitors and sales came from, and conversion events for ad tools (P2, Sell and showcase more) | open          | Its first two bullets (sources per view, per-link clicks) are app#456 and app#457                                                     | Commented 6 Dec that app#456 and app#457 cover those; the issue keeps sales by source and ad-tool conversions, flagged for legal review (10.3 point 5) |
| app#354 Selling numbers in Stats                                                                            | open, on hold | Builds on app#460 and app#461                                                                                                         | Unchanged; schema reserves `buy_view`, `checkout_start`                                                                                                |
| app#35 Read-only API keys (R4)                                                                              | open          | Keys read "stats"                                                                                                                     | Reads app#460's daily totals only (10.3 point 3); commented 6 Dec                                                                                      |
| app#431 Team roles                                                                                          | open          | Row "Traffic stats (views, clicks, where from)": all four roles, membership                                                           | Matches the plan; no change                                                                                                                            |
| app#10 Creator's own legal links (R2)                                                                       | open          | Levuche's Privacy link in every page footer; cookie notice "where tracking needs consent"                                             | The footer link is where visitors read about counting and opting out. No cookie notice needed for Levuche's counting (10.3 point 6)                    |
| website#126 Policy wording (P0, owner)                                                                      | open          | Privacy and cookies pages                                                                                                             | website#199's wording goes out with it                                                                                                                 |
| app#170, app#162                                                                                            | open          | Monitoring and analytics for the app and levuche.com (New Relic, Clarity, GA)                                                         | Separate: those run on Levuche's own sites, not on creator pages                                                                                       |
| app#270 affiliate programme, app#272 refer a creator                                                        | open          | Need per-person attribution (codes, maybe cookies)                                                                                    | Out of scope; would need their own privacy review                                                                                                      |
| ui#156 paid or affiliate link labels                                                                        | closed        | Sponsored links                                                                                                                       | Out in ui 0.17.0. `isPaidLink` keeps every paid kind (`true`, `'affiliate'`, `'hidden'`) untagged                                                      |
| app#167, app#30, app#7, app#290, app#166, ui#10, ui#64, website#28                                          | closed        | Earlier counting, short links, tags, editor events                                                                                    | Built on, not repeated                                                                                                                                 |

No existing issue plans click pings, schema v2, the reader and rollup,
the staff growth view or the policy wording for creator-page counting.

## 17. Germany and the EU: D9, decided 6 Dec 2026

The owner asked to follow what comparable SaaS does. Checked:

- **Privacy-first analytics tools.** Plausible's published legal
  assessment, by a German lawyer: cookie-free, no access to the device,
  statistics only, legitimate interest. They run without consent across
  the EU. It doesn't discuss German law separately.
  (https://plausible.io/blog/legal-assessment-gdpr-eprivacy)
- **Matomo** recommends consent in Germany even for cookie-free tracking,
  and says server log analytics needs none.
  (https://matomo.org/faq/new-to-piwik/configure-matomo-analytics-for-tdddg-ttdsg-compliance/)
- **Baden-Württemberg authority FAQ:** server logs and reach measurement
  without third parties, merging or recognition need no consent; scripts
  reading device details and web bugs do; other requests a page triggers
  are judged case by case.
- **Two large link-in-bio tools** (their own privacy and cookie notices):
  one sets cookies and shows a consent tool to EU and UK visitors; the
  other uses cookies and Google Analytics and ignores Do Not Track.

So the closest products ask for consent because they use cookies and
scripts, and the privacy-first tools count without consent. Levuche's
pings sit with the second group and go further: no script, no cookie, no
hash, no id, the visitor's country only, and an opt-out.

**Decision:** pings on everywhere, Germany included; `STATS_PING_OFF`
ships empty. Views stay counted everywhere (they're the visitor's own
request, like server logs). If a German authority, a court or counsel
says pings need consent there, the owner sets `STATS_PING_OFF=DE`.

## Appendix A. Approved policy wording (website#199)

Approved by the owner on 6 Dec 2026. The owner publishes it in Buildbase
Docs (Legal) with website#126's cookie wording. Change it only with the
owner's say-so, and keep it true to what the code does.

- **Privacy, new section "Visitors to Levuche pages":** When you open a page on levuche.page, Levuche counts the visit and the links you press: which page and link, the site, app or campaign tag that sent you, your country and the kind of device. No cookies are set and nothing is stored on your device; to count a press, your browser tells the page's own address which link you followed (the link's "ping"). Your IP address is used by our hosting provider, Cloudflare, to answer the request and tell us your country, and Levuche doesn't keep it. Raw counts are kept for three months and daily totals for 25 months. The page's owner and their team see daily totals, never individual visits, and Levuche uses the totals to run and improve the service. We rely on our legitimate interest in knowing how the service is used. We don't sell this data, use it for advertising or try to identify anyone from it, and creators agree not to either. **To opt out**, turn on Global Privacy Control or Do Not Track in your browser, or turn off "hyperlink auditing"; we then don't count your visits or presses.
- **Privacy, rights by region:** add a short list that California, other US states, Brazil and India residents have the rights their law gives, and how to use them (same contact as today); say that Global Privacy Control is honoured.
- **Cookies:** keep "Levuche pages that creators publish set no cookies at all", and add that link presses are counted with the browser's ping, not a cookie, with the same opt-out.
- **Terms and creator rules:** Levuche shows page owners daily totals about their page's visits and clicks, never details about a visitor, and uses the totals to run and improve the service. Creators must not use tags or links to find out whether a particular person visited, and must not try to identify visitors from the totals.
- **Subprocessors:** no change (Cloudflare is listed).

## Appendix B. Prototype: visit-source helpers and their tests

Written to test this plan against real-looking requests before any issue
was opened. Not shipped code. To use it in app#456, save the two files
as `sites/src/inbound.ts` and `sites/src/inbound.test.ts` (the imports
are relative to `sites/src/`), move the helpers into `stats.ts` where
they belong, and turn the tests into the repo's own. Run on its own with
`node --experimental-strip-types --no-warnings --test sites/src/inbound.test.ts`
(14 checks; the "today" tests document current behaviour, including the
gaps in section 2).

`inbound.ts`:

```ts
// Prototype of the inbound-source helpers the plan proposes for
// sites/src/stats.ts (schema v2). Written to test the plan's rules against
// real-looking requests before any issue is opened. Not repo code.

export type App =
  | 'instagram'
  | 'facebook'
  | 'tiktok'
  | 'snapchat'
  | 'linkedin'
  | 'pinterest'
  | 'line'
  | 'threads'
  | '';

/** Which social app's own browser opened the page, from the user agent. */
export function appOf(ua: string | null): App {
  const s = ua ?? '';
  // Threads' browser also says Instagram, so it goes first.
  if (/\bBarcelona\b|\bThreads\b/i.test(s)) return 'threads';
  if (/\bInstagram\b/i.test(s)) return 'instagram';
  if (/\bFBAN\b|\bFBAV\b|\bFB_IAB\b|\bFBIOS\b/.test(s)) return 'facebook';
  if (/musical_ly|BytedanceWebview|\bTikTok\b|trill_/i.test(s)) return 'tiktok';
  if (/\bSnapchat\b/i.test(s)) return 'snapchat';
  if (/LinkedInApp/i.test(s)) return 'linkedin';
  if (/\bPinterest\b/i.test(s)) return 'pinterest';
  if (/\bLine\//.test(s)) return 'line';
  return '';
}

/** A request a browser or app made ahead of a person opening the page. */
export function isPrefetch(headers: Headers): boolean {
  const purpose = (
    headers.get('Sec-Purpose') ??
    headers.get('Purpose') ??
    headers.get('X-Purpose') ??
    headers.get('X-Moz') ??
    ''
  ).toLowerCase();
  return /prefetch|prerender|preview/.test(purpose);
}

const UTM_KEYS = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
] as const;
export type Utm = Record<(typeof UTM_KEYS)[number], string>;

/**
 * One tracking tag's value as it may be kept: lowercased, trimmed, at most
 * 64 characters of letters, digits, space and . _ - + / :. A value that
 * looks like it names a person (an email address) or a device or a
 * subscriber (a long id) is replaced by '(id)', never kept.
 */
export function cleanTag(value: string | null): string {
  if (!value) return '';
  const v = value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!v) return '';
  if (v.includes('@')) return '(id)';
  // A run of 16+ hex digits or a uuid: a subscriber, click or device id.
  if (/[0-9a-f]{16,}/.test(v.replace(/-/g, '')) && /\d/.test(v)) return '(id)';
  if (/\d{9,}/.test(v)) return '(id)';
  const kept = v.replace(/[^\p{L}\p{N} ._\-+/:]/gu, '');
  return kept.slice(0, 64);
}

export function utmOf(url: URL): Utm {
  const out = {} as Utm;
  for (const key of UTM_KEYS) {
    // Tags are case-insensitive in practice (UTM_Source shows up).
    let raw: string | null = null;
    for (const [k, v] of url.searchParams)
      if (k.toLowerCase() === key) {
        raw = v;
        break;
      }
    out[key] = cleanTag(raw);
  }
  return out;
}

/** An ad network's click id was on the address; only which, never its value. */
export function clickIdOf(
  url: URL
): 'meta' | 'google' | 'tiktok' | 'microsoft' | '' {
  const keys = new Set(
    [...url.searchParams.keys()].map((k) => k.toLowerCase())
  );
  if (keys.has('fbclid')) return 'meta';
  if (keys.has('gclid') || keys.has('gbraid') || keys.has('wbraid'))
    return 'google';
  if (keys.has('ttclid')) return 'tiktok';
  if (keys.has('msclkid')) return 'microsoft';
  return '';
}

export type Channel =
  | 'instagram'
  | 'facebook'
  | 'tiktok'
  | 'threads'
  | 'youtube'
  | 'x'
  | 'linkedin'
  | 'pinterest'
  | 'snapchat'
  | 'whatsapp'
  | 'telegram'
  | 'reddit'
  | 'search'
  | 'email'
  | 'qr'
  | 'levuche'
  | 'internal'
  | 'self'
  | 'other'
  | 'direct';

const HOST_CHANNELS: [RegExp, Channel][] = [
  [/(^|\.)instagram\.com$/, 'instagram'],
  [/(^|\.)threads\.(net|com)$/, 'threads'],
  [/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/, 'facebook'],
  [/(^|\.)tiktok\.com$/, 'tiktok'],
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'youtube'],
  [/(^|\.)(t\.co|x\.com|twitter\.com)$/, 'x'],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/, 'linkedin'],
  [/(^|\.)(pinterest\.[a-z.]+|pin\.it)$/, 'pinterest'],
  [/(^|\.)snapchat\.com$/, 'snapchat'],
  [/(^|\.)(whatsapp\.com|wa\.me)$/, 'whatsapp'],
  [/(^|\.)(t\.me|telegram\.org)$/, 'telegram'],
  [/(^|\.)reddit\.com$/, 'reddit'],
  [
    /(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|search\.yahoo\.com|yandex\.[a-z]+|ecosia\.org|search\.brave\.com)$/,
    'search',
  ],
  [
    /(^|\.)(mail\.google\.com|outlook\.live\.com|outlook\.office\.com|mail\.yahoo\.com)$/,
    'email',
  ],
  [/(^|\.)levuche\.(com|page)$/, 'levuche'],
];

const SOURCE_CHANNELS: Record<string, Channel> = {
  ig: 'instagram',
  instagram: 'instagram',
  facebook: 'facebook',
  fb: 'facebook',
  tiktok: 'tiktok',
  tt: 'tiktok',
  threads: 'threads',
  youtube: 'youtube',
  yt: 'youtube',
  x: 'x',
  twitter: 'x',
  linkedin: 'linkedin',
  pinterest: 'pinterest',
  snapchat: 'snapchat',
  whatsapp: 'whatsapp',
  telegram: 'telegram',
  reddit: 'reddit',
  google: 'search',
  bing: 'search',
  newsletter: 'email',
  email: 'email',
  qr: 'qr',
  levuche: 'levuche',
};

/**
 * Where a visit came from, in one word, by the first rule that answers:
 * the app's own marker (self, qr), a tagged source the creator set, the
 * social app's browser, the referring site, then direct.
 */
export function channelOf(p: {
  ownHost: string;
  referrerHost: string;
  utmSource: string;
  utmMedium: string;
  app: App;
  via: string; // ?lv=self from the app, ?lv=qr from a QR code
}): Channel {
  if (p.via === 'self') return 'self';
  if (p.via === 'qr') return 'qr';
  if (p.utmSource) {
    const known = SOURCE_CHANNELS[p.utmSource];
    if (known) return known;
    if (p.utmMedium === 'email') return 'email';
    return 'other';
  }
  if (p.app) return p.app;
  if (p.referrerHost) {
    if (p.referrerHost === p.ownHost) return 'internal';
    for (const [re, ch] of HOST_CHANNELS)
      if (re.test(p.referrerHost)) return ch;
    return 'other';
  }
  return 'direct';
}

/** The visitor asked not to be tracked (Global Privacy Control or Do Not Track). */
export function optedOut(headers: Headers): boolean {
  return (
    headers.get('Sec-GPC')?.trim() === '1' || headers.get('DNT')?.trim() === '1'
  );
}

/** Countries where link pings are off (Worker var STATS_PING_OFF, e.g. "DE,AT"). */
export function pingOff(list: string | undefined, country: string): boolean {
  if (!list || !country) return false;
  return list
    .split(',')
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean)
    .includes(country.toUpperCase());
}
```

`inbound.test.ts`:

```ts
// Tests the plan's rules, and today's filters in the repo, against
// real-looking requests. Run: node --experimental-strip-types --test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  appOf,
  channelOf,
  cleanTag,
  clickIdOf,
  isPrefetch,
  utmOf,
} from './inbound.ts';
import { deviceClass, referrerHost } from './stats.ts';
import { inAppBrowser } from './visitor.ts';
import { isCountedVisit } from '../../src/lib/short-links.ts';
import { taggedHref } from '../../src/lib/sharing.ts';

const UA = {
  instagramIos:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 357.0.0.25.101 (iPhone15,3; iOS 18_1; en_US; en; scale=3.00; 1290x2796; 653462011)',
  instagramAndroid:
    'Mozilla/5.0 (Linux; Android 14; SM-S918B Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.6723.102 Mobile Safari/537.36 Instagram 357.0.0.38.109 Android (34/14; 480dpi; 1080x2340; samsung; SM-S918B; dm3q; qcom; en_US; 653486235)',
  threadsIos:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Barcelona 357.0.0.25.101 (iPhone15,3; iOS 18_1; en_US; en; scale=3.00; 1290x2796; 653462011) NW/3',
  facebookIos:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/489.0.0.52.105;FBBV/654321;FBDV/iPhone15,3;FBMD/iPhone;FBSN/iOS;FBSV/18.1;FBSS/3;FBID/phone;FBLC/en_US;FBOP/5]',
  tiktokAndroid:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A.240905.003; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.6723.102 Mobile Safari/537.36 trill_370104 JsSdk/1.0 NetType/WIFI Channel/googleplay AppName/musical_ly app_version/37.1.4 ByteLocale/en BytedanceWebview/d8a21c6',
  safariIphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  ipadDesktopMode:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  chromeDesktop:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  googlebot:
    'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.69 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
  facebookPreview:
    'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
  iMessagePreview:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_11_1) AppleWebKit/601.2.4 (KHTML, like Gecko) Version/9.0.1 Safari/601.2.4 facebookexternalhit/1.1 Facebot Twitterbot/1.0',
  whatsappPreview: 'WhatsApp/2.23.20.0',
  uptimeRobot:
    'Mozilla/5.0+(compatible; UptimeRobot/2.0; http://www.uptimerobot.com/)',
  headless:
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36',
  curl: 'curl/8.7.1',
  python: 'python-requests/2.32.3',
  gptbot:
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)',
  claudebot:
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)',
  pinterestApp:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0 Mobile Safari/537.36 [Pinterest/Android]',
};

// ---- Today's filters, as they are in the repo ----

test('today: people in social app browsers count; previews and bots do not', () => {
  for (const ua of [
    UA.instagramIos,
    UA.instagramAndroid,
    UA.facebookIos,
    UA.tiktokAndroid,
    UA.safariIphone,
    UA.chromeDesktop,
  ])
    assert.equal(isCountedVisit(ua), true, ua);
  for (const ua of [
    UA.googlebot,
    UA.facebookPreview,
    UA.iMessagePreview,
    UA.whatsappPreview,
    UA.uptimeRobot,
    UA.headless,
    UA.gptbot,
    UA.claudebot,
  ])
    assert.equal(isCountedVisit(ua), false, ua);
});

test('today: scripted clients that are not named bots DO count (gap)', () => {
  // curl and python-requests pass isCountedVisit: noise the plan filters.
  assert.equal(isCountedVisit(UA.curl), true);
  assert.equal(isCountedVisit(UA.python), true);
});

test('today: device class', () => {
  assert.equal(deviceClass(UA.instagramIos), 'phone');
  assert.equal(deviceClass(UA.instagramAndroid), 'phone');
  assert.equal(deviceClass(UA.ipad), 'tablet');
  // An iPad asking for desktop sites says Macintosh: counted as desktop.
  assert.equal(deviceClass(UA.ipadDesktopMode), 'desktop');
  assert.equal(deviceClass(UA.chromeDesktop), 'desktop');
});

test('today: in-app browser detection covers the apps the plan names', () => {
  assert.equal(inAppBrowser(UA.instagramIos), 'ios');
  assert.equal(inAppBrowser(UA.tiktokAndroid), 'android');
  assert.equal(inAppBrowser(UA.safariIphone), null);
  // Gap: a Threads browser that says only "Barcelona" (its code name) is
  // missed today; check against a real Threads visit before relying on it.
  assert.equal(inAppBrowser(UA.threadsIos), null);
});

test('today: referrer keeps the host only', () => {
  assert.equal(
    referrerHost(
      'https://l.instagram.com/?u=https%3A%2F%2Fmaya.levuche.page%2F&e=AT0x'
    ),
    'l.instagram.com'
  );
  assert.equal(referrerHost('android-app://com.google.android.gm/'), '');
  assert.equal(referrerHost(null), '');
});

test('today: outbound tag skips a link that already has any utm_ part', () => {
  assert.equal(
    taggedHref('https://shop.example/hat?utm_source=ig', ['maya.levuche.page']),
    null
  );
  assert.equal(
    taggedHref('https://shop.example/hat?discount=MAYA', ['maya.levuche.page']),
    'https://shop.example/hat?discount=MAYA&utm_source=levuche&utm_medium=referral'
  );
  // Instagram's share part is cleaned first, then tagged (#290).
  assert.equal(
    taggedHref('https://www.instagram.com/reel/C1a2B3/?igsh=MWx0dHd6', [
      'maya.levuche.page',
    ]),
    'https://www.instagram.com/reel/C1a2B3/?utm_source=levuche&utm_medium=referral'
  );
  assert.equal(taggedHref('mailto:hi@example.com', []), null);
});

// ---- The plan's new rules ----

test('plan: app name from the user agent', () => {
  assert.equal(appOf(UA.instagramIos), 'instagram');
  assert.equal(appOf(UA.instagramAndroid), 'instagram');
  assert.equal(appOf(UA.threadsIos), 'threads');
  assert.equal(appOf(UA.facebookIos), 'facebook');
  assert.equal(appOf(UA.tiktokAndroid), 'tiktok');
  assert.equal(appOf(UA.pinterestApp), 'pinterest');
  assert.equal(appOf(UA.safariIphone), '');
});

test('plan: prefetches and previews are not views', () => {
  assert.equal(isPrefetch(new Headers({ 'Sec-Purpose': 'prefetch' })), true);
  assert.equal(
    isPrefetch(new Headers({ 'Sec-Purpose': 'prefetch;prerender' })),
    true
  );
  assert.equal(isPrefetch(new Headers({ Purpose: 'prefetch' })), true);
  assert.equal(isPrefetch(new Headers({ 'X-Purpose': 'preview' })), true);
  assert.equal(isPrefetch(new Headers({ 'X-Moz': 'prefetch' })), true);
  assert.equal(isPrefetch(new Headers({})), false);
});

test('plan: tags are cleaned and never keep an email or an id', () => {
  assert.equal(cleanTag(' Instagram '), 'instagram');
  assert.equal(cleanTag('Bio Link'), 'bio link');
  assert.equal(cleanTag('maya@example.com'), '(id)');
  assert.equal(cleanTag('3f2504e0-4f89-11d3-9a0c-0305e82c3301'), '(id)');
  assert.equal(cleanTag('a1b2c3d4e5f60718293a'), '(id)');
  assert.equal(cleanTag('15551234567'), '(id)');
  assert.equal(cleanTag('spring_sale_2026'), 'spring_sale_2026');
  assert.equal(cleanTag('<script>alert(1)</script>'), 'scriptalert1/script');
  assert.equal(cleanTag('x'.repeat(200)).length, 64);
  assert.equal(cleanTag('émoji 🎉 été'), 'émoji  été');
  assert.equal(cleanTag(''), '');
  assert.equal(cleanTag(null), '');
});

test('plan: UTM read from the address, any case, nothing else kept', () => {
  const u = new URL(
    'https://maya.levuche.page/?UTM_Source=IG&utm_medium=bio&utm_campaign=Spring&mc_eid=abc123&fbclid=IwAR0xyz'
  );
  assert.deepEqual(utmOf(u), {
    utm_source: 'ig',
    utm_medium: 'bio',
    utm_campaign: 'spring',
    utm_content: '',
    utm_term: '',
  });
  assert.equal(clickIdOf(u), 'meta');
  assert.equal(clickIdOf(new URL('https://a.levuche.page/?gclid=x')), 'google');
  assert.equal(clickIdOf(new URL('https://a.levuche.page/')), '');
});

const base = {
  ownHost: 'maya.levuche.page',
  referrerHost: '',
  utmSource: '',
  utmMedium: '',
  app: '' as const,
  via: '',
};

test('plan: channel, by the first rule that answers', () => {
  // Instagram bio: the in-app browser, often with l.instagram.com.
  assert.equal(
    channelOf({ ...base, app: 'instagram', referrerHost: 'l.instagram.com' }),
    'instagram'
  );
  // Instagram link opened in Safari (the "open in browser" bar): referrer gone.
  assert.equal(channelOf({ ...base }), 'direct');
  // The creator's own tag wins over the app it was opened in.
  assert.equal(
    channelOf({ ...base, app: 'instagram', utmSource: 'newsletter' }),
    'email'
  );
  assert.equal(
    channelOf({ ...base, utmSource: 'mystery', utmMedium: 'email' }),
    'email'
  );
  assert.equal(channelOf({ ...base, utmSource: 'podcast' }), 'other');
  assert.equal(channelOf({ ...base, referrerHost: 't.co' }), 'x');
  assert.equal(
    channelOf({ ...base, referrerHost: 'www.google.co.uk' }),
    'search'
  );
  assert.equal(
    channelOf({ ...base, referrerHost: 'lm.facebook.com' }),
    'facebook'
  );
  assert.equal(
    channelOf({ ...base, referrerHost: 'maya.levuche.page' }),
    'internal'
  );
  assert.equal(
    channelOf({ ...base, referrerHost: 'sam.levuche.page' }),
    'levuche'
  );
  assert.equal(channelOf({ ...base, referrerHost: 'blog.example' }), 'other');
  // The creator's own visit from the app, and a QR scan, are told apart.
  assert.equal(channelOf({ ...base, via: 'self', app: 'instagram' }), 'self');
  assert.equal(channelOf({ ...base, via: 'qr' }), 'qr');
  // A host that merely ends in a known name isn't that site.
  assert.equal(
    channelOf({ ...base, referrerHost: 'notinstagram.com' }),
    'other'
  );
});

test('plan: twenty blobs is enough for schema v2', () => {
  const blobs = [
    'view',
    '/',
    'GB',
    'phone',
    'l.instagram.com',
    'ig',
    'bio',
    'spring',
    '',
    '',
    'instagram',
    'instagram',
    'meta',
    '',
    '',
    '',
    '',
    '',
    'get',
    '2',
  ];
  assert.equal(blobs.length, 20);
  const bytes = new TextEncoder().encode(blobs.join('')).length;
  assert.ok(bytes < 16 * 1024);
});

test('opted-out visitors are not counted (D5)', async () => {
  const { optedOut } = await import('./inbound.ts');
  assert.equal(optedOut(new Headers({ 'Sec-GPC': '1' })), true);
  assert.equal(optedOut(new Headers({ DNT: '1' })), true);
  assert.equal(optedOut(new Headers({ DNT: '0' })), false);
  assert.equal(optedOut(new Headers({})), false);
});

test('per-country ping switch (D9)', async () => {
  const { pingOff } = await import('./inbound.ts');
  assert.equal(pingOff('DE, at', 'AT'), true);
  assert.equal(pingOff('DE', 'GB'), false);
  assert.equal(pingOff('', 'DE'), false);
  assert.equal(pingOff(undefined, 'DE'), false);
  assert.equal(pingOff('DE', ''), false);
});
```
