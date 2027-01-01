---
name: app-sites
description: The levuche.page Worker in the app repo (sites/) - how a request becomes a creator page, every visitor state and its HTTP code, the version-keyed cache, the strict no-script CSP, the separate Tailwind build, in-app browser bar, robots and sitemap, sharing pictures (og:image), hide from search, tagged outbound links, reports link, local dev and deploy. Also how creator pages are drawn (CreatorPage, pageBlocks, beside vs column frames) everywhere in the app. Use before changing anything a visitor sees on levuche.page or how pages are drawn.
---

# Creator sites on levuche.page

Doc: `docs/SITES.md` "Serving sites" and "Sharing and search" (#23, #69,
#71, #7). Code: `sites/src/`.
Cloudflare side (routes, DNS, token) is in `cloudflare`.

## Files

| File                                  | Role                                                                                                                                                                                                                                                                                 |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `sites/src/worker.ts`                 | `fetch` → `serve(...)`; on throw logs and returns `failed()`                                                                                                                                                                                                                         |
| `serve.ts`                            | routing, state lookup, cache, headers; no React (`serve.test.ts`)                                                                                                                                                                                                                    |
| `locate.ts`                           | host/path → `{ handle, path, base }`; `isApex`                                                                                                                                                                                                                                       |
| `render.tsx`                          | `renderToStaticMarkup` of `CreatorPage` + intro and missing pages; inlines CSS                                                                                                                                                                                                       |
| `visitor.ts`                          | security headers, `finish()`, in-app browser detection, robots, sitemap; `pictureOrigins` (`first-paint.test.ts`)                                                                                                                                                                    |
| `structured-data.ts`                  | JSON-LD in a live page's head (#321): `creatorJsonLd`, `socialAccounts`, `mapPlaces` (`structured-data.test.ts`); Map card hours in `opening-hours.ts` (#1000)                                                                                                                       |
| `stats.ts`                            | page view and click points for Analytics Engine (`PAGE_STATS`); `deviceClass`, `referrerHost`, `record`                                                                                                                                                                              |
| `ad-tags.ts`                          | Levuche's own pages only (`AD_TAGS_SITES`): an ad's utm\_ tags and click id ride on to links to levuche.com and the app (`ad-tags.test.ts`)                                                                                                                                          |
| `buy.ts`                              | `/buy/<section id>` (#190): `serveBuy`, `versionSales`; the pure checks are in `src/lib/selling/buy.ts`                                                                                                                                                                              |
| `order.ts`                            | `/order`, `/order/file` and levuche.page/order (#191): `serveOrder`, `serveApexOrder`; pure reads in `src/lib/selling/order.ts`                                                                                                                                                      |
| `affiliate-page.ts`                   | `/affiliates` and `/affiliates/terms` (app#1018): `servePrograms`, `serveFanTerms`; pure reads and the switch in `src/lib/selling/affiliate-page.ts`. `render.tsx` may not import a path with "selling" in it (`selling-copy.test.ts`), so its words come through `program-view.tsx` |
| `account.ts`                          | `/access` and `/account` (#381): `serveAccount`; links, cookies and the switch in `src/lib/selling/buyer-access.ts`, the answers read in `buyer-account.ts`, words through `page-account-view.tsx`                                                                                   |
| `site.css`                            | Tailwind entry with explicit `@source` lines                                                                                                                                                                                                                                         |
| `build-css.mjs`                       | builds `sites/generated/site.css` (gitignored)                                                                                                                                                                                                                                       |
| `build-og.mjs`                        | copies Next's @vercel/og edge build into `sites/generated/og/`, font patched                                                                                                                                                                                                         |
| `play.ts`                             | the lesson player's host, play.levuche.page or `/play` on dev (docs/COURSES.md "The player"): `playerPath`, `servePlayer`, its own CSP (`playerPolicy`); called from `worker.ts` before `serve` (`play.test.ts`)                                                                     |
| `player/`                             | that page's script and styles: `player.ts` (the page), `teller.ts` (what it tells and keeps), `logic.ts` (plain functions). Nothing in it may run before the end of `player.ts`; `player.test.ts` runs it in a stand-in browser                                                      |
| `build-player.mjs`                    | bundles `player/` and copies hls.js into `sites/generated/player.json`, each file named by its hash (`npm run sites:player`)                                                                                                                                                         |
| `../src/lib/sharing.ts`               | titles, picture hash and path, link tagging; plain TS (`sharing.test.ts`)                                                                                                                                                                                                            |
| `../src/components/share-picture.tsx` | the 1200×630 picture, inline styles only (satori)                                                                                                                                                                                                                                    |

## Request → page

0. The lesson player's address (`playerPath`) never gets to `serve`: the one
   place on levuche.page with a script of ours on every page, no cookie, and
   frames allowed (only the page its pass is for). Don't add headers, cookies
   or a cache for it in `serve.ts` or `visitor.ts`; `play.ts` sets its own.
1. GET/HEAD only (else 405), except a POST with `?form=<block id>`: a
   form section's, contact form's or newsletter sign-up's send (C7, #513,
   `POSTING_BLOCKS`, `sites/src/forms.ts`, docs/SITES.md "Forms"). The
   last two have fixed boxes, checked by `checkSectionSend`, and get only
   `action` and `status` (`visitorSendProps`): passing a form section's
   `values`/`problems` to them would land on their root as attributes.
   It's checked with ui's `checkFormAnswers`, kept in `form_answers`, then
   emailed to the page's owner and admins (`noticeRecipients`, #443; Buildbase, the optional secret
   `BUILDBASE_API_TOKEN`) and posted to its webhook through `waitUntil`.
   A good send gets 303 to `?sent=<block id>` (drawn fresh, `no-store`);
   problems redraw the page with 422; the `FORM_LIMITER` binding and 100
   an hour per site give 429; a cross-site send 403. With a next link the
   sent page goes on by `<meta http-equiv="refresh">`, since CSP
   `form-action 'self'` holds a redirect elsewhere.
   A POST with `?unlock=<block id>` is a locked link's code (#513,
   `sites/src/unlock.ts`, docs/SITES.md "Locked links"): same guards, the
   same `next` refresh, and the code and its link never drawn.
   No email but no error either (`emailed_at` empty, nothing in the tail)
   means the key is missing, isn't `<orgId>:<secret>`, or its API role
   can't read `users`: the member list then has no emails. To check, send
   an answer on a live page and watch `wrangler tail levuche-sites`; a
   refused lookup or send logs `form-mail-members` or `form-mail-failed`.
   Page states (C14, `src/lib/page-states.ts`, docs/SITES.md "Page
   states"): a GET with `?state=name` or `?state=-name` sets or clears the
   `page_state` cookie (only states the site's pages use) and 303s to the
   address without it; a form with `setsState` sets it on its taken send.
   `page-states.ts` loads ui, so `serve.ts` imports it only when a request
   has the cookie, a `?state=` or is a POST (`page-state-names.ts` checks).
   With states, the page is `private`, `Vary: User-Agent, Cookie`, ETag
   `-s<states>`, cache key `&s=` (states the site uses, sorted); without,
   everything is as before.
2. Bare `levuche.page`, `www`, or the dev host's `/` → the Levuche intro
   ("Get started" into the app, "Learn more" on levuche.com). Cache 5 min.
   Its price ("Pay once. $9 per page", the description's "Pay $9 once") is
   read, never typed (#284): `sitePrice(env)` (`src/lib/site-price.ts`,
   re-exported by `price.ts`, so `/claim` names the fee the same way) fetches
   Buildbase's public add-on list (`publicAddOnsUrl`, org id plus the dev
   environment key) with a 2 s timeout and a 5 min edge cache, and
   `sitePriceFrom` (`src/lib/site-price.ts`) takes the `site` add-on's
   one-time price, USD first. No org set, no answer, a recurring or
   term-limited add-on or no set price gives null, and the words name no
   price. A free address's intro reads it the same way.
   The intro and the missing pages promise no selling (#194: no "shop",
   "sell", "buyers"); `selling-copy.test.ts` reads `render.tsx` and fails on
   one. Selling words on a page come from `src/lib/selling-copy.ts`, shown
   only where `sellingOpen(site)` is true.
3. Not a valid handle address → "No page here" (404).
4. `findSite(db, handle)` (for a visitor's GET, `findSiteNearby`: the
   nearest D1 read replica first, and only a live site or a permanent
   showcase is taken from it;
   any other state is asked again of the primary, as is a form or a buy):

| State      | Shows                                                         | HTTP |
| ---------- | ------------------------------------------------------------- | ---- |
| `free`     | "This address is free" + "Make it yours" (app `/new?handle=`) | 404  |
| `none`     | not claimable (`handleProblem`, #251): "No page here"         | 404  |
| `not-live` | "Not live yet"                                                | 404  |
| `offline`  | "Not available" (owner took it offline)                       | 404  |
| `paused`   | "Not available"                                               | 404  |
| `removed`  | "Page removed"                                                | 410  |
| `moved`    | old handle still held (#31): 301 to `movedTo(site, new, url)` | 301  |
| `no-page`  | live site, unknown path: "Page not found"                     | 404  |
| `error`    | "Something went wrong", Try again                             | 500  |

Non-live states: `no-store`, `noindex`, Levuche logo (icon plus wordmark, `LevucheLogoMark` from `src/components/levuche-logo.tsx`, an `@source` in `site.css`) to levuche.com. 4b. Live and the path is `go/<name>` (`shortLinkName`, #30): 302 to
`shortLinkTarget(link)` with `no-store` and `X-Robots-Tag: noindex`; a GET
from a person adds a click (`isCountedVisit` leaves out HEAD and preview
robots, and the count goes through `later`, so it
never holds up or stops the visitor) and writes a `click`
point (see "Page stats"); an unknown name is
`no-page`. Short links follow the site's state, so they stop when it's
taken down or paused. 5. Live: drawn from the live version's snapshot, static HTML, **no
JavaScript**, CSS inlined. `pageBlocks(blocks, undefined, { forVisitors:
true })` (also the private preview link): a YouTube section shows the
creator's cover, the copy kept at publish (#262, `video-covers.ts`) or
none, never ui's default from `i.ytimg.com`, so nothing loads from Google
before Play. A player plays on the live page itself (ui 0.30.0, #1223):
ui's `PlayFrame` draws its cover as the `<summary>` of a
`<details data-player="in-place">` and the player as an
`<object type="text/html">` the browser loads only once a visitor opens
it, with a cover or without one (a plain box with the play button, as the
editor's preview shows it). The visitor may have to press play again in
the player itself, since an `<object>` takes no allow list. A press on
the cover is no longer a link, so plays aren't counted (`docs/ANALYTICS.md`
§6). A calendar, an inline booking page and a player that can't play
there with no cover (Twitch, whose player needs the page's host;
`playsInOverlay` in `page-overlays.ts` is the one test for "plays on a
live page") are drawn for visitors as a `LinkCard` row (`look="text"`,
keeps the section's look, `[data-link-row]`) instead of ui's tall empty
box (#255): `linkRowHref` in `src/lib/link-rows.ts` says where it goes,
`undefined` keeps the section, `null` leaves it out. `e2e/every-section-live.spec.ts`
holds each player's `<object>` address against the page's own
`object-src` and `frame-src`. A calendar links only
`calendarEmbed(src).src`, never the pasted address (a secret
`…/private-…/basic.ics` gives null, so no row). Covers come from the paste
(`player-details.ts`, below the editor skill's link card notes). Sheets
and pop-ups (C6, `src/lib/page-overlays.ts`): a section whose look
`overlay` names a pop-up is left off the page (`readyBlocks`), and
`pageOverlaySheets` (CreatorPage's `overlays`, inside the theme) draws a
ui `SiteOverlay` dialog for each that a link's `opens` asks for, holding
those sections. It's HTML only (invoker commands and popover), so it works
with no script. A link to a pop-up with nothing in it (or to a `/path`, as
there's only the home page) loses `opens` and stays a plain link. The
editor keeps such sections in place under "Shows only in the pop-up…" and
draws no dialogs; the live page, the private preview link and the staff
report view draw them. Foot: `SiteFooter` (CreatorPage's `footer`,
inside the creator's theme): the creator's own footer from
`snapshot.legal.footer` when they wrote one (small links, copyright line,
credits; `footerProps` in `src/lib/footer.ts` starts a "/page" link at the
base), the creator's policy links from `snapshot.legal`, then small print
"Made with Levuche" (off with the badge, `madeWith`), Levuche Terms,
Levuche Privacy, Cookie policy (`levucheLegal(WEBSITE_URL)`: levuche.com,
or dev.levuche.com on dev; can't be removed) and "Report this page"
(`${APP_URL}/report/<handle>`, `nofollow`). The footer's own words (the
policy kinds' names, "Made with Levuche", Levuche's links, "Report this
page") come from ui's page words (`usePageWords('props')`, through
`inPageLanguage` and `levucheLegal(website, words)` in `src/lib/legal.ts`);
the creator's own titles stay as written. They are English until the page
gets its language's words (`<CreatorTheme words>`, app #280).
See "Policies" below. 6. Cache: Cache API key includes handle, live version, path, in-app flag
and `BUILD_ID`; weak ETag; `max-age=0, must-revalidate`; header
`X-Levuche-Cache: hit`. A page with a clock (`page-clock.ts`) is sent
`no-store` with no ETag, its age written into `--page-age` on each answer,
and its copy holds only to the next quarter hour or a countdown's end
(`X-Levuche-Drawn`, `X-Levuche-Until` on the kept copy). A publish or rollback changes the version, so
nothing is ever purged by hand. Copies (page, link table, pictures) are
put through `later` (the Worker's `waitUntil`), never awaited, so a miss
answers without waiting on the write. A plain copy is also kept as the
page's last copy (`lastKey`, by address, no handle or version): when
`findSite` or an own domain's `byHostname` throws because D1 is out of reach, that copy answers with `X-Levuche-Cache: fallback`
and `no-store`, instead of the error page. 7. In-app browsers (Instagram, TikTok, …) get an "open in your browser" bar.

## Own domains (#593)

- Every host that isn't Levuche's reaches the Worker through the `*/*`
  route on levuche.page (Cloudflare for SaaS custom hostnames). `serve`
  looks it up with `byHostname` (`src/lib/domain-store.ts`). Ready
  (`hostname_status` and `ssl_status` active) and paid (`paid_until` in
  the future): drawn with `atOwnDomain` (base `https://<domain>`), so
  canonical, sitemap and robots name the domain. Anything else: 302 to the
  same path at `handleBase(handle)`, five minutes, never a 301, so renewing
  brings it back. An unknown host is "No page here".
  The row is read once, at the top of `serve` (`own`), and passed to
  `countPing`, so a link press on an own domain counts too: `locate` knows
  only Levuche's hosts, so ask `shownAtDomain` as well wherever a request's
  page is worked out.
- `findSite` also returns `domain` (ready and paid only); the handle
  address then answers 301 to it with `max-age=3600`.
- Cloudflare serves HTTP validation itself; the Worker never answers
  `/.well-known/acme-challenge`.
- The dashboard side (Domain page, TXT check through DNS over HTTPS,
  hostname create/read/delete) is `src/lib/site-domain.ts` and
  `src/lib/cloudflare-saas.ts`; `DOMAINS_STANDIN=1` answers it in e2e.
- Dev domains: the zone's `*/*` route is production's, so production's
  `serve` hands a host its database doesn't know to the dev Worker
  (`DEV_SITES` service binding, top level of `sites/wrangler.jsonc` only;
  `services` isn't inherited by `env.dev`, so dev never loops). Never let
  a production domain or levuche.page reach that branch.
- Never send `custom_metadata` when creating a hostname: the zone's plan
  answers 1413 (Enterprise only) and the connect fails.
- Don't write `*/*` inside a `/** */` comment in a `.ts` file: it ends
  the comment and node's type stripping fails on the next line.
- The link-card refresh (#5, `src/lib/link-card-refresh.ts`) has its own
  Cron Trigger (`30 3 * * *`, matched by `controller.cron` in
  `scheduled`), so its D1 calls get a Worker run's own 1,000; it changes
  only the draft and only fields still as the page gave them. It needs the
  `FILES` R2 binding (the app's picture bucket) on the sites Worker and
  logs `skipped: 'no-bucket'` without it. Don't export a non-class value
  from `worker.ts`: Cloudflare reads named exports as entrypoints.
- Live sections (#253, `src/lib/live-refresh.ts`) have a Cron Trigger every
  15 minutes (`LIVE_CRON`): it reads each due source again into
  `live_reads`, never into a version. `findSite` gives `liveReadAt`, which is
  in the page's cache key and ETag, and `draw` loads `withLiveReads` only
  when there is one, so other pages don't load ui's checks
  (docs/SITES.md "Live sections").
- Emails to buyers (#279, `src/lib/selling/buyer-email-run.ts`) have a
  Cron Trigger of their own, every five minutes (`BUYER_EMAIL_CRON`): any
  new cron goes in both `triggers` in `sites/wrangler.jsonc` and in
  `scheduled`, or it runs the nightly job. Locally, run one with
  `curl "localhost:<port>/cdn-cgi/handler/scheduled?cron=*/5+*+*+*+*"`.
- Renewal reminders (#590) run in the nightly `scheduled` job, not in a
  Buildbase workflow: workflows have no add-on trigger and a wait is
  cleared after 30 days. `sendDomainReminders`
  (`src/lib/domain-reminders.ts`) sends the Buildbase templates by id
  (sites Worker secrets `DOMAIN_SOON_TEMPLATE_ID`,
  `DOMAIN_ENDED_TEMPLATE_ID`, never in code) and marks
  `site_domains.reminded`/`reminded_for` only after someone got it. The
  template's merge tags show Buildbase's "not available for this
  template" warning in the console; transactional `data` still fills
  them.

## First paint (#3)

Nothing holds up drawing a page: one inline `<style>`, no scripts, and
fonts are the device's own unless the creator uploads one (`DESIGN_FONTS`
and ui's `SITE_FONTS` are system stacks; neither `site.css` nor ui's
`tokens.css` has `@font-face` or `@import url(`, which
`sites/src/first-paint.test.ts` checks). An uploaded font (C11) is an
`@font-face` with `font-display: swap` that ui's `CreatorTheme` writes in
`<style data-site-fonts="">`, and `document()` preloads only the faces the
page's body and heading fonts lead with (`pageFontPreloads`,
`<link rel="preload" as="font" crossorigin="anonymous">`). Free catalogue
fonts (#1139) work the same way: `CreatorTheme` writes their rules (with
unicode-range) plus a `"<Family> Fallback"` rule, a `local()` Arial, Times
New Roman or Courier New with `size-adjust` and metric overrides that the
font build measured, so text keeps its room when the family swaps in.
Section fonts load only because the page is drawn with `pageTheme(design,
blocks)` (`src/lib/page-fonts.ts`), which adds `catalogueFonts`; use it
wherever sections are drawn (live page, draft, showcase, editor preview,
dashboard and inspired previews, buyers preview), and `designTheme` only
where no sections are (policy, buy and order pages). `pageFontPreloads`
takes uploaded faces first, then `catalogueFontPreloads`, at most two. Old pages are pinned (#1140): `src/lib/old-pages.ts` draws every ui example, every look, every old Design tab font, an uploaded font and old section heading fonts, and `old-pages.test.ts` compares each drawing's fingerprint with `old-pages.snapshot.json`, drawn by the app before free fonts. A change that moves one fails there; only add pages, and draw the snapshot only from older code (`scripts/old-pages-snapshot.ts`). A background picture is a CSS
background under a layer of the page colour, so the colour paints first
and the picture fills in. Pictures live on the app, not the creator's
host, so `document()` adds `<link rel="preconnect">` for at most two
origins that `pictureOrigins(body, own)` finds in `src`/`srcSet` and CSS
`url()` (never plain links).

A picture that fails to load shows a panel in the page's `--site-surface-2`
instead of the broken icon and alt text (#680): `img::after` in
`site.css`, drawn only for a broken `<img>` (Chrome, Edge, Firefox; Safari
shows what it always did). Every `<img>` not placed with `absolute` or
`fixed` gets `position: relative` for it, so never give all pictures a
position (`sites/src/broken-picture.test.ts`).

## Sharing and search (#7)

- `share-<16 hex>.png` at the site's root: `sitePicture()` builds the
  card from the live version's home page profile + theme; the hash
  (`shareHash`, includes `PICTURE_DESIGN`) is in the path. Wrong hash →
  302 to the current one. Cached in the Cache API by hash + `BUILD_ID`,
  `max-age=31536000, immutable`, CORP `cross-origin`, `noindex`. Each
  page's `og:image` points at its own (`pagePicture`: Home's card with the
  page's name, `pageShareCard`; `summary_large_image`), so the path is
  looked up over all the pages (`pictureNamed`).
- C17 sharing look (site-wide, draft, migration 0023, read by
  `readSharingLook(snapshot.settings)`): an own picture puts
  `picture` in the card (absent when unset, so old hashes hold) and the
  path becomes `share-<hash>.jpg`, cut 1200x630 JPEG by `render.picture`
  (`cutPicture`, cf image, cover, q85, jpeg/png only, 5MB cap); unreadable
  → the drawn card as PNG. `icon-<hash>.png` (`iconHash`, `SITE_ICON_SIDE` 180) is cut square; uncuttable → 302 to the source, no icon → 404. Both
  go through `keptPicture` (Cache API by name + `BUILD_ID`). `pageLook()`
  gives render `look`: `<meta name="theme-color">` and the creator's icon
  links in place of Levuche's. Nothing set → head as before.
- Title/description: `shareText()` = page's own `shareTitle` /
  `shareDescription`, else profile name (or handle) / tagline.
  `profile()` gives the tagline without its `**bold**`/`*italic*` marks
  (`withoutMarks`, B2), so the description, the picture and the page's
  structured data never show asterisks; it mirrors ui's `plainWords`,
  since sharing.ts can't import @levuche/ui.
- `searchConsoleCode` (#1620) comes from `findSite` too: Google Search
  Console's code, drawn as `<meta name="google-site-verification">` on Home
  alone. Its cache key carries `&g=<code>` and the ETag `-g<code>`, so it is
  live at once. An HTML tag proves a URL-prefix property, one address; the
  Domain kind needs DNS, which only an own domain has.
- IndexNow (#1620, `search-engines.ts`): the 15-minute cron finds sites whose
  address, version or visibility isn't in `sites.search_told` and tells
  `api.indexnow.org`, one request a host, 20 sites a run. No hook in publish
  or rollback: a new way to change a page needs none. 429, 5xx and no answer
  stop the run and it is asked again; other refusals count as told, so one
  bad host can't block the rest. The key must answer on every host, also one
  with no site, since the host that is gone is told of too. Google takes no
  such notice, and its Indexing API is for jobs and live video only.
- `hideFromSearch` comes from `findSite` (the `sites` row, not the
  version): page gets `<meta name="robots" content="noindex">` and
  `X-Robots-Tag: noindex`, sitemap 404s, robots.txt still `Allow: /` with
  no Sitemap line (crawlers must read the noindex). The page cache key and
  ETag carry `h=0|1`, so flipping it needs no purge or publish.
- Badge (#8): every live page and policy page draws `PageBadge`
  (`src/components/page-badge.tsx`, plain `<a>`, no script), a navy pill
  fixed bottom-left (Back to top is bottom-right) linking to
  `${app}/new?like=<handle>` tagged `utm_campaign=badge`, in a new tab
  (`target="_blank" rel="noopener"`, sr-only "(opens in a new tab)"; decided
  8 Dec 2026). CreatorPage puts
  it in a `data-page-footer` spacer, so pings count it as `footer.badge` and
  it never covers the footer's last line. `showBadge` comes from `findSite`
  (the row, not the version) like `hideFromSearch`: the cache key carries
  `&nb=1` and the ETag `-nb` when hidden, so switching needs no publish.
  Hidden, it takes the footer's "Made with Levuche" with it (#659): every
  render that draws `SiteFooter` passes `madeWith` from `showBadge`, on
  order, buy, account, preview and program pages too; Levuche's policies
  and Report this page stay. A new page with a footer passes it as well. The
  ping path draws with the badge so its key is in the link table. Hiding it
  Past the top of the page its words fold away and only the bag is left
  (#638): `sites/src/site.css` ties two keyframes to scrolling
  (`animation-timeline: scroll()`, inside `@supports`), no script; hover
  and focus bring the words back, and the words stay in the page for
  screen readers (`data-badge-words`). Keep the folded badge 44 px.
  needs the yearly `no-badge` add-on (app-data, Settings > Footer); the
  billing webhook's `badge-back` sets it shown again when that ends. Never
  drawn in app previews, the draft link or showcase pages.
- Owner's affiliate code on the badge (16 Dec 2026): `findSite` reads
  `sites.badge_ref` (the workspace owner's code, app-data), checked again
  with `refCode` (`src/lib/sharing.ts`); `render.page`, `policy`, `buy` and
  the form-send page get it as `affiliate`, and `PageBadge` (`badgeHref`)
  and `SiteFooter`'s "Made with Levuche" add `ref=<code>` (`levucheLink`'s
  fourth argument; Levuche's policies, Report and the showcase "Example
  page" badge never do). It is the page's own state, the same for every
  visitor, so the ETag gets `-r<code>` and the cache key `&r=<code>`: a new
  code is a new copy at once, no publish, and the cache is never split per
  visitor. The link table's keys don't change (`footer.badge`,
  `footer.made_with`: slots come from `utm_campaign`). Signed out,
  `/new?like=…&ref=…` is rewritten to `/like/<handle>` with its address
  kept, the root layout's `BuildbaseProvider` runs `captureReferral` there,
  and `newPageAddress` carries `ref` on to Make a page; self-referrals are
  Buildbase's to refuse.
- Search name: Google showed creators' pages as "levuche.page" with a globe
  (Dec 2026). Every page now sends `og:site_name`, and Home a `WebSite` with
  the short name and the address as `alternateName`, both from `searchName`
  (never `siteName`, whose title can be a whole line). The icons lost their
  `noindex`, which can keep Google from showing one (inferred, not proved).
- Sitemaps: `datedPages` gives each page the date its own words changed
  (never the publish date for all); `levuche.page/sitemap.xml` is
  `listedSites`, every site's sitemap, own domains left out, since a list
  can't speak for another domain. It reads every live snapshot to count
  sections, once an hour a data centre: past some thousands of sites, keep
  that count in a column. Google takes the list only once the owner adds
  `levuche.page` to Search Console as a Domain property and sends it.
- A page's name is said once: `pageBlocks`' `title` draws the first Heading
  that says it as the h1 (`namesPage`), and CreatorPage then leaves its
  hidden h1 out. A page with a menu starts with `SkipLink` to `#top`.
- JSON-LD (#321): `render.page` puts `creatorJsonLd(...)`
  (`structured-data.ts`) in the head: Home and a page with a profile are a
  `ProfilePage`, any other a `WebPage` with a `BreadcrumbList`
  (`isProfilePage`, which sets `og:type` too), with the creator as
  `Person` (`profile()` of the page, else of the home page, else
  the handle) and `sameAs` from `socialAccounts`, plus `WebSite` on the home
  page. It reuses the page's `noindex` (a page kept to its link or a site
  hidden from search), so those pages get none; policies, missing states
  and the app's preview link never call it. `sameAs` reads the untagged
  blocks through `readyProps`, from Social icons and Social card only (a
  link list can hold anyone's links); full https only, deduplicated, paid
  links and the site's own host left out. Always `Person`: nothing in a page
  says it's a business yet. Write it only through `jsonLdScript`, which
  escapes `<`, `>` and `&`. A data block runs nothing, so the CSP stays.
  The dev Worker draws it too (its pages send `X-Robots-Tag: noindex`).
- Tagging: `snapshot.settings.tagLinks` → `tagOutboundLinks(blocks, ownHosts, handle)`
  on the blocks before drawing: any `href` to another host gets
  `utm_source=levuche&utm_medium=referral&utm_campaign=<handle>&utm_content=<block type>`
  (#459; the type is the block the link sits in, nested links included).
  New pages start with it on (`store.create` writes `tag_links = 1`);
  pages made before keep theirs. Skipped for a paid link (`isPaidLink`: `sponsored` is `true`, `'affiliate'` or `'hidden'` since ui 0.17.0)
  (link or block), existing `utm_*`/`ref`, mailto/tel, Levuche's hosts.
  The footer's own links (C13 small links, policies linked elsewhere) get
  the same tag as `utm_content=footer`: `SiteFooter`'s `tagLinks` →
  `tagFooterLinks` (src/lib/sharing.ts); every render.tsx footer passes it.
- Share-tracking parts (#290): `cleanLink()` (src/lib/clean-link.ts, no
  imports) drops ad click ids (fbclid, gclid…) from any link, and a known
  app's own share parts (Instagram `igsh`, YouTube and
  Spotify `si`, TikTok `_t`/`_r`/`web_id`…, X `s`/`t`, LinkedIn, Reddit,
  Pinterest, Snapchat, Facebook). An app's `utm_*` go only when its Share
  button wrote them (`appUtm`: a share part or click id beside them, or a
  share `utm_source` such as `share`, `qr`, `ig_web_copy_link`, or
  `utm_campaign=share_via`). Tags the creator or `tagOutboundLinks` put on
  an X or LinkedIn link stay: readyProps runs after tagging, so dropping
  every utm\_ there stripped them from the live page. Other parts stay byte
  for byte. It runs in
  `readyProps` on every link field (live page and preview), in `taggedHref`
  before the already-tagged check, in `linkFromPaste`, and when a link box
  is left. A new app's parts go in its `SHARE_PARTS` with a test.
- Levuche's own links (always on): `levucheLink()` (src/lib/sharing.ts)
  tags every link from levuche.page to levuche.com or the app with
  `utm_source=levuche_page&utm_medium=creator_page&utm_campaign=<slot>`
  (logo, made_with, terms, privacy, cookies, report, claim, learn_more)
  and, in a published site's footer, `utm_content=<handle>`. `SiteFooter`
  tags only when given `handle`, so the app's draft previews stay plain.
  Tags live in the address only: never write analytics ids to the
  visitor's storage or cookies on levuche.page (that would need consent).

## Buying on /buy (#190)

`<base>/buy/<section id>` (`buyBlockId`, `buyPath`) is the buyer's checkout
summary for a published selling section, drawn by `render.buy` with
`src/components/buy-view.tsx` (ui's `BuySummary` in the page's look). It is
routed before the `?form=` POST and is never cached: `no-store`,
`X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: same-origin` (not `no-referrer`: browsers then post
the form with `Origin: null` and the same-origin check refuses it), and the
CSP's `form-action 'self'` widened to `'self' https://<each CHECKOUT_HOSTS
host>` (`http://localhost:*` for localhost), since a form's redirect is
held by `form-action`.

- Only the live version counts: the section must be in its snapshot
  (`publishedSellingBlock`) and pinned to a Put on sale press
  (`version_sales` JOIN `sale_confirmations`, `versionSales`). The live page
  draws a section on sale (with its price and a Buy link to `/buy`) only
  when it's pinned; otherwise ui's not-on-sale state.
- The two selling sections draw differently (#1192): Featured product as
  ui's `FeaturedPack` (`onSale`/`notOnSale` in `page-blocks.tsx`), Product
  in a list as ui's compact `PackRow` (`packRowProps` in
  `src/lib/selling/pack-row.ts`). PackRow shows its buy link only with
  `sell`, and the app never puts the product on the page, so it gets the
  stand-in `ROW_SELLS`: on sale with `buyHref` (BuyLink), in the editor
  with `renderBuy` drawing a button that does nothing. The stand-in's ids
  never reach the HTML (`pack-row.test.ts`). Never draw `pack-row` as a
  `FeaturedPack` again: the editor names them as two sections.
- A deposit saves the card for a later charge, so the buyer agrees first
  (#348, `docs/SITES.md` "What buyers are told about their card"): the box
  is ui's required one (`CARD_FIELD`, posted as `euConsent`), asked of the
  picked package on the server too, and its yes is a `card-on-file` row in
  `buyer_consents`. Never start a checkout that saves a card without it,
  and raise `CARD_WORDING_VERSION` when its words change. The same box
  carries a UK buyer's yes to start now (`start-now`).
- A membership (#382, `docs/SITES.md` "Memberships") is never joined without
  the same box's yes to being charged again (`renews`). Raise
  `RENEWS_WORDING_VERSION` when its words change, and take the price and the
  free days from Buildbase's item, never from the form.
- A discount code (#263, `sites/src/codes.ts`) is asked for only on
  something with one price, paid at once, and only while the page has a code
  (`sites.codes_until`). Send Buildbase `fullCode(siteId, code)` and show
  people `shownCode`: codes are one list for all of Buildbase, so each page's
  start with its own hidden letters. The check is only for show; the checkout
  decides, and `codeRefusedAt` reads its answer. A new product type that
  takes codes says what they come off in `codeLine`.
- Every order started on `/buy` gets an `order_origins` row in `keep()`
  (`docs/SITES.md` "Where an order came from"). A new way out of the press
  that has an order calls `keep()` first, and nothing in it but a service's
  answers and card yes may stop the buyer.
- Every open reads: `sellingOpen` (`SELLING=on`, `ops_flags.selling`,
  `sites.selling_allowed`), then Buildbase's item (`items.get` with a
  session from `token.exchange` of the org key, kept until a minute before
  it ends; item reads kept `BUY_ITEM_CACHE_SECONDS`, 60 unless set).
  `buyState` is `open` only when the item still sells the pressed variant
  at the pressed price id, amount, currency and type (and for pay what
  you want the same least, suggested amount and most, `cardCurrent`);
  anything else is not on sale, never a checkout at another price. Then
  the policies (app#815): the live snapshot must link a Terms and a Refund
  policy, or the page must have them written (`hasCheckoutPolicies` in
  `src/lib/legal.ts`), or both GET and POST answer `not-taking-orders`
  and no checkout starts. The publish gate `policies-missing` asks for
  them first; this is the backstop. Then sold out, then the
  buyer's place: `buyerPlaceOf(request.cf)` (the country, null when it's
  unknown, `XX` or `T1`, and whether it's a closed region of Ukraine),
  refused as not sold here unless `buyerAllowed(place, { free, typeKey })`
  (`src/lib/selling/buyer-countries.ts`; the table is in `docs/SITES.md`
  "Where buyers can be"). It closes by what is sold: a new item type gets
  the whole list until `CLOSED_TO_KIND` says less. Opening a country goes
  code, then the terms, then the item type in Buildbase; closing one goes
  the other way round. Where `asksToStart(country)` (the UK), a service's
  box also asks for the work to start now and keeps a `start-now` row;
  raise `START_WORDING_VERSION` when its words change), then the
  item's own buyer countries. The checkout
  always sends `buyerCountry`. Tests give the country with `cf.country`
  (serve.test's `buyer()`); e2e sets `TEST_BUYER_COUNTRY`, read only on
  localhost and never set on a deployed Worker.
- A call (#370, `sale.typeKey === 'call'`): GET draws the free times
  (`BuyView.call.pick`, ui's `BuyTimes`) until `?slot=` names one still
  free, then the form (`call.booking`). `callPages` builds both; the
  address's `tz`, `from`, `day` and `slot` are read only through
  `src/lib/selling/times.ts`. `readTimes` always asks for the 31 days from
  a UTC midnight, so addresses share kept reads (30 seconds at most). The
  POST reads times afresh and maps `SLOT_UNAVAILABLE` and the `slot_*`
  problems to `slot-taken` (the picker again, 409). A free call skips
  `FREE_CLAIM_DELIVERY` and goes to the order page.
  `sites/src/calls.test.ts` runs it against the e2e stand-in's own routes.
- A call's order (#371): `/order/move` and `/order/cancel` (`serveChange` in
  `sites/src/order.ts`) are the only POSTs under `/order`. They need a same
  origin, `BUY_LIMITER` (key `change:<site>:<ip>`) and the order's token, and
  read only the new time from the form. Their pages send
  `Referrer-Policy: same-origin`, not the order page's `no-referrer`, or the
  browser posts `Origin: null` and is refused. Offer Move and Cancel only
  from Buildbase's `actions`.
- The seller's contact details (`legal.contact` in the live snapshot, read
  by `readSellerContact`, `src/lib/seller-contact.ts`) show under the summary
  ("Questions? Write to … at", a `mailto:` link, the address) and on the
  order page ("Write to …" with the order as the subject). The creator sets
  them in Settings > Selling (`saveSellerContact`, `sell`), and a selling
  page can't publish without an email (`seller-contact-missing`). The
  email is held to characters that can't change the `mailto:` link.
- Who sold an order (#1554): `readOrderView` reads Buildbase's
  `sellerAtSale` into `soldBy` (`readSoldBy`: shown name, legal name and
  address only, never its email or tax id), and the order page shows
  `[data-order-sold-by]` under the summary ("Sold by", `soldByLine` as the
  SDK's `soldByName` says it, and that day's address) when it adds
  anything to ui's own "Sold by {seller}". An order without it shows that
  line alone. The contact's address is left out of "Write to" when it's
  the same one. It's personal data: never log it.
- Missing `BUILDBASE_API_TOKEN` or `CHECKOUT_HOSTS`, or selling closed:
  not taking orders, and Buildbase is never asked.
- The press: a same-origin POST (else 403), a form of at most 4 KB, name
  and email only (`buyerOf`, 422 redrawn with the fields marked), then
  `BUY_LIMITER` (10 a minute per site and IP, 429 busy), then Buildbase's
  guest checkout with the pinned variant, price and amount, quantity 1
  (pay what you want, #357: the buyer's own `amount` field, read by
  `buyerAmount` in minor units and held to the press's least and most,
  else 422 with `invalid.amount`; the view's `amount` is `buyAmount`,
  ui's `BuySummary` amount box (Levuche/ui#190), with what the buyer
  typed; `PAY_WHAT_YOU_WANT` in `src/lib/selling/price-terms.ts` turns it
  all off at once. ui#190 shipped in ui `v0.19.0`, the tag the app
  installs. render.tsx must not import from `selling/`, since
  selling-copy.test.ts reads its source for selling words),
  `successUrl` `/order` at `buyersBase` (#191) and `cancelUrl` back to `/buy`.
  `checkoutRefusal` maps its codes to the buyer's state (never naming
  Stripe or a reason); a free claim with no url goes to
  `/order?order=&token=` at `buyersBase`; a url whose host isn't in `CHECKOUT_HOSTS`
  (`allowedCheckout`, https, or http on localhost) is never followed.
- A Free download's claim (#365, docs/SITES.md "Free claims"): the same
  `/buy/<id>` when the pinned press is free (`isClaim`; a free press is
  kept as fixed 0 and read back by `modeOf`, since sale_confirmations
  takes fixed or pwyw only). In order: same-origin POST and form checks,
  the hidden field (`honeypotFilled`: 303 to `?claimed=1`, nothing sent),
  `BUY_LIMITER`, then `CLAIM_LIMITER` keyed by `claimEmailKey` (page and a
  sha256 of the email, never the email; hit, `claimedAgain`), then the
  item read again with `readItem(env, key, sale, true)` (fresh, after the
  form and limits, as tips do) and `buyState` once more. The checkout
  sends no amount. A free answer goes to `?claimed=1` ("Check your
  email", ui's `OrderSummary state="check-email"`) or, with
  `FREE_CLAIM_DELIVERY = 'right-away'` in `src/lib/selling/decisions.ts`,
  the order page. `TEST_CLAIM_DELIVERY` overrides it only on localhost.
  Never show the order link or token on the check-your-email page. It
  names the seller as the claim form does, from the cached item read
  (`readItem(…, false)`), not the page's name (#1280). A repeat claim is
  refused by Buildbase only under the variant's `perBuyerLimit` (#1279,
  docs/SELLING.md): Buildbase answers 422 `CHECKOUT_REFUSED` with
  `buyer_limit_reached`, counting guests' earlier orders too (it didn't
  before its fix: a guest's repeat claim went through on dev on Dec 21).
  `checkoutRefusal(…, claim)` reads it, a limit-style code, or a 409 on a
  claim as `claimed-already`, never a payment page. `claimedAgain` then
  answers as the first claim did and has Buildbase send the receipt again;
  only where that call isn't there yet or isn't allowed does the page say
  "already claimed".
  A tip's legal line is "By tipping, …" (`checkout.tipTerms` over ui's
  `buySummary.terms`); a claim's is ui's "By getting it, …".
- One press, one order (`src/lib/selling/buy-nonce.ts`, docs/SITES.md "One
  press, one order"): each drawn form has a signed `nonce`, and the press's
  `Idempotency-Key` is made from it, every field and the body. A new field on
  the form or in the body is in the key by itself. Something that can change
  between two presses without the buyer goes in `MAY_DIFFER`, and only if
  Buildbase takes that name; one left out makes a second order, never a
  refusal. A test that posts to `/buy` sends `[NONCE_FIELD]: await
newNonce(token)`; without it the form is only drawn again. A read that says
  something is gone never ends a press by itself (`gone`): the last one may
  be held by that same press, so Buildbase is still asked. An answer marked
  `Idempotent-Replayed` whose order is paid by now starts one more
  (`paidSince`), never when that order can't be read.
- The way back (`src/lib/selling/kept-form.ts`): a press keeps the form in
  the buyer's own browser (`buy_form_0..3`, an hour, that buy page's path,
  HttpOnly, Lax) and `cancelUrl` and the busy page's Try again carry
  `?back=1`, the only address that reads it. Test it through `cancelUrl`,
  Stripe's own Back link: the browser's Back restores a form by itself and
  hides the fault. A new field on the form comes back only if the `left`
  branch of the GET in `buy.ts` draws it. Never put a buyer's details in the
  address or in D1. The emails tick comes back as they left it
  (`values.news`, drawn by `buy-view.tsx`: ui's own box always starts empty),
  or the same press would be a new checkout. Calls and free claims
  have no payment page to come back from; they use it for Try again only.
- Logs never carry the buyer's name, email or address. Buildbase limits
  guest checkouts per buyer address, so the press starts it on the server
  route (`/api/v1/server/commerce/guest/items/{itemId}/checkout`, the org
  key as `Authorization: Bearer`, #350) with `buyerIp` from
  `CF-Connecting-IP` and `buyerIpCountry`. The browser route from the
  Worker made every buyer share Cloudflare's address. No address: busy,
  nothing sent. The key's API role must create `marketplace_orders`.

### Something shipped (#400)

- `/buy` for an item of type `physical` asks for its options, how many and
  the country in the same form. All of it is worked out in
  `src/lib/selling/ship-buy.ts` (pure): `shipView` draws what's picked so
  far, `checkShipPress` turns a press into one order or says what to draw
  again. Never build a checkout body from the form: only from
  `checkShipPress`'s `order`, whose size and price come from the press's
  `choices`.
- Update posts `refresh=1`: the form again, 200, nothing checked, counted or
  sent. Keep it before every limiter and the fresh read.
- The Worker reads the seller's rates beside the item (`readShipping`: the
  type's countries with the session, the rates from
  `/api/v1/server/commerce/shipping-rates` with the org key, whose API role
  must read `marketplace_items`), kept as long as an item. A failed read is
  busy. No rate, no Shipping and returns policy, or a type that lists an EU
  country or the UK is `not-taking-orders`: the address is typed on the
  payment page, so a country in that list could be shipped to.
- A buyer never meets a new price on the payment page: when no option's
  values can carry the price (`pricedAxis`), the form's address says the
  exact price it showed (`?at=`), and a press at another one is drawn again.
- `OUT_OF_STOCK` and the no-shipping codes redraw the form (409), with that
  size turned off or "doesn't ship to"; only everything gone is `sold-out`.
- The order page (`readShipped` in `order.ts`) takes the city and country and
  nothing else of the address, since anyone with the receipt's link can open
  it. Never add the street, name or postal code to `OrderView`, a log or
  D1; `ship.test.ts` fails if one is drawn or logged. Tracking is a link
  only when Buildbase says so (`trackingLinkable`).

### Tips (#361)

- A Tip jar (`tip-jar`) sells an item of type `tip` with a pay-what-you-want
  price. The live page passes `maximum` with the sale (`serve.ts`
  `forSale`), and ui's `TipJar` draws its preset amounts as links to
  `/buy/<id>?amount=<minor>` (`livePresets`: only presets that fit).
- `?amount=` only prefills the amount box (`prefilledAmount`); it never
  starts a checkout. The POST reads the item again with no cache
  (`readItem(..., fresh)`) and checks the amount again: out of range
  redraws the form with 422 and no checkout call.
- A tip's buy page has a 300-character private message box (`q.message`,
  `cleanTipMessage`; too long is 422 with the text kept). It is saved to
  `tip_messages` only after Buildbase answers the checkout with an order,
  and never sent to Buildbase. A save failure logs only `error.name`.
- The order page for a tip says thanks ("Thanks for your support") with
  the amount, the creator's own message and the receipt line.
- The minimum stays above 0: Buildbase documents a free claim only for
  `free` mode, a 100% coupon and BuyButton free, not for a checkout with
  amount 0. A dev check of amount 0 is still to do.

### Memberships (#346)

- A Membership (`pricing-table`) sells one item of type `membership`: up to
  4 tiers, a monthly price each and an optional yearly one, a trial of up to
  30 days. Tier × period = one variant (options `tier`, `period`).
  `readMembership` (`src/lib/selling/memberships.ts`) is the one reader; null
  means a page can't sell it (gate `membership-setup`).
- The press keeps it as one text (`sale_confirmations.membership`), compared
  whole in `cardCurrent` (gate `membership-changed`).
- Never remove a tier or period of a membership that was ever on sale:
  `withMembershipDraft` retires it (`membership-draft.ts`), since members
  still pay it. Match a member to a tier by `variant.optionValues.tier`,
  never by the order's first line: that stays as bought after a switch.
- Members-only sections (`membersOnly`, #383) are taken out in
  `versionSnapshot` and `drawPreview` (`publicSnapshot`). A new read of
  `versions.snapshot` for a visitor must go through one of them. Only
  `accountAnswer` reads `wholeSnapshot`, for `/members`.
- `/members` and `/account/membership` (`sites/src/members.ts`): access is
  `givesAccess` on the order's holdings, never the subscription's status,
  and Buildbase out of reach is `busy`, never "not a member". Changes go by
  an order of the signed-in email; a buyer's cancel is `at_period_end`.
- A move's `dueNow` falls by the second, so confirm takes the agreed amount
  or less, not only the same.
- ui's table has no `sell` on the section. `blockInfo` in `blocks.ts` adds
  it; read a block's settings there, not from ui, or a save drops the pick.

### Services (#348)

- A Service (`service-card`) sells an item of type `service`: up to 3
  packages at fixed prices, an optional deposit (`price.deposit
.percentBps`), `delivery_days` 1 to 60 and up to 5 of its own questions.
  `readService` (`src/lib/selling/services.ts`) is the one reader; null
  means a page can't sell it (gate `service-setup`).
- The press keeps all of it as one text (`sale_confirmations.service`,
  `serviceText`), compared as a whole in `cardCurrent` (gate
  `service-changed`). `forSale` hands it to the page as `sale.service`; the
  live page never reads Buildbase for it, and never says spots left.
- `/buy` (#395): `serviceSummary` draws the packages, deposit, delivery
  line, spots left (5 or fewer) and questions; `readServiceForm` checks the
  press. The tier's price and variant come from the press's card, never the
  form. `readForm` takes `SERVICE_FORM_BYTES` for a service only.
- The answers are kept (`serviceOrderStore.start`) after the checkout
  answers and before the redirect; if they can't be, the buyer gets `busy`
  and never pays. Log only `error.name`.
- The order page (`sites/src/service-order.ts`): `shownService` reads the
  state (`serviceStateOf`: the money first, then the work) and sets
  `paid_at`/`due_at` on the first look at a paid order. `/order/work` streams
  the delivered file, as an octet-stream attachment, after the token is
  checked again. `/order/pay` (POST only) pays a deposit's rest, which
  Buildbase allows a guest only once the part is `failed`
  (`order.parts.payNow`). The order page is `no-referrer`, so its form says
  `Origin: null`: `Sec-Fetch-Site` and the token guard it.
- `fillSellerIds` (`fill-seller-ids.ts`, in `nightly`) gives rows of a sale
  the seller they lack, never throws (docs/DATABASE.md, Two groups).
- `runServiceNight` (`service-night.ts`, in `nightly`): emails not sent yet,
  payments nothing noticed, unpaid checkouts and old answers. It reads each
  order again with its token before telling anyone. docs/SELLING.md.
- A part-paid order is `part-paid` (`standingOf`), never `not-completed`;
  only what came in is refundable (`orderPartsOf`).
- Buildbase's field names are lower case with `_` or `-`; ui's question
  keys take no `-`, so `readService` turns it into `_`.

## The order page (#191)

A buyer's pages (`/order…`, `/access…`, `/account…`) always stand at
`buyersBase(site, env)` (`locate.ts`), the page's levuche.page address, also
when the page has its own domain (docs/SITES.md "Own domains"). Build every
link, checkout return and email to them from it, never from `site.base` or
the address asked; a new path for buyers joins `isBuyersPath`. `pages` in
`render.order` and `render.account` is where the creator's own pages are.
Tests: `sites/src/buyer-addresses.test.ts`.

`<base>/order?order=&token=` is where Buildbase sends a buyer after paying
(it adds both to `successUrl`) and where its receipt links. `serveOrder`
(`sites/src/order.ts`) reads the guest order fresh each time with the token
in the `x-order-token` header (never in Buildbase's address), and
`render.order` draws `src/components/order-view.tsx` (ui's `OrderSummary`
in the page's look, from its live version).

- Buildbase answers the guest order as `{ order, holdings, subscription }`,
  the holdings beside the order, not inside it (read from a paid dev
  order, #794). `readOrderView` reads that and the flat shape; the
  contract's `guestOrder`, the stand-in and the tests use Buildbase's.
  Before #794 every real order read as "We can't read this order right
  now", because the flat read found no `_id`: a parse that answers null
  is shown as busy, so check a real answer's shape before blaming values.
- Served for any site status but deleted, before the live check: a paused
  page still gives its buyers what they paid for.
- The order's `seller.subject` must be this site's workspace, else it is
  no order here (404). A wrong token or a link that can't be one is 404
  too; Buildbase down is 503 with `Retry-After`.
- `readOrderView` decides the standing (an open dispute first, then the
  money, as Buildbase's `orderDisplayStatus`) and offers files only from
  grants `available` now, from each grant's newest release. Refunded,
  disputed and never-paid orders are said in words; while the checkout is
  open, a `Refresh: 3` header reloads the page, with no script.
- The creator's side of the same orders is the app's Sales tab (#438,
  `src/app/(app)/sites/[workspaceId]/sales`): Buildbase's
  `workspaces.sales.list` (workspace:selling:view) read live, paid,
  refunded and disputed orders only, with each buyer's name and email.
  The stand-in (`e2e/stand-in-selling.mjs`) answers it from its orders, with
  `appFee` and `sellerAmount` from the made-up fee rule.
- `/order/file?order=&token=&grant=&file=` asks Buildbase for a five-minute
  link (storefront.orders.downloads.create) for a file the order offers now
  and 303s to it, only when it is on Buildbase's own origin under
  `/api/v1/downloads/`. It stays a GET link (ui's `OrderSummary` draws
  downloads as links), so before anything is read (#357) it refuses 403
  when `Sec-Fetch-Site` is `cross-site` or an `Origin` isn't the page's
  own, then counts `DOWNLOAD_LIMITER` (20 a minute per site and IP, 429
  with `Retry-After: 60`). Then the token reads the order (a wrong one
  makes no downloads call). Buildbase's `DOWNLOAD_LIMIT_REACHED` (403)
  draws the order page with `fileNote` `used-up` (403), `FILE_NOT_FOUND`
  with `gone` (410), words `order.file`; any other refusal is no order.
- `/order/invoice?order=&token=` (#357) has the same guard and count, then
  reads the order and, when `hasInvoice` (paid, partly refunded or
  disputed), Buildbase's invoice (storefront.orders.invoicePdf.list,
  `x-order-token`). Only a body that opens `%PDF-` and is under 2 MB is
  passed on: 200 `application/pdf`, `Content-Disposition: attachment`.
  Anything else draws the order page with `fileNote` `no-invoice` (404).
  Buildbase answers 409 `INVOICE_UNAVAILABLE` (problem `no_issuer`) when
  the seller hasn't set up invoice details; that is `no-invoice` too, not
  busy (#798). Before #798 it showed "We can't read this order right
  now". The app has no screen for invoice details yet (#799).
  The order page links it under the order as "Download the invoice"
  (`orderInvoicePath`); the render takes `/file` or `/invoice` off the
  path, so the links on a page drawn there still point at `/order`.
- The stand-in answers the guest downloads route and the invoice
  (`GET /api/v1/guest/:orgId/orders/:id/invoice.pdf` with `x-order-token`,
  storefront.orders.invoicePdf.list): a made-up PDF for a paid order, which
  issues `invoice` ({ number, issuedAt }) on the order the first time; an
  unpaid order, a wrong token or another org's order is 404. Both are in
  `src/lib/selling/contract.ts` and covered by `stand-in.test.ts`.
- `levuche.page/order` (and the dev host's `/order`, which is why `order`
  and `orders` are reserved handles) reads the order and 303s to the
  `/order` of the page that put its item on sale (`sale_confirmations` in
  the seller's workspace); with none found, the order on a neutral page.
  The org's "Order page" setting in Buildbase's console must name
  `https://levuche.page/order` (production) or
  `https://sites-dev.levuche.com/order` (development) for receipts to be
  sent; the owner sets it in each environment (docs/SITES.md).
- Every answer is `no-store`, `noindex` and `Referrer-Policy: no-referrer`,
  with the pages' CSP (`form-action 'self'`, no script, no framing): the
  query holds the token. Logs carry status codes only, and every error the
  Worker logs goes through `sites/src/log.ts` (`withoutQueries`,
  `loggable`), which cuts any address's query to `?…` (#357).

## Tools on an own domain

Chat, visit counters and ad pixels an owner turns on by an ID
(docs/SITES.md "Tools on a page"; `src/lib/page-tools.ts`,
`sites/src/page-tools.ts`, `sites/src/tools-script.ts`).

- Drawn pages and kept copies never hold a tool: `withTools` adds them to the
  answer in `carry`, for `ownDomain` only. Never put a script in `render.tsx`.
- The script is plain JavaScript in a string, so no build adds to it. It's
  tested in a stand-in browser (`page-tools.test.ts`) and in real ones
  (`e2e/page-tools.spec.ts`, which answers the own domain itself).
- A yes is kept by tool name, not only by group: a tool added later is asked
  about again.
- Text for visitors with two underscores in a line reads as slanted: say
  "names start with _ga".
- `byHostname` shows the page without tools when their tables can't be read.

## Security

CSP `default-src 'none'; style-src 'unsafe-inline'; img-src https: data:;
media-src https:; object-src and frame-src <the players' own sites>; base-uri 'none'; form-action 'self'; frame-ancestors
'none'` plus HSTS, nosniff, COOP, CORP. `securityHeaders(appUrl(env))`
adds `font-src <the app's origin> https://fonts.levuche.page` after
`style-src`, so uploaded fonts load from the app's `/fonts/` (or, with
`PUBLIC_FONTS` bound, app#1148, from `fonts.levuche.page/u/`) and free
catalogue fonts from `CATALOGUE_FONT_ORIGIN` (`src/lib/font-origin.ts`,
#1137: the `levuche-fonts` R2 bucket on its own domain, CORS open for
reads), and from nowhere else (`serve.test.ts`). The app's own CSP
(`next.config.ts`) allows the same origin for the editor's previews. `object-src` and `frame-src` name exactly
`PLAYER_ORIGINS` (`visitor.ts`), ui's `IN_PAGE_PLAYER_ORIGINS` copied so
the file stays free of React; `serve.test.ts` fails when the two lists
differ. A player, on the page itself or in a sheet or pop-up, is an
`<object>` that loads only when the visitor opens its cover or its sheet
(ui#364, app#996, #1223); widen these only with ui's list. Amazon Music
has one origin for each of its twelve country sites (ui#498, #1245), so
the list is 24 long since ui 0.30.0. Three lists must move together at a
ui bump that adds a player: this one, `EDITOR_PLAYER_ORIGINS`
(`src/lib/editor-players.ts`, the app's own `frame-src`) and the sample
link in `editor-players.test.ts`; each has a test that fails until it does. The
policy ends with `upgrade-insecure-requests`, dropped only when the app is
on this computer over http (localhost): Safari otherwise moves the page's
own links and forms to https, which wrangler dev doesn't answer. One
cookie only: `page_state` (C14), set by the visitor's own `?state=` link or
form send; never for stats or anything else. The app's cookie never reaches
levuche.page. A live page can't run scripts, so interactive blocks
(Back to top, forms) don't work there yet.

Custom style (C19) lives inside this CSP: `CreatorTheme` writes the site's
and each section's CSS (`CreatorPage` passes `sectionCss` from
`PageBlock.customCss`) into one inline `<style>`, which `style-src
'unsafe-inline'` allows. ui's parser refuses `url()`, `image-set()`,
`@import`, `@font-face`, escapes and anything that could close the
`<style>`, so custom style never loads from another site. The page's
`font-src` (C11) allows only the app's own address, for uploaded fonts,
and the font catalogue's (#1137), and custom style can't name one: `@font-face` is refused. The app draws only
a style with no issues (`fitsValue`, `designTheme`), and Publish waits
for one with any. Sections in a sheet or pop-up (C6) aren't among the
page's blocks, so `pageOverlaySheets` gives each sheet its own scoped
`<style>` (`OverlayStyle`, from ui's `customStyleSheet`).

`worker.ts` passes every answer through `finish()` (`visitor.ts`): it adds
`no-transform` to `Cache-Control`, so Cloudflare injects nothing (Web
Analytics beacon, email obfuscation, Rocket Loader all add scripts the CSP
blocks), and, since `no-transform` also turns off Cloudflare's own
compression, it sets `Content-Encoding` br or gzip (from `Accept-Encoding`)
on text so the Workers runtime compresses the body, plus
`Vary: Accept-Encoding`. `serve()` returns plain responses; tests call
`finish` directly.

Workers Logs keeps only what the code logs (`console.error` in
`worker.ts`): `wrangler.jsonc` sets `logs.invocation_logs: false`, because
invocation logs store each visitor request's headers, IP and user agent
included, for 7 days. Keep it off; never log a request's headers, IP or
query string from the code either. Page stats (below) count on the server
without keeping any of these.

Errors still reach Cloudflare Issues with invocation logs off: Issues finds
uncaught exceptions, failed invocations, 5xx responses and `console.error`
with an error without Workers Logs (Cloudflare docs, "Investigate issues").
`observability.issues.enabled` in `wrangler.jsonc` keeps Issues on; a deploy
without it turns Issues and the alerts off.
The email alerts on Issues are in `docs/DEPLOY.md` "Error alerts" (#163);
don't turn invocation logs on to get alerts.

## Page stats (#167)

Doc: `docs/SITES.md` "Page stats". **The plan is `docs/ANALYTICS.md`**
(parent #455). Read it before changing `stats.ts`, the point shape or the
CSP, and keep it true in the same pull request.

- Schema v2 is built (#456, #458): `record(dataset, kind, request, visit,
{ by, source?, link? })` writes 20 blobs and `[version, 0]`. Build the
  blobs only through `pointBlobs`, so every kind keeps the same order.
- Who counts: `isPerson(request)` (robots, previews, prefetch headers,
  script clients out) and `isCounted` (also not opted out by `Sec-GPC: 1`
  or `DNT: 1`). A short link's D1 total uses `isPerson`; every point uses
  `isCounted`.
- Levuche's own `?lv=self` / `?lv=qr` markers come from
  `src/lib/visit-marks.ts` (`ownVisitHref`, `markedAddress`); never put
  them on an address a creator copies.
- Webmail hosts (`mail.google.com`) are matched before search, or they'd
  read as `search`.
- Link pings (#457): `addPings` in `sites/src/pings.ts` scans our own
  React markup (HTMLRewriter doesn't run under `node --test`). Every draw
  goes through `draw()` in `serve.ts`, which returns the page and its link
  table; never call `render.page` elsewhere or the table and page drift.
  Block ids are cased (uuids, `b_7Kq2`) but `locate` lowercases the path,
  so `countPing` reads the key from `url.pathname`, not `site.path`.
- Playwright sees a ping's request (`resourceType() === 'ping'`) but not
  its response; e2e checks the request, then posts it again for the 204.
- The footer wrapper's `data-page-footer` (`creator-page.tsx`) and ui's
  `data-grid-block` are contracts with `pings.ts` (ui#233): don't rename.
- Picture sizes: `withPictureSizes` in `sites/src/pictures.ts` scans the
  drawn page like pings.ts and gives each `<img>` of an uploaded picture
  (`<APP_URL>/files/<uuid>`) its `width`/`height` from D1, a `srcset` of
  `?w=` copies and `sizes`. `sizes` comes from the block's own width, or
  from the enclosing `data-grid-block` cell's `--grid-p/t/d-col` spans and
  the `ul[data-items]` (or carousel `div[data-items-track]`) counts, inside
  the page frame (column, or theme `--site-page-width`, default 1152 px).
  The first picture wider than 200 px gets `loading="eager"` and
  `fetchpriority="high"`. It runs in `draw()`, the form answer and the
  showcase, so the cached HTML carries it. A D1 failure draws the page
  without sizes. React writes `srcset`/`fetchpriority` lowercase; the
  scanner reads them case-blind. `data-frame="column"` picks the column's
  `sizes`, so don't rename it either; the same goes for ui's
  `--grid-*-col`, `--items-*` and `data-items-track` names.
  The screens switch at `SCREEN_WIDTHS` in `pictures.ts` (the grid's
  tablet and desktop, a list's tablet and computer, in px), kept there so
  the Worker's tests load it without ui. `screen-widths.test.ts` checks them
  against ui's `GRID_BREAKPOINTS` and `ITEM_SCREENS` (#1189): when a ui bump
  moves them (ui#496: 768 and 1024 px for all three), change `SCREEN_WIDTHS`
  and the `sizes` strings in `pictures.test.ts` in the bump PR.
- Pictures from other sites (`src/lib/kept-pictures.ts`): at publish,
  `keepOutsidePictures` copies every picture setting (`walk` over each
  section's `picture` fields, and the page's background `image` and
  `layers`) whose address is https on another site, at most
  `MAX_NEW_COPIES` new ones a publish, 4 at a time, with
  `fetchLinkPicture` (no private hosts, size and type checked) and
  `keepPicture` (JPEG, PNG and WebP only). `store.publish(..., pictures)`
  shows the copies in the version (`withKeptPictures`); a picture with no
  copy is left out and the outcome is `published-left-out-<n>`, the agent
  answer `pictures_left_out`. The draft keeps the creator's address, and
  `sinceLive` reads copies back (`unkeptPictures`, `keptSources`), so a
  copy is never a change to discard. A section or background with a
  picture left out keeps its draft settings in the version's `leftOut`
  (not drawn), which `unkeptPictures` puts back: a left-out picture is no
  change either, and Discard never clears it from the draft. Links are never touched, even to the
  same address. Pages published before: `keepLivePictures`, by a Levuche
  admin with `POST /api/staff/kept-pictures` (`{ after, limit, check, run }`):
  with neither it only counts; `check: true` fetches each picture and lists
  in `left` those that couldn't be copied, with a `reason` (`refused` with
  its `status`, `unreachable`, `not-a-picture`, `too-big`, `cut-off`,
  `wrong-type` for a GIF or SVG, `too-large`, `broken`, `full`, or `later`
  past `MAX_NEW_COPIES`), writing nothing (`checkOutsidePictures`); `run:
true` writes the live version over in place, showing each copy
  (`withCopiesShown`). Unlike publish, the run never takes a picture away:
  one it can't copy stays as it was, is listed in `left`, and the next run
  tries only what is still on another site. The Worker's cache is keyed by
  build, so pages show copies from the next deploy. Then, and only once a
  check lists nothing left (or the owner has accepted what is), set
  `PICTURES_FROM_APP_ONLY` to `on` on the sites Worker; a picture still on
  another site then stops loading. Order: DEPLOY.md, "Copy the pictures of
  pages published before copying". The switch: `securityHeaders` narrows `img-src` to `'self'`, the app
  and `data:`. Videos (`media-src`) are unchanged. Older versions keep
  their addresses, so a rollback to one published before copying shows
  them from where they were, and blocked with the switch on until the
  next publish.
- Every page under `/draft/`, `/showcase/` and `/view/` (the signed-in
  Preview screen's frame, app-editor-dashboard; a preview's subpages too)
  sends `PRIVATE_PAGE_HEADERS` from `src/lib/private-paths.ts`, matched
  with `:path*` in next.config.ts: no-store, no-referrer, noindex. A new
  private route goes under one of those prefixes or into `PRIVATE_PATHS`.
- A creator's page on those links runs sandboxed (`PRIVATE_PAGE_SANDBOX`,
  no `allow-same-origin`): an origin of its own (`window.origin` is
  `"null"`), apart from the app's. A draft's pages are sandboxed whole. A
  showcase's link draws its badge, Claim, Remove and an example's tags on
  the app's origin, since a form posted from a sandbox comes from origin
  `null` and `refuseCrossSiteFormPost` refuses it; the page itself is an
  `<iframe sandbox>` (`SHOWCASE_FRAME` in showcase-view.tsx) of the same
  address with `?frame=1`, which sends the page alone, sandboxed, with
  `frame-ancestors 'self'` and `X-Frame-Options: SAMEORIGIN`. The site's
  other pages are the same address with `&page=<path>` too, which the menu
  inside the frame links (#6).
  `privatePageHeaderRules({ policy, enforced })` writes them: Next.js keeps
  only the last header of a name, so where the app's CSP is enforced the
  sandbox is added to it, never sent beside it. Build files send
  `Access-Control-Allow-Origin: *` (next.config.ts for `next start`,
  `public/_headers` on Cloudflare), because the sandboxed origin loads
  fonts in CORS mode. An app form, or anything that needs the person to be
  signed in, goes outside the frame and never on a draft page. The editor's
  own preview is drawn in place, in the app's document; giving it a frame
  of its own needs its own address, a later step.
- The app's own draft preview (`/draft/[token]`) and showcase
  (`/showcase/[token]`) pages draw blocks in React, not through the Worker,
  so they size pictures before drawing (#1202): `pagePictureSizes(db,
blocks)` in `src/lib/sized-pictures.ts` reads every uploaded picture's
  size from D1 at once (`pictureSizes` in `src/lib/picture-sizes.ts`,
  shared with `sites/src/pictures.ts`), and `pageBlocks(..., { pictures })`
  gives each picture setting its `width`, `height` and `srcSet` of `?w=`
  copies. `tech-stack` and `qr-code` take a bare address, so they stay as
  saved (`ADDRESS_ONLY`).
- Binding `PAGE_STATS` in `sites/wrangler.jsonc`: dataset
  `levuche_page_stats`, and `levuche_page_stats_dev` under `env.dev`
  (bindings aren't inheritable, so env.dev repeats it). Cloudflare makes
  the dataset on its first write; nothing to create by hand.
- `serve.ts` computes `person = !head && isCountedVisit(ua)` once the site
  is live, and `count('view' | 'click')` calls `record()` (`stats.ts`).
  A `view` is written for a page or written policy that is drawn, a cache
  hit, or a 304; a `click` for `/go/<name>` (beside D1's `countClick`).
  Nothing for robots.txt, sitemap, share picture, icons, redirects or
  missing states.
- Point shape (keep it stable, #27 reads it): `index1` site id; `blob1`
  kind; `blob2` `/` + path; `blob3` `request.cf.country` (two letters or
  ''); `blob4` `deviceClass(ua)` phone/tablet/desktop; `blob5`
  `referrerHost(Referer)`; `double1` live version. Add new fields at the
  end (`blob6`, `double2`), never reorder.
- Never write the IP, full user agent, query string, referrer path, or
  anything from cookies. No cookie or script on the page for stats, ever.
- Planned privacy rules (`docs/ANALYTICS.md` section 10): a request with
  `Sec-GPC: 1` or `DNT: 1` isn't counted; link pings can be turned off
  per country with `STATS_PING_OFF`; owners, keys and agents get daily
  totals only. The approved privacy wording (website#199) promises these,
  so code must match it.
- Ad tags (app#269, `ad-tags.ts`): for a handle in the Worker var
  `AD_TAGS_SITES` (empty in the repo; Levuche's own pages, never a
  creator's), a visit with `utm_*` or an ad click id (`fbclid`, `gclid`,
  …) gets the kept copy with those tags added to links to Levuche's own
  hosts, and `utm_content=<page>` when nothing names it. That answer is
  `private, no-store` with no ETag and is never kept, so the kept copy
  stays clean. Footer links (`utm_source=levuche_page`) are left alone.
  Nothing is stored; it is off until the ads legal check is done.
- `record()` does nothing without the binding (tests, local dev) and
  catches a throwing `writeDataPoint` (logs once, page still served). Don't
  `await` it: `writeDataPoint` is non-blocking and returns void.
- Tests: `serve.test.ts` passes a stand-in `PAGE_STATS` and a request with
  `cf` set via `Object.defineProperty` (Node's `Request` drops `cf`).
- Limits (Cloudflare docs, read 2026-12-02): 20 blobs, 20 doubles, 1 index
  (≤ 96 bytes) per point, 16 KB blobs, 250 points per request, 3 months'
  retention, sampled (count with `SUM(_sample_interval)`). Workers Paid:
  10M points written and 1M reads a month included; not billed yet.

## Icons

`/favicon.ico`, `/favicon.svg`, `/apple-touch-icon.png` (`ICONS` in
`serve.ts`) answer at the root of every host before any routing, whatever
the site's state, `max-age=86400`. The bytes are the app's `public/` files,
bundled by the Text (svg) and Data (ico, png) rules in `wrangler.jsonc`
and returned by `Renderer.icon`. `document()` in `render.tsx` links all
three on every page. Creators can't set their own icon yet.

`document()` also takes the page's `design` (creator pages and policies):
`<html lang>` is `pageLanguage` (the design's checked language tag, else
`en`, #252) and `<meta name="color-scheme">` is `colorScheme` (`light dark`
when the page follows the device, else `dark` when white reads better on
the page colour, as on Night, #285), both in `src/lib/design.ts`.
`<html style>` is `pageRootStyle`: that color-scheme and the page colour
(`light-dark(…)` for a page that follows the device). The meta tag alone
isn't enough, because `@levuche/kit`'s theme gives a root without
`data-lv` Levuche's light colours and `color-scheme: light`. Intro and
missing pages are Levuche's own: English and light.

## The menu between pages (#6)

- `siteMenu(pages, { base, at, handle })` (`src/lib/site-menu.ts`) answers
  what the menu says, or null when only Home shows, so a one-page site's
  HTML doesn't change. Pass it to `CreatorPage` or `PolicyView` as `menu`,
  with the `base` that page is served at: a typed "/shop" breaks on the dev
  host and in previews.
- `SiteMenu` is the bar and `SiteMenuSheet` the list under More, which comes
  after the page so its h2 isn't above the page's h1. Its presses aren't
  pinged: the page they open is a view with the channel `internal`.
- The bar is fixed at the bottom of a phone, so whatever else sits there
  moves up while there is a menu: the badge and Back to top in
  `CreatorPage`, the "Preview only" mark in `render.tsx`. A new thing fixed
  at the bottom has to as well.
- A page beside Home with no profile gets its name as a hidden h1
  (`untitled`, CreatorPage's `title`).

## Drawing creator pages (shared by editor, overview, draft, live)

- `src/components/creator-page.tsx` `CreatorPage({ blocks, frame, theme,
layouts, preview })` inside `CreatorTheme`. Every place that draws a
  page passes the page's saved `layouts` (live, private preview, staff
  report, showcase share link): left out, a beside page falls back to the
  starting layout. The showcase link once did, and the team's arrangement
  was lost (Dec 2026, e2e "a showcase keeps the team’s arrangement").
  Pass `words` too (#1335), or the page's built-in words stay English:
  `await wordsForPage(design)` on a server or in the Worker,
  `usePageLanguageWords(design.language)` in the browser. A new line the app
  writes for visitors goes in `src/lib/visitor-words.ts`, in every language
  there (its test fails on one left in English), and is read with
  `visitorWords(usePageLocale())`.
- Frames (`src/lib/page-layout.ts`): `beside` (default; ui `SiteGrid`,
  profile column sticky on tablet/desktop, stacked on phone) and `column`
  (ui `SitePage`). Sticky only when `staysInView(id, layouts, sideIds)`
  says so: at an edge of the grid, with nothing but other side blocks
  under it in its columns. On a page of tiles, sections sit under the
  profile, and a sticky one slid over them while scrolling (#637), so it
  scrolls with the page there. Pass the side ids, or the default side
  column (profile over social icons) stops sticking.
- `src/components/page-blocks.tsx` `pageBlocks(blocks)` → `readyProps`
  (safe links, https or uploaded pictures, unfinished items dropped; a
  block missing required fields is left off the live page).
  `readyProps` and `blockProblems` first fill what a saved setting implies:
  `withOpenQuestion` (FAQ) and `withStoresFromLinks` (an App badges store
  left on Auto takes App Store or Google Play from its apps.apple.com or
  play.google.com link, #518).
- Outline: the profile's name is the live page's one h1; every section
  whose registry `appOnly` lists `headingAs` gets `h2` there through
  `sectionHeading` in `src/lib/blocks.ts` (#287). In the editor sections
  keep ui's own level and the profile is a `p`.
- `preview` renders a `div`, not `main`.
- Link icons (`linkIcon` in `src/lib/link-icons.ts`, for social icons and
  link rows): a social address gets ui's `SocialPlatformIcon` (found with
  `socialPlatformFromHref`), email an envelope, Vimeo a play button, a row
  with a site icon kept in the app's own files (`isKeptPicture`:
  `<app>/files/<id>` on this app or a `levuche.com` host) that icon, the
  rest a globe. Before this, the app drew a shared camera, play button or
  globe, so TikTok looked like YouTube and X or LinkedIn showed a globe;
  `e2e/every-section-live.spec.ts` checks each mark by `data-platform`.
  A globe alone says nothing, so a social icon that would be one shows the
  link's name beside it (`namedSocialLinks`, #685): the link gets
  `data-link-named` and the section's `NAMED_PILLS` class widens it from a
  round icon to a pill. Never draw a site icon from the site's own server
  or a favicon service: the page would load from another site at view
  time. `src/lib/link-icons.ts` is in `sites/src/site.css`'s `@source`
  list, so its classes reach live pages.

## Policies (#10)

- Creator links: Privacy policy, Terms, Refund policy, Legal notice, plus
  other pages with their own title in `legal.custom`, links only (https and
  ui's `isSafeHref`), in `sites.legal`, published with the draft. The foot
  lists the four kinds in `LEGAL_KINDS` order, then written other pages,
  then custom links (`footerPolicyLinks`). The Worker must be deployed with
  the app for custom links to show; an older Worker ignores them. Logic in `src/lib/legal.ts` (pure, tested), drawing in
  `src/components/site-footer.tsx`.
- Written policies: `serve.ts` reads the version's pins
  (`pinnedPolicies`, `src/lib/policy-pins.ts`, no React) beside the
  snapshot. A page path wins; else a pinned policy with that slug is drawn
  by `Renderer.policy` (`PolicyView`, cached like a page); else an old slug
  of a pinned policy 301s to its new one (`movedPolicy`); else 404.
  Sitemap adds each pinned slug. Pause, offline, delete and hide from
  search apply as for pages because they're checked before.
- Footer order (`footerPolicyLinks`): written policies at
  `${base}/${slug}`, then links for kinds no written one covers. `base` is
  `site.base` live and `/draft/<token>` on the preview, where
  `/draft/<token>/<slug>` shows `newestPolicies` (drafts marked).
- A new policy's address (`src/lib/policies.ts`): `slugFrom(title)` cuts
  after a whole word at `MAX_POLICY_SLUG` (40); `freeSlug(base, taken)`
  adds `-2`, `-3`… cut to make room, each checked by `slugError` (#289).
  The app's Add policy and the agent's policy tool both use it.
- Adding a component a live page draws (like `policy-view.tsx`) needs an
  `@source` line in `sites/src/site.css`.
- Decided by the owner's team (2026-11-26): the creator's links first;
  Levuche's Terms, Privacy and Cookie links in small print beside the
  credit line, never removable.
- `legal-note.tsx`: `FormPrivacyNote` is drawn right under each form
  section, contact form and newsletter sign-up (`isPostingBlock`) when
  `pageBlocks` and `pageOverlaySheets` get `privacy`
  (`privacyPolicyLink(policies, legalLinks(legal), base)`: written beats
  linked, as in the footer). The live page (`render.tsx`) and the private
  link (`draft/[token]`) pass it; the editor and the staff view don't.
  Nothing shows without a Privacy policy. ui's form blocks have no slot for
  it, so it sits after the block in the same grid cell. `CheckoutTermsNote`
  is for just above a buy button (PackCheckout's `consent` slot).
- A newsletter sign-up shown as a tile keeps its form in a `<details>`
  with no script; on the `?sent=` page that box is closed again, so the
  visitor's "Thanks" sits inside it (ui has no prop to open it yet).
- The privacy reminder (editor, Publish, `publish_site`'s
  `privacy_reminder`) uses `detailsKind(block)` (ui registry: `onSubmit` =
  collects details, `sellState`/`renderBuy` or a selling form = can sell).
  A block that can sell sells only once one of its product settings, at any
  depth, holds a real product ref: `sellsProduct(type, props)` in
  `src/lib/blocks.ts`, over `src/lib/selling/product-link.ts` (B4). Use
  that one check wherever "does this section sell" comes up, so a new
  section with a `type: 'product'` setting needs nothing more. It never
  blocks a publish.

## The separate CSS build

Live pages use `sites/src/site.css`, not the app's `globals.css`. If a live
page starts using classes from a new app component, add that file to the
`@source` lines there, or the classes won't exist on levuche.page. Run
`npm run sites:css` before `npm run sites:dev`.
`sites/src/stylesheet-sources.test.ts` (#1190) walks every file
`render.tsx` reaches and fails when one that names classes isn't in the
list, so `npm test` catches a forgotten line. That includes helpers in
`src/lib` that page-blocks calls, like `src/lib/selling/pack-row.ts`:
#1220 missed its line and dev's CI caught it.

The page-wide focus ring (`:focus-visible` in `site.css`) is
`var(--site-text, var(--lv-primary))`: the text colour where the focused
control sits, so it is at least 3:1 on every look, light and dark, and on
coloured sections. Never Levuche's navy on a creator page: it was about
1.5:1 on dark looks (#1179). `sites/src/focus-ring.test.ts` checks it.

## Local and deploy

- `npm run sites:dev` builds the CSS and the picture drawer (`sites:og`)
  and runs `wrangler dev --env dev`. The bundle is ~1 MB gzipped with the
  drawer's WebAssembly.
  `npm run sites:build` is CI's dry run.
- Deploy runs from `deploy.yml` with `--var BUILD_ID:<sha>` so old cached
  HTML isn't reused, and `--var BUILDBASE_ORG_ID` (plus
  `BUILDBASE_ENVIRONMENT` on dev) from the app's own repository
  variables, for the intro's price. The sites Worker reads the app's D1 and has no
  `migrations_dir`; the app's deploy migrates. It also writes to Analytics
  Engine (`PAGE_STATS`: `levuche_page_stats`, `levuche_page_stats_dev`),
  which must be on for the account, or Cloudflare refuses the deploy with
  error 10089 (#245, docs/DEPLOY.md).
- Trying a branch on dev: **Run workflow** on `deploy.yml` from `dev` with
  "Branch to put on the dev app" deploys that branch's head (CI passed,
  its pull request's CI counts) to app-dev and sites-dev, `BUILD_ID` its
  sha, until dev's next deploy. Production never takes a branch
  (docs/DEPLOY.md "Trying a branch on the dev app").
- Dev: `sites-dev.levuche.com/<handle>` (`SITES_PATH_HOST`), noindex.
  The app's dev build sets `NEXT_PUBLIC_SITES_PATH_HOST` to the same host
  (deploy.yml) so `siteAddress` shows dev addresses. Build every address in
  the app with `siteAddress`, never `${handle}.levuche.page`: on dev that
  opens production, whose page says the address is free (#292).
  The dev Worker's `WEBSITE_URL` is dev.levuche.com and `APP_URL`
  app-dev.levuche.com, so a dev page's "Made with Levuche", policies,
  Get started and Report links stay on dev. In the app, `websiteUrl`
  (`src/lib/site.ts`) does the same; never write `https://levuche.com` by
  hand (use `websiteUrl`, `galleryUrl`, `examplesOrigin` or
  `onOurWebsite`).
  `<handle>.dev.levuche.page` would need a certificate past Universal
  SSL (it covers one subdomain level): Advanced Certificate Manager, a paid
  add-on, or a separate dev domain.
- Speed: `npm run sites:speed <address>`.
- After the sites Worker deploys, `deploy.yml` reads `/_health` on
  levuche.page (production) or sites-dev.levuche.com (dev): yes or no for
  each selling setting, never a value (`sellingHealth` in `buy.ts`).
  Selling on with `CHECKOUT_HOSTS` or the Buildbase key missing fails the
  deploy (#772). The route answers only on the apex and the dev host, so a
  creator page keeps `/_health` for itself.
- Then the browser checks in `e2e/deployed/` run against what was just
  deployed (projects `deployed` and `deployed-phone`), and again every night
  in `nightly.yml`, which opens a `nightly check` issue on failure. They
  only read: never sign in, save, publish or press **Continue to payment**.
  A new page or flow that must work after each deploy gets a read-only spec
  there; it runs in PR CI against the local build too (`target.ts` picks
  the hosts). The live test page comes from the repo variables
  `E2E_LIVE_PAGE_DEV` and `E2E_LIVE_PAGE_PRODUCTION` (docs/DEPLOY.md).
- The same nightly run reads our DNS over DNS-over-HTTPS and the end dates
  of levuche.com and levuche.page over RDAP (#1537,
  `scripts/dns-check.mjs`, the list `DNS_RECORDS` in
  `src/lib/dns-check.ts`). levuche.page's apex, its wildcard (through the
  made-up handle `nightly-dns-check.levuche.page`) and `domains` must answer
  Cloudflare addresses, so must stay proxied. Change the list in the same
  pull request as a DNS change; never put a verification token in it
  (docs/DEPLOY.md, "The nightly DNS and domain check").
  Locally the Worker's root sends the intro to `https://localhost/` (no
  port) and its icons load over http, which its CSP refuses: the specs
  check the redirect and ignore those icon refusals when not deployed.

## In the end-to-end tests (#185)

- `playwright.config.ts` starts the Worker itself:
  `npm run sites:css && npm run sites:og && npm run sites:player`, then, in
  `sites/`,
  `wrangler dev --port 3102 --persist-to ../.wrangler/state
--local-upstream localhost:3102` with
  `--var SITES_PATH_HOST:localhost --var SITES_NOINDEX:true
--var APP_URL:http://localhost:3100
--var NEXT_PUBLIC_APP_URL:http://localhost:3100`. The last one matters:
  `isPictureAddress` (`src/lib/pictures.ts`) keeps uploaded pictures only
  on `appUrl`, read from `NEXT_PUBLIC_APP_URL`; without it the Worker took
  the production address, dropped every uploaded picture and every
  Picture section from live pages in the tests, and nothing failed. For
  /buy it also gets `SELLING:on`, `BUILDBASE_SERVER_URL` (the stand-in),
  e2e/e2e.env's made-up org key, `CHECKOUT_HOSTS:localhost` and
  `BUY_ITEM_CACHE_SECONDS:0`. It uses the top-level config, whose
  D1 id is the app's, so it reads the same local database `next start`
  and `wrangler d1 migrations apply DB --local` use. Never `--env dev`
  there: that's the dev D1's id, a different local file, and pages
  published in the test would never show.
- **`--local-upstream` is required.** Without it wrangler dev hands the
  Worker the first route's host, `levuche.page`, so every request reads as
  the bare domain and gets the intro (or a 301 to `/`), never a page.
- `locate` compares the hostname, not the port, so `localhost:3102/<handle>`
  works. The root `/` of the path host 301s to `https://localhost/`
  (`introHome`), so the server's ready check is `/favicon.ico`, which
  answers on every host.
- `e2e/live-page.ts` signs in and publishes a page (`livePage`);
  `e2e/sites-worker.spec.ts` reads it back from port 3102 (desktop only);
  `e2e/buy.spec.ts` (and `e2e/calls-buy.spec.ts`, #370) runs in the buy-chromium, buy-firefox and buy-webkit
  projects (local runs only): it puts a section on sale straight in D1
  (version 2, `sale_confirmations`, `version_sales`, the pilot and the kill
  switch on), then buys through `/buy` and the stand-in's checkout, lands
  on `/order` with the stand-in's order and token, and follows the
  download to the stand-in's link. On a deployed preview both are skipped.
- `e2e/every-section-live.spec.ts` adds every section in
  `get_section_catalog` through `/mcp`, publishes on the Publish screen and
  checks the live page and the editor preview draw the same sections, each
  picture answers, and nothing scrolls sideways (desktop and phone). A new
  section fails it until it gets settings in `SETTINGS`
  (`e2e/section-settings.ts`, shared with the render check). Players with no
  readable poster are drawn as link cards (this run reaches no other
  site), which the spec allows. The live page's CSP allows only https
  pictures, so it asks for each picture instead of reading the page.
- The Worker keeps pages in `caches.default`, in wrangler dev too: a test
  that changes a live page and reads it again needs a new handle or a
  new version, not the same address read twice.

## Sample page drawings: what a deploy changes on live pages (#1177)

A version keeps data, not HTML: the Worker draws it with the code it was
built with, @levuche/ui included, so a ui bump or a change to how sections
are drawn changes every creator's live page without a republish. Two
things watch for that:

- **The ui each version went out with:** `versions.ui_version` (migration
  0057), written by `publish` and `republish` from `UI_VERSION`
  (`src/lib/ui-version.ts`, read from `@levuche/ui/package.json`). Older
  versions have NULL. Nothing shows it yet; read it in D1 to tell a page
  that changed with a release from one that was republished.
- **The render check:** `e2e/render-check.spec.ts` (desktop project, local
  runs, so the e2e job in CI) puts each sample page in
  `e2e/render-check/samples.ts` live straight in D1 under a handle new to
  the run, reads it from the Worker and holds the HTML against
  `e2e/render-check/drawings/<name>.html`, which is how the last release
  drew it. Any difference fails and names the pages; each new drawing is
  attached to the report. The samples are made up (every section from
  `SETTINGS`, both frames, a dark and a paper design), never a creator's
  page, since this repo is public (the owner's choice, Dec 2026).
- **When the change is meant** (a ui bump, a new section, a drawing fix):
  run `UPDATE_DRAWINGS=1 npx playwright test render-check --project=desktop`
  and commit `e2e/render-check/drawings/` in the same PR, so its diff
  shows reviewers what changes on live pages. With the Worker and the
  stand-in Buildbase server already running (as playwright.config.ts
  starts them), a config with no `webServer` runs just this spec without
  building the app.
- Left out of a drawing: the run's handle (back to `sample-<name>`), the
  sharing picture's name (it is made from the handle) and the stylesheet,
  which is the same on every page and large. The HTML carries every class,
  so a class change shows (ui#496's 768 and 1024 px widths changed the two
  `beside` pages: `@2xl`/`@4xl` to `@3xl`/`@5xl`); a change only to what a
  class or token means in CSS does not.
- The drawings are in `.prettierignore`: they are the Worker's HTML as
  drawn, one tag to a line.

## Preview links

- `<sites>/preview/<handle>/<code>` (`sites/src/preview.ts`,
  `drawPreview` in `serve.ts`) answers only on levuche.page itself and
  the dev host (`SITES_PATH_HOST`), before the intro and every site
  lookup, whatever state the page is in. The app builds the address with
  `previewAddress` (`src/lib/preview-link.ts`) from the same settings,
  plus `NEXT_PUBLIC_SITES_ORIGIN` for the browser tests' local Worker.
- It draws the draft with the live renderer, `preview` set: a note at the
  top and the "Preview only" badge, outside `CreatorPage` and after it,
  `!important` styles, the top layer. A creator's custom style is scoped
  to the page's own element and can't reach them; keep them outside it.
- No `sales`, no sharing picture, no `addPings`, no stats point, never
  cached. `previewHeaders` adds `form-action 'none'` and a `sandbox`
  without `allow-forms` or `allow-same-origin`. It keeps `allow-scripts`:
  the policy has no `script-src`, so nothing runs, and without it
  Playwright can't read the page (its locators and the accessibility
  check hang).
- Page states (C14) work there as on a live page: `drawPreview` answers a
  `?state=` link with a 303 and the `page_state` cookie, `Path` the link's
  own address and `Max-Age` what's left of the link. `startOver` on the
  preview badge is the note's "Start over as a new visitor", drawn only
  while a state is on. Any change to state links on live pages needs the
  same in `drawPreview`.
- Footer and policy links under a preview are full addresses, so
  `SiteLink` opens them in a new tab, as on a live page: a test that
  follows one waits for the new page.
- Ended (or paused, deleted, showcase, another workspace now): 410 "This
  preview has ended", nothing of the page. Unknown code: 404 `none`.

## Pitfalls

- A visitor's page lookup reads a D1 read replica (`findSiteNearby`,
  scale check Dec 2026), which can lag the primary by a moment. Only a
  live page or a permanent showcase is trusted from it; paused, taken down, redirected or not
  found is asked again of the primary, so nobody is turned away or sent a
  cached 301 on an old answer. What lag can still do: a page just
  published may show its previous version, or a page just taken down
  show briefly, until the replica catches up. A form post or a buy always
  reads the primary. Don't move another lookup to a replica without the
  same "only trust the good answer" rule.
- The sites Worker keeps dashboard variables on deploy only because
  `sites/wrangler.jsonc` has top-level `"keep_vars": true` (#772). Without
  it each deploy removed `SELLING` and `CHECKOUT_HOSTS` and `/buy` said it
  wasn't taking orders. A value in `vars` or a deploy `--var` still wins
  over the dashboard. On dev, `BUILDBASE_API_TOKEN` must be a key made in
  the development environment (`<orgId>-<env key>:<secret>`), since the
  order page's guest paths take the org id from the key.
- Guest checkout must start on Buildbase's server route with the buyer's
  `buyerIp` (#350), never the browser route from the Worker: there every
  buyer shares one per-address allowance (10 a minute) and a refused key
  role shows as busy on every press, with `(401` or `(403` in the log.
- The app's root layout loads Buildbase (tags, cookie banner, referral),
  New Relic and the WebMCP tools on every page. A page of the app that
  shows a creator's page to visitors (`/draft/<token>`, a showcase's
  `/showcase/<name>/<code>` or older `/showcase/<token>`, #565) must
  start with a path in
  `src/lib/private-paths.ts`, which turns all three off, and get its
  `noindex`, `no-store` and `no-referrer` headers in `next.config.ts`.
  `e2e/showcase.spec.ts` checks no request reaches Buildbase from one.
- Showcase links (owner, 18 Dec 2026) are `/showcase/<name>/<code>`:
  the page's name on levuche.page so the creator sees their own name in
  the DM, then a 12-letter random code (no 0, 1, i, l, o). Only the code
  opens the page; a name that isn't the page's now (address changed,
  typo) redirects to the right one, and `/showcase/<code>` alone works
  too. Links made before are 64-letter tokens and keep working, bare or
  with the name in front. Both routes draw `src/app/showcase/showcase-view.tsx`
  (`[token]/page.tsx` and `[token]/[code]/page.tsx`); both paths need
  their headers in `next.config.ts`. Never make a link from the name
  alone: an unclaimed page is private, and anyone could open it.
- A showcase link's chat card (22 Dec 2026) is made for the creator:
  `showcaseLinkMetadata` in `src/app/showcase/showcase-view.tsx` (each
  route's `generateMetadata`), words in `SHOWCASE_WORDS.made`, the card in
  `src/lib/showcase-card.ts`, and its picture drawn with `next/og` at
  `/showcase/<code>/card.png` (`[token]/card.png/route.tsx`, a static
  segment beside `[code]`, which a 12-letter code never meets): the page's
  own sharing picture (C17) where set, else `ShowcaseCardPicture`, a phone
  showing the page. It reads only the showcase's own account and draft,
  never its lead, and `shownOnLink` (showcase-view.tsx) decides which
  sections both the page and the card show: pass it to `showcasePreview`
  in both places or the picture's hash in the page won't match the route's.
  Pictures are read from R2 for an upload (not fetched from the app itself)
  and made JPEGs with the IMAGES binding when they're WebP: resvg draws no
  WebP. Locally, `next start` has a working IMAGES binding; a photo must be
  on https for `profile()`, so a local check serves pictures from a
  self-signed https server with `NODE_EXTRA_CA_CERTS` and `NO_PROXY`.
  An example (permanent), a bad link and the notices keep Levuche's card
  (`SHOWCASE_WORDS.card`, `showcaseMetadata`). No `og:url` either way. If
  a sent link shows another site's card, look at the message first: a chat
  app makes one card per message, from the first web address in it, so a
  creator's site named before the link wins (12 Dec 2026).
- A showcase page (docs/SITES.md "Showcase pages") is never public before
  it's claimed: `siteStore.publish` and `setPreview` refuse it in SQL, so
  any new way to make a page live must check `showcase_for IS NULL` too.
  The one exception is a permanent showcase: its address shows its draft
  as an example (never published, `no-store` for browsers, `noindex`, home
  path only; `drawExample` in `sites/src/serve.ts`, docs/SITES.md). Its
  drawing is kept in the Cache API under `findSite`'s `draftAt`
  (`draft_changed_at` and `updated_at`), so a new write that changes what a
  draft looks like must move one of them. Keep the
  `showcase_permanent = 1 AND showcase_removed_at IS NULL` check in
  `findSite` if you touch it, or every showcase leaks.
- Make a page like this on a permanent showcase is a quick copy (#1110):
  `/new?showcase=<token>&quick=1` makes the page at once (`quickCopy` in
  `new/actions.ts`, sharing `makeSite` with the form) and a second visit
  opens the same copy (`ownCopyOf`, by the person's own Buildbase id). Build
  any new link to it with `quickCopyHref` (`src/lib/quick-copy.ts`), which
  keeps only `utm_*` and `ref`.
- A page made on levuche.com's home page comes to `/new?…&quick=1&made=1`
  after the `#` (`src/lib/home-start.ts`, docs/SITES.md). The server never
  sees it until the form is sent, so `/new` can't redirect on what is in it:
  decide in `quickCopy`. Never log it or put it in a query. Its sections are
  the editor's own and go through `savedProps`; keep `plain()` dropping every
  address but our own files and the made-up ones (`isPlaceholder`), since
  anyone can write such a link by hand. The website draws the page with the
  same sections and settings, so change a section's look in Levuche/ui, never
  in one of the two. The editor opens on
  the page itself on a phone (`initialView`), for this and any quick copy.
- A copy leaves out the example's own "Make yours" band (#1107): any section
  that links to `/new` or `/like/` on the app, found by its link
  (`withoutMakeYours`, `src/lib/make-yours.ts`), so no showcase needs
  marking. A list loses only the items that lead there. A band that links
  anywhere else, such as levuche.com, is copied.
- A plain form POST (one that works without a script) can't use the SDK's
  `refuseCrossSiteAuthPost`: it answers "Content-Type must be
  application/json". Use `refuseCrossSiteFormPost` in
  `src/lib/same-origin.ts`. Pages sent with `Referrer-Policy: no-referrer`
  post `Origin: null`, so it trusts Sec-Fetch-Site first.
- Tailwind 4's `group-hover` only applies where the device can hover, so a
  phone never opens something by hover: give it a tap path too (the
  showcase badge uses `<details>` with `group-has-[details[open]]`). In e2e,
  a second context from `browser.newContext()` is a desktop one unless you
  pass the project's device settings.

- Cloudflare Web Analytics on the `levuche.page` zone injects
  `static.cloudflareinsights.com/beacon.min.js` into every page, which the
  CSP blocks (console error, seen 2026-12-01). `no-transform` stops it;
  keep the zone's Web Analytics off too (`docs/DEPLOY.md`). Don't loosen
  the CSP for it: pages are counted by the Worker ("Page stats").
- A Data rule in `wrangler.jsonc` must keep `"fallthrough": true`, or
  wrangler drops its own `**/*.bin` Data rule and the picture drawer's font
  (`Geist-Regular.ttf.bin`) fails to bundle.
- Local `wrangler dev` compresses some types itself (it gzips
  `image/x-icon`), so check `Content-Encoding` on the edge, not locally.

- Bare `levuche.page` needs its own route and DNS record (d0582b3).
- A held handle past its `free_at` reads as free in `findSite` even before
  its row is removed (rows go only when a handle is next claimed). The 301
  from an old handle carries `max-age=3600`, never a long cache, since the
  name is freed in the end.
- `locate` lowercases the path, so `/go/Spring` reaches `spring`. Short
  link names are lowercase for that reason, and `go` is in
  `RESERVED_POLICY_SLUGS`. Policy addresses have no slash, so they never
  meet a `go/<name>` path. A name added there later stops new pages and
  policies only: a page's own address isn't checked again, and a policy
  keeps every address it has had (`ownSlugs`, passed to
  `checkPolicyFields`).
- The sites Worker can't ask Buildbase about payment; it trusts `live`,
  which only a paid publish sets. A refund or dispute reaches it as
  `offline`, set by the app's billing webhook (#282, docs/SITES.md
  "Billing events"), which also emails the page's owner after it answers
  (`src/lib/billing-email.ts`); the Worker itself still never asks
  Buildbase.
- Live pages run no JavaScript; don't ship a block feature that needs it
  without a plan for live pages.
- ui's `CreatorFooter` draws its policy `<nav>` even with no links, so a
  page with no creator policies has an empty "Site policies" landmark.
  Fixing that is a ui change (skip the nav when `links` is empty).
- Small print links in the footer are `min-h-6` (24 px): axe's
  `target-size` (WCAG 2.5.8, in our wcag22aa run) fails rows of 12 px links
  that wrap closer than 24 px.
- Social apps don't take SVG for `og:image`: the picture must be PNG.
- @vercel/og's edge file fetches its font with `new URL(..., import.meta.url)`,
  which breaks in a Worker; `build-og.mjs` swaps it for a `.bin` import and
  fails loudly if a Next update changes that line. Don't import
  `next/og` in the sites Worker directly.
- resvg draws no WebP (it leaves a blank), and every upload is WebP. The
  Worker fetches the photo with `cf.image` `format: 'jpeg'` (needs Images
  Transformations on the zone, `docs/DEPLOY.md`); anything not JPEG/PNG
  falls back to initials. Local `wrangler dev` ignores `cf.image`.
- Satori only does flex: every element with more than one child in
  `SharePicture` needs `display: 'flex'`; inline styles only.
- The app draws the same `SharePicture` in a browser as Settings' preview,
  and a browser paints positioned boxes (`position: absolute`) over plain
  ones whatever their order, while satori paints in order. So a box that
  must show over the colour strips is `position: 'relative'` too (the photo,
  `[data-share-photo]`, and the words); without it the preview hid the
  photo under the side strip. `e2e/sharing.spec.ts` checks the photo shows.
- Smoke test locally: apply migrations with `--env dev --persist-to <dir>`,
  seed a live site with `wrangler d1 execute`, then
  `cd sites && npx wrangler dev --env dev --persist-to <dir>` and curl with
  `-H "Host: sites-dev.levuche.com" http://127.0.0.1:8787/<handle>`.

## Email tools (#1936)

- Sign-ups go to Mailchimp, Kit, MailerLite, Klaviyo and beehiiv from
  `src/lib/email-tools.ts` (docs/SITES.md, "Email tools"), at the same two
  moments as `subscriber.added`: `sites/src/forms.ts` and
  `src/app/confirm-news`. A new place that adds a subscriber calls
  `sendSignup` too; nothing else may. One more: someone who confirmed before
  and signs up again isn't asked, so `forms.ts` sends them on (`onTheList`).
- **What's true when it's taken may not be when it goes.** `sendGroup` reads
  the connection (key, list, asking, stopped) and the person's stop again
  before each send. A new thing that ends a connection or a yes needs no more
  than its row changed or gone. `stop()` and every write after asking a tool
  match `key_sealed`, as an answer is about the key it was asked with.
- `next_at` is when it's due, `leased_until` who has it: never use one for the
  other.
- **Stop links go through `stopPageEmails`** (`src/lib/stop-emails.ts`), never
  `stopEmails` alone, so what waits for the tools is dropped too.
- **A new tool** is a `Tool` in `email-tool-calls.ts`, its words in
  `email-tool-words.ts` (the page's privacy text reads them) and
  `email-tool-help.ts`, its id in the table's CHECK, and its answers in
  `src/test/email-tool-stand-in.mjs`, which the shared tests then run against.
  First find in the tool's own documents what happens to someone who
  unsubscribed: Klaviyo's subscribe call takes an unsubscribe back, so the
  person is read before it.
- An answer with no readable list is "didn't answer", never "no lists": an
  empty one would drop the list the owner picked.
- 401 stops a connection until a new key, and Check the connection can mend it.
  403 needs a new key: reading works with a key that may not add. Mailchimp's
  403 with no body is a pause, in `check` and in `add`.
- `tellTeam` answers `unread` when Buildbase couldn't say who the team is: take
  the "told" mark back then, or nobody ever hears.
- Test it with the stand-in only, never a tool's real address. In e2e the app
  has it (`e2e/app-stand-in-web.mjs`), the sites Worker doesn't.

## When you learn something

Add it here in the same PR (see `levuche-skills`).
