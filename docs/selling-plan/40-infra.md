# 40 Infrastructure: everything outside the code, and how to change it safely

Phase numbers, words and decisions (M1 to M100, O1 to O11) are those of [00-master.md](00-master.md), which wins. Table contents are in [31-data.md](31-data.md), calls in [30-api.md](30-api.md), screens in [10-screens-buyer.md](10-screens-buyer.md), look in [20-design.md](20-design.md), words in [50-messages.md](50-messages.md), tests in [60-tests.md](60-tests.md), packages in [70-work.md](70-work.md). This file owns: Workers, domains, databases, buckets, crons, GitHub, console settings, secrets, alerts, steps and runbooks.

State read on Dec 25, 2026. **LIVE** = read from the live service that day. A path:line = read in code. **DOCS** = the vendor's own docs. **INFERRED** = not seen. Nothing here is built or changed yet.

Who: **A** = agent, by pull request. **O** = the owner, in a dashboard or terminal, or by merging to `main`. An agent never does an O step.

**Safety rules for every step**
1. Dev first, then the check, then production.
2. A database, column, table or key is added before the code that uses it, and removed one release after the code that used it.
3. BuildBase first, then SDK, then `ui`, then app to dev, then app to main. BuildBase refuses unknown fields, so a Levuche change that sends a new one waits until BuildBase is live.
4. A new webhook event is ticked only after the code that takes it is live in that environment, and after migrations 0097 and 0099 are applied there (4, 31-data 5.2 step 0.5). 50 failed deliveries in a row, over an hour, switch the endpoint off (os/docs/content/webhooks/overview.mdx, "Limits").
5. New features arrive switched off. The release that brings code and the release that turns it on are two releases.
6. This repository (`Levuche/app`) is public, and so are its issues, its Actions logs and `website` and `ui`. No secret, address of a person, price of an add-on, count of orders or buyers, hole, or note about an incident goes into a file, issue, log or pull request there. Those go to the private repository `Levuche/ops` (M88, 8.1). Public already, and harmless without a key: D1's database ids (in `wrangler.jsonc`), the organization's id and the sign-in clients' ids (in the app's browser code). They may show in a log or stand in a wrangler file; still don't copy them into issues or this document.
7. No name below levuche.com may answer from a host that isn't ours or BuildBase's while a creator's sign-in cookie goes to the whole domain (M73, 2.7).

Contents: 1 Map · 2 Domains and DNS · 3 The `levuche-buyer` Worker · 4 The selling tables, and their own database at 3 GB · 5 Text archive and service files · 6 BuildBase console · 7 Stripe and PayPal · 8 GitHub · 9 Secrets · 10 Monitoring and budgets · 11 Checklists by phase · 12 Runbooks · 13 Risks

---

## 1. The map

### 1.1 The whole, after phase 2

```mermaid
flowchart LR
  buyer((Buyer, fan)) --> STORE["Creator's address<br/>name.levuche.page or own domain"]
  buyer -- "link in a receipt" --> DOOR["levuche.com/order<br/>the door, sends on (M91)"]
  DOOR --> NEUT["levuche.page/order"]
  buyer --> BS["buyer.levuche.com"]
  seller((Seller)) --> APP["app.levuche.com"]

  STORE --> SITES[levuche-sites]
  NEUT --> SITES
  BS --> BUY["levuche-buyer (new, phase 2)<br/>no database, no files, no org key"]
  APP --> LAPP[levuche-app]
  APP -- "/files/*" --> PIC[levuche-pictures]

  BUY -- "STORES, NEWS, STORE_SESSIONS, FAN_TERMS" --> SITES
  SITES -- DEV_SITES --> SDEV[levuche-sites-dev]

  LAPP --> DB[(D1 levuche-app)]
  SITES --> DB
  PIC --> DB
  LAPP --> R2[("R2 levuche-files")]
  SITES --> R2
  PIC --> R2
  SITES -- "nightly copy" --> ARC[("R2 levuche-archive<br/>new, phase 0")]
  LAPP -- "terms text" --> ARC

  LAPP -- org key --> BB[BuildBase]
  SITES -- "org key + buy key" --> BB
  BUY -- "person's session only" --> BB
  BB -- "signed webhook" --> LAPP
  BB --> STRIPE[Stripe]
  BB --> PAYPAL[PayPal payouts]
  BB --> MAIL["Mailgun, mail.levuche.com"]
  GH[GitHub Actions] -- deploys --> LAPP & SITES & BUY & PIC
  GH -- "nightly export" --> BAK[("R2 levuche-backups")]
```

### 1.2 Every Worker

| Worker (production / dev) | Address | Config | Bindings, by name | Crons (UTC) | Runs | Change |
|---|---|---|---|---|---|---|
| `levuche-app` / `levuche-app-dev` | `app.levuche.com` / `app-dev.levuche.com` | app/wrangler.jsonc | ASSETS, DB, FILES, PUBLIC_FONTS, FONT_QUEUE, IMAGES, AUTH_LIMITER, LINK_LIMITER, AGENT_LIMITER, AGENT_USER_LIMITER, SAVE_LIMITER | none | aws:us-east-1 | 0: + ARCHIVE, issues on |
| `levuche-sites` / `levuche-sites-dev` | routes `levuche.page/*`, `*.levuche.page/*`, `*/*` / `sites-dev.levuche.com` | app/sites/wrangler.jsonc | DB, FILES, PAGE_STATS, DEV_SITES (production only), FORM_LIMITER, BUY_LIMITER, DOWNLOAD_LIMITER, CLAIM_LIMITER, ACCESS_LIMITER | 03:00, 03:30, every 5 min, every 15 min | near the visitor | 0: + ARCHIVE, issues on, cron 04:00. 1: cron :25. 2: entry points `StoreDirectory`, `BuyerNews`, `StoreSessions`, `FanTerms`. 3: 2 limiters. 4: `StoreDoor` |
| `levuche-pictures` / `-dev` | `app.levuche.com/files/*` / `app-dev…/files/*` | app/pictures/wrangler.jsonc | DB, FILES, IMAGES | none | near the visitor | 0: issues on |
| **`levuche-buyer` / `levuche-buyer-dev`** | **`buyer.levuche.com` / `buyer-dev.levuche.com`** | **app/buyer/wrangler.jsonc (new)** | **STORES, NEWS, STORE_SESSIONS, FAN_TERMS, SIGNIN_LIMITER, PAGE_LIMITER, CHANGE_LIMITER, FILE_LIMITER** | none | near the visitor | **2: new** |
| `levuche-font-checker` / `-dev` | queue only | app/fonts-checker/wrangler.jsonc | DB, FILES, PUBLIC_FONTS, FONT_CHECKER | none | | 0: issues on, then deployed by hand with the workflow "Font checker" (font-checker.yml): deploy.yml leaves this Worker out |
| `levuche-com` / `-dev` | `levuche.com` / `dev.levuche.com` | website/wrangler.jsonc | ASSETS, 3 limiters, CF_VERSION_METADATA | none | smart | 0: issues on, **no invocation logs, query strings left out, `ORDER_PAGE`: the order door (30-api C63)** |
| `levuche-storybook` | `storybook.levuche.com` | ui/wrangler.jsonc | none | none | | none |

Compatibility date `2026-11-01` everywhere. Flags: `nodejs_compat` (app also `global_fetch_strictly_public`). `workers.dev` is off for all. No CPU limits.

### 1.3 Rate limiter numbers

They are per Cloudflare account, so a number must never repeat. In use: production 47101 to 47112 and 47121, dev 47201 to 47212 and 47221 (LIVE).

| Name | Worker | Production | Dev | Limit | Key | Phase |
|---|---|---|---|---|---|---|
| SIGNIN_LIMITER | buyer | 47131 | 47231 | 20 a minute | visitor (`addressBucket`) | 2 |
| PAGE_LIMITER | buyer | 47132 | 47232 | 120 a minute | visitor (`addressBucket`) | 2 |
| CHANGE_LIMITER | buyer | 47133 | 47233 | 30 a minute | hash of the session | 2 |
| FILE_LIMITER (`/open/<id>`) | buyer | 47134 | 47234 | 20 a minute | hash of the session | 2 |
| REQUEST_LIMITER | sites | 47135 | 47235 | 10 a minute | visitor (`addressBucket`) + order id | 3 |
| MESSAGE_LIMITER | sites | 47136 | 47236 | 10 a minute | visitor (`addressBucket`) + order id | 3 |

**A visitor is `addressBucket(CF-Connecting-IP)`** in every new limiter: an IPv4 address whole, an IPv6 one cut to its first 56 bits, because one line holds endless addresses. One helper, `app/src/lib/address-bucket.ts`, the same as BuildBase's (os/packages/server-core/src/utils/tracking-ip.ts:59).

Next free: 47137 and 47237. Cloudflare counts these per location and not exactly, so they slow abuse and are never the only guard. BuildBase's own limits are the hard ones.

**Who BuildBase counts** (M71, M72), once the plan is built:

| Call | Counted by | How |
|---|---|---|
| Checkout, and everything a guest does on an order page | visitor and order, or visitor and seller | the sites Worker calls `SRV/guest/…` with the organization's key and gives the visitor's address in `x-buyer-ip` (30-api C37, C38). BuildBase believes that header only there |
| Buyer site: `/auth/request`, `/auth/token`, `/session/reverify` | nothing that refuses for the whole client; tries per code, and the person's session. Never the Worker's address | BuildBase, phase 2 (I2-02). **The numbers and the reasons stand once, in 30-api C37, "The buyer Worker".** The Worker has no organization key, so it passes no visitor's address; `SIGNIN_LIMITER` above is the guard per visitor |
| No limit over the whole app refuses a sale | | the app-wide number only raises an alert (10.2) |

### 1.4 Data stores

| Store | Production | Dev | Holds | Bound to | Backup | Phase |
|---|---|---|---|---|---|---|
| D1 | `levuche-app` | `levuche-app-dev` | sites, pages, versions, presses, consents of sellers, **and the selling tables** (M93, section 4) | app, sites, pictures, font checker | nightly, 30 days Time Travel | today |
| R2 | `levuche-files` | `levuche-files-dev` | pictures, delivered work under `service-files/`, terms text under `legal/` | app, sites, pictures, font checker | see section 5 | today |
| **R2** | **`levuche-archive`** | **`levuche-archive-dev`** | second copy of `legal/` and `service-files/`, sellers' policies an order was made under, erasure list, notes of the nightly runs | app, sites | it is the backup | **0** |
| R2 | `levuche-backups` (both environments) | same | database exports, locked and kept 90 days | none, GitHub only | none | today |
| R2 | `levuche-fonts` | same | public fonts | app, font checker | rebuilt from the repository | today |
| Analytics Engine | `levuche_page_stats` | `levuche_page_stats_dev` | visits | sites | totals go to D1 nightly | today |
| Queue | `levuche-font-checks` | `levuche-font-checks-dev` | font uploads | app, font checker | none | today |
| KV | none | none | | | | never for sessions: it can answer with an old value |

### 1.5 Crons, all in UTC

| When | Where | Does | Phase |
|---|---|---|---|
| 03:00 | sites | stats, domain reminders, service orders, old buyer sign-ins, old answers (app/sites/src/worker.ts, `nightly`) | today |
| 03:30 | sites | link cards | today |
| **04:00** | sites | **`ARCHIVE_CRON`: copies `service-files/` and `legal/`, checks the day's terms hashes** (5.3) | **0** |
| every 5 min | sites | emails from sellers to buyers; from phase 1 also "this site is closing" (B-50), from phase 2 also people signed out everywhere (30-api C58) | today |
| every 15 min | sites | live sections | today |
| **hourly at :25** | sites | **`SELLING_CATCH_UP_CRON`: reads orders BuildBase changed since the last run and fills missing notices and service work**. It goes on from its saved place in `job_state` (30-api C51); every night it reads the full 26 hours once | **1** |
| hourly :17 | BuildBase | Stripe catch-up; from phase 1 also closing sites and late parcels; from phase 3 also request clocks. Its other jobs: 30-api 7 | 1, 3 |
| 05:47 | BuildBase | fans' money: what is owed against what is kept (7.2, L-09) | 2 |
| 06:17 | BuildBase | fans' payouts | today |
| 21:30 | GitHub, app repo | database backup | today |
| 02:30 | GitHub, app repo | nightly browser checks | today |
| Sundays 22:30 | GitHub, app repo | **database sizes** (4.6) | **0** |

Cloudflare allows 1,000 cron triggers per account on Workers Paid (DOCS, Workers limits). A new cron gets its own constant and its own branch in `scheduled()`; the last `else` is `nightly`, so a forgotten branch would run the nightly job twice. A test asserts that each cron in the wrangler file has a branch.

### 1.6 Service bindings

| From | Name | To | Entry point | Why | Phase |
|---|---|---|---|---|---|
| levuche-sites | DEV_SITES | levuche-sites-dev | default | own domains connected on dev | today |
| levuche-buyer(-dev) | STORES | levuche-sites(-dev) | `StoreDirectory` | site's address, picture and state, without giving the buyer Worker a database | 2 |
| levuche-buyer(-dev) | NEWS | levuche-sites(-dev) | `BuyerNews` | lists and stops news from sellers (SB-35). It asks BuildBase itself whose session it is | 2 |
| levuche-buyer(-dev) | STORE_SESSIONS | levuche-sites(-dev) | `StoreSessions` | "Sign out everywhere" also ends the sign-ins at each seller (30-api C58) | 2 |
| levuche-buyer(-dev) | FAN_TERMS | levuche-sites(-dev) | `FanTerms` | new terms of the programs a fan is in, agreed in one press (30-api C57, M80) | 2 |
| levuche-buyer(-dev) | STORE_DOOR | levuche-sites(-dev) | `StoreDoor` | one tap into a store (FL-23), so `BUYER_ACCESS_SECRET` stays on the sites Worker | 4 |

### 1.7 What changes, by phase

```mermaid
flowchart TB
  P0["Phase 0<br/>status and mail names off levuche.com · alerts · roles and rights · purge guard<br/>order door on levuche.com · private place · names reserved · dev key · www<br/>selling tables rebuilt · levuche-archive · key ring · limits per seller"]
  P1["Phase 1<br/>ten events ticked<br/>store sign-in live, then closing · keys split · staff grant · notices on"]
  P2["Phase 2<br/>levuche-buyer · buyer sign-in client · STORES<br/>PayPal · seller programs · host-only cookie for the dashboard"]
  P3["Phase 3<br/>request and message events · clocks<br/>DMARC firm · 2 limiters"]
  P4["Phase 4<br/>StoreDoor · second email settings"]
  P5["Phase 5<br/>types ticket, membership, course · subscription events"]
  P6["Phase 6<br/>tax, currencies, countries"]
  P0 --> P1 --> P2 --> P3 --> P4 --> P5 --> P6
```

| Area | 0 | 1 | 2 | 3 | 4 | 5 | 6 |
|---|---|---|---|---|---|---|---|
| Cloudflare | `status` as a redirect, issues, **the order door**, three deploy tokens, `levuche-archive`, www, TLS 1.2, cron 04:00, Turnstile widget | cron :25 | `levuche-buyer`, custom domains, Access | 2 limiters | STORE_DOOR | video host if courses stream | none |
| DNS | the names of 2.7 first; www, mail-off records on levuche.page | none | made by the custom domain | DMARC firm | none | none | none |
| BuildBase server | order link key ring, server key limit, checkout limits per seller (C38), who may see what (M53), `{{#if}}` and `{{#each}}` in templates (M51) | closing, notices, disputes, late parcels, own-team block, guest calls with the visitor's address (C37), staff grant (C39), agents' mark (C59), replaceable links | `access: 'buyer'`, payees with country and name, lists, sign-in limits by client | requests, guest threads | second email, handover | course and ticket parts | tax |
| BuildBase console | dev key, plan read | tags, events, notices, five keys with own roles | client, programs, terms links | events | none | types, dunning | tax, currencies |
| GitHub | tokens in the environments (8.2), backup, labels, milestones | none | buyer steps, variables | none | none | none | none |
| Secrets | `ORDER_LINK_LEGACY_SECRET`, `ORDER_LINK_KEYS`, `BUILDBASE_BUY_TOKEN`, `TURNSTILE_SECRET_KEY` | `BUYER_KEY_SECRETS`, `BUYER_ACCESS_SECRET` in production | `SESSION_SEAL_KEYS`, buyer client's secret, PayPal | none | none | video keys | none |

### 1.8 Every switch, in one table

A switch is a plain variable in the wrangler file, `"on"` or anything else, and anything else is off. It is changed by pull request, for dev and production apart. In a hurry it can be set in the dashboard, and it lasts there until the next deploy. **To turn a switch off, write `off`; never delete the line**: app and sites have `keep_vars: true`, so a switch taken out of the file keeps its last value, and "default when missing" is never reached. A test, `src/test/switches.test.ts`, reads both wrangler files and fails when a switch that stands in two Workers has two values in one environment, when a name isn't in this table, or when one of the three set by hand (`WRITES_PAUSED`, `EMAIL_TROUBLE`, `ORDERS_RESTORING`) stands in a file.

| Switch | Worker | Default when missing | Dev | Production | Turns on | Who flips production |
|---|---|---|---|---|---|---|
| `SELLING` | app, sites | off | on | on | selling is built in at all | O. Never off by accident: 9.1 rule 6 |
| kill switch, `ops_flags.selling` | row in `levuche-app`, read by app and sites | **off**, when the row or the database can't be read | on | on | new orders on every site | staff at `/staff`, no deploy |
| `sites.selling_allowed` | row a site | on | on | on | new orders on that site | staff at `/staff` |
| **`WRITES_PAUSED`** | app, sites; **only in the dashboard, never in a wrangler file or a database** | off | off | off | nothing: `on` stops every write for a restore (12.6) or the move of 31-data 5.7. Each POST, action and webhook answers 503 "We're putting something right", crons do nothing, pages and orders can still be read. `keep_vars` keeps it over a deploy, and no restore can flip it. A webhook refused by it is sent again or found by the hourly catch-up. During a restore the sites Worker's goes off first, so that the catch-up can run (31-data 7.2, step 6). Built with I0-31 | O |
| **`EMAIL_TROUBLE`** | sites, buyer; **only in the dashboard** | off | off | off | one line on SB-04, SB-08 and SB-30: our emails are slow. Nothing else changes. `on` while Mailgun or BuildBase's mail is late by more than 10 minutes, or the day's limit is reached (12.3). The buyer Worker has `keep_vars: false`: set it again after a deploy. Built in phase 1 (sites) and 2 (buyer) | O |
| **`ORDERS_RESTORING`** | sites; **only in the dashboard** | off | off | off | an order BuildBase doesn't find answers 503 with "We’re putting some orders back" on SB-05, not 404. `on` from the start of a restore of BuildBase's database until its lost hour is rebuilt (12.6, 31-data 7.3). Built in phase 1 | O |
| **`ORDER_PAGE`** | website; an address, not `on` | `https://levuche.page/order` | `https://sites-dev.levuche.com/order` | `https://levuche.page/order` | where the order door leads (30-api C63). Changed in the dashboard when `levuche.page` is marked as dangerous or down (12.10), then in the file | O |
| **`ORDER_HOST`** | sites; a host name, not `on` | none | `orders-dev.levuche.com` once its domain is added | **empty until 12.10 is needed** | the order page on a host without creators' pages (30-api C42). Built in phase 1 | O |
| `SITE_PAGES` | app | off | as today | as today | more pages in a site | O |
| `SELLING_SKIP_AGREEMENTS` | app | off | as needed | **never** | dev only: counts terms and policies as agreed | nobody |
| `CLOSING` | app | off | on in phase 1 | last of phase 1's screens (I1-17): after 60-tests' close checks on dev **and after store sign-in is live (I1-07a, M59)**, or a buyer who lost the receipt has no way back | the Close screen and its action (SS-21, 30-api C43). A site that is already closing goes on being served and finished whatever it says | O |
| `DISPUTES_LIST` | app | off | on for the live check of SS-20 | only after that check, with the owner's and an admin's sign-in, and **before** an owner who sells may delete their account (SS-25): with it off an admin can't answer a dispute alone | Stripe's own disputes list inside SS-20 (M10). Off, "Answer in Stripe" and the facts stay | O |
| `STAFF_ORDERS` | app | off | on in phase 1 | with C28 and C39 live and logged, and the keys split (I1-11), so that only the app's key holds `marketplace_staff` | staff open one order (SS-29) | O |
| `BUYER_ACCOUNTS` | sites | off | on | **I1-07a, phase 1, before `CLOSING`** (M59) | sign-in at one seller (SB-08, SB-09). Needs `BUYER_ACCESS_SECRET` | O |
| `BUYER_EMAILS` | app, sites | off | on | I1-12 | sellers' news to buyers (SS-12, B-70) | O |
| `BUYER_EMAILS_PER_DAY` | sites | 1,000 (code) | 200 | 200, then 20% of the day (10.5) | a number: news a day over all sellers. `0` stops news | O; A in 12.3 |
| `OWNER_AFFILIATES` | app, sites | off | on | I2-21 | sellers' affiliate programs (SS-13, SB-10, SB-20) | O |
| `BUYER_SITE` | **buyer** | off | on at I2-10 | I2-18 | opens buyer.levuche.com. Off: every page is SB-39 | O; fast way in 3.8 |
| `BUYER_SITE` | **app, sites** | off | with the one above | I2-20, after the buyer site is open | links to it on SS-28, SB-05, SB-09, SB-11. Off: those links go to SB-08, or are left out. **The one exception to "same value":** the buyer Worker is turned on first and off last | O |
| `ORDER_REQUESTS` | app, sites | off | on in phase 3 | I3-06 | asking, answering, messages (SB-05a to c, SS-16, SS-17). Off again: open requests stay readable and answerable | O |
| `ORDER_LINK_SIGN` | BuildBase server | `old` | one server for both | I0-19 | `ring`: new order links are signed with the key ring (9.5) | O |

No switch: `StoreDoor` (phase 4) works when its binding is there; call, service and shipped products show when their type is published in that environment (6.7); a link in a receipt is a change of the template (6.8).

**BuildBase's settings** have the same rule, off until turned on, and are flipped in the console by the owner, or by an agent with his yes (6.6). Their names, types and contracts are 30-api 1.8 and their homes 31-data 4.18. In the order they are turned on, dev first:

