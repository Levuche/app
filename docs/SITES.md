# Sites and workspaces

Each creator site is one Buildbase workspace. Buildbase keeps what it's good
at: the site's name and picture, its teammates and their roles, and later
its billing. The app's database keeps the site itself: its handle, status,
pages and versions ([DATABASE.md](DATABASE.md)), under the workspace's id.

A creator can have several sites and switch between them; teammates invited
to a workspace work on that site with the role they were given. The team
is changed in Buildbase's own members screen (Settings → Team, #434), themed
with the SDK's CSS rather than rebuilt; Levuche adds only the row's count and
Leave, which Buildbase checks again. Joining (#435) is Buildbase's too: its
invitation screen opens from the emailed link on any page, and its list of
invitations waiting shows on Your pages and on Home; accepting lands on the
page's Home (`?done=joined`), which says once what the role allows.

## Addresses

| Address                          | Page                                                                                      |
| -------------------------------- | ----------------------------------------------------------------------------------------- |
| `/`                              | No sites: invitations waiting, else on to `/new`. One site: on to it. More: the list.     |
| `/new`                           | Make a site: its name and its handle on levuche.page.                                     |
| `/sites/<workspace id>`          | The site's Home: status, the next step, link and Share. "Page not found" for non-members. |
| `/sites/<workspace id>/settings` | The site's Settings: name, sharing, policies, payment, team, and More.                    |

## Making a site

`createSite` (`src/app/(app)/(main)/new/actions.ts`) checks the name and the handle
(`src/lib/handle.ts`), makes the Buildbase workspace, then the site, its
handle and its home page with the starting layout the creator picked
(`STARTING_LAYOUTS` in `src/lib/starter.ts`) in
one database batch. If the handle is taken, the
workspace is deleted again, so a workspace never stands without its site.
Buildbase's own refusals become plain messages: a name the creator already
uses (409), or as many sites as the account allows (402, 403).
Both 402 and 403 show the same message, so `logWorkspaceRefusal`
(`src/lib/workspace-refusal.ts`) logs which it was: 402 `PLAN_LIMIT_REACHED`
is a plan ceiling (the plan new workspaces start on, or the org's own
Buildbase plan), 403 means creation is off for the org. Raising Max
workspaces or Max workspaces per user doesn't lift a plan ceiling. The app
has no page cap of its own.

### Claiming a handle

A handle is 3 to 30 lowercase letters and numbers with single hyphens
between them. Levuche's own words, words a visitor could take for an
official page, the names of its buying and selling pages, and well-known
brands are kept back (`RESERVED_HANDLES` in `src/lib/handle.ts`); whoever
has one already keeps it. The team can keep more back as `reserved` rows in the
`handles` table. A handle is unique across every site, and stays held for a
while after its site is deleted (a `held` row), so old links never land on
someone else.

As the creator types, the form asks `/api/handles?handle=…` (signed in only)
after a short pause and says whether the address is free, taken or kept
back; for a taken one it offers up to three free names close to it. The
form still works without its script, and `createSite` checks again.

### Changing a handle

An admin can change the handle in Settings, under Name, picture and
address (#31). `siteStore.changeHandle` makes the new one the site's and
keeps the old one as a `held` row for 90 days (`HOLD_DAYS`): the sites
Worker answers the old address with a 301 to the same page and query at
the new one (cached for an hour only, as the name is freed in the end).
After that the held row counts as free, and the next handle claimed or
changed removes it. A site can take one of its own held handles back, and
holds at most three (`MAX_HELD_HANDLES`), so names can't be hoarded. A
paused or deleted site can't change its handle.

### Own domains

A page can also have its own domain, such as www.yourname.com (#31, #590,
#591, #593), as a yearly paid extra. It is a Buildbase `one_time` add-on
(365 days, at most two held) on the page's workspace that grants the
feature `domain`; it's sold only to a page that holds `site`. The table
`site_domains` keeps one domain per page with its TXT code, Cloudflare
custom hostname id and statuses, and `paid_until`, the end of the latest
year Buildbase lists as held (copied whenever the Domain page loads, and cut
to now by a refund's `addon.revoked`).

1. The Domain page (`/sites/<id>/domain`, `src/lib/site-domain.ts`) takes
   the domain and shows a TXT record `_levuche.<domain>` =
   `levuche-verify=<code>` and a CNAME to `domains.levuche.page`.
2. Check again reads the TXT record through DNS over HTTPS, then asks
   Cloudflare for a custom hostname with HTTP validation
   (`src/lib/cloudflare-saas.ts`). The page re-reads Cloudflare by itself
   for the first three days.
3. The sites Worker takes every host that isn't Levuche's through the
   `*/*` route and looks it up by hostname. Ready (hostname and certificate
   active) and paid: the page, with the domain as its base, and the handle
   address answers 301 to the domain (an hour). Not ready or not paid: a 302
   to the same path at the handle address (five minutes), so links never
   break and renewing brings it straight back. Unknown hosts: "No page
   here". The host's row is read once per visit. While the database is out
   of reach, the domain's last copy in that data centre answers, as at a
   handle address.
4. **A buyer's pages stand on levuche.page.** The order page, sign-in and
   "Your purchases" (`/order…`, `/access…`, `/account…`) are at the page's
   handle address, in the page's look, also when it has its own domain:
   checkouts and free claims come back there, emails link there, and "Your
   purchases" in the footer leads there. The same paths at the domain,
   ready, lapsed or not yet ready, answer 302 with the same path and query
   (`no-store`), so older links open. A press there does nothing: it gets a
   403 page with **Open it**, since a browser stops a form that ends at
   another address. `buyersBase` and `isBuyersPath`
   (`sites/src/locate.ts`) say which address and which paths; any new path
   for buyers goes there too. A creator's own page or policy at `access` or
   `account` wins and stays with their other pages. The way back, the
   footer's policies and a fan's link name the domain.

Dev and production share the one levuche.page zone, its custom hostnames
and its one `*/*` route, which belongs to the production Worker. So
production hands any host it doesn't know to the dev Worker through the
`DEV_SITES` service binding, and dev looks it up in the dev database: a
domain connected on app-dev shows the dev page. Production's own domains
and levuche.page addresses never go to dev. Testing the same real domain on
both app-dev and the app shares one Cloudflare hostname, so removing it on
one removes the certificate for both; test with a domain production
doesn't use. `DOMAINS_STANDIN=1` answers the Cloudflare and DNS calls in
e2e and local dev.

**Reminders (#590).** Buildbase's workflows can't wait a year or start
from an add-on, so the sites Worker's nightly job (after the page stats
rollup) runs `sendDomainReminders` (`src/lib/domain-reminders.ts`). A
domain whose `paid_until` is 30 days or less away gets the "year ends
soon" template, again at 7 days, and the "year ended" template on the
day it ends (up to three days late, never after). It goes to the owner and
admins (`noticeRecipients`) with Buildbase's transactional send and the
merge tags `domain`, `endDate`, `daysWords`, `price` (read from the public
add-on list), `pageLink` and `renewUrl`. `site_domains.reminded` and
`reminded_for` (migration 0031) keep each step to once per paid year; a
domain that comes due between steps gets only the latest, and a failed
send is tried the next night. Off, with `off` in the log line, until the
sites Worker has `BUILDBASE_API_TOKEN` and the two template ids
(docs/DEPLOY.md, "Own domains").

The zone's plan refuses `custom_metadata` on a hostname (code 1413,
Enterprise only), so hostnames carry no site id; the app finds them by id
or by name.

### The starting layout

Every new home page opens with a profile header (named after the site), a
row of social icons and a list of links, in that order. The lists start
empty, so nothing made up can go live: the editor asks for them, and the live
page leaves out a block until it's filled in. Where each block sits on a
phone, a tablet and a desktop comes from the grid's own arrangement until
the creator moves something. More layouts to pick from, colours and fonts
come later (#3).

Buildbase's switcher hides its own "Create workspace" button, so every site
is made through `/new` with a handle.

## Taking a site offline

A site's admins can take a live site offline ("Take your page down" in
Settings, under More), and put it back (on Home or in Settings): `setSiteOffline` (`src/app/(app)/sites/[workspaceId]/actions.ts`)
checks the role with Buildbase on every call, and `siteStore.setOffline()`
only moves a site between `live` and `offline`, keeping its live version.
A site the Levuche team paused, or one never published, doesn't move.
Visitors see an "offline" page meanwhile (#23). Deleting a site comes later.

A page whose payment Buildbase takes back is taken offline the same way
([Billing events](#billing-events)), with the reason kept in
`sites.billing_hold`; putting it back online needs it bought again and
clears the reason.

## Billing events

`POST /api/webhooks/buildbase` (#282) takes Buildbase's signed events, the
one endpoint for every Buildbase event the app handles (the buyer receipt,
#199, joins it). The logic is `handleBuildbaseWebhook` in
`src/lib/billing-events.ts`. Selling events (`order.*`, `payout.*`,
`seller.status_changed`, #351) pass the same checks and then go to
`src/lib/selling-events.ts` and their own log, `selling_events`:
[SELLING.md](SELLING.md). So does `buyer.erased` (#1572), which makes the app
forget an erased buyer's orders
([SELLING.md](SELLING.md#buyers-buildbase-erased-1572)).

- **Checks, in order.** No `BUILDBASE_WEBHOOK_SECRET` set: 503 and nothing
  read. Then the signature over the raw body with the SDK's
  `verifyWebhookSignature` (`x-buildbase-signature` and
  `x-buildbase-timestamp`, at most five minutes old), or
  `verifyStandardWebhook` when only the Standard Webhooks headers come: a
  bad, missing or stale one is 401. A body that isn't an event, has no
  `evt_` id, or whose id differs from `x-buildbase-event-id` is 400.
- **Once per event.** Every event id is written to `billing_events` in the
  same batch as what it does, so a retry or a replay answers 200 with
  `duplicate` and changes nothing.
- **`addon.revoked`, `addon.expired`** for the page's own add-on (the one
  granting `site`): a live page goes offline (only live to offline, its
  live version kept, as Set offline); an offline, paused or deleted one
  stays down and gets the hold too, so unpausing or bringing it back gives
  `offline`, not `live`. A never-published page gets nothing: it can't
  publish unpaid. Reasons that leave the feature held (`max_per_subject`,
  `upgraded`, `version_moved`, `included_in_plan`, or a refunded upgrade
  that gave the older version back) change nothing; any other reason, a new
  one included, takes the page down (failing closed is safe: Put back
  online asks Buildbase again). `addon.expired` names its item;
  `addon.revoked` names only the offer, so its feature is read from
  Buildbase's public add-on catalog (`/api/v1/public/<org>/add-ons`); with
  the catalog unreadable the event answers 503 and Buildbase retries.
- **Section packs** aren't sold any more. A `pack-…` revoke, for one bought
  while they were, is logged as `pack-locked` and changes nothing: the
  sections are free.
- **`payment.refunded`** is logged only: it names a charge, which may be a
  pack's, and a refund that takes an add-on back also sends
  `addon.revoked` (reason `refunded`), which does the work.
- **Idle guests (#1113).** Buildbase removes a guest who never gave an
  email after 30 days idle and sends `user.deleted` (`by: guest_expired`)
  and `workspace.deleted`. The guest's pages that never went live are
  marked deleted long enough ago that the usual purge removes them at once,
  after the answer: sections, pictures, files and the address
  (`src/lib/guest-cleanup.ts`, outcome `freed`). A page is a guest's while
  `sites.guest_owner` names its maker: cleared when it moves into an
  account (#1112) or its maker signs in with an email. An account deleted
  by its owner or an admin, a real account's page, a page that ever went
  live and one moving into an account right now are left alone (`logged`
  or `no-site`).
- **Any other event** answers 200 and is logged as `ignored`.
- **Telling the creator.** Home shows "Your page was taken offline" with
  the reason (`BillingHoldNotice`), a Buy link for those who manage billing,
  and Put back online for admins once it's bought again. And when the
  event took a **live** page offline (outcome `offline` only: never `held`,
  kept, pack, ignored or a replay), the creator gets one email
  (`tellCreatorOffline`, `src/lib/billing-email.ts`): "Your page
  `<handle>.levuche.page` is offline", the reason in `holdWords`' words,
  that nothing is lost, and to buy it again from Home and choose Put back
  online, with a link to the app. No amounts or ids. It goes to the
  page's owner and admins (#443, `noticeRecipients` in
  `src/lib/notice-recipients.ts`, the owner's with the old key and each
  admin's with `-<n>` after it), read with `BUILDBASE_API_TOKEN` from Buildbase's
  `GET /api/workspaces/{id}` (its role needs `workspaces` read,
  [DEPLOY.md](DEPLOY.md)); the app stores no emails. It's sent through
  the transactional email API (`sendTransactionalEmail`, shared with the
  report alert) with the idempotency key `billing-<event id>-creator`,
  after the webhook's answer (`after()` in the route), so a failed or
  switched-off email never changes the answer or the page. A page put
  back online before it goes gets none. The outcome is logged
  (`Billing email to the creator`, with the event id and `sent`, `off`,
  `no-page`, `no-address` or `failed`), not in `billing_events`, which is
  insert-only.
- **Staff.** `/staff` lists the latest events under "Billing events", with
  the page, the add-on, Buildbase's reason and what the app did.

Setting it up is the owner's (docs/DEPLOY.md): the endpoint and its secret
in the Buildbase console, development first, the Worker secret, and an
Access bypass for this one path on app-dev.

## Cancelling within 14 days

Anything bought from Levuche (the page, several pages, an own-domain year,
no-badge) can be cancelled within 14 days of paying, for all
the money back, by the Refund policy. For buyers in the EU the law also asks
for a button on the site itself, labelled "withdraw from contract here", then
a second one that confirms, and an email with the date and time
(`src/lib/cancel.ts`: keep `CANCEL_WORDS.button` and `.confirm` as they are).
Levuche shows it to everyone. It covers Levuche's own sales, not what
creators sell.

- **Where.** Settings, Payment, Changed your mind? (`CancelPurchases`), for
  the owner and admins (`cancelPurchase`). It lists each purchase the page
  holds that can still be cancelled, from Buildbase's `held` rows, one per
  `purchaseId`. `CancelLine` says it beside every Buy button.
- **The 14 days.** Counted from when the grant was written, read from its
  Buildbase id, so a year bought early counts from paying and not from when
  it starts; then from `startsAt`. They end when the 14th day has ended in
  every time zone. With neither readable the button still shows and the team
  checks the day. When Buildbase can't list what the page holds, the row
  says so.
- **Asking.** `cancel-actions.ts` reads the purchase from Buildbase again,
  writes one `cancellations` row per grant (a second press answers the
  first one) and sends the confirmation to whoever pressed; after the
  answer, the page's owner and other admins get it too, and the team's inbox
  (`REPORT_ALERT_TO`) what to pay back and by when. A failed email doesn't
  undo it: the screen says it didn't go. Nothing stops working yet.
- **Paying back** is by hand, as Levuche never moves money: `/staff`, Money
  to pay back, lists what's open. In Buildbase, Billing, Grants, Refund, with
  the add-on taken back. Its `addon.revoked` (reason `refunded`) then does
  what it always does and settles the row in the same batch
  (`settleRefunded`, by `grantIds`), and Home and the offline email say the
  page was cancelled (`HOLD_WAS_CANCELLED`). Mark as sorted closes one that
  was paid back another way or asked too late.

## Publishing

`/sites/<workspace id>/publish` (#21), under the Page tab. Admins and editors publish; viewers see the versions in Settings, under More.

- **Checks first:** `publishProblems` (`src/lib/publish.ts`) lists every
  block that isn't ready as "Needs a fix", with a link that opens the
  editor on that block (`?block=<id>`): needed fields left empty, list
  items half filled in, links that won't open and pictures not on https.
  Publish shows only when the list is empty.
- **Buying the page (#19):** a site goes live only once its workspace
  holds the `site` feature, as Buildbase composes its entitlement
  (`isPaid` in `src/lib/billing.ts`; anything but an explicit yes is no).
  Publishing, "Make live" and "Put back online" all check it on the
  server. Until then the publish page shows "Buy your page to publish it"
  with the price Buildbase offers. The add-on is found by what it grants
  (the `site` feature), so its slug, name, price and terms live in
  Buildbase (Billing > Add-ons), never in the code. "Buy for …" (admins,
  who hold `workspace:billing:manage`) opens Buildbase's checkout and
  comes back to the publish page with `?done=paid` or `?done=not-paid`;
  editors are asked to get an admin to buy it. Building, editing and the
  preview links stay free. A draft with more than one page needs the
  `pages` feature too (`mustBuyFor`, #6), so Publish offers that add-on
  instead; without it, one page still goes live once the others are
  removed. Receipts are under "Payment and
  receipts" in Settings, Buildbase's own subscription screen. The
  levuche.page Worker checks the same feature before serving a live site
  (#23).
- **Publishing** copies the draft into the next numbered version with an
  optional note and makes it live (`siteStore.publish`). An offline site
  stays offline, with the new version ready for when it's put back; a
  paused one can't be published.
- **Versions** (Settings, under More) lists each publish with its note, who published it and
  when; "Go back to this one" on an older one makes it live again and keeps the
  draft. Home says "Live", and offers "Review and publish" while the draft
  differs from the live version.
- **Discard changes** (#1061, whoever may edit): once a site is live and
  its draft differs from the live version, the Publish screen has "Don’t
  want these changes?" with what would go back in a few words
  (`changesInWords` over `draftChanges` in `src/lib/draft-changes.ts`),
  and the editor's Update sheet links to it. Discard changes asks first
  (a dialog, the safe button focused), then `siteStore.discardDraft` writes
  the live version's sections, order, arrangement, design, footer, policy
  links and sharing settings over the draft in one batch, block ids kept.
  The batch stops, with nothing written, when the draft was saved since it
  was read, and the press carries the draft's changed time the screen
  showed (`seen`), so a teammate's newer save is never discarded unseen.
  The draft as it was is kept in `discarded_drafts`: "Changes discarded"
  offers "Put the changes back" (`putBackDraft`) until the draft is changed
  again or another version goes live. A policy's own draft, the contact
  details buyers see, a page's address, products and short links aren't
  part of the draft a version holds, so discarding leaves them alone. AI
  agents' changes that were discarded leave the Publish list
  (`agent_changes.discarded_at`) and come back with a put back. The live
  page and its versions never change.
- **What changed** (#1062, everyone on the site sees it, whoever may edit
  discards): above "Your draft" the Publish screen lists each part of the
  draft that differs from the live version, one line per `DraftChange`
  (`changeLines` in `src/lib/change-lines.ts`: a section changed, added or
  removed with a few of its words, the order, an arrangement per screen,
  the page layout, the page's name and search setting, the design, the
  footer, the policy links, the sharing words, the sharing picture with
  the site icon and bar colour, link tagging). "See it" opens that part in
  the editor or Settings; "Discard" on a line sends its key to
  `discardDraft(siteId, by, seen, [key])`, which writes
  `withoutChanges(draft, live, keys)` over the draft in the same guarded
  batch as Discard changes: that part as the live version has it, the
  rest untouched. A changed section gets its live props, an added one is
  removed, a removed one comes back after the live section before it; the
  order line puts the sections both have in live order and leaves added
  ones in their slots. No confirm per line: the list says what was
  discarded last with "Put the changes back" (the one kept draft in
  `discarded_drafts`, so only the last discard, whole or part, can be put
  back, and only until the draft changes again). After a part the draft
  still differs, so `draft_changed_at` moves forward, never back to the
  publish time. An AI agent's line leaves the Publish list only when its
  own part was discarded.
- **Preview links** (`src/lib/preview-link.ts`, migration 0061): the
  sites Worker draws the draft at `<sites>/preview/<handle>/<code>` for
  anyone with the link, signed in or not (`sites/src/preview.ts`,
  `drawPreview` in `serve.ts`). `<sites>` comes from the environment, the
  same code on each: `levuche.page` on production, the dev Worker's host
  (`SITES_PATH_HOST`, `NEXT_PUBLIC_SITES_PATH_HOST` in the app,
  `sites-dev.levuche.com`) on dev, and `NEXT_PUBLIC_SITES_ORIGIN` (with a
  scheme) over both, which the browser tests set to their local Worker. A
  page's own address or domain never answers `/preview/`.
  - A link works for a day (`openPreview`, the Preview button, makes one
    when none is working) or a week (Settings, or the agent tool with
    `days: 7`). Each new link has a new code and ends the one before;
    "End the link now" ends it early. One table, `preview_links`, keeps the
    code (so Settings can show it again), the workspace that made it and
    `ends_at`; its `version` column is for a link to a published version
    later, NULL for the draft.
  - An ended link, or one for a page that's paused, deleted, a showcase or
    in another workspace now, answers 410 "This preview has ended" and
    shows nothing of the page. A code never made for that handle answers
    404 as an address with no page.
  - The page is the draft's, drawn by the live renderer: layouts, pictures
    with their sizes, each written policy at its newest version (a draft
    marked) at `<link>/<slug>`, the footer's links under the link. Nothing
    is for sale (no sales are passed), no sharing picture, no pings and no
    visit counted, and it's never cached.
  - Page states work as on the live page ([Page states](#page-states)): a
    tap on a link to `?state=` changes which sections show. The cookie is
    kept to the link's own address and ends with the link. Once any state
    is on, the note at the top has "Start over as a new visitor", which
    turns every one off. A state only a form turns on (`setsState`) can't
    be reached by sending it, since a preview sends no form.
  - The app's security policy names the preview's host in `form-action`
    (`previewOrigin` in `next.config.ts`): the Preview button is a form
    whose answer redirects there, and browsers check that redirect too.
    Only app.levuche.com enforces the policy, so a missing host shows there
    alone, as a blank tab.
  - Headers (`previewHeaders`): `no-store`, `noindex, nofollow, noarchive`,
    `no-referrer`, and the page's own policy with `form-action 'none'` and
    a `sandbox` that allows only links, so no form is sent and the page has
    an origin of its own.
  - A note at the top ("A preview of … before it's published") and the
    "Preview only" badge with the time left are drawn outside the
    creator's page, after it, with `!important` styles and the top layer:
    a custom style, scoped to the page's own element, can't reach or cover
    them (`e2e/preview.spec.ts` tries).
  - Paid and unpaid pages work the same. Showcases (`/showcase/…`) don't
    get preview links and their share links are unchanged.
- **The old private link:** `/draft/<token>` on the app. No new one is made
  since preview links. A link already shared works until
  `preview_token_ends_at`, which migration 0061 set to 7 days after it ran
  on that database (so 7 days after the release on each of dev and
  production); a token with no end works no more. Settings shows a notice
  with the date until then, and "End the link now" ends it too.
- A publish or a rollback shows on the live site at once: the live site's
  cache is kept by version ([Serving sites](#serving-sites)).

## Serving sites

Live sites are served by their own Worker, `levuche-sites` (`sites/`), not
by the app. It reads the app's database and writes to it only to count a
short link's clicks and to keep a form section's answers ([Forms](#forms)).
Page views and clicks also go to Analytics Engine
([Page stats](#page-stats)).

- **Several pages (#22, #6).** A site with a page to show beside Home has a
  menu on every page and policy: the names on top, and at the bottom of a
  phone, by the thumb. Up to 4 show (6 where it's wide); the rest are under
  More, the browser's own dialog, as creator pages run no script. Under a
  name is a fact read from that page: its next event's date, else how many
  things it offers (`src/lib/site-menu.ts`, `src/components/site-menu.tsx`).
  That is Shelf, every site's to start with. Its creator can pick another in
  the Design tab, under Layout, once the site has several pages (the
  design's `menu`, so it's published, discarded and copied with the rest of
  the look): Big index, one Pages button that opens them all in large
  letters, or Side, the names in a column beside the page on a computer and
  wrapped on top of it on a smaller screen.
  Hidden pages aren't in it, open from their address and say `noindex`. A
  page that got a new address keeps its old ones: each publish notes where
  every page went out (`page_addresses`), and an old address answers 301 to
  the new one until another page takes it. Every section on such a site has
  a name to link to, the creator's own or one made from its id
  (`src/lib/section-anchor.ts`), and "Link and QR code" above the editor
  gives a page's or a section's.
- **Links between a site's pages (#22).** A link a visitor follows can be
  picked from the site's own pages, under its box in the editor and in the
  footer's settings (`src/components/settings/own-pages.tsx`). It's kept as
  the page's path (`/shop`, `/` for Home), so it survives a new handle or a
  domain. Where a site sits under a path (the dev host, a preview link, the
  app's frames) `withOwnBase` (`src/lib/own-links.ts`) puts that path in
  front. Publish lists every link to a page the draft hasn't got
  (`brokenPageLinks`), typed as a path or as the site's whole address: not a
  policy, an old address that sends visitors on, or one Levuche keeps. It
  warns and never stops a publish.
- **Addresses.** `<handle>.levuche.page` in production. The dev Worker
  answers on one address, `sites-dev.levuche.com/<handle>`, and is never
  indexed. `levuche.page` itself shows a short intro to Levuche (what it
  does, Get started into the app, Learn more on levuche.com); `www` and
  any other path there redirect to it. The dev host's root shows the same
  intro. Its price is read from Buildbase's public add-on list (the `site`
  add-on), never typed in; when Buildbase doesn't answer, the intro names
  no price. The app shows and links each page's address with `siteAddress`
  (`src/lib/handle.ts`): the dev build sets `NEXT_PUBLIC_SITES_PATH_HOST`
  (deploy.yml, same value as the Worker's `SITES_PATH_HOST`) so app-dev
  shows `sites-dev.levuche.com/<handle>`; unset, it's `<handle>.levuche.page`.
  Never write `.levuche.page` by hand in the app: on dev it opens
  production, which says the address is free (#292).
- **The lesson player.** `play.levuche.page`, and `/play` on the dev host,
  aren't a creator's page: `worker.ts` hands them to `play.ts` before anything
  else. It runs a script of ours, in a frame inside a course's lesson, under
  rules of its own, and reads and sets no cookie. `play` and `player` are kept
  from creators (`RESERVED_HANDLES`). See [COURSES.md](COURSES.md#the-player).
- **Website links.** Each environment's links stay on its own domain
  (#292). In the app, `websiteUrl` (`src/lib/site.ts`) is levuche.com for
  the production app and dev.levuche.com for every other copy (app-dev,
  previews); the cookie banner's privacy link, the seller terms, the
  gallery, the examples, "Go to levuche.com" and a help guide's
  levuche.com links (`onOurWebsite`) all use it. The sites Worker reads
  `WEBSITE_URL` (levuche.com, or dev.levuche.com for `--env dev`) for
  "Made with Levuche", "Learn more" and Levuche's own policies
  (`levucheLegal`), and `APP_URL` for Get started and Report this page.
  Stripe's return addresses and sign-in come back to `appUrl`, so each
  environment's checkout returns to its own app. Never write
  `https://levuche.com` by hand in the app or the Worker.
- **The page.** The live version's snapshot, drawn with the same blocks and
  frame as the editor's preview, as static HTML with the stylesheet inlined
  (`sites/src/site.css`, built by `npm run sites:css`). No scripts run, so
  "Back to top" isn't on live sites. Its foot is `SiteFooter`, in the
  creator's colours: the creator's own small links, copyright line and
  credits when they wrote some, the creator's own policy links, then
  Levuche's in small print ([Policies](#policies)).
- **Built-in words (#1335).** `CreatorPage` takes `words`, ui's word set in
  the page's language: `wordsForPage` (`src/lib/page-words.ts`) on a server
  and in this Worker, `usePageLanguageWords` in the editor and the small
  previews, which download only that language. Lines the app writes itself
  (the line under a form, "Back to top", the badge, "Open in your browser")
  are in `src/lib/visitor-words.ts`, in the same languages. English, and any
  language ui has no set for, draws as before. Still English on every page:
  the buy and order pages, a sale card's price words, and the pages for an
  address with nothing to show.
- **States.** A handle nobody has says it's free, with the same intro as
  `levuche.page` and Make it yours, which opens the app with the name
  filled in. A name kept for Levuche, or an address no handle
  could have (too short, two levels deep), says there's no page there. A
  site never published says it isn't live yet; one taken offline or paused
  says it isn't available; a deleted one answers 410. None of these are
  cached or indexed. A path the site doesn't have says so and links home.
  When answering fails, the visitor gets a "Something went wrong" page with
  Try again, not bare text. Each of these pages carries the Levuche
  wordmark, linked to levuche.com.
- **http.** `.page` is on browsers' HSTS preload list, so browsers only
  ever open `https://` addresses on it.
- **Speed.** Each version is drawn once per data centre and kept in the
  Cache API under its version number, so a publish or a rollback never
  needs a purge. Browsers keep it with an ETag of the version.
  A page with a Countdown or Local time (`sites/src/page-clock.ts`) is
  different: it runs no script, so the style sheet moves the clock on from
  when the page was drawn, and each answer writes how old its copy is in
  `--page-age`. The data centre draws it again on each quarter of an hour,
  and when a countdown ends; browsers keep none (`no-store`, no ETag), since
  their copy would show an old time.
  The owner's affiliate code on the badge (`sites.badge_ref`) is part of
  the page's own state: it goes in the ETag (`-r<code>`) and the cache key,
  the same for every visitor, so a changed code is drawn once and never
  splits the cache per visitor.
  `npm run sites:speed -- <address>` times the first and later requests.
- **Search.** `robots.txt` and `sitemap.xml` for live sites, policy pages
  included; pages kept to their link are left out of the sitemap and sent with `noindex`. A site
  hidden from search sends `noindex` on every page and has no sitemap (see
  [Sharing and search](#sharing-and-search)). Each page in the sitemap has
  the date its own words last changed, found by going back through the last
  ten versions, and a policy the date it was published: Google stops
  reading a site's dates once they turn out wrong, so a page with no known
  date has none.
- **Every page's sitemap, in one list.** `levuche.page/sitemap.xml` names
  the sitemap of every live site with at least two filled-in sections
  (`listedSites`, kept for an hour), so search engines can find a new page that nothing
  links to. Not there: a site hidden from search, one that is offline or
  paused, and one on its own domain, whose pages are there and not here.
  `levuche.page/robots.txt` lets crawlers read that list and nothing else.
  Google reads it once `levuche.page` is a property in Search Console and
  the list is sent there, by the owner. Dev has no list.
- **Telling search engines** (#1620). Every 15 minutes the Worker tells the
  search engines that take IndexNow (Bing, Yandex and others) of each site
  that went live, was published again, moved to another address or its own
  domain, was hidden from search or went away (`sites/src/search-engines.ts`).
  It compares each site with what was last told (`sites.search_told`), so
  nothing that changes a page has to remember to say so. Only public
  addresses go: never a page kept to its link. The notice's key is public,
  at `/<key>.txt` on every address. On only where `INDEXNOW` is `on`
  (`sites/wrangler.jsonc`), which is production. Google doesn't take these
  notices; it reads the sitemaps.
- **Safety.** A strict Content Security Policy (no scripts but
  [the tools](#tools-on-a-page) on an own domain, no forms,
  pictures and videos from https only), HSTS and no cookies but the
  three a visitor's own press sets: for [page states](#page-states), for
  [signing in as a buyer](#a-buyers-account-381) and for
  [the buy form](#the-buy-form-kept-for-the-way-back). Nothing loads
  from another site before the visitor presses it: a YouTube section's
  cover is the creator's own or a copy of YouTube's kept with the site's
  pictures when it was published (#262), never YouTube's from Google. The app's
  session cookie is for levuche.com, so it never reaches levuche.page.
  Every answer carries `Cache-Control: no-transform`, so Cloudflare adds
  nothing on the way out (its Web Analytics beacon, email obfuscation),
  which the policy would only block; the Worker compresses text itself
  (`finish` in `sites/src/visitor.ts`).
- **Icons.** `/favicon.ico`, `/favicon.svg` and `/apple-touch-icon.png`,
  the app's own from `public/`, at the root of every site address,
  levuche.page and the dev host, whatever the site's state; every page
  links them.
- **Social apps.** In Instagram's, TikTok's and Facebook's own browsers a
  slim bar offers to open the page in the phone's browser.
- **Short links.** `/go/<name>` on a live site answers 302 to the link's
  target with its tracking tags (`utm_source`, `utm_medium`,
  `utm_campaign`) added, with `no-store`, so a change works at once (#30).
  A GET from a person adds one to its clicks, written after they're sent on
  so they never wait on it; a HEAD and the robots apps
  send to preview a link don't (`isCountedVisit`); the same GET writes a
  click to [Page stats](#page-stats). A name with no link is
  the site's not-found page, and a site that isn't live says why, as for
  any other address. `go` is kept back from policy addresses. Creators
  make them under Settings, Short links and QR codes, with a QR code each
  (drawn with @levuche/ui's `qrEncode` and `qrSvg`) to save as SVG.
- **Paying.** The Worker can't ask Buildbase about a site's plan, so it goes
  by the live status, which only a paid publish sets (#19). A refund or a
  dispute takes a site down through Buildbase's billing events, which the
  app turns into `offline` ([Billing events](#billing-events), #282).

Run it locally with `npm run sites:dev` (it builds the stylesheet and the
picture drawer first); its tests are in `sites/src/serve.test.ts`
(`npm test`).

## Buying

A section on sale (#190) links to `<page>/buy/<section id>`, a checkout
summary the Worker draws fresh every time and never keeps. It sells only
what the live version pins: the section as published and its Put on sale
press, at that press's price. When Buildbase's item no longer matches the
press (a new price, a removed item), the page says it isn't on sale and
starts no checkout. Pressing Continue to payment sends the buyer's name and
email to Buildbase's guest checkout and on to its payment page; the
buyer's details are never kept or logged by levuche.page.

After each deploy, `deploy.yml` reads `levuche.page/_health` (and
`sites-dev.levuche.com/_health` on dev). It answers yes or no for
`selling`, `checkoutHosts`, `buildbaseKey`, `claimLimiter` and the kill
switch, never a value. Selling on with a setting missing fails the deploy, since every buy
page would quietly say it isn't taking orders (#772); selling off is only
said.

Buildbase limits guest checkouts per buyer address (10 a minute, 20 an
hour) and per app (5,000 a day). Started from the Worker, every buyer
would reach Buildbase from Cloudflare's address and share one allowance,
so one bot could stop every page (#350). So the Worker starts it on
Buildbase's server route,
`POST /api/v1/server/commerce/guest/items/{itemId}/checkout`, with the org
key and the buyer's own address (`buyerIp`, from `CF-Connecting-IP`, and
`buyerIpCountry`): each buyer then counts on their own. A press with no
buyer address starts nothing. Our own `BUY_LIMITER` (10 a minute per page
and address) runs first; Buildbase's 429 `GUEST_CHECKOUT_LIMITED` shows the
buyer the busy state with Try again. `TOO_MANY_OPEN_CHECKOUTS` (unpaid
checkouts that hold stock or a time, by this buyer or from their network)
says so in its own words, with Try again too.

The buy page and the order page show the seller's name
and the contact details the creator set in Settings > Selling: the email
buyers write to, with a Write to link, and an address if they gave one. A
selling page can't publish without that email.

### Where buyers can be

It depends on what is sold (`src/lib/selling/buyer-countries.ts`, the
owner's calls of 2026-12-10, #1454 and 2026-12-26):

| What                         | Not sold in                                                               |
| ---------------------------- | ------------------------------------------------------------------------- |
| Anything, free or paid       | Cuba, Iran, North Korea, Syria, Russia, Belarus, Crimea, Donetsk, Luhansk |
| Free downloads, free calls   | Nowhere else                                                              |
| Tips                         | Nowhere else                                                              |
| Custom work (`service`)      | The EU, Monaco, India, Brazil, Mexico                                     |
| Downloads, paid calls, goods | The EU, Monaco, the UK, the Isle of Man, India, Brazil, Mexico            |

A buyer whose country Cloudflare can't tell gets nothing. The three regions
of Ukraine are told apart by Cloudflare's `regionCode`. In a closed place
the buy page says it isn't sold there and starts no checkout.

**Two lists, opened in order.** Buildbase's item types (`download`, `tip`,
`service`) each hold the billing countries they sell to, and refund a paid
order from outside them. To open a country: release the code, publish the
terms that say so, then add the country to the type in the console. Until
the type has it, a paid buyer there still reads "Not sold where you are".
To close one, the type goes first. A shipped type (`physical`) that lists a
closed country takes no orders at all.

**Custom work in the UK.** The law there gives a buyer 14 days to cancel. So
the form's one required box asks them to have the work start now
(`service.buy.start`), and says that they then pay for work already done and
can't cancel once it's all done. Their yes is a `start-now` row in
`buyer_consents`. A deposit's card sentence stands in the same box, and each
yes keeps its own row. The EU needs a withdrawal button too, so custom work
isn't sold there yet.

**Levuche's own sales** (the page fee, a domain, hiding the badge) are
closed in the places of the first row only: `closedHere()` in
`src/lib/closed-here.ts` is asked before every checkout.

### Emails from the seller (#279)

With `BUYER_EMAILS` set to `on` (a plain variable, in the app and the sites
Worker), the buy page asks "Email me news from [seller]. I can stop it any
time." with a box that starts empty and never holds the sale back. Only a
form the buyer sees again (a mistake, or back from the payment page) has it
ticked, when they ticked it themselves. A tick is
kept once Buildbase started the checkout, as a `seller-news` row in
`buyer_consents`: the order, the section and the version of the words
(`NEWS_WORDING_VERSION`), never the buyer's name or email. A yes that can't
be kept never stops the sale and counts as a no. Only a buyer with that row
may ever be emailed by the seller; buyers from before the box may not.

A free claim never shows the box: nothing proves the email typed there is
the claimer's. The code is `src/lib/selling/buyer-news.ts`; the words are
`BUYER_SELLING_WORDS.checkout.news`. Anywhere it's unset, nothing is asked
and a tick posted anyway is ignored.

The creator writes to them in Selling > Emails, and the sites Worker sends
it: [SELLING.md](SELLING.md#emails-to-buyers-279).

With the same switch, a second unticked box offers one reminder if the buyer
doesn't finish paying (`remindMe`, kept as a `checkout-reminder` row): not for
a free claim or a tip, and only on a page with a postal address, which the
email needs.

### Where an order came from

Once Buildbase made the order, the buy page keeps one row about it in
`order_origins`: the site, page, section and published version, the Put on
sale press, the page's language, who sells there, and the texts the buyer
was shown, as version and hash: the page's written policies and
levuche.com's "Buying from a creator" (`BUYING_TERMS_VERSIONS` in
`src/lib/selling/decisions.ts`; add each new version there before it's
published). Every kind has one: a download, a parcel, a call, a deposit, a
tip, and a free claim answered by email. A press sent twice makes one row,
and a row that can't be kept never stops the sale. It holds nothing about
the buyer.

With `ORDER_METADATA` set to `on` (a plain variable, the sites Worker only)
the checkout carries the same facts as the order's `metadata`, with the
version of the news box's words when it was ticked. **Leave it unset until
that environment's Buildbase takes `metadata` on a guest checkout:** one
that doesn't refuses the checkout, and nobody could buy.

### One press, one order (#190)

Each drawn form holds a hidden `nonce`: when it was drawn and 16 random
bytes, signed with a key made from the Worker's own `BUILDBASE_API_TOKEN`,
so there's no secret to set (`src/lib/selling/buy-nonce.ts`). `/buy` is
never cached, so no two buyers share one. The press turns the nonce, every
field as it was sent and what the checkout asks for into the
`Idempotency-Key` of Buildbase's guest checkout:

| Case                                                                             | What happens                                                                                                                                         |
| -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pressed twice, or again after a time-out                                         | The same page to pay on, one order. While the first press is being worked on, the Worker asks again each second, five times                          |
| Anything typed, ticked or picked changed                                         | A new checkout with the new words                                                                                                                    |
| The form is older than 25 minutes                                                | A new checkout, since the old page may have ended; still one, however often it's pressed                                                             |
| No nonce, or one that isn't ours (a form from before a deploy, a replaced token) | The form once more as it was typed, with no error                                                                                                    |
| Back from the payment page, or Try again                                         | The kept form keeps its nonce, so the same words lead to the same checkout                                                                           |
| That order is paid by now (the buyer paid, then came back or pressed again)      | A new checkout, one however often it's pressed                                                                                                       |
| The last one, or a call's time, held by the first press                          | Buildbase is asked even when the read says it's gone: it answers the buyer's own hold, or refuses. Back from the payment page, the form is drawn too |

Whether an order is paid is Buildbase's to say, at the press: when it
answers with an earlier press's checkout (`Idempotent-Replayed`), the Worker
reads that order by its token (`paidSince` in `sites/src/buy.ts`). So it
works also when the buyer never reached the thanks page. The new checkout's
key is made from the paid order's id. When the order can't be read, the
buyer gets the page they had and nothing new starts.

The body goes into the key too, because Buildbase refuses a key it has seen
with another body. With `ORDER_METADATA` on, the checkout also names what may
differ between two presses without the buyer doing anything (`mayDiffer`:
their network, the page's version, an affiliate's click), and the key leaves
that out. **Until then** a press from another network, or through an
affiliate's link, is a checkout of its own, as before; on the same network
it's one. Levuche's own rows (origin, message, answers, yeses) are kept once
by order. Tests: `sites/src/one-press.test.ts`.

### What buyers are told about their card and their answers (#348)

Every buy page that takes money says who is paid, that Stripe keeps the
card details, that the card is used only for this order, and that neither
the seller nor Levuche sees its full number (`checkout.card`).

**A deposit** saves the card and charges it again, so the buyer agrees
first: card rules, as Stripe explains them, want their yes before the card
is kept, with when it's charged and how much. A service with a deposit
shows a box that starts empty (`service.buy.card`): "I agree that my card is
kept and charged the last $20, once, when [seller] says my order is ready."
With several packages it says "the rest of the price", and each package says
its own amounts. A press without it for a package with a deposit draws the
form again and starts no checkout. The yes is a `card-on-file` row in
`buyer_consents` with the version of the words (`CARD_WORDING_VERSION`),
kept before the buyer goes on to pay. When it can't be kept, they meet the
busy page instead, as when their answers can't be. The email that says a
request arrived tells them about the later charge again.

The box is ui's one required box, which posts `euConsent`. A buyer in the UK
is asked for the work to start in the same box ("Where buyers can be"). A
second box would need a name of its own in ui first.

**Answers.** A service with questions says that Levuche keeps the answers
for the seller, for how long (`ANSWERS_KEPT_DAYS`), and what not to put in
them. The creator reads the same list where they write the questions.

### The buy form, kept for the way back

A buyer who leaves the payment page with its Back link, or meets the busy
page, finds the form as they left it (`src/lib/selling/kept-form.ts`): the
name, email, package, answers, a tip's amount and message, and a shipped
product's options, quantity and country.

- **Where it's kept.** Only in the buyer's own browser, in `buy_form_0` to
  `buy_form_3`: set by their own press, for that one buy page (its path),
  for an hour, `HttpOnly`, `SameSite=Lax` and `Secure` on https. Functional,
  so it needs no consent. Nothing new is kept on our side. It isn't sealed:
  it opens nothing, and the next press checks it all as if just typed.
- **When it's read.** Only on `/buy/<section>?back=1`, which is the
  checkout's `cancelUrl` and the busy page's Try again. A plain visit draws
  an empty form, as on a shared computer. The address never holds what the
  buyer typed.
- **Never in it:** a price, the order, or the tick for the card kept for a
  deposit, which the buyer gives again. The box for the seller's emails
  comes back as they left it, since a changed one is a new checkout. The
  form's nonce is ([one press, one order](#one-press-one-order-190)).
- A form too long for four cookies isn't kept, and `cancelUrl` is then the
  plain address. A call comes back to its free times, and a free claim has
  no payment page. Try again keeps both, a call's time included.

### A buyer's account (#381)

`<page>/access` signs a buyer in with an emailed link, and `<page>/account`
shows what they bought from this page and, for a fan of the page's own
affiliate program, their link and what they earned. The server part is
`sites/src/account.ts`, the links and cookies are in
`src/lib/selling/buyer-access.ts`, and the view is
`src/components/page-account-view.tsx`. Off unless both settings in
[DEPLOY.md](DEPLOY.md) are there.

- **It never says who bought here.** Every email gets the same answer, sent
  before Buildbase is asked. A link goes only to someone who bought from the
  page or shares it: up to 5 an hour to one address, and 5 asks a minute
  from one visitor (`ACCESS_LIMITER`).
- **The email** (`src/lib/selling/buyer-access-email.ts`) goes as Buildbase's
  sign-in mail (`category: auth`): its link isn't click-tracked, and a buyer
  who unsubscribed still gets it.
- **The link** is sealed (AES-GCM) with the page's id, lasts 15 minutes and
  works once. Opening it only shows Continue, so a mail scanner doesn't use
  it up; the press does.
- **The cookie** is sealed the same way and lasts 30 days on that one page:
  `__Host-levuche_buyer` on a page's levuche.page address, and kept to
  `/<handle>` on the dev host. It isn't a Buildbase or Levuche session, and
  a creator's session is never read. Signing out ends it, copies included.
- **What's kept.** `buyer_access` (0091) has only keyed hashes: links used,
  cookies signed out of, and links sent this hour. No email. The nightly
  job removes ended rows.
- **What it shows** is read from Buildbase on every view with the org key,
  for this page's workspace only: the orders paid with that email (as a
  guest or as the person who verified it), each linking to the same `/order`
  page as its receipt. When Buildbase doesn't answer, it says so.
- **Where it's linked.** "Your purchases" in the footer of a page that sells
  or has an open program, and on every order page. It works while a page is
  paused or offline, as `/order` does. A page or policy a creator already
  has at the address wins.

Joining a program and setting up being paid stay on the app's page to join.

### A page's own affiliates (app#1024)

Someone in a page owner's own affiliate program shares the page as
`?ref=<their code>`. Creator pages run no script and set no cookie for
it, so the code rides only on the page's own links (`sites/src/owner-affiliates.ts`):
the kept copy never has it, and that visitor's answer gets it added to the
links to the page's buy pages and its other pages, then isn't kept anywhere
(`private, no-store`). Closing the tab forgets it. The buy page keeps the
code on its form's address, and the press asks Buildbase for a signed
referral (`POST /api/v1/server/commerce/guest/referrals/click`, the org key
and `buyerIp`) and sends it with the checkout.

A code nobody has, too many clicks, or no answer in 2.5 seconds sells
without a referral: a link never costs a sale. A free claim asks for none.
The code is never logged, and never in the page's own address or its share
card. Off until `OWNER_AFFILIATES` is `on` ([DEPLOY.md](DEPLOY.md)).

The program is public on the page too (app#1018): `/affiliates` says what
each open program pays, when, how and who may join, and `/affiliates/terms`
shows the fans' terms as published (`sites/src/affiliate-page.ts`,
`src/components/program-view.tsx`). The page's footer links to it while a
program is open (`owner_programs.is_open`), which is part of the page's ETag
and cache key; the sitemap lists it. What a program pays is asked of
Buildbase's public `GET /api/v1/guest/{org}/affiliate-programs/{id}` (kept a
minute), so it's never drawn from D1; no answer in 2.5 seconds gives 503 and
"try again". Join leads to the app's `/affiliates/join/<program>`
(`src/app/affiliates/join`), a public page in the creator's own look, never
inside the dashboard: anyone reads it, people sign in there with their email
alone, join, and come back to it for their link, earnings and payouts. An
invite-only program is never shown. A creator's own page
or policy at the same address wins, and new ones can't take it. With no
fans' terms published nothing shows, except on a dev Worker with
`SELLING_SKIP_AGREEMENTS` on and `BUILDBASE_ENVIRONMENT` set.

### Free claims (#365)

A free product is its own Buildbase item type, `free-download` (the
owner's call of Dec 21): priced free only, with no buyer-country list,
delivering files and a thank-you message. The `download` type keeps its
country list (left out VAT areas, #821), and Buildbase refuses a free
claim under one, so a free price is never made on a download: Products'
New free download and `save_product` with a free price make a
`free-download` (`fileTypeFor` in `src/lib/selling/download-files.ts`).
A Free download section takes `free-download` items first and still
`download` (`SECTION_ITEM_TYPES`), guarded by the `free-countries` gate.

A Free download section (`lead-magnet`) with a free product on sale links
to the same `<page>/buy/<section id>`, drawn in claim mode: "Free" in place
of a price, name and email, Get it free, no amount, no refund line and no
marketing box. The press is the same guest checkout with no amount, and
Buildbase completes a free order at once (no `url`) and mails its Order
Receipt, which links the page's `/order`. Before Buildbase is asked:

- A hidden field (`website`, `HONEYPOT_FIELD` in
  `src/lib/selling/buy.ts`) that a person never sees: filled, the claim
  goes to "Check your email" and nothing is sent.
- `BUY_LIMITER` as for a buy, then `CLAIM_LIMITER` (2 a minute per page and
  email): its key is the page and a sha256 of the email, never the email,
  and the limiter keeps it only for its window. Hit, it reads as a repeat
  claim (below).
- Only then is the item read again, fresh (no cache), and checked as for a
  buy. A free item limited to some countries is never claimed (Buildbase
  refuses such a claim, #343 decision 7; the publish gate
  `free-countries` asks the creator to take the list off).

What a claimer sees next is `FREE_CLAIM_DELIVERY` in
`src/lib/selling/decisions.ts` (#343 3.a, the owner's): `email` (default)
answers 303 to `/buy/<section id>?claimed=1`, "Check your email", with no
order link or token on screen; `right-away` sends them to the order page
as after a payment. "Check your email" names the item's seller ("Sold
by"), as the claim form does, from the cached item read; the page's name
only when the item can't be read (#1280). Buildbase's refusal of a second
claim by one email (the variant's `perBuyerLimit`, which every new free
download gets, [SELLING.md](SELLING.md#free-downloads-one-claim-per-buyer-1279))
reads as the same repeat claim (`CLAIMED_AGAIN_PROBLEMS`, a
limit-style code or a 409 on a claim, [dev check #366]). A repeat claim
looks exactly like the first, and Buildbase sends the receipt again
(`sendReceiptAgain` in `sites/src/buy.ts`). Where Buildbase can't do that
yet, or the org key's role may not, no email would come, so the page says
it was claimed already; it switches by itself. A free claim takes no
Levuche fee. Tests:
`sites/src/claim.test.ts`; e2e `e2e/free-claims.spec.ts`
(`TEST_CLAIM_DELIVERY`, read only on localhost, switches the delivery
there).

The Worker needs, per deploy:

- `SELLING` set to `on`, and the kill switch and the page's own switch on
  (the same switches as the app).
- The secret `BUILDBASE_API_TOKEN` (the org key, `<orgId>:<secret>`). Its
  API role must **create** `marketplace_orders` to start guest checkouts
  (#350), besides what forms and item reads need. Without it every press
  shows the busy state and the Worker log has `A checkout was refused (401`
  or `(403`.
- `BUILDBASE_SERVER_URL`, when it isn't Buildbase's production API.
- `CHECKOUT_HOSTS`: the hosts Buildbase's checkout links use, comma
  separated. A link to any other host is never followed. Set it from a
  checkout answer recorded in that environment, not from memory.
- Optional `BUY_ITEM_CACHE_SECONDS` (default 60): how long an item read is
  reused.
- Optional `DISCOUNT_CODES`: `on` takes creators' discount codes on `/buy`
  ([SELLING.md](SELLING.md#discount-codes-263)). Set it in the app Worker too.
- Optional `MEMBERSHIP_EXTRAS`: `on` asks Buildbase for no second free trial
  of a membership ([below](#memberships)), only once Buildbase takes it
  ([DEPLOY.md](DEPLOY.md)). Set it in the app Worker too.
- Optional `BUYER_EMAILS`: `on` asks buyers about the seller's emails
  ([below](#emails-from-the-seller-279)) and sends what creators write to
  them. Set it in the app Worker too. `BUYER_EMAILS_PER_DAY` (default 1000)
  is the most copies sent in a UTC day over every page; 0 pauses sending.
- Optional `ORDER_METADATA`: `on` sends where an order came from along with
  its checkout ([below](#where-an-order-came-from)), and keeps a press from
  another network [one order](#one-press-one-order-190), only once Buildbase
  there takes both.
- Optional `MAIL_FROM_SELLER`: `on` shows the seller on an order's emails and
  on their news, with replies to them ([SELLING.md](SELLING.md#emails-to-buyers-279)),
  only once Buildbase there takes it.
- The `BUY_LIMITER`, `CLAIM_LIMITER` and `DOWNLOAD_LIMITER` rate limit
  bindings (in `sites/wrangler.jsonc`). `_health` says yes or no for
  `claimLimiter` too.

Set them in the Worker's dashboard (Settings > Variables and Secrets);
`"keep_vars": true` in `sites/wrangler.jsonc` keeps them on each deploy
(#772). On dev the token is a key made inside Buildbase's development
environment (`<orgId>-<environment key>:<secret>`): the order page's guest
reads go to the org id before its colon.

Until `SELLING`, the token and `CHECKOUT_HOSTS` are set, every buy page says
it isn't taking orders and Buildbase is never asked.

### Tips

A Tip jar (#361, ui's `tip-jar`) sells a `tip` item, which Buildbase prices
pay what you want only (`SECTION_ITEM_TYPES`, `BUYER_CHOOSES_TYPES` in
`src/lib/selling/products.ts`). On the live page each of its amounts that
fits the confirmed price's least and most is a plain link to
`<page>/buy/<section id>?amount=<minor units>`, and "Other amount" links to
the buy page itself; an amount that doesn't fit is left off
(`livePresets`). `?amount=` only fills the box in (`prefilledAmount`): the
press posts what the box holds, the Worker reads the item again (a press
never uses the kept read) and checks the amount against the confirmed
least and most, and an amount out of range draws the form again with no
call to Buildbase. A tip jar whose amounts don't all fit can't go on sale
(`tip-amounts` on its sale card) or publish (the `tip-amounts` gate).

The buy page for a tip asks for "Your tip" and offers an optional private
message for the creator (`q.message`, up to 300 characters, as ui's
BuySummary question). The message never goes to Buildbase: once the
checkout started, the Worker keeps it in `tip_messages` by order id and
page, with no name or email, and a message that can't be kept never stops
the tip (logged by the error's kind only). The order page for a tip thanks
the fan for their support and shows the creator's thank-you message, the
tip product's message grant. Fans' messages show only in Selling > Orders,
to the owner and admins (`seeSales`), beside an order that's paid now; a
refunded, partly refunded or disputed order shows none. They never show on
the live page or the order page, and no agent tool reads them.

The minimum stays above 0: Buildbase's docs say a free claim completes at
once only for a `free` price (and a coupon of 100%), not for pay what you
want at 0, so `priceTerms` keeps refusing a minimum of 0 until that is
checked on dev (#342 2.c).

### Shipped products (#349)

A shipped product is a Buildbase item of type `physical` (`SHIPPED_TYPE` in
`src/lib/selling/shipped.ts`, where every reading and rule below lives). The
owner sets the type up in Buildbase, with the countries it may go to; until
it exists, Products has no New shipped product and Selling has no Shipping.
Featured product and Product in a list sell one, at fixed prices only.

- **Every size is confirmed.** The sale card shows each different price's
  split, and Put on sale keeps every variant's price as `choices`
  (`choicesText`). A size added, removed or repriced since needs a new press
  (the `choices-changed` gate). The live page shows "From" and the lowest
  price when the sizes differ.
- **Rates.** Selling > Shipping is Buildbase's own rates editor. The buyer
  picks a rate on the payment page, so an order can only go to a country
  **every** rate in the product's currency covers (`shippingOptions`, the
  same sum as Buildbase's `shippingForSeller`, which `shipped.test.ts`
  compares it with). A product no rate can send, or one with a rate by
  weight and a size with no weight, can't go on sale (`no-shipping`,
  `no-weight`) or publish (`shipping-missing`).
- **Policy.** A page that ships needs a Shipping and returns policy, written
  in Levuche, beside the other three (`policies-missing`).
- **The buy page (#400)** asks for the options, how many and the country,
  with an Update button that draws the form again for what's picked (no
  script, and no checkout started). It says what shipping costs; the buyer
  picks the rate and types the address on the payment page, so Levuche is
  never sent the street. The size, price, number and country are each checked
  again on the press (`src/lib/selling/ship-buy.ts`). A size that sold out
  meanwhile is turned off and the buyer picks another.
- **The order page** shows what was bought with its options, how it ships,
  the city and country, and each parcel with a tracking link, never the
  street or name. An order to somewhere the seller doesn't ship is refunded
  by Buildbase, and the page says so.
- **Orders to ship (#401)** are in Selling > Orders: To ship, Shipped and
  Delivered filter by each line's fulfilment, which Buildbase's list of
  sales carries (parcels come only when one order is opened). The sheet
  shows the address, read live and never kept, logged or put in the CSV,
  and makes and moves parcels by hand. Buildbase emails the buyer. Mark
  shipped makes the parcel and moves it to on its way, two calls: when only
  the first works, the parcel stays with Mark on its way beside it.
- **What the owner sets up:** the `physical` type's countries leave out every
  place that goods aren't sold in ("Where buyers can be": a type that lists
  one takes no orders), and the org key's API role reads
  `marketplace_items`, for the rates.

### Calls and sessions

A Booking section (ui's `booking-card`) is a free card with a link of the
creator's own, and sells once its creator picks a call (#369): a `call`
item, which Buildbase books by time (`checkoutMode: booking`).
`LINK_OR_SELL_BLOCKS` in `src/lib/blocks.ts` names it, and `sellsHere(block)`
is the one check for "this section sells": use it wherever a section, not
only its type, is at hand. Without a call nothing about selling is read or
asked (rule 14), and it draws, saves and publishes as it always did.

With one, its price and length come from the product and its press goes to
`<page>/buy/<section id>`; its own price, length and booking page stay saved
but don't show (`panelSettings`), so taking the call off brings them back.
The length is part of the Put on sale press (`sale_confirmations.minutes`,
migration 0062): a new length makes the press stale, says so
(`length-changed`), and the live page shows the length that was confirmed.
`src/lib/selling/calls.ts` reads the item's calendar (`readCallTimes`: zone,
slot, seats and the buyer's cancel and move rules) and holds the hours and
rules a new call starts with (`newCallTimes`). The creator picks the time
zone themselves; the browser's is only named beside a button.

A call may be free. Two gates are its own: `sell-kind` refuses anything but a
call on a Booking section (and a call on any other), and `call-place` holds
back one whose product has no meeting link or place, which a buyer sees only
after booking.

Its buy page (#370) first shows the free times, then the usual form for the
time picked. The page runs no script, so every choice is a link or a plain
form: `?day=`, `?slot=` (a start in UTC), `?from=` (the first of the 14 days
shown) and `?tz=`. Times show in the zone chosen, else the buyer's
(`cf.timezone`), else the creator's, with the creator's beside each when
their clocks differ. `src/lib/selling/times.ts` reads those (nothing in the
address is trusted: a zone, date or time that isn't one falls back) and
`callPages` in `sites/src/buy.ts` puts the page together. Free times come
from Buildbase (`items.slots.list`), kept at most 30 seconds; when the next
two weeks have none the page opens on the first date that does, and with
none in about two months it says there are no free times.

The press reads the times again and starts a checkout (`slotStart`) only for
one still free, with room for the places asked in a group session. Buildbase
holds it while the buyer pays. A time that went meanwhile, before or at
Buildbase's hold, brings the times back with a line saying so, never a
reason. The checkout's return addresses keep the zone. A free call has no
payment and lands straight on its order page, whatever
`FREE_CLAIM_DELIVERY` says, since its time is there.

### Services

A Service (#348, ui's `service-card`) sells one item of Buildbase's `service`
type: 1 to 3 packages (its variants) at fixed prices in one currency, an
optional deposit on each price, a delivery time of 1 to 60 days
(`delivery_days`, the item's own field or its packages' longest) and up to 5
questions of its own. `readService` (`src/lib/selling/services.ts`) reads
all of it, and answers null for an item a page can't sell as it is: the
picker leaves that one out, and the `service-setup` gate names it.

Put on sale confirms all of it: `sale_confirmations.service` keeps it as one
JSON text (`serviceText`), so a changed package, deposit, delivery time or
question makes the press stale (`service-changed`), as a new price does. The
live page draws the packages, deposit and delivery time from that text, not
from Buildbase, so it shows what the creator confirmed. It never says how
many spots are left: a live page is cached and never repaints, so only the
buy page can.

The buy page (#395, `src/lib/selling/service-buy.ts`) asks for a package when
there are several, says the deposit and the delivery time, and asks the
creator's questions (`q.<key>`). Everything it shows comes from the press,
except the spots left, which Buildbase counts. A press checks the answers on
the server: a required one is given, none is past its length, a choice is
one of the creator's and a link is https. The package picks its price from
the press; a price or a question in the form is never read. A form for a
service may weigh up to `SERVICE_FORM_BYTES`.

Buildbase's guest checkout has no field for the answers, so once it answers
with an order the Worker keeps them, before the buyer goes on to pay
(`service_orders` and `order_answers`, `src/lib/selling/service-orders.ts`).
Unlike a tip's message, answers that can't be kept stop the buyer there: the
creator couldn't do the work without them, and the checkout ends unpaid.
They are never logged, never on the live page and never read by an agent
tool.

### Memberships

A Membership (#346, ui's `pricing-table`) sells one item of Buildbase's
`membership` type: up to 4 tiers, each paid by the month and, when the
creator gives it a second price, by the year. Each tier and period is a
variant of the item, named by its options `tier` and `period`, because a
variant has one price in each currency. `readMembership`
(`src/lib/selling/memberships.ts`) reads the item, and null means a page
can't sell it: the picker leaves it out and the `membership-setup` gate
names it.

Put on sale confirms all of it: `sale_confirmations.membership` keeps the
tiers, prices, perks and free trial as one JSON text (`membershipText`), so
any change makes the press stale (`membership-changed`), as a new price
does. The section draws from that text alone. Its Monthly and Yearly switch
is CSS, and every Join is a link to `/buy/<section>?plan=<variant>`.

ui's table takes a product on each plan and none on the section. `blockInfo`
in `src/lib/blocks.ts` gives it the `sell` every other selling section has,
so a save keeps the pick.

Buildbase's type has to take it: two option axes, the `access` and `message`
benefits, `levuche_members` among the access types a seller may give, a
month and a year, free trials, and 40 variants, since retired ones count.
Variants have no `rank`: Buildbase then tells a move up from a move down by
price, for an old price and a retired tier too. The welcome and the invite
link are one `message`, always there (`membersNote`): Buildbase gives a
member the benefits the item had when they paid, and shows each one's words
of today, so a welcome added later reaches everyone.

Members keep what they pay for when the creator changes a tier. Once a
membership has been on sale, `withMembershipDraft`
(`src/lib/selling/membership-draft.ts`) never removes a tier or a period: it
retires it, so nobody new can join it and Buildbase goes on charging the
members it has.

**Joining on `/buy`** (#382, `src/lib/selling/membership-buy.ts`). The page
lists each tier by the month and the year at the prices the press confirmed,
with the one its Join link was on picked (`?plan=<variant id>`), says when
the card is charged and how to stop, and needs one ticked box: the yes to
being charged again. `buyer_consents` keeps that yes as `renews`, with the
version and hash of its words; `RENEWS_WORDING_VERSION` goes up when the
words change. Only the tier and period are read from the form: the price and
the free days are Buildbase's. What the form showed of both is posted back
(`terms-seen`): when it isn't what the page has now, the form is drawn again,
unticked, and says so. Discount codes aren't taken. Where buyers can't sign in
(`BUYER_ACCOUNTS`), nobody can join, since nobody could cancel.

Before a checkout, the Worker looks at the memberships this email has on the
page (`membershipsOfEmail`). One that still runs stops a second
(`already-member`). Someone who had their free trial here sees the form again
saying that they pay today, and their next press sends `skipTrial`, once
`MEMBERSHIP_EXTRAS` is `on`; until then they get the trial again. If the memberships
can't be read, nothing starts and the page says it's busy.

The order page says when the membership is paid next, links to the members
area and to the member's own membership, and shows its welcome.

**Sections for members** (#383). A section's `membersOnly` says who sees it:
`all` members, or a tier's id for that tier and every tier that costs as
much or more (`src/lib/selling/members-only.ts`). `versionSnapshot` and a
preview link take such sections out as they read the page, so nothing after
them can show, link or answer for one: not the page, its head, its sitemap,
a form's send or a copied look. Only `accountAnswer` reads the whole version,
for `/members`. An uploaded picture in one keeps its open address
(`/files/<id>`), and the editor says so.

**The members area**, `/members` (`sites/src/members.ts`), is there once the
page has had a membership on sale, also while the page is paused. A buyer
signs in as for `/account`. Buildbase's list of that email's orders from
this page's workspace gives the membership orders, and each order is read by
its token. It opens when the order gives `access` to `levuche_members` of
this workspace now (`givesAccess`), never by the subscription's status: that
access lasts through a trial, a failed payment's days and a cancelled period
already paid for, and ends with a refund. A course opens the same way with
its own resource type. The tier comes from every Put on sale press the page
kept (`soldTiers`), so a member of a changed or removed tier keeps their
place. When Buildbase can't be read, the page answers 503 and says to try
again, never that someone isn't a member.

**A member's own membership**, `/account/membership?order=<id>` (#384):
cancel at the end of the period, keep it, move to another tier of the same
period, take back a move that waits, and pay a failed payment. The forms post
an order's id, looked for among the signed-in email's own orders; the
subscription is read from that order, never taken from the browser. A move
shows what is charged today first and goes ahead only at that amount or
less. Nothing here is kept, indexed or logged with an email.

## The order page

After paying, Buildbase sends the buyer to `/order` on the page's
levuche.page address (see "Own domains") with the order and
a token that opens it (#191), and its receipt links to
`levuche.page/order`, which sends the buyer on to the page that sold it.
Everything it asks about an order goes as the app's server
(`sites/src/guest-order.ts`), with the org key, the order's token and the
visitor's address, so Buildbase counts each visitor by themselves; until
the key's role has `marketplace_order_links` it asks the browser's way.
The page reads the order fresh from Buildbase each time: what was bought,
from whom, and a Download for each file the order gives now, through a
five-minute link from Buildbase. Under it is the product's summary, as the
seller has it now (#1038): the public item, kept a minute as `/buy` keeps
it, and left out when it can't be read. A paid order that isn't refunded in full
links its invoice, `<page>/order/invoice`, a PDF Buildbase issues on the
first download and the page passes on to save. Buildbase can show only part
of an order's email a while after paying (`s•••@example.com`): the invoice
then goes to the order's own address, with **Email me the invoice**
(`POST <page>/order/invoice-email`), and the emails about custom work read
the whole address by the org key. Downloads and the invoice
come only from the order page or a receipt link, at most 20 a minute per
visitor. A refund, a dispute or a payment that never finished is said in
words. It is served even while the page is paused, and
never kept, listed or sent on as a referrer.

An order of custom work (#395, `sites/src/service-order.ts`) shows how it's
going as well: requested, in progress, late (past its due day), delivered or
refunded, with the buyer's own answers, the creator's note and the day it's
due. The first look at a paid order, or one whose deposit is paid, starts
the delivery time (`service_orders.paid_at`, `due_at`). A delivered link
shows there, and a delivered file downloads from `<page>/order/work`: read
from R2 only after Buildbase confirms the order's token on that very
request, always saved and never opened, `no-store`, counted with the other
downloads, and gone once the order is refunded in full.

An order with a deposit says what's paid and what's left. The creator
charges the rest to the card the buyer left; when that card is refused, the
page has **Pay the rest**, a form that posts the order and its token to
`<page>/order/pay`. Buildbase answers with a checkout page for that one part
and the Worker sends the buyer there only when its host is in
`CHECKOUT_HOSTS`. An address alone (a GET) pays nothing.

A call's order shows its booking too (#371): when, in the zone from the
link (`?tz=`) or else the creator's, with the creator's time beside it, how
long, where to join and an entry for the buyer's own calendar. What the
buyer may do now is Buildbase's answer (`actions` on
`storefront.orders.booking.list`), never worked out here.
`<page>/order/move` lists the free times and asks before it moves;
`<page>/order/cancel` says what comes back before it cancels. Both post a
plain form that only this page may send, counted per visitor, and nothing
about money is read from it: Buildbase refunds by the creator's rule. A
refusal (too late, moved too often, already started) is said on the order
page in plain words with who to ask. `src/lib/selling/booking.ts` has the
words' codes; the reads are in `sites/src/order.ts`.

The creator sees booked calls in Selling > Bookings (#372): Buildbase's own
`SellerBookings`, with a line over it when a booking took a time already
full. Under it they can make a private address,
`<app>/api/calendar/<code>/bookings.ics`, for their own calendar app
(`src/lib/selling/booking-feed.ts`, table `booking_feeds`). One works at a
time, a new one ends the last, and it says only when, what and a first name.
It is read from Buildbase each time with the org key, whose role must read
`marketplace_orders`: Buildbase's list has no seller filter, so it's asked
for each call the page has put on sale and every answer's seller is checked.
When Buildbase can't be read it answers 503, so a calendar keeps what it has.

For receipts to be sent, the org's **Order page** setting in Buildbase's
console (Billing, Selling, Settings, "Your terms and policies") must name
the receipt's address; the owner sets it there, in each environment:
`https://levuche.page/order` in production, and
`https://sites-dev.levuche.com/order` in development, where pages are at
`sites-dev.levuche.com/<handle>` and the same route sends the buyer on.
Until it is set, Buildbase sends no receipt; the return from checkout
still lands on the order page. An agent can't set it: changing selling
settings is the owner's.

## Forms

A form section (`form-section`, C7) asks the creator's own questions: short
and long answers, an email, a phone number, pick one and pick any (with
options in named groups), some required. A live page runs no script, so it
is plain HTML. On a live page `pageBlocks` gives each form section
`action="?form=<block id>"` (`visitorFormProps`, `src/lib/forms.ts`). The
browser checks required questions, emails and lengths, and outlines what's
missing, before it sends. The CSP allows `form-action 'self'` and nothing
else.

A contact form (`contact-form`: name, email, message) and a newsletter
sign-up (`newsletter-band`: an email) post the same way (#513,
`POSTING_BLOCKS` and `visitorSendProps` in `src/lib/forms.ts`). Their
boxes are fixed, so the Worker checks them with `checkSectionSend`
(`sites/src/forms.ts`), keeps them as answers labelled Name, Email and
Message (or "Newsletter sign-up") and emails the owner and admins; they have no
webhook, next link or page state, and a problem redraws them with only
`status: 'error'`.

The sites Worker takes the one POST a site has, `?form=<block id>` on a
live page (`sites/src/forms.ts`):

- **Checks.** It refuses a send from another site (`Origin`,
  `Sec-Fetch-Site`), to a block that isn't a form section on that page of
  the live version, that isn't a form, or that's over `MAX_FORM_BYTES`. It
  then checks the answers with ui's `checkFormAnswers`, as the browser can
  be skipped. A problem draws the page again (422, never kept) with what
  the visitor typed and a line beside each question.
- **Spam.** A send with the hidden `website` box filled is thanked and
  dropped. `FORM_LIMITER` takes 5 sends a minute from one visitor to one
  site, counted in memory by Cloudflare. A site takes at most
  `ANSWERS_PER_HOUR` answers an hour, whoever sends them. Either limit
  draws the form again with "That didn't go through" (429).
- **Confirmed.** With `BUYER_EMAILS` on, a newsletter sign-up on a page that
  can sell is also emailed a link to confirm, before its creator may write to
  it ([SELLING.md](SELLING.md#emails-to-buyers-279)).
- **Kept.** A good send is one `form_answers` row: the page, the block,
  the live version and the checked answers. No IP, user agent or cookie.
  Rows go with the site when it's purged, and before that only when someone
  deletes them or the page has a time chosen on the Answers tab
  (`sites.answers_keep_days`, #663; off by default): the nightly job then
  deletes older ones (`clearOldAnswers`, `src/lib/answers-keep.ts`).
- **Passed on.** After the visitor has their answer (`waitUntil`), the
  answer is emailed to the page's owner and admins and posted to the form's
  webhook, as the form's "Where answers go" asks. The email reads them from
  Buildbase's `GET /api/workspaces/{id}` when it's sent (`noticeRecipients`,
  #443) and sends through its transactional email API, with
  the Worker secret `BUILDBASE_API_TOKEN` (an org API key, `<orgId>:<secret>`,
  whose role may read `workspaces` and `users` and create
  `emails_api_sends`). Unset, answers are kept and posted to the webhook,
  but not emailed. Without read on `users`, Buildbase lists the members
  without their emails, so nobody is emailed and nothing is logged: the
  row's `emailed_at` stays empty. Production's key had this gap until
  7 Dec 2026. The webhook is an https
  address on the open web only (`canFetchLink`). No redirect is followed,
  and it gets 5 seconds. How each went is noted on the row.
- **Who sees them.** Answers are the page's audience (docs/ROLES.md): the
  Answers tab and `list_form_answers` need `app:audience:view`, and only
  `app:audience:manage` sets or changes a form's webhook, in the editor
  (`saveBlock`) and through agents. Editors build the form itself.
- **After.** With no `next` link, the visitor goes on (303) to
  `?sent=<block id>`. That page shows the form's thank-you, drawn for them
  alone: never cached or counted, and `noindex`. The form's address ends in
  the section's own place (`formAction`, `madeAnchor`), which the browser
  keeps through the redirect, so the visitor lands on the thank-you, or on
  what to fix, and not at the top of the page. With `next`, the Worker
  answers the thank-you page at once with a `<meta http-equiv="refresh">`
  to it. With `passAnswers`, the answers whose question has a key are added
  to that link (`formNextHref`). A refresh, not a redirect, because a
  browser holds a form's redirect to `form-action`.

The creator reads the answers in the app (Answers, on the page's
overview), and agents read them with `list_form_answers`. A page with a
form section asks for a Privacy policy, as any section that collects
details (`detailsKindOf` in `src/lib/legal.ts`). Under each form, contact
form and newsletter sign-up, visitors see the page's own Privacy policy;
when the creator has none, a line says the answers go to the person who
runs the page and links Levuche Privacy on the environment's website
(`formPrivacyLink` in `src/lib/policy-pins.ts`, #662). Publishing is never
stopped for it.

## Events to other apps

An owner or admin can have a page's events sent to another app, such as
Zapier or Make, on Settings > Send events to other apps
(`/sites/<id>/other-apps`, `src/lib/event-sends.ts`). Every page has it, free,
with one address for now (`MAX_ADDRESSES`).

- **What.** `EVENTS` is the one list. A form's or contact form's answer and a
  sign-up come from the sites Worker, publishing, offline and online from
  `src/lib/tell-team.ts` (an agent's step too), and sales and payouts from
  Buildbase's webhook. A sign-up asked to confirm by email is sent once it's
  confirmed. `src/lib/event-sources.ts` says which of our own happenings is
  which event.
- **Shape.** One JSON object: `id`, `event`, `sent_at`, `page` (its address),
  `link` (the screen in Levuche) and `data`. Answers come by question under
  `fields`, which Zapier and Make list, and in order under `answers`. A sale
  has its order's id and never the buyer or an amount, as nothing of theirs
  is read from Buildbase's event ([SELLING.md](SELLING.md)).
- **Signed** the Standard Webhooks way: `webhook-id`, `webhook-timestamp` and
  `webhook-signature` (`v1,` and the base64 HMAC-SHA256 of
  `id.timestamp.body`, with the key after `whsec_` decoded from base64).
- **Checked** by the other app in one of two ways the owner picks
  (`check_by`, `src/lib/event-checks.ts`). `secret`: the address's secret
  goes along in a header, `x-make-apikey` for Make and `x-levuche-secret`
  for the rest, so Make and n8n refuse anything without it with no code.
  `signature`: it only signs, and is never sent. Changing the way always
  makes a new secret, so one that was sent along never signs alone.
- **The secret** is shown whole once, when it's made. After that the screen
  has its last 4 characters and the day it was made, to compare with the
  other app's. A new one stops the old one at once. The answers an address
  gives are put in words with what to do (`answerWords`).
- **Tried** at once, then again after 5 and 30 minutes and 2, 8 and 16 hours
  (`RETRY_AFTER`), by the sites Worker's five-minute timer. `id` stays the
  same, so the other app can drop a repeat. After that the owner can send it
  again by hand. One that only fails for three days, or answers 410, is
  stopped, and the owner and admins get one email.
- **Kept.** `event_sends` holds ids and states. An answer is read from
  `form_answers` when it's sent, so one deleted meanwhile is never sent on.
- **Safe.** https on the open web only (`canFetchLink`), checked when it's
  added and at each send, no redirect followed, 5 seconds each.

A Form section's own "Where answers go" address is apart from this and works
as before.

## Email tools

An owner or admin can have a page's new newsletter sign-ups added to a list in
Mailchimp, Kit, MailerLite, Klaviyo or beehiiv, on Settings > Email tools
(`/sites/<id>/email-tools`, `src/lib/email-tools.ts`, #1936). Every page has it,
free, live at once with no publish and no switch. The page runs no script: our
server sends the sign-up on after it was kept.

- **Who.** Only a newsletter sign-up, at the moment `subscriber.added` is sent:
  where sign-ups are asked to confirm by email, once they have. A contact form
  or Form section adds nobody, as neither has a box for saying yes to a
  newsletter; the day one does, it can join. Buyers are never sent. Sign-ups
  from before the tool was connected aren't sent.
- **What.** The email address, in small letters, and nothing else. It's read
  from `form_answers` when it's sent, so a sign-up deleted meanwhile is never
  sent on, and no table or log has it. While a send may still go, it has the
  same one-way hash of page and address as `news_signups`.
- **Stopped the page's emails.** Someone who pressed the stop link
  ([SELLING.md](SELLING.md)) is never sent on after that: what waited for them
  is taken out at once (`src/lib/stop-emails.ts`), each send looks for a stop
  before it goes, and a confirm page left open passes nobody on. Signing up
  again later is a new yes.
- **Confirmed before.** Someone who confirmed once isn't asked again when they
  sign up a second time, and goes on to the tool right away, so one connected
  since then gets them too.
- **The key** is pasted by the owner. No signing in through the tool yet. It's
  kept sealed (`src/lib/email-tool-keys.ts`): AES-GCM with a new IV each time,
  the row's and the page's id as additional data, under a key made with
  HKDF-SHA256 from `BUILDBASE_API_TOKEN`, which both Workers must have with the
  same value. After that token changes, no kept key opens: every connection
  reads "Needs connecting again" and its team is emailed, so change it only
  when needed. Without the token, no key is saved and the screen says so.
  No screen, answer, log or agent gets the key back, only its last 4
  characters.
- **Checked** when it's saved, by reading the account and its lists
  (`src/lib/email-tool-calls.ts`). Each tool has one fixed host; Mailchimp's
  place comes from the end of the key and is matched first. No redirect is
  followed, 5 seconds each, answers of a limited size.
- **Never signed up again.** How each tool keeps out someone who left, and
  updates someone who's there, read in its own documents on 30 Dec 2026:

  | Tool       | Call                                                                                        | Someone who left                                                                                                                                  | Asking to confirm                                                             |
  | ---------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
  | Mailchimp  | `PUT /lists/{id}/members/{md5}` with `status_if_new`                                        | Keeps their state, since `status` isn't sent to them                                                                                              | The owner's box: `pending`                                                    |
  | Kit        | `POST /v4/subscribers`, then `POST /v4/forms/{id}/subscribers`                              | The first call says they're cancelled; the second isn't made                                                                                      | Not offered: Kit's documents don't say how                                    |
  | MailerLite | `POST /api/subscribers` with the group                                                      | Refused (422) or left alone, since `resubscribe` is never sent                                                                                    | The account's own setting                                                     |
  | Klaviyo    | `GET /api/profiles` for the address, then `POST /api/profile-subscription-bulk-create-jobs` | The second call would take an unsubscribe back, so it's made only when the first says nobody left. When the first can't be read, it's tried again | The list's own setting                                                        |
  | beehiiv    | `POST /v2/publications/{id}/subscriptions` with `reactivate_existing` false                 | Stays inactive, and the answer says so                                                                                                            | The owner's box: `double_opt_override` on; else the publication's own setting |

  Mailchimp may know someone only from a shop's receipts (`transactional`).
  They never got its news and never left, so only for that answer a second call
  sets `status`, `pending` or `subscribed` as for someone new.

  Someone who confirmed by Levuche's email isn't asked again. In Klaviyo, on a
  list that asks, that takes `historical_import`, which also skips the list's
  welcome emails for them.

- **Tried** at once through `waitUntil`, then again with the waits of events to
  other apps (`RETRY_AFTER`) by the same five-minute timer
  (`src/lib/email-tool-run.ts`). One tool's sends go one after another. When it
  says it's too much at once (429, or Mailchimp's 403 with no body), they all
  wait as long as it asks. In each run every connection's first goes before
  anyone's second, and one gets 20 at most (`EACH_MAX`).
- **Sent once, and only as it's set now.** A run leases what it takes for 10
  minutes in `leased_until`, apart from `next_at`, so a new key or list can make
  what waits due without anyone taking one that's on its way. Before each send
  the connection is read again: when it was disconnected, stopped, or has
  another key, list or choice on asking, the rest go back as they were.
- **Given up on** after the last try. The team gets one email, and no other
  until one went again (`gave_up_at`, `gave_up_told_at`). **Send all again** on
  the tool's card puts them all back in line for the timer, but for addresses
  the tool refused.
- **Stopped** when the tool refuses the key (401), doesn't let it add people
  (403), or the list is gone (404): the owner and admins get one email, and
  sign-ups wait, up to 30 days, until it works again. Checking the connection
  starts it again, but for a 403, which reading can't show is mended. An answer
  counts only for the key, and the list, it was about. When the team can't be
  read from Buildbase, the email goes with the next run.
- **Deleted** with Disconnect, the moment the page is deleted (a page brought
  back connects again), and when a showcase is claimed: the new owner connects
  their own.
- **Privacy wording.** `src/lib/email-tool-words.ts` has each tool's company,
  privacy policy and a sentence for the page's visitors, and
  `connectedEmailTools` says which a page uses. The screen offers the sentence
  to copy.
- **Tested** with made-up tools (`src/test/email-tool-stand-in.mjs`). In the
  browser tests they're loaded before the app by `e2e/app-stand-in-web.mjs`, so
  there's no setting that could switch them on in a deployed Worker.

**What the tools say about keys.** Mailchimp, Kit, Klaviyo and beehiiv each say
that an app made for other people's accounts should sign in to the tool (OAuth)
and not take their key; Kit doesn't officially support it. Mailchimp's keys made
since 22 June 2026 end after a year. Signing in is the next step for them.

## Summaries

Where `TEAM_SUMMARIES` is on ([DEPLOY.md](DEPLOY.md)), a page's team gets
emails that add up what happened (`src/lib/team-summaries.ts`):

- **Each morning**, what teammates changed in the draft yesterday, by person,
  from `draft_saves`. Nobody hears of their own changes. That table keeps the
  last save of each part, so a part changed again since counts for the later
  day and person.
- **On Mondays**, the page's week, and **on the 1st**, its month: visits
  against the ones before, the links pressed most and good news (a first
  sale, 100, 1,000 or more visits in all, the best week or month so far).
  The owner and admins also read how many sales and answers came. The same
  numbers can go to other apps (`report.weekly`, `report.monthly`).

The sites Worker's five-minute timer writes for `PAGES_A_RUN` pages at a time
from 07:00 UTC, after the night's stats. A page with nothing to say gets
nothing. Each one is marked before it goes, so it's never sent twice, and one
that fails isn't tried again. Each person turns their own off under Settings >
Emails you get about this page. Sales are counted, never added up: Levuche
keeps no amounts ([SELLING.md](SELLING.md)).

## Locked links

A locked link (`locked-link`, #513) puts a link behind a code, an age check
or a warning. An age check and a warning open in the page (`<details>`),
with the link in it. A code is checked here: `readyProps` leaves the `code`
and the `href` behind it out of every page, preview and copy, and the live
page posts what the visitor typed to `?unlock=<block id>#s-<id>`, which
brings them back to the section and not the top of the page
(`src/lib/locked-link.ts`, `sites/src/unlock.ts`).

- **Checks.** The same as a form's send: from this site, a form, to a
  finished locked link with a code on that page of the live version (else
  403, 400, 404). `FORM_LIMITER` takes 5 tries a minute from one visitor to
  one site (its own key, `unlock:`), counted before the code is looked at.
- **Right.** The page goes on to the link with a refresh, as a form's
  `next` does, and shows it for a browser that doesn't follow. Only an
  `https://` or `http://` page can be behind a code.
- **Wrong**, or too many tries: the box again, open, with "wrong code" (422
  or 429). Nothing is kept or counted, and the code is never logged.
- **Reports.** `/staff/reports/<id>` lists the links behind codes
  (`hiddenLinks`), since the page doesn't show them. Showcases leave the
  section out, so a copy never carries someone's code.

## Page states

A section can show or hide once a visitor has done something (C14): a
thank-you after a form, free resources unlocked by an email, next steps
after a booking, with a way back. ui says what a state is and which
sections it shows (`src/system/page-state.ts` in `@levuche/ui`); the app's
part is `src/lib/page-states.ts`.

- **Setting.** Any section's "Show after a visitor action" (`showWhen`, a
  shared look setting): a state name, as `answered`, and "Only once it’s
  on" (`after`, the default) or "Only until it’s on" (`before`). A form
  section's "Then turn on a state" (`setsState`) turns one on once its
  answers are in. A link to `?state=answered` turns one on, and
  `?state=-answered` turns it off ("Change my answers"). Names are cleaned
  to letters, digits and dashes, at most 32 characters.
- **Live page.** A live page runs no script, so the Worker does it. A link
  with `?state=` comes to the Worker, which keeps the visitor's states in
  one cookie (`page_state`, names joined by dots) and answers 303 to the
  same address without `state`: never kept, `noindex`, nothing set for a
  HEAD. Only states the site's pages use are kept (`siteStates`), at most
  8, so a made-up address can't fill the cookie. A form with `setsState`
  sets the same cookie on its 303 or its next page, only when the answers
  were taken. `pageBlocks` leaves out, for visitors, every section whose
  `showWhen` says it doesn't show (`blockShows`).
- **The cookie.** Set only by the visitor's own press or send, and only to
  draw the page they asked for: functional, so it needs no consent. It
  holds names of states, never answers or who the visitor is. `HttpOnly`,
  `SameSite=Lax`, `Secure` on https, kept 180 days, and only on the site's
  own address (its path on the dev host). Stats never read it.
- **Caching.** A request with no `page_state` cookie and no `?state=` is
  answered exactly as before, without loading ui's state rules. A visitor
  with states gets `Cache-Control: private`, `Vary: User-Agent, Cookie` and
  an ETag ending `-s<states>`. The data centre keeps one copy per set of
  states the site uses (`&s=` on the cache key), never shared with a
  visitor without them.
- **Editor.** The editor shows every section, with a line under its name:
  "Shows only once “answered” is on", or a form's "Turns on “answered” once
  sent". Its Preview's "Show as" switch shows the page as a new visitor,
  or with one state or every state on, sees it (`stateViews`), never
  saved. A preview link opens as a new visitor sees the page and then
  follows its state links as the live page does, with a way to start over
  (see Preview links under [Publishing](#publishing)). An old `/draft/`
  link shows the states its own `?state=` names, kept nowhere.

## Tools on a page

An owner or admin can turn on a chat button (Crisp), visit counters (Google
Analytics, Plausible, Microsoft Clarity) and ad pixels (Meta, TikTok,
Pinterest) on Settings > Tools for your page (`/sites/<id>/tools`,
`src/lib/page-tools.ts`). They come with the page's own domain, at no extra
cost.

- **An ID, never code.** `TOOLS` is the one list: what each ID looks like,
  the only addresses its script may use, whether it asks, what it leaves in a
  browser and the words visitors read. Pasted code is read for its ID and
  thrown away. Google Tag Manager isn't on the list and won't be: it lets
  anyone with that account put any code on the page.
- **Where.** On the page's own domain while it's ready and paid, and nowhere
  else: never at a levuche.page address (but for a test link), in a preview, on `/buy`, an order or
  a buyer's account, or in the answer to a form. A change counts from the next
  visit; nothing is published. When the tools can't be read, the page shows
  without them (`byHostname`).
- **How.** The page is drawn and kept with no tool in it. `withTools`
  (`sites/src/page-tools.ts`) adds them to the answer on its way out, so a
  page with none is byte for byte what it was. `toolsPolicyHeader` opens the
  Content Security Policy for Levuche's own script at its one address and the
  tools that are on; never for inline code. The `ETag` and cache key carry
  `toolsTag`.
- **The script** (`sites/src/tools-script.ts`, at `/levuche/tools.js`) is the
  same for every page. It keeps what happens in a form, buyers' addresses and
  codes in the address from the tools. It loads nothing where the browser
  sends Global Privacy Control or Do Not Track.
- **The choice.** Every tool but Plausible and Crisp waits for a yes, in every
  country: one rule needs no guess at where someone is. "No" is as big and as
  near as "Yes". The answer stays in the visitor's browser for six months, by
  tool: one added later is asked about again. After a no, what the tool left
  is cleared and the page opens afresh.
- **Trying them.** Before the page has a domain, or is bought, an owner or
  admin makes a test link on the same screen: `?try-tools=<code>` at the
  page's levuche.page address (`page_tool_tests`, a day, one a page). The
  Worker swaps the code for a cookie at once and shows the draft with the
  tools running and a strip that says how each one is doing
  (`serveToolTest`). Everyone without the link sees the page as before.
  Nothing on a test page is sold, sent, counted, kept or listed, and the
  team's stops reach it. "Leave the test page" clears the cookie.
- **What visitors read.** `/levuche/cookies` ("Cookies and tools", linked in
  the footer's small print) says what each tool gets, keeps and who runs it,
  and has the choice in it. The same text goes under the Privacy policy the
  creator wrote in Levuche, as it's drawn, with the page's
  [email tools](#email-tools) (`withAdded` in `sites/src/serve.ts`): their own
  text and its versions aren't changed. The question is in the six languages visitors' words come
  in; the longer text is in English for now.
- **Crisp** is a link that opens its chat in a new tab: no script and no
  cookie on the page.
- **The team** stops every tool, one tool, or one page's on `/staff/tools`,
  from the next visit on. The owner sees "Stopped by Levuche"; the reason is
  the team's. Nothing here is offered to AI agents.

To add a tool: an entry in `TOOLS`, how it starts in `START` in the script,
and a line in `docs/help/page-tools.md`. `page-tools.test.ts` (both) checks the
ID, the words, and that it loads from an address its policy lets through. Try
it with a real account on dev before it goes live: only that shows what a
company's script asks for today.

## Page stats

Creator pages at levuche.page run no scripts (on its own domain one can have
[tools](#tools-on-a-page), after the visitor's yes) and set no cookies but the three a visitor's own
press asks for (see [Page states](#page-states),
[A buyer's account](#a-buyers-account-381) and
[The buy form](#the-buy-form-kept-for-the-way-back)), so their
visitors need no cookie banner: no Sentry, GA4, Clarity, Crisp or other tag goes on them.
Views and clicks are counted by the sites Worker itself, which sees every
request, in Workers Analytics Engine (#167). What comes next, visit
sources, link clicks, the reader, the Stats tab and the staff view, is
planned in [ANALYTICS.md](ANALYTICS.md) (parent #455).

- **Where.** The `PAGE_STATS` binding in `sites/wrangler.jsonc`: dataset
  `levuche_page_stats` in production, `levuche_page_stats_dev` on the dev
  Worker. Cloudflare makes a dataset on its first write.
- **What counts.** A GET by a person (`isPerson` in `sites/src/stats.ts`:
  `isCountedVisit` says the user agent isn't a search engine's, a link
  preview's, a headless browser's or a script client's like `curl` or
  `python-requests`, and no `Sec-Purpose`, `Purpose`, `X-Purpose` or
  `X-Moz` header says prefetch, prerender or preview) of a live site's page
  or written policy is one `view`, whether the page is drawn, comes from
  the cache, or the browser's copy is still good (304). A short link
  (`/go/<name>`) is one `click`, beside the click count in D1.
- **Opted out (D5).** A request with `Sec-GPC: 1` or `DNT: 1` writes no
  point at all. A short link still sends them on and its D1 total still
  counts them, as before.
- **What doesn't.** HEAD, robots and link previews, prefetches, scripts,
  requests with no user agent, `robots.txt`, `sitemap.xml`, the sharing
  picture, icons, redirects (old handles, moved policies) and every page
  that says a site isn't there, isn't live or has no such page.
- **What a point holds** (`sites/src/stats.ts`, schema v2, #456; the full
  table is in [ANALYTICS.md](ANALYTICS.md) section 4): `index1` the site
  id; `blob1` `view`, `click` or `link`; `blob2` the path; `blob3` the
  country Cloudflare gives; `blob4` `phone`, `tablet` or `desktop`; `blob5`
  the referrer's host only; `blob6` to `blob10` the five `utm_*` tags, read
  in any case and cleaned by `cleanTag` (an email or a long id becomes
  `(id)`); `blob11` the social app whose browser opened the page (`appOf`);
  `blob12` the channel (`channelOf`: Levuche's `?lv=self` or `?lv=qr`
  marker, then a tagged source, the app, the referrer, `direct`); `blob13`
  which ad network's click id was there (`meta`, `google`, `tiktok`,
  `microsoft`), never its value; `blob14` to `blob18` the link (key, block
  type, target host, target path, label) for `link` and `click`; `blob19`
  `get`, `ping` or `redirect`; `blob20` `2`; `double1` the live version;
  `double2` reserved, `0`. Blobs 1 to 5 keep their v1 meaning, so older
  rows still read.
- **Levuche's markers** (`src/lib/visit-marks.ts`): the app's own links to a
  creator's page (the sites list, Home, Publish) add `?lv=self`, so their
  own visits are shown apart; Settings' short-link QR codes encode
  `?lv=qr`, so a scan is told from a typed visit. Copy buttons keep the
  plain address, and the cache key ignores the query, so tags never split
  the cache.
- **Link presses** (#457, `sites/src/pings.ts`). When the Worker draws a
  version it adds `ping="/_c/<version>/<key>"` to every link inside a
  section (`data-grid-block` from ui's `SiteGrid`, `data-page-block` from
  the column frame) or the footer (`data-page-footer` in `CreatorPage`).
  A section's key is `<block id>.<n>`, `n` counting its links from 0; a
  footer link's is `footer.<slot>` (`made_with`, `logo`, `terms`,
  `privacy`, `cookies`, `report` from `levucheLink`'s `utm_campaign`,
  `policy.<path>` for the creator's policies, `link.<n>` for their other
  links). `#` jumps and the open-in-browser bar get none. A table of keys
  (block type, target host and path, label up to 100 characters) is kept
  in the Cache API beside the page, and drawn again on a miss. The browser
  posts `PING` to that address when the link is followed; the Worker writes
  one `link` point only when `Ping-From` is a page of the same site on the
  same host (a handle address, or an own domain that is ready and paid), the
  site is live, the version is published and the key is in
  its table, and the visitor counts (`isCounted`, and their country isn't
  in `STATS_PING_OFF`). Every answer is `204` with `no-store`. The CSP
  gains `connect-src 'self'` for it; there is still no `script-src`.
  Firefox (off by default), Brave and uBlock Origin's default don't send
  pings, so presses undercount by a few percent; short links stay exact.
- **`STATS_PING_OFF`** (D9): a Worker var in `sites/wrangler.jsonc`, empty
  (on everywhere). Set it to country codes, such as `DE,AT`, and visitors
  there get a copy of the page with no pings (cache key `&np=1`, its own
  ETag) and their pings count nothing; views still count.
- **What's never kept.** The visitor's IP, their full user agent, query
  parameters other than the five `utm_*` tags, an ad click id's value, the
  referrer's path or query, and nothing is set or read on the
  visitor's device. The Worker's invocation logs stay off for the same
  reason.
- **Safety.** No binding (local dev, tests) records nothing; a failed write
  is logged and never stops the page. Writes don't block the answer.
- **Limits** (Cloudflare's docs, read 2026-12-02): up to 20 blobs, 20
  doubles and one index (at most 96 bytes) per point, 16 KB of blobs, 250
  points per request; data kept three months, and adaptively sampled, so
  count with `SUM(_sample_interval)`, not `COUNT()`. Workers Paid includes
  10 million points written and 1 million read queries a month (Free:
  100,000 written and 10,000 read a day); Cloudflare says it doesn't bill
  for them yet.
- **Reading** (#460): `src/lib/page-stats.ts` reads Analytics Engine
  through the SQL API (`POST /client/v4/accounts/<account>/analytics_engine/sql`,
  `Authorization: Bearer CF_ANALYTICS_TOKEN`), for one site's last 7, 30 or
  90 days (`readRecent`), today included. Site ids are checked to be ids,
  days to be days, and the dataset name, before any SQL is written; every
  count is `SUM(_sample_interval)` and every query has a lower time bound.
  Answers are kept 5 minutes in the Cache API. No token, a 429 or a 5xx is
  a typed "unavailable", logged, never thrown into a page.
- **Daily totals** (#460): the sites Worker's Cron Trigger (`0 3 * * *`,
  dev and production) runs `runRollup` (`src/lib/page-stats-rollup.ts`):
  yesterday's points by site, kind and dimension into `page_stats_daily`
  in D1 ([DATABASE.md](DATABASE.md)), then deletes rows older than 25
  months. Rows go in 16 to an INSERT and 100 INSERTs to a `db.batch()`
  (a batch counts as one of the Worker's 1,000 D1 queries), so a million
  rows fit one night; a failed rollup is logged and the reminders still
  run. 12 months on the Stats tab come from there (`readStats`), and so
  do the days of a short range when Analytics Engine can't be read. To run
  a missed day again: `runRollup(config, db, { day: 'YYYY-MM-DD' })`, from
  the staff view (#464) while Analytics Engine still has it (3 months).
- **Config.** The secret `CF_ANALYTICS_TOKEN` (Account Analytics Read) on
  `levuche-sites` and `levuche-app`, dev and production, is the owner's to
  add. The account id comes from the `CLOUDFLARE_ACCOUNT_ID` GitHub
  variable at deploy (`--var CF_ACCOUNT_ID`, never written in the repo); if
  it's missing, the reader asks Cloudflare which account the token is for.
  `PAGE_STATS_DATASET` names the dataset (`levuche_page_stats`, or
  `_dev`), on the app too: both `wrangler.jsonc` files set it for dev, and
  a test keeps them the same. Tests stand in for the SQL API with
  `src/test/analytics-engine.mjs`.

## Sharing and search

"How your link looks when shared" in a site's Settings, and "See which
apps people came from" and "Search engines" under More (#7), for admins and
editors (viewers see it with nothing to change). The rules are in
`src/lib/sharing.ts`.

- **Title and description** for search results and shared links. Left
  empty, the profile block's name (or the handle) and tagline are used, and
  the home page's `<title>` is "Name: tagline", cut at a word (`searchTitle`,
  #682); the sharing card's title stays the name.
  Up to 70 and 200 characters, one line each. They're part of the home
  page's draft (`pages.share_title`, `pages.share_description`), so they
  go live with the next publish. Every other page has its own, in its page
  settings in the editor; left empty, its title is "Page | Site name" and its
  description comes from the page itself (below).
- **Sharing picture.** Every live site has one, 1200 × 630, drawn by the
  sites Worker from the home page's profile (photo or initials, name,
  tagline), the site's address and the theme's colours
  (`src/components/share-picture.tsx`, the same element Settings shows
  scaled down). Its address is `<site>/share-<hash>.png`, where the hash
  covers everything it's drawn from, so a change gives a new address and
  apps fetch it again; an old address redirects to the current one. Each
  picture is drawn once per data centre and kept for a year. The drawer is
  the @vercel/og build inside Next.js, copied by `npm run sites:og`
  (`sites/build-og.mjs`), not a package of its own. Uploaded photos are
  WebP, which it can't read, so the Worker asks Cloudflare Images for a
  JPEG; where that's off, the picture shows initials
  ([DEPLOY.md](DEPLOY.md)). The default font covers Latin scripts.
  A page beside Home with no profile of its own has its own picture
  (`pageShareCard`): the same card with the page's name on it, the owner's
  under it and the page's address.
- **Your own sharing picture** (optional). A creator can upload a picture
  (or give an https address) to show in place of the drawn one. The
  Worker serves it at `<site>/share-<hash>.jpg`, cut to 1200 × 630 as a
  JPEG by Cloudflare Images, because uploads are WebP, which some apps
  don't show. If it can't be read, the drawn card is sent instead. The
  hash covers the picture's address, so a new picture gives a new address.
- **Browser bar colour** (optional). A colour code like `#f6f0e6` becomes
  the page's `theme-color`, which some phone browsers paint behind the
  address bar. Settings offers "Use my page colour" from the design.
- **Site icon** (optional). A picture the creator uploads replaces
  Levuche's icon in browser tabs and on home screens. The Worker serves
  it at `<site>/icon-<hash>.png`, cut square to 180 × 180; where it can't
  be cut, the address redirects to the picture itself.
- These three are site-wide and part of the draft (`sites.share_picture`,
  `sites.bar_color`, `sites.site_icon`, migration 0023), so they go live
  with the next publish. Left empty, the page looks exactly as before.
  Agents set them with `set_sharing` ([AGENTS.md](AGENTS.md)).
- **Tag links to other sites** (on for pages made since #459; older pages
  keep their choice, with no data change). Links to other sites get
  `utm_source=levuche&utm_medium=referral&utm_campaign=<handle>&utm_content=<block type>`,
  so the sites they point to can
  see the visit came from the creator's page (visitors' browsers send no
  referrer: links open with `noreferrer`). Links marked paid or affiliate,
  links that already carry a `utm_` part or `ref=`, mail and phone links,
  and Levuche's own addresses stay as they are. Part of the draft
  (`sites.tag_links`), so it goes live with the next publish.
- **Levuche's own links carry campaign tags** (always on, not a
  setting). The footer's Made with Levuche, Levuche Terms, Privacy, Cookie
  policy and Report this page, and the logo, Make it yours and Learn more
  on levuche.page's own screens, add `utm_source=levuche_page`,
  `utm_medium=creator_page`, `utm_campaign` naming the link, and on a
  published site `utm_content` with its handle, so Levuche's analytics
  show which creator pages send people to levuche.com and the app. Nothing
  is stored on the visitor's device. A page that hides its badge (the
  yearly no-badge add-on) shows no Made with Levuche either (#659); the
  other footer links stay.
- **Hide from search engines.** Every page of the live site says
  `noindex` (a meta tag and `X-Robots-Tag`) and the sitemap is gone;
  `robots.txt` still lets crawlers in, so they read the `noindex` and drop
  the page. Not part of the draft: it applies at once, like taking a site
  offline (`sites.hide_from_search`). People with the link can still open
  the page.
- **The site's name in search results.** Google shows a site's name above
  each result, or its bare address when it has no short name to show. Every
  page gives it twice: `og:site_name`, and on Home the `WebSite` in its
  JSON-LD, whose other name is the address (`searchName` in
  `src/lib/sharing.ts`: the name in Home's profile, else Home's title, else
  the handle). It is not the title, which can be a whole line. Google picks
  it up when it next reads Home, which can take weeks.
- **A page with no description** of its own and no tagline is described by
  its first Text section, or the line under its first Heading, or else by
  what's on it: the first section that describes itself, or the names of
  the questions, products and links there (`shareText`). Sections for
  members, or behind a code, are never read for it. A page with no words at
  all, such as a gallery, says its name and the owner's tagline
  (`describedByHome`). All cut at a word.
- **Icons** carry no `noindex`: Google shows a site's icon only when it may
  read it.
- **Google Search Console** (#1620). A creator on any address can prove the
  page is theirs with Google's HTML tag, and see there what people search to
  find it: Settings > More > Your searches on Google, for the owner and
  admins. Only the code in the tag is kept (`sites.search_console_code`,
  `src/lib/search-console.ts`), and Home's head carries it in a tag of our
  own, on levuche.page and on an own domain alike. It applies at once, with
  no publish. A showcase can't have one, and it goes when a page is purged.
- **Who the page is about** (#321), for search engines and AI answers.
  Each live page that may be listed carries JSON-LD in its head
  (`sites/src/structured-data.ts`). Home, and a page with its own profile
  section, is a `ProfilePage` whose `mainEntity` is
  the creator as a `Person` (the name, tagline and photo of the page's
  profile section, or the home page's when it has none, else the handle;
  the site's address; and `sameAs` with the full https links of the page's
  Social icons and Social card sections, each account once, paid links
  left out). Any other page is a `WebPage`, by the creator and part of their
  site, with the way to it from Home (`BreadcrumbList`: "Shop", then
  "Cakes"). The home page also has the `WebSite`. Each finished Map card adds its place, which the page `mentions`
  (#1000): name, address, pin, and the opening hours that read one way only
  (`sites/src/opening-hours.ts`; "9–5" or "By appointment" is left out,
  never guessed). It is a `LocalBusiness` with an address and such hours,
  else a `Place`. The questions and answers on a page are one `FAQPage`
  (`pageQuestions`), and each event with a day and a place, or online with
  a page of its own, is an `Event` (`pageEvents`). A page kept to its link and a site hidden from search (the pages
  that say `noindex`) carry none, nor do policy pages, the preview link or
  any page that isn't live. Every `<`, `>` and `&` in it is written as a
  `\u` escape, so a creator's words can't end the element. Products and
  offers come with selling (#183).

## Showcase pages

A showcase (#565, plan #564) is a page the Levuche team makes for a creator
who hasn't signed up, from what they show in public, to show them before
they claim it. Rules in `src/lib/showcase.ts`, data in
`src/lib/showcase-store.ts` (migrations `0026_showcases.sql` and
`0028_showcase_claims.sql`), removals and restores in
`src/lib/showcase-takedowns.ts` (`0038_showcase_takedowns.sql`), claims in `src/lib/claims.ts`, the team's
screen at `/staff/showcases`.

- **Made by the team only.** On `/staff/showcases` a team member gives
  the creator's handle as the page's address and the creator's Instagram
  account (`@name` or the profile link) and presses **Make it a
  showcase**. If no page has that address, a new one is made in their own
  account with the usual starting sections, named after the address
  (owner, 9 Dec 2026: no trip to Make a page first; `newPageFor` in
  `staff/showcases/actions.ts`, result `made-new`). A page they may
  edit already is used as it is; anyone else's is refused (`mayMakeShowcase`
  in `src/lib/showcase-access.ts`, also for linking a page to a lead), and a
  showcase already is any team member's to work on. Only a page that has never been published can
  be one. A refusal (address taken by a paused or deleted page, bad
  address, Buildbase refusing the new workspace, a published page) shows
  in the form beside what was typed (`[data-make-refused]`), not only in
  the line at the top. It doesn't end (owner, 10 Dec 2026; it used to end
  after 30 days): it stays a showcase until it's claimed, removed or made
  ordinary. `showcase_ends_at` is `FOREVER` (9999-12-31) and
  `showcase_made_at` keeps when it was made (0041).
- **Never public before the claim.** It can't be published (the Publish
  action, `siteStore.publish` in SQL and agents' `publish_site` all
  refuse), its private preview link is turned off and can't come back
  (`setPreview`, agents' `set_preview_link`), so its address on
  levuche.page shows nothing while the handle stays held. The Publish
  screen and the editor's Publish sheet show a showcase note instead of
  buying and Publish (`[data-showcase-publish]`): the team never pays for one, and its share
  link shows the draft as saved, so there is nothing to publish.
- **Share links.** **Make a new link** on its row makes
  `/showcase/<token>` on the app. A link doesn't end (owner, 10 Dec 2026:
  the token is 256 random bits, the page is `noindex` in a header and a meta
  tag, in no sitemap, and loads no analytics or tags, so it needn't; links
  used to end after 24 hours, then 15 days). So a showcase keeps one working
  link: a new one turns the older one off in the same batch
  (`shareShowcase`), and **Turn off links** on the row (`turnOffLinks`,
  `turnOffShowcaseLinks`, `[data-showcase-turn-off]` is its sheet) stops it
  with no new one; the page stays a showcase. The working link stays on
  its row with Copy (`[data-share-link]`, `[data-share-ends="never"]`), so
  the team never has to make one again to send it; when none works the row
  says so (`[data-share-none]`) and offers one. Visits are checked against the
  token's SHA-256 (`showcase_links.token_hash`); since 0039 the token is
  also kept (`showcase_links.token`) so the row and `share_showcase_link`
  can give it again. Anyone on the Levuche team sees every kept link.
  Links made before 0039 have no kept token, so they can't be shown; links
  still working at 0041 got no end. Every link stops at once when the team
  turns it off or makes a new one, or the page is made ordinary, claimed,
  removed, paused or deleted.
- **What a visitor sees.** The draft's home page, with a small amber
  "Preview only" badge floating at the bottom right (the owner asked for it
  small, so it takes little room on a phone). Its details open above it on
  hover, or on a tap or the keyboard without a script (the badge is a
  `<details>` and the panel shows with `group-has-[details[open]]`): "Made
  by Levuche as a preview for @name on Instagram.", "Not run by them, and
  not live…", **Claim this page** and **Remove this page**. Forms, Save
  contact, message buttons and selling sections are left out
  (`leftOutOfShowcase`, plus `isSellingBlock`); the staff row names any the
  draft holds. No policy pages.
- **Its card in a chat (22 Dec 2026).** A share link's preview card is
  made for the creator it was sent to, since Levuche's own card read as an
  ad in a direct message: the title "A page made for @name", the line "A
  page for <the name on their page>, made by Levuche as a preview. Only
  people with this link can see it." and a picture at
  `/showcase/<code>/card.png?v=<hash>`
  (`src/app/showcase/[token]/card.png/route.tsx`, `src/lib/showcase-card.ts`):
  - the page's own sharing picture (C17, Settings or an agent's
    `set_sharing`), cut to 1200 × 630, where it has one, so the team can
    make one for each showcase;
  - else a drawn card (`ShowcaseCardPicture`, owner, 22 Dec 2026: a plain
    template wasn't personal enough): a phone showing their page, with their
    photo (or initials), name, tagline and the first four pictures on it
    (their posts, collection items) or its first buttons, beside "Made for
    @name", the name and "We made you a page. Take a look.", in the page's
    colours.

  It opens with the link's code alone, stops with the link, carries the
  same `noindex` and `no-store` headers, and the hash changes when what it
  shows does (each data centre keeps a drawn card a day under it). WebP
  pictures are made JPEGs with the Images binding first (the drawer leaves
  WebP blank); a picture that can't be read is left out, and where the card
  can't be drawn at all, the address sends on to the photo or Levuche's
  card. Only the showcase's own account and draft are read (sections the
  link leaves out are skipped), never its lead. Still no `og:url`. An
  example (a permanent showcase), a link that doesn't work and the notices
  keep Levuche's own card: "Page preview | Levuche", "A creator page made
  with Levuche." and `public/share/levuche.png` (a copy of
  `brand/social/levuche-og-1200x630.png` in Levuche/design). Until 22 Dec
  2026 every showcase link showed that card (owner, 12 Dec 2026).
  A chat app makes one card per message, most likely from the first web
  address in it (iMessage showed a creator's own site, named before the
  link, in Dec 2026), so outreach puts the showcase link before any other
  address, or on its own line at the end.

- **Permanent showcases (owner, 9 Dec 2026, migration
  `0036_showcase_permanent`).** A showcase kept as an example on
  levuche.com/showcases. The team presses **Make permanent** on its row (or
  an agent calls `make_showcase` with `permanent: true`;
  `setShowcasePermanent`). Its share link may be shown in public, on
  levuche.com/showcases. Its badge says "Example page", its details say "Made by
  Levuche as an example for @name…", and instead of Claim and Remove it
  offers **Make a page like this** (`/new?showcase=<token>&quick=1`): an
  exact copy of its home page, sections, words, look, frame and
  arrangement, with its pictures, clips and fonts copied into the new page
  (also those kept for another site by whoever uploads the example's), and
  its other pages where `SITE_PAGES` is on (#6)
  (`src/lib/showcase-copy.ts`, four pictures at a time), left-out sections
  still out. With `quick=1`
  (#1110, `src/lib/quick-copy.ts`, `quickCopy` in `new/actions.ts`) the copy
  is made at once, signed in or as a guest, named after the example and at
  a generated free address (`<handle>-k3f9`), and opens in the editor
  (`?made=1`, counted as `site_created`); a second visit opens the copy
  that person already made (`sites.copied_from`, `copied_by`, `ownCopyOf`).
  The link keeps the visit's `utm_*` tags and `ref`. Without `quick`, the
  usual Make a page form shows. Nobody can claim or remove a permanent one
  (`claimableShowcase`, `startClaim`, `finishClaim` and `removeShowcase`
  all refuse; a claim post goes back to the page); the owner chose that,
  since the link is public. **Stop being permanent** turns its links off at
  once (they may be on a public page, and links don't end), and it can be
  claimed again; the team makes a new link to send privately. Turning it on
  brings back one that ended before showcases stopped ending.
- **The page made on levuche.com's home page (owner, 28 Dec 2026).** Keep
  this page there opens `/new?quick=1&made=1#made=<text>`: the page the
  visitor typed on, picked and put in order, as JSON in base64url after the
  `#`, so it reaches no server, log or ad tag in an address. The screen moves
  it into the tab's storage as it opens (`src/lib/home-start-keep.ts`, a
  day), so it is still there after signing in or starting as a guest, and the
  quick copy sends it with its form. On a phone the editor then opens on
  the page itself (`initialView`), not on its list of sections. It is the editor's own sections with
  their settings, a design and a computer arrangement, so a new layout or
  kind of page on levuche.com needs nothing here. `src/lib/home-start.ts`
  drops every address but Levuche's own pictures and its sample clip and song
  (on levuche.com, or on the website this app goes with) and the made-up links
  Publish asks an owner to change (`sample-addresses.ts`), and every CSS. Then
  each section goes through `savedProps` and the design through `readDesign`,
  as any save does. An editor look keeps the page width and spacing the home
  page drew it with (`keptSizing`). So the page here is the one they saw, with
  every picture, price and link there to replace. The address is the one the home
  page showed when they typed a name and it's free, else with four letters
  more. The same page again opens Your pages. The website writes it in
  `src/lib/home/hand-off.ts`: release the app first.
- **A permanent showcase at its own address (owner, 9 Dec 2026).** Its
  `<handle>.levuche.page` home answers 200 with its draft, drawn by the
  sites Worker (`findSite` `example`, `drawExample` in `sites/src/serve.ts`),
  kept in the data centre for each state of the draft (the cache key holds
  `draft_changed_at` and `updated_at`, so an edit shows at once) but never by
  a browser, `X-Robots-Tag: noindex`, no tracking, left-out sections
  still out, and the badge reads "Example page · Make one like it", which
  opens `/new?showcase=<handle>&quick=1` (`exampleHref`; `copyableShowcase` takes a
  handle as well as a token). Its other pages answer at their own paths,
  with the menu between them, as they do at its share link (`?page=<path>`,
  inside the frame) (#6); any other path 404s. A
  showcase that isn't permanent, or a removed one, still 404s there. The
  share picture and site icon of a page that isn't live may not serve
  (known, minor). The owner chose permanent ones only.
- **Not showcases yet.** Above the table, the signed-in team member's own
  never-published pages that aren't showcases (`showcaseCandidates`), each
  with **Make it a showcase**, which opens the form with its address
  filled in. A page is in the table only once it's made a showcase.
- **Type to confirm (owner, 9 Dec 2026).** Every action on
  `/staff/showcases` opens a sheet saying what it does, and its button
  shows only once the page's address is typed exactly; the server checks
  it again (`confirm-action.tsx`, `confirmed` in actions.ts).
- **Nothing tracks or leaks.** The share link (like `/draft/<token>`) is a
  private path (`src/lib/private-paths.ts`): no Buildbase provider, so no
  tags, cookie banner, referral or sign-in calls; no New Relic; no WebMCP
  tools. Headers (`next.config.ts`): `X-Robots-Tag: noindex, nofollow,
noarchive, nosnippet, noimageindex`, `Cache-Control: private, no-store`,
  `Referrer-Policy: no-referrer`; the same in meta tags. The title is
  "Page preview", naming nobody, so a link preview in a chat says nothing.
  It isn't in the app's sitemap and the app's robots.txt lets crawlers in
  nowhere but the agent files. Views aren't counted.
- **Claiming (#566, #567).** **Claim this page** posts the token to
  `/api/showcase/claim`, which keeps it in the `lv-claim` cookie (httpOnly,
  path `/claim`, 1 hour), never in an address, and opens `/claim`. After
  signing in the creator sees the page and its steps, with the fee read from
  Buildbase's public add-on list as the intro reads it (`sitePrice`, never
  typed in; with no price it says "the one-time page fee"), and presses **Pay and
  claim**: the app makes them their own workspace (named after the handle),
  records a `showcase_claims` row ('paying') and opens the checkout for the
  one-time page fee on that workspace. Buildbase can't hand a workspace to
  someone else, so the page moves instead: once the add-on is paid,
  `finishClaim` points the site row at their workspace and clears the
  showcase columns in one guarded UPDATE, and every share link ends. All of
  a page's data hangs off its site id, so it all comes along, but for the
  keys to the team's email tools, which are deleted. A paid claim
  is finished on `/claim/done`, on `/claim` and on Your pages, so a creator
  who closes the tab after paying still gets it. They land on Publish with
  "This page is yours now." **One claimer at a time** (owner, 8 Dec 2026:
  no copies for other buyers, since the address is unique and only one
  person runs the account): pressing Pay and claim holds the page for that
  person for `CLAIM_HOLD_MINUTES` (30), renewed each time they press it
  (`showcase_claims.held_until`, migration `0034_showcase_claim_hold.sql`).
  Anyone else sees "Someone else is paying for this page right now" with
  the time it opens up again, and no Pay button; `startClaim` refuses in
  SQL too. A paid claim that still loses (paid after its hold ran out and
  someone else's went through), or one paid after the page came down, is 'lost': the done page says the payment will be
  refunded, and the team refunds it in Buildbase by hand. The team's old,
  empty workspace can be deleted from the Claims list on
  `/staff/showcases`.
- **The team's table.** `/staff/showcases` is one table of every showcase,
  claimed and removed ones too (claims keep the account it was made for,
  migration `0030_showcase_claim_history.sql`), with search, a filter per
  state (Not shared now, Link working, At checkout, Claimed, Needs refund,
  Ended, Paused, Removed) and 20 per page. It's built on the
  app's shared table (`src/components/data-table`).
- **Removing (#569).** **Remove this page** is a link to
  `/showcase/<token>?remove=1`, which asks "Remove this page?" (owner, 9 Dec 2026)
  and says the same link can bring it back; only **Yes, remove
  it** posts to `/api/showcase/remove` with `confirm=yes`, and a post
  without it is sent back to the question. Anyone with a working link may
  remove it, since the person it was made for must be able to say no. The
  page comes down at once (`showcase_removed_at`), its links end, and that
  account can't be made a showcase again while the takedown stands. The
  visitor lands back on the link, which says the page was removed (below); a
  team member lands on `/showcase/removed`, with Undo; an ended link that's
  used to claim sees `/showcase/gone`.
- **The link it was removed from (26 Dec 2026, migration
  `0103_showcase_removed_link`).** It used to answer "Page not found". It
  now says "This page was removed", the account it was made for, its
  levuche.page address and the day it was removed, never the page's photo,
  words or pictures, with **Bring it back** (`[data-removed-showcase]`,
  `RemovedAtLink` in `src/app/showcase/showcase-view.tsx`). That posts to
  `/api/showcase/bring-back` (`bringBackFromLink`): the page is a showcase
  again, not permanent, on that same link, with no end. Anyone holding the
  link may, at any time and with no other proof, as for removing it; the
  page is still only a preview and can be removed again there. Refused for a
  signed-in team member when the team didn't remove it (that's Override),
  and for a lead marked Do not contact; the screen says so in place of the
  button. The takedown keeps the link code's SHA-256
  (`showcase_takedowns.link_hash`), never the code. Any other link (never
  made, turned off, replaced, or whose page is claimed, paused, deleted or
  back) is still "Page not found", and so is one whose page was removed
  before 0103. The page's draft is kept while it's removed, with no end, so
  the screen says so and links to the privacy policy for having it deleted;
  that is done by hand.
- **Who removed it, Undo and restore (owner, 9 Dec 2026, migration
  `0038_showcase_takedowns`).** Each removal is a `showcase_takedowns` row:
  whether a signed-in team member (`isStaff`) pressed it, their user id if
  signed in at all, the time, site and account, and the end date before
  it. A team member's own removal shows **Undo** on `/showcase/removed` for
  10 minutes (`UNDO_MINUTES`), from the browser that pressed it (token in
  the httpOnly `lv-showcase-undo` cookie, only its hash stored), and lands
  on a new share link (`/api/showcase/undo`). Later, anyone on the team
  restores a team member's removal from the removed row on
  `/staff/showcases` (**Restore**, with a reason) or with the agent tool
  `restore_showcase`. A removal by anyone else (signed out, or signed in
  but not on the team, maybe the creator) is refused; only a Levuche admin
  (`isStaffAdmin`: a showcase publisher, so everyone on the team while `SHOWCASE_PUBLISHERS` is unset) may **Override
  removal**, on the screen only, with a written reason of 20+ characters.
  Each brings it back as a showcase, never permanent and with no end, and a
  new link that doesn't end (`src/lib/showcase-takedowns.ts`). Every removal, undo, restore and
  override is in `showcase_takedown_log`, listed under **Removals and
  restores** on `/staff/showcases`. Removals from before 0038 were
  backfilled as not the team's, so they stay protected.
- **The two forms** are plain posts that work without a script. The SDK's
  `refuseCrossSiteAuthPost` takes only JSON, so they use
  `refuseCrossSiteFormPost` (`src/lib/same-origin.ts`): Sec-Fetch-Site must
  be same-origin, or, without it, Origin must be ours. A showcase sends no
  referrer, so its posts carry `Origin: null`.
- **Made ordinary again** (by mistake): the page publishes like any other.
  **Make ordinary** asks first in a sheet (`make-ordinary.tsx`) that says
  the links stop and nobody can claim it; to undo, make it a showcase
  again and send a new link.

## Reports and pauses

Every live site ends with "Report this page", which opens
`/report/<handle>` on the app (sites run no forms of their own). Anyone can
report, signed in or not, choosing spam or a scam, pretending to be someone
else, hate or harassment, adult content, someone else's copyrighted work,
or something else, with optional details. One report per site per visitor
a day and ten a day in all, counted by a daily hash of the visitor's address,
never the address itself. Each report keeps a copy of the live version at
that moment.

The team hears about it two ways. Staff see **Reports (N)** in the app's
header, with the number of open reports, linking to `/staff`. And, once
`BUILDBASE_API_TOKEN` and `REPORT_ALERT_TO` are set ([DEPLOY.md](DEPLOY.md)),
the first report on a site each day emails the team inbox through
Buildbase's transactional email API, at most 20 sites a day
(`report_alerts`, migration 0011). The email names the site, the reason and
the open count, never the visitor's words or anything about them. It's
sent after the visitor's answer, so a failed email loses no report.

`/staff` is the Levuche team's screen, "not found" to anyone whose
Buildbase user id isn't in the `STAFF_USER_IDS` secret and whose
verified email isn't at a domain in `STAFF_EMAIL_DOMAINS`
([DEPLOY.md](DEPLOY.md)). It lists open reports by site, opens the copy
each one was made against, pauses a site with a reason and a note the
creator sees, closes reports to keep a site up, unpauses, and shows the
log. Every pause, unpause, closed report and appeal is logged in
`moderation_log` and never changed.

A paused site's visitors see that it isn't available. Its creator sees why
on the site's Home, and an admin or editor can ask the team to look again,
once per pause. Unpausing gives back the status the site had (live,
offline or not live yet).

Pausing a page that sells also pauses its seller in Buildbase, so it takes
no orders anywhere. Unpausing doesn't lift that: Buildbase lets the app's
key pause a seller and only its console resume one. `/staff` says so after
**Unpause**: in Buildbase, open **Sellers**, find the page's seller and
press **Resume**. Meanwhile the creator's Selling screens stay open, to see
orders and pay buyers back, and say the team paused selling.

## Roles and checks

Four roles: the owner (who made the page, fixed), admin, editor and
viewer. Who may do what is `docs/ROLES.md`; the code's list of every
action and what it needs is `src/lib/permissions.ts` (#433), and nothing
checks a role by name. Buildbase grants each role its permissions in
Workspace configuration (#432), development first, then production:

| Role   | Buildbase grants                                                                                               |
| ------ | -------------------------------------------------------------------------------------------------------------- |
| admin  | everything (Buildbase locks it on), including `app:site:manage`, `app:audience:view` and `app:audience:manage` |
| editor | `app:site:edit`, `app:site:publish`, settings, members, features and usage views                               |
| viewer | settings, members and features views                                                                           |

The owner is an admin with `isOwner`: only they delete the page, bring it
back and connect the account that gets paid. A creator can own up to 5
pages and be on 20, up to 10 people per page, and new accounts start with
none (no workspace is made for them). The default role is viewer.

Every page and server function goes through `src/lib/sites.ts`:

- `listSites()`: the signed-in creator's sites.
- `getSite(workspaceId)`: the site, the creator's role, `isOwner`,
  `can(permission)` and `may(need)`, asked of Buildbase once per request.
  Anyone who isn't a member gets `notFound()`, the same as for a site that
  doesn't exist, so site ids can't be probed.

AI agents go through `siteAccess()` in `src/lib/ops/access.ts`, which
answers the same way. A server function that changes a site must check
itself before it writes, whatever the page showed: `can(SITE_EDIT)` for the
draft (`src/app/(app)/sites/[workspaceId]/edit/actions.ts`),
`can(SITE_PUBLISH)` to publish, roll back or set the preview link,
`can(SITE_MANAGE)` for the address and taking the page down, and `isOwner`
to delete or bring back.

## The page editor

`/sites/<workspace id>/edit` edits one of the site's pages (#20), under the
Page tab: the one `?page=<id>` names, else the one the `?block=` section is
on, else Home. A site with several pages (#22) has them in a strip above the
editor (`edit/page-strip.tsx`), up to 10 with Home (`MAX_PAGES` in
`src/lib/site-pages.ts`): add one of a few kinds, name it, give it an
address, show or hide it in the menu, move, copy and remove it. A new page
starts hidden: its address opens it, no menu lists it and search engines are
told to leave it out. Home stays first, shown and at the site's own address. Any page can be made
Home (`makeHome` in `page-store.ts`): the two swap in one batch, the old Home
gets back the address it was live at or a free one, and it's one line on the
Publish screen (`home` in `draft-changes.ts`), so a discard puts both back.
The site's name still comes from the first page with a profile when Home has
none (`siteName` in `sharing.ts`).
A page can be inside one other (`shop/cakes`, `pagePathError` in
`site-pages.ts`): only its address says so, the menu lists both, and the inner
ones follow when the outer one's address changes. All of it is the draft's until Publish, which sends every page out together
from the publish screen; a removed page can be put back until then. Adding
and copying need `SITE_PAGES`
([DEPLOY.md](DEPLOY.md#several-pages-on-one-site)). On the left, the page's blocks ("sections" on screen) in reading
order, each opening in place with its settings, Up, Down, Duplicate and
Remove (at once, with Undo), and one "Add a section" that opens a sidebar; on
the right, the page as visitors will see it, on a phone, a tablet or a
computer. On a phone, a bar at the bottom switches between the list and the
preview and holds Publish. Publish opens a sheet with what's left to fix,
buying, or the publish form, which posts to the publish screen's
`publishSite`. Admins and editors change it; viewers see the same screen
with nothing to change.

- **Which blocks:** `EDITOR_BLOCKS` in `src/lib/blocks.ts`, the sections
  from @levuche/ui (46 on 18 Dec 2026; count the list rather than trust a
  number here) that draw the same on a live page (no script; checked by
  `src/lib/no-script-sections.test.ts`, which lists the few ui still draws
  with a script, each with its ui issue), in the
  "Add a section" sidebar, grouped and searchable (`src/lib/section-menu.ts`),
  every one free: section packs aren't sold (owner, 27 Dec 2026), and a
  section ui has that Levuche doesn't offer (Reviews) isn't listed and is
  held back at Publish (`not-offered`);
  and `LINK_BLOCKS`, players, calendars, tickets and booking pages, which only
  a pasted link adds.
- **Pasting a link (#12):** a link pasted anywhere in the editor (outside a
  text field), or into "Paste a link" in the Add sheet, adds the block it fits, right
  after the selected block: a video or song plays in a player, a public
  calendar or an event page shows as itself, a social profile becomes a
  card or a link, a booking service's page (Calendly, Cal.com and the like,
  `isBookingPage`) a booking page first, and any other page a link, a link
  card, map or QR code. A short Share link (spotify.link, on.soundcloud.com,
  vm.tiktok.com, link.deezer.com) is opened on the server first, following
  its redirects with the same checks as a link card's page, and adds the
  player for the full link it leads to (`src/lib/share-links.ts`, POST
  `/api/sites/[workspaceId]/share-link`, #249); one that can't be opened adds
  nothing and says how to get the full link.
- **Each section's own link rule (#249):** `src/lib/section-links.ts` runs
  ui's own parsers on the link a section was given (a YouTube section's
  video, a player's link, a calendar's, tickets' or booking page's https
  address, a Message card's number, username or email for its channel).
  The editor says what's wrong under the box once it's left ("That's a
  YouTube channel, not a video. For a channel, use a Social card."),
  Publish lists it under "Needs a fix" (`blockProblems`), and an agent's
  change is refused with the same words (`settingsProblems`). A link card reads the page's title, description, preview
  picture and icon on the server (#5, `src/lib/link-details.ts`) and keeps
  copies of the pictures, so the live page loads nothing from that site.
  **Read the page again** in the card's settings reads it afresh.
  When more than one fits, a menu asks which. `linkChoices` in
  `src/lib/paste-link.ts` picks them with @levuche/ui's own link checks
  and parsers only. The editor has no undo of its own yet, so the "Added …"
  note has an Undo button (and Ctrl+Z) that takes the block off again; a
  removed section's "Removed …" note puts it back the same way. The whole
  draft goes back to the live version with Discard changes on Publish
  ([Publishing](#publishing), #1061).
- **The settings panel** is drawn from each block's settings in the
  @levuche/ui registry (`blockPanel`, drawn by
  `src/components/settings-fields.tsx`), plus a few of the shared look
  fields under "Style". A new prop in ui shows up in the panel by itself.
- **Saving:** each change saves the block's settings as the draft once
  typing stops (`saveBlock`), and the status line says "Saving…", "Saved" or what went wrong. Only the fields the panel has are
  kept (`savedProps`), up to 20,000 characters a block and 60 blocks a page.
- **What shows:** `readyProps` checks every value as the page is drawn: a
  link must be safe, a picture an https address or one uploaded here (see
  Pictures),
  and list items still being filled in are left out. A block whose needed
  fields are empty is left off the page; the editor shows "Add … to show
  this block." in its place. `pageBlocks` in `src/components/page-blocks.tsx`
  turns saved blocks into the grid's blocks for the editor and, later, the
  live page.
- **Layout** follows the page's frame. In the `beside` frame the creator
  can arrange the sections on each screen in the editor (#9, **Arrange**,
  `edit/arrange-board.tsx`), saved per screen in `layouts` with the draft;
  a screen with no arrangement uses the grid's own (`besideLayouts`). A
  section added below another (Add, a pasted link, Duplicate) goes right
  under it on each arranged screen, and that arrangement is saved too
  (`placeAdded`); one added at the end goes at the bottom (`fitLayout`).

Nothing reaches visitors until the site is published (see Publishing).

## Policies

In Settings, "Your policies" has a card for each of Privacy policy, Terms,
Refund policy and Legal notice, then "Other pages" (#10; the old
`/policies` and `/policies/new` addresses redirect there). On each card the
creator either links one they already have ("Use my link") or writes one in
Levuche ("Write one here", which opens its editor; the tables are in
[DATABASE](DATABASE.md)). "Add another page" does the same for any other
page, with its own title: a linked one is kept in `sites.legal.custom`
(`customLinks`, up to 10), a written one is a policy of kind `other`. A link
is a full `https://` link that @levuche/ui's `isSafeHref` also passes
(`checkLegalHref` in `src/lib/legal.ts`). One server action,
`policyChoice` (`policies/policy-actions.ts`), takes `slot` and `intent`
(link, remove or write), checks `SITE_EDIT` on every call, and changes the
links with `changeLegal` (`src/lib/db.ts`), which compares and sets the
`legal` JSON so two tabs never undo each other. Viewers see the cards with
nothing to change.

The page's foot lists the four kinds in that order (written shown one, else
link), then written other pages, then linked other pages
(`footerPolicyLinks`).

**The site's own footer (C13).** Settings' "Footer" row adds, above the
policy links, a row of small links (other pages, a handle, an email; up to
eight), a copyright line (`{year}` becomes this year) and credits ("Photos
by Ana"), spread across or in the middle. Every part is optional, and a
site with none draws its foot exactly as before. It is kept in
`sites.legal.footer` (`src/lib/footer.ts`: `readFooter`, `withFooter`,
`checkFooter`, `footerProps`), so it is saved with the draft, goes live
with the next publish and reaches every page `SiteFooter` draws: home,
other pages and policy pages, live and on a private link. The fields come
from @levuche/ui (`FOOTER_SETTINGS`, `FOOTER_LAYOUT_SETTING`) and the page
cleans what it draws with `cleanFooter`; `saveFooter`
(`footer-actions.ts`) checks `SITE_EDIT` and saves with `changeLegal`. A
small link to a page of the site's own ("/guides") starts at the page's
base, as the policy links do. Agents read it in `list_policies` and set it
with `set_footer`. It isn't drawn inside the editor's page canvas.

- **Written policies on levuche.page.** Each policy a live page version
  pins (`version_policies`, read with `pinnedPolicies` in
  `src/lib/policy-pins.ts`) has its own page at
  `<handle>.levuche.page/<slug>`, in the page's look: its title,
  description, "Last updated" and text (ui's `PolicyPage`, drawn by
  `src/components/policy-view.tsx`), with "Back to {name}" and the page's
  foot. A page address wins over a policy address. It follows the page's
  search setting, joins the sitemap, and goes when the page is paused,
  offline or deleted. A policy whose address changed keeps its old
  addresses, which send visitors on with a 301 (`movedPolicy`). Rolling
  back brings back the policies that version pinned.
- **On the private preview link.** `/draft/<token>/<slug>` shows each
  policy's newest version, its draft where it has one (`newestPolicies`),
  marked as a draft.

- **Kept with the draft.** The links are `sites.legal`
  (`0007_legal_links.sql`). Saving marks the draft as changed, and a publish
  copies them into the version's snapshot, so visitors see them with the
  next publish, like any other change.
- **The foot of every page** (`src/components/site-footer.tsx`, ui's
  `CreatorFooter`, links from `footerPolicyLinks`): the written policies
  the page shows first, in their order, then the creator's links for the
  kinds no written policy covers, in the order Privacy policy, Terms,
  Refund policy, Legal notice; then, in small print beside
  "Made with Levuche", Levuche's Terms, Privacy and Cookie policy on
  the environment's website (`levucheLegal`), which a creator can't take
  off, and, on
  the live page, "Report this page". The private preview link shows the
  same foot with the draft's links and every policy's newest version; a
  version published before policies came shows Levuche's links only.
- **Beside forms and at checkout.** `FormPrivacyNote` (the Privacy policy,
  "How your details are used") goes under each form section, contact form
  and newsletter sign-up: `pageBlocks` and `pageOverlaySheets` take
  `privacy` (`privacyPolicyLink`: the written one at its address on the
  page, else the creator's link) on the live page and the private preview
  link, and draw nothing without one. `CheckoutTermsNote` (the Terms and
  Refund policy, just above the buy button) is in the same file,
  `src/components/legal-note.tsx`.
- **A reminder, not a block.** When a page has a block that sells or
  collects visitors' details (from ui's registry: `detailsKind` in
  `src/lib/blocks.ts`) and no Privacy policy link, the editor and the
  Publish screen say so and link to the policies, and `publish_site` gives
  agents the same as `privacy_reminder`. Publishing still works. A block
  sells only when it's linked to a real product (`sellsProduct`): a
  booking or membership card with a typed price and a link elsewhere takes
  no payment here, so it brings no reminder.
- **What may be hard to read or use (#734).** `src/lib/accessibility.ts`
  lists, from ui's `pictureDescriptionIssues`, `sectionContrastIssues` and
  `customStyleWarnings`: pictures with no description and no words beside
  them, a section's own colours too faint to read, and custom style that
  hides the focus outline. `AccessibilityList` shows it folded in the
  editor, its Publish sheet and the Publish screen, and each line opens its
  setting (`/edit?block=<id>&setting=<path>`, or `?tab=design&setting=customCss`).
  It never holds back a publish. `check_design` gives agents the same.
- **The page check (#1650).** `src/lib/page-check.ts` puts what a page still
  misses in one list on Home, for those who may edit it: search engines let
  in, a name and a line that says what the creator does, a description for
  every page, their own social accounts, a way to reach them, the list above,
  a Privacy policy when the page needs one, three questions answered and,
  for a site with several pages, one to read. It ticks itself from the draft
  and stores nothing. It only warns, visitors never see it (a badge would
  read as Levuche vouching for the creator), and its words never promise a
  place on Google. Selling keeps its own list.

## Pictures

A picture field has an "Upload" button beside its address (#24). The
picture goes in two steps, so the bytes never pass through a server
action:

1. **In the browser** (`src/lib/shrink-picture.ts`), it is turned the right
   way up, shrunk to the size the field shows it (640 pixels on its longest
   side for a profile picture, 2,000 for others) and drawn afresh as WebP,
   which leaves camera and location data behind.
2. **The editor asks for an upload address** (`startPictureUpload`), which
   checks the type (JPEG, PNG or WebP), the size (5 MB at most) and the
   site's room (100 MB), and answers `/api/uploads/<token>`. The address
   works once, for 10 minutes; only its hash is kept.
3. **The browser sends the picture there** (`src/app/api/uploads/[token]`).
   The server reads the type and size from the bytes themselves
   (`src/lib/pictures.ts`), refuses anything over 4,096 pixels a side,
   takes out Exif, XMP, IPTC and text data again, and keeps the picture in
   R2 under `files/<id>`, with a row in `files`.

Pictures are shown at `<app address>/files/<id>`, kept by browsers for a
year (the address never changes), sent with `Content-Security-Policy:
sandbox` and `Content-Disposition: inline`, so a file can never run as a
page. A small Worker of its own answers that address near the visitor
([DEPLOY.md](DEPLOY.md), "Pictures near the visitor"). Creator sites show
them from there too; on dev that address is behind
Cloudflare Access, which is fine for the team.

Free catalogue fonts (#1134) don't come from the app at all: they load from
`https://fonts.levuche.page` (`CATALOGUE_FONT_ORIGIN` in
`src/lib/font-origin.ts`), the `levuche-fonts` R2 bucket on its own domain,
so no request starts the app or this Worker (#1137). Their names carry their
content hash and they are cached for a year; the bucket lets any site read
them, since pages live on levuche.page and on creators' own domains. Every
creator page's `font-src` names that origin beside the app's, and so does
the app's own CSP for the editor. Dev and production share it. How the
files are made and uploaded: [FONTS.md](FONTS.md).

On a creator page each uploaded picture drawn as an `<img>` gets its own
`width` and `height` (from its `files` row), so its space is kept while it
loads, and a `srcset` of smaller copies at 400 and 800 px wide, only
those well under its own width (`src/lib/picture-sizes.ts`). `sizes` is the
width the picture is drawn at: the width the block gives it, or else its share
of the page, worked out from the grid cell's `--grid-p/t/d-col` spans and the
item list's `--items-phone/tablet/computer` counts, inside the 576 px column
on a column page or the theme's `--site-page-width` (1152 px by default)
beside. The first picture drawn wider than 200 px loads at once with
`fetchpriority="high"`, so an avatar or icon doesn't take its place. This is done to the drawn HTML by `withPictureSizes`
(`sites/src/pictures.ts`), with one D1 query per drawn version; background
pictures (CSS) and an `<img>` a block already gave a `srcset` are left as
they are. The copies come from the picture route (`?w=`, docs/DEPLOY.md).

Pictures nothing uses are removed after each upload and each publish
(`sweepFiles` in `src/lib/files.ts`), once the creator has their answer, so
nobody waits for it: one stays while the draft on any
page, any published version or the theme names it, and for its first hour
in any case, so a picture being chosen isn't lost. Storage counts kept
pictures and uploads still on their way.

## Live sections

Latest videos, Latest posts, Podcast episodes, Repository, Repositories,
Package stats, Contributions and Live status (#253) show what another site
publishes. The app reads it on the server, never a visitor's browser:
`src/lib/live-read.ts`, from a YouTube channel's feed, a blog's or a
podcast's, GitHub's public API, npm's and Twitch's. Videos come only from
YouTube, and live or offline only from Twitch: YouTube tells it only to an
app with a Google key, under terms the Privacy policy would have to name.
Pictures are copied into the site's own (`keepPicture`).

- **In the draft.** The section's button and a pasted link read it through
  `POST /api/sites/<id>/read-section` (`src/lib/section-read.ts`) and keep
  it on the section as `data` and `updatedAt`, which only the app writes.
  `data.of` is what the link named, so a changed link shows nothing until
  it's read again (`src/lib/live-sections.ts`).
- **On a live page.** A version never changes, so the sites Worker reads
  each source again itself (`src/lib/live-refresh.ts`, Cron Trigger
  `*/15 * * * *`) and keeps it in `live_reads`: videos, posts and episodes
  every 3 hours, GitHub and npm every 12. When a page is drawn,
  `withLiveReads` shows whichever is newer, the version's own read or that
  one. The newest `changed_at` is in the page's cache key and ETag, so a
  page is drawn again only when what it shows changed.
- **Live status** (`src/lib/twitch.ts`) is asked on every run, up to 200
  channels in two questions (`STATUS_LIMIT`), apart from the 25 others, so a
  page follows its channel within about 15 minutes. "Live" is believed for
  45 minutes (`LIVE_FOR_MS`) and dropped after two checks that got nothing,
  so no page says it hours after a stream ended. The viewers aren't kept: a
  number from minutes ago would mislead. The page links to the channel and
  plays nothing itself, so Twitch sets no cookies.
- **A run.** Notes the live sections of pages published in the last day,
  then reads the 25 longest due (`RUN_LIMIT`), four at a time. A read that
  gets nothing leaves the page as it was and doubles its wait, to two days
  at most; so does a feed that stops partway, unless all a section keeps had
  come. When YouTube, GitHub or npm says we've asked too often (429, or
  GitHub's 403 with no reads left), the rest of the run leaves that service
  alone and its sections wait an hour (`LIMIT_WAIT_HOURS`), which isn't
  counted as their miss. A section that left the live page is forgotten; one whose link
  changed starts again. Pictures no page shows any more go with
  `sweepFiles`, which counts `live_reads` as in use.
- **Settings.** The secret `GITHUB_TOKEN` on the sites Worker too
  ([DEPLOY.md](DEPLOY.md)). Without it GitHub's sections are still tried,
  but for Contributions, which GitHub answers only with a key (GraphQL): a
  live page then keeps what it was published with. Twitch's
  `TWITCH_CLIENT_ID` and `TWITCH_CLIENT_SECRET` on both Workers: without
  them on the app, Live status isn't offered (`src/lib/section-keys.ts`).
- **Log.** `Live sections`, only when there was something to do, with how
  many were noted, updated, the same, missed, limited, gone or failed.

## Link-card refresh

A link card's title, line, picture and icon come from its page when its
link is pasted, or with Read the page again (#5). The sites Worker reads
each link card's page again about once a week, on its own Cron Trigger
(`30 3 * * *`, dev and production, `src/lib/link-card-refresh.ts`), and
brings the card **in the draft** up to date; the live page changes only
when someone publishes (owner, 15 Dec 2026). Nobody is told: the section
shows among the draft's changes on Publish.

- **What changes.** Only a field that still holds what came from the
  page. `link_card_reads` keeps, per card and field, what the page last
  gave and what the card held from it. A title or line the creator typed,
  a picture they picked and a field they cleared stay theirs. On a card's
  first read a title or line counts as the page's when it is the page's
  word for word, and a picture or icon when its bytes match the page's
  picture (read back from R2). A new picture drops the old one's
  description unless the page gives one.
- **When.** At most 100 cards a night (`NIGHTLY_LIMIT`), never read first
  and then the longest waiting, so each comes round about once a week
  (`REFRESH_DAYS`). Not a section saved in the last two hours, nor one on a
  deleted or paused page or a page set to go at the next publish. A page
  that can't be read counts a miss and waits its week; a link the server
  may not read (`canFetchLink`) is noted and left.
- **Saving.** The same `updated_at` check as every save: if anyone saves
  the section while its page is read, theirs stays. A save is noted in
  `draft_saves` with `via` 'refresh', so a refused save says
  "Levuche’s link-card refresh changed this section…". New pictures are
  kept like any other (`keepPicture`, same limits, `uploaded_by`
  'levuche'); replaced ones go with `sweepFiles`. The Worker's `FILES`
  binding is the app's picture bucket, used for nothing else.
- **Log.** One line a night, `Link-card refresh`, with how many were read,
  updated, the same, unread, without a link, or saved meanwhile.

## The switcher and settings

`SiteSwitcher` (`src/components/site-switcher.tsx`) is Buildbase's
workspace switcher in the header. Buildbase's current workspace follows the
page, so the switcher marks the open site and Buildbase's settings open for
it; picking another site opens its page. `SiteSettingButton` opens
Buildbase's screens for the site's name and picture, its teammates and
payment, from the site's Settings.

When something changes in those screens (a rename, a teammate, a role), the
provider re-renders the server's pages (`handleEvent` in
`src/components/buildbase-provider.tsx`). Buildbase's danger zone is hidden:
taking a site offline and deleting it come with #26, which also frees its
handle.

## Tests

`e2e/sites.spec.ts` makes sites against the stand-in Buildbase server
(`e2e/mock-buildbase.mjs`, where any session starting `e2e-` is a creator of
its own) and a local D1 database: a first site, a taken handle, a site
outside the creator's workspaces, a viewer, and the switcher.
`e2e/editor.spec.ts` fills in a link and sees it saved, adds, moves and
removes blocks, and checks a viewer can't change anything.
`e2e/publish.spec.ts` lists what needs a fix, publishes, rolls back,
turns the preview link on and off, and checks a viewer can't publish.
`e2e/policies.spec.ts` saves policy links (and refuses one that isn't
https), checks the foot of the preview lists the creator's links before
Levuche's, and checks a viewer can't change them; `src/lib/legal.test.ts`
covers the link checks, the order and the reminder.

The sites Worker runs in the end-to-end tests too (#185): Playwright starts
it with `wrangler dev` on port 3102, on the app's local D1, taking the
handle from the path (`localhost:3102/<handle>`). `e2e/sites-worker.spec.ts`
publishes a page and reads it back from there; `e2e/buy.spec.ts` checks
out from a live page through the stand-in Buildbase in Chromium, Firefox
and WebKit. The stand-in's selling routes and helpers are in
`e2e/stand-in-selling.mjs`, and `src/lib/selling/stand-in.test.ts` checks
each of their answers against Buildbase's published API contract
(`src/lib/selling/contract.ts`), and against recorded dev answers in
`src/lib/selling/fixtures/` once there are some.
