# 31 Data: every fact, table, field and migration

Read at app `03861b2` (dev) and os `6a8a75ae` (main), Dec 25, 2026. This file follows 00-master. Paths: `app/` = Levuche/app, `os/` = saas-os/os, `S/` = `os/server/src/`, `MP/` = `S/model/marketplace/`, `SM/` = `S/services/marketplace/`.

How sure each part is:
- **RUN**: every SQL block here was run on a scratch SQLite 3.45 with all 77 of today's migrations applied first, last on Dec 25 after review round 2 (M91 to M100): 0094 to 0101, in number order and in the order of Release 1, with rows in all nine tables and with none, foreign keys on, each file as one transaction. Every old row came through unchanged, the Workers of today could still write, the triggers and checks answered as written. It was not run on Cloudflare D1.
- **LIVE**: row counts were read from both D1 databases on Dec 25 with `SELECT COUNT(*)` only.
- **READ**: BuildBase shapes and today's behavior were read in code. Nothing in BuildBase was run, and its live data was not read.
- **INFERRED** and **estimate** are marked where they stand.

Contents: 0 What a builder must know first · 1 Rules · 2 Where each fact lives · 3 Map · 4 Tables and collections · 5 Migrations · 6 Ten years · 7 Backups and restore · 8 Keeping and erasing · 9 Checks before building · 10 What a reviewer verifies

## 0. What a builder must know first

| # | Fact | Proof | Effect here |
|---|---|---|---|
| 1 | The tables that grow with orders are **small enough to rebuild now** | LIVE | Rebuilding these tables now costs nothing (0097, 4.3). After a year of sales it would be a stop |
| 2 | `sites.seller_ref` is empty on **every** site, dev and production | LIVE; it is written only when staff pause a site, app/src/lib/selling/switches.ts:208-214 | Backfill in phase 0. Until then `payout.*` and `seller.status_changed` events that name only a seller match no site (app/src/lib/selling-events.ts:159-166) |
| 3 | The order link token may hold only `A-Z a-z 0-9 _ -`, 8 to 200 long | app/src/lib/selling/order.ts:17, app/src/lib/selling/buyer-account.ts:57 | **A key ring token with a dot (research 05 §4.6) would make every new receipt link fail on Levuche.** Two BuildBase readers also split on dots (SM/calendar-sync.service.ts:331-342, SM/affiliate-destinations.service.ts:145-153). Format in 4.17 has no separator |
| 4 | A buyer who deletes their account must lose the files too, also by an old order link | SM/releases.service.ts:816-830 | M23 needs a mark on the order: `buyerErasedAt` (4.6) |
| 5 | An erasure must reach every row that can name the person, sent mail and stored webhook bodies too | 8.4 | Fixed in phase 1, with a repair run |
| 6 | A purge deletes delivered files, service orders, answers, tips, policies and stops of a site that sold | app/src/lib/delete-site.ts:52-115 | The guard in 5.2 goes out first, alone. Nobody has been hurt: no purged site ever had a press (LIVE) |
| 7 | BuildBase's migration runner stops at its first failure, so one refused unique index holds back every later entry | S/migrations/build-tenant-indexes.ts:68-75 | Count duplicates before each unique index (section 9) |
| 8 | Filling `buyerCountry` from a card or a network address would switch off the country refusal: once set, the billing country is never written over it | SM/buyer-countries.service.ts:180-195 | Strict rule in 4.6 |

Corrections to research 05: 42 foreign keys name `sites`, not 47. The thread collection is `message_threads`, not `messages_threads` (os/packages/shared/src/constants/resources.ts:517). `sites` has 39 columns today, 46 after this plan. The index on `sale_confirmations` is `sale_confirmations_by_block`.

## 1. Rules for every change