| Phase | Settings |
|---|---|
| 0 | `strictSellingRoles` (workspace settings), `hideAffiliateDestination`, `payoutDetailsOwnerOnly`; `checkoutLimits` without `holds` (C38); `terms.supportEmail`, for its alert |
| 1 | `recordTax` with `taxRuleVersion` and `sellerAtSale` first of all, because an order before them can't be repaired; then `refuseTeamPurchases`, `reservedSellerNames` (C24), `maskOrderLinks` (C27), `windDown`, `personOnlyMoney` (C59, right after our agents' old sign-ins were ended), `returnAppFeeOnLostDispute`, `revokeOnErasure`, `endMembershipsWithBuyer`, `sellerNotices` with `sellerNoticeSkipTypes: ["service"]` and `terms.sellerScreens`, `buyerRefundEmails`, `restoreAccessOnFailedRefund` (C7), `cancelAfterSellerMove` with its words (C36, M41), `checkoutLimits.holds`, `terms.disputesInApp` together with `DISPUTES_LIST`, `depositAfterDelivery` (C60), `replaceableOrderLinks` (staff's new link and the buyer's and seller's button, C12), `largeSellerCheck` before goods (C61) |
| 2 | `fanNotices`, `sharedPayee`, `payeeDetails` (C56); `access: "buyer"` on the buyer client |
| 3 | `requests.enabled`, `guestMessages`, `buyerEmailCorrection`, `customers` |
| 4 | `ownerChange`, `multipleEmails` (sign-in settings) |

---

## 2. Domains and DNS

### 2.1 levuche.com: every record

| Name | Type and value | Proxied | Use | Do |
|---|---|---|---|---|
| `@`, `app`, `app-dev`, `dev`, `sites-dev`, `storybook` | made by Workers custom domains | yes | Workers | leave; never edit by hand |
| **`buyer`** | made by the custom domain in `app/buyer/wrangler.jsonc` | yes | buyer site | **2: nothing by hand.** The dashboard refuses a custom domain where a CNAME exists, so never add one first |
| **`buyer-dev`** | same, dev | yes | buyer site, dev | **2: same, after Access is set (2.4)** |
| **`www`** | **AAAA `100::`** | **yes** | people who type www | **0: add.** The redirect rule from www to levuche.com is there and never runs, because there is no record (LIVE) |
| `auth` | CNAME to Vercel | no | BuildBase's sign-in page. The one outside host allowed (2.7): it is BuildBase's own page, and it holds the sign-in anyway | leave |
| `status` | AAAA `100::` | yes | redirect to the status page's own address | leave |
| `email.mail` | none | | | never make a tracking name here, nor for `news.levuche.com` (2.6) |
| `@` MX | Zoho India, 3 | | team mailbox | leave |
| `@` TXT SPF | Zoho only, `~all` | | | leave |
| `mail` MX | Mailgun, 4 (US and EU mixed) | | bounces of app email | **0: keep only the 2 of the region Mailgun shows** |
| `mail` TXT SPF | Mailgun, `~all` | | app email | leave |
| `zmail._domainkey`, `s1._domainkey.mail`, `mailo._domainkey.mail` | DKIM | | | leave |
| `_dmarc` | `p=quarantine`, reports to the registrar's address | | | **0: change `rua` to a mailbox we read** |
| `_dmarc.mail` | `p=none`, reports to Mailgun and an outside monitor | | app email | **3: `p=quarantine`, see 2.6** |
| `_agents`, verifications | | | | leave |
| `*` | none | | unknown names don't resolve | keep it that way |

### 2.2 levuche.page: every record

| Name | Type and value | Proxied | Do |
|---|---|---|---|
| `*`, `@`, `domains` | AAAA `100::` | yes | leave. `domains` is the fallback for creators' own domains |
| `fonts` | R2 custom domain | yes | leave |
| `_dmarc` | `p=quarantine` | | **0: `v=DMARC1; p=reject; adkim=s; aspf=s`** |
| `@` TXT | none | | **0: `v=spf1 -all`** (no mail is ever sent from here) |
| `@` MX | none | | **0: `0 .`** (says it takes no mail) |
| `*._domainkey` TXT | none | | **0: `v=DKIM1; p=`** |

`levuche.page/order` needs no record and no route: `levuche.page/*` already reaches the sites Worker. Phase 1 makes the paths under it work (M3). An order's page is only ever drawn on `levuche.page` or `<handle>.levuche.page`, never on a creator's own domain (M65): whoever holds that domain's DNS could collect the links.

**The address printed in every receipt is `https://levuche.com/order`** (M91), a door in the website's Worker that only sends on (30-api C63). It needs no DNS record either: `levuche.com` is that Worker's custom domain. Reason: strangers publish on `levuche.page`, and one bad page can get the whole domain marked as dangerous. Never change (O): the host `levuche.com`, the path `/order`, the names `order` and `token`. What may change is where it leads. Links from before that name `levuche.page/order` go on working.

### 2.3 Certificates and zone settings

| Setting | Today (LIVE) | Target | Phase | Who | Undo |
|---|---|---|---|---|---|
| Certificates | wildcards for both zones, one more per custom domain, renew by themselves | same; `buyer` and `buyer-dev` make their own in a few minutes. The names show in public certificate lists: fine | 2 | none | delete the custom domain, then the certificate |
| Lowest TLS | 1.0 | 1.2 on both zones. SSL/TLS > Edge Certificates > Minimum TLS Version | 0 | O | set back |
| DNSSEC levuche.page | off | on, only when the registrar's screen for the DS record is open in another tab. A wrong DS takes every creator page off the net for hours | 0, last | O | remove the DS at the registrar first, wait a day, then switch off |
| 0-RTT | on | keep. Rule for all code: a GET changes nothing, since it can be sent twice. The one exception is `GET /order/file`, which counts a download: with `Early-Data: 1`, a prefetch or HEAD it answers 425 or nothing, and the same file for the same order within 10 minutes counts once (30-api C42) | | A | |
| Always HTTPS, HSTS, TLS 1.3, HTTP/3 | on | keep | | | |
| CAA | not checked | add none. `auth` and `status` get certificates from other companies, and a CAA record would block their renewal | | | |
| Bot Fight Mode | off | keep off: it would challenge BuildBase's webhooks (app/docs/BOTS.md) | | | |
| Web Analytics | automatic on levuche.com | keep; `no-transform` keeps the script off the buyer site (3.6) | | | |

Rate limit rules: the Free plan gives one per zone and it can't look at the host (DOCS). levuche.com's rule already holds back `/api/auth/*` to 10 requests in 10 seconds per address, on every host of the zone. **So the buyer site's callback lives at `/api/auth/callback`** and needs no new rule. `/sign-in` and `/sign-out` are held by the Worker's own limiters.

### 2.4 Access (team sign-in in front of dev)

| Access app | Change | Phase |
|---|---|---|
| "Levuche dev" | add `buyer-dev.levuche.com` **before** the first deploy, or it is public for some minutes. Policies "Levuche team" and "CI service token" stay | 2 |
| "Levuche dev open paths" | nothing: BuildBase never calls the buyer site | |
| Preview links | none for the buyer site (`preview_urls: false`) | |
| Production `buyer.levuche.com` | none. Buyers must get in | |

Place: Cloudflare > Zero Trust > Access > Applications. Check: a private window on `https://buyer-dev.levuche.com` shows the team sign-in. Undo: remove the host from the app.

On dev, links in emails to buyers open only for the team, since sites-dev, app-dev, buyer-dev and `dev.levuche.com` with its order door (M91) are behind Access. The deploy's check of the door sends the service token's two headers. Test emails go to the team's own addresses only.

### 2.5 Reserved names

**Handles.** Add to `RESERVED_HANDLES` (app/src/lib/handle.ts:86) in phase 0. Checked against the file: none of these is in it yet (`preview`, which was also asked for, is).

```ts
  // Buying and selling: addresses of Levuche's own, and words a buyer would
  // take for them.
  'access', 'affiliate', 'affiliate-program', 'affiliates', 'app-dev', 'bank',
  'booking', 'bookings', 'buy', 'buyer', 'buyer-dev', 'buyers', 'cancel',
  'claim', 'claims', 'closed', 'course', 'courses', 'customer', 'customers',
  'dispute', 'disputes', 'domains', 'download', 'downloads', 'earnings',
  'fan', 'fans', 'fonts', 'gift', 'gifts', 'inbox', 'library', 'marketplace',
  'me', 'member', 'members', 'membership', 'memberships', 'message',
  'messages', 'my', 'partner', 'partners', 'payout', 'payouts', 'policies',
  'purchase', 'purchases', 'receipt', 'receipts', 'refund', 'refunds',
  'request', 'requests', 'return', 'returns', 'seller', 'sellers', 'selling',
  'sites-dev', 'stop-emails', 'subscription', 'subscriptions', 'tax', 'taxes',
  'ticket', 'tickets', 'unsubscribe', 'wallet',
```

`my` and `me` are too short to claim today (3 letters is the least, app/src/lib/handle.ts:7); they are listed in case that changes.

Before the change, on both databases (read only):
`SELECT handle, kind, site_id FROM handles WHERE handle IN (<the list>);`
A creator who already has one keeps it. The owner is told which. The list stops new claims only.

**An address of a site that ever sold is kept for ever and never given to anyone else** (M31): claiming, renaming and the purge ask `first_order_at` before they free a handle (31-data 4.2). So "old links and receipts keep working" is true for every change of a levuche.page address. A creator's own domain ends when they stop paying for it; its orders were never drawn there (M65): the order page, sign-in and Your purchases always stand on the levuche.page address, and an old order link on the own domain answers 302 to `levuche.page/order`.

About the list: `buyer.levuche.page` is the one that matters most.

**Page paths inside a site.** Add to `RESERVED_POLICY_SLUGS` (app/src/lib/policies.ts:171), which policies and pages both read (app/src/lib/site-pages.ts:112):

```ts
  'accounts', 'cancel', 'claim', 'closed', 'downloads', 'earnings', 'files',
  'inbox', 'invoice', 'invoices', 'logout', 'messages', 'orders', 'payment',
  'payments', 'payouts', 'purchases', 'receipt', 'receipts', 'request',
  'requests', 'sign-in', 'sign-out', 'signin', 'signout', 'stop-emails',
```

**Not reserved on purpose:** `refunds`, `terms`, `privacy`, `legal-notice`, `shipping-and-returns` (they are the policies' own addresses, app/src/lib/policies.ts:50 to 74), and `courses`, `tickets`, `membership`, `support`, `shop`: a creator may well want a page there. So **phase 5's own pages (SB-50 to SB-52) live under `/order/…` or `/account/…`**, which are reserved already.

Test for both lists: every name in this file is refused, every existing row with one still opens.

### 2.6 Email records and sending

| Item | Today | Do | Phase |
|---|---|---|---|
| Sending domain | `mail.levuche.com` at Mailgun, valid | keep. One sender for order mail | |
| SPF, DKIM for it | valid | keep | |
| DMARC for it | `p=none` | two clean weeks of reports, then `v=DMARC1; p=quarantine; pct=25`, a week later `pct=100`, a month later consider `reject`. Reports to a mailbox we read | 3 |
| Second sender for news from sellers | none | **`news.levuche.com`** as its own Mailgun domain and its own BuildBase sender, with click and open tracking off and **no tracking name** (2.7), before news passes 1,000 emails a day. Complaints about news then never hurt receipts | 3, when needed |
| Registering with Gmail Postmaster Tools | not checked | add `mail.levuche.com`; steps in os/docs/content/email/gmail-postmaster.mdx | 1 |

Check after any change: one receipt and one sign-in code each to Gmail, Outlook and Yahoo; "Show original" says SPF, DKIM and DMARC pass. Undo: the old value of the record, kept in the settings log of app/docs/DEPLOY.md.

### 2.7 Who may answer below levuche.com (phase 0, first)

The dashboard's cookie is set with `Domain=levuche.com` (app/docs/AUTH.md), so only our own hosts may answer below levuche.com.

**Rule, until the cookie is host-only: every name below levuche.com is one of ours, or `auth` (BuildBase's sign-in page).**

The steps that got us there are done or with the team. What stays:

| # | Who | Do | Check | Undo |
|---|---|---|---|---|
| 7 | A | `scripts/check-zone.mjs`, run nightly in nightly.yml in a job of its own with an issue of its own (8.3), with the deploy token: lists the zone's DNS records and fails on a CNAME, A or AAAA whose name isn't on the script's list, or whose target isn't (Vercel for `auth`, `100::`, Workers' own). Names in DNS are public, so its log may show them | add a CNAME `zone-test` to an outside host for a minute, run by hand: red | remove |

**Later (phase 2, I2-22, M73): a cookie for one host.** The dashboard's cookie becomes `__Host-` on `app.levuche.com`; levuche.com asks the app who is signed in, `GET /api/who` (30-api C62; not below `/api/auth/`, whose one rate rule every page view would use up), with its origin allowed by name. The cookie is written by `@levuche/kit` for both sites, so the order is: kit, app (reads the new one, then the old one), website, the old one isn't renewed, and 30 days later its name is no longer read. After that the rule above is a second guard; step 7 stays.

### 2.8 The names themselves (phase 0, M100)

`levuche.com` and `levuche.page` stand in every link ever sent. Losing one is worse than losing a database.

| # | Who | Do | Check | Undo |
|---|---|---|---|---|
| 1 | O | At the registrar of each: pay ahead for as many years as it allows (ten where it can), automatic renewal on, with a card that ends later than next year and a second way to pay | the end dates, noted in `Levuche/ops/settings-log.md` | none needed |
| 2 | O | transfer lock on; two-step sign-in on that account; the recovery address isn't on `levuche.com` | the registrar's page | |
| 3 | O | two people get the registrar's notices, at addresses on another domain | a test notice, or the contact page read back | |
| 4 | A | `scripts/check-zone.mjs` (2.7, step 7) also reads both end dates each night by RDAP, without a key, and fails when one is under 400 days away or a lock is gone. It is merged after rows 1 to 3 (I0-40), or every night is red until they are done | its log says both; run with a limit of 9,999 days it turns red | remove |
| 5 | A, then O | `levuche.page` on the Public Suffix List, so that browsers treat each creator's address as a site of its own and a flag may stay with one address (INFERRED). **First on a test zone**: do certificates, `__Host-` cookies and Cloudflare for SaaS still work? It is slow to take back | the test's notes | a pull request there, months |
| 6 | O | Google Search Console for `levuche.page` and `levuche.com`: "Security issues" mails to two people. It is the first to say that a domain is marked | the property is verified | |

When `levuche.page` is marked: 12.10.

---

## 3. The `levuche-buyer` Worker (phase 2)

M4 to M6 and M22 bind this section: no database, no bucket, no organization key, no search, no cart, no checkout, no order page of its own.

### 3.1 `app/buyer/wrangler.jsonc`, in full

```jsonc
{
  "$schema": "../node_modules/wrangler/config-schema.json",
  // The buyer site: everything one person bought and earned, over all
  // creators (docs/BUYER.md). It holds no organization key, no database and
  // no files on purpose: a hole here reaches one person, not every seller.
  // buyer/src/config.test.ts fails if one is ever added.
  // Deployed by .github/workflows/deploy.yml, after the sites Worker, whose
  // StoreDirectory it calls. No secrets belong in this file.
  "name": "levuche-buyer",
  "main": "src/worker.ts",
  "tsconfig": "tsconfig.json",
  "compatibility_date": "2026-11-01",
  "compatibility_flags": ["nodejs_compat"],
  "rules": [
    // Text: the stylesheet, the logo, the manifest, and our one browser
    // script as generated/buyer.js.txt. A ".js" import would be bundled as
    // code and run when the Worker starts, where there is no page.
    // "**/*.txt" must stand here: without fallthrough this rule replaces
    // wrangler's own Text rule.
    {
      "type": "Text",
      "globs": ["**/*.css", "**/*.svg", "**/*.webmanifest", "**/*.txt"],
      "fallthrough": false,
    },
    { "type": "Data", "globs": ["**/*.ico", "**/*.png"], "fallthrough": true },
  ],
  "workers_dev": false,
  "preview_urls": false,
  "routes": [{ "pattern": "buyer.levuche.com", "custom_domain": true }],
  // Never turn invocation logs on: request headers hold two sessions (this
  // site's and the creator's shared levuche.com cookie).
  "observability": {
    "enabled": true,
    "redact_query_string": true,
    "logs": { "invocation_logs": false },
    "issues": { "enabled": true },
  },
  // A stuck loop stops here, long before it costs anything.
  "limits": { "cpu_ms": 2000, "subrequests": 60 },
  // Every plain setting is in this file, so it can be reviewed. A value
  // changed in the dashboard lasts until the next deploy.
  "keep_vars": false,
  "vars": {
    "BUYER_SITE": "off", // "on" opens it. Off: every page says it's closed.
    "BUYER_URL": "https://buyer.levuche.com",
    "ORDER_URL": "https://levuche.com/order", // the door (30-api C63)
    "APP_URL": "https://app.levuche.com",
    "WEBSITE_URL": "https://levuche.com",
    "AUTH_ORIGIN": "https://auth.levuche.com",
    "BUILDBASE_SERVER_URL": "https://api.console.buildbase.app",
  },
  "services": [
    { "binding": "STORES", "service": "levuche-sites", "entrypoint": "StoreDirectory" },
    { "binding": "NEWS", "service": "levuche-sites", "entrypoint": "BuyerNews" },
    { "binding": "STORE_SESSIONS", "service": "levuche-sites", "entrypoint": "StoreSessions" },
    { "binding": "FAN_TERMS", "service": "levuche-sites", "entrypoint": "FanTerms" },
  ],
  "ratelimits": [
    { "name": "SIGNIN_LIMITER", "namespace_id": "47131", "simple": { "limit": 20, "period": 60 } },
    { "name": "PAGE_LIMITER", "namespace_id": "47132", "simple": { "limit": 120, "period": 60 } },
    { "name": "CHANGE_LIMITER", "namespace_id": "47133", "simple": { "limit": 30, "period": 60 } },
    { "name": "FILE_LIMITER", "namespace_id": "47134", "simple": { "limit": 20, "period": 60 } },
  ],
  "env": {
    "dev": {
      "name": "levuche-buyer-dev",
      "workers_dev": false,
      "preview_urls": false,
      "routes": [{ "pattern": "buyer-dev.levuche.com", "custom_domain": true }],
      // vars, services and ratelimits are not inherited: all again.
      "vars": {
        "BUYER_SITE": "off",
        "BUYER_URL": "https://buyer-dev.levuche.com",
        "ORDER_URL": "https://dev.levuche.com/order",
        "APP_URL": "https://app-dev.levuche.com",
        "WEBSITE_URL": "https://dev.levuche.com",
        // The origin of BuildBase's dev sign-in page. It holds the
        // organization's id, which is public (the app's browser code has it).
        "AUTH_ORIGIN": "https://FILL-IN.invalid",
        "BUILDBASE_SERVER_URL": "https://api.console.buildbase.app",
        "NOINDEX_ALL": "true",
      },
      "services": [
        { "binding": "STORES", "service": "levuche-sites-dev", "entrypoint": "StoreDirectory" },
        { "binding": "NEWS", "service": "levuche-sites-dev", "entrypoint": "BuyerNews" },
        { "binding": "STORE_SESSIONS", "service": "levuche-sites-dev", "entrypoint": "StoreSessions" },
        { "binding": "FAN_TERMS", "service": "levuche-sites-dev", "entrypoint": "FanTerms" },
      ],
      "ratelimits": [
        { "name": "SIGNIN_LIMITER", "namespace_id": "47231", "simple": { "limit": 20, "period": 60 } },
        { "name": "PAGE_LIMITER", "namespace_id": "47232", "simple": { "limit": 120, "period": 60 } },
        { "name": "CHANGE_LIMITER", "namespace_id": "47233", "simple": { "limit": 30, "period": 60 } },
        { "name": "FILE_LIMITER", "namespace_id": "47234", "simple": { "limit": 20, "period": 60 } },
      ],
    },
  },
}
```

**Second release only**, once both secrets are saved in that environment, add at the top level and inside `env.dev`:
`"secrets": { "required": ["BUILDBASE_CLIENT_SECRET", "SESSION_SEAL_KEYS"] }`. A deploy then fails when one is missing (DOCS: wrangler checks before it uploads). In the first release it would block the deploy that creates the Worker.

Passed at deploy with `--var`, as the sites Worker gets them: `BUILD_ID`, `BUILDBASE_ORG_ID`, `BUILDBASE_CLIENT_ID`, on dev also `BUILDBASE_ENVIRONMENT`. They are public values (safety rule 6) and may show in the log of a deploy. `AUTH_ORIGIN` stands in the file for both; `config.test.ts` refuses `.invalid` in it.

Never set here, by anyone: `BUILDBASE_API_TOKEN`, `BUILDBASE_BUY_TOKEN`, `SYSTEM_SECRET`, `BUYER_ACCESS_SECRET`, `BUYER_KEY_SECRETS`, any Stripe or PayPal value.

### 3.2 Files

The full list, with the views in `app/src/components/buyer-site/`, is 10-screens-buyer 7.1; the stylesheet's files are 20-design 4.2. Infrastructure adds or fixes these:

| File | Holds |
|---|---|
| `buyer/wrangler.jsonc` | above |
| `buyer/tsconfig.json` | `{ "extends": "../tsconfig.json" }`, as sites/tsconfig.json |
| `buyer/build-css.mjs`, `buyer/generated/` | 20-design 4.2. Add `/buyer/generated/` to `.gitignore` beside `/sites/generated/` |
| `buyer/src/worker.ts` | `fetch`: order of checks, headers, errors. No page logic |
| `buyer/src/env.ts` | `interface Env`, and `readEnv(env)`, which answers what's missing by name |
| `buyer/src/routes.ts` | the route table of 10-screens-buyer 7.3 as data: `{ method, path, needsSession, limiter, handler }`. A path not in it is 404. 30-api C41 lists the same, and a test compares them |
| `buyer/src/assets.ts` | hands out `/buyer.js`, `/site.webmanifest` and the icons, with type and cache (3.6); written out in 3.3 |
| `buyer/src/env.d.ts` | types of the imported files, as app/sites/src/env.d.ts does: `*/generated/buyer.css`, `*/generated/buyer.js.txt`, `*/public/site.webmanifest`, `*/public/favicon.svg` are text; `.ico` and `.png` are `ArrayBuffer` |
| `buyer/public/site.webmanifest`, `buyer/public/share.png` | 20-design 9.2's |
| `buyer/src/buyer.js` | the one browser script (10-screens-buyer 7.1). `build-css.mjs` copies it to `generated/buyer.js.txt` |
| `buyer/src/session.ts`, `signin.ts` | 3.4 |
| `buyer/src/buildbase.ts` | the only file that calls BuildBase (3.5) |
| `buyer/src/stores.ts` | the only file that calls `STORES` and `NEWS`; remembers the directory's answers for 60 seconds in memory |
| `buyer/src/headers.ts`, `health.ts` | 3.6, 3.8 |
| `buyer/src/config.test.ts` | 3.10 |
| `docs/BUYER.md` | sections 3 and 9 in short, for whoever changes it later |

A lint rule in `eslint.config.mjs` for `buyer/**` and `src/components/buyer-site/**`: no import of `next/*`, `@/lib/buildbase`, `sites/**`, `@buildbase/sdk` (but its data-only entry `@buildbase/sdk/buyer-access`, 3.5), or anything that takes a `D1Database`.

### 3.3 Skeleton

```ts
// buyer/src/worker.ts
import { readEnv, type Env } from './env.ts';
import { finishPage, see } from './headers.ts';
import { find } from './routes.ts';
import { openSession } from './session.ts';
import { health } from './health.ts';
import { asset } from './assets.ts';
import { addressBucket } from '../../src/lib/address-bucket.ts';
import { busyPage, closedPage, notFoundPage, refusedPage, slowPage } from './pages/states.tsx';

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(request.url);
    try {
      return finishPage(await answer(request, url, env, ctx), request, env);
    } catch (error) {
      // The name only: a message can hold an address and so a person's email.
      console.error('Buyer page failed', error instanceof Error ? error.name : 'unknown');
      return finishPage(busyPage(env), request, env); // 503, SB-39
    }
  },
};

async function answer(request: Request, url: URL, env: Env, ctx: ExecutionContext) {
  // 1. Always there, whatever the switch says.
  if (url.pathname === '/_health') return health(env);
  if (url.pathname === '/robots.txt') return robots(env);
  const file = asset(url, env.BUILD_ID); // icons, manifest, /buyer.js
  if (file) return file;
  // One visitor: an IPv4 address, or the first 56 bits of an IPv6 one (1.3).
  const who = addressBucket(request.headers.get('CF-Connecting-IP'));
  if (url.pathname === '/api/csp-report') {
    if (!(await env.CHANGE_LIMITER.limit({ key: who })).success)
      return new Response(null, { status: 429 });
    return takeCspReport(request); // reads 8 KB at most, logs two words
  }

  // 2. The switch, then the settings.
  if (env.BUYER_SITE !== 'on' || readEnv(env).missing.length) return closedPage(env);

  // 3. The route. HEAD is a GET whose body finishPage() leaves out.
  const method = request.method === 'HEAD' ? 'GET' : request.method;
  const found = find(method, url.pathname);
  if (!found) return notFoundPage(env);
  // A GET on an address that only takes a form goes to that form's screen.
  if (found.kind === 'post-only') return see(found.screen, env); // 303

  // 4. A change comes from this exact site. Sec-Fetch-Site "same-site" isn't
  //    enough: app.levuche.com is the same site to a browser.
  if (request.method === 'POST' && request.headers.get('Origin') !== new URL(env.BUYER_URL).origin)
    return refusedPage(env); // 403, drawn

  // 5. Limits, then the person.
  const session = await openSession(request.headers.get('Cookie'), env);
  const perPerson = found.limiter === 'CHANGE_LIMITER' || found.limiter === 'FILE_LIMITER';
  const key = perPerson && session ? session.hash : who;
  if (!(await env[found.limiter].limit({ key })).success) return slowPage(env); // 429

  if (found.needsSession && !session) return toSignIn(url, env); // 303 to /, with ?next=
  return found.handler({ request, url, env, ctx, session });
}
```

```ts
// buyer/src/assets.ts
import buyerJs from '../generated/buyer.js.txt';
import manifest from '../public/site.webmanifest';
import faviconSvg from '../../public/favicon.svg';
import faviconIco from '../../public/favicon.ico';
import appleTouch from '../../public/apple-touch-icon.png';
import icon192 from '../../public/icon-192.png';
import icon512 from '../../public/icon-512.png';
import share from '../public/share.png';

// Next.js types pictures its own way when its types are loaded, so cast, as
// sites/src/render.tsx does.
const FILES: Record<string, [body: string | ArrayBuffer, type: string]> = {
  '/buyer.js': [buyerJs, 'text/javascript; charset=utf-8'],
  '/site.webmanifest': [manifest, 'application/manifest+json'],
  '/favicon.svg': [faviconSvg as unknown as string, 'image/svg+xml'],
  '/favicon.ico': [faviconIco as unknown as ArrayBuffer, 'image/x-icon'],
  '/apple-touch-icon.png': [appleTouch as unknown as ArrayBuffer, 'image/png'],
  '/icon-192.png': [icon192 as unknown as ArrayBuffer, 'image/png'],
  '/icon-512.png': [icon512 as unknown as ArrayBuffer, 'image/png'],
  '/share.png': [share as unknown as ArrayBuffer, 'image/png'], // the front's
};

/** A file of ours, or null. `build` is this deploy's, for the year-long copy. */
export function asset(url: URL, build: string): Response | null {
  const file = Object.hasOwn(FILES, url.pathname) ? FILES[url.pathname] : null;
  if (!file) return null;
  const pinned = url.searchParams.get('v') === build;
  return new Response(file[0], {
    headers: {
      'Content-Type': file[1],
      'Cache-Control': pinned
        ? 'public, max-age=31536000, immutable'
        : 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
```

- `next` is accepted only from the fixed list in 10-screens-buyer 7.3, or it is dropped.
- HEAD is answered as GET without a body: `finishPage` drops it. A HEAD on `/open/…` answers 405, or a link checker would use up a file link.
- `takeCspReport` logs the host of `blocked-uri` and the directive, nothing else of what was sent: anybody can post there.
- `find` answers null, `{ kind: 'post-only', screen }` or `{ kind: 'route', needsSession, limiter, handler }`. Which screen belongs to which form: 10-screens-buyer 7.3.
- A 401 from BuildBase anywhere: clear the cookie, 303 to `/?next=…&why=ended`.
- A 503 from BuildBase: SB-39 "busy". **Nothing is kept from an earlier visit** (M4: no store), so the page never shows an old list.

### 3.4 Session and cookies

| Item | Value |
|---|---|
| Session cookie | `__Host-levuche_account`; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age 30 days, never past BuildBase's own end |
| Value | `<key id>.<iv, base64url>.<sealed, base64url>`; AES-256-GCM, 96-bit random iv each time, extra data `levuche_account:<key id>:<BUYER_URL host>` |
| Sealed text | `{ "s": "<BuildBase session id>", "e": "<end, ISO time>", "v": 1 }`. No email, no name, no user id |
| Keys | `SESSION_SEAL_KEYS` = `<id>:<64 hex>[,<id>:<64 hex>]`. The first seals, every one opens. A cookie opened with an older key is sealed again with the first |
| Sign-in cookie | `__Host-levuche_signin`, 10 minutes, same way sealed: `state` and `next`, and the PKCE verifier on the day PKCE is used. Deleted at the callback |
| Theme cookie | `__Host-levuche_theme` (20-design 1.4). Holds no person, never sealed |
| Creator's cookie | `bb-session-id` and `bb-session-id-<environment>` arrive here too, since they are set for all of levuche.com (app/docs/AUTH.md). They are never read, logged or passed on. Test: a request with only that cookie is signed out |
| Store cookie | `levuche_buyer` belongs to creators' addresses and never reaches this host |
| Local work | over `http://localhost` the cookie has no `__Host-` prefix and no Secure, as app/src/lib/selling/buyer-access.ts:276 does |

Sign-in addresses:

| Address | Does |
|---|---|
| `GET /sign-in?next=` | makes `state` (32 random bytes, hex; BuildBase takes up to 128 letters), sets the sign-in cookie, asks `POST /api/v1/auth/request` with this client's id, then 303 to BuildBase's page. Safe as a GET: it changes nothing but its own short cookie |
| `GET /api/auth/callback` | compares `state` with the cookie in constant time, trades the code at `POST /api/v1/auth/token` with the client's secret, then asks `GET /api/v1/public/session`: its `access` must be `buyer`, or the session is ended and the front says the sign-in didn't finish. Then seals the session, 303 to `next` |
| `POST /sign-out` | ends the session at BuildBase, clears the cookie even when that fails, 303 to `/signed-out`; `again=1` goes on to `/sign-in` |

**PKCE** (M35): not used at first. BuildBase's `auth/request` body is closed and has no field for a challenge (30-api C41), and a client with a secret doesn't need one: `state` in a short sealed cookie, used once, and the secret are what holds. If BuildBase later takes a challenge together with a secret, `signin.ts` adds the pair and nothing else changes.

BuildBase keeps one sign-in per browser (os/docs/content/sign-in-setup/sessions-and-devices.mdx): a creator who is signed in goes straight through as themselves, with no code. "Not you?" (SB-38) must therefore finish the sign-out before it opens `/sign-in`, or the same person comes back. "Sign out everywhere" ends the dashboard's sign-in too, and its button says so; through `STORE_SESSIONS` it also ends the sign-ins at each seller (30-api C58).

Whether the hosted page shows "Continue as {email}?" before it goes on is not known (60-tests UN-09). It is tried before anything of phase 2 is built further: without that page a shared computer opens someone else's purchases.

### 3.5 Calls to BuildBase

`buildbase.ts` holds one function, `call(session, method, path, body?)`. It sends `x-session-id`, a 6-second limit, and nothing else about the visitor. `path` must match this list or the function throws before it calls:

**The list is BuildBase's own constant, `BUYER_ACCESS_ROUTES`** (30-api C9): each entry a method and a path. It is imported from `@buildbase/sdk/buyer-access`, a data-only entry of the SDK, so no second list is kept here or in 30-api C41. Calls by phase: 2 orders, sellers, programs and earnings, payout address, tax details, copy of the data, deletion, profile, sessions, log out, `/session`, `/session/reverify`; 3 requests and threads; 4 emails. **Not on it on purpose**, and the test names them: `/profile/email` and its confirm (it would change the address that opens the dashboard, 30-api C9), `/me/purchases/forget` (M48), everything about workspaces, selling, items and billing.

Two calls of the sign-in itself go without a session and so not through `call`: `POST /api/v1/auth/request` and `POST /api/v1/auth/token`. Three more come from links in emails and work signed out: `POST /api/v1/guest/{orgId}/payout-destination/confirm` and `/stop` (C14), and from phase 4 `…/account-email/undo` (C16). BuildBase counts them by the id in the body, not by address (C37). All five stand by name in `signin.ts`, `paypal-link.ts` and `email-undo.ts`.

BuildBase enforces the same constant for `access: 'buyer'` (M6), so either side alone holds the line. An older SDK here can only allow less, since a removed path is refused there. Requests and answers are never logged. An order's own link holds a token: it leaves only in the redirect of `/open/<order id>`, never in a page. That redirect goes to this Worker's `ORDER_URL`, the door, and to nothing else, or SB-39 404 (M65, M91); BuildBase notes one `order.link_given` a day for each person and order (30-api C41).

### 3.6 Headers on every answer

| Header | Value |
|---|---|
| Content-Security-Policy | `default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self' <APP_URL> data:; font-src https://fonts.levuche.page; connect-src 'self'; manifest-src 'self'; form-action 'self' <AUTH_ORIGIN>; base-uri 'none'; frame-ancestors 'none'; upgrade-insecure-requests; report-uri /api/csp-report` |
| Scripts | one file of ours, `/buyer.js` (M33; what it does: 20-design 1.4), and nothing else: never inline, never from another host. Everything works without it. The page asks for `/buyer.js?v=<build>` |
| Styles | the stylesheet stands inside each page, as on the sites Worker (20-design 4.2) |
| form-action | a form that is redirected off the site is held to this list too. "Not you?" posts to `/sign-out` and ends on `AUTH_ORIGIN`, so that is there. `/open/<id>` is a plain link and isn't held. The same list covers "sign in again" before a PayPal change, a form that ends on `AUTH_ORIGIN`. A copy of someone's data is fetched by a plain link, since it ends on the file store. **Going into a store (FL-23, M49) never redirects a form off the site**: the press goes to `/go/<workspace id>` (10-screens-buyer 7.3), which answers a page of ours with a link "Continue to {seller}", which also moves on by itself (`Refresh: 0` to the same address). So no creator's address ever stands in this list. Since M65 the link always leads to `<handle>.levuche.page` |
| Dev | the same policy, enforced, not report-only, so faults show on dev |
| Cache-Control | `private, no-store, no-transform` on pages; `public, max-age=31536000, immutable` on a file of `assets.ts` when `v` is this build, else `no-cache` (3.3) |
| X-Robots-Tag | `noindex, nofollow` on everything |
| Referrer-Policy | `same-origin` |
| Strict-Transport-Security | `max-age=63072000; includeSubDomains` |
| On a laptop | when `BUYER_URL` is `http://localhost…`, leave `upgrade-insecure-requests` and Strict-Transport-Security out, as `securityHeaders` does (app/sites/src/visitor.ts:139 to 144), or Safari moves every link to https |
| Manifest | `<link rel="manifest" href="/site.webmanifest" crossorigin="use-credentials">`. Without the last word a browser fetches it with no cookies, and on dev Access answers with a redirect that `manifest-src` blocks |
| X-Content-Type-Options, X-Frame-Options | `nosniff`, `DENY` |
| Permissions-Policy, Cross-Origin-Opener-Policy, Cross-Origin-Resource-Policy | as app/sites/src/visitor.ts:81, with resource policy `same-origin` |

`no-transform` also keeps Cloudflare's analytics script and email rewriting out, and it turns off Cloudflare's compression, so reuse `finish()` from app/sites/src/visitor.ts, which compresses in the Worker.

robots.txt: production `User-agent: *` / `Allow: /$` / `Disallow: /`; dev `Disallow: /`. No sitemap. One fixed title, line and picture for `/` alone; no page about a person has a preview.

### 3.7 Stylesheet, fonts, icons

- Stylesheet: 20-design 4.2 (`buyer/build-css.mjs`, `buyer/src/buyer.css`). It is built by the deploy and by CI, never saved in the repository.
- `app-ui` and `data-table` lose their `next/*` imports first (M27, phase 0): seven files, listed in 20-design 4.1.
- Fonts: Inter and Sora from `https://fonts.levuche.page`, as creator pages do. That bucket already lets any site read it. If it is down, the system font shows.
- Icons and `site.webmanifest`: at the root, by `assets.ts` (3.3); icons from `app/public`, as the sites Worker does, the manifest from `buyer/public`. `/buyer.js` is imported as text (3.1). There is no `/assets/` path: every file has its plain name, and a page asks for `/buyer.js?v=<build>`.
- Both themes and the theme cookie: 20-design 1.4.

### 3.8 Health page and the off switch

`GET /_health`, no sign-in, no person, never a value:

```json
{ "ok": true, "site": "on", "clientId": true, "clientSecret": true, "sealKeys": true, "authOrigin": true, "stores": true, "news": true, "storeSessions": true, "fanTerms": true, "buildbase": true, "build": "<commit>" }
```

`ok` = every setting is there and `STORES` answered. `site` and `buildbase` are told apart from `ok`, so a deploy with the switch off is green and BuildBase's own trouble has its own alert. `buildbase` is a call to its `/health` with a 2-second limit, remembered for 30 seconds.

| Off, how | Effect | Lasts |
|---|---|---|
| Fast: Cloudflare > Workers & Pages > levuche-buyer > Settings > Variables > `BUYER_SITE` = `off` > Deploy | every page answers 503 with SB-39 "closed for a short while" with links to "Your purchases" help; `/_health` still answers | until the next deploy puts the file's value back |
| Lasting: change the file, merge | same | until changed |

Receipts, order pages, a store's own "Your purchases" and all buying keep working with the buyer site off. That is the test of M4.

### 3.9 What the sites Worker gives it

```ts
// sites/src/worker.ts, beside the default export
import { WorkerEntrypoint } from 'cloudflare:workers';
import { readStores } from './store-directory.ts';

/** For the buyer site only (buyer/wrangler.jsonc, STORES). Reads, never writes. */
export class StoreDirectory extends WorkerEntrypoint<SitesEnv> {
  // A named entry point needs a handler of its own (Cloudflare, RPC).
  async fetch() { return new Response(null, { status: 404 }); }
  /** At most 50 workspace ids; unknown ones are left out of the answer. */
  async stores(workspaceIds: string[]) { return readStores(this.env, workspaceIds); }
}
```

Answer: `{ [workspaceId]: { siteId, name, url, orderUrl, accountUrl, picture, state } }`, `state` one of `open`, `offline`, `closing`, `closed`, `removed`. `url` is the own domain when it is live and paid, else `<handle>.levuche.page`. `orderUrl` and `accountUrl` are always on `<handle>.levuche.page` (M65). Nothing about sales, people, drafts or prices.

- `BuyerNews extends WorkerEntrypoint` beside it: `list(session)` and `stop(session, sellerId)`. The buyer Worker isn't believed about who someone is: `BuyerNews` asks BuildBase with the session, then reads and writes by seller (M25). No method takes an email.
- `StoreSessions extends WorkerEntrypoint`: `endAll(session)` (30-api C58), and `FanTerms`: `due(session)`, `agree(session, …)` (30-api C57). Both ask BuildBase themselves who the session is, like `BuyerNews`.
- `e2e/sites-patient-d1.ts` wraps the sites Worker in tests and must export every class too, or the bindings find nothing.
- **Order of deploys: sites first, then buyer.** A buyer Worker bound to a missing entry point fails at the call, so `stores.ts` treats a failed call as "no pictures, no links to the store": the list still shows, with the seller's name from BuildBase.
- Phase 4 adds a third class, `StoreDoor`, with `open({ session, workspaceId, place })`. It asks BuildBase itself who the session is and whether they bought there, then answers a one-use link good for 60 seconds, on the levuche.page address (FL-23, K-34, M65). The buyer site then draws the "Continue" page of 3.6 with that link. It is separate so that phase 2's bindings can't make links.

### 3.10 Run and test it here

| Script in package.json | Command |
|---|---|
| `buyer:css` | `node buyer/build-css.mjs` |
| `buyer:dev` | `npm run buyer:css && cd buyer && wrangler dev --env dev --port 8788` |
| `buyer:build` | `npm run buyer:css && cd buyer && wrangler deploy --dry-run --outdir .wrangler/dry-run` |
| `buyer:deploy` | `npm run buyer:css && cd buyer && wrangler deploy` |
| `buyer:deploy:dev` | `npm run buyer:css && cd buyer && wrangler deploy --env dev` |
| `test` | add `"buyer/**/*.test.ts"` |

End-to-end: a third server in playwright.config.ts on port 3103, with the stand-in BuildBase on 3101 and the sites Worker on 3102 (`wrangler dev` finds the other Worker's entry point by name when both run on one machine).

`buyer/src/config.test.ts` must check: no `d1_databases`, `r2_buckets`, `kv_namespaces`, `queues` or `durable_objects` in either environment; no variable or required secret from the "never set" list; dev repeats every binding and variable of production; limiter numbers appear in no other wrangler file; invocation logs off; `workers_dev` and `preview_urls` off; the Text rule holds `**/*.webmanifest` and `**/*.txt`; no `.invalid` address. And `buyer/src/assets.test.ts`, on the bundle of the dry run under `wrangler dev`: `/buyer.js` and `/site.webmanifest` answer 200 with their types, and the Worker starts without `document`.

---

## 4. The selling tables, in `levuche-app` until 3 GB (M93)

**One database for now.** It is far below the 10 GB limit, and page stats fill it first. The tables, their migrations 0095 to 0101 and the rules for code are 31-data 4.1 to 4.4. This section is what changes outside the code, now and on the day of the move.

### 4.1 Create it

Nothing to create. No `levuche-selling`, no binding `SELLING_DB`, no folder `migrations-selling` before the size report says 3 GB (4.7).

### 4.2 Bindings

None new: app and sites Workers have `DB`. All selling code asks `sellingDb(env)`, which answers `env.DB` (31-data 4.3).

### 4.3 Folder and rules

- `app/migrations/`, numbers 0094 to 0101 as 31-data gives them. A lower number merged later still runs.
- Rules as in app/docs/DATABASE.md, plus: every table about a sale has `seller_id`; a new selling table has no foreign key to `sites`; status words are open; an id from outside is text of 1 to 64 characters (M97).
- A write over both groups: the selling group first, the page group last, each safe to repeat, never in one batch. An event from BuildBase: the work first, its row in `selling_events` last, never a delete (M66).
- Rollback of a migration: a new migration, or Time Travel, which takes the whole database back.

### 4.4 CI and local work

| File | Change |
|---|---|
| `app/src/lib/selling/selling-db.test.ts` | reads every SQL text and fails when one names a selling table and a page table (31-data 4.3) |
| app/src/test/d1.ts, app/e2e/app-patient-d1.mjs, sites-patient-d1.ts | a batch that holds both groups throws |
| app/docs/DATABASE.md, `.claude/skills/app-data` | the two groups, which table is in which, the runbook's place |

No new CI job: "Unit and database tests" covers it, and applies all migrations in order as today.

### 4.5 Deploy

No change in deploy.yml: "Apply database migrations" runs them, before any Worker. **0097 rebuilds eight tables and needs no stop** (31-data 5.2, 0.5): it runs as one step in milliseconds, keeps every row, and the Workers of before go on writing.

| # | Who | Do | Check | Undo |
|---|---|---|---|---|
| 1 | A | `sellingDb()`, its test, the four joins split, both shapes of the tables read. To `dev`, then `main` with the next release | CI | revert |
| 1b | A | The stores that write `seller_id` once the column is there, and `fillSellerIds()` in the 03:00 job (31-data 4.3), **released before row 4**. Without it every new row after 0097 stands without a seller | CI; on dev, after row 4: a test buy, a tip and a free claim each have their seller at once | revert |
| 2 | O | `backfill-seller-ref` on that environment (8.3), or 0097 can't fill `seller_id` | Q10 = 0 | |
| 3 | O | "Run workflow" on Database backup, wait until it's green; Q7 written into `Levuche/ops` | `latest.json` of that hour | |
| 4 | A, then O | the pull request with 0097 and 0099 alone: dev, a day later production | Q7 the same numbers; foreign keys clean; a test buy on dev has its seller; LSC | the tables need none; from the backup if one is damaged |
| 5 | A | a day later Q12, and the first-order fill once more (31-data 5.2, 0.4) | 0; no site found that wasn't known | the nightly job goes on |

The event list is open from then on, so the new webhook events may be ticked (6.4).

### 4.6 Backup

`scripts/backup-database.mjs` and `src/lib/backup-check.ts` change like this:

```ts
// scripts/backup-database.mjs
const TARGETS = {
  production: { database: 'levuche-app', needs: NEEDED_TABLES, notEmpty: ['sites'] },
  dev: { database: 'levuche-app-dev', needs: NEEDED_TABLES, notEmpty: ['sites'] },
};
// In the pull request of 0097: dev's `needs` becomes
// [...NEEDED_TABLES, ...NEEDED_AFTER_0097]. Production's in a second, small
// one, the day after 0097 ran there (I0-16).
// src/lib/backup-check.ts
// Tables a migration dropped on purpose: never compared with last night.
export const GONE_TABLES: readonly string[] = []; // the move of 4.7 fills it
export const NEEDED_TABLES = [
  // All nine are there today.
  'sites', 'pages', 'blocks', 'versions', 'consents', 'sale_confirmations',
  'buyer_consents', 'service_orders', 'selling_events',
] as const;
// Made by 0097. Asked for by target, because the job runs from dev for both
// databases, and production gets the migration later.
export const NEEDED_AFTER_0097 = ['order_origins', 'seller_email_stops'] as const;
export function backupProblems(now, previous, { needs, notEmpty }): string[];
```

`.github/workflows/backup.yml`: the matrix stays as it is; the job gets `environment: backup` and that environment's token and R2 pair (8.2). The script reads and writes the bucket with `scripts/r2-items.mjs` (5.1), not with `wrangler r2 object`. Keys in the bucket: `<target>/<time>.sql.gz` and `<target>/latest.json`, as today.

- **It may never turn red by the merge itself:** 0097 may only run after a green backup (4.5, row 3), so a list that already asked for its tables would stop both.
- **The log is public.** Today the script prints the row count of every table, and its errors print "went from N rows to M" (scripts/backup-database.mjs, end; src/lib/backup-check.ts). With selling live that would publish each night how many orders and consents Levuche has. For **every** target the log says only `<target>: saved, checks passed` or `<target>: check failed, see latest.json and <key> in the bucket`. Counts and the exact problems go into `latest.json` and, when a check fails, into `<target>/<time>.problems.json`.
- After a good production run the job writes `{ "at": "<ISO time>" }` to `levuche-archive/runs/backup.json` (with `scripts/r2-items.mjs`), which is how `/_health` knows the backup is fresh (10.3).
- **`BACKUP_BUCKET` empty must become a failure** (`process.exit(1)`) for the production targets. Today the job is green when nothing is saved (scripts/backup-database.mjs, first lines).
- An export holds up other queries while it runs (DOCS). At 21:30 UTC and these sizes that is seconds. Before an export file passes 300 MB, stream it instead of reading it into one string.

**Somebody must hear it.** GitHub mails a failed scheduled run only to the person who made the workflow or last changed its `cron` (GitHub's docs, "Notifications for workflow runs"), and it switches schedules off in a public repository after 60 days without activity. So the file gets a job like nightly.yml's:

```yaml
  report:
    name: Open an issue when a backup fails
    needs: [backup]
    if: ${{ failure() }}
    runs-on: ubuntu-24.04
    timeout-minutes: 5
    permissions:
      issues: write
    steps:
      - name: Open or update the issue
        env:
          GH_TOKEN: ${{ github.token }}
          RUN: ${{ github.server_url }}/${{ github.repository }}/actions/runs/${{ github.run_id }}
        run: |
          # A public issue: that it failed and where, never a size or a count.
          number=$(gh api -X GET "repos/$GITHUB_REPOSITORY/issues" -f state=open -f labels=ops \
            --jq '[.[] | select(.title == "Database backup failed")][0].number // empty')
          if [ -n "$number" ]; then
            gh api "repos/$GITHUB_REPOSITORY/issues/$number/comments" -f body="Again: $RUN" > /dev/null
          else
            gh api "repos/$GITHUB_REPOSITORY/issues" -f title='Database backup failed' \
              -f body="$RUN" -f 'labels[]=ops' > /dev/null
          fi
```

Check in phase 0: run it by hand once with a wrong bucket name, see the issue, close it.

**One copy outside Cloudflare.** All backups lie in the same Cloudflare account as the databases. Once a month the owner (calendar) takes the newest `production` file and puts it where BuildBase's own dumps are kept, which isn't Cloudflare; then deletes the local copy:

```sh
npx wrangler r2 object get "levuche-backups/production/<time>.sql.gz" --remote --file=app.sql.gz
```

It holds people's data: twelve months are kept there, and after a restore from one of them the erasure list runs (12.6).

New job "Check database sizes" in the same file, on `cron: '30 22 * * 0'` and by hand, with `issues: write`:

| Database | Open an issue at | Then |
|---|---|---|
| levuche-app | 2 GB | **at 3 GB the selling tables move out (4.7, M93)**. `page_stats_daily` above 2 GB alone: it moves to its own database first |
| levuche-selling, once it exists | 4 GB | at 6 GB start a new database by year of order |

10 GB is Cloudflare's hard end for one database. The issue has the label `ops` and one title, and a second week adds a comment, as nightly.yml does. It names the threshold that was passed, never a size: the repository is public.

Restore, and the test of it once per phase on dev: the runbook is 31-data 7.2; 12.6 says when to use it.

### 4.7 At 3 GB: their own database

The steps of the stop itself (off, copy, compare, on, and the way back) are 31-data 5.7. Outside the code, days before:

| # | Who | Do | Check | Undo |
|---|---|---|---|---|
| 1 | O, or A with his yes | `npx wrangler d1 create levuche-selling-dev --location enam`, then `npx wrangler d1 create levuche-selling --location enam`: next to the first database and to where the app runs. No jurisdiction: it can't be added later, and one would split the data over two regimes. Read replication stays off | `npx wrangler d1 info levuche-selling`; both ids on the ticket (not secret) | `npx wrangler d1 delete <name>` while empty |
| 2 | A | app/wrangler.jsonc, top level and `dev`: `{ "binding": "SELLING_DB", "database_name": "levuche-selling", "database_id": "<printed by create>", "migrations_dir": "migrations-selling" }`; app/sites/wrangler.jsonc the same two without `migrations_dir`. Not to pictures, font checker or buyer; a test compares both files | CI | revert |
| 3 | A | `migrations-selling/0001` from `scripts/selling-schema.mjs`; test template and local servers apply `SELLING_DB` after `DB`; backup targets `production-selling` and `dev-selling`; size job; `/_health` `sellingDb` | the deploy's two new steps ran | revert |

```yaml
      # deploy.yml, right after "Apply database migrations (dev)". The same
      # without --env dev after the production step.
      - name: Apply selling database migrations (dev)
        run: |
          [ -d migrations-selling ] || exit 0
          npx wrangler d1 migrations apply SELLING_DB --remote --env dev
```

From the start of the stop until the old tables are gone nothing else goes from `dev` to `main`; a hotfix is made from `main` on a `hotfix/` branch. When they go, their names go into `GONE_TABLES` in the same pull request, or every backup after it fails with "went from … rows to 0".

---

## 5. Text archive, delivered files, erasure list

### 5.1 Buckets

| # | Who | Do |
|---|---|---|
| 1 | O, or A with his yes | `npx wrangler r2 bucket create levuche-archive-dev --location enam` and `npx wrangler r2 bucket create levuche-archive --location enam`. No public access, no custom domain, no lifecycle rule |
| 2 | O | `npx wrangler r2 bucket lock add levuche-archive legal-forever legal/ --retention-indefinite` |
| 3 | O | `npx wrangler r2 bucket lock add levuche-archive service-files-14d service-files/ --retention-days 14` |
| 4 | O | `npx wrangler r2 bucket lock add levuche-archive erasure-forever erasure/ --retention-indefinite` |
| 5 | A | binding `{ "binding": "ARCHIVE", "bucket_name": "levuche-archive" }` in app/wrangler.jsonc and app/sites/wrangler.jsonc, `levuche-archive-dev` in `env.dev`. No locks on dev, so tests can clean up |

**No timer ever empties this bucket** (M52): no lifecycle rule, and no job that deletes by age. Something leaves it only because a person's data must be erased (5.3).

Why a bucket of its own: `levuche-backups` removes everything after 90 days (LIVE). A lock on `levuche-files` would stop creators from deleting pictures.

Undo: remove the bindings; an empty bucket can be deleted; a locked object can't, until its rule is taken off by an administrator.

**Order** (I0-14, I0-17, I0-36): buckets and the two locks on `service-files/` and `erasure/` first; then the fill of `legal/` on dev, then on production; **the lock on `legal/` last**, when 31-data 0.6's check is green in production (every hash in `consents` opens). A wrong key can't be taken out once it is locked for good.

**The tokens** (8.2). A token that may edit R2 for the whole account may also take these locks off. So no token in GitHub has "Workers R2 Storage: Edit" (Admin Read & Write). Each place gets an R2 key pair with **Object Read & Write** ("Workers R2 Storage Bucket Item Write") on the buckets it needs, by name: it reads, writes and lists items and can't touch a bucket's settings (DOCS: R2, API tokens). Buckets, locks and CORS are set by the owner from their own terminal.

**Such a pair doesn't work with `wrangler r2 object`.** Wrangler uses Cloudflare's REST API, and there an item right answers 401 or 403; it is only for the S3 way in (DOCS: R2, Troubleshooting, "Object-level API tokens fail against the REST API"). So every script in GitHub uses one small helper, `scripts/r2-items.mjs`: `get`, `put` (with `If-None-Match: *` where 5.2 asks for it), `list`, `remove`, signed with `aws4fetch` (a dev dependency without any of its own), host `https://<account id>.r2.cloudflarestorage.com`. It reads `R2_ITEMS_KEY_ID` and `R2_ITEMS_SECRET`. The commands with `npx wrangler r2 …` in this file are for the owner's terminal, signed in by browser.

### 5.2 `legal/` and `policies/`: every text someone agreed to

| Item | Value |
|---|---|
| Key | `legal/<hash>.json`, the same in `levuche-files` and `levuche-archive` |
| **The hash, one recipe a kind** | **Levuche's own texts, tick-box sentences too: `legalTextHash(body)`** (app/src/lib/selling/seller-terms-text.ts:69): line ends made `\n`, trimmed, UTF-8, SHA-256, lower-case hex. Over the body alone, no title, no front matter. It is what stands in `consents.text_hash` today and in app/src/lib/selling/decisions.ts:190. **Sellers' policies: SHA-256 over the UTF-8 bytes of `JSON.stringify({ title, body })`**, keys in that order. No other recipe exists, and neither ever changes. To test: the body `Hello\r\nworld ` and a line end gives `46e0ea795802f17d0b340983ca7d7068c94d7d9172ee4daea37a1ab1168649ec`; `{ title: 'Refunds', body: 'Ask within 14 days.' }` gives `99ae8a76dff2e3fd408d1f1979cb623c79d03154191841ee88658a597cb21403` |
| Body | `{ recipe: 'legal-body' \| 'policy-v1', slug, version, locale, title, body, firstShownAt }`. A reader works the hash out again with the object's `recipe` and refuses the text when it differs from the key |
| What goes in | only Levuche's own: Seller terms, Buying from a creator, booking, goods and affiliate terms, each tick-box sentence. **No text of a seller** (next table) |
| Written by | the app, **before** the version can be shown or agreed to: first `ARCHIVE`, then `FILES`. If either write fails, the publish fails with a plain error |
| How | read first; write only when it isn't there (`onlyIf: new Headers({ 'If-None-Match': '*' })`; Cloudflare documents `*` for that header, not for the plain field `etagDoesNotMatch`). `put` answers `null` when the object was there. A lock refuses an overwrite, and the code treats "already there" as done |
| Read by | SB-13 "as it was when you bought", and the nightly check |
| Deleted by | nobody. `delete-site.ts` and the purge must never touch `legal/`; a test says so |

**Sellers' own policies are kept apart** (M81), because they can hold a person's name, home address or phone number (app/src/lib/policies.ts:131 to 146):

| Item | Value |
|---|---|
| Key | `policies/<hash>.json` in `levuche-archive` only, recipe `policy-v1`. **No lock** |
| Written | when the first order is made under that text (30-api C44, step 1, and the hourly catch-up when that failed). Not at publish: a policy nobody bought under is only in `policy_versions` |
| Read by | the order page: `policies/` first, then the `policy_versions` row, hash checked (30-api C45) |
| Deleted | with the site when it never sold (there is nothing here then). After a sale it is kept with the order's books; staff can remove one on a proven request (`removePolicyText`): the object goes, the row's body is emptied, the hash stays, and SB-13 says that the text was removed (50-messages) |

**Checked at every deploy** (8.3): `scripts/archive-terms.ts` (30-api C45) goes through every hash and sentence the code names.

| Text | Where the script reads it |
|---|---|
| Seller terms, fans' terms, Buying from a creator and the other legal pages | BuildBase Docs, `GET /api/docs/path`, with the environment's `BUILDBASE_API_TOKEN` (app/src/lib/selling/seller-terms-text.ts:87). The code holds only version and hash (decisions.ts:180 to 206) |
| Tick-box sentences | the words files in the code. The script imports only files without `@/` paths, since Node runs it as it is |

| It finds | It does |
|---|---|
| The hash is in the archive | nothing |
| Not there, and the text read has that hash | writes it, `ARCHIVE` then `FILES` |
| Not there, and the text read has another hash or doesn't exist, **and the hash is new in this commit** | fails the deploy: people would agree to a text nobody can show later |
| The same for a hash that was there before this commit | warns. The nightly job's `missingTerms` alerts (5.3), and a hotfix isn't held up |
| R2 or BuildBase doesn't answer | warns and goes on |

"New in this commit": the hashes in decisions.ts now, less those in `git show HEAD^:src/lib/selling/decisions.ts`, so the checkout needs `fetch-depth: 2`.

One-off in phase 0: `scripts/archive-legal.mjs` (31-data 5.2, 0.6) puts every version of Levuche's own terms in use today into the archive. BuildBase Docs holds only the newest version of a page: an older one (Seller terms 1.1) comes from the doc's history or the website's repository, and is taken only when its hash fits website/content/legal-versions.json. Check: every hash in `consents` opens. Dev first; the production lock comes after the check (I0-36).

### 5.3 `service-files/`: custom work delivered to a buyer

Today these files exist once (app/src/lib/selling/service-progress.ts:105). The 04:00 cron on the sites Worker:

1. Lists `service-files/` in `FILES` and in `ARCHIVE` side by side, 1,000 names at a time, both in name order.
2. Copies what `ARCHIVE` lacks, at most 500 files a run; the rest the next night. The body is streamed, never held in memory.
3. Deletes from `ARCHIVE` only the files that an entry in `erasure/` names (5.4), once their 14 days of lock are over. That is how an erasure reaches the copy: within 15 days, inside the month privacy law gives. **A file that is gone from `FILES` for any other reason stays in the archive** and is counted as `onlyHere`, unless `removed/<file id>` says our own code took it away: when a seller replaces or deletes a delivered file, the app writes that small marker (`{ at }`, no lock) before it deletes from `FILES`. So `onlyHere` is a loss to look at, not something to copy back by itself; 12.6 has the command that puts one back.
4. Opens each terms hash used that day (from `consents`, `buyer_consents`) in `ARCHIVE`, under `legal/`, and each policy hash of that day's orders under `policies/`.
5. Writes `runs/<yyyy-mm-dd>.json` in `ARCHIVE` (no lock) with the numbers below, and compares with the newest run before it: a cron keeps nothing else between two nights.
6. Logs one line: `{ "message": "Archive", "copied": 0, "removed": 0, "left": 0, "onlyHere": 0, "missingTerms": 0 }`. `missingTerms` above 0, `onlyHere` higher than the night before, or a failed run, is also a `console.error` with a fixed sentence, which the Monitor of 10.2 reports each time.

Workers Paid gives a run of a daily cron up to 15 minutes of CPU, far more than this needs.

### 5.4 `erasure/`: so a restore doesn't bring people back

`erasure/<yyyy>/<mm>/<runId>-<part>.json` (the ids of `buyer.erased`, also when the hourly catch-up found the run by itself, 30-api C34) holds `{ at, orderIds, sellerIds, fileIds }` and no name or email. **One object for each part of a run, written once and never overwritten**: the lock of 5.1 refuses a second write, and the code goes on with the `fileIds` that are there (30-api C34); `fileIds` are the ids under `service-files/`, never a file's own name. The app writes it when `buyer.erased` arrives (phase 1), and deletes the files from `FILES` alone; the archive's copies go by the nightly job (5.3, step 3), since R2 refuses to delete them in their first 14 days. After any restore the list is run again (12.6).

### 5.5 What isn't copied

Pictures (`files/`): a lost picture hurts a page, not a buyer; the cost of a full copy grows with every upload. Products' own download files live in BuildBase's storage, not here.

---

## 6. BuildBase console

One organization with production and one environment, `development`. Pick the environment at the top of the console **before** every change: the screens look the same. Each row says dev and production apart. All steps are O unless a row says A may do it "with his yes" through the console connection, one approval a call.

### 6.1 Plan and limits (read first, phase 0)

Place: Settings > Billing (Organization). Closed to agents. Write each number into this table and into app/docs/DEPLOY.md.

| Limit (BuildBase's name) | We need at least | Because |
|---|---|---|
| `max-transactional-emails-per-day` | see 10.5 | receipts must always go out |
| `max-oauth-clients` | 12 in production | today's clients and the buyer client |
| `max-api-tokens`, `max-api-roles` | 6 and 6 per environment | 6.3 |
| Checkout starts a day for the whole app (`checkoutLimits`, C38) | 100,000 | it only alerts, at a fifth of it. A seller's number (300 an hour, 2,000 a day) refuses nobody either: above it every start needs a passed check. Only a visitor's own number refuses (10 a minute, 60 an hour, 200 a day) |
| `max-item-types` | 10 | 6 now, 9 after phase 5. The code's own note says 10 on the three smaller plans (os/packages/shared/src/constants/plan-features.ts:874) |
| `max-affiliate-programs` | 3 | our own only; sellers' programs aren't counted (same file, :884) |
| `max-events-per-endpoint` (BuildBase keeps it off the plan page: read it from what the endpoint accepts when all of a phase is ticked on dev) | 44 | 6.4 ends at 44 |
| `max-end-users` | no limit, or ten times today | every buyer who signs in is one |
| White-label (hide badge, custom CSS) | wanted | the badge and the dark theme of the sign-in page |

If a number is too low, that phase waits for the plan change. It's the owner's purchase.

### 6.2 Sign-in clients

**Outside agents.** Authentication > Settings: look over the registered clients now and then. Undo: an agent registers again by itself.

**The buyer client (phase 2).** Place: Authentication > Settings tab > Create.

| Field | Development | Production |
|---|---|---|
| Title (seen by us only) | Levuche buyers (dev) | Levuche buyers |
| Type, kind | normal, app | same |
| Application token and profile address (required, unused) | `https://buyer-dev.levuche.com/` | `https://buyer.levuche.com/` |
| Redirect addresses | `https://buyer-dev.levuche.com/api/auth/callback` and, for a laptop, `http://localhost:8788/api/auth/callback` | `https://buyer.levuche.com/api/auth/callback` only |
| Ways in | email and passkey. **No guest, no password, no Google** at first | same |
| Email as | code (see 6.5) | code |
| **Access** (new field, M6) | `buyer` **before the first person signs in** | same |
| Tags (GA4, Meta and others) | none | none |
| Sign-in address | default | default, `auth.levuche.com` |
| Trusted device and session length | the organization's: 30 and 90 days | same |

- PKCE (`requirePkce`) stays **off**: BuildBase's `auth/request` takes no challenge today, and the setting is read only by its OAuth routes (30-api C41). The secret and `state` hold (M35, 3.4).
- There is no sign-out address on a client. The site's own `/signed-out` serves.
- Copy the secret once, straight into `wrangler secret put` (9.3). It is shown once.
- `access` can't be changed for a running session, so set it when the client is made (I2-05), and never create this client in production before BuildBase's `access` is live there.

| Who | Check | Undo |
|---|---|---|
| O | the list shows one redirect (two on dev) and access `buyer`; signing in works; the same session on `GET /api/v1/public/workspaces` answers 403 `CLIENT_NOT_ALLOWED` | delete the client; the buyer site then shows "busy" at sign-in, nothing else is touched |

**Its look and words.** User management > Access > Branding > "One app's own look", and "Words on the page" with the app picked. Values: 20-design (name "Levuche", logos, `#24257A`) and 50-messages (title, line, panel). Check: "Open the live page". Undo: clear the boxes, and the organization's look is back.

### 6.3 API keys: from one to five

Five keys per environment, each with its own role, fit the plan's 6 and 6 (6.1). Today one admin-role key per environment is used by app, sites, website and GitHub (LIVE). Place: Settings > API roles, then Settings > API keys. Type: always **App-server key**. The key must be made by the owner: when a person leaves the console, every key they made is revoked (os/docs/content/console/team-and-roles.mdx:141).

| Role and key | Secret's name, where | May | Phase |
|---|---|---|---|
| `levuche-buy` | `BUILDBASE_BUY_TOKEN`, sites Worker | create `marketplace_orders`, nothing else | **0** |
| `levuche-sites` | `BUILDBASE_API_TOKEN`, sites Worker | **Read `marketplace_orders`, no update.** Read and update **`marketplace_order_links`** (new narrow grant, C37): the guest calls `SRV/guest/orders/…`, which ask for the order's own link too, and sending a receipt again to the order's own address. Read `marketplace_grants` (Your purchases); **read `marketplace_items`** (shipping rates on the buy page, os/server/src/routes/v1/server/commerce-shipments.ts:146: without it no shipped product can be bought); read `marketplace_sellers`, and update it **only for a seller's links** (C24) and `close-abandoned` (C2: a seller whose site was deleted and whose items are all archived); read `marketplace_erasures` (catch-up, C34); read `marketplace_session_ends` (C58, phase 2); read **and update** `marketplace_affiliate_programs`: reading a fan's programs, and pausing or resuming for terms with `SRV/affiliates/terms` (30-api C57; the nightly terms step and `FanTerms` both run here). Update alone reaches nothing else: approving, pausing and resuming by hand ask for create, a ban for an owner's right; create `emails_api_sends`; read `workspaces`, `users`, `docs` | 1 |
| `levuche-app` | `BUILDBASE_API_TOKEN`, app Worker | the row above without `marketplace_session_ends`, plus **`marketplace_staff` read, update** (new grant, C39, M74: opening one order, finding one, deciding, hiding, pausing, closing, a new link); read `marketplace_settings` (the fee page, C24); read, create, update, delete collections' records; create, read `assets` | 1 |
| `levuche-content` | `BUILDBASE_API_TOKEN`, website Worker and both GitHub repositories | read content, collections, docs; create, read, update `docs`, `docs_folders`, `docs_tags`, `assets` | 1 |
| **`levuche-scripts`** | `BUILDBASE_SCRIPTS_TOKEN`, GitHub environments `development` and `production` of Levuche/app, nowhere else | read `marketplace_orders`, `marketplace_sellers`, `marketplace_erasures`; nothing else. For "Run a data script" (8.3): the backfills and the middle of a restore (31-data 7.2, step 6), which the content key may not read | 1, with the split |

- **Why the buy key comes first:** buying then has room of its own.
- **No key of ours ever holds `marketplace_refunds`.** BuildBase asks for it before money goes back (os/server/src/routes/v1/server/commerce-orders.ts:110 to 117), so no Worker can refund by itself.
- **No key of ours holds update on `marketplace_orders`.** `marketplace_order_links` was made so that the sites Worker doesn't need it.
- **What stays open until I1-11** (all of Release 1): one key with an admin's role is in every Worker, the public sites Worker too. A hole there could read every buyer and refund. The owner says yes to that knowingly (70-work 1A.2), and the split comes at once on the day a hole in a Worker is found. The scripts of Release 1 run with the same key.
- **`marketplace_staff` stands only on the app's key.** The sites Worker serves every creator's page; a hole there must not open an order, hide a message or close a seller. Until I1-11 one admin-role key is in every Worker, so staff pages stay off in production until the keys are split.
- Code (I0-31): `sites/src/buy.ts` uses `BUILDBASE_BUY_TOKEN` for guest checkout and the referral click (`…/guest/referrals/click`), and falls back to `BUILDBASE_API_TOKEN` when it is empty. Shipping rates stay on `BUILDBASE_API_TOKEN`: that call reads `marketplace_items`, which the buy key may not. So the secret can come after the code, and its removal is the undo.
- The exact grants above come from app/docs/DEPLOY.md, "The Buildbase API key", and haven't been tried one by one. On dev: give the role, run the live checks of 60-tests 3.4 and **one test buy of each type with the split keys, a shipped one included**, add what a 403 names, write it here.
- Pausing a seller gets a server route of its own in phase 1 (30-api C24, C39). Never put an Admin key in a Worker.
- Ends: production keys get an end date one year on, with a calendar entry a month before. A key without an end is how the dev key's end on **March 11, 2027** became a surprise.

**Server key limit (phase 0, BuildBase code).** Buying, the guest routes and lists each get room of their own (30-api C26). Check: 400 calls in a minute on dev get no 429. Undo: the old number is a setting.

**Checkout limits (phase 0, BuildBase code, C38, M72).** Counted per seller and per visitor:

| Number | Over it |
|---|---|
| One seller: 300 an hour, 2,000 a day | **nobody is refused.** Every start at that seller needs a passed check, and a passed start doesn't count towards the seller's number. The alert goes out |
| One visitor (`addressBucket`): 10 a minute, 60 an hour, 200 a day | the check; after it 20 more an hour. Over that the only flat no: "Try again after {time}" |
| The whole app: 100,000 a day | nothing but an alert, at a fifth |

The check is a page of the sites Worker with Cloudflare's Turnstile in its own frame, and always the line that waiting helps too. That page alone gets `script-src https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com` in its policy, and the Worker asks Turnstile's `siteverify` before it goes on.

**On a creator's own domain the box can't draw**: a widget runs only on names it lists (a name covers all below it), 10 a widget on the free plan, and "any hostname" is Enterprise only (DOCS: Turnstile, Hostname management). So there the page has no box: its form keeps what was typed and posts to `https://<handle>.levuche.page/buy/<block>/check`, which takes only that site's own live domain as `Origin`, creates nothing, and draws the form with the check. The next press stays on levuche.page. `/buy/*/check` is never sent on to the own domain (C38).

Needs a widget (I0-34) and the names in 9.2. Check: 60-tests' flood test, also on an own domain, and: one seller, five addresses over the number, a real buyer still pays. Undo: `checkoutLimits` off.

### 6.4 Webhook events

Place: Settings > Webhooks > our endpoint > Events. One endpoint per environment, to the app's `/api/webhooks/buildbase`. **Dev first, production only after the release that takes the event.** Check for every row: make it happen, then Logs shows 200. Undo: untick.

| Events | Dev | Production | Phase | What Levuche does with it |
|---|---|---|---|---|
| order.paid, order.refunded, order.disputed, order.fulfilled, payout.paid, payout.failed, seller.status_changed | on | on | today | notices, service work |
| addon.revoked, addon.expired, payment.refunded, user.deleted, workspace.deleted | on | on | today | sites offline, clean-up |
| user.registered | **untick** | off | 0 | nothing: make both alike |
| affiliate.joined | tick after 0097 is on dev | tick at I2-13 | 2 | tells the seller a fan waits (app/src/lib/selling/fan-waiting.ts:21) |
| **dispute.evidence_due, dispute.updated** (second is new), **order.fraud_warning** | tick after 0097 is on dev (I0-15) | tick at I1-09 | 1 | "To do" on SS-01 and SS-03, SS-20. The emails are BuildBase's (M9) |
| **order.part_paid, order.part_failed** | tick | same | 1 | a deposit's rest came, or was refused: service work, S-04d, S-04e, B-45 |
| **order.refund_failed** (new) | tick | same | 1 | "To do" |
| **seller.closing, seller.reopened, seller.closed** (new) | tick | same | 1 | the site's own closing columns, S-42 (30-api C43) |
| **buyer.erased** (new) | tick at I1-03, once `eraseOrders()` is on dev | tick at I1-08, after I1-07 | 1, **Release 1**, before the nine others | deletes answers, tips and delivered files, writes the erasure list (5.4) |
| order.shipped, return.requested, return.updated | tick | same | 3 | Inbox |
| message.created | tick | same | 3 | Inbox count. Never the message text |
| booking.confirmed, booking.cancelled, booking.rescheduled | tick | same | 3 | Inbox, calendar |
| order_request.created, order_request.updated, order_request.due, order_request.escalated (new) | tick | same | 3 | Inbox count, "To do", the staff list |
| workspace.owner_changed, user.email_added, user.email_removed, user.email_changed (new) | tick | same | 4 | seller, team and terms after a handover; the app's own copies of an address |
| item_subscription.created, item_subscription.renewed, item_subscription.payment_failed, item_subscription.canceled, item_subscription.ended, item_subscription.access_revoked | tick | same | 5 | memberships on SS-08, SS-18 |

Together 12 today, 22 after phase 1, 23, 34, 38, and 44 after phase 5. What each carries, and what repairs a lost one, is 30-api 6.2; the two tables name the same events, and a test compares 30-api's `SELLING_EVENTS` with what is ticked on dev. **Never ticked, because nobody listens:** order.created, shipment.updated, booking.updated, every grant event, affiliate.approved, affiliate.status_changed, every commission event, payout.created, order.refund_settled, order.payment_mismatch, checkout.flood, seller.bank_changed, order.link_replaced, order.buyer_changed, affiliate.payout_destination_changed, affiliate.share_decided, affiliate.payout_returned, ticket.checked_in, event.changed, event.cancelled, course.lesson_added. Those that never leave BuildBase (`order.late_answered`, `shipment.sent` and the others) are 30-api 6.2's last list.

Two bounds to know (os/docs/content/webhooks/overview.mdx, "Limits"): 240 deliveries a minute for the whole organization, then the rest are "throttled" and must be sent again by hand; and 5 tries over 2.5 minutes, then nothing. So the hourly catch-up (1.5) is what makes the notices whole, and no email depends on a webhook.

`selling_events` had a closed list of event names (app/migrations/0055_selling_events.sql:17); migration 0097 opens it (31-data 4.3). **So no new event is ticked in an environment before 0097 and 0099 are live there (4.5).** Ticked earlier, BuildBase's delivery would answer 500 and, after an hour of failures, switch the endpoint off. This holds for `affiliate.joined` too.

How an event is taken (M66, 30-api C46): signature and time, then the work with steps that can each run twice, then the row, then 200. A failure in the work answers 500 and leaves no row, so BuildBase tries again; the hourly catch-up looks for the missing row.

### 6.5 Sign-in page and security

| Setting, place | Development | Production | Phase | Check | Undo |
|---|---|---|---|---|---|
| Email method: Authentication > methods | **link → code**. Changes app-dev too | code already | 2, before the buyer client | app-dev sends a code | back to link |
| Terms, Privacy, Help links: Branding > Links | the terms, privacy and help pages on levuche.com | same | 2 | the foot of the sign-in page | clear |
| Panel headline and line for the organization | words that fit creators and buyers (50-messages) | same | 2 | live page | old words, kept in design/brand |
| Hide badge; custom CSS: Advanced | if the plan has white-label | same | 2 | live page, dark theme | switch off |
| Bot check | on, with Turnstile's test keys or its own widget | on, own keys | 2 | a sign-in still works in a private window | off |
| Free workspaces per person, removing unpaid ones | **leave off** | **leave off** | always | | It counts a site as free until it has a *plan*. Levuche sites hold add-ons, so it could remove paid ones (INFERRED) |
| Account deletion: "refuse when the person holds paid grants" | off | off | 2 | a buyer can ask for deletion (FL-19) | on |
| **Slack's webhook address** (Settings > Slack; BuildBase code) | hidden from agents | same | 0, Release 1 | an agent's read of the settings, with "Secret values" on and off, shows `slackWebhookSet: true` and no address; the save's own answer neither; the owner's test message still arrives | a revert. See below |
| `workspaceOnboarding` | none | none | | the buyer site must never load the SDK's provider, which may make a workspace | |

**Slack's address** (RI-23): no answer holds it any more, only whether one is saved.

### 6.6 Selling settings

Place: Billing > Selling > Settings. "Policies" is the card "Buyers, payouts and records".

| Setting | Development | Production | Phase | Why, or what breaks |
|---|---|---|---|---|
| Seller is, shape, seller's Stripe dashboard (full), who pays Stripe | leave | leave | never | locked after the first seller |
| Fee 5%, given back on refund, never more than $149 a year from one page, then 0% | leave | leave | | the Fees page names it |
| **Order page: the address printed in every receipt (M91)** | `https://dev.levuche.com/order` | `https://levuche.com/order` | **0** (I0-38) | our own plain door, which sends on to where the order page stands (30-api C63, 2.2). Never `levuche.page` itself again: strangers publish there, and a marked domain would end every old receipt. Without any address no receipt is sent (os/docs/content/billing/orders.mdx, "The receipt"). Set it only when the door answers. Undo: the old address; both open |
| Buyer terms link | **`/pack-terms` → `/buying-from-a-creator`** | right already | 0 | dev shows the wrong page |
| Payout hold after a new address | **0 → 72 hours** | 72 | after the payout test, 2 | |
| Confirm a new payout address by email | **off → on** | on | same | |
| Sellers' affiliate programs | on; after the test: up to 50%, 90 days, PayPal only, **hold at least 30 days** | **off → on** with the same limits | 2, last | needs PayPal (7.2), fans' terms published, O9 |
| Lost dispute | charged to the seller | same | | |
| **Who may see what in selling (new; three settings, 1.8)** | on | on | **0** | M53. Details are with the team |
| **What moves money needs a person (new, `personOnlyMoney`)** | on | on | 1, **Release 1** | M75, C59 |
| Give the fee back on a lost dispute (new) | on | on after O4 | 1 | M24 |
| Refuse the team's own purchases (new) | on | on | 1 | M19 |
| Country and tax on every order (new, `recordTax`), and who sold it (new, `sellerAtSale`: legal name asked, address for goods) | on | **on, before any other phase 1 setting**: orders before them can't be repaired. `sellerAtSale` only once the app with the SDK's `sellerDetails` is live there (C54): else no new creator can start selling | 1 | M11, M76, C54 |
| What an order's link shows after 24 hours (new, `maskOrderLinks`) | on | on | 1 | M64, C27 |
| Kept seller names (new, `reservedSellerNames`) | set | set | 1 | C24 |
| Files open again when a refund fails (new, `restoreAccessOnFailedRefund`); all the money back after the seller moved a call (new, `cancelAfterSellerMove`) | on | on; the second in the same hour as B-33's new words (M41) | 1 | C7, C36 |
| Room for buyers at the till (new, `checkoutLimits.holds`) | on | on | 1 | C38 |
| An admin may answer a dispute in Levuche (new, `terms.disputesInApp`) | with `DISPUTES_LIST` | with `DISPUTES_LIST` | 1 | C6: until then S-20 sends an admin to the owner |
| Closing, seller notices, buyers' refund emails, files end with the account, memberships end with it (new) | on | on, one a day | 1 | M8, M9, M23. In Release 1 `windDown` only refuses to delete what sold (C1, "Before closing exists"); it needs `first_order_at` right on every site (I0-16) and the app's half live |
| Addresses of the seller's screens, for the buttons in emails (new, `terms.sellerScreens`), and Levuche's own mailbox (`terms.supportEmail`, set in **phase 0** with `checkoutLimits`) | app-dev's | app's | 1 | an empty one leaves its button out; without the mailbox no alert and no L- message goes. **In Release 1:** `order` = `https://app.levuche.com/sites/{workspaceId}/selling/orders` (the list: one order has no address of its own before SS-09's page), `dispute` empty, because S-20 then leads to Stripe's own page of that dispute (`dashboardUrl`, C3), all others empty. The rest is filled in when each screen is live |
| One PayPal address per person, fans' emails, country and legal name before the first payout (new, `payeeDetails`) | on | on, before sellers' programs | 2 | M14, M77, C56 |
| A new link for one order (new, `replaceableOrderLinks`): staff's, then the buyer's and the seller's button | on | on with the release | **1** | C12 |
| The rest of a deposit only after delivery (new, `depositAfterDelivery`), last day 7 days | on | on | 1 | M58, C60 |
| Large sellers of goods are counted (new, `largeSellerCheck`) | on | **on before `physical` is published**; not built before that (M96) | 1 | C61, lawyer |
| Checkout limits per seller and visitor (new, `checkoutLimits`), after the widget is there (I0-34) | on | on | **0** | M72, C38, 6.3 |
| Hide contact details and links in messages (exists: `maskContactDetails`, os/packages/shared/src/utils/messaging.ts:255; off) | **off, knowingly** | off | 3 | the order page and the receipt show the seller's address anyway (C27). What protects people is in the emails: a web address in someone's words is shown as [link], and the full text only on our page (30-api C11, 50-messages) |
| Requests, guests' messages, corrected email, Buyers list (new) | on | on after O2 | 3 | M12, M18, M20, M60 |
| Owner change (new) | on | on | 4 | M42 |
| Access while a dispute is open | kept | kept | | |
| Unfinished checkout emails | off | off | | not in this plan |
| Unpaid checkouts deleted after 90 days (new) | on | after the owner's yes | 5 or later | data size only |
| Memberships' failed-payment emails, days of grace | on, 7 days | on, 7 days | 5 | |
| Tax | seller chooses | same until O3 | 6 | |
| Currencies | USD | USD; + EUR, GBP | 6 | |
| Seller countries | 38 | 38 | | India, Brazil, Mexico aren't offered to sellers. The start screen says so (SS-02) |

The keys behind the new rows are in 1.8. Every new row is an option that starts off (M26), and is turned on for dev, checked, then for production. Check for each: read the settings back, then one test order on dev. Undo: the old value.

### 6.7 Item types and programs

Place: Billing > Selling > Item types. A type is published as a version and never edited; keys never change.

| Type | Development | Production | Phase |
|---|---|---|---|
| `download`, `tip`, `free-download` | v5, v3, v1 | v4, v2, v1. Bring to the same content, then publish | 1 |
| `call`, `physical`, `service` | v1, v1, v3 | published one at a time, each with its own terms | 1, after O10 |
| `ticket`, `membership`, `course` | make | publish after their own tests | 5 |

What must be true first, by type:

| Type | Besides its terms |
|---|---|
| `call` | the under-18 line stands on the buy page and in the terms; one real call paid, moved and canceled |
| `physical` | tax rules · late parcels live: B-08 and its silence rule (C30, M57) · `largeSellerCheck` on and the report reason for goods (C61) · seller's address asked at onboarding (M76) |
| `service` | `depositAfterDelivery` on |

Order for a type in production: terms live 30 days earlier, the app's code live, type published, one real order by somebody outside that site's team (M19), then the product type shows to sellers. Undo: retire the type; orders made with it go on working.

Our own affiliate program: Billing > Selling > Affiliates. Development back to hold 30 days, least $25, joining by approval after the payout test; production stays 30%, 30 days, $25.

### 6.8 Email: sender, tags, templates, switches

| What, place | Do | Phase | Check | Undo |
|---|---|---|---|---|
| Merge tags: Messaging > Merge tags | fill App Name (`Levuche`), support address (the one on levuche.com's contact page), terms, privacy, `{{companyAddress}}`. Empty in both environments today (LIVE), and an empty tag prints nothing | 1 | send each changed template to ourselves | clear |
| Sender: Messaging > Sender accounts | reply address = Levuche's support. Order mail gets the seller's own reply address per message once BuildBase has the field (30-api) | 1 | reply to a test receipt | old value |
| Templates: Messaging > Templates | each environment has its own copy. Source is `design/brand/email/html/content/<id>.md`, built with `build.py`. Never edit only in the console | each phase, per 50-messages | HTML and plain text say the same | the template's earlier text, kept in `design` |
| **Choices inside templates** (M51): `{{#if name}}` and `{{#each name}}` in subject, HTML and plain text, HTML and plain text saved as one (50-messages 1.9, E1 and E3) | BuildBase code, before any new order email is written. Nothing to set; a template without them reads as today | **0** | a dev template with both, sent with the field full and empty: no empty line, nothing of `{{` left | revert; no template may hold a block yet |
| New seller notices: Messaging > Notification events | per 50-messages, by M9: new sale, to do, refund, dispute opened, due and closed, payout failed, selling paused or closed. **On from the start**; free claims off (O7) | 1 | one of each on dev | switch the event off |
| New buyer notices | refund, refund failed, order refused for the country, closing | 1 | same | same |
| Request, message, return notices | | 3 | same | same |
| `news` as a kind of its own | so its share of the day is capped (10.5) | 1 | the cap holds on dev | |

Two things agents get wrong here: the plain-text part is saved apart from the HTML and is still sent, so change both; and addresses with `+test@` are never mailed on dev, they land in BuildBase's own test inbox.

### 6.9 Service side of BuildBase (saas-os/os, one server for every environment)

Dev and production are tenants of the **same** BuildBase server. A BuildBase release is always a production release for Levuche. That is why every new thing is an option, off by default (M26).

| Setting (GitHub, saas-os/os) | Value | Phase |
|---|---|---|
| `ORDER_LINK_LEGACY_SECRET`, `ORDER_LINK_KEYS`, `ORDER_LINK_SIGN` | 9.5, in that order | 0 |
| `AFFILIATES_PAYPAL`, `LIVE_SELLING_PILOT` | read today's values; PayPal must be on for 7.2 | 0 |
| `EMAIL_ORG_DAILY_MAX` | leave. Use the plan's number | 0 |
| **New names must also be added to the list in `.github/workflows/docker-server.yml`** (from line 355). A name the code reads but that list omits is simply empty, with no error | | every phase |

---

## 7. Stripe and PayPal

### 7.1 Stripe

Nothing new is needed in Stripe for phases 0 to 4: the live key, Connect, and the webhook with 21 events are in place in both modes (LIVE). BuildBase opens Stripe's own screens for sellers, the disputes list included (os/server/src/payment/stripe/connect/seller-account.ts:347).

| # | Who | Where | Check it says | Phase |
|---|---|---|---|---|
| 1 | O | Settings > Connect > Branding | Levuche's name, icon, `#24257A` | 0 |
| 2 | O | Settings > Business > Public details | company name, support address, levuche.com | 0 |
| 3 | O | Settings > Team | two-step sign-in for everyone; nobody who doesn't need it | 0 |
| 4 | O | Settings > Communication preferences | disputes, failed payouts, account updates on | 0 |
| 5 | O | Settings > Connect > Payouts, Risk | 1099 forms: Stripe files when it bills the seller (os/server/src/payment/stripe/connect/types.ts:126) | 1 |
| 6 | O | Emails to buyers | **off** for sellers' payments, or a buyer gets two receipts | 0 |
| 7 | A, dev | Stripe's named test methods: `pm_card_createDispute`, `pm_card_createDisputeInquiry` (the bank only asks) and the others of 60-tests 1. No card number in any file | SS-20 shows Stripe's list; a won and a lost case close right | 1 |
| 8 | O | Tax | registrations and Stripe Tax only after O3 | 6 |

Undo for 1 to 6: set the old value. Closing a site never closes its Stripe account (31-data, wind-down).

### 7.2 PayPal (fans and affiliates, M14)

| # | Who | Development | Production | Check | Undo |
|---|---|---|---|---|---|
| 1 | O | PayPal sandbox business account | PayPal **Business** account in the company's name, USD balance, two-step sign-in | sign in | |
| 2 | O | developer.paypal.com > Apps: REST app with **Payouts** on | the same under Live. PayPal may have to approve Payouts: ask early, it can take weeks | "Payouts" is ticked and active | |
| 3 | O | webhook in that app: address shown by BuildBase, events `PAYMENT.PAYOUTS-ITEM.*` | same, production's address | | |
| 4 | O | BuildBase, environment development: Billing > Selling > Settings > PayPal for affiliates: client id, secret, webhook id, Save, **Test** | same in production | Test says OK | remove the details; earned money waits |
| 5 | O | 6.6 on dev: hold 0 and no confirm, for the test only | never | one $1 share reads Paid | set 72 hours and confirm back **the same day** |
| 6 | O | | **Fans' money is kept apart** (M78): the PayPal account of row 1 holds fans' shares and nothing else of ours. A bank account beside it is allowed, but the daily check can't see it, so a sum there counts as missing until it is moved. Once a week move into it everything owed: held, ready, on review, and waiting for an address or tax details. Before a run it must be in PayPal. The run is daily at 06:17 UTC; a run without money fails and is tried again | balance above "due in 7 days" (BuildBase shows it); the daily check of 10.2 is quiet. On the sandbox first: does PayPal tell BuildBase the balance (30-api C56)? If not, the owner types sum and day in the console once a week | |
| 7 | O | read the skipped rows on dev: a fan without country and legal name reads `country`, one whose tax form is missing `tax_form` (C56) | **before the first live payout, Levuche's own program included**: every fan to be paid has a country and legal name on record, and the record says which tax form is on file, never its number (M77). What form, and who reports: O3(b) | `payouts skipped` lists nobody with money due and no reason shown | |
| 8 | O | | once a month: the list of what is owed, by program and currency, and once a year the sums with no activity for 12 months, kept with the books (money nobody claims: O2) | the list's total equals the balance of row 6 | |

Steps in BuildBase's own words: os/docs/content/billing/affiliates.mdx:736.

---

## 8. GitHub

### 8.1 Repositories and what ships from each

| Repository | Public | Branches | Merge to dev | Merge to main | Ships |
|---|---|---|---|---|---|
| Levuche/app | yes | `dev`, `main` | squash, 1 approval | merge commit, O | app, sites, pictures, **buyer** |
| Levuche/website | yes | `dev`, `main` | same | same | levuche.com, terms pages' code, **the order door** (M91) |
| Levuche/ui | yes | `dev`, `main` | same | tag | `@levuche/ui` |
| Levuche/design | shared skills, email sources | | | | |
| saas-os/os | no | parent branch per phase → `main` | | O. **`main` deploys at once** | BuildBase |
| saas-os/sdk | no | `main` | | O, version tag | SDK |
| **`Levuche/ops` (new, phase 0, M88, O11)** | **no** | `main` | | | nothing. `incidents/`: one file an incident. Issues: security tickets and incidents. `settings-log.md`: old values of DNS, dashboards and consoles before a change. No secret and no buyer's name in it either |

Branch names in Levuche repositories: `feature/`, `fix/`, `hotfix/`, `chore/`, `docs/`, `ci/` + a short name; CI refuses others (app/.github/workflows/ci.yml, "Check the branch names").

BuildBase parent branches: `commerce/selling-phase-0` … `-6`. Work merges into it, CI runs when it goes to `main`, the owner merges. A phase may go to `main` in slices, the parent branch each time brought up to date first (phase 0 two, phase 1 three: 11.0, 11.1, 70-work 1.4).

### 8.2 Variables and environments

| Name | Kind | Repository, environment | Value | Phase |
|---|---|---|---|---|
| `BUILDBASE_BUYER_CLIENT_ID` | variable | app, `development` and `production`, a value each | from 6.2 | 2 |
| `ORDER_LINK_LEGACY_SECRET`, `ORDER_LINK_KEYS` | secret | saas-os/os | 9.5 | 0 |
| `ORDER_LINK_SIGN` | variable | saas-os/os | `old`, then `ring` (9.5) | 0 |
| `CLOUDFLARE_API_TOKEN`, `R2_ITEMS_KEY_ID`, `R2_ITEMS_SECRET`, `CLOUDFLARE_BACKUP_TOKEN` | secret | per environment, table below | | 0 |
| `BUILDBASE_SCRIPTS_TOKEN` | secret | app, `development` and `production` | from 6.3 | 1 |
| `ORDER_PAGE` | a plain variable in website/wrangler.jsonc, not in GitHub | | 1.8 | 0 |

**The Cloudflare tokens (phase 0, I0-39a and I0-39b, before I0-14).** Today one token is a **repository** secret in three repositories (app/docs/DEPLOY.md:50, website/docs/DEPLOY.md:84, ui/.github/workflows/storybook.yml:16), and preview.yml hands it to every pull request made inside the repository (app/.github/workflows/preview.yml:60). So whoever may push a branch, an agent too, can write to production's database with a changed script; the environment `production` guards nothing there. From now on a token stands only in an environment:

| Repository, environment | Who gets in | `CLOUDFLARE_API_TOKEN` may | R2 pair `R2_ITEMS_KEY_ID`, `R2_ITEMS_SECRET` (Object Read & Write) |
|---|---|---|---|
| app, `production` | `main` only (as today, app/docs/DEPLOY.md:53) | Workers **Editor** on `levuche-app`, `levuche-sites`, `levuche-pictures`, `levuche-font-checker`, later `levuche-buyer`; D1 write; account settings read; on levuche.com: zone and DNS read (nightly check, 2.7), Workers Routes and DNS edit | `levuche-files`, `levuche-archive`, `levuche-fonts`, `levuche-backups` (scripts' reports) |
| app, `development` | `dev` only | the same on the four `-dev` Workers, later `levuche-buyer-dev`; D1 write | `levuche-files-dev`, `levuche-archive-dev` |
| app, `preview` | any pull request inside the repository | Workers Editor on `levuche-app-dev` alone. **No D1, no zone** | none |
| app, **`backup`** (new) | `dev` only: a schedule runs on the default branch | `CLOUDFLARE_BACKUP_TOKEN`: D1 read, nothing else (try it on dev: if an export asks for write, D1 write) | `levuche-backups`, `levuche-archive` (`runs/backup.json`) |
| website, `production`, `development`, `preview` | as in app | Editor on `levuche-com`, on `levuche-com-dev`, on `levuche-com-dev`; zone rights on the first only | none |
| ui, repository secret | | Editor on `levuche-storybook` alone | none |

- A token can be held to named Workers since September 2026 (DOCS: Workers, Roles and permissions; account token, scope "Specified Workers"). It can't name a Worker that doesn't exist yet, and making one needs the Admin role over all Workers. So a new Worker (`levuche-buyer-dev`, `levuche-buyer`) is put up **once by the owner from their own terminal**, closed, then added to the token (I2-08, I2-16).
- D1 has no right for a single database (not found after looking in Cloudflare's docs on D1, tokens and roles). So the token in `development` can write to production's database too. It is reached only by code on `dev`, and by "Branch to put on the dev app", which runs that branch's own code: known risk **RI-33**.
- `.github/CODEOWNERS` names the owner for `.github` and `scripts` (8.4).
- **`backup` instead of a repository secret:** its pair can read every backup, so it stands where only `dev`'s reviewed code gets it.
- fonts.yml: its job "Upload to R2" gets `environment: production` and runs from `main`; it uploads with `scripts/r2-items.mjs`. Its step "Let any page read the fonts (CORS)" goes out: a bucket's setting, made once by the owner (it is set today).
- **Undo, and the order:** **I0-39a, before the workflows are merged:** the environment `backup`, all tokens and R2 pairs, saved in their environments (they win over a repository secret of the same name; the names `CLOUDFLARE_BACKUP_TOKEN` and `R2_ITEMS_*` are new, so a merge without them means no backup from that night on). Then the merge (P0-42), then each workflow run once and green: deploy dev, a preview, backup by hand, font checker, fonts without upload, website, storybook, deploy production. Only then **I0-39b**: the old repository secrets are deleted and the old token with them. Until then deleting the new secret brings the old way back.

**The scripts' key**: `BUILDBASE_SCRIPTS_TOKEN` in `development` and `production` of Levuche/app (6.3). `BUILDBASE_API_TOKEN` is already an environment secret; the deploy jobs now read it for the terms check (8.3).

Environments (`development`, `preview`, `production`, `backup`): `production` takes only `main`, `development` and `backup` only `dev`. Add the owner as required reviewer of `production` while phases 1 and 2 are released, if he wants a second stop.

### 8.3 Workflow changes, exact

**ci.yml, job `build`**, after "Bundle the pictures Worker (dry run, no deploy)":

```yaml
      - name: Bundle the buyer Worker (dry run, no deploy)
        run: npm run buyer:build

      # The buyer site must never be able to act for the organization
      # (docs/BUYER.md): no org key and no server route in what ships.
      - name: Check the buyer Worker holds no organization key
        run: |
          if grep -rEq 'BUILDBASE_API_TOKEN|BUILDBASE_BUY_TOKEN|/api/v1/server/' buyer/.wrangler/dry-run; then
            echo "::error::The buyer Worker's code names the organization's key or its server routes."
            exit 1
          fi
```

No new required check: "Check and build" covers it.

**deploy.yml, job `deploy-dev`**, after "Check selling is set up (dev sites Worker)":

```yaml
      # The buyer site, after the sites Worker, whose StoreDirectory it
      # calls. A failure here never stops the checks of selling below; the
      # last step then fails the job.
      - name: Deploy the buyer Worker (dev)
        id: buyer
        continue-on-error: true
        run: |
          [ -d buyer ] || exit 0
          npm run buyer:deploy:dev -- \
            --var "BUILD_ID:${DEPLOY_SHA}" \
            --var "BUILDBASE_ORG_ID:${NEXT_PUBLIC_BUILDBASE_ORG_ID}" \
            --var "BUILDBASE_ENVIRONMENT:${NEXT_PUBLIC_BUILDBASE_ENVIRONMENT}" \
            --var "BUILDBASE_CLIENT_ID:${{ vars.BUILDBASE_BUYER_CLIENT_ID }}"

      - name: Check the buyer site is set up (dev)
        id: buyer-health
        continue-on-error: true
        run: |
          [ -d buyer ] || exit 0
          auth=()
          if [ -n "$CF_ACCESS_CLIENT_ID" ] && [ -n "$CF_ACCESS_CLIENT_SECRET" ]; then
            auth=(-H "CF-Access-Client-Id: $CF_ACCESS_CLIENT_ID" -H "CF-Access-Client-Secret: $CF_ACCESS_CLIENT_SECRET")
          fi
          for i in 1 2 3 4 5 6; do
            body=$(curl -s --max-time 10 "${auth[@]}" https://buyer-dev.levuche.com/_health || true)
            if echo "$body" | jq -e 'has("ok")' > /dev/null 2>&1; then
              echo "buyer-dev: $body"
              [ "$(echo "$body" | jq -r .site)" = "on" ] || { echo "::notice::The buyer site is switched off."; exit 0; }
              [ "$(echo "$body" | jq -r .ok)" = "true" ] && exit 0
              echo "::error::The buyer site is on but a setting is missing (see above). docs/BUYER.md"
              exit 1
            fi
            sleep 10
          done
          echo "::warning::buyer-dev.levuche.com did not answer yet (a new address's certificate takes a few minutes)."
```

and as the job's very last step:

```yaml
      - name: Fail if the buyer site did not deploy
        if: ${{ steps.buyer.outcome == 'failure' || steps.buyer-health.outcome == 'failure' }}
        run: exit 1
```

**Job `deploy`**: the same three steps with `npm run buyer:deploy`, `GITHUB_SHA`, no environment, `https://buyer.levuche.com/_health` and no Access headers. "Check the dev app and sites in a browser" and its production twin get `E2E_BUYER_URL`.

**Selling migrations**: none of their own, 4.5. **backup.yml**: 4.6.

**deploy.yml, the texts people agree to** (phase 0), in `deploy-dev` after the migrations and before any Worker; in `deploy` the same with `production`:

```yaml
      # A new terms version or tick-box sentence is saved for good before the
      # code that shows it goes live (docs/DEPLOY.md; 30-api C45). Fails when
      # a hash named in the code can't be opened from the archive.
      - name: Save and check the texts people agree to (dev)
        env:
          BUILDBASE_API_TOKEN: ${{ secrets.BUILDBASE_API_TOKEN }}
          BUILDBASE_SERVER_URL: https://api.console.buildbase.app
          R2_ITEMS_KEY_ID: ${{ secrets.R2_ITEMS_KEY_ID }}
          R2_ITEMS_SECRET: ${{ secrets.R2_ITEMS_SECRET }}
        run: |
          [ -f scripts/archive-terms.ts ] || exit 0
          node scripts/archive-terms.ts dev
```

The checkout of both deploy jobs gets `fetch-depth: 2`, so the script can tell a new hash from an old one (5.2 says when it fails and when it only warns). `secrets.BUILDBASE_API_TOKEN` is the environment's, as in the two help-docs jobs; the R2 pair is the environment's too (8.2).

**deploy.yml, both Workers from one commit** (phase 0, I0-31), after "Check selling is set up" in each job. `BUILD_ID` is already given to the sites Worker; the app gets it the same way (`NEXT_PUBLIC_BUILD_ID: ${{ needs.branch-ci.outputs.sha || github.sha }}` in the job's `env`, on `deploy` `${{ github.sha }}`), `/api/health` answers it as `build`, and so does `/_health`:

```yaml
      # App and sites go out one after the other. If only one did, buyers and
      # sellers are on different code (docs/DEPLOY.md, a red deploy).
      - name: Check app and sites run the same build (dev)
        if: ${{ !cancelled() }}
        run: |
          auth=()
          if [ -n "$CF_ACCESS_CLIENT_ID" ] && [ -n "$CF_ACCESS_CLIENT_SECRET" ]; then
            auth=(-H "CF-Access-Client-Id: $CF_ACCESS_CLIENT_ID" -H "CF-Access-Client-Secret: $CF_ACCESS_CLIENT_SECRET")
          fi
          for i in 1 2 3 4 5 6; do
            app=$(curl -s --max-time 10 "${auth[@]}" https://app-dev.levuche.com/api/health | jq -r '.build // empty' || true)
            sites=$(curl -s --max-time 10 "${auth[@]}" https://sites-dev.levuche.com/_health | jq -r '.build // empty' || true)
            [ -n "$app" ] && [ "$app" = "$sites" ] && exit 0
            sleep 10
          done
          echo "::error::App ($app) and sites ($sites) are not on the same build. See docs/DEPLOY.md, a red deploy."
          exit 1
```

A branch put on the dev app from before this change answers no `build`; there the step only warns when either is empty.

**Two Workers, one value**: no step of its own. Once the switches stand in the wrangler files (I0-13), the test of 1.8 compares them in "Unit and database tests", `BUYER_EMAILS` and `OWNER_AFFILIATES` first of all. Until then "Check selling is set up" is the only guard.

**website's deploy.yml, the order door** (phase 0, I0-38), after "Smoke test" in job `deploy`. In `deploy-dev` the same with `https://dev.levuche.com`, `https://sites-dev.levuche.com/order` and the `auth` headers of the step above it:

```yaml
      # Every receipt names this address (docs/DEPLOY.md, The order door).
      # A made-up order: the door only sends on, so nothing is looked up.
      - name: Check the order door
        run: |
          for i in 1 2 3 4 5 6; do
            answer=$(curl -s -o /dev/null -D - --max-time 10 'https://levuche.com/order/late?order=check&token=check&next=x' | tr -d '\r')
            if grep -q '^HTTP/[0-9.]* 302' <<< "$answer" \
              && grep -qix 'location: https://levuche.page/order/late?order=check&token=check' <<< "$answer" \
              && grep -qix 'referrer-policy: no-referrer' <<< "$answer"; then
              exit 0
            fi
            sleep 10
          done
          echo "::error::levuche.com/order doesn't send buyers on to their order. Every receipt points there: roll back (40-infra 12.4)."
          exit 1
```

It compares with `ORDER_PAGE` of the wrangler file: while 12.10 is on, both are changed in one pull request.

**nightly.yml**: the zone check of 2.7 in a job of its own, so its failure isn't told as "browser checks failed":

```yaml
  zone:
    name: Check the names below levuche.com
    # The production environment takes main only.
    if: ${{ github.ref == 'refs/heads/main' }}
    runs-on: ubuntu-24.04
    timeout-minutes: 5
    environment: production
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version: 22
      - name: Read the zone and both end dates
        env:
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
        run: node scripts/check-zone.mjs

  report-zone:
    name: Open an issue when a name is wrong
    needs: [zone]
    if: ${{ failure() }}
    runs-on: ubuntu-24.04
    timeout-minutes: 5
    permissions:
      issues: write
    steps:
      - name: Open or update the issue
        env:
          GH_TOKEN: ${{ github.token }}
          RUN: ${{ github.server_url }}/${{ github.repository }}/actions/runs/${{ github.run_id }}
        run: |
          title='The check of our domain names failed'
          number=$(gh api -X GET "repos/$GITHUB_REPOSITORY/issues" -f state=open -f labels=ops \
            --jq "[.[] | select(.title == \"$title\")][0].number // empty")
          if [ -n "$number" ]; then
            gh api "repos/$GITHUB_REPOSITORY/issues/$number/comments" -f body="Again: $RUN" > /dev/null
          else
            gh api "repos/$GITHUB_REPOSITORY/issues" -f title="$title" \
              -f body="A name below levuche.com isn't on the list, or an end date is near. The run says which: $RUN" \
              -f 'labels[]=ops' > /dev/null
          fi
```

In phase 2, in both matrix entries, add `"buyer":"https://buyer.levuche.com"` or the dev one, and `E2E_BUYER_URL: ${{ matrix.buyer }}`; add the buyer site to the issue's text.

**data-script.yml (new, phase 0, I0-37)**: the only way a script touches a remote database, so nobody needs a token on a laptop and every run is written down. **The list holds only scripts that exist.** A name without its file would fail in front of whoever presses it. So P0-08 brings the workflow with one new script that only reads, `row-counts` (31-data's Q7, Q10 and Q12 into the private report, which 4.5 asks for before and after), and every later package adds its own name in its own pull request: `backfill-seller-ref`, `backfill-first-order` (P0-23), `archive-legal` (P0-26), `erase-again` (P1-45, Release 1), `put-back-file` (with the 04:00 copy), `backfill-origins` (P1-69, with C51), `copy-selling` on the day of 4.7. The list below is the full one, `copy-selling` left out. **After** I0-39a and P0-42: the workflow needs `scripts/r2-items.mjs` and the R2 pairs, and its guard "production from `main` only" is real only when no token stands at repository level.

```yaml
name: Run a data script

# Copies, backfills and archive fills (docs/DATABASE.md). The log is public:
# a script prints only done, failed, "same" or a table's name. Counts and
# lists go to a private bucket, under scripts/: levuche-backups for
# production, levuche-archive-dev for dev.
on:
  workflow_dispatch:
    inputs:
      script:
        description: Which script
        required: true
        type: choice
        options:
          - row-counts
          - backfill-seller-ref
          - backfill-first-order
          - backfill-origins
          - archive-legal
          - put-back-file
          - erase-again
      target:
        description: Which environment (production runs from main only)
        required: true
        type: choice
        options: [dev, production]
      options:
        description: Such as --compare or --dry-run
        required: false
        default: '--dry-run'

permissions:
  contents: read

concurrency:
  group: data-script-${{ inputs.target }}
  cancel-in-progress: false

jobs:
  run:
    name: ${{ inputs.script }} on ${{ inputs.target }}
    runs-on: ubuntu-24.04
    timeout-minutes: 60
    environment: ${{ inputs.target == 'production' && 'production' || 'development' }}
    env:
      CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
      CLOUDFLARE_ACCOUNT_ID: ${{ vars.CLOUDFLARE_ACCOUNT_ID }}
      # The content key, for archive-legal alone.
      BUILDBASE_API_TOKEN: ${{ secrets.BUILDBASE_API_TOKEN }}
      # Reads orders, sellers and erasures, and nothing else (40-infra 6.3).
      BUILDBASE_SCRIPTS_TOKEN: ${{ secrets.BUILDBASE_SCRIPTS_TOKEN }}
      R2_ITEMS_KEY_ID: ${{ secrets.R2_ITEMS_KEY_ID }}
      R2_ITEMS_SECRET: ${{ secrets.R2_ITEMS_SECRET }}
      REPORT_BUCKET: ${{ inputs.target == 'production' && 'levuche-backups' || 'levuche-archive-dev' }}
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - name: Run it
        env:
          SCRIPT: ${{ inputs.script }}
          TARGET: ${{ inputs.target }}
          OPTIONS: ${{ inputs.options }}
        run: |
          # Words only, so nothing typed here can become a command.
          [[ "$OPTIONS" =~ ^[a-zA-Z0-9=:._\ -]*$ ]] || { echo "::error::Only words and dashes."; exit 1; }
          read -ra words <<< "$OPTIONS"
          node "scripts/$SCRIPT.mjs" "$TARGET" "${words[@]}"
```

Production needs `main`, because the environment `production` takes nothing else and the tokens stand in the environments (8.2, I0-39). The backfills and `erase-again` ask BuildBase with `BUILDBASE_SCRIPTS_TOKEN`. Each script refuses to write without its own `--write`, so the default is a dry run.

**New specs**: `e2e/buyer.spec.ts` (against the stand-in) and `e2e/deployed/buyer.spec.ts`, read only: the front loads, no CSP report, accessibility passes, `/purchases` signed out goes to the front, a request with only a creator's cookie is signed out, `robots.txt` and `noindex` are right. When `/_health` says `site: "off"`, the deployed spec checks the closed page instead. When `/_health` doesn't answer at all, it skips with a note: on the very first deploy the certificate takes some minutes, and the step before has warned. That skip is taken out after I2-18.

**preview.yml**: no change. The buyer site has no preview links.

Concurrency: no new group. The buyer Worker deploys inside `deploy-dev` and `deploy-production`.

### 8.4 Protection

| Rule | Today | Do | Who | Phase |
|---|---|---|---|---|
| app `dev`: "Branch rules" is required | it isn't, the docs say it is | tick it | O | 0 |
| app `main`: signed commits | off, the docs say on | on | O | 0 |
| app `dev`: straight history | no rule, the docs say yes | on (squash merges already make it so) | O | 0 |
| "Roles" and "Tests" checks | run, not required | require them on `dev` | O | 0 |
| website, ui | not read | the same as app | O | 0 |
| saas-os/os and sdk `main` | | with the team | O | 0 |
| Secret scanning and push protection | not read | on in every repository | O | 0 |
| `CODEOWNERS` | one person for everything | add the owner for `/migrations*`, `/buyer`, `wrangler.jsonc`, **`.github` and `/scripts`**: what runs there holds the tokens of 8.2. The owner's GitHub name isn't written in this document: the owner puts it on the ticket | A | 0, with P0-42 |
| **`Levuche/ops`** | doesn't exist | make it, private. Members: the owner and whoever is on call; the agents' GitHub App with read and write on this one repository | O | 0, first |

Check: a pull request from a branch called `test` into `dev` can't be merged. Undo: untick.

### 8.5 Labels and milestones

Security tickets and incidents stand in `Levuche/ops` (M88), never in Levuche/app.

Labels to create in Levuche/app (exists already: `selling`, `buildbase`, `ops`, `legal`, `email`, `security`, `blocked`, `P0` to `P3`):

| Label | Colour | For |
|---|---|---|
| `buyer site` | `1D76DB` | anything under `app/buyer` or SB-30 to SB-40 |
| `seller screens` | `0E8A16` | SS- screens |
| `needs owner` | `D93F0B` | an O step, or his decision |
| `needs lawyer` | `B60205` | blocked by O2, O3, O10 |
| `order: first` | `FBCA04` | must land before others in its phase |
| `release 1` | `0052CC` | the packages of Release 1 (M94; the list is 70-work 1A.1) |

Milestones, one per phase, no dates, public wording: `Selling 0: Repairs and groundwork`, `Selling 1: Make selling safe`, `Selling 2: Buyer site and earnings`, `Selling 3: Requests, Inbox, Buyers`, `Selling 4: Finish the account`, `Selling 5: Tickets, memberships, courses`, `Selling 6: More countries`. Tickets that stay in "Selling on creator pages" and belong to a package move to its milestone (70-work lists them).

In saas-os/os: one parent issue per phase with its size label, the label `commerce`, and links back. Cross-repository sub-issues hang under one parent per phase in Levuche/app.

Who: A creates labels, milestones and issues with the owner's yes. Undo: delete an empty label or milestone.

---

## 9. Secrets

### 9.1 Rules

1. Names only in files, issues, chat and logs. A value goes from the screen that shows it into `wrangler secret put` or GitHub's form, and nowhere else.
2. Kept in the owner's password manager as well: **`ORDER_LINK_LEGACY_SECRET`, `ORDER_LINK_KEYS`, `BUYER_KEY_SECRETS`**. Losing one of these can't be repaired. All others can be made again.
3. New random value: `openssl rand -hex 32`.
4. Levuche's ring secrets (`SESSION_SEAL_KEYS`, `BUYER_KEY_SECRETS`; no others) have one form: `<id>:<64 hex>[,<id>:<64 hex>]`. Ids are `1`, `2`, `3`…, never used twice. The first writes, all read. BuildBase's `ORDER_LINK_KEYS` has its own form (9.5).
5. `wrangler secret put` makes a new version live at once. `--env dev` for dev. **Not so on `levuche-app-dev`** when the newest version is a pull request's preview: 9.3.
6. A plain setting goes in the wrangler file, not in a secret. Dev flags saved as secrets (`SELLING`, `OWNER_AFFILIATES`, `BUYER_ACCOUNTS`, `BUYER_EMAILS`, `SITE_PAGES`) move to `vars` in the wrangler files in phase 0, for dev and production; the full list of switches is 1.8. A deploy with a variable of the same name replaces the secret (DOCS), so no step is needed before. **Copy production's present values exactly, and put `SELLING: "on"` and `CHECKOUT_HOSTS` in the same pull request, or buying stops.** Check: the deploy's own step "Check selling is set up". After that a variable is there, and `secret put` of the same name fails with a name conflict (DOCS): going back to a secret means deleting the variable in the dashboard first. There is no need to.

### 9.2 The list

| Name | Where (each per environment) | If it leaks | If it's lost |
|---|---|---|---|
| `BUILDBASE_API_TOKEN` | app, sites, website Workers; GitHub `development`, `production` (app), website repository | all buyers, orders and emails of that environment | make a new one |
| `BUILDBASE_BUY_TOKEN` (0) | sites | checkouts can be opened in our name | same; buying uses the other key |
| `BUILDBASE_SCRIPTS_TOKEN` (1) | GitHub `development`, `production` of Levuche/app, nowhere else | reading orders and sellers of that environment | make a new one; a restore waits for it |
| `BUILDBASE_CLIENT_SECRET` | app, website; **buyer has its own client's** (2) | a stolen sign-in code could be traded | rotate |
| `BUILDBASE_AGENT_CLIENT_SECRET`, `SYSTEM_SECRET` | app | agents' access | agents connect again |
| `BUILDBASE_WEBHOOK_SECRET` | app | false events | rotate |
| `SESSION_SEAL_KEYS` (2) | buyer | useless without a cookie; with a cookie, that person's session | everyone signs in again |
| `BUYER_ACCESS_SECRET` (production: 1, before I1-07) | sites. **One value, no ring** | anyone could make a "Your purchases" link | buyers sign in again |
| `TURNSTILE_SECRET_KEY` (0) | sites; its public half `TURNSTILE_SITE_KEY` stands in `vars` | someone could answer the check for others | new widget |
| `BUYER_KEY_SECRETS` (1) | app **and** sites, same value | an address can be tested against our stop list | **people who said stop could be mailed again. Never lose it** |
| `ORDER_LINK_KEYS` (0) | saas-os/os | every order page could be opened | **every receipt link signed with it dies** |
| `ORDER_LINK_LEGACY_SECRET` (0) | saas-os/os | the same for orders before the ring | **all old receipt links die** |
| `CLOUDFLARE_API_TOKEN` | GitHub, **one per environment** (8.2), storybook's in ui | the Workers it names, and every D1 database of the account | new token |
| `CLOUDFLARE_BACKUP_TOKEN` (0) | GitHub, environment `backup` | reading every database | new token |
| `R2_ITEMS_KEY_ID`, `R2_ITEMS_SECRET` (0) | GitHub, `production`, `development`, `backup` (8.2) | the files of the buckets it names; no lock can be lifted with it | new pair |
| `CLOUDFLARE_SAAS_TOKEN`, `_ZONE_ID` | app | creators' own domains | new token |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | app | files | new pair |
| `CF_ANALYTICS_TOKEN` | app, sites | reading statistics | new token |
| `CF_ACCESS_CLIENT_ID`, `_SECRET` | GitHub | dev sites can be opened | new service token |
| `GITHUB_TOKEN` | app; **missing on sites** | nothing: public reads only | new token |
| `STAFF_USER_IDS`, `STAFF_EMAIL_DOMAINS` | app | who is staff | set again |
| `TEAM_SLACK_WEBHOOK_URL` | app, production | posts in our channel | new webhook in Slack |
| `REPORT_ALERT_TO` (0) | app | an address | set again |
| Stripe keys, PayPal details | BuildBase only | money | 12.5 |

### 9.3 Putting a new one in place

```sh
# from the repository, signed in to Cloudflare with `npx wrangler login`
openssl rand -hex 32            # copy, never into a file
cd buyer
npx wrangler secret put SESSION_SEAL_KEYS --env dev        # paste 1:<value>
npx wrangler secret put BUILDBASE_CLIENT_SECRET --env dev  # from 6.2
cd ../sites
npx wrangler secret put BUILDBASE_BUY_TOKEN --env dev
# production: the same without --env dev, with other values
```

Check: the Worker's `/_health` says `true` for it. Undo: `npx wrangler secret delete <NAME> [--env dev]`.

**On `levuche-app-dev`.** Every pull request uploads its preview as a new, undeployed version of that Worker (.github/workflows/preview.yml, "Upload a preview version of the dev Worker"), and Cloudflare refuses to change a secret while the newest version isn't the deployed one: error 10215, seen on Dec 8. So:

1. Actions > Deploy to Cloudflare > Run workflow on `dev`, and wait for "Build and deploy (dev)".
2. Put the secret right after it, before another pull request is pushed.
3. Error 10215 again: a preview came in between. Repeat from 1.
4. For a rotation with a clock (9.4: "within a minute", "within 2 minutes") don't start on a day with open pull requests being pushed, or ask the agents to hold theirs; do step 1 first and have the command typed.

5. **The same for a plain variable set in the dashboard** (`WRITES_PAUSED`, 1.8): it makes a new version too, and a preview may be the newest one (INFERRED: refused as well, or built on the preview's code). So deploy dev first, then set it, then look at `/api/health` that `build` is still dev's commit.

The other Workers of the app have no previews, so this is for the dev app alone. The website's dev Worker has them too (website/.github/workflows/preview.yml).

### 9.4 Rotation runbooks

| Secret | Steps, in order | What people notice | Undo | When |
|---|---|---|---|---|
| `BUILDBASE_API_TOKEN` | 1 new key with the same role. 2 put it on sites, app, website, GitHub (the dev app: 9.3). 3 `/_health` ready, one test buy, one sign-in email. 4 a day later, console > API keys shows the old one unused: deactivate it | nothing: both work together | the old key is still active until step 4 | yearly |
| `BUILDBASE_BUY_TOKEN` | same, sites only | nothing | delete the secret: buying uses the other key | yearly |
| `BUILDBASE_SCRIPTS_TOKEN` | 1 new key with the same role. 2 GitHub, both environments. 3 a dry run of `backfill-origins` on dev. 4 the old one off | nothing | old key until step 4 | yearly |
| `BUILDBASE_CLIENT_SECRET` (app + website, or buyer) | 1 have the terminal ready. 2 console > client > Rotate secret. 3 `secret put` within a minute, on every Worker that has it | a sign-in in that minute fails once. Running sessions stay | rotate again | after a leak |
| `BUILDBASE_WEBHOOK_SECRET` | 1 terminal ready; on dev after a fresh deploy (9.3). 2 Settings > Webhooks > Rotate secret. 3 `secret put` within 2 minutes | nothing: refused deliveries are tried for 2.5 minutes with the new secret | rotate again. Then Logs: send refused ones again | yearly |
| `SESSION_SEAL_KEYS` | 1 `2:<new>,1:<old>`. 2 after 30 days `2:<new>`. **After a leak: only `2:<new>` at once** | nothing; after a leak every buyer signs in again | put the old one first again | yearly |
| `BUYER_ACCESS_SECRET` | one new value on sites. It isn't a ring (9.1 rule 4 doesn't hold for it): today's code takes one plain value, and a sign-in lasts 30 days at most | every buyer signs in again, links already sent end | the old value | after a leak only |
| `BUYER_KEY_SECRETS` | 1 `2:<new>,1:<old>` on app and sites, in one minute. 2 the old one **stays for ever**: rows carry their version | nothing | old order | after a leak only |
| `SYSTEM_SECRET`, agent client secret | new value on app | agents connect again | old value | after a leak |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_BACKUP_TOKEN`, R2 pairs | one environment at a time: 1 new token with the rights of 8.2. 2 that environment's secret. 3 run what uses it: a deploy of dev, a preview, a backup by hand. 4 delete the old | nothing | old token until step 4 | yearly; when a person leaves |
| `CF_ACCESS_*` | new service token, add to the Access policy, GitHub, delete the old | nothing | | when leaked |
| `GITHUB_TOKEN` | new fine-grained token, public repositories, read only, on app and sites | nothing | | when GitHub ends it, a year at most |
| `ORDER_LINK_KEYS` | 9.5 | | | |

### 9.5 The order link key ring (phase 0, M16)

The ring gives order links keys of their own.

| Name | Form | Reads |
|---|---|---|
| `ORDER_LINK_LEGACY_SECRET` | the first key, saved as it is | tokens of 43 characters, for ever |
| `ORDER_LINK_KEYS` | `[{ "id": "a01", "secret": "<64 hex>" }]`, the newest first. `id` is exactly 3 characters of `[a-z0-9]`, never used twice | tokens of 46 characters: the key's id, then 43 characters, **no separator** (31-data 4.17, M55). Levuche refuses a token with a dot (app/src/lib/selling/order.ts:17) |
| `ORDER_LINK_SIGN` | `old` (also when missing) or `ring` | which of the two signs new links. Both kinds are always read |

Order, and each step waits for the one before:

| # | Who | Do | Check |
|---|---|---|---|
| 1 | O | **First of all, save today's secret** as `ORDER_LINK_LEGACY_SECRET`. How: with the team | a second run gives the same |
| 2 | A | BuildBase code that **reads** both kinds, checks old ones with the saved secret **and** with the one in use, and signs as `ORDER_LINK_SIGN` says. So a badly pasted value can't close a receipt. At start it compares the two and logs one line and no value: "order link legacy secret: matches", "does NOT match" or "not set". Order, cart, resume, gift, calendar and calendar sign-in tokens, the payout-confirm link. All three names in the list of docker-server.yml (6.9) | unit tests: an old link, a new link, a wrong one, a key id nobody knows; the saved secret and the one in use give the same token |
| 3 | O | merge, deploy | an old receipt opens; **the log says "matches"**. "does NOT match": do step 1 again; nothing is broken meanwhile |
| 4 | O | `ORDER_LINK_KEYS` with one new key. Deploy. Still signs old | a link made by hand with the new key opens; Levuche's test with a 46 character token passes |
| 5 | O | **7 days or more after step 3**, so that the older code can't come back: `ORDER_LINK_SIGN` = `ring`. Deploy | a new receipt's link starts with `a01` and is 46 long; the old one still opens; so do cart, resume, gift, calendar and payout-confirm links |
| 6 | O | only when step 3's line says "matches": the code reads the saved secret alone | |


Undo of step 5: `ORDER_LINK_SIGN` back to `old`; links of both kinds go on opening. **Never empty `ORDER_LINK_KEYS` or `ORDER_LINK_LEGACY_SECRET` and never drop a key**: the links it signed would die.

Rotate: put a new key (`a02`) in front, the old one stays for ever, since receipts have no end. After a leak: 12.5.

**Phase 1** adds `link.version` per order, so one link can be replaced alone (30-api C12): the reading of versions goes out one release before the first button that raises one. Phase 3 adds "new links to all my orders".

---

## 10. Monitoring, alerts and budgets

### 10.1 Errors: turn them on again (phase 0, first)

The alerts of the app and the sites Worker count Cloudflare "Issues", and Issues is off for both: when the wrangler file doesn't ask for it, "the next deployment turns off Issues" (DOCS; app/wrangler.jsonc:31 and app/sites/wrangler.jsonc don't ask). So today nobody hears that buying broke.

Change the `observability` line in app/wrangler.jsonc, app/sites/wrangler.jsonc, app/pictures/wrangler.jsonc and website/wrangler.jsonc, and **add** it to app/fonts-checker/wrangler.jsonc, which has none, to:

```jsonc
"observability": { "enabled": true, "redact_query_string": true, "logs": { "invocation_logs": false }, "issues": { "enabled": true } },
```

It needs wrangler 4.134 or later; the app has 4.170 (app/package-lock.json). **website gets the same line, both fields too**: today it keeps Cloudflare's invocation logs (website/wrangler.jsonc:19), and those hold the whole address of every request, so with the order door (M91) every order's key would stand in them. Its change goes out in the pull request of the door, before BuildBase's setting names it (I0-38). Check: open a made-up link on dev, wait a minute, search its Workers Logs for `token=`: nothing. deploy.yml doesn't deploy the font checker: after the merge run the workflow "Font checker" by hand for dev and for production, or its Issues stays off. A test in each repository reads the file and fails without `issues`. Correct app/docs/DEPLOY.md, "Error alerts", which says to turn Issues on in the dashboard.

### 10.2 Alerts

**Why one alert on "new issues" isn't enough.** Issues puts the same error into one issue, an issue doesn't resolve by itself, and a threshold "runs once when crossed" (DOCS, Workers Logs, "Notify on failures with Issues"; Issues, "Issue statuses"). So the second outage with the same error, the archive job's nightly line and the catch-up's alert would be silent as long as the first issue is open. Three things together, all O, phase 0 (I0-04):

| # | Where | Setting |
|---|---|---|
| 1 | Workers & Pages > each of app, sites, pictures (buyer in phase 2) > Observability > Issues > Automations | a new issue: threshold 1. **And a recurrence trigger: the issue comes back after 1 hour of quiet.** To the owner's email |
| 2 | Notifications > Monitors, one on Workers Logs | **error-level** lines that begin with one of our fixed words `Archive`, `Catch-up`, `CLIENT_NOT_ALLOWED` (the nightly normal line has the same first word at log level and doesn't count): 1 or more in an hour, checked every hour. A monitor counts each time, open issue or not |
| 3 | the weekly ten minutes (10.4) | handled issues set to Resolved; a new occurrence then opens them again |

| Alert | Where | Fires on | Goes to | Phase |
|---|---|---|---|---|
| levuche-app errors, levuche-sites errors | Cloudflare > Notifications, exist | 1 or more new issues a minute, plus the recurrence of row 1 above | owner's email | 0: prove they arrive **twice**: the same error, two hours apart, two mails |
| levuche-pictures errors | exists | same | same | 0: prove after a deploy |
| **levuche-buyer errors** | copy of the pictures alert | same | same | 2, **after I2-18**: while the site is switched off every page answers 503, and Issues records each 5xx |
| levuche-com error spike | exists, counts log errors | | same | |
| Budget $10, $20, $50, $100 | exists | month's use | same | |
| Service token ending or leaked | exists | | same | |
| Backup failed, nightly checks failed, database too big | GitHub | the issue their `report` job opens, labels `nightly check`, `ops`. A failed run alone is mailed only to whoever last changed its schedule (4.6) | everyone who watches the repository's issues: the owner watches "Issues" there | 0 |
| Webhook endpoint switched off | BuildBase emails owner and admins | 50 failures over an hour | same | today |
| **Emails at 80% of the day** | BuildBase to the organization's owner, L-02 | once a day | owner | 1 |
| **Paid, but the amount didn't match** | BuildBase, new | each time: the buyer paid and got nothing | owner | 1 |
| **PayPal balance below what's due in 7 days** | BuildBase, new | daily | owner | 2 |
| **Stripe catch-up more than 2 hours late** | BuildBase | | owner | 1 |
| **Checkout starts: 5 times the usual hour, or the app's day at a fifth of its number** | BuildBase, new (C38) | once an hour. Nobody is refused by it | owner | 0 |
| **Fans' money is short** (L-09): everything owed, held, ready, on review or waiting, against the balance named for it | BuildBase, new (C56, M78) | daily, by currency | owner | 2 |
| **A seller of goods nears the large-seller numbers** (L-08) | BuildBase, new (C61) | once a seller | owner | 1 |
| **A request with Levuche for 3 days without an answer** | BuildBase | L-01 again | support mailbox | 3 |
| **An outside host below levuche.com** | GitHub nightly (2.7 step 7) | the nightly check fails | as nightly checks | 0 |

What an error line may hold: a fixed sentence and a status. Never an email, a name, an order token, a code, a header, or an address with its query (app/sites/src/log.ts has the helper).

### 10.3 Uptime (Better Stack, free: 10 checks, 5 used)

The status page stands on Better Stack's own address (2.7).

| # | Check | Down unless | On the status page | Phase |
|---|---|---|---|---|
| 1 to 5 | App health, website, one creator page, agent address, app help page | as today | as today | |
| 6 | `https://levuche.page/_health` | `"ready":true` | Buying | 0 |
| 7 | BuildBase `https://api.console.buildbase.app/health` | 200 | no, alert only | 0 |
| 3 | **changes, no new check**: "one creator page" becomes `https://levuche.com/order?order=check&token=check`, following redirects | status 404 at the end, by a check of the kind "expected status": SB-05 answers it for an order that isn't there (INFERRED that the free plan has that kind; else a check for the word "order" in the page) | Order pages | 0, with I0-38 |
| 8 | `https://buyer.levuche.com/_health` | `"ok":true` | Buyer accounts | 2 |
| 9 | the sign-in page, `https://auth.levuche.com` | 200 | Sign-in | 2 |

| 10 | `https://levuche.page/_health` again | `"jobsFresh":true` | no, alert only | 0 |

All ten places are used then. Check 3 now goes through the door and ends on the sites Worker, so it sees both; a creator's page is seen by check 6 on the same Worker, and by the nightly browser check. Who: O. Undo: delete the check.

`/_health` on the sites Worker gains, in phase 0 (I0-31; today `sellingHealth` in app/sites/src/buy.ts has six other fields):

| Field | Means |
|---|---|
| `archive`, `buyKey`, `buyerAccounts` | the binding, secret or switch is there: yes or no. From the move of 4.7 on also `sellingDb`, which `ready` then needs; it means "bound", not "answering" |
| `build` | the commit this Worker was built from; `/api/health` answers the app's (8.3) |
| `writesPaused` | `WRITES_PAUSED` is on (1.8). `ready` stays as it is, or a deploy during a restore would turn red; forgotten, the crons stop and `jobsFresh` turns false within 2 hours |
| `jobsFresh`, `stale` | every job ran in its time; `stale` names the late ones, never why. Read once in 5 minutes and remembered. No answer from a store counts as late |

| Job | Its last good time | Late after | From phase |
|---|---|---|---|
| archive | newest `runs/<date>.json` in `ARCHIVE` | 26 hours | 0 |
| backup | `runs/backup.json` in `ARCHIVE`, written by GitHub (4.6). Also catches GitHub switching the schedule off | 26 hours | 0 |
| catch_up, catch_up_nightly | `job_state` in `levuche-app` (31-data 4.4) | 2 hours, 26 hours | 1 |
| nightly | `job_state`, row `nightly` | 26 hours | 1 |

`jobsFresh: false` never makes `ready` false and never fails a deploy.

### 10.4 Numbers to look at, weekly, in ten minutes

| Number | Where | Worry when |
|---|---|---|
| Orders paid against `order.paid` rows in Levuche | staff screen (SS-29) | they differ after the hourly catch-up |
| Erasures since last week (`GET SRV/erasures?since=`, 30-api C34), until C51 does it | by hand: each run and part against `selling_events` | a run has no `evt_erased_…` row in Levuche: send the event again from the console; no delivery there (it was before the tick): `erase-again` (8.3) |
| Sites that took an order after they were deleted, until C51 does it (31-data 4.2, rule 1) | D1, read: `SELECT id FROM sites WHERE close_reason = 'owner_deleted'` | a site is new on it: its owner pressed Delete, then somebody paid. Write to the owner, and close it by hand in BuildBase's console |
| Emails sent today against the day's limit | BuildBase > Messaging | over 60% on a normal day |
| 429 answers on the server API | BuildBase logs | any on guest checkout |
| Disputes open, answered, late | staff screen | one is late |
| D1 sizes | Sunday's job (4.6) | 2 GB: read 4.7. At 3 GB it happens |
| Checks shown at checkout, and passed | one log line each, no person in it | many shown and few passed: a flood, or the box doesn't draw |
| End dates of both domain names | the nightly zone check (2.8) | under 400 days |
| Open Issues of each Worker | Workers & Pages > Observability > Issues | a handled one isn't set to Resolved: the next mail for it won't come |
| Labels `ops`, `nightly check` in Levuche/app; `incidents/` in Levuche/ops | GitHub | something is open for a week |
| Buyer site: sign-ins, lists opened, "busy" pages | one log line each, no person in it | busy above 1% |

No cookies, tags or analytics on the buyer site.

### 10.5 The email day, shared out (phase 1, M54)

All mail of the organization shares one number a day, `D` (6.1). Sign-in codes have their own day, ten times as big (os/server/src/services/email/send-quota.service.ts, `AUTH_CODE_KINDS`), so people can always sign in. Store sign-in links joined that day with os#3352, merged on Dec 25; I0-02 checks it on dev.

| Class | Emails | May use | When the class is stopped |
|---|---|---|---|
| 1, must arrive | receipts, refunds, request answers, parcels, bookings, closing; to sellers every notice they can't turn off (30-api C6): to do, bookings, bank dispute, refund failed, payout failed, selling stopped; to fans: a payment, a PayPal problem | up to 100% of D | last of all |
| 2, useful | the notices a person can turn off. To sellers: new sale, refund went out, fan joined, messages, payout on its way; to fans: earned | stops when the day is at 80% | they are held and go as one sum the next morning |
| 3, news | sellers' emails to buyers | own cap 20% of D, and stops when the day is at 60% | goes on tomorrow; the seller sees "sending over several days" |

| Where | Setting | Value |
|---|---|---|
| BuildBase | the send's class, checked in `claimTransactionalSend`; `kindDailyMax` exists there for class 3 | 30-api |
| sites Worker, `vars` in the wrangler file | `BUYER_EMAILS_PER_DAY` | `200` until D is known, then 20% of D. **Set before `BUYER_EMAILS` is on in production.** Today's default is 1,000, the whole day (app/src/lib/selling/buyer-emails.ts:38) |
| app and sites Workers | `BUYER_EMAILS` | on both or on neither |

Arithmetic: one sale is one email to the buyer and one to each owner and admin, about 3. After 30 new-sale emails to one site in an hour, the rest of that hour goes as one sum (S-01b, 50-messages; 30-api C6).

### 10.6 Money

| Service | Paid for | Included | Then |
|---|---|---|---|
| Workers Paid | $5 a month, one for the account | 10 million requests | $0.30 a million (app/src/lib/running-cost.ts:17) |
| D1 | same plan | 5 GB, 50 million rows written | $0.75 per GB a month, $1 per million rows |
| R2 | use | 10 GB | $0.015 per GB a month, $0.0185 from March 2027 (app/src/lib/running-cost.ts, `r2StoragePrice`): the archive doubles `service-files/` only |
| Buyer Worker | same plan | | nothing extra below 10 million requests in all |

Budget alerts exist (10.2). **Never turn on "Block usage"**: a limit reached stops every Worker of the account, creator pages and checkout too (DOCS, "Spending limits").

---

## 11. Checklists by phase

Step ids are used by 70-work and never change; the order is the table's, so a later number can stand early. "Live selling check" (LSC) means, after every release to `main`: `https://levuche.page/_health` says `"ready":true,"killSwitch":true`; the deploy's browser check of the live page's buy page passed; one old receipt link opens. If one fails: 12.4.

**How to do a step outside a pull request**, by its "Who". An agent never uses another way than the one here; no tool in the list means the step is the owner's. "His yes" is his own answer to that one step, named with its environment.

| Kind of step | Agent's tool | It needs from the owner | It writes back, where | Who, at most |
|---|---|---|---|---|
| Pull request, label, milestone, issue | GitHub (`gh`) | a yes to the list once (I0-12) | the ticket | A |
| Read a dashboard, DNS, D1 rows without words of buyers, settings | the Cloudflare and BuildBase console connections, read calls | nothing | the ticket; numbers and holes in `Levuche/ops` | A |
| DNS record, redirect rule, new R2 bucket (a new D1 database only at 4.7) | the Cloudflare connection, on the Levuche account | his yes for each row | old value first in `Levuche/ops/settings-log.md` | A with his yes |
| R2 lock, delete of a bucket, database or Worker, Access, zone settings (TLS, DNSSEC), notifications, a plain variable set in the dashboard | none | | he writes "done" and the time on the ticket | O |
| Setting, template, item type, program in BuildBase's console, development | the BuildBase console connection (`console_write`), environment `development` named in the call | his yes for the group of settings | the setting read back, on the ticket | A with his yes |
| The same in production | same connection, one approval a call | his yes for each | same | O, or A with his yes |
| Webhook ticks, roles, sending, anything the console calls destructive | same (`console_destructive_change`): the owner's own app asks him each time | his press | Logs show 200 | O, or A with his yes |
| API key, sign-in client's secret, any Worker or GitHub secret, GitHub variables, environments and rules, members | none, ever | | "set" on the ticket, never the value | O |
| A script on a database (backfill, archive, putting back) | the workflow "Run a data script" (8.3), started with `gh workflow run` for dev | production: he presses Run himself | its public log says `done` or `failed` and the key of its report under `scripts/` in the private bucket (8.3) | A on dev, O on production |
| A manual BuildBase migration or script | none; workflow "run-migration" in saas-os/os | | its log | O |
| Merge to `main` anywhere, release | none | | the deploy's link | O |
| Stripe, PayPal, Mailgun, Better Stack, the domain's registrar, the server's shell | none | | what the check showed | O |

`npx wrangler …` in a row marked O is for the owner's own terminal, after `npx wrangler login` (a browser sign-in an agent doesn't have).

### 11.0 Phase 0: repairs and groundwork

**The first day, in this order.** Nothing here waits for anything below it.

| Step | Who | Do | Check | Undo |
|---|---|---|---|---|
| **I0-32** | O | The names below levuche.com (2.7) | 2.7 | 2.7 |
| **I0-33** | O | Make the private repository `Levuche/ops` (8.4) (O11). Security tickets go there from now on | a signed-out browser gets 404; an agent can open an issue | delete while empty |
| I0-03 | A | `issues` in the wrangler files (10.1), with the test and the docs. After the merge "Font checker" is run by hand | after a dev deploy, Observability > Issues is on | remove |
| I0-04 | O | Release. The automations and the monitor of 10.2. Then the staff screen's "Send a test alert" button (built with I0-03; writes one error on the app), **and again two hours later** | **two** alert emails for the same error. For sites and pictures: Issues is on, the automation and the alert are active | |
| I0-26 | A | Levuche's side of M53 | with the team | revert |
| I0-27 | A, O | BuildBase's side of M53, settings off by default | its tests; no change for an app that sets nothing | don't merge |
| I0-30 | O | Turn the settings of M53 on, dev, then production (6.6) | with the team | off, one at a time |
| I0-01 | O | Merge the change that keeps the purge from removing a site that ever sold (31-data), alone in its release | test site with an order survives the purge on dev; LSC | revert |
| I0-29 | O | **Save today's order link secret** (9.5 step 1) | with the team | none needed |
| **I0-35** | A, O | 2.7 step 6 | with the team | none |
| **I0-39a** | O | **The Cloudflare tokens, first half** (8.2): make the environment `backup`, every token and R2 pair, and save each in its environment. **Before the pull request that uses them is merged** (P0-42): backup.yml then reads names that exist nowhere else, and without them no backup is made from that night on | each environment lists its names; nothing else changed: the old secret still works | delete the new ones |
| | A | then P0-42: backup.yml, fonts.yml, preview.yml, `scripts/r2-items.mjs`, CODEOWNERS; the same in website and ui | each workflow of 8.2 green once with the new secrets, the backup started by hand the same day | revert |
| **I0-39b** | O | **Second half**, after all of them ran green: delete the old repository secrets, then the old token. **Before I0-14**, whose locks a wide token could lift. In the steps and tables of this file "I0-39" means both halves | the old secret is gone; a pull request whose preview step lists D1 databases is refused | none: a deleted token can't come back, make a new one |
| **I0-40** | O | **Domain care** (2.8 rows 1 to 3, M100): paid years ahead, renewed by themselves, locked, two people | the end dates in `Levuche/ops/settings-log.md` | none needed |
| **I0-38** | A, then O | **The order door** (M91, 30-api C63): the website's release with `/order`, logs without addresses (10.1) and the deploy's check; then BuildBase's setting on dev, a receipt of each kind opened; then production (6.6). | the deploy's step is green; a new receipt names `levuche.com/order` and opens; an old `levuche.page/order` link still opens; no `token=` in the logs | the setting back to `levuche.page/order`. The door stays |

**Then, the groundwork.** Rows may run side by side unless one names another.

| Step | Who | Do | Check | Undo |
|---|---|---|---|---|
| I0-02 | O | os#3352 is merged (Dec 25, 09:09 UTC): ask for a store sign-in link on dev | the email arrives, and counts in the sign-in day (10.5) | revert app#1493 on dev |
| I0-05 | O | Two-step sign-in for every member of Cloudflare, GitHub, BuildBase, Stripe, then require it on Cloudflare and GitHub. Fewer administrators on Cloudflare | members' pages | untick "require" |
| I0-06 | O | Read BuildBase's plan (6.1) and today's values of `AFFILIATES_PAYPAL`, `LIVE_SELLING_PILOT` | numbers written into 6.1 | |
| I0-07 | O | New dev key (9.4; the dev app by 9.3), end date one year on, calendar entry | dev `/_health` ready, a test buy, help sync | old key until switched off |
| I0-08 | A | Look up reserved names on both databases, then the pull request of 2.5 | the address box refuses `buyer`; old rows still open | remove names |
| I0-09 | O, or A with his yes | The rest of DNS: `www`, `mail` MX, `rua`, the four "no mail" records on levuche.page (2.1, 2.2). One at a time | www opens levuche.com; test mail to three providers passes | old values, noted first |
| I0-10 | O | Lowest TLS 1.2, both zones | an own-domain page and the app open | 1.0 |
| I0-11 | O | GitHub rules (8.4) | a wrongly named branch can't merge | untick |
| I0-12 | A with his yes | Labels and milestones (8.5) | | delete |
| I0-13 | A | Dev flags from secrets to `vars` (9.1 rule 6), values copied exactly | "Check selling is set up" green on dev, then production; LSC | revert: the variables stay, so nothing needs setting (9.1 rule 6) |
| **I0-37** | A | The workflow "Run a data script" (8.3) and `scripts/check-zone.mjs` (2.7) | a dry run of each on dev | remove |
| I0-14 | O, or A with his yes | Create `levuche-archive-dev` and `levuche-archive`, the locks on `service-files/` and `erasure/` **and not yet on `legal/`** (5.1). No database: the selling tables stay in `levuche-app` (M93) | bucket lock list | delete while empty |
| I0-15 | A | **The selling tables in their new shape, on dev** (4.5): first `sellingDb()`, its test and the four split joins, then, as a pull request of its own, migrations 0097 and 0099. With it quiet logs, the report job, the size job, `BACKUP_BUCKET` strict (4.4, 4.6). Any new event is ticked on dev only after it | 4.5's checks on dev; "Run workflow" on the backup is green with no number in the log; a run with a wrong bucket opens the issue | 4.5 |
| **I0-31** | A | Buy key's code and the health page: `sites/src/buy.ts` reads `BUILDBASE_BUY_TOKEN` with the fallback (6.3); `/_health` gains the fields of 10.3; `build` on both and the deploy's check (8.3); `WRITES_PAUSED` in the app, the sites Worker, its crons and the webhook (1.8) | tests with and without each; on dev `WRITES_PAUSED=on` in the dashboard: a save, a buy and a webhook answer 503, pages open, a deploy doesn't switch it off | revert |
| I0-16 | O | The same in production (4.5 rows 1b to 5): stores and fill released, backfill, a backup by hand, a day later the migrations; the day after them the small pull request that lets production's backup ask for 0097's two tables (4.6) | Q7 the same numbers before and after, Q10 and Q12 = 0, LSC | roll back Workers (12.4): old code writes to the new tables |
| I0-17 | A | Archive: writer, 04:00 cron, one-off fill of today's terms, the check at every deploy (section 5, 8.3) | one file deleted from dev's `service-files/` is still in the archive, is counted in `onlyHere`, and comes back with 12.6's command; `missingTerms: 0`; the deploy check fails for a made-up new hash and only warns with a wrong BuildBase key | switch the cron off in the file |
| **I0-36** | O | **The lock on `legal/` in production** (5.1 row 2), after I0-17 is released and 31-data 0.6's check is green there | `r2 bucket lock list`; every hash in `consents` opens | an administrator takes the rule off; what is in it stays |
| I0-18 | A | BuildBase parent branch `commerce/selling-phase-0`: after slice 1: server key limits, checkout limits per seller and visitor (C38), order link ring (reads both, signs old), `{{#if}}` and `{{#each}}` in templates (I0-28) | its tests; 6,000 checkout starts for one seller don't stop another | don't merge |
| I0-28 | A | **Choices inside email templates** (M51; 50-messages 1.9, E1 and E3), part of I0-18. No new order email is written before it is live | today's templates send the same bytes as before; a dev template with both blocks reads right, full and empty | revert |
| I0-19 | O | Merge it (slice 2), deploy; read the log line of 9.5 step 3; then 9.5 steps 4 and 5, the last a week later | old and new receipts open | 9.5 |
| **I0-34** | O | Cloudflare > Turnstile: one widget "Levuche checkout" for the name `levuche.page` (it covers all below it), one for `sites-dev.levuche.com`; `TURNSTILE_SECRET_KEY` on both sites Workers, the site keys to the agent. **Creators' own domains aren't on a widget and needn't be**: the check for them stands on levuche.page (6.3). Before `checkoutLimits` is on | over the limit on dev: the check shows, and lets a person through; the same started from an own domain | `checkoutLimits` off |
| I0-20 | O | Buy key: role, key, secret on dev, then production (6.3), after I0-31 is live there | `/_health` `buyKey: true`; a test buy on dev; LSC | delete the secret |
| I0-21 | A | `app-ui` and `data-table` without `next/*` (seven files, 20-design 4.1); tests drive dark and automatic themes (20-design, 60-tests) | "Check and build" | revert |
| I0-22 | O | `REPORT_ALERT_TO` on both app Workers (dev by 9.3); dev's buyer terms link; untick `user.registered` on dev | a test report arrives | old values |
| I0-23 | O | Better Stack checks 6, 7 and 10 (10.3) | pause and see one alert | delete |
| I0-24 | O | Stripe checks 1 to 4 and 6 (7.1). A PayPal Business account with Payouts | | |
| I0-25 | O | DNSSEC for levuche.page, on a quiet day, last | `dig` or a DNSSEC checker says valid; creator pages open from a phone | DS away at the registrar, wait a day, then off |

Phase 0 is done when 00-master's line for it is true: **I0-01, -03, -04, -07, -08, -13 to -21 and -26 to -40 checked in production.** What goes first (Release 1, M94) is 70-work's list.

### 11.1 Phase 1: make selling safe

The order in one line: BuildBase off by default → dev on → events on dev → everything tried on dev → keys split on dev → a restore practiced → release → events → keys split → store sign-in → screens, closing last → new types. **No table moves in this phase any more** (M93): 0097 went out in phase 0.

| Step | Who | Do | Check | Undo |
|---|---|---|---|---|
| I1-01 | A | BuildBase parent branch `commerce/selling-phase-1`: closing, seller and buyer notices, disputes, late parcels (C30, M57), own team, country and tax, who sold it (C54), repairing a parcel (C52), a to-do that can't be done (C53), room for buyers' holds (C38), email classes, guest calls with the visitor's address (C37), staff grant and pause route (C39), agents' mark (C59), link versions (C12), the rest of a deposit (C60), large sellers (C61), `buyer.erased`, catch-up beyond 1,000 sellers (30-api, 31-data). Every item an option, off | its tests; no change for an app that sets nothing; 40 downloads in a minute from 40 visitors through one Worker get no 429, 11 from one do | don't merge |
| I1-02 | O | Merge to main, in the three slices of 70-work 1.4; everything below waits for the slice it needs | deploy green, index jobs say `succeeded`, dev test buy, LSC | revert, deploy |
| I1-03 | O | On dev: options of 6.6, the staff grant on dev's role, notices of 6.8, merge tags, class caps. In Release 1: its settings alone (31-data 5.3, 1.1a), `end-agent-sessions` for dev's tenant and then `personOnlyMoney`, the six templates of Release 1 **saved now**, because their ids come with BuildBase's slice 3, and `buyer.erased` ticked, then `erase-again` once (30-api C34) | 6.6, 6.8 | off |
| I1-04 | A | App, merged to dev after I0-15: `CLOSING`, `STAFF_ORDERS` on, closing screens, "To do", dispute screen, `BUYER_KEY_SECRETS` code, cron :25, `levuche.page/order/*` actions, erasure list, order links only on levuche.page (M65), the words behind `EMAIL_TROUBLE` and `ORDERS_RESTORING` (1.8) | tests of phase 1 in 60-tests; each of the two set to `on` on dev for a minute | revert |
| I1-05 | O | `BUYER_KEY_SECRETS` on app and sites, dev (by 9.3) then production, before I1-04 is merged and before I1-07, kept in the password manager | an old stop still stops | never remove |
| I1-10 | | **Gone** (was dev's move to a second database, M93). The step lives on as 4.7. Whatever waited for it waits for I0-15 | | |
| I1-06 | O, or A with his yes | Tick the ten events of phase 1 on dev (6.4; `buyer.erased` went first, at I1-03), after I0-15 and once I1-04's code is there | make each happen: a test dispute, a refund that fails, a deposit, a close and its undo, an erased buyer. Notice, email, Logs 200 | untick |
| **I1-19** | O | **Release 1's changed pages on levuche.com.** Help and Privacy only: Privacy gets a new version and its hash in website/content/legal-versions.json (nobody has to agree to it), and the owner presses Publish in BuildBase Docs, because the page is read from there. **No terms page changes in Release 1**: the app offers a text for agreement only when its hash fits the version in decisions.ts, so a changed line without a new version stops every agreement, and with one every seller must agree again. The line on refunds waits for the one version of I1-13 | the page shows the new version; `e2e/legal-versions.spec.ts` green; Start selling still shows the Seller terms | publish the version before |
| I1-14 | A, O | Restore test on dev (the owner types the `wrangler d1 time-travel` lines in their terminal, the agent does the rest) by 31-data 7.2, timed, with `WRITES_PAUSED`; **after I1-11 on dev**, because the middle of a restore runs scripts with the split key; **before I1-07**; the time written in 12.6 | 31-data's checks Q1 to Q12; one old receipt opens with its policies; both backfills ran with `BUILDBASE_SCRIPTS_TOKEN` | |
| **I1-15** | O | BuildBase's database can be restored to any minute (31-data 7.3), **before I1-07** | a restore to a minute on a copy | |
| I1-07 | O | **Release to `main`**, an ordinary one: nothing is switched off, no row moves. `BUYER_ACCESS_SECRET` and `BUYER_KEY_SECRETS` are on production's Workers before it. `CLOSING`, `DISPUTES_LIST`, `STAFF_ORDERS`, `BUYER_ACCOUNTS` off in production | both `/_health` show the same `build`; LSC; `backfill-first-order` once more, for orders between I0-16 and this release: it finds none | 12.4 |
| **I1-16** | | **Gone** (was production's move). Whatever waited for it waits for I0-16 and I1-07 | | |
| I1-08 | O | `recordTax` and `sellerAtSale` in production, **the same day as I1-07** (1.8). The same day `end-agent-sessions` for live's tenant, then `personOnlyMoney`; `buyer.erased` ticked, `erase-again` once for what came before the tick (30-api C34), then `revokeOnErasure`. Then merge tags and templates, then the options and notices, one group a day: refunds, disputes, payouts, sales | send each to ourselves; one real order by somebody who isn't on that site's team (M19 stops the owner on his own site) | switch the event off |
| I1-09 | O | Tick the ten events in production (`buyer.erased` went first, at I1-08), after I1-07: its code takes them, and 0097 has been there since I0-16 | Logs 200 | untick |
| I1-11 | O | Split the keys: `levuche-sites`, `levuche-app`, `levuche-content`, `levuche-scripts` (6.3), dev for a week, then production. With the buy key that makes five. `marketplace_staff` on the app's role alone, no update on orders on any. Before staff pages are on | no 403 in the logs, LSC; a dry run of `backfill-origins` with the scripts' key; that key gets 403 on `users` and on every write | put the old key back |
| **I1-07a** | O | **Store sign-in on in production** (M59; was I2-19): `BUYER_ACCESS_SECRET` is on sites since before I1-07; now `BUYER_ACCOUNTS=on` in the file. **Needed before `CLOSING=on`** | `/access` on a live page: link arrives, opens Your purchases with the orders of that email, on the levuche.page address also for a site with its own domain | `off`; receipts still open every order |
| **I1-17** | O | **Phase 1's screens on, one release each, in this order**, each after its live check (60-tests 8.2): 1 `DISPUTES_LIST`, with the owner's and an admin's sign-in · 2 `STAFF_ORDERS`, after I1-11 · 3 `CLOSING`, last: after I1-07a, I1-09 and 1, and only then may an owner who sells delete the account (SS-25) | LV-13, LV-19; LSC after each | the switch |
| I1-12 | O | `BUYER_EMAILS_PER_DAY`, then `BUYER_EMAILS` on both production Workers, when he wants news from sellers live, after I1-07 | the run stops at the cap on dev | off on both |
| I1-13 | O | After O2, O3(a) and O10: **every row of 00-master 6.1, the only list, is in the one version that goes out**, published, 30 days, then the types **`call`, `physical`, `service`** in production, one a week, each with its row of 6.7 | one real order each, by somebody outside that site's team | retire the type |

Two releases that bring code and switch it on are always two (safety rule 5). Anything red after I1-07: 12.8 or 12.4 comes first; every old order opens.

### 11.2 Phase 2: buyer site and earnings

| Step | Who | Do | Check | Undo |
|---|---|---|---|---|
| I2-01 | O | Confirm the address (O1) | his yes | |
| I2-02 | A, O | BuildBase `commerce/selling-phase-2`: `access: 'buyer'`, payees with country and name (C56), summary, order list, sellers, fans' emails and terms (C57), stores' sign-ins ended (C58), deletion and the copy of someone's data (30-api 11), **sign-in limits that don't count the buyer Worker's one address: tries per code and per session, an alert from 300 a minute, no number that refuses for the whole client** (1.3, C37). First of all 60-tests UN-09: does the hosted page ask "Continue as {email}?"; if not, that is built first. Merge | a buyer session is refused on `/workspaces`, `/me/sales`, `/me/selling`, `/me/items`, `/me/billing`, `/profile/email`; **400 sign-ins in a minute from one Worker get no 429** | revert |
| I2-03 | O | Access: add `buyer-dev.levuche.com` (2.4) | after I2-08 a private window shows the team sign-in | remove |
| I2-04 | O | Dev: email method from link to code | app-dev sends a code | back |
| I2-05 | O | Dev: buyer client with access `buyer`, look and words (6.2) | the list | delete it |
| I2-06 | O | GitHub `development`: `BUILDBASE_BUYER_CLIENT_ID`; the origin of dev's sign-in page to the agent, for the file (3.1) | | delete |
| I2-07 | A | `StoreDirectory`, `BuyerNews`, `StoreSessions`, `FanTerms` on the sites Worker, `app/buyer/`, CI, deploy, nightly, docs/BUYER.md, AUTH.md, ROLES.md, BRANCHES.md, `BUYER_SITE` off | CI green | revert |
| I2-08 | O, then A | **The owner puts the new Worker up once from their own terminal** (`npm run buyer:deploy:dev`, site off) and adds it to the token of `development`: a token can't be given a Worker that isn't there (8.2). Then merge to dev | `/_health` answers, `site: "off"`; the closed page shows | revert; then delete the Worker, its domain and certificate in the dashboard |
| I2-09 | O | Two secrets on dev (9.3) | `/_health` all true | delete |
| I2-10 | A | `BUYER_SITE` on for dev, `secrets.required` for dev | two stores' orders, two programs, one PayPal address; the "only a creator's cookie" test; phone and computer; dark | off, deploy |
| I2-11 | A | Every POST of the app refuses `Origin: https://buyer.levuche.com`. app/src/lib/same-origin.ts already does for forms; a test lists every route and action | the test | |
| I2-12 | O | PayPal sandbox: 7.2 steps 1 to 5, then **dev back to 72 hours, confirm, hold 30, least $25** | a share reads Paid; dev and production settings match | remove the details |
| I2-13 | O | Tick `affiliate.joined` in production once its code is on `main` | a waiting fan reaches the seller | untick |
| I2-14 | O | Terms, privacy, help links and panel words on the sign-in page, both environments | auth page foot | clear |
| I2-15 | O | Production: client with access `buyer`, GitHub variable. **The two secrets wait for I2-16**, as on dev: a Worker that doesn't exist takes none | the list | delete |
| I2-16 | O | The new Worker once from the owner's terminal and into production's token, as in I2-08. Then release with `BUYER_SITE` off, no `secrets.required`. **Then** both secrets on `levuche-buyer`, with **other values than dev** (9.3) | first `/_health` with `ok: false` and the closed page; after the secrets `ok: true`; LSC | leave it off |
| I2-18 | O | Second release: `BUYER_SITE` on, `secrets.required`; the first-deploy skip in `buyer.spec.ts` taken out (8.3) | somebody on neither site's team buys on two sites (M19), signs in, opens both, signs out; LSC | `off` in the dashboard, then in the file |
| I2-17 | O | **After I2-18**, so the closed site's 503s raise nothing: alert and automation, Better Stack 8 and 9, status page line (10.2, 10.3) | an alert arrives when the check's word is changed for a minute | delete |
| I2-19 | O | **Moved to phase 1 as I1-07a.** Here only: look that it is still on | `/access` on a live page | |
| I2-20 | O | Links to the buyer site, last: `BUYER_SITE` on for app and sites (1.8), then the receipt's template | a receipt's link opens it | `off`; the template's earlier text |
| I2-21 | O | PayPal live (O9): 7.2 with rows 6 to 8 (fans' money apart, country and name first, O3(b)); fans' terms published; sellers' programs on; `OWNER_AFFILIATES=on` for app and sites in one release | the first program saves; first payout reads Paid | off: owed money waits, nobody loses it |
| **I2-22** | A, O | **A cookie for the dashboard alone** (2.7, C62, M73): kit, app, website, each its own release, dev first | right after the release, for a **new** sign-in with no old cookie: a request to another name below levuche.com carries no session; levuche.com still shows who is signed in. For everybody only when the last step of 2.7 is out, 30 days later | the app goes on reading the old cookie for 30 days, so revert is safe |

I2-21 doesn't hold up I2-18: Earnings shows "nothing yet" until then.

### 11.3 Phase 3: requests, Inbox, Buyers

| Step | Who | Do | Check | Undo |
|---|---|---|---|---|
| I3-01 | A, O | BuildBase `commerce/selling-phase-3`: requests with clocks in its hourly pass, guest threads, moving a guest's rows, all order links at once, buyers list, shop helper role. Merge | API tests on dev | revert while options are off |
| I3-02 | A | REQUEST_LIMITER and MESSAGE_LIMITER (1.3), screens on dev | 60-tests, phase 3 | revert |
| I3-03 | O | Events of phase 3 and the new notices on dev, then production after the release | Logs 200 for each | untick |
| I3-04 | A, O | Clock test on dev: BuildBase has no clock of its own to move, so the owner runs `age-selling-rows.ts` (60-tests 1) from the run-migration workflow for day 3, 6, 7 | one email each, none twice | option off |
| I3-05 | O | After O2: windows and clocks as the lawyer left them; every phase 3 row of 00-master 6.1 went out with I1-13's version, or 30 more days start now | | |
| I3-06 | O | Release, `ORDER_REQUESTS` on in the file; BuildBase's settings of phase 3 (1.8) on in production for the owner's own site for a week, then for all | a refund asked, answered and paid | option off: old requests stay answerable |
| I3-07 | O | DMARC on `mail.levuche.com` (2.6) | three providers | `p=none` |
| I3-08 | O | Look at the email day; raise the plan if a normal day passes 60% | | |

### 11.4 Phase 4: finish the account

| Step | Who | Do | Check | Undo |
|---|---|---|---|---|
| I4-01 | A, O | BuildBase `commerce/selling-phase-4`: second email, owner change, clean and unique workspace members. Merge | duplicates counted before the unique index | revert before the index is built |
| I4-02 | A | `StoreDoor` on sites, then `STORE_DOOR` on buyer with the "Continue to {seller}" page (3.6, M49), in two releases | one press and the store opens signed in, with scripts on and off, always on the levuche.page address, also for a site with its own domain (M65); no CSP report; the link works once, for 60 seconds | remove the binding |
| I4-03 | O | Events and notices of phase 4 | Logs 200 | untick |
| I4-04 | A | Handover on dev: the new owner sees no old buyers' news consent (M25) | 60-tests | option off |
| I4-05 | O | Plan BuildBase's next database upgrade before phase 5 | a date | |

### 11.5 Phase 5: tickets, memberships, courses

| Step | Who | Do | Check | Undo |
|---|---|---|---|---|
| I5-01 | A, O | BuildBase parts, one parent branch per type | | |
| I5-02 | O | Types on dev; memberships' failed-payment emails and 7 days of grace; `item_subscription.*` on dev | a renewal and a failed card with Stripe's test clock | retire the type |
| I5-03 | O | Decide where course videos live. Cloudflare Stream or BuildBase's storage: cost per hour watched decides | a table of costs | |
| I5-04 | A | The new pages under `/order/…` and `/account/…` (2.5) | | |
| I5-05 | O | Terms, 30 days, types in production, one type at a time | one real order each | retire |

### 11.6 Phase 6: blocked countries

| Step | Who | Do | Check | Undo |
|---|---|---|---|---|
| I6-01 | O | The tax adviser's written answer (O3) | in the folder | |
| I6-02 | A, O | BuildBase: credit notes, tax per country, withdrawal rules | adviser reads sample invoices | |
| I6-03 | O | Stripe Tax and registrations; currencies EUR, GBP; tax setting | test buy from each region on dev | old settings |
| I6-04 | A | The country list in app/src/lib/selling/buyer-countries.ts:70 to 113 and the same list in every item type: EU and UK, then India, Brazil, Mexico | a buyer in each can pay on dev; Cuba, Iran, North Korea can't | put the list back: old orders stay |
| I6-05 | O | One region per release, a week apart | LSC, orders have a tax record | same |

---

## 12. Runbooks

Who acts: the owner, or whoever has his access that day. First line for each: write the time, what you saw and what you did into a new file `incidents/<date>-<word>.md` in the **private** repository `Levuche/ops` (I0-33; no names of buyers there either). **Nothing about a leak, a hole, an outage's cause or people's data goes into Levuche/app or any other public repository**, not in an issue, a branch name or a pull request's title. A public issue may be opened after the fix, without the cause.

**The big switches**

| Switch | Where | Stops | Keeps working |
|---|---|---|---|
| All buying | app `/staff`, the kill switch (`ops_flags.selling`), no deploy | new orders on every site | order pages, downloads, refunds, sign-in |
| Buyer site | `BUYER_SITE` (3.8) | buyer.levuche.com | everything else |
| What people read while mail or orders are being put right | `EMAIL_TROUBLE`, `ORDERS_RESTORING` (1.8) | nothing | everything; only words change |
| Where receipts lead | `ORDER_PAGE` on the website Worker (1.8, 12.10) | nothing | every receipt, by another host |
| Every write | `WRITES_PAUSED` = `on` on **both** app and sites, in the dashboard (1.8). For restores and the move of 4.7, not for outages | saves, publishing, buying, refunds from our screens, webhooks, crons | reading: pages, order pages, downloads already allowed. Sales that were already on Stripe's page are paid; the catch-up finds them |

### 12.1 BuildBase is down or slow

| Step | Do |
|---|---|
| See it | Better Stack 7, `/_health` `buildbase: false`, "busy" pages |
| Now | Nothing to switch at first: buy pages answer "busy, press again" after 8 seconds and keep the form, no card is charged. Creator pages stay up; they don't need BuildBase |
| After 15 minutes | Kill switch off, so buyers read "not taking orders now" and don't try again and again. Status page: "Buying and sign-in are down" |
| Cause | the last BuildBase deploy first (its workflow's log), then server, MongoDB, Redis |
| After | kill switch on. Events lost in the gap: the hourly catch-up fills them; run it by hand for the hours of the outage. Webhook logs: send "throttled" ones again. Check that each paid order in Stripe has a paid order in BuildBase (console > Billing > Selling > Settings, "Your sellers' Stripe events") |

### 12.2 Stripe is down, or refuses

| Step | Do |
|---|---|
| See it | status.stripe.com; `REFUND_FAILED`; checkouts don't open |
| Now | kill switch off if checkouts don't open. Refunds: tell sellers to wait, never to press twice; a refund with an unknown answer shows "Checking with the bank" and is looked up before any new one |
| After | Stripe sends its events again by itself for days, and BuildBase's hourly pass reads the missed ones. Kill switch on |
| Only one seller is refused | not an outage: SS-14 shows what Stripe wants from them |

### 12.3 The email day is used up

| Step | Do |
|---|---|
| See it | L-02 at 80%; `SEND_LIMIT_REACHED` in the logs |
| Now, by A or O | `BUYER_EMAILS_PER_DAY` = `0` on the sites Worker in the dashboard. Class 2 has already stopped (10.5). O: `EMAIL_TROUBLE` = `on` on the sites and buyer Workers, so people know why a code or receipt is late; off when mail flows again |
| Raise it | BuildBase > Settings > Billing: a bigger plan number works at once |
| If receipts were stopped | orders are safe and the page after paying shows everything. After midnight UTC, send the missed receipts again (30-api, "resend receipt") for orders paid in the gap. Buyers can sign in: codes have their own day |
| If it was abuse | one seller's news or a form: switch selling off for that site at `/staff` |

### 12.4 A wrong deploy

| Broken | Fast way back | Then |
|---|---|---|
| sites | `cd sites && npx wrangler deployments list`, then `npx wrangler rollback <version>` **without `--message`**: with it wrangler skips its questions, and one of them is the warning that a secret differs (DOCS) | revert the pull request on `dev`, release. **Until then the next deploy brings the fault back** |
| app | `npx wrangler rollback <version> --name levuche-app` | same |
| website | `npx wrangler rollback <version> --name levuche-com`, after a look at the dates below: the order door must stay | same |
| buyer | `BUYER_SITE` off, or rollback in `buyer/` | same |
| pictures | rollback in `pictures/` | same |
| BuildBase | revert the merge on `main`; its deploy puts the previous image back by itself when its health check fails | dev test buy |

**Before any rollback, compare dates.** A version carries its secrets and plain variables with it.

| Since the version you want to go back to, was there … | Then |
|---|---|
| a changed secret (9.4; the audit log says) | don't roll back: it brings the old key back, and if that key was switched off all buying stops. Revert the pull request and deploy. If you must: roll back, put today's secret again at once, look at `/_health` |
| a changed switch in the dashboard or the file | set it again right after |
| migration 0097 (I0-15, I0-16) | fine: code from before it writes to the rebuilt tables, the nightly job fills `seller_id` (31-data 4.3) |
| `BUYER_KEY_SECRETS`, or `BUYER_ACCESS_SECRET`, put in for the first time | set it again right after, or old stops aren't seen |
| the order door (website, I0-38) | **never to a version without it**: every receipt since then would open "not found". Revert the pull request that broke, keep the door |
| the move of 4.7, one day | never past it without 31-data 5.7, step 6: the old code reads the old tables |
| a migration | fine: migrations only add |

- Rolling back a Worker doesn't roll back a database. That is why migrations only add (4.3), and why the old code runs on the new tables.
- Roll back sites **before** app when both changed: buyers are on sites.
- A rollback isn't possible past a deleted bucket or database, or to a version older than the 100 newest (DOCS: older ones can be deleted after 30 days). On `levuche-app-dev` previews use up the 100, so there a new deploy is the way back. So a bucket or database is never deleted in the month after its last use.
- A setting, not code: put the value back in the dashboard, then in the file.
- After: LSC.

### 12.5 A secret leaked

1. Rotate it now (9.4). Don't wait to learn how it leaked.
2. Delete it where it showed (file, chat, log), but treat it as known for good.
3. Look at what it could do since: Cloudflare audit log, BuildBase > Settings > audit, Stripe logs, GitHub audit log.
4. People's data may have been read: write down what and how many, and ask the lawyer about telling them. Some laws give 72 hours.

| Secret | Extra steps |
|---|---|
| `BUILDBASE_API_TOKEN` | deactivate the old key at once, before the new one is everywhere: buying stops for minutes. That is right. Then new key on sites, app, website, GitHub |
| `SESSION_SEAL_KEYS` | only the new key; everyone signs in again |
| Creators' sessions | end them all (I0-35's script) |
| `ORDER_LINK_KEYS`, or the legacy secret | new key first, old one still read. Then new links for the orders signed with the leaked key |
| `CLOUDFLARE_API_TOKEN` of any environment, `CLOUDFLARE_BACKUP_TOKEN` | delete it first, then look for new Workers, versions, routes, DNS records. D1 rights count for the whole account (RI-33): compare production's counts with last night's `latest.json`, and treat people's data as read |
| An R2 pair | delete it in R2 > API tokens; the pair of `backup` or `production` could read every backup: people's data as read. Locked files can't have been changed |
| `BUILDBASE_SCRIPTS_TOKEN` | off at once, nothing stops; orders of that environment as read |
| Stripe key | roll it in Stripe with no overlap, save in BuildBase, a test buy |
| PayPal | new secret in PayPal, save in BuildBase, Test; look at the last payouts |

### 12.6 Restore data

| Lost or wrong | Do |
|---|---|
| A few rows in D1 | **Time Travel can't help here: it only puts the whole database back in place, and can't copy a past state into another one (DOCS).** 1 `npx wrangler d1 create levuche-scratch`. 2 the newest file in `levuche-backups/<target>/` from before the fault, unpacked: `npx wrangler d1 execute levuche-scratch --remote --file=backup.sql`. 3 read the lost rows there, write them back **by key** with `INSERT OR IGNORE`, or an `UPDATE` that names the wrong value. 4 delete the scratch database and the files. Rows newer than that file: either they are given up, knowingly, or the whole database goes back, next row |
| A whole D1 database | **31-data 7.2, all its steps, in that order.** In short, the switches first: `WRITES_PAUSED` on and `SELLING` off on **both** Workers (neither stands in a database, so the restore can't flip them back; the kill switch in `ops_flags` does come back **on** when `levuche-app` is restored) → `BUYER_EMAILS` off → note the bookmark of now and save what is there with an export → Time Travel, keep the bookmark it prints → **kill switch off again at once: `ops_flags.selling` = 0** → **the migrations again** (`npx wrangler d1 migrations apply DB --remote`), since the restore took back the newest ones and the live code needs their columns → put the rows back from the export (closing emails already sent are marked with them) → `WRITES_PAUSED` off on the **sites** Worker alone, because the catch-up is a cron and none runs while it is on; `SELLING` and the kill switch still hold buying → fill the gap from BuildBase with the catch-up (`job_state`, 31-data 7.2 step 6) and the two backfills, by "Run a data script" with the scripts' key (`BUILDBASE_SCRIPTS_TOKEN`; any other key of ours gets 403) → erase again from `erasure/` → 31-data's checks → LSC on dev's twin → `WRITES_PAUSED` deleted on the app too, `SELLING` on, kill switch on, `BUYER_EMAILS` last. Skipping the export loses the newest consents, which exist only there |
| D1 gone, or older than 30 days | newest file in `levuche-backups/<target>/` → new database → `wrangler d1 execute` → point the ids in both wrangler files at it → deploy → 31-data 7.2 from the step "put the rows back". A database deleted by mistake: Cloudflare can undelete it for 7 days (DOCS, D1 changelog Oct 23, 2026), so ask first |
| Delivered work | "Run a data script" (8.3), `put-back-file`, `--id=<file id> --write`: copies `service-files/<id>` from `levuche-archive` to `levuche-files` under the same name with its type, refuses when `erasure/` names it, and leaves a file that is there alone. By hand: `npx wrangler r2 object get levuche-archive/service-files/<id> --remote --file=x`, then `npx wrangler r2 object put levuche-files/service-files/<id> --remote --file=x --content-type=<type>`, then delete `x` |
| Terms text | `levuche-archive/legal/<hash>.json` to `levuche-files`, the same two commands. Sellers' policies: they live in the archive alone; lost there, write it again from `policy_versions` (30-api C45) |
| BuildBase's MongoDB | **31-data 7.3**, all its steps in that order, with `ORDERS_RESTORING` on (1.8) and selling off |

The selling tables are in the same database (M93), so one restore brings back both, to the same moment. After the move of 4.7 each has its own.

Rehearse the second and third row on dev once per phase; write the minutes here: phase 1 ___, phase 2 ___, phase 3 ___.

### 12.7 Others

| What | Do |
|---|---|
| Webhook endpoint "Auto-disabled" | find the failing answer in Logs → fix → turn on → send refused ones again → catch-up for the gap |
| D1 is down, BuildBase isn't | creator pages come from cache where they can. Buying stops by itself (the kill switch can't be read, so it counts as off, app/src/lib/selling/switches.ts:84). The buyer site still lists purchases without pictures |
| Cloudflare is down | nothing to do but the status page, which is on Better Stack. BuildBase still takes Stripe's events |
| PayPal refuses payouts | shares stay approved and are tried again. Look for: no balance, Payouts switched off, new address on hold. Tell fans only after 3 days |
| A fake "buyer" page or handle | staff > pause the site; report the address to Cloudflare; `RESERVED_HANDLES` |
| `buyer.levuche.com` shows a certificate error | Workers & Pages > levuche-buyer > Domains: certificate state. Remove and add the custom domain; a few minutes |

### 12.8 A deploy that stopped half way

The order is migrations, pictures, app, sites, (buyer). When sites fails, the app already runs the new code while buyers get the old.

| Step | Do |
|---|---|
| See it | the deploy is red, or its step "Check app and sites run the same build" is. `/api/health` and `/_health` name different `build`s |
| Which one is where | `npx wrangler deployments list --name levuche-app`, `--name levuche-sites` |
| Is the commit still the newest of its branch? | **Yes:** Actions > the run > Re-run failed jobs. **No:** Actions > Deploy to Cloudflare > Run workflow on `main` (or `dev`). An old run started again deploys nothing: it sees that the branch has moved on (deploy.yml, "Still the newest push") |
| Sites can't go out within 15 minutes | roll the **app** back too (12.4), so that both are old. Migrations stay: old code runs on them |
| It was the release of the move of 4.7 | selling is off anyway. Leave it off, get both Workers to one build, then copy and compare (31-data 5.7). Never turn selling on with two builds |
| Only the buyer Worker failed | nothing to hurry: "Fail if the buyer site did not deploy" turned the run red on purpose. The old one goes on |
| Only the checks in the browser failed | the code is live. Read the report first; roll back only for a real fault. With the kill switch off the buy page's check may be red by itself |
| After | LSC; a line in `Levuche/ops` |

### 12.9 Someone floods checkouts or forms

| Step | Do |
|---|---|
| See it | the alert "checkout starts 5 times the usual hour" (10.2), or many unpaid orders for one site |
| Is it one site? | Look first; the runbook is with the team. `/staff` > that site > selling off only when the seller asks, or when stolen cards are paid with. Tell the seller what buyers see |
| Is it one network? | Cloudflare > levuche.page > Security > WAF > Custom rules: Managed Challenge for `http.request.uri.path contains "/buy/"` and that address range. **Never for `/order`, and never on levuche.com's `/api/webhooks`** |
| Many sites and addresses | the kill switch only when real buyers can't get through anyway |
| Stock or call times held | unpaid checkouts end by themselves (C38) |
| After | rule off after a day; numbers in `Levuche/ops`. Was it paid with stolen cards? Stripe > Radar, and 30-api's fraud warning |

### 12.10 `levuche.page` is marked as dangerous, or gone (M91)

One creator's page with a stolen sign-in form can get the whole domain on Google's list. Browsers then show a red page before every creator page and before the order page.

| Step | Do |
|---|---|
| See it | Search Console's mail "Security issues" (2.8 row 6); buyers write of a red warning; Google's "Safe Browsing site status" page for `levuche.page` |
| First minutes | `/staff`: pause the page that did it, and every other page of that owner. Kill switch off only if the bad page took money |
| **Receipts open again** | the order page needs another host that reaches the sites Worker: O adds the custom domain **`orders.levuche.com`** to `levuche-sites` (Cloudflare > the Worker > Domains; a certificate takes minutes) and sets `ORDER_HOST` = `orders.levuche.com` on it. That name runs no creator's page, only `/order*` and `/_health` (30-api C42; phase 1, tried on dev as `orders-dev.levuche.com`). Before phase 1 is live there is only the next line and Google's review. Then `ORDER_PAGE` = `https://orders.levuche.com/order` on `levuche-com`, in the dashboard, then in the file together with the deploy's check (8.3). Every receipt ever sent now leads there |
| Look | an old receipt's link through `levuche.com/order` opens without a warning. Links from before the door that name `levuche.page/order` still show it: tell those buyers to press on, or send the receipt again |
| Ask for a review | Search Console > Security issues > Request review, with what was removed and when. Often a day or more |
| Creator pages | they stay marked until the review is done. Pages on the creator's own domain aren't on that list. Status page: "Some browsers warn before opening Levuche pages" |
| After | `ORDER_PAGE` may stay on `orders.levuche.com`; `levuche.page/order` goes on too. A file in `incidents/` |

The domain is gone (not renewed, taken away): the same, and at once the registrar (2.8). `levuche.com` itself is gone: nothing here helps, which is why 2.8 comes before everything else.

`orders.levuche.com` is a name below levuche.com. It is our own Worker, and goes on 2.7's list of allowed names. `orders` is a reserved handle already (app/src/lib/handle.ts:96).

---

## 13. Risks

| # | Risk | Who feels it | Answer | Owner of it | Phase |
|---|---|---|---|---|---|
| RI-01 | Error alerts are dead today | everyone who buys | 10.1, I0-03, I0-04 | agent, owner merges | 0 |
| RI-02 | Dev key ends March 11, 2027 | all work on dev | I0-07 | owner | 0 |
| RI-03 | One admin key in 4 places, production's has no end | everyone, if it leaks | 6.3 | owner | 0, 1 |
| RI-04 | A busy day | buyers | more room, buy key | agent, owner | 0 |
| RI-05 | A deploy of BuildBase is a production deploy for every app | all apps | options off by default, 8.4, parent branches | owner | 0 |
| RI-06 | Moving flags from secrets to the file with a wrong value stops buying | buyers | copy exactly, health check in the deploy | agent | 0 |
| RI-07 | DNSSEC set wrong takes all creator pages down | everyone | last step, quiet day, or leave it off | owner | 0 |
| RI-08 | An order link stops working | past buyers | 9.5, I0-29 | owner | 0 |
| RI-09 | Page tables and selling tables in two databases one day, with no shared transaction | sellers' evidence | the rules hold from now on (4.3): one function `sellingDb()`, no join, no shared batch, both writes can repeat, work before its row (M66), a test; so the move is a short stop (31-data 5.7). Until 3 GB there is one database (M93) | agent | at 3 GB |
| RI-10 | The day's emails run out | buyers without receipts | classes, caps, plan number | owner | 1 |
| RI-11 | A webhook is lost after 2.5 minutes | sellers' notices | BuildBase sends the emails (M9), hourly catch-up | agent | 1 |
| RI-12 | A buyer's session used on creator routes | creators | `access: 'buyer'` from day one, our own list, tests | agent | 2 |
| RI-13 | The buyer client is made before `access` is live | creators | order I2-02 before I2-05, and again in production | owner | 2 |
| RI-14 | `bb-session-id` reaches the buyer site | creators | never read or logged; test; gone with the host-only cookie (I2-22) | agent | 2 |
| RI-15 | Many buyers behind one address are taken for one | buyers | each person counted on their own (C37, I2-02) | agent | 1, 2 |
| RI-16 | PayPal can't pay out | fans | earned money waits | owner | 2 |
| RI-17 | Dev left with test settings: no hold, no confirm | wrong trust in tests | I2-12 same day | owner | 2 |
| RI-18 | Plan limits (clients, events, emails) stop a step half way | that phase | I0-06 | owner | 0 |
| RI-19 | A backup job that is green and saves nothing, or red and nobody hears it | everyone, once | strict bucket check, an issue on failure, `jobsFresh`, a copy outside Cloudflare each month, restore tests | agent, owner | 0 |
| RI-20 | D1's 10 GB end | all | the size job opens an issue at 2 GB, the selling tables move at 3 GB (4.7), `page_stats_daily` can go alone | agent | later |
| RI-21 | A lock on the archive keeps something that must go, or a clean-up empties it | a person asking for erasure; every buyer | only our own texts and id lists are locked for good; sellers' policies, which can hold a home address, have no lock (5.2); files 14 days; nothing leaves but by an erasure entry (5.3) | agent, lawyer | 0 |
| RI-22 | A GET is sent twice (0-RTT) | anyone | a GET never changes anything; test. One exception, `/order/file`: 2.3 | agent | all |
| RI-24 | One person holds every access | everything | a second administrator with a key in a safe place; password manager with an emergency contact | owner | 0 |
| RI-25 | Someone sees more than their role needs | buyers, fans, owners | M53 | agent, owner | 0 |
| RI-26 | A switch is on in one Worker and off in the other | buyers, sellers | one table (1.8), one test, one build check (8.3) | agent | 0 |
| RI-27 | A name below levuche.com isn't ours | creators | only our own names there (2.7), a nightly check of the zone, a host-only cookie in phase 2 (I2-22) | owner, agent | 0, 2 |
| RI-28 | A flood of checkouts | sellers | numbers per seller and visitor (6.3, C38), 12.9 | agent | 0 |
| RI-29 | A rollback brings back an old key or an old switch | buyers | 12.4's table of dates | owner | all |
| RI-30 | Repository, issues and logs are public: a hole, an incident or our numbers are read by strangers | buyers, us | `Levuche/ops`, quiet logs (4.6, 8.3), safety rule 6 | agent, owner | 0 |
| RI-31 | Closing goes live before buyers can sign in: a lost receipt is a lost order | buyers of closed sites | I1-07a before I1-17 | owner | 1 |
| RI-32 | Fans' shares are spent, or paid without the details the tax office asks for | fans, us | 7.2 rows 6 to 8, two alerts | owner | 2 |
| **RI-33** | The Cloudflare token for dev can write to production's database: D1 rights count for the whole account. Code on `dev`, and any branch put on the dev app by hand, runs with it | everyone | tokens only in environments, none with D1 for pull requests, the owner reviews `.github` and `scripts` (8.2, 8.4); locks no token can lift (5.1); a copy outside Cloudflare each month (4.6). The whole answer would be a Cloudflare account of its own for dev: the owner's choice, not needed for phase 0 | owner | 0 |
| **RI-34** | `levuche.page` gets marked as dangerous because of one stranger's page | every buyer with a receipt, every creator | the order door on levuche.com (M91), 12.10, Search Console, the Public Suffix List after a test (2.8) | owner, agent | 0 |
| **RI-35** | A domain name lapses or is taken over | everybody, for good | 2.8: paid ahead, locked, two people, a nightly look at the end date | owner | 0 |
| **RI-36** | The door is on the website's Worker: a broken release of a marketing page closes every order | buyers | it answers before Next.js and the cache; the deploy fails without it; a check from outside; never rolled back past it (12.4) | agent | 0 |