| # | Rule | Why |
|---|---|---|
| R1 | **Expand, move, contract**, each in its own release. Expand adds only. Contract waits one release and 30 days. 0097 rebuilds eight nearly empty tables in one file: the new shape takes what old code writes, so it counts as expand | Old code runs on the new schema for some minutes at every deploy: migrations run before the Workers (app/.github/workflows/deploy.yml, "Apply database migrations") |
| R2 | **No transactions** in BuildBase production. One document per change of state where possible. Otherwise write the dependent row first and the row that makes it reachable last. Every step can run twice | os/.claude/skills/data-integrity/SKILL.md rules 1 to 4 |
| R3 | **One database, two groups of tables** (M93). The selling tables (4.3, 4.4, and course progress) are reached only through `sellingDb(env)`. No statement names a selling table and a page table together, no `batch()` holds both. A change over both writes the selling group first, the page group last, and can run twice. An event's own row comes after all of it (M66). A test reads every SQL text and fails on a mix (4.3) | The move to a database of its own at 3 GB then changes one function (5.7) |
| R4 | **Index first, then feature.** BuildBase migrations run in the background when the worker starts, while the API already answers. A feature that leans on a unique index stays switched off until `migrations_applied` reads `succeeded` for it | S/migrations/runner-core.ts, os/.claude/rules/database.md |
| R5 | **Words are open lists.** Mongo: `String`, checked in the service against a shared constant, no `enum`. D1: a pattern check, never `IN (...)`. A reader shows an unknown word as "Updated" and never crashes | A closed list costs a copied table per word (app/migrations/0053) |
| R6 | One exception to R5: a word that **grants** something fails closed. An unknown `access` on a sign-in client is refused everything | 4.12 |
| R6b | **The field is called `state`** in every new collection, table and answer (M37), also where the word is Stripe's own. Collections that exist keep `status` | One name for one thing |
| R7 | **Every new row about a sale stores `sellerId`.** Workspace, site and page are extra, never the key, and never the only filter of a read | M25, M83, a new seller for a site (M92) |
| R7b | **An id from outside** (BuildBase, Stripe, PayPal) is text of 1 to 64 characters, no fixed shape, no fixed length (M97). Only our own ids and hashes have a checked shape. In code: `isOutsideId(x)`, 1 to 64 of `[A-Za-z0-9_-]`, in place of 24 hex (`ORDER_ID`, app/src/lib/selling/service-orders.ts) | These tables are insert-only: another provider's ids would mean copying each of them |
| R8 | Never use an email, a site address or a title as a key. No email, name, street address or typed words in an audit row, a log, a key or a metric | |
| R9 | **One owner per fact** (section 2). A copy names its owner in a comment and says which code repairs it | data-integrity rule 7 |
| R10 | A missing field means "as before". No default is written into old rows unless 5 says so | |
| R11 | Every change to an order goes through `mutate` or `withOrderRevision`. Never read, change and save | S/controller/marketplace/order-revision.ts |
| R12 | A state change is a conditional write with the old state in the filter. The second writer gets 409 | |
| R13 | `sites`, `versions`, `policies`, `service_orders` are never rebuilt. New site states are new columns | 42 foreign keys name `sites` |
| R14 | Money: whole minor units beside a lower case ISO 4217 code. Rates in basis points. Never add two currencies, never recompute an old sale | |
| R15 | Time: Mongo `Date` in UTC. D1 text `YYYY-MM-DDTHH:MM:SS.sssZ`, always 24 characters, so text sorts right. Future calls and events also keep local date, time and IANA zone | |
| R16 | Countries: ISO 3166-1 alpha-2, upper case. Regions: the part of ISO 3166-2 after the dash | |
| R17 | Every new BuildBase behavior is a setting, off by default (M26, list in 4.18). New **fields** are written only when their setting is on | |
| R18 | New lists (C3, the filters of C8's sales, C10, C20) answer `{ docs, next }` and take `after`, on `{createdAt, _id}`. Lists that exist keep page numbers. No count above 1,000: "1,000+" (M86) | 6.3 |
| R19 | `protected` fields are encrypted by `create`, `.save()` and `AppModel.updateOne` only. `findOneAndUpdate` and `updateMany` write them in clear | os skill backend-standards |
| R20 | Destructive steps need a dump of the same day, named in the pull request, and a count before and after. Counts of the selling tables go into `latest.json` in the backup bucket, never into a public pull request or a public log | data-integrity rule 10 |

## 2. Where each fact lives

DB = D1 `levuche-app`. SELL = its selling tables, reached through `sellingDb()` (M93, 4.3). ARCHIVE = R2 bucket `levuche-archive` (new, phase 0, 40-infra section 5). FILES = R2 `levuche-files`. BB = BuildBase's MongoDB. "Books" = the longest tax or accounting period; plan for 10 years. "Copy" rows name who repairs them. Phase = when the row or the change arrives.

### 2.1 Site, seller, products

| Fact | Owner: store, table, field | Written by | Read by | Kept | Erased how | Phase |
|---|---|---|---|---|---|---|
| Person: name, email, sign-in | BB `users` | BuildBase | all | the account | scrubbed to `<id>@deleted.invalid`, row soft deleted | today |
| Second emails | BB `users_emails` | C16 | sign-in, joining guest orders | the account | every row deleted | 4 |
| Workspace and its owner | BB `workspaces.createdBy` | BuildBase, owner change | every guard | the workspace | user id only | today, 4 |
| Members and roles | BB `workspaces_users` (the link row, not `workspace.users[]`) | BuildBase | guards, own-team rule | membership | deleted on leaving | today |
| Site: address, status, draft, versions | DB `sites`, `handles`, `pages`, `blocks`, `versions` | app | sites Worker | the site | purge if it never sold, else for ever | today |
| Site ever took an order | DB `sites.first_order_at` | buy page, webhook, nightly job | delete, purge, close | for ever | never | 0 |
| Which seller a site is **now** | DB `sites.seller_ref` (one to one, unique; NULL between two sellers) | Start selling, backfill, owner change | every list of buyers and orders | for ever | never | 0 |
| Which sellers a site had, and when | DB `site_sellers` | the same code, same batch | webhook (`siteFor`), old order pages | for ever | never, ids only | 0 |
| Country picked on Start selling, refused or not | DB `sites.seller_country_asked`, `_at` | SS-02 step 1 | SS-02, SS-05, SS-07 | the site | with a purge | 1 |
| Seller: status, Stripe account, country, name | BB `marketplace_sellers` | BuildBase, Stripe sync | all | Books | contact email cleared | today |
| Seller's legal or business name, address, tax id | BB `marketplace_sellers.invoiceIssuer` (exists; `country`, `region` new) | SS-02, SS-15 | copied to `sellerAtSale` | Books | stays while an order names it | today, asked from 1 |
| Paid, but the amount fits no order | BB `marketplace_orders.paymentProblem` | the payment's event (C7) | SB-05, SS-29 | until settled | a word only | 1 |
| Large sellers of goods | BB `marketplace_sellers.inform` | hourly count over orders | staff, L-08 | while seller exists | numbers only | 1 |
| Seller is closing or closed | BB `marketplace_sellers.windDown` | C2 | checkout, screens | for ever | user id only | 1 |
| The same, for serving pages. **Copy** | DB `sites.closing_at`, `closed_at` | close action, event, nightly job repairs from BB | sites Worker | for ever | never | 1 |
| How buyers reach the seller, and the name asked before a seller exists | DB `sites.legal.contact`: `{ email, address?, legalName?, business? }` (today email and address, app/src/lib/seller-contact.ts:16; `business: true` = a business, false = a person) | SS-02 step 5, SS-15. A new email only once its code was typed (C27) | sites Worker, order page | the site | with a purge | today, read from here in 1 |
| The same, for receipts. **Copy** | BB `marketplace_sellers.contactEmail`, `contactAddress` | `PUT WS/selling/contact` (C27), hourly catch-up repairs | receipts, C27 | while seller exists | cleared | 1 |
| Why Levuche paused a seller, in the words they read | BB `marketplace_sellers.pausedByOrg` | C24 | SS-01, staff | while paused | no person | 1 |
| The owner's line to buyers at closing, and when B-50 may go | SELL `site_closings` | closeSite (C43) | five minute job | for ever | holds no buyer | 1 |
| Does each live sale section still sell | SELL `live_checks` | hourly job (C50) | SS-01, S-38 | overwritten | holds no person | 1 |
| The site's address, for BuildBase's own emails. **Copy** of `handles` and the own domain | BB `marketplace_sellers.links.storeUrl` | C24, when selling starts and at each change; C51 repairs | S- and F- emails only; every screen asks C40 | while seller exists | n/a | 1 |
| Which sellers may start again on this site, and why | BB `marketplace_sellers.startedFor` (4.5) | C18, C24 | staff | for ever | no person | when first needed |
| Seller agreed to terms | DB `consents` | dashboard press | staff, gates, buy page (30 days after a new version's day, 4.2) | life of seller + Books | insert only, user id kept | today |
| Put on sale press | DB `sale_confirmations`, pinned by `version_sales` | dashboard press | buy page | life of seller + Books | insert only | today |
| Product, price, files | BB `marketplace_items`, `_releases` | dashboard, agents (draft) | buy page | for ever | n/a | today |
| Site's policies | DB `policies`, `policy_versions` | seller | live pages | for ever once sold | purged only with a site that never sold | today |
| Exact text of Levuche's terms and tick boxes | ARCHIVE `legal/<sha256>.json`, locked, the same key in FILES | deploy and publish step, before it can be shown | order page, disputes, lawyer | for ever | never, names no person | 0 |
| Exact text of a seller's policy | DB `policy_versions`; second copy ARCHIVE `policies/<sha256>.json`, **no lock** | publish; the copy by `keep()` at the first order that shows it | SB-13, disputes | with the site; Books once an order shows it | **can name a person**: with the purge when never sold, else by staff on a proven request (4.19) | today, 1 |

### 2.2 Order, money, delivery

| Fact | Owner | Written by | Read by | Kept | Erased how | Phase |
|---|---|---|---|---|---|---|
| Order: lines, amounts, buyer, seller, state | BB `marketplace_orders` | checkout, Stripe events | all | Books | contact fields blanked, row stays | today |
| How it was paid: card brand and last four | BB `marketplace_orders.paidWith` | `markPaid`, once | order page, receipt | Books | `last4` null, brand stays | 1 |
| Who sold it, as it was | BB `marketplace_orders.sellerAtSale` | `markPaid`, once | receipt, invoice, order page, disputes | Books | stays: who sold is part of the sale | 1 |
| The number people read | BB `marketplace_orders.orderNumber`, worked out from the id | when the order is made | searches, every screen and email | Books | n/a | 1 |
| What a job still has to do on it | nowhere: read each hour from the order's own dates and states (4.6, "Work on orders") | n/a | hourly pass | n/a | n/a | 1 |
| The return days and who pays the label, as sold | BB `marketplace_orders.lines[].returnPolicy` | when the order is made | C10, "what can be asked" | the order | holds no person | 1 |
| Send by, a newer promise, and when it should arrive | BB `marketplace_orders.lines[].shipBy`, `.promisedBy`, `.arriveBy`; what was asked and answered in `lateNotices`, `lateAnswer` | `markPaid`; C30; mark sent | S-02b, SB-05, SS-08, "it never came" | the order | holds no person | 1 |
| Did the receipt arrive | BB `marketplace_orders.receipt` | send, mail provider's report | SS-09 | the order | `to` null (8.4) | 1 |
| A changed email that waits, and one that was done | BB `marketplace_orders.contactChange`, `contactFix` | C13 | SS-09 | until it moves (72 hours) or is stopped; the old address sealed for 30 days, the rest with the order | `contactChange` removed, `fromSealed` emptied | 3 |
| When files were taken | BB `marketplace_grants.downloadedFirstAt`, `downloadedLastAt`, `downloadTimes` | each download | SS-09 history, dispute facts | the order | times only | 1 |
| Payment | BB `marketplace_payments` | Stripe events | orders, payouts | Books | holds no person | today |
| Refund, with its goods, shipping and tax part, and "paid another way" | BB `marketplace_orders.refunds[]` | refund routes, Stripe events | all | Books | buyer's reason and `settledOutside.note` blanked | today, 1 |
| Bank dispute | BB `marketplace_disputes` | Stripe events | SS-20, notices | Books | holds no name | 1 |
| Latest dispute on the order. **Copy** | BB `marketplace_orders.dispute` | same code, after the row above | today's readers, webhooks | Books | n/a | today |
| Where the buyer is | BB `marketplace_orders.buyerPlace` | when paid, once | tax, lists | Books | postal codes cut to 3 characters, country and region stay | 1 |
| Country used for the "not sold here" refusal | BB `marketplace_orders.buyerCountry` | when paid, once | refusal, lists | Books | stays | today, 1 |
| Who owes the tax, under which rule, a business buyer's tax id, the rate of the day | BB `marketplace_orders.taxRecord` | checkout, then once paid | invoice, adviser | Books | `buyerTaxId` emptied unless `buyerIsBusiness` | 1 |
| Which page and version sold it, which policies were shown | SELL `order_origins` | buy page | order page policies, disputes | Books | insert only, holds no person | 1 |
| Pointer to the same. **Copy, used only to repair** | BB `marketplace_orders.metadata` keys `lv_*` | checkout body | nightly repair | Books | n/a | 1 |
| What the buyer ticked | SELL `buyer_consents` | buy page | order page, emails to buyers | Books | insert only, order id only | today, more fields in Release 1 |
| Right to a file, a course, a seat; files added for this buyer alone (`extraFiles`) | BB `marketplace_grants` | payment; C10 `redeliver` | downloads | the order | revoked when the buyer's account goes | today |
| Booking, and who moved it last (`lastMovedBy`) | BB `marketplace_bookings` | checkout, moves | both sides | the order | name and email blanked | today |
| Parcel | BB `marketplace_shipments` | seller, carrier | both sides | the order | label deleted | today |
| Return | BB `marketplace_returns` | C10 | both sides | the order | name, email, reason blanked | today, 3 |
| Service order: dates, notes, delivered file | SELL `service_orders`, bytes in FILES `service-files/<id>` | buy page, seller | both sides | as long as the buyer has access | row stays, notes and file by 8.2 | today, more fields in Release 1 |
| Answers to the seller's questions | SELL `order_answers` | buy page | seller, dispute facts | by 8.1 | deleted | today, more fields in Release 1 |
| Message with a tip | SELL `tip_messages` | buy page | seller | 2 years | deleted | today, more fields in Release 1 |
| Invoice | BB `marketplace_orders.invoice` | first download, from `sellerAtSale` and `taxRecord`, not from today's rows | buyer, seller | Books | buyer's name and address blanked, number stays | today |
| Credit note | BB `marketplace_documents` | refund settled | buyer, seller | Books | same | 6 |
| Order link | not stored: worked out from the key ring and `marketplace_orders.link.version` | n/a | emails, buyer lists | n/a | raise the version | 0, 1 |

### 2.3 Talking, asking, sharing

| Fact | Owner | Written by | Read by | Kept | Erased how | Phase |
|---|---|---|---|---|---|---|
| Request: kind, state, clock | BB `marketplace_requests` | C10 | SB-05a, b, SS-16, 17 | 3 years, then words go | buyer id re-keyed | 3 |
| **Every word and file either side writes** | BB `messages` in `message_threads`, one thread per order | C10, C11 | order page, Inbox | 3 years after the order's last event | text and files deleted, row stays | today, 3 |
| Buyer as one seller knows them. **Copy** | BB `marketplace_customers` | order events, nightly recount | SS-18, 19, export | while seller exists | name and email blanked | 3 |
| Buyer said yes to news | SELL `buyer_consents`, kind `seller-news`, by `seller_id` | buy page | SS-12, SS-18 | Books | insert only | 1 |
| Buyer said stop | SELL `seller_email_stops` | stop link, buyer site, complaint | before each send | for ever | never, keyed hash only | 1 |
| Email a seller wrote, who it went to | SELL `buyer_emails`, `buyer_email_recipients` | SS-12, five minute job | SS-12, stop link | text for ever, recipients 13 months | recipients deleted | today, more fields in Release 1 |
| Notice sent to seller or buyer by BuildBase | BB `marketplace_notices` | event handlers | support | 400 days | expires | 1 |
| Notice sent by Levuche | SELL `notices`; service steps stay in `service_mails` | app, sites jobs | support | 400 days | deleted | 1 |
| Which emails a member wants | BB `workspaces_users.notificationPreferences` | SS-23 | C6 | membership | with the membership | 1 |
| Affiliate program, affiliate, commission, payout | BB `marketplace_affiliate_programs`, `_affiliates`, `_commissions`, `_affiliate_payouts` | BuildBase | SB-33, SS-13 | Books | email and name blanked, PayPal address after the last payment | today |
| Fan wants the daily F-07 for a program | BB `marketplace_affiliates.earnedEmails` | C35 | payout job | the row | with the account | 2 |
| Fan's PayPal address | BB `marketplace_payees` | C14 | payout job | while money may be owed | blanked once nothing is owed | 2 |
| Fan's country, legal name, which tax form is on file (never its number) | BB `marketplace_payees` | C56 | payout job, yearly report | Books after a payout; else the account | stays as Books when somebody was paid, else blanked | 2 |
| Fan agreed to a program's terms | DB `fan_agreements`, one row a program; one press writes them for every program under the same terms (M80) | SB-20, SB-33 | disputes | Books | insert only, user id | today |
| BuildBase's events as Levuche worked them | SELL `selling_events` | webhook, C51, after the work | home, counts, restore | `order`, `payout`, `seller`, `buyer`: for ever; other names 400 days | holds no person | today, more fields in Release 1 |
| Where a job goes on, when it last ended well | SELL `job_state` | the jobs | the jobs, `/_health` | overwritten | counts only | 1 |
| Who did what about money, links, closing, exports | BB `marketplace_events` | one helper | support, disputes | for ever | ids only | 1 |
| Who may sign in where | BB `auths_settings.access`, copied to the session at sign-in | console | session gate | the client | n/a | 2 |
| Buyer site session | BB session (Redis is the store, `auths_sessions` a mirror). The cookie holds its id, sealed | BuildBase | buyer Worker | 30 days | ends | 2 |
| Store sign-in: used links, signed out cookies, "signed out everywhere" | DB `buyer_access` | sites Worker | sites Worker | to its expiry | nightly delete | today, 2 |
| Course progress | SELL `course_progress`, by grant | lesson page | lesson page | while the grant lives | deleted with the grant's holder | 5 |
| Ticket checked in | BB `marketplace_tickets` | door page | door page | the order | holds no name | 5 |
| A person's copy of everything | BB `users_exports`, the zip in private storage | C21 | SB-35 | zip 24 hours, row 90 days | with the account | 2 |
| Which orders an erasure touched, to say it again | BB `marketplace_erasures` | erasure | C34, C51 | 400 days after it was sent | ids only | 1, Release 1 |
| Handover history | BB `workspaces_owner_changes` | C18 | support | for ever | ids and a hash | 4 |
| Restore must erase these again | ARCHIVE `erasure/<yyyy>/<mm>/<runId>-<part>.json`: `{ at, orderIds, sellerIds, fileIds }`, `fileIds` = the ids under `service-files/`; and `erasures/<org>/<yyyy>/<mm>/<runId>.json` in BuildBase's backup bucket | erasure code | restore runbook, the archive's nightly job | for ever | ids only | 1 |
| Every email sent, with address and text | BB `emails_history` (730 days) | mail engine | console | 730 days | address hashed, name and text blanked (8.4) | today, 1 |
| A report's email for the answer | DB `reports.contact_email` | SB-14 | staff | 90 days after the report is closed | blanked | 1 |

| Everybody signed out at the stores too, asked for without a session | BB `auths_session_ends`: `{ id, addresses (sealed), at }` | `undo`, `stop`, the day of a deletion (C58) | sites Worker's five minute job | 48 hours | expires by itself | 2 |

**There is no buyer session table and no buyer database** (M4, M5). The `levuche-buyer` database, `buyer_sessions` and `buyer_used_links` of research 05 §4.11 are not built. Replay of a sign-in code is stopped by BuildBase, which accepts a code once.

## 3. Entity map

One order belongs to one seller for good. A person is never copied: other rows hold the id.

```mermaid
erDiagram
  PERSON ||--o{ WORKSPACE_MEMBER : "is a member"
  PERSON ||--o{ EMAIL_ADDRESS : "proves (phase 4)"
  PERSON ||--o| PAYEE : "is paid at (phase 2)"
  PERSON ||--o{ AFFILIATE : "joins as a fan"
  WORKSPACE ||--|{ WORKSPACE_MEMBER : "has"
  WORKSPACE ||--|| SITE : "is"
  WORKSPACE ||--|{ SELLER : "sells as (one current)"
  WORKSPACE ||--o{ OWNER_CHANGE : "was handed over (phase 4)"
  SITE ||--|{ PAGE : "up to 10"
  SITE ||--o{ SELLER : "had, with dates (site_sellers)"
  SITE ||--o{ SALE_PRESS : "Put on sale"
  SITE ||--o{ POLICY_VERSION : "shows"
  SELLER ||--o{ ITEM : "offers"
  SELLER ||--o{ ORDER : "sold"
  SELLER ||--o{ CUSTOMER : "knows (phase 3)"
  SELLER ||--o{ AFFILIATE_PROGRAM : "runs"
  SELLER ||--o{ EMAIL_STOP : "was told to stop"
  ITEM ||--o{ ORDER_LINE : "copied into"
  ORDER ||--|{ ORDER_LINE : "has"
  ORDER ||--|| ORDER_ORIGIN : "came from page and version"
  ORDER ||--o{ BUYER_CONSENT : "ticked"
  ORDER ||--o{ PAYMENT : "paid by"
  ORDER ||--o{ REFUND : "gave back"
  ORDER ||--o{ DISPUTE : "bank took back"
  ORDER ||--o| INVOICE : "printed"
  ORDER ||--o| THREAD : "talked about in"
  ORDER ||--o| SERVICE_ORDER : "custom work"
  ORDER ||--o{ REQUEST : "asked about (phase 3)"
  ORDER_LINE ||--o{ GRANT : "gives"
  ORDER_LINE ||--o| BOOKING : "books"
  ORDER_LINE ||--o{ COMMISSION : "earns a share"
  GRANT ||--o{ TICKET : "phase 5"
  GRANT ||--o{ COURSE_PROGRESS : "phase 5"
  REQUEST ||--o| RETURN : "of kind return"
  REQUEST ||--o{ REFUND : "led to"
  REQUEST ||--o{ MESSAGE : "words said in"
  REFUND ||--o| CREDIT_NOTE : "phase 6"
  THREAD ||--o{ MESSAGE : "holds"
  AFFILIATE_PROGRAM ||--o{ AFFILIATE : "has"
  AFFILIATE ||--o{ COMMISSION : "earned"
  COMMISSION }o--o| PAYOUT : "paid in"
  PAYEE ||--o{ PAYOUT : "received"
```

How a buyer is named: `buyer: { type: 'user', id: <user id> }` or `{ type: 'guest', id: <lower case email> }` (MP/orders.model.ts, `buyer`). A guest's id **is** their email, so every buyer id is personal data until it is re-keyed.

## 4. Tables and collections, exactly

Other files may still point here by the numbers of research 05: its 4.1 is 4.3 here, its 4.2 is 4.2 and 4.5, its 4.13 is 4.19.

### 4.1 D1 `levuche-app`: groundwork, `migrations/0094_selling_groundwork.sql` (phase 0) RUN

Claim numbers 0094 to 0099 for this plan. Highest today is 0093, and no open pull request used 0094 on Dec 25. Look again before merging; renumber the later one if two meet.

```sql
-- 0094_selling_groundwork.sql (phase 0)
-- The first order this site ever took, paid or free. Set once, never cleared.
-- A site with it set is closed, never purged (src/lib/delete-site.ts).
ALTER TABLE sites ADD COLUMN first_order_at TEXT
  CHECK (first_order_at IS NULL OR length(first_order_at) = 24);
-- Why a site is closing. Here and not in 0095, because noteFirstOrder writes
-- it from Release 1 on: an order that came after the press on Delete.
ALTER TABLE sites ADD COLUMN close_reason TEXT CHECK (
  close_reason IS NULL OR (
    length(close_reason) BETWEEN 1 AND 40
    AND close_reason NOT GLOB '*[^a-z_]*'
  )
);
-- One site per BuildBase seller. seller_ref was written only when staff
-- paused a site; from now on it is written when selling starts.
CREATE UNIQUE INDEX sites_by_seller ON sites (seller_ref)
  WHERE seller_ref IS NOT NULL;
-- Which seller a site had, and when. A site can get a new seller (M92): the
-- old seller's payouts, refunds and disputes go on for months, and
-- their events name only the seller. Never deleted.
CREATE TABLE site_sellers (
  -- An id from BuildBase: text of 1 to 64 characters, no fixed shape (M97).
  seller_id TEXT PRIMARY KEY CHECK (length(seller_id) BETWEEN 1 AND 64),
  site_id TEXT NOT NULL REFERENCES sites (id),
  from_at TEXT NOT NULL CHECK (length(from_at) = 24),
  -- NULL: sells there now.
  to_at TEXT CHECK (to_at IS NULL OR length(to_at) = 24)
);
CREATE UNIQUE INDEX site_sellers_current ON site_sellers (site_id)
  WHERE to_at IS NULL;
CREATE INDEX site_sellers_by_site ON site_sellers (site_id, from_at);
CREATE TRIGGER site_sellers_no_delete BEFORE DELETE ON site_sellers BEGIN
  SELECT RAISE(ABORT, 'site_sellers rows stay');
END;
-- The country picked on Start selling, refused or not, so the first step
-- stays done on another phone and a refusal is remembered (SS-02).
ALTER TABLE sites ADD COLUMN seller_country_asked TEXT CHECK (
  seller_country_asked IS NULL OR (
    length(seller_country_asked) = 2
    AND seller_country_asked NOT GLOB '*[^A-Z]*'
  )
);
ALTER TABLE sites ADD COLUMN seller_country_asked_at TEXT CHECK (
  seller_country_asked_at IS NULL OR length(seller_country_asked_at) = 24
);
-- Which site sold an item: read by the webhook and by levuche.page/order.
CREATE INDEX sale_confirmations_by_item
  ON sale_confirmations (item_id, confirmed_at);
```

`sites_by_seller` needs no clean-up: no site has a `seller_ref` (LIVE).

**`sites.seller_ref` and `site_sellers` are written together**, by `setSeller(db, siteId, sellerId, at)` in one batch: 1 `to_at` on the open row of another seller, 2 the insert below, 3 `sites.seller_ref`. `seller_ref` is who sells **now**: NULL from the Accept of a handover, or from our staff's yes to another reason (M92), until the new seller starts (4.5, 4.15). `site_sellers` is no selling table: it belongs to `sites`.

```sql
-- setSeller, step 2: ?1 seller, ?2 site, ?3 now. A seller whose row was closed
-- by an undone backfill is open again; one of another site never moves.
INSERT INTO site_sellers (seller_id, site_id, from_at) VALUES (?1, ?2, ?3)
ON CONFLICT (seller_id) DO UPDATE SET to_at = NULL
WHERE site_id = excluded.site_id;
```

It changed 0 rows: the seller stands at another site. That is an error for staff, and `seller_ref` isn't written. The webhook's `siteFor` (app/src/lib/selling-events.ts:150-181) looks a seller up in `site_sellers`, not in `sites`, so events of the old seller still find the site. "To do", counts and lists go by `seller_ref` (4.3).

`seller_country_asked` is written by `chooseSellerCountry` (SS-02 step 1). The country of the BuildBase seller wins as soon as there is one.

### 4.2 D1 `levuche-app`: closing, `migrations/0095_close_site.sql` (phase 1) RUN

```sql
-- 0095_close_site.sql (phase 1)
-- Closing is said by these columns. sites.status keeps its list: a closing
-- or closed site is 'offline'. BuildBase's seller.windDown is the owner of
-- the fact; these are the copy visitors' pages are served from.
-- close_reason came with 0094.
ALTER TABLE sites ADD COLUMN closing_at TEXT
  CHECK (closing_at IS NULL OR length(closing_at) = 24);
ALTER TABLE sites ADD COLUMN closing_by TEXT
  CHECK (closing_by IS NULL OR length(closing_by) BETWEEN 1 AND 100);
ALTER TABLE sites ADD COLUMN closed_at TEXT
  CHECK (closed_at IS NULL OR length(closed_at) = 24);
CREATE INDEX sites_closing ON sites (closing_at)
  WHERE closing_at IS NOT NULL AND closed_at IS NULL;
-- No statement anywhere may purge, or mark deleted, a site that took an order.
CREATE TRIGGER sites_sold_never_purged
BEFORE UPDATE OF purged_at, status ON sites
WHEN OLD.first_order_at IS NOT NULL AND (
  NEW.purged_at IS NOT NULL OR NEW.status = 'deleted'
)
BEGIN
  SELECT RAISE(ABORT, 'A site that took an order is closed, never deleted');
END;
CREATE TRIGGER sites_sold_never_removed BEFORE DELETE ON sites
WHEN OLD.first_order_at IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'A site that took an order is closed, never deleted');
END;
CREATE TRIGGER sites_first_order_stays BEFORE UPDATE OF first_order_at ON sites
WHEN OLD.first_order_at IS NOT NULL
  AND NEW.first_order_at IS NOT OLD.first_order_at
BEGIN
  SELECT RAISE(ABORT, 'first_order_at is set once');
END;
-- A published policy never changes, but for one thing: staff may empty its
-- text on a proven request, because it can hold a home address (4.19).
DROP TRIGGER policy_versions_frozen;
CREATE TRIGGER policy_versions_frozen BEFORE UPDATE ON policy_versions
WHEN OLD.status = 'published' AND NOT (
  NEW.body = '' AND NEW.description IN ('', OLD.description)
  AND NEW.id IS OLD.id AND NEW.policy_id IS OLD.policy_id
  AND NEW.status IS OLD.status AND NEW.number IS OLD.number
  AND NEW.title IS OLD.title AND NEW.slug IS OLD.slug
  AND NEW.note IS OLD.note AND NEW.published_by IS OLD.published_by
  AND NEW.published_at IS OLD.published_at
)
BEGIN
  SELECT RAISE(ABORT, 'A published policy version cannot change');
END;
```

`sites` then has 46 columns of at most 100. Add no more columns to it after this plan. Use a side table keyed by site.

| Site is | `status` | `closing_at` | `closed_at` | `first_order_at` | Visitors see |
|---|---|---|---|---|---|
| Open | live, offline, paused | NULL | NULL | any | as today |
| Closing | offline, or paused when Levuche had taken it down | set | NULL | set | SB-11 closing, answered 410 from the first press (M30). Order page, files, sign-in, requests work. Nothing to buy |
| Closed | the same two | set | set | set | SB-11 closed. The same |
| Deleted | deleted | NULL | NULL | NULL. An order that comes after the press on Delete ends this state (rule 1) | as today, purged after 30 days |

The drawn page and the 410 go by `closing_at`, never by `status`.

Rules in code (`app/src/lib/db.ts`, `delete-site.ts`, `sites.ts`):
1. `noteFirstOrder(db, siteId, at)` runs the statement below. It writes `close_reason = 'owner_deleted'` when the site was deleted, so a close that is owed can be seen for ever, also when the caller stops right after. **C51 takes every site with that reason and no `closing_at`** and starts the close by `POST SRV/sellers/{id}/close-abandoned` (30-api C2); until closing is on (`CLOSING`), it raises one alert to staff a day instead. In Release 1 the triggers of 0095 aren't there yet: rules 2 and 3 in code hold alone. Called when BuildBase answers a free claim with an order (before the page is sent, also when the claim is delivered by email), on `order.paid`, and by the nightly check. Free orders count: their buyers keep their files too.
2. `deleteSite` answers `sold` and changes nothing when `first_order_at` is set. The screen offers Close (SS-21). Else it first asks BuildBase to end the open checkouts and archive the items; when BuildBase can't answer, nothing is deleted and the screen says to try again.
3. `purgeDeletedSites` keeps the guard of 5.2 for ever, beside the triggers. `purged()` also needs `first_order_at IS NULL`, so `listSites` can't delete that workspace (app/src/lib/sites.ts:173).
4. While `closing_at` is set: publishing, going back online, Put on sale and buying are refused. `unpauseSite` (app/src/lib/moderation.ts:385-422) then gives back `offline`, whatever the status was before the pause.
5. A site with `first_order_at` keeps its versions, policies, delivered files and every address it ever had, for ever and for nobody else (M31). `FREE_HELD` skips its handles: add `AND site_id NOT IN (SELECT id FROM sites WHERE first_order_at IS NOT NULL)`.
6. Closing writes `status = CASE status WHEN 'paused' THEN 'paused' ELSE 'offline' END`. For a site Levuche took down, that word **is** the pause (app/src/lib/moderation.ts:348), so a close and an undo must not lift it.
7. Undo sets `closing_at`, `closing_by`, `close_reason` to NULL and leaves `status` as it is: offline, or still paused. The owner of an offline site presses Put it back online.
8. `seller.closing`, `seller.reopened` and `seller.closed` come late and in any order. On each, read the seller from BuildBase and write what `windDown` says now. No answer: 500, so it comes again. **Only for the seller in `seller_ref`**: `siteFor` also finds the site for a former seller, whose close (reason `handover`, `moved_country` or `new_business`) must never close the site of the new owner. For a former seller only its orders' mails and `site_closings` go on.
9. Removing one page of a site writes nothing here (M1).

```sql
-- noteFirstOrder: ?1 site, ?2 the order's time. A page of Stripe opened
-- before the owner pressed Delete can be paid half an hour later: the site
-- comes back as offline (or paused), and says itself that a close is owed.
UPDATE sites SET first_order_at = ?2,
  close_reason = CASE WHEN status = 'deleted' THEN 'owner_deleted'
    ELSE close_reason END,
  status = CASE
    WHEN status <> 'deleted' THEN status
    WHEN status_before_delete = 'paused' THEN 'paused'
    ELSE 'offline' END,
  deleted_at = NULL, status_before_delete = NULL
WHERE id = ?1 AND first_order_at IS NULL AND purged_at IS NULL;
```

`deleted_at` and `status_before_delete` are NULL on every site that isn't deleted (app/src/lib/db.ts:1005-1034), so the statement changes nothing else there. A purged site (0 rows changed, `purged_at` set) can't have an order by the guard; if one comes, it is logged as an error for staff.

**New Seller terms (M79) need no field.** A site may sell until 30 days after `effectiveAt` of the newest version it hasn't agreed to (`SELLER_TERMS_VERSIONS`, app/src/lib/selling/decisions.ts:187; `consents` has what was agreed). Buy page, Publish and `live_checks` ask one function, `termsStand(siteId, now)`: `ok`, `ask`, `stopped`.

### 4.3 D1 `levuche-app`: the selling rows, `migrations/0097_selling_rows.sql` (Release 1, M93) RUN

**One database for now.** The rows that grow with orders stay in `levuche-app`, in the shape they will have in a database of their own. The move happens at 3 GB and is written down in 5.7. Until then nothing called `levuche-selling` or `SELLING_DB` exists.

| Rule | How it is kept |
|---|---|
| All code reaches these tables through one function | `app/src/lib/selling/db.ts`: `export const sellingDb = (env: { DB: D1Database }): D1Database => env.DB;` used by app and sites Worker. `SELLING_TABLES` in the same file lists the names: `order_origins`, `buyer_consents`, `selling_events`, `tip_messages`, `service_orders`, `order_answers`, `service_mails`, `buyer_emails`, `buyer_email_recipients`, `buyer_email_stops`, `seller_email_stops`, `notices`, `site_closings`, `live_checks`, `job_state`, `course_progress` |
| Never in one statement with `sites` or another page table, never in one `batch()` | `selling-db.test.ts` reads every SQL text in `src`, `sites/src` and `scripts` and fails when one names both groups; the D1 stand-in of the tests throws when a batch holds both, or when a selling table is asked through `env.DB` by hand |
| No foreign key to `sites` | the store checks the site first; a test reads `sqlite_master` |
| Exceptions, by name | the migrations themselves; `purgeDeletedSites`, which takes a site that never sold: its selling rows go in their own batch **first** (app/src/lib/delete-site.ts:71 to :120 is one batch today) |

`sites`, `site_sellers`, `consents`, `sale_confirmations`, `version_sales`, `fan_agreements`, `owner_programs`, `booking_feeds` and `buyer_access` are page tables: they grow with sellers' presses, and some are written in the same batch as a publish.

No stop is needed: the file runs as one step in milliseconds, and the Workers of before go on writing the columns they know (RUN). It needs `sites.seller_ref` filled first (5.2, 0.3), and Q12 says 0 a day later.

```sql
-- 0097_selling_rows.sql (Release 1). Runs with selling on: no stop needed.
-- The rows that grow with orders, in the shape they keep for ten years, still
-- in levuche-app (M93). Ids and words a buyer typed, never a name, an email
-- address or a street address. An id from outside is text of 1 to 64
-- characters (M97). No foreign key to `sites`: these tables move to a database
-- of their own at 3 GB (31-data 5.7), and the store checks the site first.
-- Eight tables are copied, because SQLite can't change a CHECK. In them
-- seller_id may be NULL: the Workers of before write rows for some minutes
-- after this ran. The nightly job fills them, Q12 counts them.

-- 1. Which page sold an order, and the words shown when it was sold.
CREATE TABLE order_origins (
  order_id TEXT PRIMARY KEY CHECK (length(order_id) BETWEEN 1 AND 64),
  seller_id TEXT NOT NULL CHECK (length(seller_id) BETWEEN 1 AND 64),
  site_id TEXT NOT NULL CHECK (length(site_id) BETWEEN 1 AND 100),
  workspace_id TEXT NOT NULL CHECK (length(workspace_id) BETWEEN 1 AND 100),
  -- The live version it was sold from; NULL only on a backfilled row.
  site_version INTEGER CHECK (site_version IS NULL OR site_version > 0),
  page_id TEXT,
  block_id TEXT,
  item_id TEXT,
  type_key TEXT,
  -- sale_confirmations.id in levuche-app.
  confirmation_id TEXT,
  -- [{"kind","policyId","versionId","number","hash"}], as pinned then.
  policies TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(policies)),
  -- The buyer terms line on /buy, and the archive's hash of its text.
  buyer_terms_version TEXT,
  buyer_terms_hash TEXT CHECK (
    buyer_terms_hash IS NULL OR length(buyer_terms_hash) = 64
  ),
  -- The language the page was drawn in, such as en or pt-br.
  locale TEXT CHECK (locale IS NULL OR length(locale) BETWEEN 2 AND 35),
  -- buy: written at the press. repair: from the order's metadata.
  -- backfill: worked out later from sale_confirmations.
  source TEXT NOT NULL DEFAULT 'buy' CHECK (
    length(source) BETWEEN 1 AND 40 AND source NOT GLOB '*[^a-z_-]*'
  ),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX order_origins_by_seller ON order_origins (seller_id, created_at);
CREATE INDEX order_origins_by_site ON order_origins (site_id, created_at);
CREATE TRIGGER order_origins_no_update BEFORE UPDATE ON order_origins BEGIN
  SELECT RAISE(ABORT, 'order_origins is insert-only');
END;
CREATE TRIGGER order_origins_no_delete BEFORE DELETE ON order_origins BEGIN
  SELECT RAISE(ABORT, 'order_origins is insert-only');
END;

-- The eight that exist, first beside the old ones. Parents before children.
-- 2. What a buyer ticked on /buy.
CREATE TABLE buyer_consents_new (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL CHECK (length(order_id) BETWEEN 1 AND 64),
  seller_id TEXT CHECK (
    seller_id IS NULL OR length(seller_id) BETWEEN 1 AND 64
  ),
  site_id TEXT NOT NULL CHECK (length(site_id) BETWEEN 1 AND 100),
  block_id TEXT NOT NULL CHECK (length(block_id) BETWEEN 1 AND 100),
  item_id TEXT NOT NULL CHECK (length(item_id) BETWEEN 1 AND 64),
  kind TEXT NOT NULL CHECK (
    length(kind) BETWEEN 1 AND 40 AND kind NOT GLOB '*[^a-z0-9-]*'
  ),
  wording_version TEXT NOT NULL CHECK (
    length(wording_version) BETWEEN 1 AND 40
  ),
  -- sha256 of the exact text shown: legal/<hash>.json in the archive.
  text_hash TEXT CHECK (
    text_hash IS NULL OR (
      length(text_hash) = 64 AND text_hash NOT GLOB '*[^0-9a-f]*'
    )
  ),
  consented_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (order_id, kind)
);
INSERT INTO buyer_consents_new (
    seller_id, id, order_id, site_id, block_id, item_id, kind,
    wording_version, consented_at)
  SELECT (SELECT s.seller_ref FROM sites s WHERE s.id = o.site_id),
    id, order_id, site_id, block_id, item_id, kind, wording_version,
    consented_at
  FROM buyer_consents o;

-- 3. BuildBase's events about orders, payouts and sellers. Open words. The
-- row is written LAST, after the work it asks for (M66).
CREATE TABLE selling_events_new (
  -- BuildBase's event id, or one of ours (evt_erased_, evt_catchup_).
  event_id TEXT PRIMARY KEY CHECK (length(event_id) BETWEEN 1 AND 100),
  event TEXT NOT NULL CHECK (
    length(event) BETWEEN 1 AND 60 AND event NOT GLOB '*[^a-z_.]*'
  ),
  event_at TEXT NOT NULL,
  site_id TEXT CHECK (site_id IS NULL OR length(site_id) <= 100),
  order_id TEXT CHECK (order_id IS NULL OR length(order_id) <= 100),
  payout_id TEXT CHECK (payout_id IS NULL OR length(payout_id) <= 100),
  seller_id TEXT CHECK (seller_id IS NULL OR length(seller_id) <= 100),
  state TEXT CHECK (
    state IS NULL
    OR (length(state) BETWEEN 1 AND 40 AND state NOT GLOB '*[^a-z_]*')
  ),
  -- order.refunded: the order's refunded total after this event, in whole
  -- minor units, so a lost part refund can be seen (30-api C51). Else NULL.
  amount INTEGER CHECK (amount IS NULL OR amount >= 0),
  outcome TEXT NOT NULL CHECK (
    length(outcome) BETWEEN 1 AND 40 AND outcome NOT GLOB '*[^a-z_-]*'
  ),
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
INSERT INTO selling_events_new (
    event_id, event, event_at, site_id, order_id, payout_id, seller_id, state,
    outcome, received_at)
  SELECT event_id, event, event_at, site_id, order_id, payout_id, seller_id, state,
    outcome, received_at
  FROM selling_events;

-- 4. The message a buyer leaves with a tip. The buyer's words.
CREATE TABLE tip_messages_new (
  order_id TEXT PRIMARY KEY CHECK (length(order_id) BETWEEN 1 AND 64),
  seller_id TEXT CHECK (
    seller_id IS NULL OR length(seller_id) BETWEEN 1 AND 64
  ),
  site_id TEXT NOT NULL,
  message TEXT NOT NULL CHECK (length(message) BETWEEN 1 AND 300),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
INSERT INTO tip_messages_new (
    seller_id, order_id, site_id, message, created_at)
  SELECT (SELECT s.seller_ref FROM sites s WHERE s.id = o.site_id),
    order_id, site_id, message, created_at
  FROM tip_messages o;

-- 5. Service orders: how paid custom work is going.
CREATE TABLE service_orders_new (
  order_id TEXT PRIMARY KEY CHECK (length(order_id) BETWEEN 1 AND 64),
  seller_id TEXT CHECK (
    seller_id IS NULL OR length(seller_id) BETWEEN 1 AND 64
  ),
  site_id TEXT NOT NULL,
  block_id TEXT NOT NULL,
  title TEXT NOT NULL,
  package TEXT,
  delivery_days INTEGER NOT NULL CHECK (delivery_days BETWEEN 1 AND 60),
  -- Goes in phase 3 (0100): the link is then read from BuildBase when needed.
  order_token TEXT CHECK (length(order_token) BETWEEN 1 AND 512),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  paid_at TEXT,
  due_at TEXT,
  started_at TEXT,
  start_note TEXT CHECK (
    start_note IS NULL OR length(start_note) BETWEEN 1 AND 500
  ),
  delivered_at TEXT,
  delivery_note TEXT CHECK (
    delivery_note IS NULL OR length(delivery_note) BETWEEN 1 AND 500
  ),
  delivery_link TEXT CHECK (
    delivery_link IS NULL OR delivery_link LIKE 'https://%'
  ),
  file_id TEXT,
  file_name TEXT,
  file_type TEXT,
  file_bytes INTEGER,
  file_replaced_at TEXT,
  declined_at TEXT,
  decline_note TEXT CHECK (
    decline_note IS NULL OR length(decline_note) BETWEEN 1 AND 500
  ),
  refunded_at TEXT
);
INSERT INTO service_orders_new (
    seller_id, order_id, site_id, block_id, title, package, delivery_days,
    order_token, created_at, paid_at, due_at, started_at, start_note,
    delivered_at, delivery_note, delivery_link, file_id, file_name, file_type,
    file_bytes, file_replaced_at, declined_at, decline_note, refunded_at)
  SELECT (SELECT s.seller_ref FROM sites s WHERE s.id = o.site_id),
    order_id, site_id, block_id, title, package, delivery_days, order_token,
    created_at, paid_at, due_at, started_at, start_note, delivered_at,
    delivery_note, delivery_link, file_id, file_name, file_type, file_bytes,
    file_replaced_at, declined_at, decline_note, refunded_at
  FROM service_orders o;

-- 6. A buyer's answers to the seller's questions. The buyer's words.
CREATE TABLE order_answers_new (
  order_id TEXT NOT NULL REFERENCES service_orders_new (order_id)
    ON DELETE CASCADE,
  seller_id TEXT CHECK (
    seller_id IS NULL OR length(seller_id) BETWEEN 1 AND 64
  ),
  site_id TEXT NOT NULL,
  position INTEGER NOT NULL CHECK (position BETWEEN 0 AND 4),
  question_key TEXT NOT NULL,
  question TEXT NOT NULL,
  answer TEXT NOT NULL CHECK (length(answer) BETWEEN 1 AND 2000),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (order_id, question_key)
);
INSERT INTO order_answers_new (
    seller_id, order_id, site_id, position, question_key, question, answer,
    created_at)
  SELECT (SELECT s.seller_ref FROM sites s WHERE s.id = o.site_id),
    order_id, site_id, position, question_key, question, answer, created_at
  FROM order_answers o;

-- 7. Which email about a service order went. Open words. Read only by
-- order, after service_orders gave it, so it needs no seller.
CREATE TABLE service_mails_new (
  order_id TEXT NOT NULL REFERENCES service_orders_new (order_id)
    ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (
    length(kind) BETWEEN 1 AND 40 AND kind NOT GLOB '*[^a-z_-]*'
  ),
  sent_at TEXT NOT NULL,
  PRIMARY KEY (order_id, kind)
);
INSERT INTO service_mails_new (
    order_id, kind, sent_at)
  SELECT order_id, kind, sent_at
  FROM service_mails;

-- 8. An email a seller wrote to their buyers.
CREATE TABLE buyer_emails_new (
  id TEXT PRIMARY KEY,
  seller_id TEXT CHECK (
    seller_id IS NULL OR length(seller_id) BETWEEN 1 AND 64
  ),
  site_id TEXT NOT NULL,
  sent_by TEXT NOT NULL,
  seller_name TEXT NOT NULL CHECK (length(seller_name) BETWEEN 1 AND 200),
  subject TEXT NOT NULL CHECK (length(subject) BETWEEN 1 AND 120),
  body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 5000),
  item_id TEXT,
  -- queued, sending, sent, cancelled, stopped today; open.
  status TEXT NOT NULL DEFAULT 'queued' CHECK (
    length(status) BETWEEN 1 AND 40 AND status NOT GLOB '*[^a-z_-]*'
  ),
  created_at TEXT NOT NULL,
  send_after TEXT NOT NULL,
  finished_at TEXT
);
INSERT INTO buyer_emails_new (
    seller_id, id, site_id, sent_by, seller_name, subject, body, item_id,
    status, created_at, send_after, finished_at)
  SELECT (SELECT s.seller_ref FROM sites s WHERE s.id = o.site_id),
    id, site_id, sent_by, seller_name, subject, body, item_id, status,
    created_at, send_after, finished_at
  FROM buyer_emails o;

-- 9. Who one such email goes to: orders, never addresses.
CREATE TABLE buyer_email_recipients_new (
  -- 32 random hex characters: also the code in this copy's stop link.
  id TEXT PRIMARY KEY CHECK (length(id) = 32),
  email_id TEXT NOT NULL REFERENCES buyer_emails_new (id) ON DELETE CASCADE,
  seller_id TEXT CHECK (
    seller_id IS NULL OR length(seller_id) BETWEEN 1 AND 64
  ),
  site_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  yes_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (
    length(status) BETWEEN 1 AND 40 AND status NOT GLOB '*[^a-z_-]*'
  ),
  tries INTEGER NOT NULL DEFAULT 0,
  -- key_version 0: today's sha256(site:address). 1 and up: seller_email_stops.
  email_key TEXT CHECK (email_key IS NULL OR length(email_key) = 64),
  key_version INTEGER NOT NULL DEFAULT 0 CHECK (key_version >= 0),
  at TEXT,
  UNIQUE (email_id, order_id)
);
INSERT INTO buyer_email_recipients_new (
    seller_id, id, email_id, site_id, order_id, yes_at, status, tries,
    email_key, at)
  SELECT (SELECT s.seller_ref FROM sites s WHERE s.id = o.site_id),
    id, email_id, site_id, order_id, yes_at, status, tries, email_key, at
  FROM buyer_email_recipients o;

-- The old ones go, children first: dropping a parent empties its children.
DROP TRIGGER buyer_consents_no_update;
DROP TRIGGER buyer_consents_no_delete;
DROP TRIGGER selling_events_no_update;
DROP TRIGGER selling_events_no_delete;
DROP TABLE service_mails;
DROP TABLE order_answers;
DROP TABLE service_orders;
DROP TABLE tip_messages;
DROP TABLE buyer_email_recipients;
DROP TABLE buyer_emails;
DROP TABLE buyer_consents;
DROP TABLE selling_events;

-- Renaming a parent renames it in its children's REFERENCES too.
ALTER TABLE buyer_consents_new RENAME TO buyer_consents;
ALTER TABLE selling_events_new RENAME TO selling_events;
ALTER TABLE tip_messages_new RENAME TO tip_messages;
ALTER TABLE service_orders_new RENAME TO service_orders;
ALTER TABLE order_answers_new RENAME TO order_answers;
ALTER TABLE service_mails_new RENAME TO service_mails;
ALTER TABLE buyer_emails_new RENAME TO buyer_emails;
ALTER TABLE buyer_email_recipients_new RENAME TO buyer_email_recipients;

-- Indexes and the insert-only triggers, by their final names.
CREATE INDEX buyer_consents_by_seller
  ON buyer_consents (seller_id, kind, consented_at);
CREATE INDEX buyer_consents_by_site ON buyer_consents (site_id, consented_at);
-- Insert-only, but for one thing: a seller that was missing may be filled in.
CREATE TRIGGER buyer_consents_no_update BEFORE UPDATE ON buyer_consents
WHEN NOT (
  OLD.seller_id IS NULL AND NEW.seller_id IS NOT NULL
  AND NEW.id IS OLD.id AND NEW.order_id IS OLD.order_id
  AND NEW.site_id IS OLD.site_id AND NEW.block_id IS OLD.block_id
  AND NEW.item_id IS OLD.item_id AND NEW.kind IS OLD.kind
  AND NEW.wording_version IS OLD.wording_version
  AND NEW.text_hash IS OLD.text_hash
  AND NEW.consented_at IS OLD.consented_at
)
BEGIN
  SELECT RAISE(ABORT, 'buyer_consents are insert-only');
END;
CREATE TRIGGER buyer_consents_no_delete BEFORE DELETE ON buyer_consents BEGIN
  SELECT RAISE(ABORT, 'buyer_consents are insert-only');
END;
CREATE INDEX selling_events_by_site ON selling_events (site_id, event, event_at);
CREATE INDEX selling_events_by_seller
  ON selling_events (seller_id, event, event_at) WHERE seller_id IS NOT NULL;
CREATE INDEX selling_events_by_order ON selling_events (order_id)
  WHERE order_id IS NOT NULL;
CREATE TRIGGER selling_events_no_update BEFORE UPDATE ON selling_events BEGIN
  SELECT RAISE(ABORT, 'selling_events is insert-only');
END;
-- Orders, money, sellers and erasures: for ever. Parcels, bookings,
-- requests and messages may go after 400 days: nothing reads them later.
CREATE TRIGGER selling_events_no_delete BEFORE DELETE ON selling_events
WHEN OLD.event GLOB 'order.*' OR OLD.event GLOB 'payout.*'
  OR OLD.event GLOB 'seller.*' OR OLD.event GLOB 'buyer.*'
  OR OLD.received_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-400 days')
BEGIN
  SELECT RAISE(ABORT, 'selling_events is insert-only');
END;
CREATE INDEX tip_messages_by_seller ON tip_messages (seller_id, created_at);
CREATE INDEX tip_messages_by_site ON tip_messages (site_id, created_at);
CREATE INDEX tip_messages_by_time ON tip_messages (created_at);
CREATE INDEX service_orders_by_site ON service_orders (site_id, created_at);
CREATE INDEX service_orders_by_seller ON service_orders (seller_id, created_at);
CREATE INDEX service_orders_by_due ON service_orders (due_at)
  WHERE delivered_at IS NULL AND refunded_at IS NULL;
-- The nightly jobs: never paid, and delivered long ago.
CREATE INDEX service_orders_unpaid ON service_orders (created_at)
  WHERE paid_at IS NULL;
CREATE INDEX service_orders_delivered ON service_orders (delivered_at)
  WHERE delivered_at IS NOT NULL;
CREATE INDEX order_answers_by_seller ON order_answers (seller_id, created_at);
CREATE INDEX order_answers_by_site ON order_answers (site_id);
CREATE INDEX buyer_emails_by_site ON buyer_emails (site_id, created_at);
CREATE INDEX buyer_emails_by_seller ON buyer_emails (seller_id, created_at);
CREATE INDEX buyer_emails_by_status ON buyer_emails (status, send_after);
CREATE INDEX buyer_email_recipients_waiting
  ON buyer_email_recipients (email_id, status);
CREATE INDEX buyer_email_recipients_sent ON buyer_email_recipients (status, at);
CREATE INDEX buyer_email_recipients_by_order
  ON buyer_email_recipients (order_id);
CREATE INDEX buyer_email_recipients_by_site
  ON buyer_email_recipients (site_id);

-- 10. A buyer who told one seller to stop. Never deleted.
CREATE TABLE seller_email_stops (
  seller_id TEXT NOT NULL CHECK (length(seller_id) BETWEEN 1 AND 64),
  -- HMAC-SHA256(BUYER_KEY_SECRETS[key_version], seller_id || ':' || address)
  buyer_key TEXT NOT NULL CHECK (
    length(buyer_key) = 64 AND buyer_key NOT GLOB '*[^0-9a-f]*'
  ),
  key_version INTEGER NOT NULL CHECK (key_version >= 1),
  -- news today; open. A stop never blocks a receipt or an answer.
  scope TEXT NOT NULL DEFAULT 'news' CHECK (
    length(scope) BETWEEN 1 AND 40 AND scope NOT GLOB '*[^a-z_-]*'
  ),
  stopped_at TEXT NOT NULL,
  -- link, buyer-site, seller, complaint, erased; open.
  source TEXT NOT NULL CHECK (
    length(source) BETWEEN 1 AND 40 AND source NOT GLOB '*[^a-z_-]*'
  ),
  PRIMARY KEY (seller_id, buyer_key, scope)
) WITHOUT ROWID;
CREATE TRIGGER seller_email_stops_no_delete BEFORE DELETE ON seller_email_stops
BEGIN
  SELECT RAISE(ABORT, 'a stop is never dropped');
END;

-- 11. `buyer_email_stops` of migration 0065 stays as it is. It holds stops by
-- the unkeyed hash of before, and those pressed later in an email sent before
-- this release (key_version 0).
```

Rules for code that uses it:
- Every store takes both handles and the workspace: `orderRows({ db, selling }, { workspaceId })`, where `selling` is `sellingDb(env)`. It first reads `id` **and `seller_ref`** from `DB` with `workspace_id = ?1`, then asks `selling` **by `seller_id`** (M83). `site_id` is never the only filter of a list, a count or an export: after a handover site and workspace stay the same, and the new owner must not read the old seller's buyers, answers, tips or yeses. A site id or seller id from a browser is never enough. No `seller_ref`: empty lists. Test: one site, two sellers, each reads only its own rows, table by table. **Not in Release 1:** there the lists go on filtering by site and workspace, as today, so nothing a person sees changes while rows without a seller still exist and a site can have one seller only. Asking by seller must be live before the first way a site changes hands (30-api C18); its condition is Q12 = 0.
- Queries that join both groups today and must be split in two before 0097's release: `sellingNotices` and `sellingCounts` (app/src/lib/selling-events.ts:277-343), the due emails of `buyer-email-run.ts:173-187`, `sellingRecords(...).buyerConsents` (records.ts:352-366), `recordBuyerConsent` (records.ts:388).
- `order_origins` is written in the buy page's `keep()` step, after BuildBase answered and before the buyer is sent on (app/sites/src/buy.ts, `keep`). It never stops a sale. If it fails, the hourly catch-up (30-api C51) writes it from the order's `metadata` (4.6) with `source = 'repair'`. The row can't be put right later, so a repair first works out everything: `policies` from `version_policies` of `lv_site` and `lv_version`, `buyer_terms_hash` from `lv_terms`. When it can't fill terms or policies it writes nothing, logs it and tries again next hour.
- `seller_id` on a new row comes from `sites.seller_ref`. When that is still NULL, read the seller from BuildBase's checkout answer and set both. `order_origins` and `seller_email_stops` refuse NULL. In the six copied tables that get `seller_id` new code never writes NULL (each store throws first), but the Workers of before did for some minutes. The nightly job reads the sites of such rows, then `site_sellers` of each, and for a site that had one seller only writes `UPDATE <table> SET seller_id = ?1 WHERE site_id = ?2 AND seller_id IS NULL`: two statements, no join. A site with two sellers is listed for staff: that can't happen before C18. `buyer_consents` lets exactly this change through its trigger and no other. `selling_events` isn't filled: an event may name no seller. Q12 counts what is left.
- **When that is built** (Release 1, a pull request after 0.3 and **before** the two files of 0.5): the stores of the copied tables (yeses, tips, service orders, buyer emails) write `seller_id` as soon as the column is there: `hasSellerColumn(db)` in `db.ts`, one `PRAGMA table_info(buyer_consents)`, kept for the Worker's life once it said yes. The fill is `fillSellerIds()` in `app/sites/src/fill-seller-ids.ts`, called by the 03:00 job of `app/sites/src/worker.ts`; without the column it does nothing.
- **Events: the work first, the row last (M66).** 1 look up `event_id`: there = 200, done. 2 do the work, each step safe to run twice. 3 insert the row with its `outcome`. 4 answer 200. A failure in 2 or 3 answers 500, no row, and BuildBase sends it again. Nothing is ever deleted to make a retry possible. There is no table of work to do.
- Two rows have an id we make, so that a lost event and its repair meet: a part of an erasure is `evt_erased_<runId>_<part>`, whether it came as an event or from `GET SRV/erasures`; a change C51 found is `evt_catchup_<order>_<refundedTotal>` for a refund, `evt_catchup_<order>_<state>` for the rest. Whether a refund is missing is asked by `amount`, never by the id: the webhook's own rows have an id we can't guess. **A refund was heard when a row `order.refunded` of this order has `amount >= refundedTotal`.** `amount` is `order.refundedTotal` of the event or of the order read (30-api C46, C51); a row from before 0097 has NULL and counts as `amount` = the total only when its `state` is `full`.
- **A stop is written the same way from every door** (link, buyer site, complaint, seller): `INSERT ... ON CONFLICT (seller_id, buyer_key, scope) DO UPDATE SET stopped_at = max(stopped_at, excluded.stopped_at)`, as today (app/src/lib/selling/buyer-email-store.ts:229-233). Never `INSERT OR IGNORE`: a second stop after a new yes would be lost. Test: stop, yes, stop, no email.
- A stop pressed in an email with `key_version = 0` can't be turned into a keyed hash, because only the old hash is known. It is written to `buyer_email_stops`, today's table (migration 0065), with the same `max`, as today. The send asks both tables. The table can be dropped 13 months after the last such email, when no recipient row with `key_version = 0` is left.
- A guest's yeses for the buyer site (C40): order ids from `GET ME/orders` with the person's session, then `buyer_consents` with `kind = 'seller-news'` and `order_id IN (SELECT value FROM json_each(?1))`. No column with a hash of the buyer is needed. The same way of passing ids is used wherever a list can hold more than 90.
- `mayEmail` for a buyer is: the newest `seller-news` yes for this `seller_id`, and no stop with `stopped_at >= yes`. It is worked out on read, never stored (M25).
- A stop counts for the person's address at one seller. On the buyer site, one press writes a row for each proven address.
- `buyer_consents.kind` also takes `membership-terms` (phase 5): `text_hash` is of the text with price, period and how to stop, as shown. Kept for the longer of 3 years and 1 year after the membership ends, which "Books" covers.

### 4.4 D1 `levuche-app`: later selling tables, `0099` (Release 1), `0100` (phase 3), `0101` (phase 5) RUN

All of them belong to the selling group (4.3): `sellingDb()`, no key to `sites`.

```sql
-- 0099_selling_notices.sql (Release 1: job_state; the rest waits, empty, for
-- the first closing and the first check of live products)
-- Emails and dashboard notices only Levuche can send (M9): closing, site and
-- terms notices. The row is claimed before the send, so each goes once.
CREATE TABLE notices (
  -- <kind>:<site or version>:<step>:<user id>, never an address.
  key TEXT PRIMARY KEY CHECK (length(key) BETWEEN 3 AND 200),
  kind TEXT NOT NULL CHECK (
    length(kind) BETWEEN 1 AND 60 AND kind NOT GLOB '*[^a-z0-9_-]*'
  ),
  site_id TEXT,
  user_id TEXT,
  state TEXT NOT NULL DEFAULT 'claimed' CHECK (
    length(state) BETWEEN 1 AND 40 AND state NOT GLOB '*[^a-z_-]*'
  ),
  tries INTEGER NOT NULL DEFAULT 1 CHECK (tries BETWEEN 1 AND 20),
  claimed_at TEXT NOT NULL,
  sent_at TEXT,
  -- The nightly job deletes it after this; NULL is kept.
  expires_at TEXT
);
CREATE INDEX notices_to_retry ON notices (state, claimed_at)
  WHERE sent_at IS NULL;
CREATE INDEX notices_expired ON notices (expires_at)
  WHERE expires_at IS NOT NULL;

-- One close or handover of a site: what the owner chose to tell buyers, and
-- when B-50 may go. BuildBase's seller.windDown owns the state.
CREATE TABLE site_closings (
  -- <seller id>:<seller.windDown.requestedAt in milliseconds>, so a second
  -- close is new, and two sites closed in one moment are two.
  id TEXT PRIMARY KEY CHECK (
    length(id) BETWEEN 3 AND 90 AND instr(id, ':') > 1
  ),
  site_id TEXT NOT NULL CHECK (length(site_id) BETWEEN 1 AND 100),
  seller_id TEXT NOT NULL CHECK (length(seller_id) BETWEEN 1 AND 64),
  -- owner_closed, workspace_deleted, owner_deleted, handover, moved_country,
  -- new_business, platform; open.
  reason TEXT NOT NULL CHECK (
    length(reason) BETWEEN 1 AND 40 AND reason NOT GLOB '*[^a-z_]*'
  ),
  -- The owner's own line in B-50.
  note TEXT CHECK (note IS NULL OR length(note) BETWEEN 1 AND 300),
  mail_after TEXT NOT NULL CHECK (length(mail_after) = 24),
  mail_done_at TEXT,
  undone_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX site_closings_by_site ON site_closings (site_id, created_at);
CREATE INDEX site_closings_to_mail ON site_closings (mail_after)
  WHERE mail_done_at IS NULL AND undone_at IS NULL;

-- Is each live sale section still sellable (30-api C50). Overwritten.
CREATE TABLE live_checks (
  site_id TEXT NOT NULL CHECK (length(site_id) BETWEEN 1 AND 100),
  block_id TEXT NOT NULL CHECK (length(block_id) BETWEEN 1 AND 100),
  item_id TEXT NOT NULL CHECK (length(item_id) BETWEEN 1 AND 64),
  site_version INTEGER NOT NULL CHECK (site_version > 0),
  -- The gate's word (src/lib/selling/gates.ts); NULL when it sells.
  problem TEXT CHECK (
    problem IS NULL
    OR (length(problem) BETWEEN 1 AND 60 AND problem NOT GLOB '*[^a-z0-9_-]*')
  ),
  since TEXT,
  -- S-38 last went for this problem; not again within 7 days.
  told_at TEXT,
  checked_at TEXT NOT NULL CHECK (length(checked_at) = 24),
  PRIMARY KEY (site_id, block_id)
) WITHOUT ROWID;
CREATE INDEX live_checks_oldest ON live_checks (checked_at);
CREATE INDEX live_checks_broken ON live_checks (site_id)
  WHERE problem IS NOT NULL;

-- Where a job goes on, and when it last ended well (30-api C51).
CREATE TABLE job_state (
  -- catch_up, catch_up_nightly, nightly; open. (The archive's and the
  -- backup's last runs stand in levuche-archive under runs/.)
  name TEXT PRIMARY KEY CHECK (length(name) BETWEEN 1 AND 60),
  -- The place: read everything changed after (at, after_id).
  at TEXT CHECK (at IS NULL OR length(at) = 24),
  after_id TEXT CHECK (after_id IS NULL OR length(after_id) <= 100),
  -- After a restore: until the place has passed this time, work is done
  -- again even where a row says it was (7.2).
  again_until TEXT CHECK (again_until IS NULL OR length(again_until) = 24),
  -- Counts and words of the last run. Never a buyer's.
  note TEXT CHECK (note IS NULL OR length(note) <= 1000),
  -- The last run that ended well: /_health says when it is too old.
  ok_at TEXT CHECK (ok_at IS NULL OR length(ok_at) = 24),
  updated_at TEXT NOT NULL CHECK (length(updated_at) = 24)
);
```

```sql
-- 0100_no_stored_link.sql (phase 3, after C12 is live)
ALTER TABLE service_orders DROP COLUMN order_token;
```

```sql
-- 0101_course_progress.sql (phase 5)
CREATE TABLE course_progress (
  -- The right to the course. It keeps its id when a guest signs in, a
  -- buyer's address changes or the site changes hands.
  grant_id TEXT NOT NULL CHECK (length(grant_id) BETWEEN 1 AND 64),
  lesson_id TEXT NOT NULL CHECK (length(lesson_id) BETWEEN 1 AND 100),
  -- '' for the one holder; a seat's id when bought for a team.
  learner TEXT NOT NULL DEFAULT '',
  seller_id TEXT NOT NULL CHECK (length(seller_id) BETWEEN 1 AND 64),
  item_id TEXT NOT NULL CHECK (length(item_id) BETWEEN 1 AND 64),
  seconds INTEGER NOT NULL DEFAULT 0 CHECK (seconds >= 0),
  done_at TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (grant_id, lesson_id, learner)
) WITHOUT ROWID;
CREATE INDEX course_progress_by_item
  ON course_progress (seller_id, item_id, updated_at);
```

`job_state`: the catch-up reads BuildBase's orders in the order `(updatedAt, _id)` from the saved place less 10 minutes, any distance back up to 32 days, and moves the place only after a page was worked. So nothing is skipped when more than one hour's reading is waiting. `/_health` calls a job late after 2 hours (`catch_up`) or 26 (`catch_up_nightly`, `nightly`), from `ok_at` (40-infra 10.3).

`live_checks`: the job takes live sites that sell from `DB`, those without a row first, then the oldest `checked_at`; rows of sections no longer live are deleted. `site_closings`: the note is the seller's own words to buyers, never a buyer's.

`notices.key` is the key of 50-messages section 3 with the reader's id at the end when several people get it: `closing:<closing>:started:<user>`, `closing:<closing>:open:14:<user>`, `terms:1.3:<site>:<step>:<user>`. `<closing>` is `site_closings.id`. Claim with `INSERT OR IGNORE`; zero rows changed means somebody else has it. A claim older than 10 minutes with no `sent_at` may be taken again with `UPDATE ... SET tries = tries + 1 WHERE key = ?1 AND sent_at IS NULL AND tries = ?2`.

### 4.5 BuildBase `marketplace_sellers`: closing, contact, links (phase 1), a new seller for the same site (M92, when first needed)

```ts
// MP/sellers.model.ts: interface
windDown?: {
  /** closing, closed. Open list. */
  state: string;
  /** owner_closed, workspace_deleted, owner_deleted, handover, moved_country, new_business, platform. */
  reason: string;
  by: { type: string; id: string | null };
  requestedAt: Date;
  /** requestedAt + 30 days for owner_closed; else null. A close by staff (platform) is undone by staff alone. */
  reversibleUntil: Date | null;
  /** What the owner chose for memberships and booked calls. */
  memberships: string;              // at_period_end, now
  bookings: string;                 // keep, cancel_and_refund
  /** What the close owes buyers, written BEFORE each cancel (200 at most a write). */
  refunds: { kind: string;          // booking, subscription, line (never delivered, nobody left: rules below)
    id: string; orderId: string; lineKey: string; paymentId: string | null; amount: number;
    state: string;                  // due, sent, failed
    at: Date }[];
  nextCheckAt: Date | null;
  open: {
    orders: number; bookings: number; shipments: number; subscriptions: number;
    requests: number; disputes: number; payouts: number; checkedAt: Date;
  } | null;
  lastPaidAt: Date | null;
  /** The later of lastPaidAt + 180 days and reversibleUntil. Never paid: reversibleUntil, else requestedAt. */
  closesAfter: Date | null;
  remindedAt: Date | null;          // last reminder, K-25 in 12-flows
  closedAt: Date | null;
};
contactAddress?: string | null;     // phase 1, C27; beside today's contactEmail
/** Phase 1, C27. A typed contact email that waits for its code (S-39). */
contactEmailPending?: { email: string; codeHash: string; tries: number;
  sentAt: Date; expiresAt: Date } | null;
contactEmailConfirmedAt?: Date | null;   // receipts carry replyTo only when set
/** Phase 1, C24. A shown name with "Levuche", "Stripe", "support" and such: staff say yes first. */
nameReview?: { name: string; state: string;   // asked, refused; gone when staff said yes
  note: string | null;              // staff's line to the seller
  askedAt: Date; decidedBy: string | null } | null;
// phase 1, C24: today's pausedByOrg { at, by, reason } gains
//   noticeText: string; whatToDo: string; staffRef: string; reason also owner_blocked
// phase 1, C54: today's invoiceIssuer { legalName, address, taxId, numberPrefix } is where
//   the legal or business name lives (asked when selling starts). It gains
//   country: string, region: string | null, business: boolean | null
/** Phase 1, C61. US sales of new goods over 12 months, counted each hour. */
inform?: { state: string;           // none, near, asked, certified
  sales: number; gross: number; currency: string; countedAt: Date;
  askedAt: Date | null; certifiedAt: Date | null } | null;
links?: { storeUrl: string | null; supportUrl: string | null; updatedAt: Date };   // phase 1, C24: for emails only
// M92, with the first new seller of a site (C18), absent before:
generation?: number;                // absent = 1
current?: boolean;                  // absent = true
startedFor?: string | null;         // handover, moved_country, new_business, came_back; absent = the first
startedBy?: string | null;          // staffRef of the yes, for the last three
succeededBy?: string | null;        // the next seller row
formerOwnerId?: string | null;      // who may still act on the old one; also the same person, when they moved

// schema: no defaults, so an open seller has no field and the indexes stay small
windDown: { type: Schema.Types.Mixed, default: undefined },
links: { type: Schema.Types.Mixed, default: undefined },

export const SELLER_WIND_DOWN_INDEX = 'seller_wind_down_due';
schema.index(
  { 'windDown.nextCheckAt': 1 },
  { name: SELLER_WIND_DOWN_INDEX,
    partialFilterExpression: { 'windDown.nextCheckAt': { $type: 'date' } } }
);
```

What each number in `open` counts, and the C2 fields it gathers:

| `open`, and C2's `counts` | C2's `why` words | Counted from |
|---|---|---|
| `orders` | `checkout_open`, `to_deliver`, `part_due`, `refund_pending`, `refund_failed` | orders with `checkout` open; a **line that counts** (below) and isn't fulfilled; a part that reads `due`, `failed` or `charging`, never `canceled`; a refund `pending`; a refund whose last try reads `failed` or `canceled` while the money is still owed and nothing is settled outside; `windDown.refunds` that are `due` or `failed` |
| `bookings` | `upcoming`, `to_answer`, `overbooked` | `marketplace_bookings` still to come, or waiting for an answer (none on Levuche); paid after the time filled up |
| `shipments` | `to_send`, `on_the_way`, `came_back` | lines that count with units not sent; parcels on their way, until 60 days after `arriveBy` (or after `shippedAt` when there is none), then only shown; parcels that read `returned` or `failure` with no refund and no second parcel |
| `subscriptions` | `live`, `unpaid` | not ended |
| `requests` | the state | live returns; from phase 3 live `marketplace_requests` |
| `disputes` | `needs_answer`, `with_bank` | `marketplace_disputes` without `closedAt` |
| `payouts` | `balance`, `negative`, `failed`, `fans_owed` | seller money still settling, for 90 days after the last payment at most, then only shown; a Stripe balance below 0; a failed payout; commissions pending or approved, until 180 days after the last sale |

**A line counts** while something of it is still owed to the buyer: `refunded + settled outside < total` of the line (a free line: while the order isn't canceled), its order has no dispute with `outcome: 'lost'`, and `buyerErasedAt` is empty. Neither a refund nor a lapse touches `fulfilment` today (only `fulfilLine` writes it, SM/refunds.service.ts:2352; SM/parts.service.ts:821), and `unitsLeftToShip` (os/packages/shared/src/utils/commerce/shipping.ts:1109) knows nothing of refunds. Without this rule a refunded service, an unsent parcel paid back or a lapsed deposit would count for ever: the close would never end and the owner could never leave. One function, `linesOwed(order)` in `os/packages/shared/src/utils/commerce/orders.ts`, for `open`, C2, `for=todo`, the ship reminder and the filter of SS-08. `unitsLeftToShip` is asked only for its lines. Tests: refund an undelivered service, refund an unsent parcel, let a deposit lapse, lose a dispute, erase the buyer: every count 0.

`balance`, `fans_owed`, `with_bank`, `on_the_way` and `checkout_open` hold back the final close, and never an owner's own account deletion (C1): the owner can do nothing about them.

Rules:
- **Any seller without `windDown` may get one, whatever `status` says** (`rejected`, `unsupported`, `disconnected`, `closed` too), or a site whose seller Stripe refused could never be closed. For those the final step writes `windDown.state` and `closedAt` and leaves `status` as it is.
- `sellerAbilities` answers `canSell: false` while `windDown` is there (os/packages/shared/src/utils/commerce/marketplace.ts:764-784). Refunds, shipping, bookings already sold, requests, disputes and payouts stay allowed. `windDown` is never a value of `status`, because `status` has a schema `enum` and a Stripe sync writes it (MP/sellers.model.ts:138-147).
- **Order of writes**, safe to stop after any: 1 `windDown` with a filter `windDown: null`; 2 archive live items with `archivedBy: 'wind_down'` and `archivedFrom` = the state it had (two new optional Strings on `marketplace_items`, beside `archivedAt`); 3 end open Stripe checkouts with `letGoOfStaleCheckout` (SM/orders.service.ts:1010), which closes Stripe's page too; `expireOrder` alone leaves it payable; 4 memberships as chosen, renewal can't be switched back on while `windDown` is there; 5 booked calls cancelled and refunded when chosen: the row in `windDown.refunds` first, then the cancel, then the refund under the fixed id `wind-down-<id>`; 6 affiliate programs `active: false` with `endedBy: 'wind_down'` (4.11); 7 event `seller.closing`; 8 Levuche sets `closing_at` and writes `site_closings`. The hourly pass goes on at step 2 for any row whose items are still live, sends each refund that is `due` or `failed` again, and Levuche's hourly catch-up finishes step 8. Every write of the pass also asks for the `windDown.requestedAt` it read, so a pass can't go on after an undo.
- **Nobody left to deliver.** A close by staff, or for `owner_deleted` or `workspace_deleted` with no admin left: a line that counts and was never sent, 30 days after the later of `shipBy` and `promisedBy`, or never delivered, 90 days after it was paid (custom work is promised within 60), gets a row in `windDown.refunds` with `kind: 'line'` and is refunded in full, fixed id `wind-down-<order>-<line>`. A close by an owner who is there waits for them: `to_deliver` keeps the site open, and nobody is refunded behind their back.
- **Final close** needs all counts 0 **and** `now >= closesAfter`. It sets `windDown.state = 'closed'`, `closedAt`, and the seller's `status = 'closed'` through the path that keeps Stripe open (`closeSellerForDeletedAccount`, SM/sellers.service.ts:766), with its own reason.
- **Undo** needs `state = 'closing'` and `now < reversibleUntil`, or staff and reason `platform`: put items with `archivedBy: 'wind_down'` back to `archivedFrom` (the system's own action `restore`, with today's checks for `published` and `unlisted`; an archived item can't be published otherwise, os/packages/shared/src/utils/commerce/statuses.ts:53), resume programs it paused and take `endedBy` away, unset `windDown`. Ended checkouts and memberships do not come back; the screen says so.
- `deleteWorkspace` and `scrubAccount` start the wind-down **before** they delete. For an account that is on the day it goes, not at the press: during the 7 days nothing changes, so "Keep my account" leaves the site open. Such a workspace isn't counted by `refuseOwned` (S/services/user/account-deletion.service.ts:150-215) and isn't in the list `scrubAccount` deletes. A workspace whose seller ever had an order is kept: the workspace row stays live and its other members stay. It is soft deleted only after the final close, and only when its deletion was asked for or no member is left. Without this nobody could act for the seller. An owner's account may go once nothing is open; it need not wait for the 180 days (FL-18).
- The missed-event catch-up reads 1,000 sellers and skips closed ones (S/controller/marketplace/sellers.controller.ts:77-92). Change it to page through all, and to include sellers with `windDown` for **540 days** after `closedAt`.
- `contactEmail` changes only when the code sent to `contactEmailPending` was typed, or when the new address is the person's own sign-in address.
- A query on `seller_wind_down_due` must say `'windDown.nextCheckAt': { $type: 'date', $lte: now }` (rule under 4.6, Indexes).

**One seller at a time, not one ever** (M92). A site gets a new seller for four reasons, and for no other:

| `startedFor` | When | Whose yes | The old seller |
|---|---|---|---|
| `handover` | another person takes the site (C18) | both people | winds down, reason `handover`; its old owner acts for it (`formerOwnerId`) |
| `moved_country` | the creator lives in another country: Stripe can't change an account's country | our staff | winds down, reason `moved_country`; the same owner acts for both |
| `new_business` | another company or person of record behind the same site | our staff | winds down, reason `new_business`; the same owner |
| `came_back` | the close was final, and they want to sell again | our staff | closed already, stays closed |

A seller row never opens again and never changes hands: a new row is made, and every old order, buyer, yes, stop, answer and payout stays with the old one. Nothing more needs storing before the first person asks, so it is built then, once, for all four. On our side `seller_ref` and `site_sellers` change as in 4.15; for `came_back` the staff's action also sets `closing_at`, `closing_by`, `close_reason` and `closed_at` to NULL, and the old `site_closings` row stays. A change of company inside one country may work on the same Stripe account: try that first, on dev.

Today one seller per workspace, ever (MP/sellers.model.ts:212-216). Replace that unique index:

```ts
schema.index({ 'subject.type': 1, 'subject.id': 1, generation: 1 },
  { unique: true, name: 'seller_subject_generation_unique' });
schema.index({ 'subject.type': 1, 'subject.id': 1 },
  { unique: true, name: 'seller_subject_current_unique',
    partialFilterExpression: { current: true, deleted: false } });
```

Only a finished owner change or our staff's yes (`startedBy`) may make the next generation: `POST WS/selling` answers 409 else. Every seller look-up by workspace then adds `current: true`, and every list of orders asks by `sellerId`, never by workspace: the new owner must not read the old owner's buyers (M25).

### 4.6 BuildBase `marketplace_orders`: new fields

```ts
// MP/orders.model.ts: interface. All optional, no defaults, so old rows read as before.

/** Phase 1. Where the buyer is. Written once, when the order is paid. */
buyerPlace?: {
  country: string | null;          // ISO 3166-1 alpha-2, upper case
  region: string | null;           // US and Canada at least, e.g. CA
  postalCode: string | null;       // always for US and CA; elsewhere only when taxed
  /** shipping, billing, card, declared, ip, unknown. */
  source: string;
  /** Up to 5. EU rules ask for two that agree. Never an IP address. */
  evidence: { source: string; country: string; region: string | null;
    postalCode: string | null }[];
  at: Date;
};

/** Phase 1, C54, M76. Who sold it, as it was. Written once, when paid. Books. */
sellerAtSale?: { displayName: string; legalName: string | null; address: string | null;
  country: string; region: string | null; email: string | null;
  taxId: string | null; filledLater?: true };

/** Phase 1. Who owes the tax and why. Written at checkout, finished when paid. */
taxRecord?: {
  schema: 1;
  /** seller, platform, stripe, none, unknown. */
  responsible: string;
  sellerOfRecord: string;          // seller, platform, stripe
  ruleVersion: string;             // the decision table in force, e.g. 2027-01-a
  sellerCountry: string | null;
  sellerTaxIds: { type: string; value: string }[];
  mode: string;                    // off, stripe_tax
  pricesIncludeTax: boolean;       // false today
  category: string | null;         // the line type's tax category or tax code
  lines: {
    lineKey: string; country: string; region: string | null; level: string;
    name: string; rateBps: number | null; taxable: number; amount: number;
    reason: string | null;
  }[];
  /** For a business buyer: what makes "reverse charge" possible later. From Stripe, when paid. */
  buyerTaxId: { type: string; value: string } | null;
  buyerIsBusiness: boolean | null; // null = not asked
  /** Only when the sale's currency isn't the seller country's. rate as text, never a float. */
  fx: { to: string; rate: string; source: string; on: string } | null;
  decidedAt: Date;
  settledAt: Date | null;          // when Stripe's figures were copied
};

/** Phase 1. The number people read: last 8 characters of the id, capitals. */
orderNumber?: string;

/** Phase 1, C27. How it was paid; an order paid in parts keeps the first. */
paidWith?: { kind: string;         // card, link, wallet, other
  brand: string | null; last4: string | null } | null;

/** Phase 1, C27, on each line that ships. Written when paid. */
// lines[].shipBy?: Date | null     paidAt + the item's shipWithinDays, else 30 days
/** Phase 1, C30, M57. The newest date the seller gave; shipBy keeps the first. */
// lines[].promisedBy?: Date | null
/** Phase 1. When it should arrive: written when marked sent, the rate's longest days, else 14 after. */
// lines[].arriveBy?: Date | null
/** Phase 1, C30. What B-08 said each time; last 3. silence: what no answer means. */
lateNotices?: { promisedBy: Date; sentAt: Date; answerBy: Date | null;   // null when silence is wait
  silence: string }[];               // wait, cancel
lateAnswer?: { do: string;         // wait, cancel
  promisedBy: Date; at: Date; by: string } | null;   // by: buyer; system when nobody answered
/** Phase 1, C10. What the seller promised about returns when it was sold. Written with the line,
 *  when the order is made, from the settings of that moment (policyFor, SM/returns.service.ts:202). */
// lines[].returnPolicy?: { accepts: boolean; days: number; labelPaidBy: string }   absent: today's settings
/** Phase 1, C53. Paid back outside Stripe where no refund can be made at all. Never counted as refunded. */
settledOutside?: { id: string; lineKeys: string[]; amount: number;
  by: { type: string; id: string | null }; at: Date; note: string | null; undoneAt: Date | null }[];
/** Phase 1, C38. Who holds the stock or the time: keyed hash of the visitor's network. Unset when paid or ended. */
holdKey?: string | null;
/** Phase 1, C7. mismatch: the money that came fits no order. A write of its own, because no payment row
 *  is made then; expireOrder leaves such an order alone. Unset when it is settled. Open. */
paymentProblem?: string | null;
/** Phase 1, C53. Staff of the site chose to leave a card company's warning. */
fraudWarningLeftAt?: Date | null; fraudWarningLeftBy?: string | null;

/** Phase 1, C13: today's receipt { to, at } gains */
//   messageId: string | null; status: string (sent, delivered, bounced, unknown);
//   statusAt: Date | null; resentAt: Date[] (last 3)

/** Phase 1. The buyer deleted their account: the link opens no file. */
buyerErasedAt?: Date | null;

/** Phase 1 (security-18). Absent = version 0 = the link every receipt so far carries. */
link?: {
  version: number;
  replacedAt: Date;
  replacedBy: { type: string; id: string | null };
  reason: string;                  // leaked, email_fixed, staff
};

/** Phase 3. A wrong address was corrected. */
contactFix?: { at: Date; by: { type: string; id: string | null }; fromHash: string; count: number;
  /** The old address, encrypted (form and key: 4.17), so it can go back by itself. */
  fromSealed: string | null; stopHash: string | null; backUntil: Date | null;   // at + 30 days; unset with fromSealed
  putBackAt: Date | null };
/** Phase 3, C13, M60. Removed when moved, stopped, or 24 hours old without the new inbox's yes. */
contactChange?: { id: string; toEmail: string; codeHash: string; tries: number;
  stopHash: string; by: { type: string; id: string | null }; askedAt: Date;
  expiresAt: Date;                 // askedAt + 24 hours: the new inbox must say yes by then
  confirmedAt: Date | null;        // the new inbox said yes: nothing moves yet
  movesAt: Date } | null;          // askedAt + 72 hours, whatever the hour of the yes (M98)

// on IMarketplaceOrderRefund, C7
goods?: number; shipping?: number; tax?: number;   // phase 1: parts of amount, their sum is amount
settledAt?: Date | null;           // phase 1: first read as succeeded; order.refund_settled went then
/** Phase 1, C7. The app fee this refund had already given back when it failed or was canceled;
 *  usedBy: the later refund that took it into account. */
feeKept?: { amount: number; usedBy: string | null } | null;
/** Phase 1, C53. The bank refuses for good, the seller paid another way. */
settledOutside?: { by: { type: string; id: string | null }; at: Date; note: string | null } | null;
tellBuyer?: boolean;               // phase 1: the buyer reads the reason
saidBy?: string | null;            // phase 1: service_declined, late, late_silence, rest_unpaid; phase 3: call_missed
groupId?: string | null;           // phase 1: refunds of one press over several payments; one email for all
requestId?: string | null;         // phase 3

// schema
buyerPlace: { ...mixed, default: undefined },
taxRecord: { ...mixed, default: undefined },
buyerErasedAt: { type: Date, default: undefined },
link: { ...mixed, default: undefined },
contactFix: { ...mixed, default: undefined },
paidWith: { ...mixed, default: undefined },
lateAnswer: { ...mixed, default: undefined },
contactChange: { ...mixed, default: undefined },
sellerAtSale: { ...mixed, default: undefined },
orderNumber: { type: String, default: undefined },
lateNotices: { type: [Schema.Types.Mixed], default: undefined },
fraudWarningLeftAt: { type: Date, default: undefined },
fraudWarningLeftBy: { type: String, default: undefined },
holdKey: { type: String, default: undefined },
settledOutside: { type: [Schema.Types.Mixed], default: undefined },
paymentProblem: { type: String, default: undefined },
// lines and refunds are Mixed today, so shipBy, promisedBy, arriveBy, returnPolicy, goods, shipping,
// tax, settledAt, feeKept, settledOutside, tellBuyer, saidBy, groupId and requestId need no schema line
```

**Writing `buyerPlace`** (one conditional write, filter `buyerPlace: null`, in the same place `recordBuyerCountry` runs):

| Order | `country` from, first that is known |
|---|---|
| Paid, a line that ships | **shipping address**, billing address, the card's country, declared, the edge's country, else unknown. US and Canadian tax goes by where goods are sent |
| Paid, nothing to ship | billing address of the Checkout session, the card's country, declared, the country Levuche's edge saw (`buyerIpCountry`), else NULL with `source: 'unknown'` |
| Free | declared, the edge's country, else unknown |

`evidence` keeps every source that answered, with its region and postal code. **When Stripe can't be read, the field stays absent** and the hourly pass asks again ("Work on orders"): a stored `unknown` could never be put right. `unknown` is written only when Stripe answered and had nothing. Test: billing in California, sent to Texas, gives TX. `regionalCheck` (MP/orders.model.ts, "the country evidence for a regional price") stays as it is; it belongs to regional prices.

**`buyerCountry` rule, strict.** It is always filled (M11), but on an order with a line that limits countries it may come **only from the billing address**, exactly as today. `recordBuyerCountry` returns early when the field is already set, and `outsideBuyerCountries` then trusts it. A card or network country written there first would let a buyer in a blocked country through. On such an order without a billing country it stays NULL and the order is refused, as today. On every other order it gets `buyerPlace.country`. It is never written at checkout.

**`taxRecord`** is written for every order, free ones too, when the checkout is made: `responsible`, `sellerOfRecord`, `ruleVersion`, `mode`, `sellerCountry`. In the shape Levuche uses, both words are `seller` (M29). `lines` and `settledAt` come once, when paid. An order without it reads as `responsible: 'unknown'`. Nothing is guessed later. `buyerTaxId`, `buyerIsBusiness` and `fx` come with `lines`, once paid, from Stripe's session and balance transaction. What the reports need and isn't here is added before the first live order.

**`sellerAtSale`** (M76) is written once, in the same write as `paidAt`, from the seller's row of that moment: `displayName`, `invoiceIssuer.legalName`, `.address`, `.country`, `.region`, `.taxId`, and the confirmed `contactEmail`. Receipt, invoice and order page read it, never the seller's row of today: an invoice downloaded after a move or a handover must name who sold it (today `issuerOf` reads the live row, SM/invoices.service.ts:130-160). A person erased as a seller stays in it as long as the books (8.3). It is never repeated in `taxRecord`.

**Refund parts.** `goods`, `shipping` and `tax` are written with the refund, before Stripe is asked. A line's money comes back **goods first, net and tax in their proportion, then its shipping**, because that is how `refundPlan` works out fee and shares today (S/payment/stripe/connect/order-math.ts:451). `refundPlan` itself answers the three numbers, so there is one truth. With `shipping` in the body it takes that part as a request of its own, without fee. The three always add up to `amount`. Example: goods 100.00, shipping 10.00, no tax; 55.00 back: goods 55.00, shipping 0. `order.refunded` goes as today, while the refund may still be pending; `settledAt` is set once, by whichever of `refundOrder` and `recordStripeRefund` first reads `succeeded`, and `order.refund_settled` goes then (M70).

**A refund that fails or is canceled later** (Stripe has both words; `refundCounts` treats them alike, os/packages/shared/src/utils/commerce/orders.ts:219; so does every rule here that says "failed") gives back the rights it took: grants with `revokedRefundId` = that refund become active again, as `restoreDisputeGrants` does. A canceled call stays canceled. The app fee it had already returned stays with the seller and is written as `feeKept`: the next refund of the same lines gives back its fee **less** every `feeKept` with `usedBy` empty, and marks those. Else the same fee went back twice.

C5's answer names map like this: `buyerCountryEvidence` = `buyerPlace.evidence`, `taxResponsible` = `taxRecord.responsible` with `platform` shown as `app`, `sellerCountry` = `taxRecord.sellerCountry`.

**Order origin copy.** `metadata` exists on the order and nothing writes it today ("the app's own reference", MP/orders.model.ts). Phase 1: the server guest checkout body takes an optional `metadata`: at most 10 keys, key `^[a-z][a-z0-9_]{0,39}$`, value up to 200 characters. Levuche sends `lv_site`, `lv_version`, `lv_page`, `lv_block`, `lv_press`, `lv_locale`, `lv_terms` (the version of the Buying terms shown), and `lv_news` (the words' version) when the box for news was ticked: 8 keys of the 10. It arrives with the order in one write, so an origin lost by a Worker that stopped can be written again. Owner of the fact stays `order_origins`. Never sent to Stripe or shown to a buyer.

**`buyerErasedAt`.** Set by `forgetCommercePerson` as its **first** write, on every order of the person. The guest routes for files, streams, licence keys and calendar links then answer 404 `FILE_NOT_FOUND`. The link itself still opens the order with its amounts and invoice number, without name, email, files or actions. After that write, the grants they hold become `status: 'revoked'`, `revokedReason: 'buyer_erased'`, `revokedBy: 'app'`. A gift someone else holds and a seat someone else sits in stay (M23).

**`contactChange` and `contactFix`** (M60, M98). One clock: 72 hours from the ask. The new inbox has the first 24 of them to say yes (`confirmedAt`), else the change ends; nothing moves at the yes. The hourly pass moves the order at `movesAt` when `confirmedAt` is set (`rekeyBuyer` with `orderId`, link version up), unless the old address stopped it. Only when `receipt.status` is `bounced` does the yes move it at once. The move writes `contactFix` with the old address sealed and the stop link's hash; for 30 days that link puts the order back by itself, raises the link version again and tells both. Then `fromSealed` and `stopHash` are emptied. Refused with `staff_only` while a request or dispute is open, or a file was taken in the last 14 days (`grants.downloadedLastAt`). The link names the order beside the token (`/order/email?order=<id>&stop=<token>`): **no route ever searches a row by a token's hash**, here, on payees or on `users_emails`.

**Work on orders: read from the order itself, no field for it.** An earlier draft kept a worked-out field `todo` on every order. It is dropped: about 69 direct writes in 21 files, and every other app's orders, would have had to keep it right. The duties below are few, each has a date that the code making the duty writes anyway, and three of them already have an index. `ORDER_DUTIES` (`SM/order-duties.ts`) is one list of `{ kind, setting, query, sort, work }`; the hourly pass goes through it.

| Kind | Query, always with `organization` and the setting on | Index | Ends when |
|---|---|---|---|
| `place` | `paidAt` between the day `recordTax` came on (its audit row) and now, 30 days back at most; `buyerPlace` or `taxRecord.settledAt` missing | today's `{ paidAt: 1 }` | written, or Stripe answered with nothing |
| `receipt` | `paidAt` between 15 minutes and 3 days ago, not before the release; `receipt: null`. Only when `terms.orderPageUrl` is set | the same | sent |
| `refund` | `refunds.createdAt` in the last 90 days and one row that is `pending` for 3 days, has `outcomeUnknown`, or reads `succeeded` without `settledAt` **and was made after the release** (older ones are never told again) | today's `{ 'refunds.createdAt': 1 }` | settled or failed |
| `ship_by` | `lines.ships: true, shippedAt: null`, paid; `linesOwed` says something is to be sent; the later of `shipBy` and `promisedBy` within 2 days or past. Once a day, with the shipping job | today's `{ 'lines.ships': 1, shippedAt: 1 }` | sent, refunded. The claim in `marketplace_notices` makes S-02b go once a date |
| `late` | `lateNotices.answerBy <= now` on the last row with `silence: 'cancel'`, no yes in `lateAnswer`, not sent, not refunded | new `order_late_answer` | answered, sent, refunded (M57) |
| `erase_contact` | `buyerErasedAt` set, `buyer.email` still there, no open dispute | new `order_buyer_erased` | blanked |
| `contact_change` (phase 3) | `contactChange.askedAt` set, and `expiresAt` over without a yes, or `movesAt` reached with one; `contactFix.backUntil` over | new `order_contact_change`, `order_contact_back` | moved or removed; the sealed address dropped |

- **Nobody starves.** Each kind is read in pages by its date and `_id`, all due rows of a run, not the first 500, with at most 5 minutes a kind. A row that fails is logged and passed over; the next run starts one row after the last one worked, kept in Redis (lost: from the start), and begins again at the end. So a stuck row never holds up a late refund.
- **M12** counts, for each kind but `ship_by`, what is more than a day over its date. That is an alert.
- Tests: 1,200 rows stuck at Stripe and one late order: the late order is worked in the same run · another app without the settings: the pass reads nothing · each kind against `explain`.

**On `marketplace_items`** (phase 1, C27): `shipWithinDays: Number`, 1 to 30, optional, copied to nothing: only `shipBy` is kept on the order. **On `marketplace_grants`** (phase 3, C10): `extraFiles: [{ id, uploadId, name, size, contentType, at, by: { type, id }, requestId }]`, 20 at most, absent when none; revoked with the grant. Also on grants, phase 1: `downloadedFirstAt: Date`, `downloadedLastAt: Date`, `downloadTimes: [{ at: Date, fileId: String }]` (last 20), written in the same update as today's `$inc: { downloads: 1 }` (SM/releases.service.ts:868-876): the only proof that a file was taken, and it can't be had later. **So it is Release 1** (5.3, 1.1a), without a setting: no answer shows it until C27 does, so no other app notices. The same file again within 10 minutes adds no time. **The number `downloads` goes on as today, each time:** other apps' limits hang on it, so it may not change without a setting; that a repeat uses up no download comes with Levuche's own route (30-api C37, C42). No address or device is kept. `revokedRefundId: String`, beside today's `revokedReason`. **On `marketplace_shipments`** (phase 1, C52): `sentAt: Date`, claimed once when a parcel is first on its way (then `shipment.sent` goes, 30-api 6.2), `trackingChangedAt: Date`, `undoneAt: Date`, `undoneBy: String`. A parcel marked sent by mistake becomes `cancelled` with `undoneAt` within 24 hours, its units can be sent again, and `arriveBy` goes from the lines. The order's `shippedAt` is unset when no other parcel is on its way, and those lines go back from `in_progress` to `due`, or the next parcel would send no "On its way" (SM/shipments.service.ts:1189 to :1213 asks for `shippedAt: null`).

`hasFiles` of C8 needs no field: the orders are found through the buyer's `active` grants of kind `file`; finished custom work is added for lines of type `service`.

**`holdKey`** (C38) = HMAC-SHA256 with the key `checkout-hold-v1` (4.17) over `hold:<seller id>:<address bucket>`, first 32 hex characters: an IPv4 address or the /56 of an IPv6 one, never the address. Written with the order, only with the setting `checkoutLimits.holds`; **unset in the same update** that marks the order paid, free or ended, so it lives 30 minutes or so and never stands on a sale. Open holds are counted on `order_seller_created`: `{ sellerId, createdAt: { $gte: now - 35 minutes }, holdKey }` with `checkout` still open. How many checkouts a visitor or seller **started** is counted in Redis, in no row.

**`paymentProblem`** is `mismatch` when a paid amount isn't the order's (SM/orders.service.ts:2440). `completeCheckout` leaves there before a payment row is made or `markPaid` runs, so the field has a write of its own, and event and trail are keyed by **Stripe's payment intent**, not by a payment id of ours. `expireOrder` leaves an order with this field alone. The buyer's order view answers it, by link too (C27). Staff's list reads the trail's `order.payment_mismatch` rows, so it needs no index. On that view `dispute.inquiry` comes from the open dispute's row (4.7); the order's copy `dispute` gains `inquiry: boolean` for lists.

**Indexes on orders.** 17 today plus `_id`. This plan adds eleven, 28 in all, of 64 allowed:

| Index | Phase | For |
|---|---|---|
| `{ sellerId: 1, paidAt: -1 }`, partial `paidAt: { $type: 'date' }`, name `order_seller_paid` | 1 | last payment, open items, totals, large sellers |
| `{ updatedAt: 1, _id: 1 }`, name `order_updated` | 1 | C25's `updatedSince`, read hourly by C51. No index on `updatedAt` today (MP/orders.model.ts:838-871) |
| `{ 'buyer.type': 1, 'buyer.id': 1, paidAt: -1 }`, partial `paidAt: { $type: 'date' }`, name `order_buyer_paid` | 2 | C8: purchases without unpaid checkouts. Free orders have `paidAt` too (`markPaid`, SM/orders.service.ts:2185-2197) |
| `{ sellerId: 1, createdAt: -1 }`, name `order_seller_created` | 1 | lists by seller, not by workspace; every lookup by seller alone; open holds of the last 35 minutes (C38). No index starts with `sellerId` today |
| `{ sellerId: 1, orderNumber: 1 }`, name `order_seller_number` | 1 | the seller's and staff's search by number |
| `{ sellerId: 1, 'buyer.email': 1 }`, name `order_seller_email` | 1 | the search by a whole email, lower case |
| `{ 'lateNotices.answerBy': 1 }`, sparse, name `order_late_answer` | 1, before goods | the hourly pass, `late` |
| `{ buyerErasedAt: 1 }`, sparse, name `order_buyer_erased` | 1 | the hourly pass, `erase_contact` |
| `{ 'contactChange.askedAt': 1 }` and `{ 'contactFix.backUntil': 1 }`, both sparse, names `order_contact_change`, `order_contact_back` | 3 | the hourly pass, `contact_change`. Few rows: both fields are taken away when done |
| `{ 'buyerPlace.country': 1, 'buyerPlace.region': 1, paidAt: 1 }`, partial `paidAt: { $type: 'date' }`, name `order_place_paid` | 6 | tax reports |

**A partial index is used only when the query says its filter.** For a filter `{ $type: 'date' }` MongoDB accepts only a query with the same `$type` (`isSubsetOf` in its `expression_algo.cpp` knows comparisons, `$exists` and `$in`, else answers no; BuildBase already writes it so, S/controller/marketplace/sellers.controller.ts:28). So each query on `order_seller_paid`, `order_buyer_paid` and `order_place_paid` also says `paidAt: { $type: 'date' }`, and indexes made to look something up are plain. Each new query has a test that reads `explain` on a real MongoDB and finds no COLLSCAN. READ, not run: there is no MongoDB on this machine.

**Search** (`q` of `WS/sales`): 8 characters of `[0-9A-F]` = `orderNumber`; with an `@` = the whole lower case `buyer.email`; anything else = the start of a name over the last 5,000 paid orders, and the answer says `capped: true`. The end of an ObjectId can't be looked up in MongoDB, so the number is stored.

When next touching this file, turn the "sparse" indexes on `cartId` and `checkoutSessionId` into partial ones on `{ $type: 'string' }`: both fields default to `null`, so sparse saves nothing (MP/orders.model.ts:765, :793).

### 4.7 BuildBase `marketplace_disputes` (phase 1)

Today an order holds one dispute, and a second one with another id takes its place, evidence dates and all (SM/refunds.service.ts:2216-2258). An order paid in parts can have two. And one dispute can be on several orders: a BuildBase cart pays them with one charge, and `recordDispute` writes each (SM/refunds.service.ts:2150-2187). So a row is one dispute **on one order** (M68).

```ts
export interface IMarketplaceDispute extends Document {
  organization: string | Schema.Types.ObjectId;
  stripeDisputeId: string;
  orderId: string;
  paymentId: string | null;
  sellerId: string;
  stripeAccount: string | null;
  chargeId: string | null;
  amount: number;                            // this order's share
  chargeAmount: number;                      // the whole dispute
  currency: string; networkFee: number | null;
  /** The bank only asks (Stripe's warning_* states): no money taken, a refund is allowed, nothing is held. */
  inquiry: boolean;
  reason: string; state: string;            // Stripe's own words, open (M37)
  outcome: string | null;                    // won, lost
  openedAt: Date; evidenceDueBy: Date | null; closedAt: Date | null;
  evidence: { draftAt: Date | null; submittedAt: Date | null; submissionCount: number };
  /** After a loss, once each. own: Levuche's fee (M24). share: what was set aside for a fan, given
   *  back whatever M24 says. Less what a refund's returnedByLine already gave. */
  feeReturn: { state: string;                // pending, done, failed
    own: number; share: number;              // one refund of the sum at Stripe
    stripeId: string | null; at: Date } | null;
  history: { at: Date; state: string; by: string }[];      // last 50
  rev: number;
}

const schema = new Schema<IMarketplaceDispute>({
  organization: { type: Schema.Types.ObjectId, required: true, set: orgField },
  stripeDisputeId: { type: String, required: true },
  orderId: { type: String, required: true },
  paymentId: { type: String, default: null },
  sellerId: { type: String, required: true },
  stripeAccount: { type: String, default: null },
  chargeId: { type: String, default: null },
  amount: { type: Number, required: true },
  chargeAmount: { type: Number, required: true },
  currency: { type: String, required: true },
  networkFee: { type: Number, default: null },
  inquiry: { type: Boolean, default: false },
  reason: { type: String, required: true },
  state: { type: String, required: true },
  outcome: { type: String, default: null },
  openedAt: { type: Date, required: true },
  evidenceDueBy: { type: Date, default: null },
  closedAt: { type: Date, default: null },
  evidence: { type: Schema.Types.Mixed,
    default: () => ({ draftAt: null, submittedAt: null, submissionCount: 0 }) },
  feeReturn: { type: Schema.Types.Mixed, default: null },
  history: { type: [Schema.Types.Mixed], default: [] },
  rev: { type: Number, default: 1 },
}, { timestamps: true, minimize: false });

export const DISPUTE_INDEX = { STRIPE_UNIQUE: 'dispute_stripe_unique' } as const;
schema.index({ stripeDisputeId: 1, orderId: 1 }, { unique: true, name: DISPUTE_INDEX.STRIPE_UNIQUE });
schema.index({ stripeDisputeId: 1, orderId: 1, deleted: 1 });
schema.index({ orderId: 1, openedAt: -1 });
schema.index({ sellerId: 1, closedAt: 1, evidenceDueBy: 1 });
schema.index({ closedAt: 1, evidenceDueBy: 1 });     // reminders over all sellers
schema.index({ 'feeReturn.state': 1 });              // the hourly pass
```

- `recordDisputeOn` upserts this row first, then writes the order's copy as today. A row with an `outcome` never opens again, whatever arrives late: the filter holds `outcome: null` for any state that isn't a close. The copy on the order keeps its old name, `dispute.status`. **The row decides**: when the upsert changed nothing, stop (with `outcome: null` in the filter a late word on a closed row tries to insert, and Mongo answers with a duplicate key: error 11000 here means "nothing changed", not a fault), or a late `updated` of a closed dispute would open the copy again. The copy is the open dispute whose answer is due soonest, else the last closed. It gains `inquiry`.
- Test: a cart of two orders, one dispute: two rows, both copies written.
- `evidence` keeps dates, not the texts. The seller answers at Stripe (M10); the facts to copy are read fresh from the order. The app owner's own evidence form keeps its place.
- `feeReturn`: claim with filter `feeReturn: null`, then one refund of `own` + `share` at Stripe with key `appfee:<orderId>:<stripeDisputeId>` (30-api C3.5).
- `order.dispute` stays for good as "the latest one", because apps and webhooks read it. Reminders read the new collection.

### 4.8 BuildBase `marketplace_events`: the trail (phase 1)

The security log deletes itself after 730 days (os/packages/shared/src/constants/retention.ts, `ORG_AUDIT`), so it can't be the money and legal trail.

```ts
const schema = new Schema({
  organization: { type: Schema.Types.ObjectId, required: true, set: orgField },
  at: { type: Date, required: true },
  type: { type: String, required: true },
  actor: {
    type: { type: String, required: true },   // buyer, guest, seller, fan, staff, app_server, stripe, system, agent
    id: { type: String, default: null },      // user id only. For a guest: null, never the email
    clientId: { type: String, default: null },
  },
  sellerId: { type: String, default: null },
  orderId: { type: String, default: null },
  requestId: { type: String, default: null },
  targetId: { type: String, default: null },
  change: { type: Schema.Types.Mixed, default: null },   // 2 KB: ids, listed words, amounts
  key: { type: String, required: true },
}, { timestamps: false, minimize: false });

schema.index({ key: 1 }, { unique: true, name: 'commerce_event_key_unique' });
schema.index({ key: 1, deleted: 1 });
schema.index({ orderId: 1, at: 1 });       // plain: a partial one wouldn't serve { orderId: X }
schema.index({ sellerId: 1, at: -1 });
schema.index({ type: 1, at: -1 });
```

| `type` | `key` | `change` |
|---|---|---|
| `order.paid`, `order.free` | `<type>:<orderId>` | total, currency |
| `refund.made`, `refund.settled`, `refund.failed`, `refund.settled_outside` | `<type>:<refundId, or the id of the row in settledOutside>` | amount, goods, shipping, tax, currency, requestId |
| `dispute.opened`, `dispute.answered`, `dispute.closed`, `dispute.fee_returned` | `<type>:<stripeDisputeId>:<orderId>` | amount, inquiry, outcome; own and share |
| `order.payment_mismatch` | `<type>:<Stripe's payment intent>` | paid, asked, currency |
| `seller.paused`, `seller.resumed`, `seller.name_decided`, `seller.room_changed`, `seller.inform_changed` | `<type>:<sellerId>:<at>` | `staffRef`, yes or no, the numbers |
| `seller.details_changed`, `payee.details_changed` | `<type>:<sellerId or payeeId>:<at>` | which fields, never what they say |
| `message.hidden`, `message.shown` | `<type>:<messageId>:<at>` | `staffRef` |
| `order.promise_moved`, `order.late_answered` | `<type>:<orderId>:<date>` | old and new date; wait, cancel, or no answer |
| `order.link_given` | `<type>:<orderId>:<user id>:<YYYY-MM-DD>` | none. One row a day for each person and order when the buyer site hands out a key (C41, by `GET ME/orders/{id}`), so after a theft we can say which orders were opened |
| `shipment.undone`, `shipment.tracking_changed`, `shipment.sent_again` | `<type>:<shipmentId>:<at>` | none; for the last the parcel it replaces |
| `fraud_warning.left` | `<type>:<orderId>` | none |
| `customer.blocked`, `customer.unblocked` | `<type>:<uuid>` | customer id |
| `affiliate.let_back` | `<type>:<affiliateId>:<at>` | program id |
| `seller.closing`, `seller.close_undone`, `seller.closed` | `<type>:<sellerId>:<requestedAt>` | reason, open counts |
| `order.link_replaced`, `order.contact_fixed`, `order.contact_put_back` | `<type>:<orderId>:<version>` | reason |
| `request.<state>` | `request:<requestId>:<rev>` | from, to |
| `owner.changed` | `owner.changed:<changeId>` | workspace, both user ids |
| `payee.changed`, `payee.confirmed` | `<type>:<payeeId>:<rev>` | method only |
| `buyer.erased` | `buyer.erased:<run id>:<part>` | count of orders in this part. One event a part, each with its own id |
| `seller.bank_changed` | `<type>:<sellerId>:<at>` | none |
| `dispute.updated` | `<type>:<stripeDisputeId>:<orderId>:<state>` | the state |
| `shipment.sent` | `<type>:<shipmentId>` | none |
| `export.buyers`, `staff.viewed_order`, `staff.searched_orders` | `<type>:<uuid>` | count, or the reason picked from a list, the staff member's `staffRef` and what was shown. This row is the whole log of staff looking (M43): no `staff_looks` table |
| `sale.refused_own_team` | `<type>:<orderId or uuid>` | item id |

One helper `appendCommerceEvent()`. **Order: the main write, the event to apps, then this row** (for `staff.viewed_order` and `staff.searched_orders` **before** the read, and a failure there stops it, 30-api C28). So a missing row also means "the event may not have gone": the hourly pass sends the event of any change of the last 3 days that has no row here, with an event id made from `key`, so a repeat has the same id, then writes the row. Which rows it compares: orders by `paidAt` and `refunds.createdAt`; `marketplace_disputes`, `marketplace_shipments`, `marketplace_sellers`, `marketplace_payees`, `marketplace_erasures` and, from phase 3, `marketplace_requests` by `updatedAt`, each through the `type` it would have written (30-api 6.2, column "trail"). There is no `sentAt` here and no table of events to send. A failure is logged and never stops the action (data-integrity rule 12). A nightly pass compares yesterday's paid orders, refunds and disputes with events and writes what is missing: the unique key makes that safe. The controller exposes `append` and reads only; a test fails if another write method appears. No soft delete, no expiry.

### 4.9 BuildBase `marketplace_notices` (phase 1), and who wants what

```ts
const schema = new Schema({
  organization: { type: Schema.Types.ObjectId, required: true, set: orgField },
  key: { type: String, required: true },        // 50-messages section 3: sale:<orderId>:<userId>
  event: { type: String, required: true },      // C6 and C7 ids, open
  sellerId: { type: String, default: null },
  orderId: { type: String, default: null },
  to: { type: { type: String, required: true }, // user, guest
        id: { type: String, default: null } },  // user id; null for a guest
  state: { type: String, required: true },      // claimed, sent, held, skipped, failed
  tries: { type: Number, default: 1 },
  claimedAt: { type: Date, required: true },
  sentAt: { type: Date, default: null },
  expiresAt: { type: Date, required: true },    // createdAt + 400 days
}, { timestamps: true });

schema.index({ key: 1 }, { unique: true, name: 'commerce_notice_key_unique' });
schema.index({ key: 1, deleted: 1 });
schema.index({ sellerId: 1, event: 1, claimedAt: -1 });    // "over 30 in an hour, send one sum"
schema.index({ state: 1, claimedAt: 1 });                  // retry
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
```

Insert `claimed`, send, then `sent`. A duplicate key means someone else has it. A claim older than 10 minutes without `sentAt` is taken again by a conditional write on `tries`, at most 5. `held` rows are the ones waiting for the hourly or daily sum. No opens or clicks are kept.

Choices of a member: `workspaces_users.notificationPreferences`, which exists (S/model/workspace/users.model.ts), keyed by event id: `{ 'selling:sale': { email: true, digest: 'each' } }`. `digest`: `each`, `daily`. Off is `email: false`. Locked events ignore it.

### 4.10 BuildBase `auths_settings` and sessions: a client's reach (phase 2, M5, M6)

```ts
// S/model/auth/settings.model.ts
access: { type: String, default: undefined },        // absent = 'full'; 'buyer'
// S/model/auth/sessions.model.ts, and the Redis session object
access: { type: String, default: undefined },
agentClient: { type: Boolean, default: undefined },   // phase 1, C59, M75
```

- `agentClient: true` is set where a session is made for an agent a creator approved (`createSession` in S/routes/v1/auth/oauth2/utils.ts:717-727, when the client's `clientKind` is an agent). The gate reads it from Redis and sets `tokenData.agentClient`, a word of its own beside today's `agent`. With the setting `personOnlyMoney` (4.18) the lines marked A of 30-api 9.2 refuse such a session.
- `access`: copied from the client to the session when the session is made, never changed on a living session. Redis is the real store; `auths_sessions` is its mirror and gets the same value, so a session rebuilt after a Redis loss keeps it.
- The gate reads the session, not the client. Absent = `full`, so today's sessions go on. `buyer` = the list in C9. **Any other word = refused everything** (R6).
- `access` can be set only while a client has no session, or when it is made. The buyer client gets it on its first day.
- No index. Nothing looks sessions up by it.
- The cookie `__Host-levuche_account` holds the sealed session id. Its format, keys and rotation: 40-infra. Nothing of it is saved in a database.

### 4.11 BuildBase `marketplace_payees`: one PayPal address per person (phase 2, M14)

```ts
const schema = new Schema({
  organization: { type: Schema.Types.ObjectId, required: true, set: orgField },
  userId: { type: String, required: true },
  method: { type: String, default: 'paypal' },          // open; only paypal is offered
  paypalEmail: { type: String, default: null },         // lower case; PayPal needs it in clear
  destinationHash: { type: String, default: null },     // keyed hash: two people, one address
  pending: { type: Schema.Types.Mixed, default: null }, // { paypalEmail, tokenHash, sentTo, requestedAt, expiresAt }
  confirmedAt: { type: Date, default: null },
  changedAt: { type: Date, default: null },
  holdUntil: { type: Date, default: null },             // the 72 hour wait
  problem: { type: String, default: null },             // PayPal's last refusal, a listed word. Emptied by "Try again" and by a new address
  state: { type: String, default: 'needs_details' },    // needs_details, ok, blocked
  // The way back: { fromSealed: the address before, encrypted, or null; stopHash; until }, 72 hours
  lastChange: { type: Schema.Types.Mixed, default: null },
  // C56, M77. Asked before the first live payout. Never a tax number.
  country: { type: String, default: null },             // alpha-2
  region: { type: String, default: null },
  legalName: { type: String, default: null },
  isBusiness: { type: Boolean, default: null },
  // { kind: none, w9, w8ben, w8bene; state: missing, asked, on_file, expired; at; ref } ref = the form provider's id
  taxForm: { type: Schema.Types.Mixed, default: null },
  lastActiveAt: { type: Date, default: null },          // signed in to Earnings, confirmed, or was paid
  rev: { type: Number, default: 1 },
}, { timestamps: true });

schema.index({ userId: 1 }, { unique: true, name: 'payee_user_unique' });
schema.index({ userId: 1, deleted: 1 });
schema.index({ destinationHash: 1 });    // plain, or { destinationHash: X } couldn't use it
schema.index({ lastActiveAt: 1 });       // yearly: money nobody claims
```

- **Tax details.** With the setting `payeeDetails` on, the payout job skips a person without `country` and `legalName`, with `why: 'country'` or `'tax_form'`. The number of a tax form stays with the provider or PayPal (chosen with O3 b); we keep which form, its state and the provider's reference. What a person got in a year, by seller and currency, is a sum over `marketplace_affiliate_payouts` with `paidAt`, on the new plain index `{ payeeId: 1, paidAt: 1 }`: exported, not stored. The same fields serve Levuche's own program.
- **The wait** (`holdUntil`) is set at **every** confirm, the first address too. For those 72 hours `lastChange` holds the way back; its stop link works signed out and names the payee beside the token.
- **What fans are owed in total** (M78) is worked out each day from commissions by BuildBase's own job (C56) and compared with the money kept for them; the figure is not stored, L-09 goes when it is short. `GET SRV/affiliates/owed` answers the same sums. What is kept for them is asked of PayPal; only when PayPal doesn't tell, the owner types it (`fansMoney`, 4.18).

- `marketplace_affiliates.payeeId: String`, absent = use the row's own details. `marketplace_affiliate_payouts` gains `payeeId: String` and `destinationChangedAt: Date`, copied when the batch is made, so a payout shows where it went and how old that address was. `recipient` stays the address it was sent to.
- `marketplace_affiliates` also gains, in phase 2 (30-api C15, C35): `earnedEmails: Boolean`, absent = true; `statusFrom: String` and `statusChangedAt: Date`, written in the same update as every change of `status`, so "said no" (`banned` from `pending`) can be told from "removed" and listed for 30 days. Its `status` keeps its closed list. Also `pausedFor: String` (`seller`, `terms`; absent = seller): agreeing to the new terms starts only a link paused for `terms`. And for a deletion (M89): `minimumWaivedAt: Date`, the payout job then ignores the program's least amount for this row; `forfeitedAt: Date` when the person gave held money up, whose commissions become `void`.
- **Ended programs pay everything** (M99). `marketplace_affiliate_programs` gains, in **phase 1** with C2: `endedBy: String` (`wind_down`, `seller`; absent = only paused) and `endedAt: Date`, written in the update that sets `active: false` for good. The payout job then uses 0 as the program's least amount, from `endedAt` on, or for a close that can still be undone from `reversibleUntil` on (`least` in SM/affiliates.service.ts:4925 to :4947, which does so today only for a deleted program or a banned fan). An undo takes both fields away. A program its owner only paused keeps its least amount.
- `payoutMethod` on affiliates has a closed `enum` (MP/affiliates.model.ts). `paypal` is in it, so nothing changes there.
- Changing the address: recent sign-in, link to the new address, wait, event. A batch with `sendingAt` set is never touched.
- One payout batch per program and currency, as today. Never put two sellers' money in one batch. Minimum and hold stay per program (M15).
- A person who holds several rows with **different** confirmed addresses gets no payee until they choose. Nothing is guessed. C14's `different` is read from those rows, `usedBy` from the rows with this `payeeId`; neither is stored.

### 4.12 BuildBase `marketplace_requests` (phase 3, M12, M13)

State, clock and timeline are one document, because without transactions a second document could disagree. **Words and files are not here.** They are messages in the order's thread, so there is one place to read, erase and scan them. An event points at its message.

```ts
export interface IMarketplaceRequest extends Document {
  organization: string | Schema.Types.ObjectId;
  orderId: string;
  sellerId: string;
  sellerSubject: { type: string; id: string };
  buyer: { type: string; id: string };          // no name, no email: read the order
  kind: string;                                 // problem, refund, return, cancel. Open
  lineKeys: string[];                           // every line when the whole order is meant
  liveKeys?: string[];                          // = lineKeys while live, UNSET when ended
  state: string;                                // open, waiting_buyer, accepted, declined, escalated,
                                                // resolved, withdrawn, on_hold. Same name in the API (M37)
  outcome: string | null;                       // refunded, returned, return_not_sent, cancelled, moved,
                                                // redelivered, sent_again, answered, declined, no_reply,
                                                // dispute_lost; decided by staff: agreed_buyer,
                                                // agreed_seller, settled. Open
  trouble: string | null;                       // refund_failed, not_done (another step was refused), while accepted
  reason: string;                               // open list, first words in the windows table below
  asked: { amount: number | null; currency: string; moveTo: Date | null;
           quantities: Record<string, number> | null;   // a return: line key, how many
           arrivedOn: string | null } | null;           // YYYY-MM-DD the buyer named
  outsidePolicy: boolean; mustRefund: boolean;  // as worked out when it was made
  openedVia: string;                            // order_link, store, buyer_site, seller, staff, system
  policyAtPurchase: { versionId: string | null; hash: string | null; days: number | null } | null;
  clock: {
    startedAt: Date;
    answerBy: Date | null;                      // null while it stands still
    leftMs: number | null;                      // what was left when it stopped
    escalatableAt: Date;
    silentAt: Date | null;                      // waiting_buyer: closes by itself then
    doBy: Date | null;                          // accepted: the step must be done by then
    reminded: string[];                         // day3, day6, do1, do2, do3, send_back
  };
  heldFrom: string | null;                      // the state before on_hold
  escalatedWhy: string | null;                  // buyer, not_done, seller_closed: RequestView.why
  /** Levuche asked someone; one question at a time, a new one takes its place. The answer is a message, seen by staff and that side. */
  staffAsk: { id: string; to: string;           // seller, buyer
    at: Date; answerBy: Date | null; answeredAt: Date | null } | null;
  /** The one call behind a yes (M69). Written before anything moves. */
  act: { do: string;                            // refund, cancel, move, return, redeliver
    amount: number | null;                      // 0 allowed for cancel
    lines: { lineKey: string; amount: number }[] | null;   // refund: as the seller picked them, or as split (C10)
    parts: { paymentId: string | null; amount: number; refundId: string; state: string }[];   // refundId: request-<id>, or request-<id>-<payment id>
    try: number;                                // how often "Try again" was pressed
    state: string;                              // doing, done, failed
    by: { type: string; id: string | null }; at: Date } | null;
  undoUntil: Date | null;                       // withdrawn: 7 days for "I didn't do this"
  reopened: number;                             // at most 1
  returnId: string | null; refundIds: string[]; bookingId: string | null;
  subscriptionId: string | null; disputeId: string | null; threadId: string | null;
  events: { id: string; at: Date; type: string; by: { type: string; id: string | null };
            from: string | null; to: string | null; messageId: string | null;
            amount: number | null }[];          // last 200
  escalatedAt: Date | null; closedAt: Date | null; reopenUntil: Date | null;
  rev: number;
}

export const REQUEST_INDEX = { LIVE_LINE_UNIQUE: 'request_live_line_unique' } as const;
schema.index({ orderId: 1, liveKeys: 1 }, {
  unique: true, name: REQUEST_INDEX.LIVE_LINE_UNIQUE,
  partialFilterExpression: { liveKeys: { $type: 'string' }, deleted: false },
});
schema.index({ orderId: 1, deleted: 1 });
schema.index({ sellerId: 1, state: 1, 'clock.answerBy': 1 });
schema.index({ sellerId: 1, createdAt: -1, _id: -1 });
schema.index({ 'buyer.type': 1, 'buyer.id': 1, createdAt: -1 });
schema.index({ closedAt: 1, 'clock.answerBy': 1 });          // the hourly pass
schema.index({ state: 1, escalatedAt: 1 });                  // staff: escalated, oldest first
```

In the Mongoose schema `liveKeys` is `{ type: [String], default: undefined }`, as `liveLineKeys` is on returns (MP/returns.model.ts:71), or an empty list would be saved. `state`, `kind`, `outcome`, `reason` are plain `String`. Everything else as typed above, `events` and `clock` as `Mixed`.

**States.** Drawn in 12-flows, "Requests in general". Here is what each step writes. Live = `liveKeys` set. One live request per bought line: a second ask meets the unique index and becomes a message and an event on the first, and doesn't restart its clock. One exception: a request in `declined` doesn't hold the line against an ask with **another** `reason`. It ends as `resolved`, `declined` in the same call, then the new one is made, with its own clock. Without this, someone turned down for "changed my mind" couldn't report that the parcel came damaged.

| From | By | To | `liveKeys` | Clock |
|---|---|---|---|---|
| none | buyer asks | `open` | set | `answerBy` = `escalatableAt` = now + 7 days |
| `open` | seller asks something | `waiting_buyer` | set | `leftMs` = what was left, `answerBy` = null, `silentAt` = now + 14 days |
| `waiting_buyer` | buyer replies | `open` | set | `answerBy` = `escalatableAt` = now + the larger of `leftMs` and 2 days |
| `waiting_buyer` | `silentAt` passed | `resolved`, `no_reply` | unset | `reopenUntil` = now + 30 days |
| `open`, `waiting_buyer`, `escalated` | seller accepts | `accepted`, with `act` | set | `doBy` = now + 3 days. Kind return: the return's `sendBy` (14 days on, later if the seller said so), then 7 days from delivery to refund |
| `accepted` | all parts of `act` settled (`settledAt` of each refund), or the move, cancel, return or new file is done with this `requestId` | `resolved` | unset | |
| `accepted` | a refund is refused or fails | `accepted`, `trouble: 'refund_failed'`, `act.state: 'failed'` | set | `doBy` goes on. "Try again" is the same call: it reads `act`, not the body, and goes on under the same `refundId`s. `refundOrder` answers one already made, gives a refused one the next attempt's id (SM/refund-attempts.ts:29, :61), and looks up at Stripe one whose answer was lost. So no press pays twice, and a refusal never blocks the next |
| `accepted`, kind return, parcel delivered | seller turns the refund down: empty or damaged by the buyer, with words | `declined` | set | `escalatableAt` = now. The return stays `delivered` |
| `accepted` | `doBy` passed: a reminder a day, 3 times, then | `escalated` | set | |
| `accepted`, kind return | 3 days before `sendBy` | same | set | `reminded` gets `send_back` (B-29) |
| `accepted`, kind return | not sent back by `sendBy` | `resolved`, `return_not_sent` | unset | the return row stays `approved` with `lapsedAt`, its `liveLineKeys` unset |
| `open`, `waiting_buyer` | seller declines, with a reason | `declined` | set | `escalatableAt` = now, `reopenUntil` = now + 30 days |
| `declined`, or `resolved` with `no_reply` | buyer writes back before `reopenUntil`, `reopened` = 0 | `open`, `reopened` = 1 | set again; a duplicate key means a newer request holds the line: 409 | as a new ask |
| `declined` | `reopenUntil` passed | `resolved`, `declined` | unset | |
| `declined`, or `open` past `escalatableAt` | buyer writes to Levuche | `escalated` | set | |
| `escalated` | Levuche asks the seller or the buyer | `escalated`, `staffAsk` | set | none for the request; `staffAsk.answerBy`. The buyer can still add words |
| `escalated` | Levuche decides | `resolved`, with `agreed_buyer`, `agreed_seller` or `settled` | unset | `agreed_buyer` only when a settled refund, a sent file or a new time carries this `requestId`, else 409: nobody reads "Levuche agreed" and gets nothing |
| none | the system, after a cancel whose refund failed | `open`, kind `refund`, `openedVia: 'system'` | set | as a new ask |
| none | buyer asks, the seller's close is final | `escalated` | set | none |
| none | the seller missed a call and the buyer didn't choose by `missed.chooseBy` | `open`, kind `refund`, reason `seller_no_show`, `mustRefund`, `openedVia: 'system'` | set | as a new ask |
| `open`, `waiting_buyer`; `accepted` only while `act.state` is `failed`; a return until it was sent | buyer takes it back | `withdrawn` | unset | `undoUntil` = now + 7 days |
| `withdrawn` | "I didn't do this" in B-22, before `undoUntil` | `open` | set again, 409 as above | runs on with what was left, at least 2 days. Doesn't count in `reopened` |
| any live | bank dispute opens **with money taken** (`inquiry: false`) | `on_hold`, `heldFrom` = old state | set | every clock stops |
| any live | the bank only asks (`inquiry: true`) | no change (M68) | set | runs on. The seller can refund, which usually ends the question |
| `on_hold` | dispute won or withdrawn | `heldFrom` | set | runs on with what was left, at least 2 days |
| `on_hold` | dispute lost | `resolved`, `dispute_lost` | unset | |
| any live | those lines refunded in full another way | `resolved`, `refunded` | unset | |
| `resolved`, `refunded` | that refund fails days later | `accepted`, `trouble: 'refund_failed'` | set again; a duplicate key means a newer request holds the line: this one stays resolved | `doBy` = now + 3 days |

**Reasons**, one list (M38), checked in the service: `not_received`, `not_working`, `not_as_described`, `damaged`, `wrong_item`, `by_mistake`, `changed_mind`, `cannot_attend`, `seller_no_show`, `charged_wrong`, `other`.

**Windows to ask** (M13, K-15). Kept as settings (4.18), checked on the server when the request is made. They are the seller's promise through us, never the end of the buyer's rights: the screens say that the law may give more. After its window a buyer can still write in the thread: a message, no request, no clock. A clock never moves money. The one exception is no request: a late parcel nobody answered for (M57, `lateNotices`), because the law asks for it.

| Kind | `reason` | Window |
|---|---|---|
| problem | `not_working`, `not_as_described`, `charged_wrong`, `other` | 14 days from `paidAt`; goods from `deliveredAt`; custom work from delivery; **calls and tickets from the end of the booking or event; a membership from each payment** |
| problem | `damaged`, `wrong_item` | 14 days from `deliveredAt`. No delivery date known: from the day the buyer says, at most 44 days after `shippedAt` |
| problem | `not_received` (a parcel) | from `lines[].arriveBy` until 30 days after it (the seller's terms draft counts from the latest arrival date given). Never sent: from `shipBy`, no end |
| problem | `not_received` (custom work that is late) | from the due day until 14 days after delivery |
| problem | `seller_no_show` | 14 days from the booking's end |
| refund | `by_mistake`, `changed_mind`, `not_as_described`, `other`; tips: only `by_mistake` | the later of 14 days after payment or delivery, and the days sold with the line (`lines[].refundPolicy`) |
| return | `by_mistake`, `changed_mind`, `damaged`, `wrong_item`, `not_as_described`, `other` | the return days sold with the line (`lines[].returnPolicy.days`, 4.6; absent on an old order: the seller's setting of today), from `deliveredAt`; `damaged`, `wrong_item`, `not_as_described`: 14 days even when the seller takes no returns |
| cancel | `cannot_attend`, `changed_mind`, `other` | before the start; before it is sent or delivered |

**Write orders**
- **A return the buyer never asked for** (a `problem` the seller answers with "send it back", C10): the return row is made first, by the system, found by `requestId` so a second press finds it, with the lines and quantities of the request (all units when none), without the window and without a delivery on record; then `returnId`, then it is approved.
- Opening: 1 thread (exists or made), 2 message, 3 request with the unique key, 4 for kind return: the return row, 5 `returnId`. Stopped after 2 leaves a message the seller still reads, with no clock. The hourly pass closes a return request with no `returnId` after an hour.
- A return keeps the parcel's state in `marketplace_returns`, which gains `requestId: String`, `sendBy: Date` (set by accept, 30-api C10), `sentAt: Date`, `buyerTracking: { number, carrier }`, `lapsedAt: Date`. The address to send to and the label file exist already as the approve call's `to` and the row's `labelFileId` (`ajvReturnApprove`, SM/shipping-schemas.ts:377): no second name for them. `returnCounts` leaves rows with `lapsedAt` out, so the lines can be asked for again; "It's here" still works from `approved`. `labelPaidBy` may change only from `buyer` to `seller`, and is always `seller` for `damaged`, `wrong_item`, `not_as_described` (422 `SELLER_PAYS_RETURN`). The days to send and to refund are the request's `clock.doBy`. Its own `status` keeps its name. The request keeps the talk and the clock.
- A yes (M69): 1 state `accepted` with `act`, 2 the refund, cancel, move or file through BuildBase's own services under the fixed ids of `act.parts`, 3 when it has settled, `resolved`. Stopped after 1 or 2, the hourly pass goes on with the same ids. An order paid in parts has one refund a payment, newest first, each with `paymentId`; the buyer gets one email for the set.
- Refund: the refund is written on the order first, with `requestId`, then the request moves to `resolved`. The refund is the truth about money.
- **On `messages`** (exists; phase 3): `audience: String`, absent = both sides, `team` = the seller's team, `staff` = Levuche's notes, its question to the seller and the seller's private answer, `buyer_staff` = Levuche's question to the buyer and the buyer's answer, which the seller never sees (C10); `hiddenAt: Date`, `hiddenBy: String` (a staff member's id), `hiddenReason: String`. Every read filters on `audience` in one function, `messagesFor(reader)`; a test asks as a buyer and finds no `team` and no `staff`, and as a seller no `buyer_staff`. Notes never raise the buyer's unread count.
- Each change: filter `{ _id, state: <old>, rev: <read> }`. No match = 409.

### 4.13 BuildBase: moving a guest's rows, `rekeyBuyer`, `marketplace_buyer_moves` (phase 3, before requests)

Today joining a guest to an account moves orders, grants, gifts, seats, bookings and memberships (SM/orders.service.ts:3034-3072). It leaves threads, messages, returns, reviews and coupon uses, and `rekeyBuyer` moves those too, so everything of the buyer stays theirs.

`rekeyBuyer(orgId, from, to, reason, { orderId? })` replaces the separate calls. `from` and `to` are a guest or a person: joining two accounts of one person isn't offered (M47), but nothing here may stand in its way. With `orderId` rows 1 to 7 touch only what hangs on that order. It serves guest sign-in, a corrected address, a new proven email and erasure.

| # | Collection | Fields | Care |
|---|---|---|---|
| 1 | `message_threads` | `participants[]` where role buyer, `lastAuthor` | keep `lastReadAt`; array filter |
| 2 | `messages` | `author` | |
| 3 | `marketplace_returns`, `_reviews`, `_offers`, `_offer_requests`, `_requests` | `buyer` | |
| 4 | `marketplace_requests` | `events[].by.id` | array filter |
| 5 | `marketplace_coupon_redemptions` | `buyerType`, `buyerId`, `useKey`, `heldKey` | on a duplicate key write `<user key>#merged:<row id>`, so both uses count |
| 6 | `marketplace_grants` | `holder`, `payerId` | gifts and seats as today |
| 7 | `marketplace_bookings`, `_subscriptions` | `buyer`, `itemCredit.by.id` | |
| 8 | `marketplace_customers` | `buyer` | **without `orderId`**: merge totals into the row that stays, set `mergedInto`. **With `orderId`** (a corrected address, C13): both buyers are recounted whole, nothing is merged, `mergedInto` isn't written; the old row goes only when it has no order left. A block (C29) stays with whom it was set on. Test: six orders, one corrected, then put back: both rows as before |
| 9 | `marketplace_orders` | `buyer`, `refunds[].by.id` | **last**, through `withOrderRevision`. Until then a new run still finds the guest |

```ts
// marketplace_buyer_moves, no expiry
{ organization, fromType, fromHash /* keyed hash of the email */, toType, toId,
  reason /* signed_in, email_fixed, email_added, erased, catch_up */,
  orderId: String | null, by: { type, id }, counts: Mixed,
  startedAt, finishedAt: Date | null, error: String | null }
schema.index({ fromHash: 1, toId: 1, reason: 1, orderId: 1 },
  { unique: true, name: 'buyer_move_unique' });
schema.index({ fromHash: 1, toId: 1, reason: 1, orderId: 1, deleted: 1 });
schema.index({ finishedAt: 1, startedAt: 1 });
```

Gift links and seats of other people keep version 0 of the order link: a buyer who replaces their own link doesn't take the gift away (4.17).

The row is made first, so a stopped run is found and finished. A later purchase with the same address runs again on the same row. The email change flow calls it for the **old** address before the swap, so guest orders follow the person. After an erasure the buyer id is the pseudonym BuildBase makes today, `erased-<24 hex>` (SM/erasure.service.ts, `forgetCommercePerson`).

### 4.14 BuildBase `marketplace_customers`: a seller's Buyers list (phase 3, M18)

```ts
{ organization, sellerId: String, buyer: { type: String, id: String },
  name: String|null, email: String|null, country: String|null,
  orders: Number /* paid */, freeOrders: Number, spent: [{ currency: String, amount: Number }],
  refunded: [{ currency: String, amount: Number }],
  spentMain: Number /* spent less refunded in the seller's own currency, for sorting only */,
  kinds: [String] /* download, call, service, physical, tip, free, subscription */,
  firstOrderAt: Date, lastOrderAt: Date, itemIds: [String] /* last 50 */,
  nameKey: String|null, emailKey: String|null /* the same in lower case, for search and sort */,
  mergedInto: String|null, erasedAt: Date|null, countedAt: Date }
schema.index({ sellerId: 1, 'buyer.type': 1, 'buyer.id': 1 },
  { unique: true, name: 'customer_seller_buyer_unique' });
schema.index({ sellerId: 1, 'buyer.type': 1, 'buyer.id': 1, deleted: 1 });
schema.index({ sellerId: 1, lastOrderAt: -1, _id: -1 });
schema.index({ sellerId: 1, spentMain: -1, _id: -1 });
schema.index({ sellerId: 1, orders: -1, _id: -1 });
schema.index({ sellerId: 1, nameKey: 1, _id: 1 });
schema.index({ sellerId: 1, emailKey: 1 });
schema.index({ 'buyer.type': 1, 'buyer.id': 1 });
```

- A copy. Orders own the facts. Recounted whole for one buyer after each order event (never `$inc`), and for yesterday's buyers each night.
- Its `_id`, shown as `cus_<id>`, differs for every seller. It is the only buyer id a seller's screen, export or webhook gets. With the setting `customers` on, a seller's order answer has `buyer.key` = this id and no `buyer.id`; with it off, both answers stay as today, for ever, because other apps read `buyer.id`. A paid order whose buyer has no row yet gets an empty one by an upsert when it is read; an unpaid order answers `key: null`.
- `spent` and `refunded` hold one entry per currency. Never add them.

### 4.15 BuildBase, phase 4: emails, owner change, members

**`users_emails`** (M17)

```ts
{ userId: ObjectId, email: String /* lower case */, state: String /* pending, verified, removed */,
  primary: Boolean, verifiedAt: Date|null, verifiedBy: String|null /* code, link, provider, migration */,
  undoHash: String|null, undoUntil: Date|null /* "This wasn't me", 72 hours, once (C16) */,
  addedAt: Date, removedAt: Date|null, removedReason: String|null, pendingUntil: Date /* only while pending */ }
schema.index({ email: 1 }, { unique: true, name: 'user_email_verified_unique',
  partialFilterExpression: { state: 'verified', deleted: false } });
schema.index({ email: 1, deleted: 1 });
schema.index({ userId: 1 }, { unique: true, name: 'user_email_primary_unique',
  partialFilterExpression: { primary: true, deleted: false } });
schema.index({ userId: 1, state: 1 });
schema.index({ pendingUntil: 1 }, { expireAfterSeconds: 0 });
```

At most 5 per person. `users.email` stays the main address for good, because apps read it. One function writes both. A guest account and an agent account can't hold a second address. An address that is verified on another account is refused at confirm. The undo link names the row beside the token (`/account/emails/undo?u=<row id>&token=`), so `undoHash` needs no index. Joining two accounts is not in this plan.

**`workspaces_owner_changes`** (C18)

```ts
{ workspaceId: String, fromUserId: String, toUserId: String|null, toEmailHash: String|null,
  toEmail: String|null /* shown to the owner while live, null once ended */,
  state: String /* offered, accepted, waiting_seller, done, declined, cancelled, expired */,
  live: Boolean /* true, UNSET when ended */, tokenHash: String, expiresAt: Date /* 7 days */,
  oldSellerId: String|null, newSellerId: String|null, keepSeller: Boolean,
  keepMe: String /* admin, leave */, steps: [{ name: String, at: Date }],
  offeredAt: Date, finishedAt: Date|null, rev: Number }
schema.index({ workspaceId: 1 }, { unique: true, name: 'owner_change_live_unique',
  partialFilterExpression: { live: true, deleted: false } });
schema.index({ workspaceId: 1, offeredAt: -1 });
schema.index({ tokenHash: 1 });
```

**Who owns a workspace** stays `workspaces.createdBy`. A finished change writes the new owner there and keeps the maker in `workspaces.originalCreatedBy: ObjectId`, set once. Research 04 C18 proposed a new `ownerId` beside it. That is refused (M42): the guards (S/middleWares/workspaceGuard.ts:967-971), the account deletion rules, the SDK (sdk/src/providers/workspace/provider.tsx:143-147) and Levuche (app/src/lib/sites.ts:156) all read `createdBy`, and any one of them left behind would keep the **old** owner's power alive.

Steps of a change, each marked in `steps`: 1 accept; 2 old seller starts winding down with reason `handover`, or stays with `keepSeller`; 3 new member row for the new owner; 4 `createdBy`; 5 old owner's role; 6 new seller row, the next generation with `startedFor` (4.5), when they start selling; 7 `site_sellers` gets the new row, `sites.seller_ref` and `selling_holder` the new seller and holder, a new Seller terms consent asked, every Put on sale press asked again. Stops and yeses stay with the old `seller_id` and are not copied (M25).

`sites.seller_ref` changes twice, each time by one conditional update that names the old value, together with `site_sellers` (4.1): at step 1 to NULL with `to_at` = now, so the new owner reads empty lists at once, and in step 7 to the new seller. For `moved_country`, `new_business` and `came_back` (M92) only 2, 6 and 7 run, started by our staff's yes; no person changes. Every read of buyers, orders, answers and tips goes by seller, never by site or workspace (M83).

**`workspaces_users`**: unique `{ workspace, user }` after duplicates are gone. Today there is none, on purpose (S/model/workspace/users.model.ts:47-56). Handover and the own-team rule lean on it.

### 4.16 BuildBase, phases 5 and 6

**`marketplace_tickets`** (phase 5)

```ts
{ grantId: String, orderId: String, itemId: String, sellerId: String, unit: Number,
  codeHash: String /* sha256 of the code in the QR */, state: String /* valid, used, void */,
  startsAt: Date, startLocal: String /* 2027-06-01T19:30 */, zone: String,
  checkedInAt: Date|null, checkedInBy: String|null, rev: Number }
unique { codeHash } + companion; unique { grantId, unit } + companion; { itemId, state }; { sellerId, startsAt }
```

Check-in: `{ codeHash, state: 'valid' }` to `used`. The second scan finds nothing and is told when the first was.

**Memberships** use `marketplace_subscriptions` as it is. **Courses** are items; only progress is stored (4.4).

`marketplace_bookings` gains in **phase 1** `lastMovedBy: String` (`buyer`, `seller`, `app_owner`, `app_server`; absent = never moved, or moved before this release), written in the update that moves it (M41, 30-api C36). No backfill: the old rows don't say who. In phase 3 its `attendance` may hold a third word, `seller_missed`; the field is a plain `String` already. Also in **phase 1**, new rows only, `startLocal: String` beside its UTC start and zone (MP/bookings.model.ts:220-223), so a change of clock rules can be repaired (30-api C36, nightly). Old rows get it when they are next moved. **A site has no time zone**, and none is added: a booking has its own zone, screens use the reader's, and a mail that goes "in the morning" goes at 07:00 UTC. In **phase 3** `missed: { at: Date, chooseBy: Date, remindedAt: Date|null, answer: String|null /* move, refund */, answeredAt: Date|null }` when the seller says they missed the call (C55): the buyer chooses, and no answer of the seller is needed. Sparse index `{ 'missed.chooseBy': 1 }` for the hourly pass.

**`marketplace_documents`** (phase 6): credit notes. The invoice stays on the order, where it is.

```ts
{ type: String /* credit_note, open */, issuerKey: String /* seller:<id> or app */, series: String, number: Number,
  shownNumber: String, orderId: String, refundId: String, invoiceNumber: String,
  issuedAt: Date, body: Mixed /* same shape as OrderInvoice, amounts negative */ }
unique { issuerKey, series, number } + companion; unique { type, orderId, refundId } + companion
```

The number is taken by inserting the row with the highest number plus 1 and trying again on a duplicate. So a crash leaves no hole. Never number again, never reuse.

**Yearly tax sums** (phase 6): a sum over orders on the index `order_place_paid`, with `taxRecord`, `buyerPlace` and the refunds' `goods`, `shipping`, `tax`. No table: a copy is made only if that query is ever too slow, and then recounted from orders.

### 4.17 The order link: key ring (phase 0), version (phase 1), M16

Today: a keyed hash of the order, always 43 characters. **The old key below is saved first, before anything else in this plan, so every link ever sent keeps working (M55).**

| Part | Rule |
|---|---|
| Keys | `ORDER_LINK_KEYS` = `[{ "id": "a01", "secret": "..." }]`. The first one signs, all of them check. `id` is exactly 3 characters of `[a-z0-9]` |
| Other uses of the ring | A key of their own, derived from the secret, never the secret itself: HKDF-SHA256 with the ring's secret as input, no salt, 32 bytes. `info` `order-contact-seal-v1`: AES-256-GCM for `contactFix.fromSealed` and the payee's `lastChange.fromSealed`, 12 random bytes as iv, extra data = the row's id, written as `<id>.<iv>.<sealed>` in base64url; `<id>` names the ring's key, so an old one opens as long as its key is in the ring. `info` `checkout-hold-v1`: HMAC-SHA256 for `holdKey`, always with the first key; a ring change forgets holds of 30 minutes. `info` `session-ends-v1`: AES-256-GCM for `auths_session_ends` (4.21) |
| Old key | `ORDER_LINK_LEGACY_SECRET` = the key that signed every link so far, saved once. Kept for ever: receipts have no end (M55). The server logs at start only whether the saved value matches, never the value |
| New token | `<id><43 characters>`, `^[a-z0-9]{3}[A-Za-z0-9_-]{43}$`, **46 characters, no separator**. Length tells the kinds apart: 43 = old key, 46 = ring |
| Why no dot | Levuche accepts only `[A-Za-z0-9_-]{8,200}` (app/src/lib/selling/order.ts:17). BuildBase's calendar sign-in and payout confirm links split on a dot |
| What is signed | version 0: `<org>:<order id>`. Version n: `<org>:<order id>:v<n>`. Cart, resume, gift, calendar and calendar sign-in tokens keep their prefixes and use the ring too. Order, calendar and resume links follow the version; **gift links stay at version 0**, they belong to another person |
| Payout confirm link | signs with the same ring, format `<nonce>.<id><43>`; the reader takes the part after the dot |
| Change over | Release 1 reads both kinds, signs old. Release 2 signs new. A step back from 2 to 1 still opens every link |
| Version | `link.version` on the order, **phase 1**, so an order can get a new link. `orderToken` and `orderTokenMatches` then take the loaded order, so the compiler finds each of the 20 callers. Wrong link and no such order stay the same answer |
| Raising | release that reads versions first, everywhere, then the button. Condition on the version read. At most 3 a day per order |
| Levuche's stored copy | `service_orders.order_token` is read only while BuildBase doesn't answer C23, and is never sent when the order has `link.version` above 0. It goes in 0003 (phase 3), after no code reads it for one release |

### 4.18 Settings, all in `marketplace_settings.policies`, all off by default (M26)

The same names, types and phases as 30-api 1.8; what each switches is written there.

| Setting | Type, default | Phase |
|---|---|---|
| `refuseTeamPurchases`, `restoreAccessOnFailedRefund`, `maskOrderLinks`, `cancelAfterSellerMove` | Boolean, false | 1 |
| `sellerAtSale` (C54) | `{ enabled: false, addressForGoods: true }` | 1 |
| `reservedSellerNames` (C24) | String[], `[]` | 1 |
| `recordTax` (writes `buyerPlace`, `taxRecord`, always `buyerCountry`) | Boolean, false | 1 |
| `taxRuleVersion` | String, null | 1 |
| `payoutDetailsOwnerOnly`, `hideAffiliateDestination` | Boolean, false | 0 (M53) |
| `sellerNotices` | Boolean, false | 1 |
| `sellerNoticeSkipTypes` | String[], `[]` | 1 |
| `buyerRefundEmails`, `endMembershipsWithBuyer` | Boolean, false | 1 |
| `windDown` | `{ enabled: false, finalAfterDays: 180, undoDays: 30, balanceDays: 90 }`; reminder days: K-25 in 12-flows. Before C2 is built, on means only that deleting what sold is refused (30-api C1) | 1 |
| `returnAppFeeOnLostDispute` (Levuche's own fee; a fan's share goes back always) | Boolean, false | 1 |
| `checkoutLimits` (C38) | `{ enabled: false, sellerHour: 300, sellerDay: 2000, visitorMinute: 10, visitorHour: 60, visitorDay: 200, checkedHour: 20, appDayAlert: 100000, holds: false }`. Over a seller's number a start needs a passed check; it is never refused for that | 0, `holds` 1 |
| `depositAfterDelivery` (C60), `replaceableOrderLinks` | Boolean, false | 1 |
| `largeSellerCheck` (C61) | `{ enabled: false, country: 'US', sales: 200, gross: 500000, warnSales: 150, warnGross: 400000 }` | 1 |
| `payeeDetails` (C56) | `{ enabled: false, taxForm: 'off' }` | 2 |
| `revokeOnErasure` (M23). Needs only the erasure fixes of 8.4 | Boolean, false | 1, Release 1 |
| `personOnlyMoney` (C59) | Boolean, false | 1, Release 1 |
| `sharedPayee`, `fanNotices` | Boolean, false | 2 |
| `requests` | `{ enabled: false, answerDays: 7, silentDays: 14, doDays: 3, reopenDays: 30, returnSendDays: 14, returnRefundDays: 7, staffAlertDays: 3, windowDays: { problem: 14, notReceived: 30, damagedAfterSent: 44 } }`; `notReceived` counts from `arriveBy` | 3 |
| `buyerEmailCorrection` | `{ enabled: false, waitHours: 72, backDays: 30, fileDays: 14 }` | 3 |
| `guestMessages`, `customers` | Boolean, false | 3 |
| `ownerChange` | Boolean, false | 4 |

Kept elsewhere, also off or empty when absent:

| Where | Field | Phase |
|---|---|---|
| `marketplace_settings.terms` | `sellerScreens: { order, booking, request, dispute, payouts, bank, selling, notices }`, https addresses; `disputesInApp: Boolean`, false | 1 |
| `marketplace_settings.terms` | `supportEmail: String`, where alerts and L- messages go | 0 |
| `marketplace_settings`, beside the PayPal details | `fansMoney: { amounts: [{ currency, amount }], at: Date }`, typed by the owner and only used when PayPal doesn't tell its balance (C56) | 2 |
| the workspace settings of the sign-in org, beside the saved roles | `strictSellingRoles: Boolean` (30-api C22) | 0 |
| `auths_settings` | `access` (4.10) | 2 |
| the org's sign-in settings | `multipleEmails: Boolean` (C16) | 4 |

### 4.19 The text archive

Buckets, locks and who writes: 40-infra 5.2. Two stores, because one kind of text can hold a home address (M81):

| | `legal/<hash>.json` | `policies/<hash>.json` |
|---|---|---|
| Holds | Levuche's own texts only: Seller terms, Buying from a creator, fans' terms, each tick-box sentence | what sellers wrote: refund, shipping, privacy, legal notice |
| Names a person | no | **it can**: the legal notice asks for a full name, an address, a phone number, a tax number (app/src/lib/policies.ts:131-146) |
| Lock | for ever | **none** |
| Written to ARCHIVE | before it can be shown | by the buy page's `keep()`, at the first order that shows this hash. Never at publish |
| Ends | never | never copied for a site that never sold: its rows go with the purge. Else kept as Books; staff can remove one on a proven request: the object goes, the body in `policy_versions` is emptied (0095), the hash stays in the orders, and SB-13 says that the text was removed at someone's request |
| `recipe` in the object, and the hash | `legal-body`: `legalTextHash(body)`, SHA-256 of the text alone with line ends `\n` and trimmed (app/src/lib/selling/seller-terms-text.ts:62-75), because that is what `consents.text_hash` holds already | `policy-v1`: SHA-256 over the UTF-8 bytes of `JSON.stringify({ title, body })` of that `policy_versions` row, in that order of keys |

What the database keeps is the hash: `legal-body` in `consents.text_hash`, `fan_agreements.text_hash`, `buyer_consents.text_hash` (the sentence itself) and `order_origins.buyer_terms_hash`; `policy-v1` in `order_origins.policies[].hash`. A small fix is a new version and a new hash. A translation is its own text with its own hash. The first fill runs on dev, and the lock on production's `legal/` is set only after every hash in `consents` opened: a wrong key there can't be taken away.

### 4.20 BuildBase `marketplace_erasures` (phase 1) and `users_exports` (phase 2)

```ts
// marketplace_erasures: which orders one erasure touched, for C34's GET SRV/erasures
{ organization, runId: String, at: Date, part: Number, parts: Number,
  orderIds: [String] /* 500 at most */, sellerIds: [String],
  sentAt: Date|null /* when buyer.erased went */,
  expiresAt: Date|null /* sentAt + 400 days; NULL while it wasn't sent, so it can't end unheard */ }
schema.index({ runId: 1, part: 1 }, { unique: true, name: 'erasure_run_part_unique' });
schema.index({ runId: 1, part: 1, deleted: 1 });
schema.index({ at: 1 });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

// users_exports: a person's copy of everything (C21)
{ organization, userId: String, state: String /* making, ready, gone, failed */,
  tries: Number, fileKey: String|null /* private storage; the file's name is the row's id */,
  size: Number|null, askedAt: Date, claimedAt: Date|null, madeAt: Date|null,
  expiresAt: Date|null /* madeAt + 24 hours: the zip goes, state becomes gone */ }
schema.index({ userId: 1 }, { unique: true, name: 'export_running_unique',
  partialFilterExpression: { state: 'making', deleted: false } });
schema.index({ userId: 1, askedAt: -1 });
schema.index({ state: 1, expiresAt: 1 });
```

- `users_exports` also keeps `askedFrom: String|null`, the country the ask came from, for A-12's "Wasn't it you?". Asking, and getting the file, need a recent sign-in. The zip names orders by number: no order link and no token is in it.
- `runId` is BuildBase's id of the run, 1 to 64 characters. Levuche stores its part as `evt_erased_<runId>_<part>` (4.3) and `erasure/<yyyy>/<mm>/<runId>-<part>.json`.
- An erasure row holds ids only: no user id, no address. The list for a restore lives apart from the database and has no end (8.2 step 2, 7.1); this one serves Levuche's catch-up. **It is written from the first erasure on** (Release 1, with the fixes of 8.4): without the row nobody could say later which orders an erasure touched, because the orders no longer name the person. 400 days, not 90: the hourly look (C51) is built after Release 1, and what a lost event left behind must still be found then.
- An export row goes with the account, and after 90 days. Its zip is deleted first.

### 4.21 D1 `levuche-app`: signed out everywhere, `migrations/0098_buyer_access_all.sql` (phase 2) RUN

"Sign out everywhere" also ends the sign-in at each seller (C58). `kind` is a closed list and `site_id` can't be empty today, so the table is copied; it holds only rows that end by themselves, and nothing points at it.

```sql
-- 0098_buyer_access_all.sql (phase 2)
-- One row more: an address signed out at every seller at once. Every hash
-- stays keyed with the Worker's own secret, so it names nobody without it.
CREATE TABLE buyer_access_new (
  -- link, out, sent: as before. all: HMAC-SHA256 of 'all:' and the
  -- address in lower case, without a site.
  hash TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (
    length(kind) BETWEEN 1 AND 20 AND kind NOT GLOB '*[^a-z_-]*'
  ),
  -- NULL only for all.
  site_id TEXT REFERENCES sites (id) ON DELETE CASCADE,
  -- all: a cookie sealed before this moment is refused.
  at TEXT CHECK (at IS NULL OR length(at) = 24),
  expires_at TEXT NOT NULL,
  CHECK ((kind = 'all') = (site_id IS NULL)),
  CHECK (kind <> 'all' OR at IS NOT NULL)
);
INSERT INTO buyer_access_new (hash, kind, site_id, expires_at)
  SELECT hash, kind, site_id, expires_at FROM buyer_access;
DROP TABLE buyer_access;
ALTER TABLE buyer_access_new RENAME TO buyer_access;
CREATE INDEX buyer_access_expires ON buyer_access (expires_at);
```

- Written by `StoreSessions.endAll`, one row for each proven address, with `ON CONFLICT (hash) DO UPDATE SET at = max(at, excluded.at), expires_at = max(expires_at, excluded.expires_at)`. `expires_at` = `at` + 30 days: no older cookie is left then.
- **When nobody holds a session** (an undone second email, "This wasn't me" on a payout address, the day of a deletion): BuildBase writes one row in `auths_session_ends`, in the same step that ends the person's sessions and **before** any address is taken off:

```ts
// auths_session_ends (phase 2)
{ organization, addresses: String /* JSON list, sealed (4.17) */, reason: String /* payout_stop, email_undo, erased */,
  at: Date, expiresAt: Date /* at + 48 hours */ }
schema.index({ at: 1, _id: 1 });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
```

  The sites Worker's five minute job reads `GET SRV/session-ends` (30-api C58) and writes the same `all` rows, with `at` of the row. Only this Worker has the secret they are hashed with. Its place stands in `job_state`, row `session_ends`. Nothing is logged but the count.
- The cookie seals the time it was made (`iat`). A cookie without one counts as older.
- A link that was opened between copy and rename could be opened once more: the copy takes milliseconds and the link ends after 15 minutes (`LINK_MINUTES`). Accepted.

## 5. Migrations, in exact order

### 5.1 How the two sides run

| | Levuche (D1) | BuildBase (MongoDB) |
|---|---|---|
| Files | `app/migrations/NNNN_name.sql`. A file merged later with a lower number still runs: wrangler applies every file that isn't in `d1_migrations`. So Release 1 may ship 0094, 0097, 0099 and leave 0095, 0096, 0098 for later; both orders were run | an entry at the **end** of `S/migrations/registry.ts`, never renamed or removed: its name is the key in `migrations_applied` |
| When | on merge to `dev`, then `main`, **before** the Workers | **in the background** when the worker starts, once per environment, under a lock, while the API already serves (R4) |
| Failure | the deploy stops, old code stays | the runner stops at the entry and tries again at the next start; **later entries wait behind it** |
| Undo | a new migration, or Time Travel for the whole database | turn the setting off; drop an index by hand |
| Reaches | one database | every organization and every environment: Levuche is one of many. Entries skip a database without the collection |
| Big backfills | never in a migration file. A script with a cursor, 500 rows a time | a hand-run script (next paragraph), never a registry entry |

**A hand-run script of BuildBase names one organization.** A registry entry can't: `run.js` takes one name and no more (os/server/src/migrations/run.ts: "one name at most"), the ledger lets it run once for a whole server, and it goes over every organization. Levuche dev and live stand on one server, so "dev, look, then live" needs two runs with two targets, and other apps' people and orders must not be touched. So each run by hand of this plan is a file `S/migrations/<name>.ts` in the `script` list of os/.github/workflows/run-migration.yml:

| | |
|---|---|
| New input of the workflow | `tenant`: "With a script of the selling plan: one organization, as its database is named. Production is the organization's id, an environment is `<id>-<environment>`". Passed as `--tenant=<key>`; letters, digits and dashes only, like `name` |
| Without it | the script says so and ends with exit code 1. No word means "all" |
| More than one, or a key this server doesn't serve | refused: `isTenantKey`, then exactly one row of `orgsForPass` with that whole key. Never `tenantOfOrg` (as-typed-backfill.ts:126), which takes an organization's environments along |
| `apply` | as for the others there: a dry run unless ticked. The dry run prints counts and row ids, never an address or a name |
| Test | two tenants in one test database: the other one is unchanged. Each script is listed in `NOT_REGISTERED` (os/server/test/unit/migration-registry.test.ts:43) |

| Script | For | Release |
|---|---|---|
| `end-sessions` | 40-infra 2.7 step 6 (P0-07) | 1 |
| `end-agent-sessions` | 30-api C59 point 4 | 1 |
| `fill-tax-records` | 5.3, 1.16 | 1 |
| `scrub-erased-leftovers` | 5.3, 1.6 | 1 |
| `fill-order-numbers` | 5.3, 1.19 | with the search |
| the wind-down script of 1.7 | 5.3, 1.7 | with closing |

`YYYY-MM-DD` below is the day of the pull request, then fixed for good. Every index entry uses `buildTenantIndexes({ collections, require })`. All BuildBase work goes through the one parent branch; the owner merges.

For each row: **B** = check before, **A** = check after, **U** = undo. Exact queries are in section 9.

### 5.2 Phase 0

| # | Repo | Step | B | A | U |
|---|---|---|---|---|---|
| 0.1 | app | **Purge guard, alone, first.** Code only, no migration (below) | Q3 = 0 | test: a deleted site with a press is not purged after 31 days, one without is | revert |
| 0.2 | app | `0094_selling_groundwork.sql` | Q1, Q2: no duplicate, no `seller_ref` | `site_sellers`, its two indexes and trigger, `sites_by_seller`, `sale_confirmations_by_item`, three new columns | none needed: nothing reads them yet |
| 0.3 | app | Write `seller_ref` when selling starts (`keepSellerRef`, app/src/lib/selling/switches.ts:205), then `scripts/backfill-seller-ref.mjs`: for each site without one, ask BuildBase for the workspace's seller (`GET SRV/sellers?workspaceId=`, 30-api C24, whose two reads must be live first), then `setSeller` (4.1) where `seller_ref IS NULL` | count of sellers in BuildBase with subject workspace | the same count in `site_sellers`; every workspace matches; Q10 = 0 | `seller_ref = NULL`, `to_at` = now, by the script's own list of ids |
| 0.4 | app | `scripts/backfill-first-order.mjs`: earliest of `selling_events` with an order, `buyer_consents`, `tip_messages`, paid `service_orders`, then each seller's orders in BuildBase (open checkouts left out). It uses `noteFirstOrder` (4.2), and lists the deleted sites it brought back as offline: they carry `close_reason = 'owner_deleted'`, so C51 closes them once closing is on (1.11). **`noteFirstOrder` itself is called from this same release on**, on `order.paid` and on a free claim's answer (30-api C44). The script can run again: once more a day after that release is live in each environment, for orders of the minutes between | Q4 | sites with `first_order_at` = sellers with an order | set to NULL (before 0095 only) |
| 0.5 | app | **Release 1, after 0.3.** `sellingDb()` and its test, today's four joins split in two (4.3), then `0097_selling_rows.sql` and `0099_selling_notices.sql`. Three pull requests: the one door first (it works on both shapes), then stores that write `seller_id` and the nightly fill (4.3), the files last. No switch goes off | Q10 = 0, Q7 written down, last night's backup is green | Q7 the same numbers; Q12 = 0 the next day; `PRAGMA foreign_key_check` empty; a test buy on dev writes a row with its seller | code: revert. Tables: they take what the code of before writes, so there is nothing to undo; a table is put back only from the backup |
| 0.6 | app | bucket `levuche-archive`, `scripts/archive-legal.mjs`: every version of Levuche's own terms and tick boxes. No seller's policy (4.19) | dev first, without the lock | every hash in `consents` opens; only then the lock on production's `legal/`. **A text that can't be found**: the script lists slug, version, hash and how many consents name it in its report, and the step counts as done when the owner has looked for it and noted the result. Then the lock goes on for what is there. A text that turns up later still goes in: a lock stops changing and deleting, not adding. Nothing is ever put in under a hash it doesn't have | remove the binding |
| 0.7 | app | Reserved names in `RESERVED_HANDLES` (app/src/lib/handle.ts:86; list in 40-infra) | Q5 = 0 (LIVE: 0 of the 11 I looked up are taken in production) | the address box refuses them | remove from the list |
| 0.8 | os | **`ORDER_LINK_LEGACY_SECRET` saved first** (M55, 40-infra 9.5). Then key ring release 1, reads both kinds and signs old. No migration | test: a link made today opens | same link opens | revert |
| 0.9 | os | Key ring: release 2 signs new, only when the server's line says "legacy secret matches", and after Levuche's test passes with a 46 character token | | receipt, cart, resume, gift, calendar, payout confirm links each open | set the switch back; both kinds still open |
| 0.10 | os | `strictSellingRoles`, `payoutDetailsOwnerOnly`, `hideAffiliateDestination` (M53): settings only, no migration; on for dev, then production | the saved role lists are read once | the proofs of 30-api 10.1 to 10.3 | off |

The guard of 0.1, in `purgeDeletedSites`:

```sql
SELECT id FROM sites WHERE status = 'deleted' AND purged_at IS NULL
  AND deleted_at <= ?1
  AND NOT EXISTS (SELECT 1 FROM sale_confirmations c WHERE c.site_id = sites.id)
ORDER BY deleted_at LIMIT ?2
```

Everything a buyer can buy on `/buy` comes from a press pinned by `version_sales` (app/sites/src/buy.ts:291-311), so "never pressed Put on sale" means "never sold". The condition sits in the query, so guarded sites don't fill the batch of 5. That is phase 0: a site with a press is left alone.

From phase 1 (0095, step 1.11) the job knows more, and does two reads. It moves from a creator's page load (`after(purgeOldSites)`, app/src/app/(app)/sites/[workspaceId]/page.tsx:126) to the sites Worker's 03:00 job.

```sql
-- (a) Never pressed, never sold: purge, as today. ?1 = 30 days ago, ?2 = 5.
SELECT id FROM sites WHERE status = 'deleted' AND purged_at IS NULL
  AND deleted_at <= ?1 AND first_order_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM sale_confirmations c WHERE c.site_id = sites.id)
ORDER BY deleted_at LIMIT ?2;
-- (b) Pressed, no order known: one a run, the one looked at longest ago.
SELECT id, seller_ref FROM sites WHERE status = 'deleted' AND purged_at IS NULL
  AND deleted_at <= ?1 AND first_order_at IS NULL
  AND EXISTS (SELECT 1 FROM sale_confirmations c WHERE c.site_id = sites.id)
ORDER BY updated_at LIMIT 1;
```

For (b) the job asks BuildBase for the orders of every seller of that site in `site_sellers`. An order: `noteFirstOrder`, then the close of 4.2. None: purge. No answer: nothing is purged, `updated_at` = now, so it doesn't block the next one. Without (b) a site that never sold would be kept for ever with its owner's data.

### 5.3 Phase 1

Order inside the phase: BuildBase first, then Levuche's data, then screens. The app's steps need 0.5 (0097, 0099) live: the open list of event names, `amount`, `job_state` and `order_origins` are there. No new webhook tick (40-infra 6.4) comes before it.

| # | Repo | Step | B | A | U |
|---|---|---|---|---|---|
| 1.1 | os | Fields `buyerPlace`, `taxRecord`, `buyerErasedAt`, `paidWith`, `sellerAtSale`, `orderNumber`, `lines[].shipBy`, `.promisedBy`, `.arriveBy`, **`.returnPolicy`** (it can't be worked out later), `lateNotices`, `lateAnswer`, `fraudWarningLeftAt`, `holdKey`, `paymentProblem`, `dispute.inquiry`, `link`, `receipt.status`, the refund's `goods`, `shipping`, `tax`, `settledAt`, `feeKept`, `settledOutside`, `tellBuyer`, `saidBy` and `groupId`, the order's own `settledOutside`, `metadata` in the server checkout body, `windDown`, `archivedBy`, `archivedFrom`, `links`, `contactAddress`, `contactEmailPending`, `nameReview`, `inform`, `invoiceIssuer.country`, `shipWithinDays`, `lastMovedBy`, `startLocal`, the download times and `revokedRefundId` on grants, `sentAt`, `undoneAt` on shipments, `endedBy`, `endedAt` on affiliate programs, `agentClient` on sessions; settings of 4.18, all off | API contract test: old answers unchanged | a dev order without the setting has none of the fields | revert; fields are ignored |
| **1.1a** | os | **Release 1 takes from 1.1 only this**, the rest comes with the first closing. Fields: `buyerPlace`, `taxRecord`, `sellerAtSale`, `buyerErasedAt`, `metadata` in the server checkout body, `paymentProblem`, `dispute.inquiry`; on a refund `goods`, `shipping`, `tax`, `settledAt`, `feeKept`, `tellBuyer`, `saidBy`, `groupId`; on grants `revokedRefundId` and **`downloadedFirstAt`, `downloadedLastAt`, `downloadTimes`, written from this day on in the update of SM/releases.service.ts:868** (4.6); on the seller `invoiceIssuer.legalName`, `.address`, `.country`, `business`; `agentClient` on sessions. Settings: `recordTax`, `taxRuleVersion`, `sellerAtSale`, `sellerNotices`, `sellerNoticeSkipTypes`, `buyerRefundEmails`, `restoreAccessOnFailedRefund`, `windDown`, `revokeOnErasure`, `personOnlyMoney`, `terms.sellerScreens`, `terms.supportEmail` | as 1.1 | as 1.1; a file taken twice, an hour apart, has its first and last time | as 1.1 |
| **1.2a** | os | **Release 1:** `YYYY-MM-DD-build-order-updated-index`: `order_updated` alone, because the hourly pass for lost events reads refunds that settled or failed later by `updatedAt` (30-api 6.1), and without it would read every order of every organization each hour. The pass starts for an organization only when the entry reads `succeeded` and one of its settings `recordTax`, `buyerRefundEmails`, `sellerNotices` is on. 1.2 then builds the other six | rows in the collection | M6 | drop the index |
| 1.2 | os | `YYYY-MM-DD-build-order-selling-indexes`: the seven of phase 1 in 4.6 (`order_seller_paid`, `order_updated`, `order_seller_created`, `order_seller_number`, `order_seller_email`, `order_late_answer`, `order_buyer_erased`), before C25's `updatedSince`, the search and the hourly pass answer. Tried on a real MongoDB first: `explain` of each new query | rows in the collection | M6 | drop the index |
| 1.3 | os | `YYYY-MM-DD-build-seller-wind-down-index` | | M6 | drop |
| 1.4 | os | `YYYY-MM-DD-build-commerce-events-indexes`, `...-build-commerce-notices-indexes`, `...-build-marketplace-disputes-indexes`, `...-build-erasures-indexes`. New collections: a database without them gets them on first write, so the code also calls `ensureIndexes` before the first insert of each unique one | M1 | M6 | drop the empty collections |
| 1.5 | os | Dispute code writes the new row and the copy. Then `YYYY-MM-DD-backfill-marketplace-disputes`: one row per **order** with `dispute` set (a cart's dispute makes one for each of its orders), plus Stripe's list for that charge | M1 | rows >= orders with a dispute; each `order.dispute.stripeDisputeId` is found | readers go back to the order's copy |
| 1.6 | os | **Release 1.** The list of 9.3 row 9, made as the first task of this step by whoever builds it; then the erasure fixes (8.4) and the row, event and list of 4.20; then the script `scrub-erased-leftovers` (5.1, one organization a run): the same writes for buyers erased before. For `emails_history` it goes by the row's `user`, since the address is no longer known | M4, counts | M4 = 0 | none: personal data is not brought back |
| 1.7 | os | A read-only count of sellers, then the script that starts their wind-down (5.1) | M2 | M2 lists only sellers with `windDown` | undo by seller |
| 1.8 | os | Catch-up reads all sellers in pages, `windDown` ones too | a test with 1,001 sellers | | revert |
| 1.9 | os | Settings on for Levuche dev: every phase 1 setting of 4.18, `recordTax` and `sellerAtSale` first, in the order of 40-infra 1.8 | 1.2 to 1.5 read `succeeded` | M3, M5 on new dev orders | off |
| 1.10 | app | `0095_close_site.sql`, then `0096_report_reasons.sql` (below) | Q1, Q3, Q6 | Q6 the same count | 0095: `closing_at = NULL`, drop the three triggers; the policy trigger of 0009 again. 0096: no way back needed, the old code reads the new table. If it must go, rows with the new reason become `other` first |
| 1.11 | app | Close code, `noteFirstOrder`, nightly check of `closing_at` against BuildBase | 1.9 on | tests of 4.2 | hide the button; `windDown` stays true in BuildBase, so undo there first |
| 1.12 | app | `BUYER_KEY_SECRETS` set, then stops by seller: a new stop goes to `seller_email_stops`, one from an old email to `buyer_email_stops`, the send asks both (4.3). The move to a database of its own isn't a step of this phase any more: 5.7 | 0.5 done | stop, yes, stop: no email, by an old and a new link | revert: the old code reads `buyer_email_stops`; stops of the new kind are turned into the old hash first (5.7, step 6) |
| 1.13 | app | `order_origins` for every new order, and the policies it shows copied to ARCHIVE; `text_hash` on every consent; `metadata` in the checkout body, only after 1.1 is live, because BuildBase refuses unknown fields | | Q9 = 0 | stop sending |
| 1.14 | app | `scripts/backfill-origins.mjs` for orders made before: the newest press of that item before the order's time; `site_version` NULL, `source = 'backfill'`. It reads the presses in one statement and writes the origins in another (4.3). On BuildBase's side every backfill of this plan writes with `timestamps: false`, so `updatedAt` stays and C51 isn't sent through old orders | | one origin per paid or free order | rows are insert only; leave them |
| 1.15 | app | Moved to 0.5: `0099_selling_notices.sql`. Closing, site and terms notices claim there | | | stop the job |
| 1.16 | os | Script `fill-tax-records` (5.1, one organization a run): the test orders on dev and any early live order, from Stripe by session id. Others keep `unknown`. `sellerAtSale` of an early live order is taken from the seller's row of that day, with `filledLater: true` | M3 | M3 = 0 for orders after 1.9 | unset where `taxRecord.ruleVersion = 'backfill'` |
| 1.17 | all | The same on production, in the same order: settings on, one at a time | the counts of dev | | off |
| 1.18 | app | Not needed now. The nine old tables were rebuilt in place by 0097; the drop belongs to the move (5.7) | | | |
| 1.19 | os | Script `fill-order-numbers` (5.1; 500 a time, `timestamps: false`): `orderNumber` on every order that has none | rows in the collection | M11 = 0 | none: worked out from the id |
| 1.20 | os | Link version (4.17): release that reads it everywhere, then `replaceableOrderLinks` on, with the staff, buyer and seller buttons | | an order at version 1 refuses the old link, the new one opens; its gift link still opens | hide the button. Never lower a version |

`0096_report_reasons.sql`, RUN. SB-14 needs a new reason and an order number, and `reports.reason` is a closed list (app/migrations/0004):

```sql
-- 0096_report_reasons.sql (phase 1)
-- Reports (SB-14): reasons become an open list, checked in
-- src/lib/moderation.ts, for "I paid and didn't get what I bought", and a
-- report may name an order. SQLite can't change a CHECK, so the table is
-- copied; nothing points at it.
CREATE TABLE reports_new (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  handle TEXT NOT NULL,
  path TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL CHECK (
    length(reason) BETWEEN 1 AND 40 AND reason NOT GLOB '*[^a-z_]*'
  ),
  details TEXT CHECK (details IS NULL OR length(details) <= 1000),
  -- What the visitor typed as the order number, letters and digits only.
  order_number TEXT CHECK (
    order_number IS NULL OR (
      length(order_number) BETWEEN 4 AND 24
      AND order_number NOT GLOB '*[^A-Za-z0-9]*'
    )
  ),
  -- Only when they asked for an answer. Blanked 90 days after the report is
  -- closed, and with an erasure (8.1).
  contact_email TEXT CHECK (
    contact_email IS NULL OR (
      length(contact_email) BETWEEN 3 AND 254 AND contact_email LIKE '%_@_%'
    )
  ),
  -- 0 and 'null' when no published version is left to copy.
  version INTEGER NOT NULL,
  snapshot TEXT NOT NULL CHECK (json_valid(snapshot)),
  visitor TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (
    length(status) BETWEEN 1 AND 40 AND status NOT GLOB '*[^a-z_]*'
  ),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
INSERT INTO reports_new (id, site_id, handle, path, reason, details, version,
    snapshot, visitor, status, created_at)
  SELECT id, site_id, handle, path, reason, details, version, snapshot,
    visitor, status, created_at FROM reports;
DROP TABLE reports;
ALTER TABLE reports_new RENAME TO reports;
CREATE INDEX reports_open ON reports (status, created_at);
CREATE INDEX reports_by_visitor ON reports (visitor, created_at);
CREATE INDEX reports_by_site ON reports (site_id);
```

The limit "once a day" counts by site, visitor and order number, so a second order can be reported the same day.

### 5.4 Phase 2

| # | Repo | Step | B | A | U |
|---|---|---|---|---|---|
| 2.1 | os | `access` on clients and sessions, the gate, deployed before any buyer client exists | every session today has no `access` | full sessions work; a test client with `buyer` gets 403 on creator routes; an unknown word gets 403 everywhere | set the client back to absent and end its sessions |
| 2.2 | os | `YYYY-MM-DD-build-order-buyer-paid-index` | | M6 | drop |
| 2.3 | os | `YYYY-MM-DD-build-payees-indexes`, `...-build-user-exports-indexes`, `{ payeeId, paidAt }` on payouts; `payeeId` on affiliates and payouts; `earnedEmails`, `statusFrom`, `statusChangedAt`, `pausedFor`, `minimumWaivedAt`, `forfeitedAt` on affiliates; the tax fields of 4.11, before the first live payout; the payout job reads the payee when `payeeId` is set, else the row | M7 | M6 | setting `sharedPayee` off |
| 2.4 | os | `YYYY-MM-DD-backfill-payees`: a person whose rows all hold the same confirmed address gets a payee with the **latest** `payoutHoldUntil`; then `payeeId` on each row. Others are left to choose | M7 | payees = people with one address; no payout with `sendingAt` touched | unset `payeeId`; the rows still hold their address |
| 2.5 | os | `links` on sellers came with 1.1 (C24); before the F- emails go, Levuche fills them once for every seller | | sellers without `storeUrl` = 0 | unset |
| 2.6 | os | A change on the payee is mirrored to the rows for one release. Then contract: clear the row copies once no unpaid payout uses them | | M7 | from the payee |

| 2.7 | app | `0098_buyer_access_all.sql` (4.21), with `iat` in the store cookie; `auths_session_ends` at BuildBase first | rows in `buyer_access` | the same rows; a cookie older than an `all` row is refused | the old code reads the new table; `all` rows end after 30 days |

0095, 0096, 0097 and 0098 don't touch each other. Whichever is merged first keeps the number it has here.

### 5.5 Phase 3

| # | Repo | Step | B | A | U |
|---|---|---|---|---|---|
| 3.1 | os | `YYYY-MM-DD-build-buyer-moves-indexes`, `rekeyBuyer` in place of today's calls | | unit test per collection, each later write made to fail | old calls behind the setting for one release |
| 3.2 | os | `YYYY-MM-DD-catch-up-buyer-moves` (`manual: true`): for each verified person, move what today's version left behind | M8 | M8 = 0 | none needed: nothing is lost, only re-keyed |
| 3.3 | os | Fields `requestId` on refunds and returns, `sendBy`, `sentAt`, `buyerTracking`, `lapsedAt` on returns, `contactChange`, `contactFix` on orders, `extraFiles` on grants, `missed` on bookings with its sparse index; `YYYY-MM-DD-build-requests-indexes`, then `...-requests-from-returns`: one request per return still live, `openedVia: 'store'`, found by `returnId` so a second run adds none | live returns | live requests of kind return = live returns | setting off; rows stay readable |
| 3.4 | os | `YYYY-MM-DD-build-customers-indexes`, then `...-backfill-customers` | | sum of `orders` = paid and free orders per seller | drop: it is a copy |
| 3.5 | os | Moved to phase 1, step 1.20. Left here: new links to all orders at once (`links/replace-all`), no new field | | every order of the person at its next version | hide the button |
| 3.6 | app | `0100_no_stored_link.sql`, after no code reads the column for one release | `grep order_token` finds none | service emails carry a working link | add the column back, empty |

3.1 and 3.2 come before requests and messages open to guests, or their first threads need moving too.

### 5.6 Phases 4 to 6

| # | Repo | Step | B | A | U |
|---|---|---|---|---|---|
| 4.1 | os | `users_emails` with indexes; every write of `users.email` or `emailVerified` also writes the primary row | M9 | | setting off |
| 4.2 | os | `YYYY-MM-DD-backfill-user-emails`: one row per live person, `verified` if `emailVerified`, else `pending` without an end | M9 | people = primary rows; none differ from `users.email` | drop the collection |
| 4.3 | os | Sign-in and joining read `users_emails` | 4.2 clean for a week | sign in by second address | read `users.email` again; the main address still works |
| 4.4 | os | `audit-workspace-memberships` (exists), then `YYYY-MM-DD-merge-double-memberships` (`manual: true`, keeps the higher role, logs both), then the unique index | M10 | M10 = 0, index there | drop the index |
| 4.5 | os | **When the first site needs a new seller (M92), whichever of the four reasons it is.** Sellers: `generation: 1, current: true` on every row; build both new unique indexes; check them; **then** drop `seller_subject_unique`. Pattern: S/migrations/parallel-version-moves.ts | rows = live sellers | both there, old one gone | build the old one again while no generation 2 exists |
| 4.6 | os | Every list by workspace asks by seller id (the index is there since 1.2) | | new owner sees 0 old orders | setting `ownerChange` off |
| 4.7 | os | `workspaces_owner_changes`, `originalCreatedBy` | | | setting off |
| 5.1 | os | Tickets collection and indexes | | M6 | retire the item type |
| 5.2 | app | `0101_course_progress.sql` | | | drop while empty |
| 6.1 | os | `marketplace_documents`, `order_place_paid` index | M3 | a year's sum by country equals the sum over single orders | drop the index; **documents are never dropped** |

C19 (memberships end when the buyer leaves) needs no new field and ships in phase 1; `cancelItemSubscription` runs before the person is scrubbed, and a Stripe refusal stops that person's scrub until it works.

### 5.7 Runbook: the selling rows get a database of their own, at 3 GB (M93)

Not built and not needed before the size report says 3 GB (6.3). Nothing below exists until then: no database, no binding, no folder. Because of the rules of 4.3 it is one short stop, minutes with a gigabyte of selling rows, and it changes one function: `sellingDb(env)` answers `env.SELLING_DB`.

**Before:** databases `levuche-selling` and `levuche-selling-dev` (40-infra 4.7), binding `SELLING_DB` on app and sites Workers only, folder `migrations-selling/`. Its first file is made from the live schema, not by hand: `scripts/selling-schema.mjs` prints the SQL of every table in `SELLING_TABLES` from `sqlite_master`, tables, then indexes, then triggers (RUN: 14 tables from 0097 and 0099 build in an empty database without a change). By then no `seller_id` is NULL, so the script prints it as `NOT NULL` in the six copied tables. `buyer_email_stops` alone still names `sites`: printed without that. Read replication stays off: a page that reads a consent just written must see it.

**Off, copy, compare, on.** One go for dev, then one for production. Nothing is written twice and there is no setting. While it runs nobody can buy or send news, and with `WRITES_PAUSED` on every press answers 503 (30-api 1.8): order pages open and files download, refunds and sign-in wait some minutes.

| # | Who | Do | Go on when |
|---|---|---|---|
| 1 | O | Kill switch off (`ops_flags.selling` = 0), `BUYER_EMAILS` off, `WRITES_PAUSED` on. Write down Q7 in the private place (M88). A backup, green | nothing is being bought: C51 repairs a payment that comes in between |
| 2 | O, or A with his yes | `scripts/copy-selling.mjs <dev\|production> --write`, by the workflow "Run a data script" (40-infra 8.3). Without `--write` it only says what it would do | it says `copied` for all tables |
| 3 | O, or A with his yes | the same with `--compare` | every table `same`. One difference: run 2 again, compare again; still there: step 6 |
| 4 | O | Merge the release in which `sellingDb()` answers the new database. deploy.yml puts the **app out before the sites Worker** | **both** Workers show the new `build` in `/_health`. The sites deploy failed: put the app back too, stop here. Then 2 and 3 once more: a row can have been written between |
| 5 | O | One look at a service order, an order page and Emails to buyers on dev. `WRITES_PAUSED` off, kill switch and `BUYER_EMAILS` as they were | |
| 6 | | **Way back**, any time before the drop: switches off, deploy the release before, `copy-selling.mjs <env> --back --write`, `--compare`, on | |
| 7 | O | One release and at least 30 days later the old tables go, with a migration in `migrations/` that first drops the triggers of the insert-only ones, then the tables, children before parents, as the middle part of 0097 does. Before it: last night's backup is good, and `--compare --old-in-new` | only from the backup after that |

`scripts/copy-selling.mjs`:
- **Copy**: every table of `SELLING_TABLES`, parents before children (`service_orders` before `order_answers` and `service_mails`, `buyer_emails` before its recipients), by primary key, 500 rows at a time, `INSERT OR IGNORE`, safe to run again. It stops before the first row when Q12 isn't 0: the new tables refuse a row without a seller. `INSERT OR IGNORE` also passes over, without a word, a row that a CHECK refuses: only the compare shows it (RUN).
- **Compare**: whole rows, not keys. For each table one line a row of `json_array(<columns>)`, in key order, SHA-256 over the lines; on the new side only rows whose key is in the old table. A key that is there with old content is a difference, and is printed as table and key. The result is one line a table, `same` or `differs`, and the counts go to `levuche-backups/scripts/`, never into the public log.
- `--compare --old-in-new`, for step 7: every old key is in the new table; the insert-only tables hold the same content; the others have rightly moved on.
- Stops of the new kind, when a release from before 1.12 must come back: they are turned into the old hash by reading that seller's yeses and their orders' addresses from BuildBase; a stop it can't place keeps `BUYER_EMAILS` off until a person looked.

```sql
-- One table's lines, the same statement on both sides (here tip_messages).
-- ?1 = the last key read, ?2 = JSON list of the old side's keys of this page.
SELECT order_id AS k,
  json_array(order_id, seller_id, site_id, message, created_at) AS line
FROM tip_messages WHERE order_id > ?1 AND order_id IN (SELECT value FROM json_each(?2))
ORDER BY order_id LIMIT 500;
```

A table with two or more key columns uses `json_array(<all of them>)` as `k`, in the condition and the order too.

## 6. Ten years

### 6.1 Growth

Estimates. Assumed: 3 checkouts begun per paid order (unpaid ones stay as rows today), 4 KB an order plus 0.9 KB of index, and per paid order its payment, grant, 6 events, messages and share of requests and parcels. No measured order sizes exist yet.

| Paid orders a month | Order rows, 10 years | BuildBase, 10 years | The selling tables, 10 years |
|---|---|---|---|
| 100 | 36,000 | 0.3 GB | 0.04 GB |
| 10,000 | 3.6 million | 27 GB | 4 GB |
| 1,000,000 | 360 million | 2.7 TB | 390 GB, about 65 databases of 6 GB |

The selling tables measured (RUN, 0097's tables and indexes): an origin with three policies 1.2 KB, three events 1.4 KB, a consent 0.6 KB, so 3.2 KB a paid order. Events about parcels, bookings, requests and messages come on top and go after 400 days.

Emails to buyers add about 0.6 KB a copy: 0.2 GB a year at today's 1,000 a day. Raising that cap fills them before orders do.


### 6.2 Limits that matter

| Limit | Value | Meets us when |
|---|---|---|
| D1 database | 10 GB, can't be raised | page stats, first: at 43 rows a day, 250 bytes, 25 months, a busy site holds 8 MB, so about 1,200 such sites fill the database that also holds every page |
| D1 columns per table | 100 | `sites` has 46 after this plan |
| D1 bound values per query | 100 | copy and list in pieces |
| D1 row or text | 2 MB | versions and report copies |
| D1 work at once | one query at a time per database | a 5 ms write means about 200 a second for all that share it. Far from it today |
| D1 Time Travel | 30 days | restores |
| MongoDB | 64 indexes a collection, 16 MB a document | orders: 28 after this plan. `events` and `history` arrays are capped for the second |
| MongoDB's version | supported at all times | looked at before phase 5 |

Sources: [D1 limits](https://developers.cloudflare.com/d1/platform/limits/), [MongoDB limits](https://www.mongodb.com/docs/manual/reference/limits/).

### 6.3 Triggers: when a number is reached, this is done

| Watch (weekly, 40-infra 4.6) | At | Do |
|---|---|---|
| `levuche-app` size | 2 GB: issue, with the size of each table. **3 GB** | the selling tables get their own database (5.7, M93). `page_stats_daily` will be the larger part: at 2 GB of its own it moves too, first, since nothing needs a stop for it |
| `levuche-selling` size, once it exists | 4 GB: issue. 6 GB | new database per year of order, or per quarter above 200,000 paid orders a month. The year of an order comes with BuildBase's answer (`createdAt`), so no look-up table is needed; never read it from the id (M97) |
| Newsletter copies | 10,000 a day | recipients to their own database first |
| Orders of one seller | 100,000 | no page numbers left anywhere (R18) |
| Paid orders | 1 million | build the archive (6.4) |
| Orders collection | 500 GB | split by `sellerId`; needs BuildBase work, not needed at 10,000 a month |
| Unpaid checkouts | half of all order rows | delete those older than 90 days without recovery consent, risk mark or payment, if BuildBase's owner agrees: sales reports read them |

### 6.4 Archive (from 1 million orders, never before)

Yearly. For orders closed for 24 months, with no live request, dispute, booking, membership or grant that still gives something: write the order with its payments, refunds, disputes, requests and events as one JSON to R2 `archive/<year>/<sellerId>/<orderId>.json`, compare the hash, then mark the order `archivedAt` and drop the child rows. The order row stays with ids, amounts, titles, seller, buyer and invoice, so the link, the list and the invoice still work. An erasure must also reach the archive: `erasure/` lists are applied to it.

### 6.5 What never changes

| Thing | Why |
|---|---|
| BuildBase ids of people, workspaces, sellers, items, orders, grants, programs, affiliates | copied into orders, D1 and Stripe |
| `sites.id`, `sale_confirmations.id`, policy version ids | in consents and origins |
| **`https://levuche.com/order?order=&token=`**, host, path and both names (M91) | printed in every receipt. It is a door: it only sends on to where the order page stands |
| `levuche.page/order?order=&token=` keeps answering | in the links sent before the door, and what the door leads to today. If it moves, this address leads to the new one as long as the domain is ours |
| Old order link keys, for ever (M55) | the same |
| `buyer.levuche.com` and its client id, once public | in people's mail |
| Affiliate and coupon codes once used | in shared links; never given out twice |
| Invoice and credit note numbers, item type keys, event names | books, other people's code |
| The meaning of a state word or a `schema` number | make a new one instead |
| `sellerAtSale`, `orderNumber`, `lines[].returnPolicy`, `site_sellers` rows once written | who sold it, and the number people were given |
| Hash recipes: both text recipes (4.19), `buyer_key` (4.3), order token (4.17) | a changed recipe orphans what was written |

## 7. Backups and restore

### 7.1 What is saved

| Store | Today | After phase 0 and 1 |
|---|---|---|
| `levuche-app` | Time Travel 30 days; nightly export 21:30 UTC to `levuche-backups`, kept 90 days. | the same, fails without a bucket; needs the tables named in 40-infra 4.6 |
| The selling tables | in `levuche-app` | with it: one backup, one restore, both groups from the same moment (M93) |
| `levuche-files` | no copy | `service-files/` copied nightly to `levuche-archive`; `legal/` and `policies/` written there at once (4.19). Pictures are not |
| BuildBase MongoDB | its own backups | restore to any minute (6.3); one dump a month kept as long as Books; one timed restore each phase |
| BuildBase files (products, messages) | kept by BuildBase | a copy, needed before phase 3 stores buyers' files |
| Redis | sessions only | losing it signs people out, nothing else |
| Erasure list | none | Levuche: `levuche-archive/erasure/`. BuildBase: `erasures/<org>/<yyyy>/<mm>/<runId>.json` in the backup bucket, `{ at, userId or null, orderIds }`, one object a run, because object storage can't add a line to a file and two at once would lose one; outside the dump and with no end date |

### 7.2 Restore a Levuche database

Do it first on dev, once per phase, and write down how long it took.

1. **Stop writes.** Staff kill switch off (`ops_flags.selling = 0`) **and `SELLING` off on both Workers**: the first is a row in `levuche-app`, so step 4 may switch it on again. `BUYER_EMAILS` off. Also `WRITES_PAUSED` = `on` on app and sites (40-infra 1.8): edits, publishes, webhooks and crons would go on otherwise, and what they write between steps 2 and 4 is lost. Note the time, UTC.
2. **Save what is there now**, however broken: `npx wrangler d1 export <database> --remote --output=now.sql`, and `npx wrangler d1 time-travel info <database>` for the bookmark of this moment. The newest consents exist only here.
3. Pick the moment. `npx wrangler d1 time-travel info <database> --timestamp=<UTC>`.
4. Restore: `npx wrangler d1 time-travel restore <database> --timestamp=<UTC>`. **Keep the bookmark it prints**: it is the way back. Then at once: `ops_flags.selling` = 0 again (`levuche-app`), and `npx wrangler d1 migrations apply <binding> --remote`, because a moment before the last migration took it away while the code needs it. Older than 30 days: make an empty database, load the nightly file with `d1 execute --file`, point `database_id` at it. Time Travel can't copy a past state into another database; to bring back a few rows only, load the nightly file into an empty one and copy them by key.
5. **Put rows back** from `now.sql`, loaded into a scratch local database:
   - insert-only rows and claims with `INSERT OR IGNORE`: `consents`, `sale_confirmations`, `fan_agreements`, `site_sellers`; `order_origins`, `buyer_consents`, `selling_events`, `service_mails`, `notices`, `site_closings`, `buyer_email_recipients`. A repeat changes nothing;
   - `site_closings` also `mail_done_at` and `undone_at` as `now.sql` has them, or B-50 goes to everybody twice;
   - stops with the `max` rule of 4.3;
   - the rest of the selling tables by key (`service_orders`, `order_answers`, `tip_messages`, `buyer_emails`): **the row of `now.sql` wins**, unless it is the damage. Without them a paid job loses its answers and its delivered file;
   - list what was refused, and look at each.
6. **Fill the gap from BuildBase.** Every event since the moment is in `selling_events` again, so sending them once more would answer 200 and do nothing. Instead set in `job_state`, row `catch_up`: `at` = the moment less 10 minutes, `after_id` NULL, `again_until` = now. Then **take `WRITES_PAUSED` off on the sites Worker alone**: while it is on no cron runs, this one neither. `SELLING`, the kill switch and `BUYER_EMAILS` stay off, so nobody buys and no news goes; the app stays paused, so nobody saves. At the next :25 C51 does the work of every changed order, closing, seller and erasure since then again, also where a row says it was done (each step can run twice), and stops doing so when it has passed `again_until` (the field reads NULL then: wait for it). Then `backfill-first-order` and `backfill-origins`, with the key made for scripts (`BUILDBASE_SCRIPTS_TOKEN`, 40-infra 6.3; any other key answers 403 since the keys were split) (it reads the order's `lv_*` metadata first).
7. **Erase again**: "Run a data script" (40-infra 8.3), `erase-again`, `--since=<moment minus 1 day> --write`. It takes the runs of `levuche-archive/erasure/<yyyy>/<mm>/` **and** those of `GET SRV/erasures?since=` (30-api C34), each part once, and does step 9, b to f, of 8.2 for them. **It never asks whether the row `evt_erased_…` is there**: step 5 has just put that row back from `now.sql`, though the restore brought the buyer's words back, so the row proves nothing here. The webhook alone may stop at it. In the short form below it runs the same way, with today's key.
8. Check: Q1 to Q6, Q9 to Q11; row counts against `latest.json`; `PRAGMA foreign_key_check`;  one old receipt link opens with its policies.
9. `WRITES_PAUSED` off on the app too, `SELLING`, the kill switch and emails back. Write what was lost into the private incident note (M88) and tell the owner.
10. Undo at any time before 9: `time-travel restore --bookmark=<step 4>`.

After it, run Q9, Q11 and Q12.

**The short form, before `WRITES_PAUSED` and the hourly catch-up exist** (Release 1, when the health page and C51 aren't built yet). The same steps, but:

| Step | In place of it |
|---|---|
| 1 | `SELLING` off on both Workers, `BUYER_EMAILS` off, the kill switch off; and the owner tells whoever works on a page to stop, because edits and publishes can't be held back yet and what is saved between steps 2 and 4 is lost. A quiet hour, no longer than it takes |
| 6 | only `backfill-first-order`, with today's key (`BUILDBASE_API_TOKEN` of that environment), and `backfill-origins` when it is built by then (1.14). When it isn't, nothing is lost: an order's `lv_*` metadata is kept at BuildBase since C25, and C51 writes its origin any day later. What else an event had done (notices, mail) isn't done again: look at `selling_events` of the gap against BuildBase's orders by hand |
| 9 | `SELLING`, the kill switch and emails back; there is no `WRITES_PAUSED` to take off |

Walked through once on dev in this form, with a watch, before anybody is invited to sell (70-work OW1-8). The long form is walked once C51 is there (I1-14).

### 7.3 Restore BuildBase

The owner decides and starts it. It hits every app on that server.

1. Levuche kill switch off. `ORDERS_RESTORING` = `on` on the sites Worker in the dashboard: an order BuildBase doesn't know yet then reads "We’re putting some orders back" and not "We can’t find that order" (40-infra 1.8). Turn every organization's checkout off in BuildBase if the whole server is restored. Stop the worker, so no job pays or emails from old rows.
2. Take a dump of the broken state.
3. Restore the newest good dump with `scripts/mongodb-restore.sh` into a **new** database name, compare counts, then swap.
4. An old dump brings old index shapes back: run the tenant index audit, then `2026-10-15-replace-stale-unique-indexes` with `force` (os/.claude/rules/database.md). Check `migrations_applied`: entries that ran after the dump run again at start, so every entry must be safe to repeat.
5. **Before the payout job may run**: compare `marketplace_affiliate_payouts` with PayPal's batches since the dump. A batch sent since then is written back by hand first.
6. Start the API, worker still off. Replay Stripe events since the dump minus 2 hours, for every connected account, through the stored-event path (idempotent by event id).
7. **Orders since the dump**: their Stripe sessions name an order id that no longer exists. List them: every `order_id` in Levuche's `order_origins` and `selling_events` since the dump that BuildBase doesn't know, plus Stripe's paid sessions with no order. Rebuild each with its **same id**, from Stripe's session (buyer, amounts, `orderId` metadata) and `order_origins` (site, item, version). The receipt link then works again by itself, because it is worked out from the id. Can't be rebuilt: refund in Stripe and write to the buyer. **Free orders since then can't be rebuilt**: they have no Stripe session, and `order_origins` holds no address, so nobody can be told. Their link says "We can't find that order", and the buyer can get the free thing again.
8. Erase again from `erasures/` and Levuche's list. **Until `erasures/` is built** (70-work P2-13) there is only Levuche's: for each order id in `levuche-archive/erasure/` since the dump, the buyer whom the dump names is erased again in the console, by hand.
9. Checks M1 to M10. Then one test sale on dev's twin of the restore, one real order page, one seller's payout screen.
10. Worker on, checkouts on, kill switch on, `ORDERS_RESTORING` off once step 7 is through.

### 7.4 One object is lost

A delivered file: copy `service-files/<id>` from `levuche-archive` back. A legal text: the same key exists in both buckets. A lock stops anyone, us too, from deleting `legal/` there. A seller's policy: from `policy_versions`, else `policies/<hash>.json`; its hash proves it is the same text.

## 8. Keeping and erasing

Lengths marked * can still change. Each is one constant.

### 8.1 How long, and which job ends it

| Data | Kept | Then | Job |
|---|---|---|---|
| Orders, payments, refunds, disputes, invoices, credit notes, commissions, payouts, `taxRecord` | Books (10 years *) | archive, never erased | 6.4 |
| Seller consents, presses, origins, buyer consents, `marketplace_events`, `site_sellers`, Levuche's own legal texts | life of the seller + Books, or for ever | never | none |
| `selling_events` | `order.*`, `payout.*`, `seller.*`, `buyer.*`: for ever. Other names 400 days | deleted; the trigger allows only those | sites Worker 03:00, new |
| Sellers' policy texts | with the site when it never sold; else Books * | see 4.19 | purge; staff |
| `sellerAtSale` | Books | stays with the order, also when the owner's account goes | 6.4 |
| Words and files in messages | 3 years after the order's last event * | text, preview, files blanked; rows stay | BuildBase, weekly, new |
| Requests | 3 years * | `events` keep only type and time | the same |
| Answers to a service's questions | 180 days after delivery or refund; never delivered and never refunded: 180 days after the site's final close, or 2 years after `due_at`, whichever is first. **Never while a dispute or a request on the order is open, then 180 days after it ends**: they prove what was asked | deleted | sites Worker 03:00, exists (service-orders.ts `clean`), extended |
| Unpaid service order | 2 days | deleted | exists |
| Tip messages | 2 years * | deleted | sites Worker 03:00, new |
| Delivered work | as long as the buyer's access. After a close: for ever. Should that change, every buyer is told 90 days before it ends | deleted with an erasure | erasure |
| Notes on a service order | with the order | blanked 3 years after delivery * | new; `service_orders_delivered` finds them |
| Newsletter text | for ever | never | |
| Newsletter recipients | 13 months after sending | deleted. An older stop link then shows sign-in and "stop emails" there | sites Worker 03:00, new: `status IN ('sent', 'failed', 'skipped') AND at < ?1`, so its index is used |
| Stops | for ever | never | |
| `marketplace_notices`, `notices` | 400 days | expire | TTL; 03:00 |
| `users_exports`: zip, row | 24 hours, 90 days | deleted | BuildBase, daily 04:47 |
| `marketplace_erasures` | 400 days after `sentAt`; never while it wasn't sent | expire | TTL |
| `live_checks` | while the section is live | deleted | hourly job |
| `site_closings` | for ever | never | |
| `contactChange` on an order | 24 hours without a yes; else until it moves, 72 hours after it was asked | removed | hourly pass |
| `contactFix.fromSealed`; `lastChange` on a payee | 30 days; 72 hours | emptied | hourly pass; daily payout job |
| `contactEmailPending` on a seller | 30 minutes, then the code is refused | removed after a day | hourly pass |
| `job_state` | overwritten | never | |
| `holdKey` on an order | until paid or ended, 30 minutes or so | unset | checkout's own writes |
| Emails sent (`emails_history`), webhook bodies | 730 days, 30 days | expire; earlier for an erased person (8.4) | BuildBase |
| `buyer_access` | to its expiry | deleted | exists |
| Sessions | 30 days | end | BuildBase |
| `auths_session_ends` | 48 hours | expire | TTL |
| Reports of a site | until a purge; for a site that sold: 3 years * | `details` and `snapshot` blanked | new |
| `reports.contact_email` | 90 days after the report is closed | blanked | sites Worker 03:00, new |
| Security log | 730 days | gone; the commerce part is in `marketplace_events` | BuildBase |
| Unpaid checkouts | today for ever; 90 days if BuildBase's owner agrees | deleted | new |
| Database exports | 90 days | deleted | bucket rule |

All delete jobs work in pieces of 500 to 1,000 rows and log a count.

### 8.2 A buyer deletes their account (FL-19)

Deleting waits while goods, a call, a service, a live request or a PayPal payment is under way. The order of writes on the day:

| # | Where | Write |
|---|---|---|
| 0 | affiliate rows (M89) | on the day it is asked: money that is ready is paid out without the least amount (`minimumWaivedAt`); money still held is waited for, or given up by the person's own tick (`forfeitedAt`) |
| 1 | Stripe, `marketplace_subscriptions` | anything still charging is ended (C19). Refused = stop here, try hourly |
| 2 | `erasures/` list, and `marketplace_erasures` (4.20) | the user id and order ids in the first, order ids alone in the second, **before** the rows change |
| 3 | `marketplace_orders` | `buyerErasedAt` on each: files stop |
| 4 | grants | revoked, except gifts and seats others hold |
| 5 | all commerce rows | today's `forgetCommercePerson`, with 8.4's additions and all proven addresses |
| 6 | `marketplace_customers` | `name`, `email` null, `erasedAt` |
| 7 | `marketplace_payees` | blanked, once nothing is owed |
| 8 | event `buyer.erased` | `{ runId, part, parts, orderIds, sellerIds }`, 500 at a time, then `sentAt` on `marketplace_erasures` |
| 9 | Levuche, on that event (Release 1) or when C51 finds the run | `evt_erased_<runId>_<part>` there already: done (not for `erase-again`, 7.2 step 7: it does b to f whatever the row says). Else, each step safe to repeat: a) read the `file_id`s of those orders; b) write `erasure/<yyyy>/<mm>/<runId>-<part>.json` with `fileIds`. It is locked for ever, so it can't be written twice: already there = go on with the `fileIds` it holds; c) delete `service-files/<file_id>` in **FILES only**: the copy in ARCHIVE is locked for 14 days and goes by the nightly job from the list; d) delete `tip_messages`, `order_answers`, `buyer_email_recipients` of those orders; e) empty `start_note`, `delivery_note`, `decline_note`, `delivery_link`, `file_id`, `file_name`, `order_token`; in `levuche-app` empty `contact_email` and `details` of reports whose `order_number` is the last 8 characters of one of those ids; f) insert the `selling_events` row, **last** |
| 10 | the person | scrubbed; A-10 goes to the old address |
| 11 | `emails_history`, webhook bodies | 8.4's last two rows, after A-10 went |

An order with an open bank dispute keeps its contact fields until the dispute closes; everything else goes. The hourly pass finishes it: kind `erase_contact` of 4.6.

**What stays:**

| Stays | Why | Names the person? |
|---|---|---|
| Order, amounts, lines, country, region, the first 3 characters of a US or Canadian postal code, tax lines, invoice number | Books | no. `buyer.id` is a dead user id or `erased-<24 hex>`. A business buyer's tax id stays (it is a company's); a person's is emptied * |
| Who sold it (`sellerAtSale`) | Books | the seller, not the buyer |
| Payment, refund and dispute at Stripe | Stripe's own duty | Stripe knows; our privacy text says so |
| `buyer_consents`, `order_origins`, `selling_events` | proof of the sale | order id only |
| `seller_email_stops` | so no seller mails them again | keyed hash; useless without the key |
| `fan_agreements`, commissions, payouts | Books | user id; `recipient` blanked after the last payment |
| Country, legal name and form kind of a fan who was paid | tax reports, Books * | yes, and SB-36 says so before the press |
| Mail and event records elsewhere: the mail provider's own log, Stripe, PayPal | theirs | said in our privacy text |
| `marketplace_events`, `marketplace_buyer_moves` | trail | ids and a keyed hash |
| Rating of a review | the average | no name, no words |
| Emails already in the seller's own mailbox or export | out of our reach | yes; said on SB-36 |
| Backups | gone after 90 days (Levuche), 30 days (BuildBase) | yes, until then |

A **guest** has no account. They prove the inbox at SB-30, which makes one, then use SB-36. There is one deletion, of the whole account (M48), and no staff route that erases a buyer by a typed address (security-10): the only proof there is would be the inbox.

### 8.3 A seller closes, or their account goes

| Data | What happens |
|---|---|
| Order pages, files, delivered work, invoices, policies as bought | stay for every buyer |
| Site row, versions, policies, every address it had | stay. No address is ever given to somebody else |
| Draft, unpublished pages, short links' clicks, page stats | stats go after 25 months as today; the draft stays with the site |
| `consents`, presses, origins | stay |
| Seller row | `status: closed`; name shown to buyers stays; `contactEmail` stays until the close is final, then blanked for a deleted person. `sellerAtSale` on the orders and `invoiceIssuer` stay as Books: the buyer's contract names who sold |
| Seller's Stripe account | stays open. We never close it in this path |
| Buyers list | readable by the workspace's members while closing; `marketplace_customers` deleted 12 months after the final close * (it is a copy) |
| Newsletter: text, recipients | recipients by 8.1; nothing more is sent once `closing_at` is set |
| Stops | stay |
| Affiliate programs | paused; what is owed is paid; rows stay |
| Owner's person row | scrubbed as any account; user id stays on consents and presses |
| A handover | the new owner gets the site, not the old seller's orders, buyers, yeses or stops. `site_sellers` keeps who sold when |
| Sellers' policies | stay as bought; the home address in one can be taken out by staff on a proven request (4.19) |

### 8.4 What an erasure empties

`forgetCommercePerson` (SM/erasure.service.ts) also empties these:

| What | Where it is written | What is done |
|---|---|---|
| Buyer's address in `orders.receipt.to` | S/services/system-event-emitter.service.ts:3361 | set `'receipt.to': null` in `buyerContactWrites` |
| Whole street address in `orders.shippingQuote.address` | MP/orders.model.ts, `shippingQuote` | also set `'shippingQuote.address': null` |
| The buyer's words in `message_threads.lastMessagePreview` | S/services/messaging/messaging.service.ts:617 | null it where `lastAuthor` is the person, in `messageContentWrites`, before the re-key |
| A guest's email inside `marketplace_coupon_redemptions.heldKey` | SM/coupons.service.ts:767 | the same replacement on `heldKey` |
| A fan's waiting PayPal address and bank details: `pendingDestination`, `pendingPayoutBank` | SM/affiliate-destinations.service.ts:236-256 | clear both at once: nothing is owed to an unconfirmed address |
| **Every email ever sent to them**: `emails_history` keeps `toEmail` and `toName` as required fields, with subject and body, for 730 days (S/model/email/history.model.ts:91-125; os/packages/shared/src/constants/retention.ts, `EMAIL_HISTORY`) | the mail engine | for each of the person's addresses, **last**, after A-10 went: `toEmail` = `erased:<keyed hash>`, `toName` = `erased`, `displaySubject`, `bodyHtml`, `bodyText`, `info`, `mergeData` emptied. Rows stay, so counts and reputation figures hold. Mails still waiting to go are taken from the queue first |
| **Whole orders in webhook logs**: `webhook_delivery_logs.requestBody` and `heldEvent` for 30 days (S/model/webhooks/deliveryLogs.model.ts:33-73) | S/vendors/bullmq/queue/webhooks/delivery.ts:270-290 | over the rows of the last 30 days, by `_id` in pieces of 500: where the body names one of the order ids or the user id, `requestBody` and `responseBody` emptied, `heldEvent` cut to its event name and ids. A row that is still to be sent again keeps its ids, and the receiver reads the order |

New fields here that erasure must know from their first day: `buyerPlace.postalCode` and those in `evidence` (cut to 3 characters), `paidWith.last4` (null it), `marketplace_customers.nameKey` and `emailKey`, `contactChange` (unset it), `contactFix.fromSealed` and `fromHash` (null them), `taxRecord.buyerTaxId` of a person, `refunds[].settledOutside.note`, `users_exports` (row and zip), `marketplace_returns.buyerTracking`, `marketplace_customers`, `marketplace_payees`, `users_emails`, `marketplace_requests.buyer` and `events[].by.id`.

A test creates one buyer with every kind of row, erases them, then searches the whole test database for the email, the name and the street as text. It must find none. That test is what keeps this list complete. **It can only be written after 9.3 row 9**, the list of every collection that can hold an email, a name or an address; that list is the first task of the package that fixes this table, not a step of somebody else.

Which half of it can be tried in Release 1 without the setting: everything here. Only `buyerErasedAt` closing the files, and the grants that end, wait for `revokeOnErasure`; it goes on for dev with this package, and live with the other settings of Release 1.

## 9. Checks before building, read only

Run on dev, then production, before the step that names them. D1: `npx wrangler d1 execute levuche-app-dev --remote --command "<sql>"`, production without `-dev`. Never print rows that hold words a buyer typed.

### 9.1 D1

```sql
-- Q1. Sites per seller. Expect 0 rows.
SELECT seller_ref, COUNT(*) AS sites FROM sites
WHERE seller_ref IS NOT NULL GROUP BY seller_ref HAVING COUNT(*) > 1;

-- Q2. Sites that should have a seller and don't.
SELECT COUNT(*) AS missing FROM sites s WHERE s.seller_ref IS NULL
AND EXISTS (SELECT 1 FROM sale_confirmations c WHERE c.site_id = s.id);

-- Q3. Deleted sites the purge would empty although they sold something.
-- Expect 0 waiting.
SELECT SUM(purged_at IS NULL) AS waiting, SUM(purged_at IS NOT NULL) AS gone
FROM sites WHERE status = 'deleted'
AND id IN (SELECT site_id FROM sale_confirmations);

-- Q4. First sign of an order per site, before 0094's backfill.
SELECT site_id, MIN(at) AS first_at FROM (
  SELECT site_id, event_at AS at FROM selling_events
    WHERE site_id IS NOT NULL AND order_id IS NOT NULL
  UNION ALL SELECT site_id, consented_at FROM buyer_consents
  UNION ALL SELECT site_id, created_at FROM tip_messages
  UNION ALL SELECT site_id, paid_at FROM service_orders WHERE paid_at IS NOT NULL
) GROUP BY site_id;

-- Q5. Reserved names somebody holds. Use the full list of 40-infra.
SELECT handle, kind FROM handles WHERE handle IN ('buyer', 'buyers',
  'purchase', 'purchases', 'library', 'account', 'accounts', 'earnings',
  'receipt', 'receipts');

-- Q6. Reports before and after 0096.
SELECT reason, status, COUNT(*) AS n FROM reports GROUP BY reason, status;

-- Q7. The rows 0097 copies, before and after.
SELECT (SELECT COUNT(*) FROM buyer_consents) AS consents,
  (SELECT COUNT(*) FROM selling_events) AS events,
  (SELECT COUNT(*) FROM tip_messages) AS tips,
  (SELECT COUNT(*) FROM service_orders) AS service_orders,
  (SELECT COUNT(*) FROM order_answers) AS answers,
  (SELECT COUNT(*) FROM service_mails) AS mails,
  (SELECT COUNT(*) FROM buyer_emails) AS emails,
  (SELECT COUNT(*) FROM buyer_email_recipients) AS recipients,
  (SELECT COUNT(*) FROM buyer_email_stops) AS stops;

-- Q8. Only at the move of 5.7, not SQL: node scripts/copy-selling.mjs <env>
-- --compare. Expect "same" for every table. It reads both databases.

-- Q9. Paid orders with no origin. Expect 0 after 1.13.
SELECT COUNT(DISTINCT e.order_id) AS missing FROM selling_events e
WHERE e.event = 'order.paid' AND e.order_id IS NOT NULL
AND NOT EXISTS (SELECT 1 FROM order_origins o WHERE o.order_id = e.order_id);

-- Q10. On levuche-app: sites and site_sellers that disagree. Expect 0.
SELECT (SELECT COUNT(*) FROM sites s WHERE s.seller_ref IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM site_sellers x WHERE x.site_id = s.id
      AND x.seller_id = s.seller_ref AND x.to_at IS NULL))
  + (SELECT COUNT(*) FROM site_sellers x WHERE x.to_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM sites s WHERE s.id = x.site_id
      AND s.seller_ref = x.seller_id)) AS wrong;

-- Q11. Origins that point at no site: two reads, as everywhere (4.3).
SELECT json_group_array(site_id) AS ids
FROM (SELECT DISTINCT site_id FROM order_origins);
-- then with that list as ?1. Expect 0 rows.
SELECT value FROM json_each(?1) WHERE value NOT IN (SELECT id FROM sites);

-- Q12. Selling rows without a seller. A day after 0097: 0.
SELECT (SELECT COUNT(*) FROM buyer_consents WHERE seller_id IS NULL)
  + (SELECT COUNT(*) FROM tip_messages WHERE seller_id IS NULL)
  + (SELECT COUNT(*) FROM service_orders WHERE seller_id IS NULL)
  + (SELECT COUNT(*) FROM order_answers WHERE seller_id IS NULL)
  + (SELECT COUNT(*) FROM buyer_emails WHERE seller_id IS NULL)
  + (SELECT COUNT(*) FROM buyer_email_recipients WHERE seller_id IS NULL)
  AS missing;
```

### 9.2 MongoDB

For a person or an audit script with access to one environment's database; Levuche's agents have none. Read only, counts and ids, no names or addresses. Ship them as `S/migrations/audit-selling-data.ts`, beside `audit-workspace-memberships.ts`, so the run-migration workflow can run them.

```js
// M1. Orders with a dispute; charges Stripe disputed twice need Stripe's list.
db.marketplace_orders.countDocuments({ dispute: { $ne: null } });

// M2. Sellers and their workspaces.
db.marketplace_sellers.aggregate([
  { $match: { 'subject.type': 'workspace', status: { $ne: 'closed' },
              windDown: { $exists: false }, deleted: { $ne: true } } },
  { $lookup: { from: 'workspaces',
      let: { w: '$subject.id' },
      pipeline: [
        { $match: { $expr: { $eq: [{ $toString: '$_id' }, '$$w'] }, deleted: { $ne: true } } },
        { $project: { _id: 1 } } ],
      as: 'live' } },
  { $match: { live: { $size: 0 } } },
  { $project: { _id: 1, status: 1 } },
]);

// M3. Paid orders without a tax record, a country record or who sold it. After 1.9: 0.
// An order of the last hour may still wait for Stripe (4.6, kind place).
db.marketplace_orders.countDocuments({
  paidAt: { $gte: ISODate('<1.9, UTC>'), $lt: new Date(Date.now() - 3600e3) },
  $or: [{ taxRecord: { $exists: false } }, { buyerPlace: { $exists: false } },
        { sellerAtSale: { $exists: false } }] });

// M4. What erasure left behind (8.4).
db.marketplace_orders.countDocuments({ 'buyer.email': null, 'buyer.name': null,
  $or: [{ 'receipt.to': { $type: 'string' } },
        { 'shippingQuote.address': { $type: 'object' } }] });
db.marketplace_coupon_redemptions.countDocuments({
  buyerId: /^erased-/, heldKey: /@/ });

// M5. Orders on limited items with no billing country. Paid ones must be refunded ones.
db.marketplace_orders.countDocuments({ 'lines.buyerCountries.0': { $exists: true },
  paidAt: { $type: 'date' }, buyerCountry: null, buyerCountryRefusedAt: null, total: { $gt: 0 } });

// M6. The indexes this plan counts on, and the ledger.
db.marketplace_orders.getIndexes().map((i) => i.name);
db.marketplace_sellers.getIndexes().map((i) => i.name);
// in the default database:
db.migrations_applied.find({ status: { $ne: 'succeeded' } }, { name: 1, status: 1, error: 1 });

// M7. Fans with more than one PayPal address over their programs.
db.marketplace_affiliates.aggregate([
  { $match: { paypalEmail: { $type: 'string' }, deleted: { $ne: true } } },
  { $group: { _id: '$userId', n: { $addToSet: { $toLower: '$paypalEmail' } } } },
  { $match: { 'n.1': { $exists: true } } }, { $count: 'people' } ]);

// M8. Order threads whose buyer is no longer the order's buyer.
db.message_threads.aggregate([
  { $match: { 'subject.kind': 'order', participants: { $elemMatch: { role: 'buyer', type: 'guest' } } } },
  { $lookup: { from: 'marketplace_orders',
      let: { o: '$subject.id' },
      pipeline: [
        { $match: { $expr: { $eq: [{ $toString: '$_id' }, '$$o'] }, 'buyer.type': 'user' } },
        { $project: { _id: 1 } } ],
      as: 'moved' } },
  { $match: { 'moved.0': { $exists: true } } }, { $count: 'threads' } ]);

// M9. Two living people with one address, whatever its case. Expect none.
db.users.aggregate([ { $match: { deleted: { $ne: true }, email: { $type: 'string' } } },
  { $group: { _id: { $toLower: '$email' }, n: { $sum: 1 } } },
  { $match: { n: { $gt: 1 } } }, { $count: 'addresses' } ]);

// M10. Double memberships, before the unique index.
db.workspaces_users.aggregate([ { $match: { deleted: { $ne: true } } },
  { $group: { _id: { w: '$workspace', u: '$user' }, n: { $sum: 1 } } },
  { $match: { n: { $gt: 1 } } }, { $count: 'pairs' } ]);

// M11. Orders without their number. After 1.19: 0.
db.marketplace_orders.countDocuments({ orderNumber: { $exists: false } });

// M12. Work that waits longer than a day: the hourly pass is stuck. One count for each kind
// of 4.6 but ship_by; here late and erase_contact. The others: ORDER_DUTIES with now less a day.
const day = new Date(Date.now() - 864e5);
db.marketplace_orders.countDocuments({ lateAnswer: null, shippedAt: null,
  lateNotices: { $elemMatch: { silence: 'cancel', answerBy: { $lt: day } } } });
db.marketplace_orders.countDocuments({ buyerErasedAt: { $lt: day }, 'buyer.email': { $type: 'string' },
  'dispute.status': { $nin: ['needs_response', 'under_review'] } });
```

### 9.3 Tried on dev by hand, once, before phase 1

| # | Do | Expected today |
|---|---|---|
| 2 | Dispute both payments of an order paid in parts | the order holds one |
| 3 | Seller writes on a guest's order; the buyer signs in and opens it | refused |
| 4 | Pay by card, by Link and by a wallet, no address asked | is there always a billing country? Not known; sets how often `source` is `card` |
| 7 | Open `/order` with a made-up 46 character token, on `levuche.page` and through `levuche.com/order` | "can't find that order", not an error |
| 8 | Restore last night's dev export into an empty database | counts equal `latest.json` |
| 9 (first task of step 1.6) | **List every tenant collection that can hold an email, a name, a street or typed words** (a script that reads the model files for such fields, then the dev database for `@`), and say for each what `scrubAccount` or `forgetCommercePerson` does today | the list, with a line for each |
| 10 | `explain` of every new query of 4.6 to 4.14 on a real MongoDB with 100,000 rows | an index is used; no COLLSCAN |

## 10. What a data reviewer verifies in each pull request

**Any pull request that touches data**

1. Which release is it: expand, move or contract? Would the version live now still work on the new schema, and the new code on the old one?
2. Every fact it stores is in section 2, once. A new copy names its owner and the code that repairs it.
3. New rows about a sale have `sellerId` or `seller_id`, and a test proves it isn't null. Every read of them filters by it, and a test with two sellers of one site proves that.
4. No email, name, street or typed words in a key, a log line, an event or a metric. No order link or token in a log.
5. What erases it, and after how long? The search test of 8.4 covers the new field.
6. The undo of section 5 was tried on dev, not only written.
7. Two calls at once: a test fires both and expects one row.
8. The workspace check comes first, and a test from another workspace gets nothing.

**Levuche/app**

9. New file with a free number. No edit of a file that reached dev. Columns only on `sites`, `versions`, `policies`, `service_orders`.
10. No `IN ('a', 'b')` on a word that can grow. Dates have 24 characters.
11. `delete-site.ts`: is a new table with `site_id` there on purpose, or left out on purpose? The test "a site that sold is never purged" still runs.
12. A selling table is reached through `sellingDb()`, never in one statement or one batch with a page table; a write over both: the selling group first, the page group last, safe to repeat. An id from outside is text of 1 to 64 characters: no `= 24`, no hex check.
13. An `UPDATE` or `DELETE` on an insert-only table is a bug, not a trigger to drop. An event's row is inserted after its work, never before.
14. `docs/DATABASE.md`, the `app-data` skill, backup tables and `docs/ROLES.md` changed in the same pull request.

**saas-os/os**

15. The registry entry is last, its name is new and dated, it can run twice, it skips databases without the collection, and `require` names its indexes. A unique one has its duplicate count in the pull request text: a refusal stops every later migration.
16. A feature on a unique index is behind a setting that is off, with the step "turn on after `succeeded`".
17. A unique index has its plain `{ key, deleted }` companion. A hand-written partial filter says `deleted: false`.
18. Order writes go through `withOrderRevision` or `mutate`. State changes have the old state in the filter.
19. Several writes: in the pull request text, one line per write, "if it stops here, then …". A test makes each later write fail.
20. No `enum` on a word list. No default that writes into old rows. `Mixed` fields are bounded by the route's schema.
21. New collection: name in `resources.ts`, permission, export, erasure, retention or "no expiry" with a reason.
22. `protected` fields are never written by `updateMany` or `findOneAndUpdate`.
23. Off by default, and another app's answers unchanged: the contract test proves both.
24. `buyerCountry` on a limited order comes from the billing address and nowhere else.
25. Nothing that decides on money or on a legal date reads a copy.
26. A new query on a partial index says the index's filter, and a test reads `explain` on a real MongoDB and finds no COLLSCAN.
27. No route finds a row by a token's hash. The link names the row, then the hash is compared in constant time.
28. A new duty of the hourly pass is a line in `ORDER_DUTIES` with its date, its index and its setting, never a worked-out field on the order; `explain` in the test.
29. A new field with a person's data is in 8.4's list and in the search test, in the same pull request.
