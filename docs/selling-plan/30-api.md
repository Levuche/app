# 30 API: every call, and every new one

Final contracts for the buyer and seller sides. 00-master.md wins over this file. Fields in a database belong to 31-data.md, words to 50-messages.md (this file names message ids), settings outside the code to 40-infra.md.

Code read on Dec 25, 2026: app dev 03861b2, os main 6a8a75ae, sdk main f68e596. Nothing here was run. INFERRED marks what follows from code but was not seen working. Changed after the first review round (00-master 2.2, M57 to M90) and the second (2.3, M91 to M100).

| Short | Means |
|---|---|
| `S/` | os/server/src/ |
| `SM/` | os/server/src/services/marketplace/ |
| `P/` | os/packages/shared/src/ |
| `MP/` | os/server/src/model/marketplace/ |
| `CMP/`, `UI/` | app/src/components/, ui/src/ |
| `SW/` | app/sites/src/, the public sites Worker |
| `BW/` | app/buyer/src/, the new buyer Worker |
| `LIB/` | app/src/lib/selling/ |
| `ME/` | `/api/v1/public/me/`, a person's session |
| `WS/` | `/api/v1/public/workspaces/{workspaceId}/`, a team member's session |
| `GUEST/` | `/api/v1/guest/{orgId}/`, usually with an order's link |
| `SRV/` | `/api/v1/server/commerce/`, Levuche's own key |
| `SRV/guest/orders/{id}` | the same routes as `GUEST/orders/{id}`, called by our server with key, order's link and the visitor's address (C37) |

Contents: 1 Ground rules · 2 Calls per screen · 3 Existing calls used · 4 Contracts C1 to C22 · 5 New contracts C23 to C63 · 6 Events · 7 Jobs · 8 Failures · 9 Permissions · 10 What gets stricter · 11 Order of work · 12 Who asked, where it is answered

Numbers. C1 to C22 keep their meaning from research/04. C23 to C39 are new BuildBase contracts. C40 to C51 are Levuche's own. C52 to C62 came with the review: C52 to C56 and C59 to C61 are BuildBase's, C57 and C58 are both sides', C62 is Levuche's. C63 came with the second round and is the website's. The number is the id for tickets and tests.

---

## 1. Ground rules

### 1.1 Who calls, and how they are known

| Caller | Address | Proof | Used by |
|---|---|---|---|
| Signed-in person | `/api/v1/public/*` | Header `x-session-id`; gate mounted at S/routes/v1/public/index.ts:1780 | Dashboard app, buyer Worker |
| Holder of an order's link | `GUEST/orders/{id}*`, and the same below `SRV/guest/orders/{id}*` (C37) | Header `x-order-token`, never the query (S/routes/v1/guest/index.ts:496). A wrong token and an unknown order answer the same 404 | Sites Worker, always by `SRV/guest/…`, so limits see the visitor. Other apps' browsers use `GUEST/…` |
| Member of a workspace | `WS/*` | Session, membership, and the permission named on the route (`workspaceGuard.requirePermission`, S/middleWares/workspaceGuard.ts:1322) | Dashboard app |
| Levuche's servers | `/api/v1/server/*` | `Authorization: Bearer <org key>`, an app-server key, and its role's grants per collection | App, sites Worker, website. **Never the buyer Worker** |
| Console | `/api/marketplace/*`, `/api/auth/settings*` | Console sign-in, or an admin key. An app-server key is refused here whatever its role (S/middleWares/routeScope.ts:12, :148) | The owner, by hand |

What follows from the last row and the two before it:

1. Levuche runs on app-server keys, so nothing its code needs may live only under `/api/marketplace`. Two calls break this today: the staff pause (LIB/pause-seller.ts:54, :139) and the fee schedule (LIB/fee-schedule.ts:8). C24 gives both a server route.
2. A browser never gets the org key, a BuildBase session id of the buyer site, or someone else's order token.
3. **Whose address is counted** (M71). BuildBase takes a visitor's address from us only on calls that carry the org key: `buyerIp` on server checkout (exists, S/routes/v1/server/commerce-guest.ts:60), and the header `x-buyer-ip` on `SRV/guest/orders/…` (C37). Anywhere else the header is ignored. So limits count people and orders, never our Worker.
4. **By seller, never by site** (M83). Every read of orders, buyers, requests, messages, answers, tips, stops and origins filters by `sellerId`. `workspaceId` and a site's id only say which door was used. `WS/` routes resolve it with `sellerOfWorkspace` (C18), so after a handover nobody reads the other owner's buyers. A test asks each list as the new and as the old owner.
5. **A right for each key** (M74). `SRV/` rows name the grant they need. Whatever only our staff may do asks for `marketplace_staff`, which stands on the dashboard app's key alone (C39). The public sites Worker's key can't do it, so a hole in a creator's page can't either. That key also has **no update on orders**: today that right would let it charge the rest of a deposit, mark a line done, end a membership, cancel a call without money back and ship or reject a return (commerce-orders.ts:141 to :170, commerce-subscriptions.ts:54, commerce-bookings.ts:59, commerce-shipments.ts:102, :211, all in S/routes/v1/server). What it needs for a buyer who holds a link asks for a grant of its own, `marketplace_order_links` (C37).

### 1.2 Headers

| Header | On | Rule |
|---|---|---|
| `x-session-id`, `x-order-token`, `Authorization` | calls | Credentials. Never logged, never in an address, never in a page |
| `x-buyer-ip` | calls below `SRV/guest/orders/` | The visitor's address as our edge saw it. Needed there; 400 when missing or not an address. Used for limits only, never stored or logged |
| `Idempotency-Key` | writes marked **key** | 1 to 255 printable characters (1.5) |
| `Idempotent-Replayed: true` | answer | The first answer again |
| `Retry-After` | answer 429, 503 | Whole seconds |
| `Cache-Control: private, no-store` | every answer about a person | The session gate sends it. New guest and server routes send it too |
| `x-buildbase-event`, `-event-id`, `-timestamp`, `-signature` | webhooks | 6.1 |

### 1.3 Sessions

| Session | Where it is kept | Lasts | May call |
|---|---|---|---|
| Creator | Cookie for all of levuche.com holding BuildBase's session id (app/src/lib/buildbase.ts, `SESSION_COOKIE_NAME`; `Domain=levuche.com`, app/docs/AUTH.md:43). A browser sends it to **every** name below levuche.com, so nothing we don't run may stand on one (M73, phase 0, 40-infra 2.1). Phase 2: host-only on app.levuche.com, and levuche.com asks C62 | 30 days | Everything that person may |
| Agent a creator approved | A BuildBase session of its own, with the mark `agentClient` (C59) | as its grant | Reads and drafts; lines marked A in 9.2 refuse it |
| Buyer site | `__Host-levuche_account` on buyer.levuche.com, BuildBase's session id sealed (M5; format in 40-infra 3.4) | 30 days, never past BuildBase's own end | Only C9's list |
| One seller's `/account` | `__Host-levuche_buyer` on that address: a sealed email, site id and, from phase 2, the time it was made (LIB/buyer-access.ts) | 30 days, or until "sign out everywhere" (C58) | Not a BuildBase session. The sites Worker asks with the org key |
| Order's link | The receipt | For ever, or until replaced (C12) | One order. After 24 hours it shows less: masked email, first name, city and country (M64, C27) |

"Recent sign-in" is BuildBase's `recentAuth`, 403 `reauth_required`. The way through: `POST /api/v1/public/session/reverify { returnUrl }` (S/routes/v1/public/session.ts:148) answers a hosted address, and the person comes back to `returnUrl` with `reverified=1`.

### 1.4 Errors

BuildBase body: `{ "error": true, "message": string, "code": string, ...details }` (SM/errors.ts, `sendMarketplaceError`). Account routes use lower-case codes. A program reads `code`. `message` is English for developers and is never shown to a person.

| Status | Means | Our screens |
|---|---|---|
| 400 | A field is wrong or unknown. Bodies are closed: an unknown field is refused (SM/order-schemas.ts) | Our bug: log the code, "That didn't go through" |
| 401 | No session, or it ended | Clear our cookie, sign in, come back to the same address |
| 403 | This role, client or seller may not | Say who can |
| 404 | Not there or not yours, never saying which | "We can't find that order" |
| 409 | It changed, or can't happen in this state | Read again, show how it stands |
| 422 | Understood, refused as asked | Point at the field |
| 429 | Too many | "Too many tries", the form kept |
| 502 | Stripe or PayPal refused | Say nothing changed, unless `outcomeUnknown: true` |
| 503 | Selling is off, or something is down. On our own Workers also: `WRITES_PAUSED` is on (1.8), then every write answers it and reading goes on | "We can't show this right now", Try again; paused: SB-12's busy page |

New codes. In `MARKETPLACE_CODE` (P/utils/commerce/marketplace.ts:844) unless marked "account".

| Code | Status | From | Shown on |
|---|---|---|---|
| `SELLER_HAS_ORDERS` | 409 | C1 | SS-21 |
| `SELLER_WINDING_DOWN` | 409 | C2: publishing an item, or taking back the end of a membership, while closing | SS-22, SB-51 |
| `CONFIRM_MISMATCH` | 422 | C2, C18 | the field |
| `DISPUTE_NOT_FOUND` | 404 | C3 | SS-20 |
| `REQUEST_NOT_FOUND` | 404 | C10 | SB-05b, SS-17 |
| `REQUEST_REFUSED` | 409 | C10, with `problem` | SB-05a |
| `LATE_ANSWER_REFUSED` | 409 | C30: already sent, refunded, or answered | SB-05 |
| `INVOICE_BY_EMAIL` | 403 | C27: the invoice by link after 24 hours, with `sentTo` | SB-05 |
| `FILES_TOO_LARGE` | 422 | C10, C11: over 25 MB together, or over 5 files (M39) | SB-05a, SB-05c |
| `REQUEST_STATE_CONFLICT` | 409 | C10, with `state`, `answeredBy` | SS-17 |
| `SELLER_PAYS_RETURN` | 422 | C10: a broken, wrong or not described item goes back at the seller's cost | SS-17 |
| `MISSED_ANSWER_REFUSED` | 409 | C55, with `why` | SB-05 |
| `NOT_READY` | 409 | C60: the rest of a deposit before the work is delivered | SS-09, SS-10 |
| `PARCEL_CHANGE_REFUSED` | 409 | C52, with `why` | SS-09 |
| `SELLER_DETAILS_NEEDED` | 422 | C54: legal name, or the address when goods are sold | SS-02 steps 4 and 5, SS-15 |
| `CONTACT_EMAIL_LATER` | 422 | C54: an email in the contact call before C27's codes exist | never: our form doesn't send one then |
| `NAME_NOT_ALLOWED` | 422 | C24: a shown name that reads like Levuche, a bank or support | SS-02, SS-15 |
| `COUNTRY_NEEDED` | 422 | C56 only. C14 takes a PayPal email alone and payments wait | SB-34 |
| `ORDER_LINK_LIMITED` | 429 | C12 | SB-05, SS-09 |
| `BUYER_EMAIL_LOCKED` | 409 | C13, with `problem`; `staff_only` means only we can do it | SS-09, SB-05 |
| `PAYOUT_DESTINATION_SHARED` | 409 | C14 | never |
| `CUSTOMER_NOT_FOUND` | 404 | C20 | SS-19 |
| `CLIENT_NOT_ALLOWED` (account) | 403 | C9 | never: a bug, one alert |
| `AGENT_NOT_ALLOWED` (account) | 403 | 9.2, lines marked A, with `personOnlyMoney` | the agent's own answer |
| `code_wrong`, `code_expired`, `email_unavailable`, `cooldown` (account) | 422, 422, 409, 429 | C16; the first two also C27 | SB-40; SS-15 |
| `export_running`, `payout_sending` (account) | 409 | C21 | SB-35, SB-36 |
| `OWNERSHIP_REFUSED` (account) | 409 | C18, with `problems[]` | SS-26 |
| `owns_selling_workspaces`, `open_selling_items` (account) | 409 | C1 | SS-25, SB-36 |
| `buyer_open_items`, `affiliate_balance_due` (account) | 409 | C21 | SB-36 |

### 1.5 Pressing twice

What exists (S/middleWares/idempotentRequest.ts, top comment): a key belongs to the tenant, route and caller; the body is hashed; only a 2xx answer is kept, 24 hours; the same key with another body is 422 `IDEMPOTENCY_KEY_REUSED`; while the first still runs, 409 `IDEMPOTENCY_IN_PROGRESS`.

| Rule | Detail |
|---|---|
| Who makes it | The screen, one per press, kept for retries of that press. A server-drawn form carries a random `nonce` made when it was drawn |
| "key" below | `idempotent()`, or `idempotent({ guest: true })`, after `validate` and before `auditCommerce` |
| 409 in progress | Ask again after 1 second, 5 times at most, then "This is taking longer than usual" |
| A refund that was refused | `POST …/refund`: BuildBase makes the refund's id from the key and keeps a refused one under it, so the same key answers 502 `REFUND_FAILED` for ever (`keyedRefund`, SM/sale-routes.ts:92; `alreadyMade`, SM/refunds.service.ts:899). **Try again: a new key** after 502 `REFUND_FAILED` or a refund that reads `failed`. **The same key** only after a time-out, a 409 in progress or `outcomeUnknown: true`. Calls that refund inside (C10, C2, C30, C55, C60) need no such care: they use a fixed refund id of their own, under which `refundOrder` answers the refund already made or takes the next attempt after a refusal (SM/refund-attempts.ts:29, :61) |
| 422 reused | Our bug: the key wasn't made from everything that was sent (C49). Read the order or the sale first; nothing found: a new key |
| The second guard | A key helps for 24 hours and one screen. Every change of state also has the state it expects in its filter, so of two people one wins |

Buying gets its key in C49.

### 1.6 Lists

`{ docs, totalDocs, limit, page, totalPages, hasNextPage, hasPrevPage, nextPage, prevPage, pagingCounter }`. `page` from 1, `limit` 1 to 100, 20 when left out. `sort` names one field from a closed list per route, with a leading minus for newest first. Lists that grow while they are read (messages) use `before` and `hasMore`, as threads do.

**New lists** (M86) answer `{ docs, next }` and take `after`: `next` is a short text made from the last row's sort value and id, null at the end; an unknown one is 400. No page numbers and no total. That is C3's lists, C10's, C20's, C25's `updatedSince`, C39's search, and `WS/sales` when it is asked with `after` (empty for the first page). Lists that exist keep page numbers for everybody who doesn't send `after`. `counts` are worked out up to 1,000 and answered as `{ n: 1000, more: true }`, shown as "1,000+".

### 1.7 Limits

| Where | Limit | Counted per | Set in |
|---|---|---|---|
| Any BuildBase call | 500 in 3 s | address | S/middleWares/rateLimit/index.ts:895 |
| Changes by a signed-in person | 60 a minute | person | exists |
| Guest writes and downloads on `GUEST/…`, straight from a browser | exists | the caller's address | `publicWriteLimiter` |
| The same on `SRV/guest/orders/…` (C37) | writes 10 a minute, downloads 30 a minute, changes 20 an hour | visitor (`addressBucket(x-buyer-ip)`), **and** the order: writes 20, downloads 60, changes 20 | C37 |
| Checkout started, before C38 | exists | visitor's address | SM/guest-checkout-limits.ts |
| Checkout started, with `checkoutLimits` on (C38) | visitor 10 a minute, 60 an hour, 200 a day; 20 more an hour after a passed check. Seller 300 an hour, 2,000 a day: **over it nobody is refused, a start needs a passed check**. The app's own number, 100,000 a day, refuses nobody: it alerts from 20% | visitor; seller | C38 |
| Open checkouts (C38) | 5 | buyer; a guest per email **and** visitor | P/utils/commerce/orders.ts; C38 |
| Stock and times held by unpaid checkouts (C38) | 2 at once, one time a day, a third of what's left but at least 1 | visitor and seller | C38 |
| Server key | by kind of call | key | C26 |
| Creators' addresses | `BUY_` 10, `DOWNLOAD_` 20, `ACCESS_` 5, `CLAIM_` 2, `FORM_LIMITER` 5, a minute | site and visitor | app/sites/wrangler.jsonc |
| Creators' addresses, phase 3 | `REQUEST_LIMITER` 10, `MESSAGE_LIMITER` 10, a minute | visitor and order | 40-infra 1.3 |
| Buyer site | `SIGNIN_LIMITER` 20, `PAGE_LIMITER` 120, `CHANGE_LIMITER` 30, `FILE_LIMITER` 20 (`/open/…`), a minute | visitor; session for changes and files | 40-infra 1.3, 3.1 |

Contracts add their own. A limit counts a person, an order or a seller, never our shared key. **No number for the whole app refuses a sale** (M72): it only raises an alert.

A visitor is `addressBucket(ip)`: an IPv4 address, or the /56 of an IPv6 one (os/packages/server-core/src/utils/tracking-ip.ts:59).

### 1.8 Switches (M26)

Everything other apps on BuildBase could notice is a setting, off by default. BuildBase production first with it off, then Levuche dev on, then the checks, then Levuche production on.

`MarketplacePolicies` (P/utils/commerce/owner-policies.ts:266) gains the keys below. Saved with `PATCH /api/marketplace/settings/policies` (S/routes/marketplace/index.ts:517); SM/settings.service.ts:860 already writes each key alone. Each needs a line in `DEFAULT_MARKETPLACE_POLICIES`, in `marketplacePoliciesOf`, in the schema and on the console's page.

| Key | Type and default | Contract | Phase |
|---|---|---|---|
| `checkoutLimits` | `{ enabled: false, sellerHour: 300, sellerDay: 2000, visitorMinute: 10, visitorHour: 60, visitorDay: 200, checkedHour: 20, appDayAlert: 100000, holds: false }` | C38; `holds` | 0; 1 |
| `windDown` | `{ enabled: false, finalAfterDays: 180, undoDays: 30, balanceDays: 90 }`. Until C2 is built, on means only: deleting what sold is refused (C1) | C1, C2 | 1 |
| `refuseTeamPurchases` | false | C4 | 1 |
| `recordTax`, `taxRuleVersion` | false, null | C5 | 1 |
| `sellerNotices`, `sellerNoticeSkipTypes` | false, `[]` | C6 | 1 |
| `buyerRefundEmails` | false | C7 | 1 |
| `restoreAccessOnFailedRefund` | false | C7 | 1 |
| `returnAppFeeOnLostDispute` | false. Levuche's own part of the fee; a fan's share goes back whatever it says | C3 | 1 |
| `maskOrderLinks` | false | C27: what a link shows after 24 hours | 1 |
| `cancelAfterSellerMove` | false | C36 | 1 |
| `depositAfterDelivery` | false | C60 | 1 |
| `sellerAtSale` | `{ enabled: false, addressForGoods: true }` | C54 | 1 |
| `reservedSellerNames` | `[]`; Levuche: `levuche`, `stripe`, `paypal`, `support`, `security`, `payments`, `bank` | C24 | 1 |
| `largeSellerCheck` | `{ enabled: false, country: 'US', sales: 200, gross: 500000, warnSales: 150, warnGross: 400000 }`, amounts in cents of USD | C61 | 1, before goods in production |
| `payoutDetailsOwnerOnly` | false | 10.3 | 0 (M53) |
| `hideAffiliateDestination` | false | 10.2 | 0 (M53) |
| `endMembershipsWithBuyer` | false | C19 | 1 |
| `revokeOnErasure` | false | C21 | 1 |
| `personOnlyMoney` | false. On: an agent's session gets 403 on every line marked A in 9.2 | C59 | 1 |
| `fanNotices` | false | C35, the F- emails | 2 |
| `sharedPayee` | false | C14 | 2 |
| `payeeDetails` | `{ enabled: false, taxForm: 'off' }`; `taxForm`: `off`, `ask`, `needed` | C56 | 2 |
| `replaceableOrderLinks` | false | C12 | 1 |
| `requests` | `{ enabled: false, answerDays: 7, silentDays: 14, doDays: 3, reopenDays: 30, returnSendDays: 14, returnRefundDays: 7, staffAlertDays: 3, windowDays: { problem: 14, notReceived: 30, damagedAfterSent: 44 } }`. `notReceived` counts from the day it should have come (`arriveBy`), not from sending | C10 | 3 |
| `guestMessages` | false | C11 | 3 |
| `buyerEmailCorrection` | `{ enabled: false, waitHours: 72, backDays: 30, fileDays: 14 }` | C13 (M60) | 3 |
| `customers` | false. On: a seller's answer has `buyer.key` and no `buyer.id`; off: as today, for ever | C20 | 3 |
| `ownerChange` | false | C18 | 4 |

Where each is stored: 31-data 4.18 lists the same names, types and phases. A test in os compares `DEFAULT_MARKETPLACE_POLICIES` with both tables.

The `terms` section gains `sellerScreens`: `{ order, booking, request, dispute, payouts, bank, selling, notices }`, https addresses that may hold `{workspaceId}`, `{orderId}`, `{requestId}`, `{disputeId}`. Buttons in seller emails use them; a missing one leaves the button out. It also gains `supportEmail` (from phase 0, for alerts and L- messages; the rest of these from phase 1) and `disputesInApp: boolean` (false), so S-20 and S-21 send an admin to the owner while only the owner can answer. All are stored in `marketplace_settings.terms` (31-data 4.18).

Not a marketplace setting: `access` on the sign-in client (C9), `strictSellingRoles` in workspace settings (C22), `multipleEmails` in sign-in settings (C16). Homes: 31-data 4.18.

No switch, because nobody else can notice: dispute rows, audit rows, the key ring, C24's reads, C26, C37 (new addresses), C39 (a new grant), C59's mark alone (what refuses it is `personOnlyMoney`), C34's event and list, `PUT …/templates/:id/content` (C27), new optional fields of a body.

Levuche's own switches (Worker variables, "on" or anything else; who turns each on: 40-infra 1.8): `CLOSING` (C43), `DISPUTES_LIST` (C3, Stripe's list on SS-20), `STAFF_ORDERS` (C48), `BUYER_ACCOUNTS` (SB-08, SB-09, on before `CLOSING`, M59), `ORDER_REQUESTS` (C42), `BUYER_SITE` (C41); the older ones (`SELLING`, `BUYER_EMAILS`, `OWNER_AFFILIATES` and the rest) stand in 40-infra 1.8 too. There is no setting that chooses a database: one database holds everything, and the selling tables are reached through `sellingDb()` (M93, 31-data 4.3).

Three more are set by hand in the dashboard, off as a rule, and never stand in a file or a database:

| Variable | Worker | `on` means |
|---|---|---|
| `WRITES_PAUSED` | app, sites | every POST, action and webhook answers 503 before it does anything, crons do nothing, reading goes on. For a restore, or the move of 31-data 5.7. An event refused here is sent again by BuildBase, else found by C51 |
| `EMAIL_TROUBLE` | sites, buyer | one line on SB-04, SB-08 and SB-30: our emails are slow. Changes no call |
| `ORDERS_RESTORING` | sites | an order BuildBase doesn't know answers 503 with "We’re putting some orders back" in place of 404 (SB-05), while BuildBase is put back from a copy (31-data 7.3) |

### 1.9 Changing a contract later

1. Additive only: new optional fields, routes, codes and words in open lists. Never a new meaning for an old name.
2. A reader ignores what it doesn't know. An unknown state shows as "Updated".
3. An object that is stored or sent in an event carries `v: 1`. A changed shape is `v: 2` beside it, both for 12 months.
4. `/api/v1` stays. A `/v2` only for a change that can't be added.
5. Bodies are closed, so BuildBase ships first, then the SDK, then Levuche. Levuche checks `features: string[]`, the switches that are on: added in phase 1 to `PublicSellingInfo` (SM/public.ts, answered beside the seller by `GET WS/selling`, SM/subject-routes.ts:118) and to C24's settings read.
6. A retired field stays, empty, for 12 months.
7. **One name, `state`** (M37). Every new collection, every new answer and every new event says `state`, also where the word is Stripe's own (disputes). Older objects keep the name they have: an order's `paymentStatus` and `dispute.status`, a seller's `status`, a return's `status`, an affiliate's `status`.

### 1.10 Audit rows

The console's security log ends after 730 days. `marketplace_events` (31-data 4.8) never ends: ids, words from a list and amounts, no names, addresses or free text. Each contract names its `type`. One helper, `appendCommerceEvent()`, runs **last**: main write, event, then the audit row. So a change without its row may have lost its event, and the hourly pass sends that again (6.1). A failure is logged and never stops the action (C28 alone is the other way round). `key` is unique, so a repeat adds nothing. Actors: `buyer`, `guest`, `seller`, `fan`, `staff`, `app_server`, `stripe`, `system`, `agent`.

### 1.11 What each new BuildBase route ships with

Schema in `SM/<area>-schemas.ts` · service without Express types · one handler mounted for each caller · OpenAPI entry (os/openapi/public-v1.json) · page in os/docs/content · SDK method, type and hook in the same release · event in `SYSTEM_EVENTS` with a label for the webhook screen · for a new collection: name, grants, export, erasure, retention · the tests the contract names. Not repeated below.

---

## 2. Calls per screen

**Order**: "then" waits, "with" runs at the same time. **Kept**: how long an answer may be reused; "live" means asked every time. Every call is made on our server, except inside the dashboard's SDK components, which ask BuildBase from the browser with the creator's own session, as today. D1 is a Levuche database. `GUEST/orders/…` in this table means the same path below `SRV/guest/orders/…` (C37).

### 2.1 Buyer side

| Screen | On open | On press | Kept |
|---|---|---|---|
| SB-01 Buy | D1: site, version, sale card, switches, closing. Then the item (`readItem`, SW/buy.ts) | Item again, then `SRV/guest/referrals/click` when there's a code, then `SRV/guest/items/{id}/checkout` **key** (C49) with `metadata` (C25), then D1: origin (C44), consent, tip, answers, then 303 | Item 60 s on open, live on press. The seller's name on it: C24, C54 |
| SB-02 Pick a time | As SB-01, with free times | Time read again, then as SB-01 with `slotStart`. 409 `SLOT_UNAVAILABLE` goes back to the times | Times 60 s, live on press |
| SB-03 Free download | As SB-01 | As SB-01. The answer has `url: null`: done at once | same |
| SB-04 Check your email | nothing | "Send it again": C42 `POST /buy/<block>/resend` → C13 `SRV/buyers/resend-receipts`, with the email and seller from the sealed cookie `__Host-levuche_claim`, which also keeps the time of the last press: under a minute nothing is asked and the page says so | |
| SB-05 Order page | `GUEST/orders/{id}`, with its booking for a call, with D1 (origin, custom work). Phase 3: with `GUEST/orders/{id}/requests` and `/thread/messages` | C42, one row per action | live. While `checkout` is `open` the page reloads twice, after 3 and 10 seconds, then waits for **Check again** |
| SB-05a Request form | `…/requests/options` (C10), closed kinds with their day too | files, then `POST …/requests` **key** | live |
| SB-05b Request | in SB-05's read | `reply`, `withdraw`, `escalate`, `reopen`, `sent` (C10); label: `/order/label` (C42) | live |
| SB-05c Messages | `…/thread/messages`, then `…/thread/read` | `POST …/thread/messages` **key** (C11) | live |
| SB-06 Cancel a booking | `…/booking` | `POST …/booking/cancel` **key** | live |
| SB-07 Move a booking | `…/booking`, then free times | `POST …/booking/reschedule`. It has no `idempotent` today (S/routes/v1/guest/index.ts:757): add it, **key** | live |
| SB-08 Sign in at one seller | D1 | Answer first, then `SRV/buyers/orders` with affiliates, then `/server/emails/send` (A-02). 10 asks an hour for one address, 5 from one visitor; past that, or when a link under 15 minutes old exists, the newest one is sent again, never none | |
| SB-09 Purchases at one seller | `SRV/buyers/orders`, with `SRV/affiliates` per program | Sign out: D1 only | live, 4 s |
| SB-10 A seller's program | `GUEST/affiliate-programs/{id}` | | 60 s |
| SB-11 Offline, closing, closed, removed | D1 | | live |
| SB-12 Error pages | nothing at all | | |
| SB-13 Policies as sold | `GUEST/orders/{id}` to prove the link, then D1 origin, then R2: Levuche's own texts `legal/<hash>.json`, a seller's `policies/<hash>.json` (C45) | | text 1 day in memory |
| SB-14 Report a site | D1 | D1, then the staff email as today. Offline, closing and closed sites too (D3) | |
| SB-15 Stop emails | D1 | D1 `seller_email_stops`, by seller | |
| SB-20 Join a program | `GUEST/affiliate-programs/{id}`, with `ME/affiliates?programId` when signed in | `POST ME/affiliates`, then D1 `fan_agreements`. Terms changed: C57 `agree`, for every program under the same terms | program 60 s |
| SB-30 Front, sign-in | the cookie | C41 `/sign-in`, hosted page, `callback`, which also makes the first `ME/orders` call for `joined` (C8) | |
| SB-31 Your purchases | `ME/orders?status=held&page&q&sellerId&kind&hasFiles`, then `STORES.stores(ids)` | A row goes to `/open/<id>`: `ME/orders/{id}`, then 303 to its `orderUrl` | live; STORES 60 s |
| SB-32 Sellers | `ME/sellers`, then STORES | | live |
| SB-33 Earnings | `ME/affiliates/summary` (C15), then STORES for the links, with `FAN_TERMS.due(session)` (C57) | F-07 on or off, all programs in one form: C35; agree to new terms: C57 | live |
| SB-33b History | `ME/affiliates/commissions`, with `/payouts` | | live |
| SB-34 PayPal address | `ME/affiliates/payout-destination` (C14) | `PUT` **key**, `retry` **key**; country and name: C56; 403 `reauth_required` goes through reverify and back | live |
| SB-35 Account | `/public/profile`, with `/public/sessions`, with `NEWS.list(session)` | `PATCH /public/profile`; `DELETE /public/sessions/{id}`; `POST /public/logout { all: true }` with `STORE_SESSIONS.endAll` (C58); `NEWS.stop`; `POST ME/export` (recent sign-in) | live |
| SB-36 Delete account | `ME/deletion` (C19, C21); save your files: `ME/orders?hasFiles=true`, then `ME/holdings?orderIds=` | `POST /public/account/delete` **key**, `…/delete/cancel` | live |
| SB-37 Requests, messages | `ME/requests?state&page`, with `ME/threads`, and `ME/orders?answer=due` for late parcels and missed calls | rows go to `/open/<id>?to=request` | live |
| SB-38 Signed out | nothing | `/sign-in` | |
| SB-39 Down, busy, off | nothing | | |
| SB-40 Second email | `ME/emails` (C16) | C16 | live |
| SB-50 Ticket · SB-51 Membership · SB-52 Course | C31 · C32 · C33 | same | live |

When BuildBase is down, the buyer site shows SB-39 or the screen's own words. No old list is kept: the Worker has no store (M5).

### 2.2 Seller side

First always `getSite(workspaceId)` (app/src/lib/sites.ts): session, `permissions/me`, site row.

| Screen | On open | On press | Kept |
|---|---|---|---|
| SS-01 Home, "To do" | C47 | links | live. BuildBase out: the rest of Home still draws |
| SS-02 Start selling | `GET WS/selling`; products too as soon as a seller exists, for drafts | `chooseSellerCountry` keeps the answer on the site (31-data 4.1); `POST WS/selling` **key** with name, legal name, address (C54); contact with its code (C27); `/session`; `/sync`; D1 consent; then `sites.seller_ref` (C44) | live |
| SS-03 Overview | `WS/sales/stats`, with `WS/sales?limit=5`, with C47 | | stats 5 minutes |
| SS-04 Products | `WS/items`, item types, D1 product checks (C50) | item writes, exist | live |
| SS-05 Sale card | D1, with `WS/items/{id}` | `POST /api/sites/{id}/sale-card`, exists | live |
| SS-06 See what buyers see | as SB-01, no press | | live |
| SS-07 Publish | checks in LIB/gates.ts | policy texts to the archive (C45), then publish | live |
| SS-08 Orders | `WS/sales` with C8's filters | CSV `GET /api/sites/{id}/orders`, which passes on `WS/sales/export` with the same filters (C8) | live. Ends the 1,000-order read (D37). The To do filter and its badge are one list: to ship, failed refund (C47) |
| SS-09 One order | `WS/sales/{id}`, with D1 (origin, custom work), with `…/disputes`, `…/shipments`, `…/returns`. Phase 3: with `WS/requests?orderId`, `…/thread` | refund **key** (C7); fulfil; ship; repair a parcel (C52); part charge (C60); paid another way, leave the bank's warning (C53); receipt again (C13); link (C12); email (C13); late (C30) | live |
| SS-10 Service orders | D1, with `WS/sales` | `POST /api/sites/{id}/requests/{orderId}`, exists. The address stays, only the screen moves | live |
| SS-11 Bookings | `WS/sales/bookings`, with `sort=start` and `orderId` (C8) | reschedule, cancel, attendance, exist; "I couldn't make it" in phase 3 (C36) | live |
| SS-12 Emails to buyers | D1, with buyers from `SRV/orders` | exist | live |
| SS-13 Affiliate programs | `WS/affiliate-programs…` (a fan's PayPal address never in it, 10.2) | exist; let back in: C35 | live |
| SS-14 Payouts, documents, bank | `POST WS/selling/session` | Stripe's parts. Open for closing and closed sellers (C3) | minutes |
| SS-15 Tax, shipping, details | `WS/selling/tax`, `/shipping`, `/invoicing` | `PUT` the same; contact: D1 `sites.legal`, then `PUT WS/selling/contact` and its code (C27); legal name and address: C54 | live |
| SS-16 Inbox | `WS/requests?state&kind&due&q&page`, with `WS/disputes?open=true`, with `WS/threads` | filters | live, again every 60 s in front |
| SS-17 One request | `WS/requests/{id}` | C10: one call for a yes, `answer-levuche` | live |
| SS-18 Buyers | `WS/customers` (C20), then D1 yes to news | CSV `WS/customers/export` | live |
| SS-19 One buyer | `WS/customers/{key}`, then D1 | block (C29) | live |
| SS-20 Bank dispute | `WS/sales/{id}/disputes`, then `WS/disputes/{id}` (C3) | Stripe's list in a frame (`DISPUTES_LIST`), or their Stripe; `POST WS/disputes/{id}/refresh` | live |
| SS-21 Close this site | `WS/selling/open-items` (C2) | server action `closeSite` (C43) | live |
| SS-22 Closing, closed | same, with D1 | `undoCloseSite` | live |
| SS-23 Emails you get | `WS/selling/notifications` (C6) | `PUT` | live |
| SS-24 Settings | D1 | exist | |
| SS-25 Delete an account that sells | `ME/deletion` | C1 | live |
| SS-26 Hand a site over | `WS/ownership` (C18) | offer, cancel | live |
| SS-27 Team | members, exist | role change, exists | live |
| SS-28 No site | sites, exist | | |
| SS-29 Staff | C48, C39 `find` | C10 staff part, C28, C39 | live, logged |

---

## 3. Existing calls we use

All 343 BuildBase calls with fields, codes and lines: research/04-backend.md, "Appendix: every endpoint". Here only what the screens rest on.

| Area | Calls | Where |
|---|---|---|
| Sign-in | `POST /api/v1/auth/request` (closed body: orgId, clientId, redirect, state, locale, loginHint and a few more) · `POST /api/v1/auth/token` · `POST /public/logout` · `/public/sessions` · `POST /public/session/reverify` | S/routes/v1/auth/index.ts:726, :336 · S/routes/v1/public/index.ts:1437 · sessions.ts:24, :42 · session.ts:148 |
| Account | `/public/profile`, `POST /public/profile/email`, `/confirm` · `POST /public/account/delete`, `/cancel` · `GET ME/deletion` | S/routes/v1/public/profile/index.ts:351 · account.ts:82, :89 · me/index.ts:1354 |
| Buyer | `GET ME/orders`, `/{id}`, `/{id}/invoice.pdf` · `ME/holdings` | S/routes/v1/public/me/orders.ts:39, :61 · me/holdings.ts |
| Fan | `ME/affiliates`, `/commissions`, `/payouts` · `PUT …/{id}/payout-method` | S/routes/v1/public/me/affiliates.ts:128, :184 |
| Guest order | read, `/downloads`, `/invoice.pdf`, `/subscription/cancel`, `/parts/{index}/pay`, `/booking`, `/booking/cancel`, `/booking/reschedule`, `/returns` | S/routes/v1/guest/index.ts:496 to :800 |
| Threads | `POST ME/orders/{id}/thread`, `ME/threads…` · `WS/threads…`, `POST WS/sales/{id}/thread` | S/routes/v1/public/me/messages.ts:65 to :114 · workspaces/threads/index.ts |
| Sales | `WS/sales`, `/{id}`, `/export`, `/stats` · refund :344 · fulfil, shipments :365, returns :395 to :418, parts, bookings | S/routes/v1/public/workspaces/sales/index.ts:146 to :470 |
| Selling | `WS/selling`, `/session`, `/sync`, `/tax`, `/shipping`, `/invoicing` | S/routes/v1/public/workspaces/selling/index.ts |
| Server | `POST SRV/guest/items/{id}/checkout` · `SRV/guest/referrals/click` · `GET SRV/buyers/orders` · `SRV/orders`, `/{id}` · `SRV/affiliates` · `POST /api/v1/server/emails/send` | S/routes/v1/server/commerce-guest.ts:79 · commerce-buyers.ts:58 · commerce-orders.ts · emails.ts |
| Levuche app | `POST /api/webhooks/buildbase` · `GET /api/sites/{id}/orders` · `POST /api/sites/{id}/requests/{orderId}` · `POST /api/sites/{id}/sale-card` · `GET /api/selling/fee-schedule` · `GET /api/calendar/{code}/bookings.ics` | app/src/app/api/… |
| Sites Worker | `/buy/<block>` · `/order` and its six parts · `/access` · `/account` · `/affiliates` · `/_health` | SW/serve.ts:1123, :1190, :1405 to :1470, :1560 |

---

## 4. Contracts C1 to C22

Every contract: what's missing, routes, bodies, errors, writes in order, events, emails, audit, limits, files, tests. "Seller" is the BuildBase row `marketplace_sellers`, one per workspace. Times are ISO in UTC. Amounts are whole minor units beside a lower-case currency.

Permission names are short: `selling:view` is `workspace:selling:view`. `selling:orders` and `selling:respond` are new and arrive with C22 step 2 in phase 3. Until then a route marked with them asks for `selling:view` and `selling:manage`.

Every `WS/` route finds its seller with `sellerOfWorkspace` and filters by `sellerId` (1.1, point 4). Every `SRV/` row names a grant; "staff" means `marketplace_staff` (C39).

### C1 Closing the seller when its workspace or owner goes

Phase 1 · setting `windDown` · os#3274, os#3263 · SS-25, FL-18

**What this adds.** `deleteWorkspace` (S/controller/workspace/workspaces.controller.ts) also closes the seller and archives its items, as it already does for a seller that is a person (SM/erasure.service.ts).

| Call | Who | Change |
|---|---|---|
| `DELETE /api/v1/public/workspaces/{id}` (S/routes/v1/public/workspaces/index.ts:1505) | owner | 1. No seller, or one that never had a paid or free order: open checkouts ended with `letGoOfStaleCheckout`, archive items, close the seller row (reason `workspace_deleted`), delete as today. A checkout paid in that second is an order: go on with 2. 2. A seller with orders: 409 `SELLER_HAS_ORDERS` `{ openItems, closesAfter }`. 3. Same with `?closeSelling=true`: start C2, reason `workspace_deleted`, answer 202 `{ closing: true, closesAfter }`. The workspace stays |
| Console delete of a workspace | app owner | Same three |
| `POST /api/v1/public/account/delete`, `DELETE /api/v1/public/me` | the person | Body gains `closeSelling?: boolean`. Owns a workspace whose seller has orders, field missing: 409 `owns_selling_workspaces` `{ workspaces: [{ id, name, openItems, closesAfter }] }`. With it, but something **that blocks** still open: 409 `open_selling_items` `{ blocking: [{ kind, why, n }] }`. With it and nothing that blocks: the deletion is planned, and **nothing closes yet** |
| Block a person (S/services/user/block.service.ts:115) | app owner | Pauses each seller of a workspace they own, reason `owner_blocked`. Unblocking doesn't resume them |

An owner may leave while the 180 days run: nobody can be made to keep an account half a year for a dispute that may never come. Other admins stay and can act; with none, the app owner acts in the console.

**What blocks the owner's leaving** is what a buyer still waits for (a refunded, lapsed or lost line doesn't count: 31-data 4.5, `linesOwed`): every `why` of C2 but `balance`, `fans_owed`, `with_bank`, `on_the_way` and `checkout_open`. Those five wait on a bank, a carrier, a fan or a clock, not on the owner. They hold back only the end of the close.

**When it starts.** At the press only the checks above run, and the sites stay as they are for the 7 days: "Keep my account" must cost nothing, and a close for `owner_deleted` can't be undone. On the day, first step of the scrub: the checks again. Something that blocks came in between: the deletion waits and looks again each hour, `scheduledFor` moves on, `GET ME/deletion` says what it waits for (C19), and SB-36 and SS-25 show it. Nothing blocks: C2 starts with reason `owner_deleted`, then the account goes.

**An owner with a team.** Today a workspace with other members refuses the deletion at once (`ownedWorkspaces` marks it `blocking`, `refuseOwned` throws `owns_workspaces`, S/services/user/account-deletion.service.ts:176, :212). New: a workspace whose seller ever had an order, asked with `closeSelling: true` and with nothing that blocks, isn't counted by `refuseOwned` for its **members**, and `scrubAccount` leaves it out of the list it deletes. A running plan still blocks. So the admins stay, act and get S-44.

**No living owner.** `isOwner` is answered true to admins for payouts, bank account and documents of a seller with `windDown` whose owner's account is gone (10.3). Else a bank account that fails could never be put right and refunds would stop. For all else (undo, handover, terms) nobody is the owner.

**The workspace of a deleted owner** is kept, `createdBy` unchanged (there is no `ownerId`, M42), the owner's membership removed. The hourly pass soft-deletes it when the seller is closed and no member is left. `workspace.deleted` is sent then and only then.

**Writes, in order**, each checking its own state so any stop can be run again: 1 seller `windDown`, or `status: closed` · 2 items archived, `archivedBy: 'wind_down'`, `archivedFrom` · 3 open checkouts ended (`letGoOfStaleCheckout`) · 4 memberships set to end at the period's end · 5 affiliate programs off, owed shares stay · 6 calendar links forgotten · 7 event · 8 the delete, when allowed.

**Before closing exists** (Release 1: C1's cases 1 and 2 are built, C2 and `closeSelling` are not). `windDown.enabled` then does this and nothing else:

| Asked | Answer |
|---|---|
| Delete a workspace that never had a paid or free order | case 1: open checkouts ended, items archived, seller row closed, deleted |
| Delete one that sold, with or without `closeSelling` | 409 `SELLER_HAS_ORDERS` `{ openItems: null, closesAfter: null }`. Nothing is written |
| The owner deletes their account, with or without `closeSelling` | 409 `owns_selling_workspaces` `{ workspaces: [{ id, name }] }`. Nothing is planned. The SDK of today doesn't know this code and shows the server's `message` as it is (sdk/src/providers/workspace/ui/DeleteAccountSection.tsx:113), so the message says all of it: `People bought something from "{name}", so your account can't be deleted yet. Write to the team behind this app.` |
| A person is blocked | their sellers are paused, as in the table |
| `WS/selling/wind-down`, `open-items` | not there: 404 |

So no `windDown` is ever written, no hourly step runs, no event or email goes, and no site is "closing". The app says "write to us" (SS-24, SS-25), and our staff close by hand in the console. `closeSelling: true` starts to mean something on the day C2 ships; the setting stays on over that day.

**Asked before the app deletes a site** (Release 1). Levuche's delete is a soft one: the site is off at once, the workspace goes 30 days later (app/src/lib/delete-site.ts). So the app needs a call that ends open checkouts and deletes nothing:

| Call | Who | Body | Answer | Errors |
|---|---|---|---|---|
| `POST WS/selling/stop-unsold` **key** | owner, a person | `{}` | no seller, or no paid or free order: every open checkout ended with `letGoOfStaleCheckout`, 200 `{ sold: false, ended: number }`. Safe to repeat | sold, or a checkout was paid in that second: 409 `SELLER_HAS_ORDERS` · Stripe can't say: 502, ask again · 403 |

It archives nothing: a deleted site can be brought back for 30 days, and its products must come back with it. They are archived when the workspace itself goes (case 1). Between the two nobody can open a checkout through Levuche, because the sites Worker refuses a deleted site; an order that came all the same is caught by C43's "late order on a deleted site". **Setting:** `windDown`; off: 404, and the app deletes as today.

New `closeCommerceForDeletedWorkspace(orgId, workspaceId, actor)` beside `closeCommerceForDeletedPerson` (SM/erasure.service.ts:914). Answers `{ state: 'none' | 'closed' | 'closing', sellerId, openItems }`. Safe to run twice.

- **Events:** `seller.closing`, or `seller.status_changed` with new `SELLER_STATUS_REASON` words `workspace_deleted`, `owner_blocked` (P/utils/commerce/marketplace.ts:177). **Emails:** none by BuildBase. Levuche sends S-44 when the owner is gone, else S-40 (C43).
- **Audit:** `seller.closing`, `seller.closed`. **Limits:** none. **key** on the account delete.
- **Backfill:** `server/src/scripts/report-orphan-sellers.ts`, read only: sellers whose workspace is already deleted. After the owner's yes, a second run closes them.
- **Files:** os: workspaces.controller.ts, workspaces/selling/index.ts (`stop-unsold`), erasure.service.ts, sellers.service.ts, account-deletion.service.ts (`refuseOwned`, `ownedWorkspaces`, the scrub's `deleteWorkspace` call at :391), waiting-workspaces.service.ts:66, claimable-holder-release.service.ts:42, block.service.ts, marketplace.ts. sdk: `deleteWorkspace`, `deleteAccount`. app: app/src/lib/sites.ts:173 (stop swallowing the error: log it, keep the row).
- **Errors:** the 409s of the table; 403 for someone who isn't the owner; 422 `CONFIRM_MISMATCH` as today; 502 when Stripe can't end a checkout: nothing deleted, try again. For that `letGoOfStaleCheckout` answers `'ended' | 'paid' | 'unknown'` from now on; today it logs and returns nothing (SM/orders.service.ts:1010), so nobody could know. `unknown` = 502; a bank debit that is still being processed (up to 14 days) counts as `unknown` too.
- **Tests:** Release 1, setting on, C2 not there: sold is 409 with and without `closeSelling`, and no row changed · `stop-unsold` ends an open Stripe page and leaves the items on sale · a checkout paid in that second: 409, the order is kept · a workspace that never sold deletes · one that sold answers 409 and, after `closeSelling`, an item can't be bought · run twice, one event · an owner with a booking to come gets 409 · with nothing that blocks they go, the workspace stays, the order link still opens · an owner with one admin deletes: the admin still refunds and opens the bank screen · a balance of $3 and a fan without an address stop nobody · planned, then "Keep my account" on day 2: the site still sells · a dispute opened on day 5: day 7 waits, `ME/deletion` says why · each write made to fail in turn leaves nothing for sale.

### C2 Closing a seller that has sold

Phase 1 · setting `windDown` · SS-21, SS-22, SB-11, FL-17

**State.** `windDown` on the seller, shape in 31-data 4.5. Not a `status`: Stripe's sync writes that one.

| `windDown.state` | Seller `status` | Buying | Refund, ship, deliver, bookings, requests, disputes, payouts, messages |
|---|---|---|---|
| absent | any | as today | as today |
| `closing` | unchanged | refused, `SELLER_CANNOT_SELL` | all work |
| `closed` | `closed` | refused | all work, for ever. Stripe's screens for payments, payouts, documents still open (C3) |

`sellerAbilities` (P/utils/commerce/marketplace.ts:764) answers `canSell: false` while `windDown` is there, and leaves `canGetPaid` alone. The SDK holds the same function: change both in one release.

| Call | Who | Body | Answer | Errors |
|---|---|---|---|---|
| `GET WS/selling/open-items?for=close\|todo` | `selling:orders` | | below | 404 `SELLER_NOT_FOUND` |
| `POST WS/selling/wind-down` **key** | workspace owner, a person, never an agent's session | `{ confirmSellerId: string, bookings: 'keep' \| 'cancel_and_refund', memberships?: 'at_period_end' \| 'now' }`, kept as `windDown.bookings` and `windDown.memberships` | `{ seller, openItems }` | 404 · 422 `CONFIRM_MISMATCH` · 403. **Never `SELLER_TERMINAL`**: a seller Stripe rejected, who disconnected or whom the console closed (os/packages/shared/src/utils/commerce/marketplace.ts:162) must be able to close too, or the owner can neither close, delete the site nor leave |
| `POST WS/selling/wind-down/undo` **key** | same | `{}` | `{ seller, itemsBack: number, itemsNotBack: [{ id, title }] }` | 409 `SELLER_STATE_CONFLICT`, `why: 'not_closing' \| 'undo_over' \| 'closed' \| 'not_yours' \| 'busy'` |
| `POST SRV/sellers/{sellerId}/wind-down`, `/undo` **key** | staff (C39) | `{ staffRef, note, bookings, memberships? }`; undo `{ staffRef, note }`. Reason always `platform` | same | same |
| `POST SRV/sellers/{sellerId}/close-abandoned` **key** | org key, `marketplace_sellers` update. For the public sites Worker (C43, C51), whose key has no staff grant | `{ workspaceId }`. **Only** a seller of that workspace whose items are all archived. Nothing to choose: reason fixed `owner_deleted`, bookings `cancel_and_refund`, memberships `now` | `{ seller, openItems }`; already closing: 200 as it stands | 404 · 409 `SELLER_STATE_CONFLICT`, `why: 'items_live'` |
| `POST /api/marketplace/sellers/{id}/wind-down`, `/undo` | console, sellers update | same | same | same |

A second `wind-down` while closing answers 200 with the state as it stands. `confirmSellerId` stops a stray call; the person types the site's address, which Levuche checks (C43). No fresh sign-in is asked (11's SS-21): the owner can take it back for 30 days.

```json
{ "state": "open", "everSold": true,
  "lastPaidAt": "2027-03-02T10:00:00.000Z", "reversibleUntil": null, "closesAfter": "2027-08-29T10:00:00.000Z",
  "counts": { "orders": 1, "shipments": 2, "bookings": 1, "subscriptions": 0, "requests": 1, "disputes": 0, "payouts": 1 },
  "first": { "orders": [ { "id": "…", "orderId": "…", "title": "Logo design", "why": "to_deliver", "dueAt": "2027-03-09T00:00:00.000Z", "yours": true } ],
             "shipments": [], "bookings": [], "subscriptions": [], "requests": [], "disputes": [], "payouts": [] },
  "affiliateOwed": [ { "currency": "usd", "amount": 540 } ],
  "checkedAt": "2027-03-03T09:00:00.000Z" }
```

| Count | Counts | `why` |
|---|---|---|
| orders | open checkouts; lines not delivered **that still count**: `refunded` and settled outside less than the line's total (a free line: the order isn't canceled), no dispute lost, `buyerErasedAt` empty; parts that read `due`, `failed` or `charging`, never `canceled`; refunds pending or with `outcomeUnknown`; **refunds owed**: every row of `windDown.refunds` that isn't `sent`, and every refund of an order whose newest attempt reads `failed` or `canceled`, unless it was settled another way (C53). One function, `linesOwed(order)` (31-data 4.5), here, in `for=todo`, in the ship reminder and in SS-08 | `checkout_open`, `to_deliver`, `part_due`, `refund_pending`, `refund_failed` |
| shipments | lines that count with units not sent; parcels on their way, **until 60 days after `arriveBy`** (or after sending when there is none): a parcel sent by hand reads `in_transit` until somebody presses Mark delivered, and with the owner gone nobody can; after that it is only shown; parcels that read `returned` or `failure` with no refund and no second parcel | `to_send`, `on_the_way`, `came_back` |
| bookings | confirmed and still to come, or waiting for an answer; paid after the time filled up | `upcoming`, `to_answer`, `overbooked` |
| subscriptions | not ended | `live`, `unpaid` |
| requests | live returns; from phase 3 live requests | the state |
| disputes | no outcome yet | `needs_answer`, `with_bank` |
| payouts | Stripe balance pending or available above 0, but at most 90 days after the last payment (`balanceDays`): a sum below the bank's least payout never reaches 0; after that it is only shown · below 0 · a failed payout · fans' shares not paid | `balance`, `negative`, `failed`, `fans_owed` |

`first` holds 10 each, soonest first. `for=todo` leaves out what nobody has to do: `checkout_open`, `on_the_way`, `with_bank`, `balance`, `fans_owed`, `live`, and bookings more than 7 days away; `refund_failed`, `negative` and `came_back` stay in. Each row of `first` has `yours: boolean`: false when nobody on the site can do anything about it, so SS-21 writes "Nothing for you to do". "Owed" shares wait for a fan's PayPal address, so a fan who never gives one would hold a site open: `fans_owed` stops counting 180 days after the last sale and the debt stays with the program.

**At the press**

| # | Write | If it stops here |
|---|---|---|
| 1 | `windDown = { state: 'closing', reason: 'owner_closed', by, requestedAt, reversibleUntil: +30 days, closesAfter, nextCheckAt: now, refunds: [] }`, filter: no `windDown`, whatever `status` is. Nothing ever paid (only free claims): `closesAfter` = `reversibleUntil`, or `requestedAt` where there is none | Nothing sells from now. The pass does the rest |
| 2 | Live items archived, `archivedBy: 'wind_down'`, `archivedFrom` = the state they had | 1 already refuses them |
| 3 | Each open checkout ended with `letGoOfStaleCheckout(orgId, row)` (SM/orders.service.ts:1010): it ends **Stripe's page** first, and keeps an order that was paid in that second. Not `expireOrder` (:946), which only writes our row while Stripe's page can still be paid | They end by themselves in 30 minutes |
| 4 | Memberships: `cancelItemSubscription(…, 'at_period_end')`, or with `memberships: 'now'`: first a row in `windDown.refunds`, then `cancelItemSubscription(…, 'now')`, then the refund. `cancelItemSubscription` itself gives nothing back (SM/subscriptions.service.ts:2681). Reason `seller_closed` | pass |
| 5 | `cancel_and_refund`: for each call to come, first a row in `windDown.refunds`, then `cancelBooking(…, { refundId })`, which passes the id on to its refund (new option; today the refund gets a new id each time) | pass; each cancels once |
| 6 | Affiliate programs `active: false`, `endedBy: 'wind_down'`, `endedAt` (31-data 4.11). Once the undo time is over they are paid without the least amount (M99, C15): no new sale can ever fill it up | pass |
| 7 | Event `seller.closing`, then the audit row | pass sends it again when the audit row is missing (6.1) |

**Money the close owes.** `windDown.refunds: [{ kind, id, orderId, lineKey, paymentId, amount, state, at }]`, `kind` `booking`, `subscription` or `line`, `state` `due`, `sent` or `failed`, written **before** the cancel. Without it a call that is canceled on an empty balance is lost: `cancelBooking` flips the booking first, then swallows the refund's error (SM/bookings.service.ts:1550, :1588), and a second run finds it canceled and does nothing. Each pass takes every row that isn't `sent`: cancels what isn't canceled yet, then `refundOrder` under the fixed id `wind-down-<id>` (the call or membership; for kind `line` `wind-down-<order>-<line>`, 31-data 4.5), which answers the refund already made or tries the next attempt (1.5). It runs as the seller with `policy: true`, a staff's close as `app_server`. `sent` is written when the refund reads `succeeded` (`order.refund_settled`, C7).
**Nobody left to deliver.** A close by staff, or for `owner_deleted` or `workspace_deleted` with no admin left, can't wait for a seller: the pass writes a row of kind `line` for each line that counts and was not sent 30 days after the later of `shipBy` and `promisedBy`, or not delivered 90 days after it was paid (custom work is promised within 60 at most), and refunds it in full. A close by an owner who is still there never does: `to_deliver` keeps the site open until they deliver or turn it down, and L-04 tells staff after 30 days.
**The unused part** of a membership: last payment of the running period × time left ÷ length of the period, in seconds, rounded down to the smallest unit, and never more than what is left of that payment. Nothing for a trial or a period that wasn't paid.
**Memberships stay ended.** `resumeItemSubscription` (:3250) looks at nothing of the seller today, so a member could switch renewal back on and the count would never reach 0: it answers 409 `SELLER_WINDING_DOWN` while `windDown` is there, and `can.resume` is false in the member's answer. After an undo it's allowed again.

**Undo:** state `closing`, reason `owner_closed`, before `reversibleUntil`; staff (`SRV/…/undo`) also a close of their own, reason `platform`, until it is `closed` (SS-29). It takes the pass's lock of this seller first; held: 409 `why: 'busy'`, try again. Unset `windDown` · bring back only items with `archivedBy: 'wind_down'`, by the new system action `restore`: `archived` → `archivedFrom`, with today's checks for a publish when that is `published` or `unlisted`. A normal publish can't do it: `nextItemStatus` answers null for an archived item (os/packages/shared/src/utils/commerce/statuses.ts:55). One that fails its checks stays archived and is in `itemsNotBack` · programs it stopped on again, `endedBy` taken away · event `seller.reopened`. Cancelled bookings and memberships don't come back.
Every step of the pass asks for the same `windDown.requestedAt` again in its filter, just before it writes, so a step that began before the undo changes nothing after it.

**The end:** the hourly pass, one lock per seller. Every count 0 and now past `closesAfter` (the later of last payment + 180 days and `reversibleUntil`): `windDown.state: 'closed'`, `closedAt` and `status: 'closed'` in one write, through the path that leaves Stripe open (`closeSellerForDeletedAccount`, SM/sellers.service.ts:766), reason `wound_down`. Never `closeSeller` (:710): it closes the Stripe account. A refund or dispute after that works and opens nothing again. A seller already terminal for another reason keeps its `status`; only `windDown.state: 'closed'` and `closedAt` are written. A request that waits with Levuche (`escalated`) holds the end, so it is sorted by age for staff and L-01 goes again after 3 days (section 7).

- **Stripe's missed events.** `accounts()` (S/controller/marketplace/sellers.controller.ts:76) skips closed sellers and stops at 1,000. Page through all, and add sellers closed in the last 540 days. Whatever the setting says.
- **Events:** `seller.closing`, `seller.reopened`, `seller.closed`, and `seller.status_changed` for the last one. **Emails (M9):** BuildBase sends **no** email that says the site is closing: S-40 to S-44, B-50 and L-04 are Levuche's (C43), and `selling:status` stays quiet while `windDown` is there. What the close itself causes keeps its own message from BuildBase: B-34 for a canceled call, B-88 for a membership that ends, F-15 to fans (C35). **Audit:** `seller.closing`, `seller.close_undone`, `seller.closed`. **Limits:** 5 a day per seller.
- **Files:** os: new SM/seller-wind-down.service.ts (`openItems`, `startWindDown`, `undoWindDown`, `runSellerWindDown`), workspaces/selling/index.ts, S/routes/v1/server/commerce-sellers.ts (C24), S/routes/marketplace/index.ts:781, sellers.model.ts, sellers.controller.ts, marketplace.ts, vendors/bullmq/queue/stripe/connectReconcile.ts:133. sdk: `SellingApi.openItems`, `.windDown`, `.undoWindDown`, `useSellerOpenItems`, `sellerAbilities`. app: C43.
- **Tests:** one item of each kind counts · 10 calls canceled on an empty balance: 10 refunds owed, `refund_failed` counts, money added, the next pass sends each once, then the close can end · a member can't resume while it closes · refund an undelivered service, an unsent parcel, let a deposit lapse: every count 0 · a parcel without news: held open for 60 days after `arriveBy`, then not · `close-abandoned` with one live item: 409; with the sites Worker's key and all archived: closing, reason `owner_deleted` · an owner gone, a service never delivered: refunded on day 91, the close ends · a closed site, a fan with $8 under a least amount of $25: paid on day 31 · each of the four terminal statuses closes · undo with one published, one unlisted and one item in review: each back as it was · undo while the pass runs: 409 `busy`, then works · two sellers closed in the same millisecond · a checkout opened before and paid after is kept and can be refunded · pressed twice, one event · an admin gets 403 · undo on day 30 works, on day 31 answers `undo_over` · an item the owner archived before stays archived after undo · test clock: closed at 180 days, not at 179 · refund and Stripe screens work after closed.

### C3 Answering a bank dispute

Phase 1 · settings `sellerNotices`, `returnAppFeeOnLostDispute` · M10, M24 · SS-20, FL-11 · os#3280

**1. Rows** (M68). One row per dispute **and order**: unique on `{ stripeDisputeId, orderId }`. A cart pays several orders with one charge, and `recordDispute` already runs `recordDisputeOn` on each of them (SM/refunds.service.ts:2153, :2187), so one row a dispute would throw on the second. `amount` is this order's share: the dispute's amount × the order's part of the charge, the last one takes the rounding; `chargeAmount` is the whole. Fields: 31-data 4.7.
`recordDisputeOn` upserts the row first. **The row decides:** the upsert changed nothing (same state, or an older event after its close): stop, no copy, no email, no share held. Changed: write the copy on the order as today, which is always the open dispute due soonest, else the one closed last. Today another dispute's id counts as newly opened (:2216 on), so a late event of a closed dispute A would open A again on the copy while B runs.
**An inquiry** (Stripe's `warning_…` words; the bank only asks) holds nothing: no request goes `on_hold` (C10), a refund is allowed and usually ends it (`chargedBack` is false for it, os/packages/shared/src/utils/commerce/orders.ts:744), access stays.

**2. Reads**

| Call | Who | Answer |
|---|---|---|
| `GET WS/disputes?open=true\|false&after&limit` | `selling:orders` | `{ docs: DisputeView[], next }`, soonest `answerBy` first |
| `GET WS/disputes/{disputeId}` | `selling:manage` | `{ dispute, order, facts }`; 404 `DISPUTE_NOT_FOUND`. In place of 11's `…/dispute-evidence`, which exists for the console only (os/server/src/routes/marketplace/orders.ts:174) |
| `GET WS/disputes/{disputeId}/facts.pdf` | `selling:manage` | the same facts as a PDF, `no-store`. SS-20's "Download as PDF" |
| `GET WS/sales/{saleId}/disputes` | `selling:orders` | `{ docs: DisputeView[] }` |
| `POST WS/disputes/{disputeId}/refresh` **key** | `selling:manage` | DisputeView, after reading the dispute from Stripe and running it through `recordDispute`. For "Sent it? **Check again**" on SS-20. 6 an hour per dispute; Stripe down: 503, nothing changed |

```json
{ "id": "…", "orderId": "…", "itemTitle": "Budget planner", "buyerName": "Ana",
  "amount": 2500, "chargeAmount": 2500, "currency": "usd", "networkFee": null,
  "reason": "product_not_received", "state": "needs_response", "outcome": null,
  "inquiry": false, "needsAnswer": true,
  "openedAt": "…", "answerBy": "2027-03-09T23:59:00.000Z", "answeredAt": null, "closedAt": null,
  "feeReturned": null, "dashboardUrl": "https://dashboard.stripe.com/…" }
```

`facts` is what `buildDisputeEvidence` gathers (SM/dispute-evidence.service.ts:97), as a list to read and copy: `[{ key, label, value, stripeField, at }]`, `key` one of `product`, `buyer`, `receipt`, `downloads`, `licence`, `booking`, `attendance`, `shipping`, `delivery`, `messages`, `policy`, `brief`, `delivered_work`. `downloads` carries `at`: the first, the last and up to 20 times (`downloadedFirstAt`, `downloadedLastAt`, `downloadTimes` on the grant, 31-data 4.6, written with today's `$inc downloads`, SM/releases.service.ts:870), no address, no device. Levuche adds three from its own rows: the text of the policy at buying (C45), and for custom work `brief` (the buyer's answers) and `delivered_work` (what was sent, when, the note). `state` is Stripe's own word, stored under the same name (31-data 4.7); `answerBy` is the row's `evidenceDueBy`, `answeredAt` its `evidence.submittedAt`, `feeReturned` is `{ own, share } | null` from its `feeReturn` once done, `inquiry` is worked out from the `warning_` words. `networkFee` is null until Stripe says it. `answerBy` is a moment, not a day: screens and S-20, S-21 write date, **time and zone**, and on the last day the hours left.

**On the sale view** (N9): `dispute` in `GET WS/sales` and `/{id}` gains `answerBy` and `answeredAt`, so SS-01 and SS-08 need no second call. With two disputes it is the one due soonest. `dashboardUrl` is made in one function, `disputeDashboardUrl({ account, disputeId, livemode })`. INFERRED that Stripe opens it for whoever is signed in there: try it on dev.

**3. Stripe's list inside Levuche.** `<SellerStripeFrame component="disputes-list" sections={['payments']} />` (sdk/src/components/selling/SellerStripeFrame.tsx:14). BuildBase already allows `disputes_list` with `dispute_management` for storefront sellers who may manage (S/payment/stripe/connect/seller-account.ts:347). Add `payment_disputes` with the same features, and an SDK prop `paymentId` set through `configure`, to open one. Shown only after it was seen working on dev (M10).

**4. Screens for closing and closed sellers.** `sellerSession` (SM/sellers.service.ts:524) refuses every terminal seller. With `status: closed` allow `payments`, `payouts`, `documents`, answer the rest in `denied`; 409 `SELLER_TERMINAL` only when nothing is left. `rejected`, `unsupported`, `disconnected` stay refused.

**5. The fee back.** Levuche's application fee on a sale a fan brought holds two things: Levuche's own fee and the fan's share, collected for the seller (SM/affiliate-seller-returns.service.ts, top comment). They go back apart:

| Part | When lost | Setting |
|---|---|---|
| The fan's **share** of this sale | always back to the seller. The fan loses it (`commissionsOnDispute`), so nobody else has a claim to it | none, whatever O4 says |
| Levuche's **own** fee (M24, O4) | back to the seller | `returnAppFeeOnLostDispute` |

In the branch `closedNow && outcome === 'lost'`, storefront orders: claim `feeReturn: { state: 'pending', own, share, at }` on the row with filter `feeReturn: null`; read the application fee of the disputed charge; each part is worked out from the order's own numbers, less what earlier refunds gave back of it and less what `returnedByLine` returned already, and never more than Stripe says is left of that fee; one refund of the sum with `applicationFees.createRefund`, Stripe key `appfee:<orderId>:<stripeDisputeId>` (as SM/affiliate-seller-returns.service.ts:305 does); then `feeReturn.state` `done`, and the order's `appFeeRefunded` raised. An order of a cart returns its own parts only. A failure stays `pending`; the hourly pass tries for 3 days, then `failed` and one alert to the app owner. **Before each new try** it reads the refunds of that application fee at Stripe and looks for `orderId` and the dispute's id in their `metadata` (written with each): Stripe forgets a key after a day, so an answer that was lost would else pay the fee back twice.
Example: sale 100.00, own fee 5.00, share 20.00, fee taken 25.00. Half was refunded before: 12.50 of the fee is back. Lost: own 2.50 and share 10.00 go back, 12.50 in all. O4 answered no: 10.00.

**Order on a lost dispute:** 1 row · 2 copy on the order · 3 parts stopped, access ended, bookings let go, shares taken back (as today) · 4 fee back · 5 emails, so S-24's lines on fee and share are true; when 4 is pending they are left out · 6 `order.disputed`.

- **Events:** `order.disputed`, `dispute.evidence_due` exist. New `dispute.updated` for the words in between (6.2). **Emails:** S-20, S-21, S-23, S-24 (C6). The "answered" state on SS-20 needs `submission_count` above 0 in Stripe's update; INFERRED that it comes when the seller answers at Stripe.
- **Audit:** `dispute.opened`, `dispute.answered`, `dispute.closed`, `dispute.fee_returned`. **Limits:** session.
- **Files:** os: dispute model and controller, refunds.service.ts, dispute-evidence.service.ts, seller-account.ts, sellers.service.ts, new S/routes/v1/public/workspaces/disputes/index.ts. sdk: `DisputesApi`, `useSellerDisputes`, frame prop. app: SS-20, src/lib/selling-events.ts.
- **Errors:** 404 `DISPUTE_NOT_FOUND` · 403 · 429 on `refresh` · 503 while Stripe is out · 409 `SELLER_TERMINAL` (part 4).
- **Tests:** a cart of two orders, one dispute: two rows, their amounts add up to the charge, two fee returns · an old `updated` of closed dispute A while B is open: the copy stays B, no email · an inquiry: refund works, a live request goes on · a share on a lost sale comes back though the setting is off · two disputes on one order make two rows · an older event after the close changes nothing · lost: fee back once though the event came twice · won: no fee call · helper gets the list, 403 on the facts · a closed seller opens the list.

### C4 A site's own team can't pay on its own site

Phase 1 · setting `refuseTeamPurchases` · M19

In `resolveCheckoutLine` (SM/orders.service.ts), beside the rule for persons at :1240: the seller is a workspace, the price isn't free, and the buyer is a signed-in member, or a guest whose email is a member's verified one (`verifiedUserIdOf`, SM/buyer-by-email.service.ts:25; `isWorkspaceMember`, workspaces.controller.ts:1226) → 409 `BUY_OWN_ITEM`. Carts use the same function. Free claims stay allowed.

- A look-up that fails lets the sale through and logs it: a hiccup must not stop sales.
- Levuche knows the code as `own-product` (`checkoutRefusal`, LIB/buy.ts).
- **Audit:** `sale.refused_own_team`, no address in it. **Events, emails:** none.
- **Errors:** 409 `BUY_OWN_ITEM`, no other. **Order:** checked before stock is held and before anything is written. No route of its own. **Files:** os: orders.service.ts, buyer-by-email.service.ts; app: LIB/buy.ts.
- **Tests:** member signed in · as guest, same email in capitals · removed member may buy · open invitation may buy · free claim allowed · setting off changes nothing.

### C5 Country and tax on every order

Phase 1 · settings `recordTax`, `taxRuleVersion` · M11

**Storage:** `buyerPlace`, `taxRecord` (31-data 4.6), and `buyerCountry` on every paid order.

| Moment | Writes |
|---|---|
| Order made, free too (`startCheckout`, SM/orders.service.ts:1595) | `taxRecord`: `schema`, `responsible` (`seller` in the storefront shape, else `platform`), `sellerOfRecord`, `ruleVersion`, `sellerCountry`, `mode`, `pricesIncludeTax`, `category`, `decidedAt` |
| Paid (`markPaid`, :2185), again from the hourly pass | `buyerPlace` from the finished checkout, first that is known. **Something shipped: the shipping address, then billing**, because tax on goods goes by where they are sent; else billing first. Then card's country, declared, `ip`. `unknown` is written only when Stripe answered and had nothing: while Stripe didn't answer the field stays empty and the pass tries again. `taxRecord.lines`, `settledAt` from Stripe. Filter `buyerPlace: null`, so once |
| Paid, same write | `taxRecord` also keeps what can't be asked later: `buyerTaxId`, `buyerIsBusiness` (typed at checkout, else from Stripe), `fx: { to, rate, source, on }` when the sale's currency isn't the seller's. `sellerAtSale`: C54 |
| Free claim | `buyerPlace` from declared, then `ip` |

`buyerPlace.evidence` keeps each source that answered as `{ source, country, region, postalCode }`. The postal code is kept for the US and Canada **always**, taxed or not: it gives the local rate an adviser will ask for. It counts as a tax record; at erasure 31-data 8.2 says what stays.

`buyerIpCountry` already comes with the server checkout (`ajvServerGuestFields`, SM/order-schemas.ts): keep the two letters, never the address. The order of trust is one function in shared, `buyerPlaceFrom(evidence)`. The rule that refuses countries is unchanged (SM/buyer-countries.service.ts:163): on an order whose line limits countries, `buyerCountry` still comes only from the billing address, or stays empty and the order is refused. A country from a card or an address on the network written there first would let a buyer in a blocked country through.

**The API keeps 04's names**, so callers don't depend on storage:

| Answer | From | Seen by |
|---|---|---|
| `buyerCountry` | `buyerCountry` | seller, buyer, server |
| `buyerRegion`, `buyerCountrySource` | `buyerPlace.region`, `.source` | seller, server |
| `buyerCountryEvidence` | `buyerPlace.evidence`, the list | server, console |
| `taxResponsible`, `sellerCountry`, `taxLines` | `taxRecord.responsible` (`platform` is answered as `app`), `.sellerCountry`, `.lines` | seller, buyer, server |

An order from before answers `taxResponsible: "unknown"`, `buyerCountry: null`. Sales lists take `?buyerCountry=XX`. The CSV gains four columns at the end: country, region, tax responsible, seller country. No billing address is forced on a buyer.

- **Backfill:** one run over paid orders by session id, only what Stripe says. **Events:** `order.paid` carries the order, so also this. **Emails, audit:** none.
- **Files:** os: orders.model.ts, orders.service.ts, buyer-countries.service.ts, parts.service.ts, subscriptions.service.ts, exports.service.ts, P/utils/commerce/orders.ts.
- **Errors:** none new: a field that can't be filled never stops a payment. **Order of writes:** `taxRecord` with the order; the rest in `markPaid`'s own update, each once by its filter. No route of its own.
- **Tests:** billing in California, shipping to Texas: Texas for a parcel, California for a download · Stripe down at `markPaid`: empty, right after the next pass · an untaxed US sale has its postal code · card, Link and wallet each give a country · billing beats IP · claim with no country is `unknown` · an order in parts writes once · each view shows only its own fields · setting off writes nothing.

### C6 Emails to the seller

Phase 1; request, message and return in phase 3 · settings `sellerNotices`, `sellerNoticeSkipTypes` · M9, O7 · os#3241, os#3267, app#443 · SS-23

**Who:** the workspace's owner and members whose role holds `selling:manage`. The Shop helper gets only rows marked H. Nobody with a guest creator's made-up address. Read fresh at each send, 10 people at most.

Event ids are also the switches in the console, one for each template (50-messages 1.9, E5): turning one off never stops another.

| Event id | From | Message | Can be off | H | Not sent |
|---|---|---|---|---|---|
| `selling:sale`, `selling:sales_sum` | `order.paid`, total above 0 | S-01; S-01b as the hour's or day's sum | yes, on; one choice for both | | when `selling:to_do` or a booking email says it |
| `selling:free_claim` | `order.paid`, total 0, once a day at 07:00 UTC (no site has a time zone of its own) | S-01c | yes, **off** | | none that day |
| `selling:to_do`, `selling:to_do_due` | `order.paid` with a parcel to send; the daily shipping job, 2 days before `lines[].shipBy` and on the day (C27) | S-02, S-02b | no | H | S-02b: sent, refunded or canceled, or while a bank dispute holds the money (`inquiry: false`): hold it back |
| `selling:booking`, `:booking_moved`, `:booking_canceled`, `:booking_overlap` | `booking.confirmed` (there is no `booking.created`), `.rescheduled`, `.cancelled`; the overlap is `booking.confirmed` with `overbooked: true` | S-03, S-03b, S-03c, S-03d, in place of `booking-new` | no | H | to who did it |
| `selling:refund`, `selling:refund_by_levuche` | `order.refund_settled` (new, C7), once a press; `refund.by.type` says who | S-07; S-36 when Levuche did it | S-07 yes, on; S-36 no | | to who pressed; when S-03c or S-36 says it |
| `selling:refund_failed` | `order.refund_failed` (new) | S-08 | no | | |
| `selling:dispute` | C3 | S-20, S-21, S-23, S-24 (S-22 and S-25 are lines on SS-20), with `answerBy`, `dueTime`, `zone`, `daysLeft`, `inquiry`, `mayAnswer`: true for the owner; for an admin the value of `terms.disputesInApp` (1.8), which is turned on together with `DISPUTES_LIST`; and `dashboardUrl` (C3), the button's address while `terms.sellerScreens.dispute` is empty. The templates' flags `canAnswer` = `mayAnswer`, `askOwner` = not; `hasFacts` = `askOwner` and `terms.sellerScreens.dispute` is set | no | | S-21 once answered or closed |
| `selling:payout_paid` | `payout.created`; its `data.payout` has `arrivalDate` today and gains `bankLast4` | S-30 | yes, **off** | | owner only |
| `selling:payout_failed` | `payout.failed`, with `bankLast4` | S-31 | no | | |
| `selling:details_due` | Stripe's needs with a date, 14 and 3 days before; needs **without a date**: once, at once; Stripe still checking 24 hours after the details went (once); Stripe refused | S-32, flags `needsDetails`, `noDueBy`, `stillChecking`, `refused` | no | | owner only |
| `selling:status` | `seller.status_changed`; C50 | S-33, S-34. S-35 and S-38 are Levuche's (C24, C50) | no | | when closing: Levuche's S-40 to S-44 |
| `selling:bank_changed` | `seller.bank_changed` (new), made from Stripe `account.external_account.created`, `.updated` | S-37 | no | | INFERRED that Connect sends it for these accounts; try on dev |
| `selling:request`, `:request_reminder`, `:request_overdue`, `:request_unfinished`, `:request_levuche`, `:return_sent`, `:return_arrived` | `order_request.created`, `.due`, `.escalated`, `.updated` by staff, `.asked_seller`; `return.updated` | S-10; S-11, S-12; S-13; S-18; S-19; S-16a; S-16b | no | H; S-18 and S-19 not | S-16b when a teammate marked it by hand |
| `selling:buyer_email_kept` | `order.buyer_change_stopped` (C13) | S-17 | no | | the buyer asked for the change |
| `selling:fan_reviewed` | `affiliate.share_decided` (C35), phase 2 | S-52 | no | | |
| `selling:fan_joined` | sent by Levuche on `affiliate.joined` | S-51. Its choice is kept here, so SS-23 has one list | yes, on | | |
| `selling:message` | `message.created` by a buyer | S-15 | yes, on | H | once until read |

`sellerNoticeSkipTypes` is `["service"]` on Levuche: a sale of custom work sends no S-01 or S-02, because Levuche writes S-04 with the answers and the due date. Its refunds still send S-07.

| Call | Who | Body | Answer |
|---|---|---|---|
| `GET WS/selling/notifications` | `selling:orders`, for oneself | | `{ "events": { "selling:sale": "each", "selling:free_claim": "off", "selling:refund": "each", "selling:message": "each", "selling:payout_paid": "off", "selling:fan_joined": "each" }, "locked": ["selling:to_do", "selling:dispute"] }` |
| `PUT` same **key** | same | `{ "events": { "selling:sale": "each" \| "daily" \| "off" } }`. A locked id: 422 | same |
| `GET SRV/sellers/{sellerId}/notice-readers?event=<id>` | org key, sellers read | | `{ "docs": [ { "userId": "…", "email": "…", "name": "…", "role": "owner" } ] }`, 10 at most, by the same rule and the same choices as above. Levuche asks it at each send of its own S- messages (6.3), keeps no copy, logs no address |

Kept in the membership's `notificationPreferences` (31-data 4.9). Absent means the default.

**One email each.** 1 the key of 50-messages section 3 (`sale:<orderId>:<user id>`); where that key names no reader and several people get it, the user id is added at the end · 2 claimed in `marketplace_notices` · 3 the order is read again and nothing goes when it no longer holds · 4 sent · 5 `sent`. A claim older than 10 minutes is taken again by the hourly pass, 5 tries at most.
**The hour's sum.** From the 31st S-01 of a seller within an hour the rest are written `held`. The pass sends one S-01b with count and total per currency.
**The day's cap** (M54, classes in 40-infra 10.5). At 60% news stops until tomorrow. At 80% seller notices that can be turned off wait as `held` until tomorrow, `supportEmail` gets L-02 once, and buyers' emails, sign-in codes and locked notices go on.

Fields for the templates: `buyerName` (or "A buyer"), `itemTitle`, `variantLabel`, `quantity`, `total`, `net`, `orderNumber`, `orderUrl`, `when`, `siteName` (and `manySites`, true when the reader helps run more than one), `actorName`, `sendBy`, `arrivalDate`, `bankLast4`, `feeBack`, and each message's own. Never an email or street address. Template names: 50-messages 3.2. The templates are the org's, so words change without a release.

- **Files:** os: notification.service.ts (new `sellerAudience`), P/constants/system-events.ts:1026, setup/emailTemplates/defaults.ts, handlers in S/services/system-event-emitter.service.ts:5736 to :5945, send-quota.service.ts. sdk: `SellingApi.notifications`, `useSellerNotifications`. app: SS-23.
- **Audit:** the notice row is the record. **Limits:** as above.
- **Errors:** 422 for a locked id or a word that isn't offered; 404 for a seller that isn't there; 403. A mail that fails is tried 5 times, then `email.failed` for the ones C27 names.
- **Tests:** a disputed parcel gets no S-02b · needs without a date: one S-32 · owner and one admin get one each, editor none · event twice, one email · 32 sales in an hour: 30 and one sum · the admin refunds: owner told, admin not · custom work: no S-01 · off is respected, a locked id answers 422 · at 80%.

### C7 The refund: its body, and the emails to the buyer

Phase 1 · setting `buyerRefundEmails` for the emails · os#3241 · SS-09, FL-10

**The body** of `POST WS/sales/{id}/refund` (S/routes/v1/public/workspaces/sales/index.ts:344), and the same on the console's and the server's refund. Today: `amount` or `lines: [{ lineKey, amount }]`, `reason`, `paymentId` (SM/order-schemas.ts:243). An order paid in parts must name the `paymentId` and takes one amount for a later payment, no lines (SM/refunds.service.ts:929, :995); a bare `amount` is spread over all lines, so on two lines no line is refunded in full and both keep their access. New, all optional:

| Field | Does | Kept (31-data 4.6) | Phase |
|---|---|---|---|
| `seenRefunded: integer` | the refunded total on the presser's screen. Another total: 409 `ORDER_STATE_CONFLICT` `{ refunded }` before Stripe is asked. Checked **inside** the write that counts the refund, after the look-up by refund id: else a retry of one's own refund, whose answer was lost, reads "someone refunded" | no | 1 |
| `tellBuyer: true` | the buyer reads the reason | on the refund | 1 |
| `saidBy: 'service_declined' \| 'late' \| 'late_silence' \| 'rest_unpaid' \| 'call_missed'` | another message tells the buyer, or adds a line | on the refund | 1; `call_missed` 3 |
| `requestId` | closes that request (C10) | on the refund | 3 |

**What a refund does to a call** (M40): a refund in full cancels the booking **while it is still to come**, `cancelledBy: 'system'`, as BuildBase does today; a part refund leaves it. Then B-34 goes with "because the order was refunded" and no B-02. A call that is over or was missed (C55) isn't canceled: B-02 or B-03 goes, never B-34.

**Sent, then settled** (M70). Only for refunds made after the release: `createdAt` on or after the day this shipped (a constant). Every older one reads `succeeded` without `settledAt`, and must not send its event or B-02 now. `order.refunded` goes as today, when the refund first counts: that is at `pending` too (`refundCounts`, os/packages/shared/src/utils/commerce/orders.ts:219). When it later reads `succeeded`, BuildBase sends nothing today (`recordStripeRefund` acts only on a new or newly counting one, SM/refunds.service.ts:1687). New event **`order.refund_settled`** `{ order, refund, full, left }`, sent once, when a refund first reads `succeeded`: at the end of `refundOrder`, in `finishUnknownRefund` and in `recordStripeRefund`; claimed with `refunds[].settledAt`, filter that it is empty. Our screens and emails say "is being sent" until then and "refunded" only after. B-02, B-03, S-07, a request's end (C10) and `windDown.refunds` (C2) hang on `order.refund_settled`, never on `order.refunded`.

**The events say the split.** Both gain `full: boolean` (nothing is left of what was paid) and `left: integer`, so nobody works it out again: `full: true` is B-02, else B-03.

**A refund of several payments** (an order in parts) is one press and one email: the presser's call names each payment, and the refunds share `groupId` (the request's id, or the press's key). B-02 or B-03 waits until the last of the group settled, and carries the sum. After 10 minutes with one still pending: B-03 for what **has** settled, then one more email when the rest has. Never a sum before it is true.

**Tax, shipping, goods** (what a refund gives back of each). The refund row gains `tax`, `shipping`, `goods`, written with it; their sum is `amount`. The split is `refundPlan`'s, because fee and shares follow it already: **a line's money comes back goods first (net and tax in their proportion), then its shipping** (S/payment/stripe/connect/order-math.ts:451). `refundPlan` answers the three numbers itself. With `shipping: integer` in the body (new, the seller's form picked shipping) `refundPlan` takes that part as a request of its own, without fee. One function, one truth: half back on goods 100.00 with shipping 10.00 is goods 55.00, shipping 0. In the export: three columns; on SS-09 "of which tax {tax}". Never worked out later: a corrected tax return needs what was true then.

**No stock** moves by itself after a refund (M90): `returnStock` runs only for unpaid holds.

**Emails.** `buying:refund` (B-02) and `buying:refund_part` (B-03) on `order.refund_settled`, `buying:refund_failed` (B-09). One event id for each template. Key `refund:<refundId>:buyer`. Guests too. Not sent when another message says it:

| Case | Known by | Message instead |
|---|---|---|
| Address or country refused after paying | `refund.refusal`, and those emails went for this order | B-04, B-05 |
| Booking cancelled with money back | the refund names a booking | B-34 |
| Return refunded | the refund names a return | B-28 |
| Custom work turned down | `saidBy: 'service_declined'` | B-44, Levuche |
| Late and canceled (C30) | `saidBy: 'late'`, `'late_silence'` | none instead: B-02 or B-03, form `byLate` |
| The buyer chose the money after a missed call (C55) | `saidBy: 'call_missed'` | none instead: B-02 or B-03, form `byMissedCall`; S-07 the same. No B-34 |
| The deposit of work never delivered (C60) | `saidBy: 'rest_unpaid'` | none instead: B-02 with that line |
| Bank took the money | there is no refund row | none |

**A refund that fails**, whenever: refused at once in `refundOrder` (status `failed`, the caller gets 502), or days later (`updateStripeRefund`, SM/refunds.service.ts:1577). Stripe can also end one as `canceled`; `refundCounts` treats both alike (P/utils/commerce/orders.ts:219), and so does everything in this file that says "failed", `settled-outside` too. Both send the new event `order.refund_failed` (os#3164) once per refund id: S-08 to the seller, a line on the order page, a row in "To do". B-09 tells the buyer when they were told of money before: B-02, B-03, B-34, or a cancel that went through. Not for a refusal the presser sees on screen and nobody else heard of (`told: false` in the event).
**What the refund had taken comes back** (setting `restoreAccessOnFailedRefund`). Today "access taken on it is not given back" (comment, same file, in `recordStripeRefund`), so the buyer would have neither the file nor the money. On `order.refund_failed` the access this refund took (`revokedRefundId` on the grant, 31-data 4.6) is given back, as `restoreDisputeGrants` does after a won dispute. A canceled call stays canceled, its seat may be sold; parts don't start again. **The fee doesn't go back twice.** The failed row keeps `feeKept: { amount: appFeeReturned, usedBy: null }` (31-data 4.6), and the next refund of those lines gives back its fee less every `feeKept` not used, and marks it used. **A fan's share** taken by the failed refund (`commission.reversed`, reason `refund <id>`) is put back when no other refund took its place within 30 days, or at once when C53 says the buyer was paid outside: then the sale stands. The buyer is owed the money: it counts as `refund_failed` in C2 and in "To do" until a new one settles or C53 says it was paid another way.

**Money that fits no order.** The paid amount differs from the order's (SM/orders.service.ts:2440): new event `order.payment_mismatch` `{ orderId, paymentIntent, sellerId }`, `paymentProblem: 'mismatch'` on the order (31-data 4.6), the trail's row of the same name, L-05 to `supportEmail` once per payment (its words, 50-messages 4.21, as a default template in defaults.ts, in this same package), and the order shows on SS-29. `completeCheckout` leaves before `createPayment` (:2440), so there is no payment row and no `markPaid` here: the key is Stripe's payment intent, the field has a write of its own, and `expireOrder` leaves an order that has it alone. It goes in the write that marks the order paid, or that refunds the payment in full. Nothing is granted or refunded by itself.

- **The seller's reason** stays between the team and Levuche, unless the body says `tellBuyer: true` (the tick box on SS-09).
- **Fields:** `reason`, `saidBy`, `refundAmount`, `total`, `keptAccess`, `sellerName`, `sellerEmail`, `orderNumber`, `orderLink`.
- **Files:** os: notification.service.ts, refunds.service.ts, order-schemas.ts, templates `order-refunded`, `order-partly-refunded`, `buying-refund-failed` (50-messages 3.1, whose names count). sdk: `useRefundSale` takes the new fields.
- **Errors:** 409 `ORDER_STATE_CONFLICT` `{ refunded }` · 422 `REFUND_REFUSED` (more than is left, lines and `paymentId` that don't fit) · 502 `REFUND_FAILED` · 403. **Order of writes:** the refund's row with its parts, counted in the same update · Stripe · its answer on the row · what it takes away (access, booking, share) · event · trail · email. **Audit:** `refund.made`, `refund.settled`, `refund.failed`.
- **Tests:** a refund that reads `pending` for a day: no B-02, "is being sent" on the page; settles: one B-02 · the same press sent again after a lost answer: the refund made, no 409 · fails after a week: files open again, S-08, B-09, a row in To do · an order of two payments refunded whole: two refunds, one email with the sum · a part refund of a taxed parcel: goods and tax first, then shipping, and they add up · half of 100.00 refunded, failed on day 5, refunded again: the fee went back once, 2.50, the access is taken once · an old refund without `settledAt`: no email after the release · a refund that Stripe ends as `canceled`: as failed · two people refund at once with the same `seenRefunded`: one refund, one 409 · a full refund cancels the call, a part one doesn't · two part refunds send two, the one that empties the order is B-02 · each row above sends one email in all · pending sends nothing until settled.

### C8 The buyer's own list, and the seller's search

Seller's filters in phase 1 (D37, 11's N1 and N3), the buyer's list in phase 2

| Call | Query | Answer |
|---|---|---|
| `GET ME/orders` | today `page`, `limit`. New: `status=held\|open\|refunded\|disputed`, `answer=due` (orders with a late notice whose `answerBy` is ahead and unanswered, or a call the seller missed and the buyer hasn't chosen on; the count beside Requests and SB-37 read it), `sellerId`, `kind=download\|call\|service\|physical\|tip\|free\|subscription`, `hasFiles=true` (any order with a file, link, note or finished work that still opens, whatever its kind: "Save your files" before a deletion), `q` (2 to 80 characters: product, seller, order number), `sort=-paidAt\|paidAt`, `from`, `to` | as today, no picture of the product (M85). Each row gains `kind`, `orderNumber`, `sellerClosed`, `openRequest: { id, kind, state, answerBy } \| null`, `unread` |
| `GET ME/orders/{id}` | | as today, plus `orderUrl`: the app's `terms.orderPageUrl` with the order's link in it (C23) |
| `GET ME/sellers` | `page`, `limit` | `{ docs: [ { sellerId, workspaceId, displayName, orders, lastOrderAt, closed } ] }`, newest first |
| `GET WS/sales` (`selling:orders`) | today `paymentStatus`, `page`, `limit`. New: `q` (below), `state` (words of SS-08), `shipping=to_send\|partly\|sent`, `itemId`, `kind`, `from`, `to`, `buyerCountry`, `sort`, `after` | with `after`: `{ docs, next, capped? }` (1.6), else as today; plus `counts` per `state`, up to 1,000, when `counts=true` |
| `GET WS/sales/export` (`selling:manage`) | the same filters | CSV of everything that matches, streamed, up to 50,000 rows, `X-Export-Capped: true` when cut. Today's end at 1,000 goes |
| `GET WS/sales/bookings` (`selling:orders`) | today `status`, `from`, `to`, `page`. New: `orderId`, `sort=start\|-start` | as today; the buyer is in the answer already |

- **`q` for a seller**, without reading every order: 8 characters of 0 to 9 and A to F = the order number, now stored as `orderNumber` when the order is made (the end of an id can't be looked up; app/src/lib/selling/orders-view.ts:66 cuts it out today) · with an `@` = that whole address, lower case · anything else = the start of the buyer's name or the product's title among the last 5,000 paid orders, and `capped: true` when there are more. Always with `sellerId` in the filter. Indexes: 31-data 4.6.
- `held`: paid, partly paid, partly refunded, refunded or disputed. Everything but unpaid checkouts. Without `status` the answer is as today, so other apps see no change.
- Only the single read has `orderUrl`, so a list never puts an order's link into a page.
- **`joined`:** `ME/orders` answers `joined: n`, the number of guest orders this very call attached (`attachGuestPurchasesFor`, SM/orders.service.ts:3157, answers a count from now on), 0 on the next one. Nothing is stored. The buyer Worker's callback makes this call first (C41), so SB-31's line shows once.
- `kind`, `orderNumber`, `sellerClosed`, `openRequest` and `unread` are worked out for the page of rows asked, in one read each, and never stored.
- The seller's address, picture and state aren't BuildBase's to know: they come from C40. No list answers research/04's `storeUrl`. One copy exists for BuildBase's own emails alone, which name the site's address and a fan's link: `links.storeUrl` on the seller, set through C24.
- **Errors:** 400 bad filter, 503. **Limits:** `q` 30 a minute per person. **Indexes** before the filters open: 31-data 4.6 (`order_buyer_paid`, whose query must also say `paidAt: { $type: 'date' }`, `order_seller_paid`, `{ sellerId, createdAt }`, `{ sellerId, orderNumber }`, `{ sellerId, 'buyer.email' }`).
- **Files:** os: S/routes/v1/public/me/orders.ts:39, new me/sellers.ts, SM/orders.service.ts:2904, order-schemas.ts:214, workspaces/sales/index.ts. sdk: `OrdersApi.list`, `.sellers`, `useMySellers`, `SalesApi.list`.
- **Tests:** a guest order under the person's verified email shows · nobody else's ever · `q` with a star or slash is plain text · seller search finds order 1,001 by its number and by its email, and `explain` shows no full read · a finished service with a file and a free download are both in `hasFiles` · two owners of one site see only their own · an editor gets 403.

### C9 and C17 Buyers' own sign-in client, and a session that can't leave it

Phase 2, before the buyer site's first sign-in · M6 · not a marketplace setting: a field on the client

**Field.** `access: 'full' | 'buyer'` on the sign-in client (S/model/auth/settings.model.ts), absent means `full`. Any other word on a session is refused everything. Set with `PATCH /api/auth/settings/{id} { "access": "buyer" }`, console sign-in only, `auths_settings:update`. Audit `client.access_changed`. Answered by `GET`.

**On the session.** Copied when the session is made (S/services/auth/session.service.ts:793 and the Mongo mirror at :932) as `access`. A running session never changes. Changing a client to `buyer` answers `{ sessionsToEnd: n }` and offers `endSessions: true`, which signs them out.

**The gate.** One middleware, `clientAccessGate`, right after `router.use(sessionGate)` (S/routes/v1/public/index.ts:1780). `access: 'buyer'` may call only this list. Anything else: 403 `{ "error": true, "code": "CLIENT_NOT_ALLOWED" }`, and one log line with the route and client id.

| Method | Path below `/api/v1/public` |
|---|---|
| GET | `/me/orders`, `/me/orders/{id}`, `/me/orders/{id}/invoice.pdf`, `/me/orders/{id}/returns`, `/me/sellers`, `/me/holdings`, `/me/bookings`, `/me/bookings/{id}`, `/me/bookings/{id}/calendar.ics`, `/me/item-subscriptions`, `/me/item-subscriptions/{id}`, `…/invoices`, `/me/deletion`, `/me/emails`, `/me/export`, `/me/export/{id}/link`, `/items/{id}`, `/items/{id}/slots` |
| POST | `/me/holdings/{id}/downloads`, `/me/orders/{id}/parts/{index}/pay`, `/me/orders/{id}/returns`, `/me/orders/{id}/link/replace`, `/me/orders/links/replace-all`, `/me/orders/{id}/late/answer`, `/me/orders/{id}/booking/missed/answer`, `/me/orders/{id}/invoice/send`, `/me/bookings/{id}/cancel`, `…/reschedule`, `/me/item-subscriptions/{id}/cancel`, `…/resume`, `…/payment-method`, `/me/export`, `/me/emails`, `/me/emails/confirm`, `/me/emails/{id}/primary`; DELETE `/me/emails/{id}` |
| any | `/me/requests…`, `/me/orders/{id}/requests…`, `/me/threads…`, `/me/orders/{id}/thread`, `/me/affiliates…`, `/me/affiliate-invitations…` |
| GET, PATCH | `/profile` |
| any | `/me/affiliates/{id}/notices`, `/account/delete`, `/account/delete/cancel`, `/session`, `/session/reverify`, `/sessions…`, `/logout` |

It's a list of what's allowed, in one constant `BUYER_ACCESS_ROUTES` in shared, matched on the route as declared, so a new route is closed until someone adds it. Not on it on purpose: **`/profile/email` and its `/confirm`** (that address may be the one that opens a dashboard, and no buyer screen uses them; from phase 4 the main address changes through `/me/emails/{id}/primary`, C16), `/workspaces…`, `/me/sales`, `/me/selling`, `/me/items`, `/me/billing`, `/me/subscription`, `/cart…`, `/items/{id}/checkout`, `/accounts`, `/passkeys`, `/mfa`, `/guest`, `/uploads`, `/token/exchange`.

- **Other doors.** Token exchange, agent grants and device grants refuse a client with `access: 'buyer'` (S/routes/v1/auth/oauth2/token/index.ts:233). `x-session-id` on `/api/v1/server` and the console is already refused.
- **A person who also sells** (`hasWorkspaces`): `POST /me/emails/{id}/primary` and `DELETE /me/emails/{id}` from a `buyer` session ask for a full sign-in, not only a recent one: 403 `reauth_required`, `full: true`. The way in to a dashboard isn't changed from a site that can't open it.
- **Same person, two sites.** Signing in on the buyer site gives a second session. The creator's session isn't touched. "Sign out everywhere" ends both: the button says so.
- **The other way round.** A creator's full session put into the buyer cookie would work. The buyer Worker checks at sign-in that `GET /public/session` answers `access: 'buyer'` and refuses the session otherwise. Add `access`, `clientId` and `hasWorkspaces: boolean` to that answer; the last one is all SB-35's "You also make pages" needs.
- **SB-35's devices:** `GET /public/sessions` answers today `id`, `device.name`, `ipInfo`, `lastActiveAt`, `current` (S/services/auth/sessionViews.ts:70). The buyer Worker draws device, town and time, and never the IP address.
- **Its emails:** A-01 as today · A-03 on `user.new_device_login` (exists), not at the first sign-in ever; `account-login` stays off for a `buyer` client · A-04, the welcome, never for a `buyer` client: BuildBase reads `access` before it sends.
- **Client settings:** 40-infra 6.2.
- **Files:** os: settings.model.ts, S/routes/auth/settings/index.ts, session.service.ts, session.types, S/routes/v1/public/index.ts, new S/middleWares/clientAccessGate.ts, P/constants/buyer-access-routes.ts. sdk: type of `GET /session`.
- **Errors:** 403 `CLIENT_NOT_ALLOWED`; 403 `reauth_required` with `full: true`; 422 for another word than the two. **Order:** the gate is live before the first client has the field; a session gets `access` in the write that makes it.
- **Tests:** `/profile/email` is 403 · 40-infra 3.5 and `BW/buildbase.ts` import the constant with its methods, no second list · a test walks every declared route below `/api/v1/public` with a buyer session and expects 403 for each one not in the constant · `/workspaces`, `/me/sales`, `/me/selling`, `/me/items`, `/me/billing` are 403 · `/me/orders` is 200 · an old session without `access` works as before · a refreshed session keeps `access`.

### C10 Requests on orders

Phase 3 · setting `requests` · M12, M13 · SB-05a, SB-05b, SS-16, SS-17, FL-06 to FL-09 · app#403, os#3241

One request is one row in `marketplace_requests`: state, clock and what happened (31-data 4.12). The words and files are messages in the order's thread, so there is one place to read, scan and erase; the API puts them back into `events`.

**Reasons** are one list (M38), nothing else is accepted: `not_received`, `not_working`, `not_as_described`, `damaged`, `wrong_item`, `by_mistake`, `changed_mind`, `cannot_attend`, `seller_no_show`, `charged_wrong`, `other`.

**What can be asked.** Windows are 31-data 4.12's, kept in the setting and checked on the server when the request is made. `until` in `options` is the answer a screen shows; no screen works out a date.

| `kind` | `reason` | Until |
|---|---|---|
| `problem` | `not_working`, `not_as_described`, `charged_wrong`, `other` | 14 days from paid. Goods: from arrival. Calls and tickets: from the **end** of the call or event. Custom work: from delivery. A membership: from each payment |
| `problem` | `not_received` | a parcel: from the day it should have come (`lines[].arriveBy`, written when it's marked sent: the shipping rate's longest days, else 14 days after sending) until 30 days after that day. Never sent: from the ship-by day (`shipBy`), no end. A download: 14 days from paid. **Custom work that is late:** from the due day until 14 days after delivery |
| `problem` | `damaged`, `wrong_item` | 14 days from arrival. No arrival known: the day the buyer says, at most 44 days after it was sent |
| `problem` | `seller_no_show` | 14 days from the booking's end |
| `refund` | `by_mistake`, `changed_mind`, `not_as_described`, `other`; on a tip only `by_mistake` | the later of 14 days after paid or delivered, and the days sold with the line. No refund policy: it can still be asked, `outsidePolicy: true` |
| `return` | `by_mistake`, `changed_mind`, `damaged`, `wrong_item`, `not_as_described`, `other` | the return days **sold with the line**, from arrival: `lines[].returnPolicy` `{ accepts, days, labelPaidBy }`, written when the order is made, from phase 1 (31-data 4.6). Today `requestReturn` reads the seller's settings of the moment (`policyFor`, SM/returns.service.ts:202, :245, :266), so a seller who turns returns off would end the right of everybody who bought before. It and `options` read the line now; absent on an old order: today's settings. `damaged`, `wrong_item`, `not_as_described`: 14 days even when the seller takes no returns |
| `cancel` | `cannot_attend`, `changed_mind`, `other` | before the start; before it's sent or delivered; a running membership any time |

After its window a buyer still writes: a message (C11), no request, no clock. The kind isn't hidden then: `options.closed` names it with the day it ended, so the form can say so and lead to a message, and every such line adds that the law where they live may give more time (`common.lawMayGiveMore`, 50). Inside their window `damaged`, `wrong_item`, `not_received`, `not_working`, `not_as_described` and `seller_no_show` answer `mustRefund: true`: the seller's screen says what the terms ask. The numbers are settings. BuildBase never decides or pays by itself (M13).

```json
RequestView
{ "v": 1, "id": "…", "orderId": "…", "sellerId": "…", "sellerName": "Ana Studio", "itemTitles": ["Budget planner"],
  "kind": "problem", "reason": "not_as_described", "lineKeys": ["1"],
  "state": "open", "outcome": null, "heldFrom": null,
  "asked": { "amount": 2500, "currency": "usd", "moveTo": null, "quantities": null, "arrivedOn": null },
  "outsidePolicy": false, "mustRefund": true,
  "clock": { "startedAt": "…", "answerBy": "…", "escalatableAt": "…", "doBy": null, "silentAt": null, "paused": false, "late": false },
  "policyAtPurchase": { "versionId": "…", "hash": "…", "days": 14 },
  "return": null,
  "links": { "returnId": null, "refundIds": [], "bookingId": null, "subscriptionId": null, "disputeId": null, "threadId": "…" },
  "events": [ { "id": "…", "at": "…", "type": "opened", "by": "buyer", "name": "Mia", "from": null, "to": "open",
                "text": "The file is blank", "files": [ { "id": "…", "name": "a.png", "size": 1, "contentType": "image/png", "scan": "clean", "downloadable": true } ], "amount": null } ],
  "trouble": null, "money": null, "why": null, "agreed": null, "asks": null, "can": ["reply", "withdraw"], "createdAt": "…", "updatedAt": "…", "rev": 3 }
```

`return` is null, or `{ state, sendTo, labelPaidBy, hasLabel, sendBy, tracking, arrivedAt, refundBy }` of the return row. The label itself is never in a page: `/order/label` (C42) fetches a fresh 5-minute link on the press. `can` lists what this reader may do now. Buyer: `reply`, `withdraw`, `undo_withdraw`, `escalate`, `reopen`, `mark_sent`. Seller: `reply`, `ask`, `accept`, `retry` (the same call as `accept`), `decline`, `answer_levuche`. Staff: `note`, `ask_buyer`, `decide`.
`money` is null, `sending` (Stripe took it, not settled), `sent` or `failed`. `why` says why it stands with Levuche: `buyer`, `not_done` (the seller said yes and did nothing) or `seller_closed`, so B-18 and SB-05b never tell a buyer they wrote when they didn't. `agreed` is what the seller said yes to, `{ do, amount, at, by }`, kept on the row (`act`, 31-data 4.12) so a teammate or a reload sees it. `asks` is Levuche's open question to this reader, `{ text, answerBy, at }`: to the seller only for the seller's side, to the buyer only for the buyer. `openedVia: 'system'` stays in the answer. Stored as `escalatedWhy`, `staffAsk`, `undoUntil` (31-data 4.12). Screens draw buttons from `can` and never work it out. `by` is `buyer`, `seller`, `levuche` or `system`; a member's name goes to the seller's side only. `trouble: 'refund_failed'` means the seller said yes and the money didn't go; `trouble: 'not_done'`, that another step (move, label, file) was refused. `state` is stored under the same name (M37, 31-data 4.12). `outsidePolicy` and `mustRefund` are stored when the request is made, so a changed setting never changes an old one.

**States.** Live is every state but `resolved` and `withdrawn`. One live request per bought line.

| From | Who | What | To | Then |
|---|---|---|---|---|
| | buyer | asks | `open` | S-10, B-10. `answerBy` = now + 7 days |
| `open` | seller | asks back | `waiting_buyer` | B-13. The clock stops, what's left is kept |
| `waiting_buyer` | buyer | replies | `open` | S-15. The rest of the clock, 2 days at least |
| `waiting_buyer` | nobody for 14 days | | `resolved`, `no_reply` | B-17. Can be reopened for 30 days |
| `open`, `waiting_buyer`, `escalated` | seller | says yes (`accept`) | `accepted` | `doBy` = now + 3 days; the same call then does it |
| `accepted` | it is done; for money: the last refund of it **settled** (`order.refund_settled`) | | `resolved` with `refunded`, `returned`, `cancelled`, `moved`, `redelivered`, `sent_again` | B-02, B-03, B-25, B-28, B-33 or B-34, first line "said yes" (B-11) |
| `accepted`, a return | 3 days before `sendBy` | | stays | `order_request.due`, `step: 'send_back'`: B-29 |
| `accepted`, a return | nobody sent it by `sendBy` (14 days, or later if the seller said so) | | `resolved`, `return_not_sent` | the return row stays `approved`, but `$unset liveLineKeys` and `lapsedAt` are written in the same step, and `returnCounts` leaves lapsed ones out (os/packages/shared/src/utils/commerce/shipping-returns.ts:210): the line is free to be asked for again. If the parcel comes after all, "It's here" still works |
| `accepted`, a return that arrived | seller, "It's not right: damaged or empty", with words | turns the refund down | `declined` | B-12, "Write to Levuche" at once. The return stays `delivered` (it can't go back, `RETURN_MOVES`, same file :191). Route `decline` |
| `accepted`, money not `sending` | `doBy` passed | | reminder a day, 3 times, then `escalated`, `why: 'not_done'` | S-18 each time; then L-01, B-18 in its form "said yes, not done" |
| `open`, `waiting_buyer` | seller | says no, with words | `declined` | B-12, with "Write to Levuche" |
| `declined` | 30 days of nothing | | `resolved`, `declined` | |
| `declined` | buyer asks about the same line with **another** `reason` | | the old one `resolved`, `declined`, in the same call; then the new one is made | S-10, 7 days. Without this a damaged parcel after a refused "changed my mind" would be a note on a dead request |
| `declined`, or `resolved` with `no_reply` | buyer, within 30 days, once | asks again | `open`, new 7 days | S-10. 409 when a newer request holds the line |
| `declined`, or `open` past `escalatableAt` | buyer | writes to Levuche | `escalated`, `why: 'buyer'` | L-01, B-18, S-19. After 3 days without a step by staff L-01 once more; `/staff/requests` is sorted by age and names the days |
| `escalated` | either side | answers Levuche, or the buyer adds something (`reply`) | stays | staff list. Who reads it: "Whose eyes" below |
| `escalated` | staff | decides | `resolved` with `agreed_buyer`, `agreed_seller` or `settled`, three more words of the open list `outcome` | B-15 |
| `open`, `waiting_buyer`; `accepted` only while `trouble` says the step was refused (`act.state: 'failed'`); a return until it is sent | buyer | takes it back | `withdrawn` | B-22 to the buyer, with "I didn't do this" (S-14 is a line) |
| `withdrawn`, 7 days | the buyer, from B-22 | undoes it (`undo-withdraw`) | `open`, the rest of the clock, 2 days at least | doesn't count as the one asking again. S-10. 409 when a newer request holds the line |
| any live | a bank dispute opens (`inquiry: false`) | | `on_hold` | B-16. Every clock stops. An **inquiry** holds nothing (M68): the seller may still refund, and the order page says so |
| `on_hold` | dispute won or dropped | | the state before | B-19. The rest of the clock, 2 days at least |
| `on_hold` | dispute lost | | `resolved`, `dispute_lost` | |
| any live | its lines are refunded in full another way | | `resolved`, `refunded` | |
| `resolved`, `refunded` | the bank sends the refund back days later (`order.refund_failed` with this `requestId`) | | `accepted`, `trouble: 'refund_failed'`, live again, new `doBy` 3 days | S-08, B-09. A newer live request on the line: this one stays resolved and the newer one gets the note |
| | the system: a call or an order was canceled and its refund failed (FL-08), and no close owes it (C2 pays its own) | opens kind `refund`, reason `other`, `openedVia: 'system'` | `open`, 7 days | S-08 went; no B-10. The buyer reads that their refund didn't go through, not that they asked, and `can` has no `withdraw` |
| | the system: the seller missed a call and the buyer didn't choose by `chooseBy` (C55) | opens kind `refund`, reason `seller_no_show`, `mustRefund`, `openedVia: 'system'`, whatever the windows say | `open`, 7 days | S-10; no B-10 |
| | buyer, when the seller's close is final | asks as usual | `escalated` at once, `why: 'seller_closed'` | L-01, B-18. While the site is only closing, everything goes as usual |

Each move is one write with `state` and `rev` in the filter. The loser gets 409 `REQUEST_STATE_CONFLICT` `{ state, answeredBy, answeredAt }`.

**Calls.** Buyer calls exist twice, one handler: with a session below `ME/`, with an order's link below `GUEST/orders/{id}/`. After a guest's orders moved to an account, the link still works, as the same person.

| Call | Body | Answer | Errors |
|---|---|---|---|
| `GET …/orders/{id}/requests/options` | | `{ kinds: [ { kind, lineKeys, reasons: [ { reason, until, mustRefund } ], refundMax, days } ], closed: [ { kind, reason: string \| null, endedOn: 'YYYY-MM-DD' \| null, why: 'too_late' \| 'no_returns' \| 'not_arrived' } ], instead: { do: 'cancel_booking' \| 'cancel_membership', until } \| null, blocked: { problem } \| null, liveRequestId }` | 404 |
| `POST …/orders/{id}/requests` **key** | `{ kind, reason, lineKeys?: string[], quantities?: { [lineKey]: integer }, arrivedOn?: 'YYYY-MM-DD', text: 1 to 2000, files?: string[] (5, 25 MB together), asked?: { amount?: integer, moveTo?: Date } }`. `quantities` for a return; `arrivedOn` for `damaged` or `wrong_item` when no arrival is known | 201 RequestView. 200 with the live one when a line already has one for the same reason: the text is added to it, no new clock; a `declined` one answers `can: ['reopen', 'escalate']` with it. Another reason on a `declined` line: see the states | 404 `ORDER_NOT_FOUND` · 409 `REQUEST_REFUSED` · 422 |
| `GET …/orders/{id}/requests` | | `{ docs }` | 404 |
| `GET ME/requests?state=live\|done&after` | | `{ docs, next }` | |
| `POST …/requests/{rid}/reply` **key** | `{ text, files? }`. In every live state, `escalated` too. While `asks` is open to the buyer it answers that question: the message is saved with `audience: 'buyer_staff'` and `asks` is cleared | RequestView | 409 · 422 `FILES_TOO_LARGE` |
| `POST …/requests/{rid}/withdraw`, `/undo-withdraw`, `/reopen` **key** | `{ text? }` | RequestView | 409 |
| `POST …/requests/{rid}/sent` **key** | `{ trackingNumber?: string (60), carrier?: string (40) }`: the buyer posted the return. Return `approved` → `in_transit`, `sentAt`; S-16a, and B-23 to the buyer | RequestView | 409 |
| `POST …/requests/{rid}/escalate` **key** | `{ text: 1 to 2000 }` | RequestView | 409 `problem: 'too_early'`, `from` |
| `GET WS/requests?box=yours\|buyer\|others\|done&kind&due=late\|soon&orderId&q&after` | | `{ docs, next, counts: { yours, late, buyer, others } }` | |
| `GET WS/requests/{rid}` | | `{ request, order, messages }`. `order` carries what a yes needs: payments with what is left of each, `refundedTotal`, lines, booking, return | 404 `REQUEST_NOT_FOUND` |
| `POST WS/requests/{rid}/reply` **key** | `{ text, files?, ask: boolean }`. `ask: true` moves it to `waiting_buyer` | RequestView | 409 |
| `POST WS/requests/{rid}/accept` **key** | `{ do: 'refund' \| 'return' \| 'cancel' \| 'move' \| 'redeliver', text?, …the fields of that step }`, below | `{ request, result }` | 409 · 422 `REFUND_REFUSED`, `SELLER_PAYS_RETURN` · 403 · 502 `REFUND_FAILED`, with `{ request, outcomeUnknown }`: the yes is kept, the money didn't go |
| `POST WS/requests/{rid}/decline` **key** | `{ text: 10 to 2000 }`. Also for a return that arrived damaged or empty | RequestView | 409 · 422 |
| `POST WS/requests/{rid}/answer-levuche` **key** | `{ text: 1 to 2000, files?: string[] }`, `selling:respond`. Only while `asks` is open. A message with `audience: 'staff'`: **the buyer never sees it**, nor the question. Clears `asks`; staff's list shows it | RequestView | 409 when nothing is asked |
| `POST WS/requests/{rid}/team-note` **key** | `{ text: 1 to 500 }`, `selling:respond`: "Ask them" of a helper who can't refund. A message with `audience: 'team'` (31-data 4.12), read by the seller's team only; S-15 to owner and admins, once until read | RequestView | 409 when ended |
| `POST SRV/messages/{messageId}/hide`, `/unhide` **key** | `{ staffRef, reason: string (200) }`: the other side reads "Hidden by Levuche" in its place, who wrote it still sees it, the text is kept as any other. Logged `message.hidden` | `{ hidden: boolean }` | 404 |
| `GET SRV/requests?state&sellerId&after`, `GET SRV/requests/{rid}?staffRef&reason` | | `{ docs, next }`, oldest `escalatedAt` first; `{ request, order, messages }`, the seller's answers to Levuche too, logged as C28 | 401 |
| `POST SRV/requests/{rid}/decide` **key** | `{ outcome: 'agreed_buyer' \| 'agreed_seller' \| 'settled', text, staffRef }`. **`agreed_buyer` needs something done** with this `requestId`: a settled refund, a sent file, a new time or parcel. Until then staff write `note` with `tellSeller`, and the state stays `escalated` | RequestView. When a console refund with this `requestId` has resolved it already, `decide` adds the words, sends B-15 and answers 200 | 409 `REQUEST_REFUSED`, `problem: 'nothing_done'` |
| `POST SRV/requests/{rid}/note` **key** | `{ text, staffRef, tellSeller?: true, answerBy?: 'YYYY-MM-DD' }`: kept as a message with `audience: 'staff'`, never shown to the buyer. With `tellSeller` the seller reads it as a question from Levuche (`asks`, "Answer by {date}") and gets one email (S-19) | RequestView | |
| `POST SRV/requests/{rid}/ask-buyer` **key** | `{ text: 1 to 2000, staffRef, answerBy?: 'YYYY-MM-DD' }`: `audience: 'buyer_staff'`, read by the buyer and staff, not by the seller; B-13 in its form from Levuche; the panel says "Levuche asked you something". The state stays `escalated`, no clock runs out on the buyer | RequestView | 409 when not `escalated` |

The four `SRV/requests` and two `SRV/messages` calls need the staff grant (C39).

**Whose eyes** (`audience` on the message, 31-data 4.12; one filter, `messagesFor(reader)`): none: buyer, seller, staff · `team`: the seller's team · `staff`: staff and, for an answer of the seller, its writer's team · `buyer_staff`: buyer and staff. Staff have one question open at a time: a new one takes the place of one not answered.

**Which box** (SS-16): `yours` = `open`, `accepted` with something still to do or `trouble`, `escalated` with `asks` · `buyer` = `waiting_buyer`, a return approved or on its way · `others` = other `escalated`, `on_hold`, `accepted` while the money is being sent · `done` = `declined`, `resolved`, `withdrawn`. One function, `boxOf(request)`, for list, counts and To do.

`REQUEST_REFUSED` `problem`: `not_paid`, `already_refunded`, `bank_dispute`, `free_order`, `tip` (on a tip only `by_mistake`), `too_late` with `instead: 'message'`, `no_returns`, `not_arrived`, `already_returning`, `nothing_done`, `limit`.

**Who may.** `selling:orders` reads. `selling:respond` (the helper, M44) replies, asks, declines, says yes to a return's shipping (`return`), and to the two answers that move no money, `move` and `redeliver`. Anything that moves money needs owner or admin: `selling:manage` accepts `refund` and `cancel`, makes the refund of a return, and buys a label. An agent's session reads; a write with `agent: true` in its token is 403 (M21).

**Yes is one call** (M69). `accept` checks, writes the yes, does the step through BuildBase's own service, and answers how it stands. "Try again" is the same call.

| `do` | Its fields | What it runs |
|---|---|---|
| `refund` | `lines?: [{ lineKey, amount }]` (lines of the request only) **or** `amount?: integer` (both missing: what was asked, else all that is left), `seenRefunded: integer` | `refundOrder`. An order paid at once: always `lines`, never a bare amount, so a line refunded in full loses its access. SS-17 opens SS-09's dialog, which has a tick for each line, and sends them. Only `amount`, less than all: split over the request's lines by what is left of each, and the dialog says "They keep what they bought". `act` keeps the lines. An order in parts: `{ paymentId, amount }` for each payment that has something left, **newest first**, **never lines**: a deposit's kind isn't `full`, and BuildBase refuses lines there (SM/refunds.service.ts:333, `laterPayment`: "A later payment is refunded as one amount, not by line."). Its access ends when all that was paid is back (`afterRefund`). Lines are for a payment of kind `full` |
| `return` | today's body of `…/returns/{id}/approve`: `provider?`, `carrier?`, `trackingNumber?`, `labelFileId?`, `to?`, `parcel?`, `note?` (`ajvReturnApprove`, SM/shipping-schemas.ts:377), and new `sendBy?` (14 days on at least), `labelPaidBy?`. `to` is allowed without a bought label. `labelPaidBy` was fixed and shown when the buyer asked (SM/returns.service.ts:313): it may only change from `buyer` to `seller`. For `damaged`, `wrong_item`, `not_as_described` it must be `seller`, else 422 `SELLER_PAYS_RETURN` | `approveReturn`. A label that costs money needs `selling:manage`. **On a `problem`** there is no return row yet: it is made first, `requestReturn` as the system, with the lines and quantities of the request (all units when none), without the window and without a delivery on record; `returnId` is written, then it is approved. Found by `requestId`, so a second press makes none |
| `cancel` | `amount?: integer`, 0 to all that is left (missing: all), `seenRefunded` | a call: `cancelBooking` with new `refundAmount?: integer` and `refundId`; today a seller's cancel gives all back (`refundDue`, SM/bookings.service.ts:1506). A membership: `cancelItemSubscription`, then the refund. An order not sent yet: the refund of its lines. The dialog shows the amount before the booking ends |
| `move` | `slotStart` | `rescheduleBooking`. Also for `seller_no_show`, on a call that is over: a new time is taken for the same booking (`afterMiss`, C55) |
| `redeliver` | a file: `uploadIds: string[] (5)`, `note?` · custom work: `note` · a parcel ("Send it again"): `shipment: { … }`, the body of a new shipment | files go to this buyer's grant alone (`extraFiles`, 31-data 4.6), come with the order's own files, outside its download limit; B-21. A file for everybody stays a new release. Also alone, without a request: `POST WS/sales/{orderId}/lines/{lineKey}/files` **key**, `selling:respond`. A parcel: a second shipment outside the ordered units (C52, `resend: true`) |

**Order of writes in `accept`:** 1 everything is checked (who may, amount, `seenRefunded`, time free, label) and nothing is written when it fails · 2 the row: `accepted`, `act: { do, amount, parts, … }` (answered as `agreed`), `doBy`; filter `state` and `rev` · 3 the step, through its service, which writes `requestId` on what it makes · 4 the row: `resolved` with its outcome, or `money: 'sending'` when Stripe hasn't settled it, and then `resolveRequest(orgId, requestId, outcome, ids)` runs on `order.refund_settled` of the last one · 5 event · 6 one email for all of it.
**It stops after 2, or Stripe refuses:** the request stays `accepted`, with `trouble` when it was refused, and everybody on the team sees "Try again". The call answers 502 for money, the step's own code for the rest (nothing is kept under the key, 1.5). Pressing again calls `accept` on `accepted`: it takes `act` from the row, not the body, and goes on. The refund runs under fixed ids of its own, `request-<rid>` or `request-<rid>-<paymentId>`, given to `refundOrder` as `refundId`: one already made is answered, one refused gets the next attempt's id (SM/refund-attempts.ts:29, :61), one whose answer was lost is looked up at Stripe first. So no press can pay twice, and a refused one never blocks the next.
**Another yes** (another `do` or amount) while `accepted`: allowed only when nothing has gone yet (`trouble` or no refund counted): `act` is written again. Else 409.

Every id named must be of the same order, else 422. A refund Levuche makes in the console takes `requestId` too (outcome `refunded`, B-02 with "Levuche refunded", S-36, B-15). A refund made from the order without a request resolves one whose lines are now fully refunded. A part of what was asked is an answer: `resolved`, `refunded`, and the line is free, so the buyer may ask again as a new request (no `reopen`).

**Returns are one kind.** `POST …/requests { kind: 'return' }` makes the message, the request, the `marketplace_returns` row, then `returnId`. For `by_mistake`, `changed_mind` and `other` the answer of `options` carries `shippingKept: true`: the form says before asking that the first shipping isn't given back. The older `POST …/orders/{id}/returns` goes the same way when the setting is on, so no return is without a request. Return `approved` → `accepted`; `refunded` → `resolved`; `rejected` → `declined`.

**Writes when asking:** 1 thread · 2 message · 3 the row, caught by the unique index when a line has one · 4 return row and `returnId` · 5 event · 6 emails. A stop after 2 leaves a message the seller still reads. A return request with no `returnId` after an hour is closed by the hourly pass.

- **Files** (M39): up to 5, 25 MB **together**, scanned. They use the thread's own upload (C11), whose own bound is 25 MB for each file (P/utils/messaging.ts:61); the sum is checked by our Worker before the first upload and by BuildBase when the message is made: 422 `FILES_TOO_LARGE`.
- **Limits:** 5 new requests a day per order, 20 a day per buyer, 1 escalation per opening, 20 replies an hour per request.
- **Events:** `order_request.created`, `.updated`, `.due`, `.escalated`, and inside BuildBase only `.asked_seller`, `.asked_buyer` (6.2). **Emails**, all by BuildBase: B-10, B-12 to B-19, B-21, B-22, B-23, B-25, B-27, B-29, S-10 to S-13, S-16a, S-16b, S-18, S-19, L-01. Words of a buyer or seller in them go through `mailExcerpt` (C11). B-11, B-26, B-28, S-14 are lines or screens, no emails.
- **Audit:** `request.<state>`, key `request:<id>:<rev>`.
- **Files to change:** os: new model, controller, new SM/requests.service.ts, request-schemas.ts, request-clocks.service.ts, routes under public/me, guest, workspaces, server, marketplace; hooks in refunds.service.ts (:846, :2189), bookings.service.ts:1517 and :1616, returns.service.ts:245, :381, :438, :483, subscriptions.service.ts:2681. `bookings.service.ts` gains `refundAmount`, `refundId`; `returns.service.ts` `lapsedAt`. sdk: `RequestsApi`, `useOrderRequests`, `useSellerRequests`, `useRequest`. app: C42, C46, C48, SS-16, SS-17.
- **Tests:** a reason outside the list is 400 · every row of both tables · two members at once, one wins · 3 days used, 5 silent, reply: 4 left · 6 used, pause, reply: 2 left · a dispute holds it and brings it back · another order's request id is 404, another buyer's too · **balance too low on yes, money added, Try again: one refund** · our server stopped after the yes: a teammate reloads, sees Try again, one refund · an order of two payments, all back: two refunds, resolved after the second settled, one email · a deposit alone refunded: no `lines` in the call, no 422 · two files asked, one line paid back: its file closes, the other opens · a damaged parcel reported as a problem, answered with "send it back": one return row though pressed twice · the seller turns returns off after the sale: the buyer still has their days · taken back while the money is being sent: 409 · the seller cancels a late call with 0 back · `agreed_buyer` with nothing done: 409 · Levuche's question to the seller: not in the buyer's read, as text · an inquiry opens: the request goes on · taken back by a stranger: B-22, undone, the clock runs on · a damaged parcel after a refused "changed my mind": a new request with 7 days · a return not sent in 14 days: the line can be asked for again · a buyer pays for sending back a broken item: 422 · agent write 403.

### C11 Messages for guests

Phase 3 · setting `guestMessages` · M20

Today a seller can open a thread on a guest's order but the guest has no route to it, and the thread doesn't follow when the order moves to an account (S/services/messaging/messaging.service.ts:328, SM/orders.service.ts:3034).

**Guest routes**, same bodies and answers as the signed-in ones, keyed by the order, never by a thread id. Each is mounted below `SRV/guest/orders/{id}` too, which is what Levuche calls (C37):

| Call | Body | Notes |
|---|---|---|
| `POST GUEST/orders/{id}/thread` | `{}` | opens or answers the order's thread |
| `GET …/thread/messages?before&limit` | | `{ docs, hasMore }` |
| `POST …/thread/messages` **key** | `{ text: up to 4000, attachments?: string[] (5) }` | 422 `MESSAGE_REFUSED`, `FILES_TOO_LARGE` |
| `POST …/thread/read` | `{}` | |
| `POST …/thread/attachments`, `…/{uploadId}/complete` | as `ME/threads` | 503 `UPLOADS_UNAVAILABLE` |
| `GET …/thread/messages/{messageId}/attachments/{fileId}/link` | | 5-minute link |

The browser can't hold the order token for a direct upload to storage: the page's form posts to the sites Worker, which streams each file on. How it takes a form without filling its memory: C42, "Uploads". Without scripts the same form works. Up to 5 files, 25 MB together (M39), as C10.

**A free claim alone** (nothing paid) can't send a file in its first 24 hours, by message or request: 422 `MESSAGE_REFUSED`, `problem: 'too_new'`. Anyone can claim under a made-up name, and a file is the best bait.

**Words in our emails.** One function, `mailExcerpt(text, 200)`, for every email that carries what a buyer, seller or fan typed (B-08, B-13, B-15, B-20, B-50's note, S-10, S-15, S-19): web addresses become "[link]" (the pattern of `maskContactDetails`, P/utils/messaging.ts:233), line breaks become spaces, cut at 200 letters, escaped. The whole text stands only on our page. A mail from Levuche's address must never carry a stranger's link. The setting that hides contact details in the messages themselves (`maskContactDetails`, :156, off by default) stays off: 40-infra 6.6 says why.

**Who the guest is on the thread.** `{ type: 'guest', id: <email key> }`, or the account the order moved to. The handler takes the buyer from the order as it is now and adds the participant when it's missing.

**Moving.** `rekeyBuyer(orgId, from, to, reason)` (31-data) replaces the calls inside `attachGuestPurchases` and also moves threads, message authors, returns and coupon uses. It must ship **before** guest routes open, with its one catch-up run.

- **Emails:** B-20 to the buyer, S-15 to the seller, once until read. `message-received` gets the order link for guests.
- **Limits:** 20 messages an hour per order, 10 a minute per visitor and order (C37), 5 uploads an hour per order.
- **Blocked buyer (C29):** can't send; can still read, open requests about paid orders and escalate.
- **Audit:** none per message. **Event:** `message.created` exists.
- **Files:** os: S/routes/v1/guest/index.ts, SM/order-threads.service.ts, orders.service.ts:3034, messaging service and controllers. sdk: `GuestApi.thread*`, `OrderThread` with an order link.
- **Errors:** 404 a wrong link · 422 as above, a blocked buyer too (`MESSAGE_REFUSED`, `problem: 'blocked'`) · 429 · 503 `UPLOADS_UNAVAILABLE`. **Order of writes:** thread · files completed · message · event · one email until read.
- **Tests:** seller writes first, guest reads by link · guest signs in, thread is theirs, the link still opens it · one order's link never reads another thread · a message with a web address: the email says [link], the page shows it · a claim an hour old can't send a file · read flag right for both after the move.

### C12 The order's link

**Phase 0: key ring** (M16, M55). Shape, change-over and what is signed: 31-data 4.17. In short: `ORDER_LINK_KEYS` is a ring of keys with a 3-character id each, the first signs, all open. **A new token is `<id><43 characters>`, 46 in all, no separator; one from before is 43 characters** and is checked with the first key, saved as `ORDER_LINK_LEGACY_SECRET`, for ever. The length tells which. Covers order, cart, resume, gift and calendar tokens, the payout confirm link (SM/affiliate-destinations.service.ts:136) and calendar sign-in. Unset: exactly today. Levuche takes only `[A-Za-z0-9_-]{8,200}` as a token (app/src/lib/selling/order.ts:17) and the header is cut at 128 characters, so the shape has no dot and stays far below both. **First step of all, before any other:** today's secret is written out into `ORDER_LINK_LEGACY_SECRET`. The code logs at start whether the saved value matches, never the value.

**Phase 1: replace one link** · setting `replaceableOrderLinks`. `link.version` on the order, absent means 0; it is part of what is signed. Raising it ends the older order, calendar and resume links of that order. **A gift link stays at version 0:** it belongs to the person who got the gift (`giftToken`, SM/gifts.service.ts), and nobody would tell them.

| Call | Who | Body | Answer |
|---|---|---|---|
| `POST ME/orders/{id}/link/replace` **key** | the buyer | `{}` | `{ replaced: true, sentTo: "m•••@example.com", orderUrl }` |
| `POST GUEST/orders/{id}/link/replace` **key** | holder of the link | `{}` | `{ replaced: true, sentTo }`: never the new link, so a stranger with a leaked one can't keep it |
| `POST WS/sales/{id}/link/replace` **key** | `selling:respond` (phase 1: `selling:manage`) | `{ reason?: string }` | `{ replaced: true, sentTo }` |
| `POST SRV/orders/{id}/link/replace` **key** | staff (C39) | `{ staffRef, reason }` | same |
| `POST ME/orders/links/replace-all` **key** (phase 3) | the person, recent sign-in | `{}` | 202 `{ orders: n }`. For someone whose inbox was open to a thief: a job raises the version of each order bought by them, 500 a step, then **one** email, B-55b, with the list of orders and the way to the buyer site, no links in it. One a day |

- **Writes:** 1 `$inc link.version` with the version read in the filter, `replacedAt`, `replacedBy` · 2 bookings' calendar links follow, as they're made from the same version · 3 B-55 with the new link, claimed once per version · 4 event `order.link_replaced` `{ orderId, sellerId, version }`, never the link.
- **Errors:** 404; 429 `ORDER_LINK_LIMITED` after 3 a day per order. A lost race answers 200 with the version that won.
- **An old link** answers 404, as any wrong one. The page can't tell which it was, and says both things: "Open the newest email about your order".
- **Everything that checks must read the order.** `orderTokenMatches(orgId, id, token)` becomes `orderLinkMatches(order, token)`. Callers: SM/orders.service.ts:2997 and :3007, returns.service.ts:170, invoices.service.ts:388, part-routes.ts:52, gifts.service.ts:94, S/routes/v1/guest/index.ts:531, :652, :696, :1001. Everything that makes one: system-event-emitter.service.ts:3379, :3439, bookings.service.ts:1875, shipments.service.ts:254, buyer-by-email.service.ts:89, carts.service.ts:2176. Remove the old function so the compiler finds a missed one. Deploy the reading code everywhere before the switch.
- **Audit:** `order.link_replaced`. **Files:** those, plus sdk `OrdersApi.replaceLink`, `SalesApi.replaceLink`, app SS-09 and C42.
- **Emails:** B-55, by BuildBase on `order.link_replaced`; not when the version rose with a corrected address (B-56c carries it).
- **Tests:** a gift opened by its own link still opens after the giver replaced theirs · replace-all on 3 orders: 3 old links 404, one email · phase 0: an old link opens before and after a ring is set; a new one matches `^[a-z0-9]{3}[A-Za-z0-9_-]{43}$`; a ring of two accepts both · phase 1: old link 404 after replace, new one works; downloads, invoice, booking, returns and parts all refuse the old one, thread and requests too in phase 3.

### C13 Correcting a buyer's address, and sending the receipt again

Phase 3 for correcting (M60); **sending again in phase 1**, for the org key too (M46, D10) · setting `buyerEmailCorrection` for correcting only

| Call | Who | Body | Answer |
|---|---|---|---|
| `POST WS/sales/{id}/receipt/resend` **key** | `selling:respond` (phase 1: `selling:manage`) | `{}` | `{ sentTo: "m•••@…" }` |
| `POST SRV/orders/{id}/receipt/resend` **key** | org key, `marketplace_order_links` update (C37). For staff on one order (C48) and any later server job (M46). It never changes the address, so no staff grant is asked | `{ staffRef?: string }` | same; 404; 429 with `Retry-After` |
| `POST GUEST/orders/{id}/receipt/resend` **key** | holder of the link | `{}` | same |
| `POST SRV/buyers/resend-receipts` | org key, `marketplace_order_links` update (C37). When only the address is known: SB-04 and a free claim asked for again (FL-03) | `{ email, sellerId, withinHours: 24 }` | 202 `{ ok: true }` always |
| `POST WS/sales/{id}/buyer-email` **key** | `selling:manage` | `{ email, emailConfirm }` | 202 `{ sentTo }` |
| `POST GUEST/orders/{id}/buyer-email` **key** | holder of the link | same | same |
| `DELETE GUEST/orders/{id}/buyer-email` **key** | holder of the link | none | `{ stopped: true }`: a waiting change ends, nothing moved. After the move: 409 `BUYER_EMAIL_LOCKED`, `problem: 'recently_changed'` |
| `POST GUEST/buyer-email/confirm`; Levuche calls it below `SRV/guest/` (C37) | the emailed code | `{ orderId, code }` | `{ confirmed: true, movesAt }`, or `{ corrected: true, orderUrl }` when there is no wait |
| `POST GUEST/buyer-email/stop`; Levuche calls it below `SRV/guest/` (C37) | the "This wasn't me" link in B-56b, no sign-in | `{ orderId, token }` | `{ stopped: true }` before the move · `{ putBack: true }` in the 30 days after it · after that `{ stopped: false, why: 'too_late' }`, which also sends L-06 once |
| `POST SRV/orders/{id}/buyer-email` **key** | staff (C39) | `{ email, staffRef, reason, now?: true }` | 202 `{ sentTo }`. The only way when it is locked; `now` skips the wait after staff saw proof, logged |

- **One clock** (M98): 72 hours from the ask. The new inbox confirms within the first 24, else the change ends. B-56b goes at the ask, so it can name the day.
- **Why a code and a wait:** the code proves only that the new inbox is real, not that it's the buyer's. A stranger with a leaked receipt, or a seller with a second inbox, could else take an order for good in a minute, files and refund request with it. So the old address has 72 hours to stop it, and 30 days to take it back.
- **The steps:** 1 asked: B-56a with the code to the new address, B-56b with the stop link to the old one; the code lasts 24 hours and works once · 2 code entered: the change is `ready`, `movesAt` = **72 hours after it was asked**; nothing moves · 3 the hourly pass at `movesAt`: reads the order again, then `rekeyBuyer` with this order's id, which recounts both buyers of SS-18 and merges nobody (31-data 4.13); `contactFix: { at, by, fromHash, fromSealed, backUntil }`, where `fromSealed` is the old address sealed with a key derived from the ring (31-data 4.17, `order-contact-seal-v1`), dropped after 30 days; link version up (C12); B-56c, the receipt, to the new address; B-56d "your order has moved" with the same stop link to the old one.
- **No wait** only when this order's receipt `bounced` (`receipt.status`): the old address never worked, so nobody is there to stop it. Then steps 2 and 3 are one.
- **Stopped** before the move: B-57 to the **old** address, which keeps the order, and S-17 to the seller when a seller asked. The new address hears nothing: it may be a stranger's. **Put back** within 30 days: `rekeyBuyer` the other way with `fromSealed`, link version up again, B-57 and the receipt to the old address, B-57b to the new one, S-17; `recently_changed` holds for 30 days more. The stop link opens our page `/order/email?order=<id>&stop=<token>`, whose button posts, so a mail scanner stops nothing. The order's id stands in the link, so the row is found by id and only its token hash compared: a search by a hash alone would read all orders, on a route open to anyone.
- **Refused**, 409 `BUYER_EMAIL_LOCKED` with `problem`: `has_account` (the person changes it in their account), `same`, `recently_changed` (30 days), and `staff_only` while a request or a real bank dispute is open, or when a file of the order was opened in the last 14 days (`downloadedLastAt`). Checked when asked, at the code, and at the move.
- **Kept:** the waiting change is `contactChange` on the order, what was done is `contactFix` (31-data 4.6). SS-09 and the order page read `contactChange: { sentTo, state: 'asked' | 'ready', askedAt, expiresAt, movesAt } | null`, addresses masked; `DELETE WS/sales/{id}/buyer-email` **key** takes it back.
- **The same order only, the same address only:** sending again never goes to a new address.
- **Errors:** 404 no such order or a wrong link · 409 `BUYER_EMAIL_LOCKED` · 422 `code_wrong`, `code_expired`, addresses that differ · 429 with `Retry-After`.
- **Limits:** resend once a minute and 3 a day per order, all callers together; corrections 3 a day per order, 10 a day per seller; 5 wrong codes end a change.
- **Files:** os: orders.service.ts, new SM/buyer-email.service.ts, order-schemas.ts, guest, workspaces/sales and server order routes, the mail provider's report handler. sdk: `SalesApi.resendReceipt`, `.correctBuyerEmail`. app: SW/order.ts, SS-09, C48.
- **Events:** `order.buyer_changed` `{ orderId, sellerId }`; inside BuildBase only, for the emails: `order.buyer_change_asked` (B-56a, B-56b), `order.buyer_change_stopped` with `putBack: boolean` (B-57, B-57b, S-17), `order.buyer_change_late` (L-06). **Audit:** `order.contact_fixed`.
- **The receipt's state** goes on the sale **and on the buyer's own view**: `receipt: { status: 'sent' | 'delivered' | 'bounced' | 'unknown', at }` in `GET WS/sales/{id}`, `GUEST` and `ME` (C27), kept in the order's `receipt` (31-data 4.6), from the mail provider's report on the receipt's message id. A bounce shows on SS-09 in phase 1 already, and tells the buyer on the order page, the only screen they'll see, that nothing came.
- **Tests:** a stranger with the link confirms their own inbox: after 71 hours the order is still the buyer's; the old address stops it; nothing moved · not stopped: moved at 72 hours, put back on day 20, files closed for the thief, the old address holds a working link · receipt bounced: moved at once · with a live request, or a file opened yesterday: `staff_only`, for the seller too · the link's id of another order with this token: 404 · wrong code · the old link dies · resend never changes the address · the server call says the same for an unknown address.

### C14 One payout address per person

Phase 2 · setting `sharedPayee` · M14 · FL-16

`marketplace_payees` (31-data), one row per person. PayPal only on Levuche; the field is an open list.

| Call | Who | Body | Answer |
|---|---|---|---|
| `GET ME/affiliates/payout-destination` | the person | | below |
| `PUT` same **key** | recent sign-in | `{ method: 'paypal', paypalEmail, paypalEmailConfirm, country?, legalName?, isBusiness? }`, the last three as C56 | same, 202 while it waits for the link. An address of `different` that was confirmed before: 200, used at once, with the latest `holdUntil` of the rows |
| `POST …/payout-destination/resend` **key** | the person | `{}` | `{ sentTo }`, 3 a day |
| `POST …/payout-destination/keep` **key** | the person | `{}`: drops the waiting change, F-17 | same as `GET` |
| `POST …/payout-destination/retry` **key** | the person | `{}`, only while `problem` is set: the same address again, because the usual cure is to open a PayPal account with it. Clears `problem`; the next daily run sends. No new wait: the address didn't change | same as `GET`; 409 when there is no `problem`. 3 a day |
| `POST GUEST/payout-destination/confirm` | the emailed link | `{ payeeId, token }` | `{ confirmed: true, holdUntil }`. The page drawn is the buyer site's `/earnings/paypal/confirm?p=<payee id>&token=`, which posts it |
| `POST GUEST/payout-destination/stop` | the "This wasn't me" link in F-11a and F-11b, no sign-in | `{ payeeId, token }` | `{ stopped: true }` while the change waits or during its 72 hours: the address before it counts again, or none; every session of the person ends, **at the stores too** (C58, the way without a session); the payout rows of that address not sent yet go back to waiting. After: `{ stopped: false, why: 'too_late' }`, L-06 once, from the call itself, no event |

```json
{ "method": "paypal", "paypalEmail": "fan@example.com", "state": "ok",
  "confirmedAt": "…", "holdUntil": null,
  "pending": { "paypalEmail": "new@example.com", "sentTo": "n•••@example.com", "expiresAt": "…" },
  "problem": null,
  "usedBy": [ { "affiliateId": "…", "programId": "…", "programName": "Ana Studio" } ],
  "different": [ ] }
```

`different` holds old addresses per program, `[{ affiliateId, programName, paypalEmail, confirmed }]`, whole because they are the person's own, when a person's rows disagree and no payee exists: SB-34 then asks which one to use. Nothing is guessed.

- **The wait** of 72 hours (`payoutHoldHours`) comes after **every** confirm, the first address ever too (today's code does the same, SM/affiliate-destinations.service.ts:297, :378). A fan with money and no address is the best target there is: F-13 even says so. F-11a and F-11b go always.
- **`confirm` and `stop`** come from the buyer Worker, which has no key, so BuildBase would count one address for everybody: they are counted per payee, 10 tries an hour, never by address (C37).
- **Errors:** 422 addresses differ or aren't an address (a missing country isn't one: the address is saved, payments wait, F-13 asks) · 403 `reauth_required` · 409 `PAYOUT_METHOD_NOT_OPEN` `{ programs }` · 429.
- **The old route** `PUT ME/affiliates/{id}/payout-method` answers 409 `PAYOUT_DESTINATION_SHARED` when the row has a `payeeId`, unless `{ override: true }`. Levuche never sends that.
- **Writes on a change:** 1 `pending` on the payee with a token hash · 2 F-10 to the new address, F-11a to the account's email · 3 on confirm: address, `confirmedAt`, `changedAt`, `holdUntil` = now + `payoutHoldHours` (72), filter on the token hash · 4 `payeeId` set on every affiliate row of the person; a row made later gets it when it's made (`createAffiliateRow`) · 5 mirrored to the rows while old code can run · 6 F-11b, F-11c.
- **The payout job** (S/vendors/bullmq/queue/marketplace/affiliatePayouts.ts:115) reads the payee when `payeeId` is set. A payout being sent keeps the address it began with. Payouts stay one per program (M15).
- **PayPal says no:** `problem` is set from its answer, F-12 goes, the money stays owed, and nothing is sent again until `retry` or a new address clears `problem`.
- **Events:** `affiliate.payout_destination_changed` `{ userId, affiliateIds }`, no address (F-11b, F-11c). Inside BuildBase only: `affiliate.payout_destination_asked` (F-10, F-11a), `affiliate.payout_destination_kept` (F-17, also when the 48 hours pass). **Audit:** `payee.changed`, `payee.confirmed`.
- **Files:** os: new model, new SM/payees.service.ts, affiliate-destinations.service.ts, affiliates.service.ts:2241, affiliate-routes.ts, S/routes/v1/public/me/affiliates.ts, payout queue, erasure. sdk: `AffiliatesApi.payoutDestination`, `usePayoutDestination`. app: C41, and the join page's box (app/src/app/affiliates/join/[programId]/how-paid.tsx) links there.
- **Tests:** first address of a fan with $80 ready: nothing is paid for 72 hours, stopped from the old mail link while signed out: nothing ever goes there · PayPal refused, `retry`: paid next day · a stop token with another payee's id: 404 · two programs, one change, both pay the new address after the wait · link from an older change is refused · joining a third program needs no typing · a removed fan with money owed can still change it (D14) · deleting the account clears it only when nothing is owed.

### C15 Earnings over all programs

Phase 2 · no setting, a new read · SB-33

`GET ME/affiliates/summary`

```json
{ "currencies": [ { "currency": "usd", "held": 1200, "ready": 800, "paid": 5400, "takenBack": 300, "owedByYou": 0,
                    "nextPayout": { "on": "2027-02-12", "amount": 800, "why": null } } ],
  "programs": [ { "affiliateId": "…", "programId": "…", "programName": "Ana Studio", "owner": "workspace",
                  "workspaceId": "…", "status": "active", "pausedFor": null, "code": "MIA10", "earnedEmails": true,
                  "terms": { "kind": "percent", "percentBps": 2000, "windowDays": 90, "holdDays": 30, "minPayout": 2500, "currency": "usd" },
                  "totals": [ { "currency": "usd", "held": 0, "ready": 800, "paid": 0, "untilMinimum": 1700,
                                  "nextPayout": { "on": null, "amount": 0, "why": "below_minimum" }, "heldUntil": null } ] } ],
  "destination": { "state": "ok", "holdUntil": null },
  "paidThisYear": [ { "currency": "usd", "amount": 5400 } ] }
```

- `owner` is `workspace` or `org` (Levuche's own program, `workspaceId` null). The person's link is made on our side: the site's address from C40 plus `?ref=<code>`, or levuche.com's.
- `held` is `pending`, `ready` is `approved` in the commission rows. Currencies are never added together. `untilMinimum` is per program, 0 when reached. **An ended program has no least amount** (M99): with `endedBy` set (C2 step 6, or its owner ended it) the job uses 0 from `endedAt` on, for a close that can be undone from `reversibleUntil` on, so `below_minimum` is never answered for it after that day. Without it $8 under $25 at a closed site would never be paid, because no new sale can come.
- `pausedFor` is `seller`, `terms` or null, stored with the pause (31-data 4.11). `terms`: paused because the fan hasn't agreed to new terms (C57); agreeing starts it again at once.
- `status` is `active`, `pending`, `paused`, `ended`, `refused`. `refused` is a row banned while it was still waiting (`statusFrom: 'pending'`, 31-data 4.11): listed for 30 days from `statusChangedAt` so SB-33 can say "said no this time", then left out. A fan banned later sees `ended`, and money waiting for the owner's OK (Dec 23) as `held` with `review: true`.
- `earnedEmails` is the fan's switch of C35, true when nothing is stored.
- `nextPayout`, per currency and **per program**, says what really goes out: `{ on, amount, why }`. `amount` is what the next run will send; what won't go says `why: 'no_address' | 'country' | 'tax_form' | 'below_minimum' | 'hold' | 'review' | 'problem'`. The one per currency adds up the programs, so five programs with $8 each and a least amount of $25 answer `amount: 0`, `below_minimum`, not $40. `heldUntil` is the day the newest held share is free.
- `paid` is all of it, in every place; the year's sum is only `paidThisYear`.
- `GET ME/affiliates/commissions` and `/payouts` gain `from`, `to`, `programName`, and on payouts `sentTo` masked.
- **Errors:** 401, 503. **Limits:** session. **Cost:** one aggregation on `{ affiliateId, status, currency }`; index with the feature.
- **Files:** SM/affiliates.service.ts, affiliate-routes.ts, me/affiliates.ts:128, sdk `useMyEarnings`.
- **Order of writes:** none: a read. `lastActiveAt` on the payee moves once a day by it (C56).
- **Tests:** a closed site, $8 ready, least amount $25: paid on day 31, undone on day 20: still below the least · a paused program keeps its least amount · five programs under their least amount: nothing goes out and the total says so · paused for terms and paused by the seller read apart · two currencies stay apart · reversed after paid shows in `takenBack` and `owedByYou` · Levuche's own program and a seller's in one answer.


### C16 A second verified email

Phase 4 · `multipleEmails` in the sign-in settings · M17 · SB-40, FL-21

Storage: `users_emails` (31-data 4.15). `users.email` stays the main address. One function, `setUserEmails()`, writes both.

| Call | Who | Body | Answer | Errors |
|---|---|---|---|---|
| `GET ME/emails` | the person | | `{ "docs": [ { "id": "…", "email": "me@example.com", "primary": true, "state": "verified", "verifiedAt": "…", "addedAt": "…" } ], "max": 5 }` | 401 |
| `POST ME/emails` **key** | recent sign-in | `{ email }` | 202 `{ "sentTo": "n•••@example.com", "expiresAt": "…" }`, the same when the address is taken | 422 not an address, or `too_many_emails` · 429 `cooldown` |
| `POST ME/emails/confirm` | the person | `{ email, code }` | `{ email: {…}, ordersJoined: 3 }` | 422 `code_wrong`, `code_expired` · 409 `email_unavailable` |
| `POST ME/emails/{id}/primary` **key** | recent sign-in | `{}` | the list | 409 `email_not_verified` |
| `POST GUEST/account-email/undo` | the "This wasn't me" link in A-06 and A-07, no sign-in, 72 hours, once | `{ id, token }`: the row of `users_emails` is found by its id from the link, `/account/emails/undo?u=<id>&token=`, never by the hash | `{ undone: true }`: the added address goes, or the old main one comes back, and every session ends, at the stores too (C58, the way without a session: nobody holds one here) | 409 `too_late` |
| `DELETE ME/emails/{id}` **key** | recent sign-in | | the list | 422 `email_is_primary`, `last_email` |

- **Taken by somebody else:** said only at confirm, when the person has proved the address is theirs. Two accounts are never joined in this plan. The words send them to sign in with that address.
- **Writes at confirm:** 1 the row `verified` (the unique index decides) · 2 `rekeyBuyer` from that address's guest key to the person, reason `email_added` · 3 A-06 to every other address · 4 event.
- **Signing in** with any verified address opens the same account: every lookup by email goes through one function, `findUserByVerifiedEmail(orgId, email)`. Callers: one-time code, sign-in link, social sign-in, enterprise sign-in checks, `verifiedUserIdOf` (SM/buyer-by-email.service.ts:25), imports, invitations, block and delete.
- **Removing** an address leaves its orders with the account. New guest orders with it are a guest's again.
- **Refused:** guest and agent accounts can't have a second address (422 `not_for_this_account`).
- **Limits:** a code lasts 10 minutes, 5 wrong tries end it, 5 codes an hour per person, 3 per address. Codes live in the same short store as sign-in codes, never in a collection; the undo link's hash is on the `users_emails` row for 72 hours.
- **Events:** `user.email_added`, `user.email_removed`, and `user.email_changed` (exists; A-07 goes today for the dashboard's change of address, S/routes/v1/public/profile, and goes on; the buyer site has no such change before phase 4), each `{ userId }`, no address. **Emails:** A-05 to A-08; A-05b goes to an address that already has an account, instead of the code. **Audit:** security log `account.email_added`, `account.email_removed`, `account.email_primary`.
- **Files:** os: model `users_emails`, S/services/auth/email-change.service.ts:92 and :183, code and link sign-in, buyer-by-email.service.ts, user deletion, new S/routes/v1/public/me/emails.ts. sdk: `AccountApi.emails`, `useMyEmails`. app: C41.
- **Tests:** two people confirm the same address at once, one wins · a guest order under the new address shows on SB-31 · sign in with the second address lands in the same account · removing the main one is refused · the taken address answers like a free one until confirm.

### C18 Hand a site to someone else

Phase 4 · setting `ownerChange` · SS-26, FL-22

| Call | Who | Body | Answer | Errors |
|---|---|---|---|---|
| `GET WS/ownership` | owner, admins | | `{ createdBy, offer: { id, toEmail, state, expiresAt, keepMe } \| null, problems: [], moves: [], stays: [] }` | 403 |
| `POST WS/ownership/offer` **key** | owner, recent sign-in | `{ email, keepMe: 'admin' \| 'leave', keepSeller?: false, confirm: string }` | 201 `{ offer }` | 409 `OWNERSHIP_REFUSED` `{ problems }` · 422 `CONFIRM_MISMATCH` |
| `DELETE WS/ownership/offer` **key** | owner | | `{ offer: null }` | 409 when accepted already |
| `GET ME/ownership-offers` | the person, verified email | | `{ docs: [ { id, workspaceName, from, expiresAt, moves, stays } ] }` | |
| `POST ME/ownership-offers/{id}/accept` **key** | the same, recent sign-in | `{ agree: true }` | `{ state: 'done' \| 'waiting_seller', workspaceId }` | 409 `OWNERSHIP_REFUSED`, 404 when not for this address |
| `POST ME/ownership-offers/{id}/decline` **key** | the same | `{}` | `{ state: 'declined' }` | |

`problems`: `dispute_open`, `refund_pending`, `payout_failing`, `closing`, `offer_open`, `plan_paid_by_owner`, `not_a_person`. Checked at the offer and again at accept.

`keepSeller: true` is refused (`problems: ['needs_support']`) for now; the field is there so nothing changes later. States and the seven steps with their order: 31-data 4.15. Each step is marked on the row; the hourly pass goes on from the last one.

**The same site, a new seller, without another person** (M92). Built together with the first of these four, whenever somebody needs it; nothing extra is stored before.

| `startedFor` | Asked | Whose yes | What runs |
|---|---|---|---|
| `handover` | the calls above | both people | all seven steps of 31-data 4.15 |
| `moved_country`, `new_business` | the owner writes to us (SS-15, "I moved to another country", "Another business") | staff: `POST SRV/sellers/{id}/succeed` **key** `{ reason, staffRef, note }`, grant `marketplace_staff` | the old seller winds down with that reason (C2), keeps its orders, refunds, disputes and payouts, and the **same** owner acts for both; `sites.seller_ref` NULL; the owner goes through SS-02 again, with a new Stripe account in the new country, new terms, new presses |
| `came_back` | the owner of a site whose close is final writes to us | the same call | nothing winds down: the old seller stays closed. Our side also empties `closing_at`, `closing_by`, `close_reason`, `closed_at` (31-data 4.5) |

`POST WS/selling` makes a second seller only when the last one has a `succeed` or a finished handover: else 409 `SELLER_STATE_CONFLICT`. Before it is built, the answer to all three is "write to us", and staff keep a list. Tests, when built: a creator who moved: old receipts name the old seller and its refund works, new sales the new one, "To do" shows only the new one's rows, the old one closes 180 days after its last payment · a site that came back sells, its old closed orders open.

- **Owner of record** is `createdBy`; the maker stays in `originalCreatedBy`. There is no `ownerId` anywhere (M42).
- **Never moves:** Stripe account, old orders, buyers, their yes and their stops (M25), requests, disputes, fans' programs, buyers' answers, tips, service orders. The workspace and the site stay the same ids, so **a filter by workspace or site would hand all of them to the new owner** (M83): every list on both sides asks by `sellerId` (1.1, point 4). The old seller row winds down with reason `handover` (C2), is reached by `sellerId`, and gets `current: false`. Its old owner keeps the seller's rights for it through `formerOwnerId`: `WS/…` routes about orders accept `?sellerId=` and check it against that field.
- **Lookups:** every "seller of this workspace" means the row with `current: true`. One function, `sellerOfWorkspace(orgId, workspaceId)`, built in phase 1 although it answers the only row until phase 4, so no route has to be found again then; the unique index covers live rows only (S/model/marketplace/sellers.model.ts:212).
- **On our side:** at Accept `sites.seller_ref` becomes NULL and the row of `site_sellers` gets its `to_at`; the new seller goes in when they start selling. Events that name only a seller (`payout.failed`, `seller.closed`) find their site in `site_sellers`, not in `seller_ref`, so the old seller's last 180 days still work and never show in the new owner's "To do".
- **Events:** `workspace.owner_changed` `{ workspaceId, fromUserId, toUserId, oldSellerId, newSellerId }`, `seller.closing`. Inside BuildBase only: `workspace.owner_offer` `{ changeId, state }`. **Emails:** S-70, S-72a, S-72b, S-73 on the offer, S-71a, S-71b, S-74 and F-15 on the change, by BuildBase; B-50 with handover words by Levuche (C43) on `workspace.owner_changed`. **Audit:** `owner.changed`. **Limits:** 5 offers a day per workspace.
- **Files:** os: `workspaces_owner_changes`, new S/services/workspace/ownership.service.ts, workspaces.model (`originalCreatedBy`), sellers.model.ts, sellers.service.ts, routes. sdk: `WorkspacesApi.ownership`, `useOwnershipOffers`. app: SS-26, C46 for the event, `sites.seller_ref` and holder (31-data 4.15 step 7).
- **Tests:** the new owner opens Orders, Buyers, Inbox, service orders, tips, To do and the CSV: none of the old seller's rows, each list tried · offer and accept for a site that never sold: done at once · for one that sold: old receipts say the old seller, new sales the new · accept twice, one change · the old owner refunds an old order, and gets 403 on a new one · stopped after each step, the pass finishes · the new owner can't mail old buyers.

### C19 Memberships end when the buyer leaves

Phase 1 · setting `endMembershipsWithBuyer` · FL-19, FL-24

When a buyer's account is deleted, their memberships end too (`cancelItemSubscription`, SM/subscriptions.service.ts).

`GET ME/deletion` gains, beside today's fields (`sellingWorkspaces` answers 11's N10: `openItems` is its `open`, `closesAfter` its `finalAt`; the SDK's `DeleteAccountSection` takes `workspaceHref(id)` from the app for each row):

```json
{ "itemSubscriptions": [ { "id": "…", "itemTitle": "Studio club", "sellerName": "Ana Studio", "amount": 900, "currency": "usd", "renewsAt": "…", "cancelAtPeriodEnd": false } ],
  "openRequests": 1, "upcomingBookings": 1, "parcels": 0, "servicesOpen": 0,
  "first": [ { "kind": "upcomingBookings", "orderId": "…", "itemTitle": "Coaching call", "sellerName": "Ana Studio", "at": "…" } ],
  "disputesOpen": [ { "orderId": "…", "sellerName": "Ana Studio" } ],
  "affiliateOwed": [ { "programId": "…", "programName": "Ana Studio", "currency": "usd", "ready": 800, "held": 300, "heldUntil": "…", "why": "below_minimum" } ], "payoutSending": null,
  "sellingWorkspaces": [ { "id": "…", "name": "Ana Studio", "state": "open", "openItems": 3, "closesAfter": "…" } ],
  "blockedBy": [ "upcomingBookings" ], "waitDays": 7, "scheduledFor": null, "waitsFor": null }
```

`first` names what stands in the way, 10 of each kind, soonest first, so SB-36 can name it and link to `/open/<order>`. An open bank dispute doesn't block; it is listed. `why` per program is C15's word. `payoutSending` is null or `{ since, until }`: `until` is the day PayPal gives the money back when nobody opens an account for it. `waitsFor` is set when the day came and something still blocks: `{ kinds, since }` (C1).

| Moment | Does |
|---|---|
| Deletion asked for, with a wait | each membership set to end at its paid period, reason `account_deleted`. Changing their mind doesn't restart them; each has "Keep my membership" |
| No wait | ended now, no money back |
| The day itself | anything that still charges is ended now, first. Stripe refuses: the person isn't erased, tried again hourly, one alert after 24 hours |
| The person is blocked by the app owner | ends at the paid period |

- **Events:** `item_subscription.canceled` with reason `account_deleted`. **Emails:** B-88. **Audit:** none of its own.
- **Backfill:** `report-orphan-memberships.ts` lists live memberships whose holder is deleted; the owner says yes, then a second run ends them.
- **Files:** S/services/user/account-deletion.service.ts:368 and :520, user-deletion.service.ts, block.service.ts, subscriptions.service.ts, S/routes/v1/public/me/index.ts:1354. sdk: type of `getDeletion`.
- **Errors:** 409 `buyer_open_items` and its kin at the press (C21); a refusal of Stripe on the day stops the erasure, never answers a person. **Limits:** session.
- **Tests:** a membership set to end isn't charged again · Stripe down on the day: person stays, next hour finishes · the same twice changes nothing · a gift someone else holds goes on.

### C20 A seller's Buyers

Phase 3 · setting `customers` · M18 · SS-18, SS-19

| Call | Who | Query | Answer |
|---|---|---|---|
| `GET WS/customers` | `selling:orders` | `q` (2 to 80), `kind`, `country`, `itemId`, `since`, `show=paid\|free\|open\|blocked` (bought; free only; something open; blocked), `sort=-lastOrderAt\|lastOrderAt\|name\|-orders\|-spent` (by `spentMain`, the sum in the seller's own currency), `after`, `limit` | `{ docs, next, counts: { all, repeat, members } }`, counts up to 1,000 (1.6) |
| `GET WS/customers/{key}` | `selling:orders` | | `{ customer, orders: [first 20], bookings, subscriptions, requests, threads, blocked }`; 404 `CUSTOMER_NOT_FOUND` |
| `GET WS/customers/export?…same` | `selling:manage` | | CSV, UTF-8 with a mark, up to 50,000 rows, `X-Export-Capped: true` when cut |

```json
{ "key": "cus_665f0c…", "name": "Mia", "email": "mia@example.com", "country": "DE",
  "orders": 3, "freeOrders": 1, "spent": [ { "currency": "usd", "amount": 5400 } ], "refunded": [ ],
  "firstOrderAt": "…", "lastOrderAt": "…", "items": [ { "id": "…", "title": "Budget planner" } ],
  "subscriptions": 1, "openRequests": 0, "erased": false }
```

- For someone with `selling:orders` alone, `spent` and `refunded` are left out.
- **One id.** `cus_<id>` is the only id of a buyer a seller's answer, export or event holds. **With the setting `customers` on**, a seller's answer (`GET WS/sales…`, its export, events) has `buyer.key` and no `buyer.id`; **off, it answers as today, for ever**: `buyer.id` is in every app's answer (`orderView`, SM/orders.service.ts:401) and may not vanish for them (M26, 1.9). A guest's `buyer.id` is their email address, which is why Levuche wants it gone. Levuche reads `buyer.key` when it's there before the setting is turned on. A paid sale without a row yet: the read makes it (an empty row by `upsert`, filled by the next recount), so `key` is never missing; an unpaid checkout has `key: null`.
- **Yes to news.** `mayEmail` isn't BuildBase's to know. Levuche adds it from `buyer_consents` and `seller_email_stops` by `seller_id` (31-data 4.3), in the CSV too.
- **Erased:** name "Deleted buyer", no address, counted still.
- **`q`** matches the start of name or email, any case, over `nameKey` and `emailKey`, both stored in lower case (31-data 4.14). A star or a slash is plain text. 60 searches a minute per member.
- **Kept right by** a full recount of one buyer after `order.paid`, `order.refunded`, `order.disputed`, `buyer.erased`, and nightly for yesterday's buyers.
- `orders` counts paid ones, `freeOrders` the others. `show=open` and `show=blocked` join `marketplace_requests` and `marketplace_blocklist` by this seller's buyers.
- `subscriptions`, `openRequests`, `counts` and `blocked` are read at the time from their own rows, never stored here.
- **Audit:** `export.buyers` with the count. **Emails:** S-55, on `export.buyers_made`, inside BuildBase only. **Webhooks:** none.
- **Files:** os: new model, new SM/customers.service.ts, new S/routes/v1/public/workspaces/customers/index.ts, sale views in orders.service.ts, exports.service.ts. sdk: `CustomersApi`, `useCustomers`, `useCustomer`. app: SS-18, SS-19.
- **Errors:** 404 `CUSTOMER_NOT_FOUND` · 403 · 400 a bad filter · 429. **Order of writes:** the order first, then one recount of that buyer, written whole.
- **Tests:** setting off: another app's answer is byte for byte as before · a sale paid a second ago has a key · two sellers, one buyer, two different keys · a guest who signs in becomes one row, not two · two currencies stay apart · editor 403, helper sees no totals, export 403 for the helper · 5 refunds, right sum · the key of another seller is 404.

### C21 Deleting a buyer's account, and a copy of everything

Phase 2 (setting `revokeOnErasure` in phase 1) · M23 · SB-35, SB-36, FL-19

| Call | Who | Body | Answer | Errors |
|---|---|---|---|---|
| `POST /api/v1/public/account/delete` **key** (exists, S/routes/v1/public/account.ts:82) | recent sign-in | gains `{ confirm: string, forfeit?: true, closeSelling?: boolean }` | `{ scheduledFor: Date \| null }` | below |
| `POST …/account/delete/cancel` (exists, :89) | the person | | `{ scheduledFor: null }` | |
| `POST ME/export` **key** | **recent sign-in** | `{}` | 202 `{ id, state: 'making', readyBy }` | 403 `reauth_required` · 409 `export_running` · 429 one a day |
| `GET ME/export` | the person | | `{ latest: { id, state: 'making' \| 'ready' \| 'gone' \| 'failed', madeAt, expiresAt } \| null }` | |
| `GET ME/export/{id}/link` | **recent sign-in** | | `{ url, expiresAt }`, 5 minutes | 403 `reauth_required` · 404 when gone |

**One deletion, of the whole account** (M48). "Delete only my purchases" is not offered, so 12's `POST ME/purchases/forget` is not built: someone with a site closes it or hands it over first, or keeps the account. There is no second path either: no `SRV/buyers/forget`. A right to erase any buyer for good may not hang on a key and a constant. **A guest** signs in once at the buyer site with the email they bought with, which makes the account and joins the orders, then deletes it on SB-36.

**Earnings when the account goes** (M89). What is **ready** is paid out in the next daily run, without the program's least amount (`minimumWaivedAt`), once an address is confirmed and its wait is over: the deletion waits for it. What is **held** may be waited for (`heldUntil`), or given up with the tick, `forfeit: true`, which names the sum. No address: add one, or give it up. **Ready money PayPal can't deliver** (`why`: `problem`, `country`, `tax_form`) doesn't go in the next run, so the day would move on for ever: it counts as `affiliate_balance_due` too, names its `why`, and `forfeit: true` gives it up. A payment nobody took stays with PayPal up to 30 days (SM/affiliates.service.ts:4408): `payout_sending` then says until when. So neither a small balance nor a refused one keeps an account.

409 codes: `buyer_open_items` `{ parcels, upcomingBookings, servicesOpen, openRequests }` · `affiliate_balance_due` `{ programs }` (as C19's `affiliateOwed`) unless `forfeit: true` · `payout_sending` `{ since, until }` · `owns_selling_workspaces`, `open_selling_items` (C1) · today's `owns_workspaces`, `pays_for_workspaces`. An open bank dispute doesn't stop it: that order's contact fields wait (31-data 8.2). `paid_grants_present` must not count access bought from sellers, or every buyer of a file is caught.

- **`confirm`** is the main address, typed. The wait is 7 days (setting exists, 0 to 30).
- **What ends** (M23): first write `buyerErasedAt` on each order, then the grants. After it an order's link opens a bare order: amounts and invoice number, no name, address, file or button. Order of all writes: 31-data 8.2.
- **The copy:** a row in `users_exports` (31-data 4.20), then a zip made by a job: `orders.csv`, `orders.json`, `invoices/*.pdf`, `messages.json`, `requests.json`, `earnings.csv`, `memberships.csv`, `read-me.txt`. No product files; the read-me names each order by its number and says to open it at the buyer site: **no order link and no token stands in the zip**, or one file would open every order for ever. Ready within an hour, kept 24 hours in private storage, then deleted. The email holds a link to `/account`, never to the zip, so a forwarded mail opens nothing.
- **Also erased at BuildBase** (M82), last, after A-10 went: the sent-mail records with the address, and stored webhook bodies that hold it. Fields: 31-data 8.4.
- **At the press**, while the person's session is there: `StoreSessions.endAll` (C58). **At the day**, a job with no session: BuildBase writes the row of C58's second way **before** any address is taken off, then ends every session.
- **Levuche's part** on `buyer.erased` (C34).
- **Emails:** A-09 on `user.deletion_scheduled`, A-13 on `user.deletion_cancelled`, A-10 on `user.deleted` (sent before the address goes); all three events exist (P/constants/system-events.ts:69 to :77). A-12 on `user.export_ready`, inside BuildBase only, with when and from which country the copy was asked for (`askedFrom`, 31-data 4.20) and "Wasn't it you?". `user.deletion_scheduled` carries `disputeOpen: boolean`, for A-09's line. New event `buyer.erased` (C34). **Audit:** `buyer.erased`.
- **Files:** os: account-deletion.service.ts, SM/erasure.service.ts:635, grants.service.ts, new S/routes/v1/public/me/export.ts, new job `buyerExport`, the list of 31-data 8.4. sdk: `AccountApi.export`. app: C41.
- **Tests:** 31-data 8.4's search of the whole test database finds nothing · an old order link after it opens no file · a call tomorrow blocks it and says which · a creator with a site that sold gets 409 `owns_selling_workspaces` and keeps both · two exports at once, one runs · a session without a recent sign-in: 403, on both calls · the zip searched as text: no `token=` · $8 ready under a least amount of $25: paid, then the account goes · held shares given up: the sum was named · a fan with $40 ready and a PayPal account that refuses: 409 `affiliate_balance_due` with `why: 'problem'`, with `forfeit` the account goes · another person's export id is 404.

### C22 Who may see sales

Step 1 in phase 0 (M53), step 2 in phase 3 · os: workspace setting `strictSellingRoles` · M44 · SS-27, app#442

**What it changes.** Selling permissions of a role come only from what was saved for it (10.1).

**Step 1.** `strictSellingRoles: true` in the workspace settings of the sign-in org. Then `SELLING_VIEW` and `SELLING_MANAGE` come only from the saved list of the role, or from being admin or owner. Levuche refuses `seeSales` to anyone but owner and admin too.

**Step 2.** Two new permissions and one role. They replace 11's single `workspace:selling:help` (N12).

| Permission | Gives |
|---|---|
| `workspace:selling:orders` | read orders, buyers, bookings, parcels, requests, messages, disputes' list; no totals, fees, payouts, bank, fans |
| `workspace:selling:respond` | send a parcel, mark done, move a booking, reply, ask, decline, say yes to a return's shipping, a move or a new file, send a receipt or a link again. Nothing that moves money (M44) |

`selling:view` includes `selling:orders`; `selling:manage` includes `selling:respond`. Written once in shared, `impliedPermissions()`, used by guard, SDK and `permissions/me`. Both are new, so by today's rule (`PERMISSIONS_POSTDATING_STORED_MAPS`) nobody but admins gets them until a role is saved with them.

Role **Shop helper**, word `shop_helper`: `settings:view`, `members:view`, `selling:orders`, `selling:respond`. Made as a custom role in the console. A custom role with no saved list gets no selling at all.

**What a helper's answer leaves out:** `appFee`, `sellerAmount`, `commission`, `networkFee`, `payees`, `dashboardUrl`, totals and counts of money. The street address shows only on an order still to be sent. The order's own price stays, since a buyer will name it. One function, `saleViewFor(membership, sale)`, for the list, one order, export, SDK and events' screens.

- **Files:** os: P/constants/workspace-permissions.ts, S/controller/workspace/workspaces.controller.ts:193, S/middleWares/workspaceGuard.ts, every `WS/` route in 9.2, orders.service.ts. sdk: permission names, `SalesApi` types. app: app/src/lib/permissions.ts (`seeOrders`, `respond`), docs/ROLES.md, permissions.test.ts.
- **Errors:** 403 on every route of 9.2 for whoever lacks the word. **Order:** Levuche's own check first, then the setting on dev, then the saved lists, then production (10.1). No route of its own: every `WS/` route asks.
- **Tests:** 9.3 walks every route as each role.

---

## 5. New contracts C23 to C63

### 5.1 On BuildBase

### C23 The server asks for an order's link

Phase 1, **Release 1** · no setting: a key's right, `marketplace_order_links`, which is made here (C37 names it, C13's resend uses it later) · for SB-31, C46, C51, S-04's emails, C42

| Call | Who | Answer | Errors |
|---|---|---|---|
| `GET SRV/orders/{id}/link` | org key, `marketplace_order_links` read (C37). Every address in it is the door (M91, C63) | `{ "orderId": "…", "token": "…", "url": "https://levuche.com/order?order=…&token=…", "version": 0 }` | 404 |

- `url` is `terms.orderPageUrl` (SM/public.ts) with the order's id and token put in, by the one function the receipt uses. No address set: `url: null`.
- `GET ME/orders/{id}` answers the same string as `orderUrl`. Lists never do.
- Never logged: the route is in the list of paths whose answer the request log leaves out. The answer is `no-store`.
- **Why:** Levuche keeps the token in `service_orders.order_token` today, to write emails later. A stored copy is wrong after C12 and is a key lying in a database. Phase 1 asks C23 and falls back to the column, which stays until migration `0100` in phase 3 (31-data 4.4).
- **Files:** os: commerce-orders.ts, SM/order-token.ts (`orderUrlFor(order)`). app: LIB/service-orders.ts, service-paid.ts, sites/src/service-night.ts.
- **Tests:** same string as in the receipt · after a replace the new one · another org's order 404 · the token isn't in any log line · the scripts' key: 403.

### C24 Sellers and settings for the server

Phase 1 · no setting · M26 · repairs `/staff`'s pause and levuche.com/fees. **In two halves:** `GET SRV/sellers` (with `workspaceId`, `ids`, `after`) and `GET SRV/sellers/{id}` are Release 1 and come first, because the fill of C44 can't run without them; the rest comes with closing

An app-server key can't call `/api/marketplace` (1.1), so these two have failed since the key changed, or work only with an admin key, which no Worker may hold (40-infra 6.3).

| Call | Grant of the key's role | Body or query | Answer | Errors |
|---|---|---|---|---|
| `GET SRV/sellers` | `marketplace_sellers` read | `workspaceId`, `ids` (50), `windDown=closing`, `paused=ours`, `nameReview=asked`, `inform=near\|asked`, `noOwner=true`, `after` | `{ docs, next }` of SellerServerView. With one of the last four: staff (C48's lists) | 400 |
| `GET SRV/sellers/{id}` | read | | SellerServerView | 404 `SELLER_NOT_FOUND` |
| `POST SRV/sellers/{id}/close-abandoned` **key** | update | C2 | C2 | C2 |
| `GET SRV/sellers/{id}/open-items` | read | `for` | C2's object | 404 |
| `POST SRV/sellers/{id}/pause` **key** | staff | `{ reason: string, noticeText: string, whatToDo: string, staffRef }` | SellerServerView | 404 · 409 `SELLER_STATE_CONFLICT` |
| `POST SRV/sellers/{id}/resume` **key** | staff | `{ staffRef }` | same | same |
| `POST SRV/sellers/{id}/wind-down`, `/undo` | staff | C2 | C2 | C2 |
| `PUT SRV/sellers/{id}/links` | update | `{ storeUrl: https address, supportUrl?: https address }`, for `{siteAddress}` and `{fanLink}` in S- and F- emails. Sent when selling starts, when the site's address changes, and by C51 when it differs. No screen reads it (C40) | `{ links }` | 404 · 400 |
| `GET SRV/settings/public` | `marketplace_settings` read | | `{ feeRule: { percentBps, fixed: [{ currency, amount }], minimum: […] }, features: string[], terms: { orderPageUrl, supportEmail } }` | |

```json
SellerServerView
{ "id": "…", "workspaceId": "…", "status": "active", "abilities": { "canSell": true, "canGetPaid": true },
  "country": "US", "currency": "usd", "displayName": "Ana Studio", "pausedBy": null, "generation": 1, "current": true,
  "windDown": null, "firstActiveAt": "…", "lastPaidAt": "…" }
```

- No email, no Stripe account id, no payout data.
- **Names that mislead.** With `reservedSellerNames` set, a shown name (when selling starts, and whenever Levuche sends a new one) that holds one of its words, letters and accents folded, is 422 `NAME_NOT_ALLOWED` until staff say yes; the name waits as `nameReview` and the old one, or none, is shown. `POST SRV/sellers/{id}/name-ok` **key** `{ name, ok: boolean, note?: string (200), staffRef, reason }`, staff; the note of a no is what the seller reads on SS-15. The app checks the same list first (`LIB/seller-name.ts`), so nobody meets it late.
- `noticeText` and `whatToDo` are what the seller reads in S-35. They're kept on the seller's pause (`pausedByOrg`, 31-data 4.5). `lastPaidAt` is read from the orders, not stored, while the seller is open. Levuche sends S-35 itself; C6's `selling:status` stays quiet when the pause came from the server.
- **Order of writes:** the seller's row, filter on the state read · the event · the audit row. Stopped after the first: 6.1 finds it.
- **Audit:** `seller.paused`, `seller.resumed`, `seller.name_decided`, with `staffRef`. **Events:** `seller.status_changed`. **Limits:** key bucket.
- **Files:** os: new S/routes/v1/server/commerce-sellers.ts, commerce-settings.ts, mounted in S/routes/v1/server/index.ts; same service functions as the console's. app: LIB/pause-seller.ts, LIB/fee-schedule.ts, C44's backfill.
- **Tests:** with the `levuche-app` role: pause, resume, read · with `levuche-buy`: 403 on all · fee page draws on dev with an app-server key.

### C25 The app's own reference on an order, and "what changed"

Phase 1 · no setting: optional fields

**1. `metadata`.** `ajvServerGuestCheckoutStart` and `ajvServerGuestCartCheckout` (SM/order-schemas.ts:482, :489) take `metadata?: { [key]: string }`: at most 10 keys, key `^[a-z][a-z0-9_]{0,39}$`, value to 200 characters. Kept on the order in the write that makes it (31-data 4.6). Levuche sends:

| Key | Value |
|---|---|
| `lv_site`, `lv_version`, `lv_page`, `lv_block`, `lv_press`, `lv_locale` | site, live version, page, sale section, `sale_confirmations.id`, language drawn |
| `lv_terms` | the version of the Buying terms the buyer saw |
| `lv_news` | only when the box for news was ticked: the version of its words, so a yes lost while D1 was down can be written again (C51). Eight keys of the ten |

Answered in `SRV/orders…` and to the console. Never to buyer, guest or seller. Never sent to Stripe. In events only to the org's own endpoint, in `data.order.metadata`.

**2. What changed.** `GET SRV/orders` gains `updatedSince` (ISO, at most 32 days back) with `afterId`, and `ids` (100). With `updatedSince` the order is `{ updatedAt, _id }`, oldest first, everything after that pair, and the answer is `{ docs, next: { updatedSince, afterId } | null }`: no page numbers, which skip rows that change while they are read. 10 seconds back from now nothing is answered, so a write that is still landing isn't passed over. Each row then holds what C51 compares: `paymentStatus`, `refundedTotal`, `dispute: { status, outcome } | null`, `updatedAt`, `sellerId`, `workspaceId`, `metadata`. It needs the index `order_updated` on `{ updatedAt: 1, _id: 1 }` (31-data 4.6, step 1.2); the query answers 503 until that index reads `succeeded`, because orders has none on `updatedAt` today (MP/orders.model.ts:838 to :871).

- **Errors:** 400. **Audit, emails:** none.
- **Tests:** 250 orders with the same `updatedAt` are read once each over three calls · 11 keys 400 · the same key and body twice, one order, one metadata · a refund moves the order into `updatedSince` · a guest's read of the order has no `metadata` · a backfill over 6,000 orders moves none of them in `updatedSince`: it writes with `timestamps: false`.

### C26 Room for the server's keys

Phase 0 · values in BuildBase's own config, per plan

| Bucket | Paths | Limit a minute | Counted per |
|---|---|---|---|
| `server-guest` (new) | `SRV/guest/items/*`, `/cart/*`, `/referrals/*` | 3,000 | key. The buyer's own limits: C38 |
| `server-guest-order` (new, with C37) | `SRV/guest/orders/*` | 3,000 | key. The visitor's and the order's own limits: C37 |
| `server-buyers` (new) | `SRV/buyers/*`, `SRV/orders…` reads | 1,200 | key |
| `server-api` | the rest: emails, subscribers, writes | as today | key |

- In S/routes/v1/server/index.ts the limiter is chosen by path.
- Limits come from `serverApiLimitsOf(org)`: plan's value or the default. A 429 carries `Retry-After`.
- Levuche: own buy key (40-infra 6.3). On 429 when buying: once more after `Retry-After` when that is 3 seconds or less, else the "busy" screen with the form kept.
- **Errors:** 429 with `Retry-After`. **Order:** nothing is written. No route of its own. **Files:** os: rateLimit/index.ts, S/routes/v1/server/index.ts, plan features.
- **Tests:** 400 buys in a minute from 100 addresses, no 429 · 11 from one address, 429 for that one · 301 emails, 429, and a buy still works.

### C27 Facts for the receipt and the order page, and what the sender can do

Phase 1; the template engine in phase 0 (M51) · setting `maskOrderLinks` for the masking; the rest are new optional fields and new routes · B-01, SB-05 J, K, D26, S-02b

**1. Facts**

| Field on the buyer's order view (`ME`, `GUEST`) | Type | From |
|---|---|---|
| `orderNumber` | string | the short number, made in one shared function |
| `paidAt`, `taxLines`, `currency` | | order |
| `paidWith` | `{ kind: 'card' \| 'link' \| 'wallet' \| 'other', brand: string \| null, last4: string \| null } \| null` | the charge, copied once at `markPaid` to `paidWith` on the order (31-data 4.6). `brand` and `last4` only for `card`; an order paid in parts holds the first |
| `lines[].shipBy`, `.promisedBy` | date or null | `shipBy` is written when paid on a line that ships: `paidAt` + the item's `shipWithinDays` (new optional whole number, 1 to 30; missing means 30). `promisedBy` is C30's newer date. S-02b, SB-05 and SS-08 use the later one; the buyer's rights go by `shipBy` |
| `refundPolicy` | `{ days, until, text: null } ` per line | the line as sold |
| `seller` | `{ sellerId, displayName, contactEmail, address, closed: boolean }` | read live, so a corrected address shows on old orders |
| `sellerAtSale` | `{ displayName, legalName, address, country, email }` or null | who sold it, as it was then (C54). "Sold by" names it; `seller` says how to reach them now |
| `parts[].graceUntil`, `.status` | exist (P/utils/commerce/parts.ts:92) | the day the buyer must pay a refused rest by (C60) |
| `lines[].arriveBy` | date or null | C10's window; "should be with you by" |
| `extraFiles` in a holding | `[{ id, name, size, at }]` | the grant (C10, `redeliver`) |
| `receipt` | `{ status, at }` | C13. Buyer, guest, seller and server |
| `contactChange` | C13 | masked, so the order page says a change is waiting |
| `dispute` | `{ status, inquiry }` or null | the open one due soonest (C3). `inquiry: true`: the bank only asks, so the page speaks of no hold (M68) |
| `paymentProblem` | `'mismatch'` or null | written with `order.payment_mismatch` (C7), unset when it's settled, by hand in the console: paid, or that payment refunded. The page says that we're looking at the payment, never that it was paid |

No picture of the product stands in any of these views (M85).

**What an order's link shows** (M64, setting `maskOrderLinks`). Whoever has the link reads the page, so the answer itself must hold less, not only the screen. One function, `linkOrderView(order, now)`, for `GUEST` and `SRV/guest`:

| | First 24 hours after paying | After |
|---|---|---|
| `buyer.email` | whole | `m•••@example.com` |
| `buyer.name` | first name | first name |
| shipping address | city and country | city and country; the whole one stands in the invoice of the first 24 hours |
| `invoice.pdf` by link | the PDF | 403 `INVOICE_BY_EMAIL` `{ sentTo }`; the button is "Email me the invoice" |

`POST …/orders/{id}/invoice/send` **key**, by link or signed in, `{}` → `{ sentTo }`: the PDF as an attachment of B-24 to the order's **own** address, 3 a day per order. A signed-in buyer (`ME/`, or the store's `/account`, whose server asks with the proven address) gets everything whole, always. A parcel's own page at the carrier isn't ours. Before the invoice is made the first time it takes `sellerAtSale` (C54), not the seller's details of that day (SM/invoices.service.ts:134 to :160).

**The seller's contact reaches BuildBase, and is confirmed.** A corrected email also counts for receipts of older orders, and an address is used only once a code sent to it was typed.

| Call | Who | Body | Answer |
|---|---|---|---|
| `PUT WS/selling/contact` **key** | `selling:manage` | `{ email, address?: string (300), legalName?, business? }`, the last two: C54 | `{ contactEmail, contactAddress, pending: { sentTo, expiresAt } \| null }`. The person's own verified sign-in address, or the one confirmed before: used at once, `pending: null`. Any other: kept as `contactEmailPending`, a 6-digit code goes there (S-39) |
| `POST WS/selling/contact/confirm` **key** | same | `{ code }` | `{ contactEmail }`. 422 `code_wrong`, `code_expired`: 30 minutes, 5 wrong tries |
| `POST WS/selling/contact/resend` **key** | same | `{}` | `{ sentTo, expiresAt }`; 429 after 3 codes a day per seller, the first one counted |

Until the first address is confirmed receipts go without `replyTo`; while a new one waits, receipts, SB-05 and SB-13 keep the old one. The address part counts at once. Before a seller exists there is nobody at BuildBase to keep it for: then only the person's own sign-in address can be the contact, and `POST WS/selling` takes it. Levuche's own copy is `sites.legal.contact`: `{ email, address?, legalName?, business? }` (31-data 2.1). The address, legal name and `business` go there at the press; the email only once BuildBase has taken it, at once or after `confirm`, so the site never shows an address nobody confirmed. C51 repairs a miss. A test sells with a contact that was never confirmed: no reply line, and SB-05 shows our contact form.

**2. The sender** (50-messages 1.9, E1 to E9)

| E | Contract | Phase |
|---|---|---|
| E1 | `{{#if name}}`, `{{#each name}}` in subject, HTML and text of every template; one inside another, no deeper, no else (M51). Values inside a block go through the same `escapeHtml` as today's (S/utils/emails/index.ts:311); a value that itself holds `{{` is printed as it is, never read again; line breaks are cut from subjects | 0 |
| E3, E7 | New `PUT /api/emails/templates/{id}/content` `{ subject, html, text }`: saves all three in one write, and refuses, 422 with the list, a missing one and a field no event gives. Today they are two routes, `PATCH …/{id}/html` and `/text` (S/routes/emails/templates/html, /text), and an unknown field is only a stored warning (`validateTemplateTags`, S/utils/emails/validateTemplate.ts:17). **Those stay as they are**: the console's editor and other apps use them. Levuche's deploy uses only the new one | 0 |
| E2, E8 | `POST /api/v1/server/emails/send` gains `replyTo`, `fromName` (line breaks and `<>` cut), `trackClicks: boolean`, `unsubscribeUrl` (sets both List-Unsubscribe headers) and `class: 'must' \| 'useful' \| 'news'` (M54; 40-infra 10.5). Order templates take the first three | 1 |
| E4 | date, time and money style per org | 1 |
| E5 | one event id for each template, so one switch never stops two (C6, C7, 6.3) | 1, 3 |
| E6 | no click tracking on order, sign-in, confirm, stop and "This wasn't me" links | 1 |
| E10 | one attachment on an order email, a PDF up to 2 MB made by us (B-24's invoice). Nobody else's file, ever | 1 |
| E9 | the day's limit of order mail is the plan's; at 80% `email.near_limit`, L-02 | 1 |

A buyer, dispute or payout message that failed for good: `email.failed` `{ key, event }`, L-07 to `supportEmail`, no address in it.

Receipt template fields: `sellerName`, `sellerEmail` as reply address (`replyTo`), sender name "{seller} via Levuche" (`fromName`, as B-70 sends today), `orderNumber`, `lines`, `tax`, `total`, `paidWith`, `orderLink`, `refundWords`, `calendarLink` as a button. `replyTo` and `fromName` are allowed only for the org's marketplace mail, the address must be the seller's confirmed one. The receipt also names the seller at the sale: "Sold by {displayName} ({legalName})", with the address when it is kept.

- **Errors:** 403 `INVOICE_BY_EMAIL` · 404 no invoice yet · 422 `code_wrong`, `code_expired`, an address that isn't one, a template that isn't whole · 429. **Order of writes:** the contact: pending with its code, the mail, then on the right code address and `contactEmailConfirmedAt` in one update; Levuche's copy last.
- **Files:** os: orders view in P/utils/commerce/orders.ts, S/routes/v1/guest/index.ts, invoices.service.ts, sellers.service.ts, S/utils/emails/index.ts, S/routes/emails/templates, S/routes/v1/server/emails.ts. sdk: `OrdersApi`, `SellingApi.contact`. app: SW/order.ts, SS-15, app/src/lib/seller-contact.ts.
- **Tests:** a product called `<a href=…>{{orderLink}}` in a subject, a loop and an if: printed, no link · the guest answer on day 2, as text: no street, no whole address, no surname · the invoice by link on day 2: 403, by email to the order's address, whole when signed in · the console editor still saves one part alone · `{{#if}}` with an empty field leaves no line · a claim has no `paidWith` · Link shows no last four · a reply to a receipt goes to the seller · `closed` true after C2's end.

### C28 Staff look at one order

Phase 1 · no setting · M43 · SS-29 · in place of 11's `staff_looks` table (its N11): the log is `marketplace_events`, and `lookId` is that row's id

`POST SRV/orders/{id}/staff-view` · staff (C39) · `{ reason: 'buyer_wrote' | 'seller_wrote' | 'bank_dispute' | 'test' | 'other', note?: string (200), staffRef, show?: ['buyer_email'], answers?: true }` → `{ order, seller, bookings, shipments, returns, disputes, requests, lookId, goodUntil }`

- **Order of writes:** first `appendCommerceEvent` `staff.viewed_order` (reason word, `staffRef`, what was shown), and here a failure **does** stop the action: 503, nothing answered. Then the read.
- `answers` adds nothing to the answer; it writes in the log that our server also showed the buyer's answers and the delivery of custom work, which are Levuche's rows.
- The buyer's address is masked (`m•••@example.com`) unless `show` asks, which is its own log row. Never answered: files, the order's link, message texts. Texts come with a request that reached staff (C10).
- `goodUntil` is 30 minutes on. Our server keeps the pair (staff person, order) that long in the page's own signed form, and asks again after.
- `staffRef` is the staff member's user id. BuildBase believes our key; our route has checked `requireStaff` first.
- **Errors:** 404, 422 no reason, 503. **Limits:** 60 an hour per `staffRef`. **Events, emails:** none.
- **Tests:** no reason, no read · log write made to fail, no data · another app's order in the same org isn't ours: `sellerId` unknown to `sites` shows "not found".

### C29 Block a buyer

Phase 3 · setting `customers` · SS-19

BuildBase already keeps a list per seller: `GET`, `POST`, `DELETE WS/sales/blocklist` (S/routes/v1/public/workspaces/sales/index.ts:144 to :162; rows in `marketplace_blocklist`, whose `note` holds the reason), and checkout refuses who is on it. It takes an address or an id typed in, which C20 no longer shows. New, over the same list:

| Call | Who | Body | Answer |
|---|---|---|---|
| `POST WS/customers/{key}/block` **key** | `selling:manage` | `{ reason?: string (200) }`, seen by the team only | `{ blocked: true, at }` |
| `DELETE WS/customers/{key}/block` **key** | same | | `{ blocked: false }` |

- Adds the buyer's user id and proven address for this seller alone. A blocked buyer can't buy, claim or write; they keep their files, their order page, and requests on paid orders (C10, C11).
- At checkout Levuche shows "Not taking orders right now" (50, SB-01), the words for every refusal without a cause, so nobody learns they are blocked.
- **Audit:** `customer.blocked`, `customer.unblocked`. **Events, emails:** none. **Limits:** 30 an hour.
- **Errors:** 404 `CUSTOMER_NOT_FOUND` · 403. **Order of writes:** the blocklist's rows (id and address), then the audit row; a second press answers 200. **Files:** os: customers.service.ts, the blocklist's service, S/routes/v1/public/workspaces/customers/index.ts. app: SS-19.
- **Tests:** blocked as guest in capitals · other seller still sells to them · open request goes on.

### C30 Tell the buyer it's late

Phase 1, before goods open in production (M57) · no setting: new routes · SS-09, SB-05, B-08, D24, FL-08, FL-12

`POST WS/sales/{id}/late` **key** · `selling:respond` (phase 1: `selling:manage`) · `{ newDate: 'YYYY-MM-DD', text?: string (500), see?: true }` → `{ promisedBy: Date, silence: 'wait' | 'cancel', answerBy: Date | null, told: "m•••@…" }`. With `see: true` nothing is written: the form shows the seller what silence will mean before they send.

| Notice | New day | No answer from the buyer means | `answerBy` |
|---|---|---|---|
| the first | up to 30 days after `shipBy` | they wait | none |
| the first | later than that | canceled and refunded | 30 days after `shipBy` |
| the second or third | any | canceled and refunded | the day promised last |

422 when the new day is past or over 90 days away; 422 `why: 'no_time'` when a notice that means `cancel` would leave the buyer **less than 48 hours** to `answerBy`: the seller can then only send or refund. A later `answerBy` than the law's day isn't ours to give; 409 `ORDER_STATE_CONFLICT` when nothing is open or a real bank dispute holds the money; 3 notices per order.

**Writes:** `promisedBy` on the order's open lines (31-data 4.6), `shipBy`, the first promise, kept beside it; one more in `lateNotices: [{ promisedBy, sentAt, answerBy: Date | null, silence }]` on the order, in the same update (`answerBy` is null when silence means wait); then B-08 once per date on `order.late_told` (inside BuildBase only), in the form of its `silence`; from phase 3 also a message in the thread. The buyer's right to ask for the money back doesn't move with the new date. **Webhook:** none of its own. **Audit:** `order.promise_moved`.

**The buyer's two presses under B-08**, one handler, by link or signed in:

| Call | Body | Does |
|---|---|---|
| `POST GUEST/orders/{id}/late/answer` **key**, `POST ME/orders/{id}/late/answer` **key** | `{ do: 'wait' \| 'cancel', promisedBy }` | `wait`: `lateAnswer: { do, at, promisedBy, by: 'buyer' }`, which the hourly pass reads, B-23 to the buyer, a line on SS-09 (S-15 from phase 3). `cancel`: as below, no answer of the seller needed |

**No notice at all** (phase 1): from the day after the later of `shipBy` and `promisedBy`, with nothing sent and no notice waiting, `cancel` works without one; `promisedBy` in the body is then the later of the two dates, and SB-05 draws **Cancel and get a refund** under "{seller} planned to send it by {date}." Same lease, same fixed id, `saidBy: 'late'`. No clock refunds such an order by itself.

409 `LATE_ANSWER_REFUSED` with `why`: `sent`, `refunded`, `answered`, `changed` (`promisedBy` isn't the newest date), `not_late`, or `busy` (the order's shipping lease is held for up to 90 seconds; the page asks again by itself once, then says so). `cancel` stays open until the parcel is marked sent, also after `wait`.

**Silence.** The hourly pass, orders whose newest notice says `silence: 'cancel'` and whose `answerBy` is over, not sent and without a yes: the same cancel with `by: 'system'`, `saidBy: 'late_silence'`. It is the one clock that moves money, because the law on mail orders asks for it (00 M57; O2).

**Order of a cancel**, the buyer's or silence's: 1 today's shipping lease of the order is taken (`claimShipLease`, SM/shipments.service.ts), the order read again; a parcel of these lines already sent: 409 `why: 'sent'` · 2 `lateAnswer: { do: 'cancel', … }`, filter: order `rev` and lines unsent; a label made but not sent is canceled with it · 3 the lease is freed · 4 the lines not sent yet are refunded in full, their shipping too, by `refundOrder` under the fixed id `late-<orderId>-<promisedBy as yyyymmdd>` · 5 `order.late_answered` (inside only), and B-02 or B-03, S-07 when it settled. Stopped after 2: the pass runs 4 again under the same id.
`shipUnderLease` and the seller's "Mark sent" read the order again under the same lease and answer 409 when `lateAnswer.do` is `cancel`. So of "cancel" and "sent" in one second exactly one wins; today a parcel is one document and a refund another, and nothing makes one of them lose.

- **Errors:** as named above, and 404, 403. **Emails:** B-08, B-23, B-02 or B-03, S-07. **Limits:** 3 notices an order. **Files:** os: new SM/late.service.ts, shipments.service.ts, sales, guest and me routes. sdk: `SalesApi.late`. app: SS-09, `/order/late`.
**Tests:** cancel and "Mark sent" at once, 50 times: never both · twice, one refund · a line already sent stays paid · first notice, 20 days: silence waits · first, 45 days: canceled on day 30 after `shipBy` · second notice: canceled on the day promised before · a notice that leaves 47 hours: 422 `no_time`; 49: sent · no notice, one day after ship-by: the buyer cancels and is refunded once; on the ship-by day itself: 409 `not_late` · a parcel by hand marked sent in that second: exactly one wins · "I'll wait" stops that · the refund is refused: the pass tries again, one refund in the end · `see: true` writes nothing.

### C31 Tickets, outline

Phase 5 · item type with `tickets` · SB-50, FL-25 · app#346 · storage 31-data 4.16

| Call | Who | Does |
|---|---|---|
| `GET GUEST/orders/{id}/tickets`, `GET ME/orders/{id}/tickets` | buyer | `{ docs: [ { id, title, startsAt, zone, place, state: 'valid' \| 'used' \| 'void', code } ] }`. The code is made from the grant with the key ring, only its hash is stored |
| `POST WS/tickets/check-in` | `selling:respond` | `{ code, eventItemId }` → `{ state: 'ok' \| 'already_used' \| 'void' \| 'other_event', name, usedAt }`. One conditional write |
| `POST WS/tickets/{id}/undo-check-in` **key** | same | within 10 minutes |
| `GET WS/events/{itemId}/attendees` | same | list, CSV |
| `POST WS/events/{itemId}/change` **key** | `selling:manage` | new time or place: B-92 to each holder, with a way to give the ticket back for 14 days |
| `POST WS/events/{itemId}/cancel` **key** | same | refunds each order through the refund service, one by one, B-93 |

Refund or lost dispute → `void`. **Events:** `ticket.checked_in`, `event.changed`, `event.cancelled`. Checking in without a net is not in this plan.

- Phase 5 finishes these: errors 404 for what isn't theirs, 409 for a state that doesn't allow it, 403 by role (9.2); writes as in 1.10. **Tests:** two doors scan one code: one `ok` · another event's code: `other_event` · a refunded ticket is `void` · 200 refunds of a canceled event, stopped half way: the next run finishes, none twice.

### C32 Memberships, outline

Phase 5 · SB-51, FL-24 · app#345. BuildBase sells and renews them today (S/routes/v1/public/me, `item-subscriptions`; guest: cancel only, S/routes/v1/guest/index.ts). New:

| Call | Does |
|---|---|
| `GUEST/orders/{id}/subscription`, `/resume`, `/payment-method`, `/invoices` | the guest gets what a signed-in member has |
| `POST WS/subscriptions/{id}/end` **key** `{ when: 'at_period_end' \| 'now', refundRest: boolean, text }` | the seller ends one; `selling:manage` |
| `GET WS/subscriptions?state&itemId&q&page` | members' list, `selling:orders` |
| `GET SRV/buyers/access?email&sellerId&itemId` | `{ access: boolean, until }`, for a members-only page: asked at each open, kept 60 seconds |

Dates on the clock: B-82 goes **30 days** before a yearly renewal. A new price is set at least 35 days ahead, and B-83 goes on the 30th day before, not earlier. What the buyer agreed to at the start is kept as `buyer_consents` kind `membership-terms`: the hash of price, period and how to stop, 3 years, or a year after the end when that is longer. Refund of the first payment ends access. `resume` answers 409 while the site is closing (C2). **Events:** `item_subscription.*` exist.

- Phase 5 finishes these: errors 404 for what isn't theirs, 409 for a state that doesn't allow it, 403 by role (9.2); writes as in 1.10. **Tests:** ended by the seller now, with the rest given back once · `resume` while the site closes: 409 · access at a members-only page ends within a minute of the refund · B-83 never less than 30 days before the price.

### C33 Courses, outline

Phase 5 · SB-52, FL-26 · app#347. A course is an item with releases per lesson; video through BuildBase's streaming (SM/video-streaming.service.ts).

| Call | Does |
|---|---|
| `GET GUEST/orders/{id}/course`, `GET ME/orders/{id}/course` | `{ title, sections: [ { title, lessons: [ { id, title, kind: 'video' \| 'text' \| 'file', seconds, opensAt, open } ] } ] }` |
| `POST …/course/lessons/{lessonId}/link` | a video or file link for 5 minutes, after the grant was checked |
| Levuche `GET, POST /order/course/<lesson>` | draws the lesson; the post writes `course_progress` by grant (31-data 4.4) |
| `POST WS/items/{id}/lessons`, `PATCH`, `/publish` | the seller's editing; B-96 when a lesson is new, one a day at most |

- Phase 5 finishes these: errors 404 for what isn't theirs, 409 for a state that doesn't allow it, 403 by role (9.2); writes as in 1.10. **Tests:** a lesson not open yet: no link · a revoked grant: no link · progress stays when a guest signs in.

### C34 "This buyer was erased"

Phase 1, **Release 1** · no switch: a new event and a new read · 31-data 8.2

Event `buyer.erased` `{ runId, part, parts, orderIds: string[≤500], sellerIds: string[] }`. No name, no address, no user id. Sent after step 6 of 31-data 8.2, one event per 500 orders, each with its own id: made from the key `buyer.erased:<run id>:<part>` (6.1), never from the run alone, or part 2 would look like part 1 again. `GET SRV/erasures?since=` (org key, `marketplace_erasures` read) lists the runs of the last 400 days with their order ids, from `marketplace_erasures` (31-data 4.20), so a lost event is found by C51, also one from before C51 was built.

**What goes first.** The row stands from the very first erasure on, or nobody could ever say which orders it touched. In Release 1: BuildBase's row, event and list, and Levuche's `eraseOrders()` called from the webhook (C46), steps 1, 2 and 4 to 6 below. Step 3 comes with custom work, the first type that has delivered files; until then `fileIds` is `[]`. The hourly look (C51) comes with C51. In between a delivery that failed five times is sent again by hand from the console (6.1), and the weekly look compares the list with our rows (40-infra 10.4). **An erasure from before the tick has no delivery to send again:** BuildBase sends its waiting rows when slice 3 goes live, days before our endpoint has the name ticked. So the script `erase-again` (31-data 7.2, step 7) also reads `GET SRV/erasures`, and is run once right after the tick, on dev and live, with `--since` = the day slice 2 went live. It is the same `eraseOrders()`, told not to stop at the row of step 1.

**Levuche on it, in this order** (M66): 1 read `selling_events` for the row `evt_erased_<runId>_<part>`; there: done, 200 · 2 read the `file_id`s of those orders, then write `erasure/<yyyy>/<mm>/<runId>-<part>.json` in the archive bucket: `{ at, orderIds, sellerIds, fileIds }`. **One object for each part of a run, never overwritten:** the bucket locks `erasure/` for ever (40-infra 5.1), so a second write is refused. Written with "only when it isn't there"; already there: go on with the `fileIds` it holds · 3 delete `service-files/<file id>` in `FILES` · 4 delete `tip_messages`, `order_answers`, `buyer_email_recipients` of those orders · 5 empty `start_note`, `delivery_note`, `decline_note`, `delivery_link`, `file_id`, `file_name`, `order_token`; in `levuche-app` `contact_email` and `details` of reports that name one of the orders (31-data 8.2, step 9). **Step 3 not in the archive:** its copies are locked for 14 days, so the delete would fail and the event with it; the nightly job takes them from the list of step 2 (40-infra 5.3) · 6 insert the row `evt_erased_<runId>_<part>`, `outcome: 'done'`. Any failure before 6: 500, no row, tried again. Every step can be run twice. The row's id is made from run and part, not from the delivery, so a part heard of by the webhook and by `GET SRV/erasures` is one row; that the file exists proves nothing.
**It is the first event taken by C46's order.** The webhook of today writes the row first (`takeSellingEvent`, app/src/lib/selling-events.ts:198). `buyer.erased` gets its own branch before that call: signature and time as today, `eraseOrders()`, then the row, 500 on any failure. The other events change over with C46. The name is ticked only when 0097 (its open list of names) and this branch are live (40-infra 6.4).
**Errors:** 500 from us, so it is sent again; `GET SRV/erasures` 401, 403, 400 for a `since` older than 400 days. **Files:** os: SM/erasure.service.ts, new S/routes/v1/server/commerce-erasures.ts. app: `LIB/erase-orders.ts` (`eraseOrders`), used by C46 and C51. **Limits:** key bucket. **Audit:** `buyer.erased` at BuildBase.
**Tests:** Release 1, a tip with a message, its buyer erased: the message is gone, one row, one object with `fileIds: []` · the webhook off for a day: the run stands in `GET SRV/erasures`, sent again by hand it is worked · stopped between 2 and 3, `file_id`s already emptied: the second try reads them from the object and deletes the files · step 3 fails once: 500, the next try finishes · the same part by both ways: one row · a file still locked in the archive doesn't stop it.

### C35 The fan's own choices, emails, and coming back

Phase 2 · setting `fanNotices` for the emails · SB-33, SS-13, FL-15

| Call | Who | Body | Answer |
|---|---|---|---|
| `PUT ME/affiliates/notices` **key** | the fan | `{ earned: { [affiliateId]: boolean } }`, up to 100, so one Save covers every program. The answer is the list as it stands | `{ earned }` |
| `PUT ME/affiliates/{id}/notices` | the fan | `{ earned: boolean }`: whether this program counts in F-07, the one email a day over all programs. Every other F- message always goes. Kept as `earnedEmails` on the affiliate row (31-data 4.11) | `{ earned }` |
| `POST WS/affiliate-programs/affiliates/{affiliateId}/unban` **key** (11's N8) | `selling:manage`, own program | `{}` | the row, `status: 'ended'`, `mayJoin: true` |

After it the person can ask to join; the seller says yes as usual. What was taken stays taken; money waiting for Levuche's answer isn't touched. `statusFrom` and `statusChangedAt` are written by every change of status. 409 `AFFILIATE_REFUSED` when they aren't banned, or were banned by Levuche. **Audit:** `affiliate.let_back`.

**The F- emails**, all by BuildBase, every one read from the status change that made it:

| Message | Event, and what tells it apart |
|---|---|
| F-01 | the invitation, exists (`affiliate-invited`) |
| F-02, F-02b | `affiliate.joined`, row `active`; row `pending` |
| F-03 | `affiliate.approved`, `previousStatus: 'pending'` |
| F-04 | `affiliate.status_changed`, `pending` → `banned` |
| F-05, F-05b | `affiliate.status_changed`, `active` → `paused`; `paused` → `active` |
| F-06 | `affiliate.status_changed`, `active` or `paused` → `banned`. With money unpaid also L-03 to `supportEmail` |
| F-06b, S-52 | `affiliate.share_decided` (new) `{ affiliateId, programId, sellerId, outcome: 'kept' \| 'broke', amounts: [{ currency, amount }] }`, sent by `payShareToAffiliate` and `returnShareToSeller` (SM/affiliates.service.ts:2085, :2096), which tell nobody today. Both take a new `note` (500), the words the fan reads |
| F-07 | one sum a day over `commission.created` of all programs, in the daily payout job, in place of one email a sale |
| F-08 | `commission.reversed`, only when F-07 had told of that share. A share voided by a ban sends none: F-06 says it |
| F-09 | one sum a day over `commission.paid` |
| F-10, F-11a to c, F-17 | C14 |
| F-12 | `affiliate.payout_returned` (new) `{ affiliateId, payoutId, reason }`, when PayPal sends it back or refuses |
| F-13 | the daily payout job: first share ready with no address, then every 90 days |
| F-14 | a program's rate changes: inside BuildBase only, `affiliate_program.rate_changed` `{ programId, version, from, to, at }` |
| F-15 | inside BuildBase only, `affiliate_program.closed` `{ programId, why: 'site_closing' \| 'program_ended', reversibleUntil: Date \| null }`: C2 step 6, or the owner ends it. An undone close within 24 hours sends none: it waits as B-50 does |
| F-16 | Levuche sends it (M9): it keeps the terms and who agreed (`fan_agreements`). C51's terms step, 30 days before, one for each person, addresses read from `SRV/affiliates` at the send. Who hasn't agreed 30 days after the day is paused with C57's `SRV/affiliates/terms`: then F-05 in its form for terms, which never says the seller paused it. Agreeing, one press for every program under the same terms, and starting again: C57 |

Why a person was banned isn't in any email's subject, and no seller's answer or event holds a PayPal address (10.2).
**Files:** os: affiliates.service.ts, notification.service.ts, the payout queue, templates of 50-messages 3.3. **Tests:** each status pair sends its one email · ten sales in a day, one F-07 · a decision sends F-06b and S-52 once each.

- **Errors:** 404 a row that isn't theirs · 409 `AFFILIATE_REFUSED` · 422 over 100 ids. **Order of writes:** the row, filter on its old `status`, with `statusFrom` and `statusChangedAt` in the same update · event · email. **Limits:** session.

### C36 A call the seller moved

Phase 1 · setting `cancelAfterSellerMove` · M40, M41 · FL-13, FL-08, SB-06. A call the seller missed: C55

When the seller moved a booking, the buyer may cancel it with everything back until it starts, whatever the item's rule. The row doesn't keep who moved it, only the event says so (SM/bookings.service.ts:1770): new field `lastMovedBy` on the booking (31-data 4.16), written in the same update, with today's words `buyer`, `seller`, `app_owner`, `app_server` (P/utils/commerce/bookings.ts:656). The last two act for the seller here, so the rule below reads "set, and not `buyer`".

Passing `refund: true` to `cancelBooking` does nothing for a buyer: `refundDue` looks only at the rule (SM/bookings.service.ts:1505), and `bookingChangeProblem` refuses before that when there is no rule, the window is closed or `cancelClosedAt` is set (os/packages/shared/src/utils/commerce/bookings.ts:2200 to :2213). So the change is in three functions:

| Function | Change |
|---|---|
| `bookingChangeProblem(…, 'cancel', 'buyer', …)` | `ChangeFacts` gains `lastMovedBy?`. Set and not `buyer`, and the call hasn't started: null, before the rule and the window are looked at. Moving the call again is unchanged |
| `refundDue` | same case: true. The cancel's reason is `seller_moved` |
| `bookingActions` | **`cancel`, `reschedule` and `refund` keep their types** (`cancel` and `reschedule` are booleans, P/utils/commerce/bookings.ts:796): Levuche reads `actions.cancel === true` (app/src/lib/selling/booking.ts:86) and the SDK draws its button on `booking.actions.cancel &&` (sdk/src/components/bookings/BookingDetails.tsx:332), so an object there would lock every Levuche buyer out and open the button in every other app. New beside them, optional: `cancelWhy: 'rule' \| 'seller_moved' \| <the refusal's code>`. Seller moved: `cancel: true`, `refund: 'full'`, `cancelWhy: 'seller_moved'` |

`changeFactsOf` (os) fills `lastMovedBy` only while the setting is on, so other apps see no change. The SDK holds the same functions: same release. The answer is in `GET …/booking`, `ME/bookings/{id}` and `GET WS/sales/bookings`, so SS-11 can say it too. When the buyer moves the call again, `lastMovedBy` is `buyer` and the rule is back. The words of B-33, SB-06 and SB-07 go live in the same release (M41), not before. **Refund in full** cancels the call, a part refund doesn't (M40, C7).

**Emails:** `booking.rescheduled` with `movedBy: 'buyer'` sends B-32 and S-03b, else B-33; `booking.cancelled` sends B-34 to the buyer and, when the buyer did it, S-03c to the seller. B-31 is the reminder job's. B-34 names why no money came back by the rule shown at booking, never "you canceled too late": after the cutoff nobody can cancel at all.

**Another way to join.** Saving a new meeting link or place under "What a buyer gets" of a call's item, or on one booking, sends `booking.updated` `{ booking, joinChanged: true }` for each confirmed call of it that starts within 24 hours: B-33 with `newWayToJoin`, key `join:<bookingId>:<first 16 characters of the hash of the new text>`, so saving the same twice sends nothing. Calls further off read it on their order page and in B-31.

**Clock rules change** (a country drops summer time): `startLocal` is kept beside the UTC start (31-data 4.16). A nightly step works UTC out again for calls still to come and moves the ones that differ, `movedBy: 'app_server'`, without touching `lastMovedBy` or the count of moves. B-33 goes only when the buyer's own clock shows another time.

**Files:** bookings.model.ts, bookings.service.ts (:1505, :1517, :1770), P/utils/commerce/bookings.ts, sdk's copy, items.service.ts (the join text), booking view. **Tests:** rule says no refunds, seller moved: full refund · window closed and `cancelClosedAt` set, seller moved: full refund · buyer then moves it: the rule is back · the call has started: refused · setting off: as today, no `cancelWhy` · an old SDK reads the new answer: its button shows and hides as before · the link saved twice an hour before: one B-33.

- **Errors:** today's: 409 `BOOKING_CHANGE_REFUSED` once the call has begun. **Order of writes:** `lastMovedBy` in the update that moves the call; a cancel: booking, then its refund. **Audit:** as every booking change today.

### C37 Guest calls with the visitor's address

Phase 1, before C42 · no setting: new addresses over the same handlers · M71

**The narrow grant.** `marketplace_order_links` is a name in the console's role page ("Orders by their link") without a collection behind it, as C39's. It is asked by `SRV/guest/orders/…`, `SRV/guest/buyer-email/…`, `SRV/orders/{id}/receipt/resend`, `SRV/buyers/resend-receipts` and, to read, by `SRV/orders/{id}/link` (C23), and by nothing else. It never moves an order by itself: the first two need the order's link or code as well, the next two only send a mail to the order's own address, the last answers the link our own emails need. So the public sites Worker's key has read on orders and update on this, and **no update on orders** (1.1, point 5; 40-infra 6.3).

**What this adds.** A guest's calls are counted per visitor and per order, whichever server they come through.

| Call | Proof | What it is |
|---|---|---|
| Every `GUEST/orders/{id}…` route in this file, at `SRV/guest/orders/{id}…`: read, `/downloads`, `/invoice.pdf`, `/invoice/send`, `/subscription…`, `/parts/{index}/pay`, `/booking…`, `/returns`, `/receipt/resend`, `/link/replace`, `/late/answer`, `/buyer-email`, `/requests…`, `/thread…` | the org key (grant: **`marketplace_order_links`**, a new narrow one: read for a GET, update for the rest, by `grantAs`, S/routes/v1/server/grant-as.ts:22), **and** `x-order-token`, **and** `x-buyer-ip` | The same handler, same body, answer and codes. Neither the key nor the token alone opens anything. Other apps' `GUEST/…` stays as it is |
| `POST SRV/guest/buyer-email/confirm`, `/stop` (C13, phase 3) | the org key **and** `x-buyer-ip`; the code or token is in the body, because whoever opens these links has no order's link | the handlers of `GUEST/buyer-email/…`. 10 tries an hour per visitor and per order |

- **Limits**, in the short store as the others, each counted for the visitor (`addressBucket(x-buyer-ip)`) and for the order: writes 10 and 20 a minute, downloads 30 and 60 a minute, changes 20 and 20 an hour. The first one full answers 429 with `Retry-After` and `limit: 'visitor' | 'order'`. Downloads are counted on their own. The store down: let through, as today.
- **Errors:** 400 no `x-buyer-ip`, or not an address · 401 key · 403 grant · 404 wrong token or order, alike.
- **How:** the guest router's order part becomes `guestOrderRouter({ who })`, mounted twice; `who(req)` answers address and organization. **The key middleware needs it too:** `idempotent({ guest: true })` takes the tenant from `req.params.orgId`, and without one it lets the request run **as one without a key** (S/middleWares/idempotentRequest.ts), without a word. `SRV/guest/orders/{id}` has no `orgId` in its path, so every **key** below it would do nothing: two presses, two charges of a rest. So it is `idempotent({ guest: true, org: who, caller: 'order-token' })`: tenant from `who(req)`, caller = SHA-256 of the order's token (for `buyer-email`: of the code or stop token). With neither there: 500, never on without a key. A test walks the guest order routes and fails when one isn't mounted below `SRV/guest`.
- **Levuche:** `callOrder(link, visitor, path, …)` in `LIB/order.ts` is the only caller.
- **The buyer Worker** has no key and passes no visitor's address; one text for its sign-in, here (phase 2). Its sign-ins are not counted by its own address.

| Call from a client with `access: 'buyer'` | Counted, at BuildBase | Over it |
|---|---|---|
| `/auth/request`, `/auth/token` | nothing that refuses for the whole client (M72). From 300 a minute one alert an hour | refuses nobody |
| `/auth/token` | tries for one code: 5 | the code is dead, "That sign-in didn’t finish" |
| `/public/session/reverify` | the session: 10 a minute | 429 |
| the hosted page itself | the person's own address, as today: their browser opens it, not the Worker. Codes by email have their own numbers there | as today |
| `GUEST/payout-destination/confirm`, `/stop` (C14), `GUEST/account-email/undo` (C16, phase 4) | the id in the body, 10 an hour | 429 |

  The guard for each visitor is the buyer Worker's own `SIGNIN_LIMITER`, 20 a minute by `addressBucket` (40-infra 3.3).
- **Files:** os: S/routes/v1/guest/index.ts, new S/routes/v1/server/commerce-guest-orders.ts, rateLimit/index.ts, S/routes/v1/server/index.ts; docs, OpenAPI. sdk: `ServerApi.guestOrder`. app: LIB/order.ts, SW/order.ts.
- **Tests:** 40 downloads in a minute from 40 addresses through the Worker, no 429 · 31 from one, 429 for that one only · 70 on one order from 7 addresses, 429 · the key without a token, the token without a key: 404, 401 · each **key** route twice with one key: the second says `Idempotent-Replayed: true`, and Stripe was asked once · the same key by another order's link: not replayed · the sites Worker's key on `SRV/orders/{id}/fulfil`, a part's charge, a membership, a booking's cancel, a shipment, a return: 403 each · 400 sign-ins in a minute through the buyer Worker, no 429 · a sixth try of one code: refused.

### C38 Room for buyers, not for one script

The limits in phase 0, the holds in phase 1 · setting `checkoutLimits` · M72

**The rule.** Checkout starts are counted per visitor and per seller, and what an unpaid checkout holds has a limit.

**Starts** (`claimGuestCheckout` gains `sellerId`):

| Counted | A minute, an hour, a day | Over it |
|---|---|---|
| visitor (`addressBucket`) | 10, 60, 200 | 429 `GUEST_CHECKOUT_LIMITED`, `limit: 'address-minute' \| 'address-hour' \| 'address-day'`. After a passed check: 20 more an hour (`checkedHour`), counted apart |
| seller | 300 an hour, 2,000 a day | **nobody is refused: every start at this seller then needs a passed check.** Without one 429, `limit: 'seller-hour' \| 'seller-day'`, which our page answers with the check. A passed start doesn't count towards the seller's number. One alert to `supportEmail`, no email to the seller. Staff can raise it for a launch: `POST SRV/sellers/{id}/checkout-room` **key** `{ hour, day, until, staffRef }`, staff |
| the app | none refuses. At 20, 50 and 100% of `appDayAlert` an alert | |

**The only flat no** is for a visitor who used up their own 20 after a passed check: "Try again after {time}".

**Our page on a 429**: the form with everything kept, a check that the visitor is a person, and always the line "Or wait a minute, then press again", with scripts or without. The check is Cloudflare's widget in its own frame, from a script of Cloudflare's, on this one page. That page alone lets `https://challenges.cloudflare.com` into `script-src` and `frame-src`. Its two keys: `TURNSTILE_SITE_KEY` in the page, `TURNSTILE_SECRET_KEY` on the sites Worker (40-infra 9.2, I0-34). Passed (checked by our Worker with Cloudflare, `siteverify`; Cloudflare doesn't answer: not passed, the wait): sent again with `humanChecked: true` in the body, believed only with the org key.

**On a creator's own domain the check can't be drawn**: a widget runs only on the names listed for it, 10 a widget on the free plan, and "Any Hostname" is Enterprise only (Cloudflare's docs, Turnstile, Hostname management). So there the 429 page has no widget. Its form holds the kept fields and posts to **`https://<handle>.levuche.page/buy/<block>/check`**; the buy page's `form-action` names that host already, for a free claim. That path:

| Rule | |
|---|---|
| Takes | `POST` alone, with `Origin` = this site's own live domain or the page itself. Anything else 403, `null` too. GET: 303 to `/buy/<block>`. It compares `Origin` itself and doesn't use `fromThisSite`, which refuses `Sec-Fetch-Site: cross-site` before it looks (SW/buy.ts:552) |
| So that a browser sends the `Origin` | the 429 page on an own domain, **and no other page**, has `Referrer-Policy: strict-origin`. All others that post have `same-origin`, and with that a browser sends `Origin: null` on a form to another host (MDN, Referrer-Policy). Nothing leaks: this page's address holds no key, and only its host is sent |
| Does | creates nothing, asks BuildBase nothing, sets no cookie of the other host; draws the same buy form with the fields filled in and the check on it. The fields go through the same reading as a press, so nothing typed becomes HTML |
| Then | the next press stays on `<handle>.levuche.page/buy/<block>` and goes to Stripe from there. `/buy/<block>/check`, and a `/buy/<block>` with a passed check, aren't sent on to the own domain (SW/serve.ts, the own-domain step) |
| Limit | `BUY_LIMITER`, as `/buy` |

**Holds** (`holds: true`), in the write that takes stock or a time (`resolveCheckoutLine`, before the order is made):

| Rule | Number |
|---|---|
| Open holds of one visitor at one seller | 2 |
| Calls held by one visitor at one seller | 1 for each day of the calendar |
| Pieces held by one visitor | a third of what is left, at least 1 |
| A guest's five open checkouts (P/utils/commerce/orders.ts:75) | per email **and** visitor |

Over it: 409 `TOO_MANY_OPEN_CHECKOUTS` with `openUntil`, the words exist. The visitor's bucket is kept on the order as a keyed hash, `holdKey` (31-data 4.6), written with the order and unset in the write that marks it paid or ended. A paid order holds nothing. Counted over the seller's orders of the last 35 minutes with this `holdKey` and an open checkout; two presses in the same moment may both pass, one hold too many at worst. A seller with more than 10 holds that ended unpaid within an hour gets a line in "To do" (`holds_abused`, C47), staff an alert.
- **Errors:** the two above; the limiter's store down: let through, as today. **Order of writes:** counted first, then the hold with the order; a refused start is counted, a checkout that failed at Stripe isn't a hold. **Audit:** `seller.room_changed` for `checkout-room`.
- **Files:** os: guest-checkout-limits.ts, orders.service.ts, orders.model.ts (`holdKey`), bookings, commerce-guest.ts. app: SW/buy.ts, `CMP/order/too-many.tsx`. The runbook "someone floods checkouts": 40-infra 12.
- **Tests:** 6,000 starts in a day over 40 sellers, all let through, one alert · the 301st start at one seller in an hour passes the check and pays; only that seller's buyers see it · 5 addresses fill one seller's number: a real buyer still pays · a visitor's 21st after a passed check: a flat no with its time · **on an own domain**: over the limit, the form goes to `…/check`, the check passes, Stripe opens, tried in Chromium and WebKit, because the header comes from the browser; `…/check` from another origin or with `Origin: null` 403 · open checkouts are counted per email and visitor · 3 calls on one day by one visitor: the third refused · setting off: as today.

### C39 What only Levuche's staff may do

Phase 1; request calls in phase 3 · no setting: a new grant · M74 · SS-29, C48

**What this adds.** Staff powers have a right of their own, apart from read and update of orders, and every call names the staff member (`staffRef`).

**The grant** `marketplace_staff`, read and update, a resource of its own in the console's roles (a name without a collection behind it). Only the role `levuche-app` has it. Asked by `authenticateAs(PERMISSION.READ` or `UPDATE`, `'marketplace_staff')`. `staffRef` (a staff member's user id, checked by our `requireStaff` first) is needed on every one, 422 without, and goes into the audit row with `reason`.

| Call | Does |
|---|---|
| `POST SRV/orders/find` `{ number, sellerId? \| siteWorkspaceId?, email?, reason, note?, staffRef }` | finds an order from what a person can tell us: screens and emails only ever show the last 8 characters. Needs `number`, or `email` whole, and a seller (from the site's address, which our route turns into a workspace; without one only `number`). `{ docs: [{ id, orderNumber, paidAt, itemTitle, sellerName }], next }`, 20 at a time, never a name or an address of a buyer. Writes `staff.searched_orders` first, as C28 does; no row, no search. 60 an hour per person. A POST, so the address stands in no log |
| `GET SRV/orders/mismatches?after&staffRef` | paid amounts that fit no order (C7): `{ docs: [{ orderId, orderNumber, sellerId, paid, total, currency, at }], next }`, those whose `paymentProblem` still stands, read from the trail's `order.payment_mismatch` rows. No buyer in it |
| `POST SRV/orders/{id}/staff-view` | C28 |
| `POST SRV/orders/{id}/link/replace`, `/buyer-email` | C12; C13 |
| `POST SRV/sellers/{id}/pause`, `/resume`, `/name-ok`, `/checkout-room`, `/inform` | C24; C38; C61 |
| `GET SRV/affiliates/owed`, `/paid` | C56 |
| `POST SRV/sellers/{id}/wind-down`, `/undo` | C2 |
| `SRV/requests…` all, `SRV/messages/{id}/hide`, `/unhide` | C10 |

Not here: sending a receipt again (it never changes the address), refunds (console only), erasing anyone (C21).
- **Errors:** 403 without the grant · 422 no `staffRef` or reason · 503 when the audit row can't be written: nothing is answered or done. **Order:** for a look or a search the audit row first; for a change the row as in 1.10, last, and its types stand in 31-data 4.8. **Limits:** 60 an hour per `staffRef` for looks and searches, 60 changes an hour.
- **Files:** os: the resource list of access control, commerce-orders.ts, commerce-sellers.ts, new commerce-staff.ts; console: the role page lists it as "App staff actions". app: 40-infra 6.3, `LIB/staff-orders.ts`.
- **Tests:** the sites Worker's key gets 403 on each row above, walked by a script · **the walk covers every route below `SRV/`**: the test prints for each of our keys (40-infra 6.3) what it may do and compares it with that table, so a new route without a grant fails · the row is written before the answer · 8 characters that two sellers have: both listed · another app's order never.

### 5.2 On Levuche

### C40 What the sites Worker gives the buyer Worker

Phase 2; `StoreDoor` in phase 4 · bindings in 40-infra 1.6 and 3.1 · 40-infra 3.9

Five named classes in `sites/src/worker.ts`, each `extends WorkerEntrypoint<SitesEnv>`, each with a `fetch` that answers 404. No address on the internet reaches them. A class is a right: the buyer Worker holds a binding to each one it may use.

| Class, binding | Method | Answer | Fails as |
|---|---|---|---|
| `StoreDirectory`, `STORES` | `stores(workspaceIds: string[])`, up to 50, others cut | `Record<workspaceId, Store>`; an unknown id is left out | throws → caller shows BuildBase's name, initials, no link |
| `BuyerNews`, `NEWS` | `list(session: string)` | `{ ok: true, sellers: [ { sellerId, name, wantsNews: boolean, since } ] } \| { ok: false, why: 'signed_out' \| 'busy' }` | "We can't show this right now" |
| | `stop(session: string, sellerId: string)` | `{ ok: true } \| { ok: false, why }` | same, nothing changed |
| `StoreSessions`, `STORE_SESSIONS` | `endAll(session: string)` | C58 | "We couldn't sign you out everywhere", with Try again |
| `FanTerms`, `FAN_TERMS` | `due(session)`, `agree(session, …)` | C57 | the line is left out |
| `StoreDoor`, `STORE_DOOR` | `open({ session, workspaceId, place })`, `place` one of `account`, `members`, `course` | `{ ok: true, url } \| { ok: false, why: 'nothing_bought' \| 'signed_out' \| 'busy' }` | the store's plain address |

```ts
type Store = { siteId: string; name: string; url: string; orderUrl: string; accountUrl: string;
               picture: string | null; state: 'open' | 'offline' | 'closing' | 'closed' | 'removed' };
```

- **`stores`:** one D1 read: `sites` by `workspace_id IN (…)`, its site handle, its own domain when live and paid. **`url` may be that domain; `orderUrl` and `accountUrl` are always on `<handle>.levuche.page`** (M65), or `levuche.page` when the handle is gone. `offline` covers paused. `closing` and `closed` go by `closing_at`; `removed` is only a site that never sold (a deleted site that gets a late order becomes `closing`, 31-data 4.2). No owner, no draft, no number, no price. The caller keeps it 60 seconds in memory.
- **`BuyerNews`** (M50, phase 2) takes the BuildBase session id and asks `GET /public/profile` itself, so a hole in the buyer Worker can't read or stop someone else's news. `list`: `GET ME/orders` with the session, all pages, ids only; then `buyer_consents` with `kind = 'seller-news'` for those order ids (as one bound list, `json_each(?1)`), by seller the newest yes; then the stops by the keyed hash of each proven address. The consent rows hold no address, so they can't be searched by one. `stop` writes one `seller_email_stops` row per proven address with `ON CONFLICT (seller_id, buyer_key, scope) DO UPDATE SET stopped_at = max(stopped_at, excluded.stopped_at)`. Never `INSERT OR IGNORE`: stop, a new yes, stop again would leave the first date, and the person would be mailed after saying stop. The same for every door (SB-15, the seller, a complaint).
- **`StoreDoor`:** asks `GET /public/profile` and `GET ME/sellers` with the session; the workspace must be among them. Writes one `buyer_access` row (as `/access` does, LIB/buyer-access.ts), good for 60 seconds and one use, answers `https://<handle>.levuche.page/access/<code>?to=<place>`, never the creator's own domain. At most 10 a minute per person. The buyer Worker never redirects a form to that address: it draws a page with the link (M49, C41).
- **Never logged:** the session. Errors log their name only.
- **Files:** `SW/store-directory.ts`, `SW/buyer-news.ts`, `SW/store-sessions.ts`, `SW/fan-terms.ts`, `SW/store-door.ts`, `SW/worker.ts`; `BW/stores.ts`; e2e/sites-patient-d1.ts must export the classes too. Sites deploys before buyer.
- **Errors:** the `why` words above, never a thrown text. **Order of writes:** a stop is one row an address, each by itself; `StoreDoor` writes its row before it answers. **Limits:** as named; the buyer Worker's own limiters stand before.
- **Tests:** 51 ids, 50 answered · a site with its own domain: `orderUrl` is on levuche.page · a site that sold and is closed says `closed` with a working `orderUrl` · stop, new yes, stop: no email · a session of A never lists or stops B · `StoreDoor` link used twice, second refused · nothing bought, refused.

### C41 The buyer Worker

Phase 2 · switch `BUYER_SITE` · M4, M5, M6 · SB-30 to SB-40 · config, headers, cookie: 40-infra 3 · looks and words: 10-screens-buyer 7

**Every request, in this order:** 1 `/_health`, robots, assets, report of a blocked script · 2 switch and settings, else SB-39 · 3 route table, 404 or 405 · 4 on POST `Origin` equals this site exactly, else 403 · 5 limiter · 6 session opened, or 303 `/?next=…` · 7 handler. One table in `BW/routes.ts`; 10-screens 7.3 lists the same, and a test compares them.

**One caller:** `call(session, method, path, body?)` with a fixed list of paths; any other throws before it leaves. The list is C9's constant, imported with its methods (`@buildbase/sdk/buyer-access`, 40-infra 3.5). 6 seconds at most.

| Path | Method | Limiter | BuildBase | Then |
|---|---|---|---|---|
| `/` | GET | PAGE | none | SB-30; with a session 303 `/purchases` |
| `/sign-in` | GET | SIGNIN | `POST /api/v1/auth/request { orgId, clientId, redirect, state, locale? }` | sets `__Host-levuche_signin`, 303 to the hosted page. The front has no email box, so no `loginHint` is sent |
| `/api/auth/callback` (M35) | GET | SIGNIN | `POST /api/v1/auth/token { code, clientId, clientSecret }`, then `GET /public/session`, then `GET ME/orders?limit=1` for `joined` (a failure is ignored) | `state` compared in constant time; `access` must be `buyer`, else the session is ended and SB-30 says "That sign-in didn’t finish. Try again."; cookie sealed; 303 `next`, with `done=joined&n=<n>` when `joined` is above 0 and `next` is `/purchases` |
| `/sign-out` | POST | CHANGE | `POST /public/logout {}` | cookie cleared even when it fails, 303 `/signed-out`; `again=1` → `/sign-in` only after the logout worked |
| `/signed-out` | GET | PAGE | none | SB-38 |
| `/purchases` | GET | PAGE | `GET ME/orders?status=held&limit=20&…`, then STORES | SB-31. Chips by `mainStatus` (20-design) |
| `/open/<order id>` (1 to 64 of `[A-Za-z0-9_-]`, M97) | GET | FILE | `GET ME/orders/{id}` | 303 to `orderUrl`; it must begin with this Worker's own `ORDER_URL`, the door (C63), else SB-39 404: no key ever goes to a creator's own domain (M65). BuildBase notes once a day per person and order that it gave the link (`order.link_given`, by `GET ME/orders/{id}`, 31-data 4.8), so after a theft we can say which orders were opened. `?to=request` adds `#request`, `messages` goes to `/order/messages` |
| `/open/<order id>/work` | GET | FILE | `GET ME/orders/{id}` | 303 to the store's `/order/work` with the order's link. For the finished work of a service |
| `/open/<order id>/invoice` | GET | FILE | `GET ME/orders/{id}/invoice.pdf` | the PDF, whole, `no-store`; 404 as for a page that isn't theirs |
| `/open/<order id>/file/<grant>/<file>` | GET | FILE | `GET ME/orders/{id}` for the kind; a product's file: `POST ME/holdings/{grant}/downloads`; a delivered work: 303 to its `/order/work` | 303 to the 5-minute link. For `/account/delete/files` |
| `/sellers` | GET | PAGE | `GET ME/sellers`, then STORES | SB-32 |
| `/go/<workspace id>` (phase 4) | POST `place=account\|members\|course` | CHANGE | `STORE_DOOR.open` | **200**, a page with one link "Continue to {seller}" and the header `Refresh: 0; url=…` to the same address, `no-store`, `Referrer-Policy: no-referrer`. Never a 303: `form-action` would stop it on a creator's own domain (M49). `ok: false`: the store's plain address in the same page |
| `/earnings` | GET | PAGE | `GET ME/affiliates/summary`, then STORES, with `FAN_TERMS.due` | SB-33 |
| `/earnings/terms` | GET, POST `version` | PAGE, CHANGE | `FAN_TERMS.due`, `.agree` (C57) | the terms with one box and **Agree and go on**, for all programs under them; 303 `/earnings?done=terms` |
| `/earnings/history` | GET | PAGE | `GET ME/affiliates/commissions`, `/payouts` | SB-33b |
| `/earnings/paypal` | GET, POST | PAGE, CHANGE | `GET`, `PUT ME/affiliates/payout-destination`; `resend`, `keep`, `retry`; C56's fields | SB-34. 403 `reauth_required`: `POST /public/session/reverify { returnUrl }`, 303 to the answered address, whose host must be the hosted page's. What was typed isn't kept: the form comes back empty with a line saying so |
| `/earnings/paypal/confirm?p&token`, `/earnings/paypal/stop?p&token` | GET, POST | PAGE, CHANGE | `POST GUEST/payout-destination/confirm`, `/stop { payeeId, token }` | GET draws a button, POST does it, so a mail scanner confirms or stops nothing. Works signed out |
| `/earnings/news` | POST, a box for each program | CHANGE | `PUT ME/affiliates/notices` | 303 `/earnings?done=news` |
| `/account` | GET, POST | PAGE, CHANGE | `GET /public/profile`, `/public/sessions`, `NEWS.list`; `PATCH /public/profile { name }` | SB-35; a part that fails says so, the rest draws |
| `/account/appearance` | POST | CHANGE | none | theme cookie (20-design 1.4) |
| `/account/news/stop` | GET, POST | CHANGE | `NEWS.stop` (M50) | asks, then 303 |
| `/account/sessions/<id>/end` | POST | CHANGE | `DELETE /public/sessions/{id}` | 303 |
| `/account/sign-out-everywhere` | GET, POST | CHANGE | `STORE_SESSIONS.endAll(session)` first, then `POST /public/logout { all: true }` (C58). From phase 3 the page also offers "Also make new links to all your orders": C12 `replace-all` | 303 `/signed-out?why=all`. The first fails: nothing is ended yet, the page says so and offers Try again |
| `/account/links/replace` (phase 3) | GET, POST | CHANGE | `POST ME/orders/links/replace-all` (C12), recent sign-in | asks, then 303 `/account?done=links` |
| `/account/data` | GET, POST | CHANGE | `GET`, `POST ME/export`; `GET …/link`, both with a recent sign-in, the same way round as SB-34 | 303 to the 5-minute link |
| `/account/delete`, `/cancel` | GET, POST | CHANGE | `GET ME/deletion`; `POST /public/account/delete`, `…/delete/cancel` | SB-36. The whole account, nothing less (M48) |
| `/account/delete/files` | GET | PAGE | `GET ME/orders?hasFiles=true&page`, then `GET ME/holdings?orderIds=` for the page's 20 (new, up to 20; today one `orderId`, S/routes/v1/public/me/holdings.ts:59) | one row a file: product, seller, **Download** |
| `/account/emails/add`, `/confirm`, `/<id>/main`, `/<id>/remove` | GET, POST | CHANGE | C16 (phase 4) | SB-40 |
| `/account/emails/undo?u&token` | GET, POST | PAGE, CHANGE | `POST GUEST/account-email/undo { id, token }` (phase 4) | GET draws a button, POST undoes. Works signed out |
| `/requests` | GET | PAGE | `GET ME/requests`, `ME/threads`, `ME/orders?status=held&answer=due&limit=20` (phase 3) | SB-37 |

**Rules**
- **401** from BuildBase: cookie cleared, 303 `/?next=…&why=ended`. **403 `CLIENT_NOT_ALLOWED`:** our bug, SB-39 and an alert. **429:** "Too many tries" with the wait. **5xx or 6 s:** SB-39 for a whole screen, a line for a part. **Never an old list** (M5, M34: no store).
- **Scripts** (M33): `/buyer.js?v=<build>` may copy a link or show a code box. No route needs it, and none answers JSON to it. The theme lives in `__Host-levuche_theme`.
- **`next`** comes from the fixed list of 10-screens 7.3 or is dropped. A path keeps only the queries that stand with it in that list (`kind=download`, `to=request`, `to=messages`, `at=news`); nothing after a `#` survives a sign-in, so no email's link has one.
- **A GET on a POST-only path** goes 303 to its screen; a refused `Origin` answers the drawn 403.
- **A forged sign-in** (someone signs you in as them): `state` is tied to the short cookie and used once. No PKCE pair is sent (M35): `state` in the short cookie and the client's secret are what holds.
- **Forms** carry a sealed `nonce` for the `Idempotency-Key`: `SHA-256(session id, route, nonce)`.
- **Nothing of a person in an address or a log line.** A log line has route name, status, milliseconds, build.
- **Files:** `app/buyer/` (40-infra 3.2), views in `CMP/buyer-site/`.
- **Errors:** the table's last column and the rules above; every one is a drawn page. **Order of writes:** none here: this Worker keeps nothing.
- **Tests:** an `orderUrl` on another host: 404, no `Location` with `token=` to any host but the door's · every path without a cookie: 303 or its public screen · POST from app.levuche.com 403 · a creator's session in the cookie is refused · a creator's `bb-session-id` cookie changes nothing · someone else's order id under `/open/` 404 · `next=//evil` dropped · BuildBase down on each route · two sealing keys, an old cookie still opens.

### C42 The order page at every address

Phase 1, the rest marked · M2, M3, M64, M65 · SB-05 to SB-07, SB-13, SB-11 · switch `ORDER_REQUESTS` (phase 3) · all calls below `SRV/guest/orders/…` (C37)

**One list, one handler.** `ORDER_PATHS` in `SW/order-paths.ts` is used on `levuche.page`, on the path host in dev, and on every `<handle>.levuche.page`, for sites in any state. **Never on a creator's own domain** (M65), see below. Today `levuche.page` knows only `/order` (SW/serve.ts:1190) and a deleted site answers "removed" for all of them (SW/serve.ts:1405).

| Path | Method | BuildBase call, with `x-order-token` and `x-buyer-ip` | Answer | Phase |
|---|---|---|---|---|
| `/order` | GET | `GET GUEST/orders/{id}`, `…/booking` | page | 1 |
| `/order/file?line&file` | GET | `POST …/downloads` | 303, 5 minutes. This GET uses up a download (`$inc downloads`, SM/releases.service.ts:870), the one exception to "a GET changes nothing": a `HEAD`, a prefetch (`Sec-Purpose`), or `Early-Data: 1` gets 425 or an empty answer, and the same file of the same order within 10 minutes counts once (`counted` in the call's answer) | 1 |
| `/order/invoice` | GET | `GET …/invoice.pdf` | the PDF; after 24 hours the page draws the button below in its place | 1 |
| `/order/invoice-email` | POST | `POST …/invoice/send` **key** (C27) | 303 `&done=invoice` | 1 |
| `/order/work` | GET | none: R2 after the order was read | the file | 1 |
| `/order/pay` | POST | `POST …/parts/{index}/pay` **key** | 303 to Stripe | 1 |
| `/order/cancel`, `/order/move` | GET, POST | `…/booking/cancel` **key**, `…/booking/reschedule` **key** | 303 `/order?…&done=` | 1 |
| `/order/policy?kind=terms\|refund\|privacy\|shipping\|buying` | GET | the order, to prove the link; then `order_origins`, then the archived text (C45) | page | 1 |
| `/order/receipt` | POST | `POST …/receipt/resend` **key** (C13) | 303 `&done=receipt` | 1 |
| `/order/help` | GET, POST | C10 options, upload, create | 303 `&sent=1#request` | 3 |
| `/order/request` | POST, `do=reply\|withdraw\|escalate\|reopen\|sent` | C10 | 303 `#request` | 3 |
| `/order/undo-withdraw?request` | GET, then POST | C10 `undo-withdraw`. From B-22 | GET draws one button | 3 |
| `/order/label?request` | GET | the return's label, a fresh 5-minute link | 303. Limit as files. The page never holds the short link: a label pressed an hour later still opens | 3 |
| `/order/missed` | GET, then POST `do=move\|refund`, `slotStart` | C55 | 303 `&done=missed` | 3 |
| `/order/messages`, `/order/message-file` | GET, POST | C11 | page, file | 3 |
| `/order/late` | GET, then POST `do=wait\|cancel`, `promised` | C30 | GET draws the choice and changes nothing (B-08's links open it), POST does it, 303 `&done=late` | 1 |
| `/order/new-link` | POST | C12 | page that says where the email went, never a link | 1 |
| `/order/email` | POST | C13 | same | 3 |
| `/order/email?order&confirm=`, `?order&stop=` | GET, then POST | C13 `GUEST/buyer-email/confirm`, `/stop` | GET draws one button and changes nothing, POST does it | 3 |
| `/order/ticket`, `/order/membership`, `/order/course…` | GET, POST | C31, C32, C33. `/order/membership` gets `buyFormAction` plus the billing portal's host in `form-action`, as `/order` with a refused part has today (SW/serve.ts:928) | | 5 |
| `/buy/<block>/resend` | POST | C13 `SRV/buyers/resend-receipts { email, sellerId, withinHours: 24 }`, both read from the sealed cookie `__Host-levuche_claim`, never from the form; without the cookie nothing is called | SB-04 again, the same words always | 1 |

**Where links come in** (M91): receipts and emails name `https://levuche.com/order…`, the door (C63), which sends on to this table's first column. Links from before it name `levuche.page/order` and go on working.

**A second host for the day `levuche.page` is marked as dangerous** (M91, 40-infra 12.10): the sites Worker's variable `ORDER_HOST`, empty at first, later `orders.levuche.com` (dev `orders-dev.levuche.com`). On exactly that host the Worker serves `ORDER_PATHS` as `levuche.page` does, each order **drawn there** and never sent on to `<handle>.levuche.page`, every form posting to the same host, plus `/_health`. All other paths there, `/`, handles, `/buy`, `/access`, `/account`: 404. No creator's page is ever drawn on it, so it can't be marked for one; the look's pictures and fonts come from `app.levuche.com` or are left out. serve.ts asks for this host before it looks for an own domain, or it would hand it to `DEV_SITES`. Test: an order opens and a request posts there; a live handle's page and `/buy` answer 404.

**Which site's look:** 1 `order_origins` by order id · 2 `sale_confirmations` by item and workspace, without today's `s.status != 'deleted'` (SW/order.ts:813) · 3 none.

| Found, and the site is | On `levuche.page/order…` | On `<handle>.levuche.page/order…` | On the creator's own domain |
|---|---|---|---|
| live, no own domain | GET `/order` goes 303 to the site's `/order` with the link; other paths work here | works | |
| live, with an own domain | **drawn here**, in the site's look | works, not sent on | `/order…`, `/access…`, `/account…` answer 302 to `levuche.page` or `<handle>.levuche.page`, same path and query, for links in old emails (GET). A POST there: 403 page with **Open it** to that address, never a redirect, because the browser would stop a form that ends on another host (10 SB-05) |
| offline, paused, closing, closed | drawn here, in the site's last look, by the seller's name | works | as above, while the domain still points here |
| handed over, order of the old seller | drawn here, neutral look | 303 to here | as above |
| not found | neutral look | | |

**The buy page on an own domain doesn't make such a link either** (Release 1, with the skipping of own domains above): `successUrl` of a checkout and the address after a free claim or a free call are made from `<handle>.levuche.page`, not from the address asked (SW/buy.ts:1180, :1312). On dev that address is `https://sites-dev.levuche.com/<handle>` (10, `<lv>`): only an own domain is replaced, and `buyFormAction` (:1531) names that host beside Stripe's; `cancelUrl` stays on the address the buyer came from, it holds no key.
**Why no key ever goes to an own domain** (M65): the creator runs that domain's DNS and can put a server of their own in front at any time, and after it lapses its next owner gets the links. With one they'd act as the buyer: take back a request, press "I'll wait", correct the email. Today the apex sends the link to the site's address (SW/order.ts:824) and that goes on to the own domain, "same path and query" (SW/serve.ts:1347). So serve.ts's own-domain step skips `/order*`, `/access*` and `/account*`, and sign-in links (A-02, `StoreDoor`) and "Your purchases" stand on `<handle>.levuche.page` too. The page says "Sold by {seller}" and links back to their domain.

**A press ends where it began.** On `levuche.page` a GET of `/order` with `done=` or `sent=` is drawn there, never sent 303 to the site, and links on with "Open your order". No POST may end on another host, except Stripe's on `/order/pay` and `/order/membership`: the page's `form-action 'self'` holds a form's redirect too (SW/visitor.ts:94), so the press would be done and the buyer would see a blocked page and press again.

`serveOrder` takes `siteId: string | null`. With an id, the order's workspace must be the site's (as SW/order.ts:389 does today); without one that check falls away, because the order's token is the proof.

**Closed-site status codes** (M30): offline and paused 404 as today; closing, closed and removed **410** with the drawn page, from the first press of Close; `/order…`, `/access`, `/account` and a policy's address keep 200.

**Checks, in order:** method · on POST `Origin` is this very host (`null` allowed on `/order/pay` only, as today) · on a file `Sec-Fetch-Site` isn't `cross-site` · limiter: `BUY_LIMITER` for presses, `DOWNLOAD_LIMITER` for files, `REQUEST_LIMITER` and `MESSAGE_LIMITER`, 10 a minute each, for phase 3's presses · the link's shape (LIB/order.ts:17) · BuildBase.
**Headers:** `no-store`, **`Referrer-Policy: same-origin`** (with `no-referrer` a browser posts a form with `Origin: null` and our own check refuses it, as SW/serve.ts:1614 says for `/buy`), `X-Robots-Tag: noindex`, no analytics, no ad tags. `Refresh` only while `checkout` is `open`, at 3 and at 10 seconds; then the page waits for **Check again**.
**Uploads** (phase 3). One way, and never the whole form in memory: `request.formData()` holds every file, and a few 25 MB forms at once would end this Worker, which serves every creator's page. 1 `Content-Length` missing or over 26 MB: 400 before anything is read · 2 order, link and request stand in the form's **address**, not in its body, and `options` is asked with them first: no right to ask, no read · 3 the body is read part by part, text fields first. **One file at a time is gathered in memory**, up to what is left of the 25 MB; only then is its upload opened with its **real size**, sent, completed, and the memory let go before the next part is read. It can't be passed on as it comes: `startAttachmentUpload({ name, size, contentType })` wants the size first (os/server/src/services/messaging/messaging.service.ts, "Attachments") and the store takes exactly that many bytes (os/server/src/vendors/google/storage/index.ts, `createResumableSession`), while a part of a form carries no length. Over 5 files or 25 MB together: reading stops, the form comes back with the words kept · 4 two forms at once in one instance at most, so 50 MB, else 503 with `Retry-After: 5` and the words kept; **one at a time per order**; a form not finished after 60 seconds is ended; the place is given back in `finally` · 5 then the request or message is sent. One file refused: the form comes back with the words kept.
**After erasure** the order has no name, no files, no buttons: "This order’s account was deleted" (50, SB-05).

- **Files:** SW/serve.ts, SW/order.ts, new SW/order-paths.ts, order-policy.ts, order-help.ts, order-messages.ts; `CMP/order/*`; `UI/organisms/order-help.tsx`.
- **Errors:** 400 a bad form · 403 another origin, or a file from another site · 404 a wrong link · 405 · 410 closed, on the site's other addresses · 429 · 503, also while `ORDERS_RESTORING` is on and the order isn't found (1.8). **Order of writes:** BuildBase's; Levuche writes nothing here but a download's own redirect.
- **Tests:** no answer of ours has a `Location` with `token=` to a host outside levuche.page, tried for a site with an own domain on every path (the door is `levuche.com`, and leads here) · an old own-domain link opens the order · a press on `levuche.page/order/late` for a live site ends on a drawn page, in Chromium · 10 upload forms of 25 MB at once: the Worker lives, some get 503 with their words · the size sent to BuildBase is the file's bytes · a sender of 1 KB a second holds a place for 60 seconds, not longer; two forms for one order: the second waits · a link preview of `/order/file` uses up nothing · the whole table runs three times: live site, closed site, no site · a token of order A with order B's id 404 · a file on `levuche.page` for a deleted site · GET on a press 405 · with BuildBase down each path says so and keeps the link.

### C43 Closing in the app

Phase 1 · switch `CLOSING`, turned on only after `BUYER_ACCOUNTS` (store sign-in) is on (M59) · SS-21, SS-22, SS-25, FL-17

SS-21 offers the lighter way first (M63): "Stop selling, keep my pages" is no call at all, it leads to the editor to take the products off and publish.

| Action or route | Who | Input | Answers |
|---|---|---|---|
| server action `closeSite` | owner, a person's session | `{ address, bookings: 'keep' \| 'cancel_and_refund', memberships: 'at_period_end' \| 'now', note?: string (300) }`. `note` is the owner's line in B-50 | `{ ok: true, state: 'closing', closesAfter }` or `{ ok: false, why: 'address' \| 'not_owner' \| 'busy' \| 'never_sold' \| 'already' }` |
| server action `undoClose` | owner | `{}` | `{ ok: true, back, notBack: [titles] }` or `why: 'undo_over' \| 'busy' \| 'not_yours'` |
| server action `deleteSite` (exists, app/src/app/(app)/sites/[workspaceId]/actions.ts:82) | owner | | **Release 1, before closing.** Gains `why: 'sold'` when `first_order_at` is set. For any other site with a seller it first asks `POST WS/selling/stop-unsold` (C1), which ends open checkouts and answers 409 when the site did sell after all: then `why: 'sold'` too, and `noteFirstOrder`. No answer or 502: `why: 'busy'`, nothing is deleted. So a Stripe page left open can't be paid on a site that is gone. Bringing the site back within 30 days finds its products as they were |
| page `/sites/<id>/close` | owner | C2 `open-items` | |

**Writes on close:** 1 BuildBase `wind-down` (C2) · 2 D1 `closing_at`, `closing_by`, `close_reason`, and `status = CASE status WHEN 'paused' THEN 'paused' ELSE 'offline' END`, one statement with `closing_at IS NULL`. A site Levuche took down stays `paused`: else close, undo and Go online would put it back in three presses. The 410 and the drawn page go by `closing_at`, not by `status` · 3 publish times and pending releases cleared · 4 page caches dropped · 5 one row in `site_closings` (31-data 4.4): the note, and `mail_after` = now + 24 hours, which starts B-50 · 6 S-40, claimed in `notices`. Stopped after 1: the hourly job (C51) sees `seller.windDown` without `closing_at` and does 2 to 6.
**On undo:** 1 BuildBase · 2 D1 columns to NULL, `status` untouched: offline, or paused if it was · then Home, where **Put back online** is the one main button · 3 `site_closings.undone_at`, so a B-50 not sent yet never goes · 4 S-43; no email to buyers.

**Offline, not closing:** no monthly email. S-02b, S-04b, S-04c, S-11 and S-20 go for each thing that is due, whatever the site's state, and "To do" lists the rest.

**Words** (M32): the site "takes no new orders" at once and "is closed" when final. No answer or email says it closes today.

**Told by BuildBase** (C46). On **any** of `seller.closing`, `seller.reopened`, `seller.closed`: read `GET SRV/sellers/{id}` and write what its `windDown` says **now**; no answer: 500, tried again. Events come late and in any order (6.1): taken at its word, a late `seller.closing` would close a site its owner reopened. State `closing`: step 2 when it's missing, and the `site_closings` row; none: columns to NULL; `closed`: `closed_at`, S-42. `workspace.deleted` for a workspace whose site has `first_order_at` → nothing is deleted, `close_reason = 'workspace_deleted'`, one alert.
**A late order on a deleted site.** `noteFirstOrder` on a site that is `deleted` sets it back to `offline` with `deleted_at` NULL and writes `close_reason = 'owner_deleted'` in the same statement (31-data 4.2). Then, and again by C51 for every site with that reason and no `closing_at`, the sites Worker calls `POST SRV/sellers/{id}/close-abandoned` (C2), whose reason is fixed; `…/wind-down` asks for the staff grant, which this Worker's key must not have. Stopped in between: the reason stands in the row, so the next hour finishes it. So a site that sold is never `removed`.

| Email | When | Claimed as (`notices.key`) |
|---|---|---|
| S-40 | at the close; form `byLevuche` when `close_reason` is `platform` (50): no undo line, because that undo is staff's (`why: 'not_yours'`). Fields: `reasonText` (the note staff wrote for the owner, only in this form), `callsCanceled` (how many calls still to come the press cancels: the rows `upcoming` and `to_answer` of C2's `bookings`, counted before the pass cancels any, when `bookings` was `cancel_and_refund`; else 0), `undoUntil`, C2's `first` lines | `closing:<closing>:started:<user>` |
| B-50 | 24 hours after, if still closing; buyers with something open, or who bought in the last 12 months; addresses read fresh from `GET SRV/orders?sellerId` | `closing:<site>:<closing>:<buyer key>`, sent by the */5 runner from `site_closings`, `class: 'must'`, a category that ignores the news choice but not a hard bounce |
| S-41 | something open: every 7 days for 30 days, then every 30. To the owner; to the admins when the owner is gone | `closing:<closing>:open:<day>:<user>` |
| L-04 | open for 30 days | `closing:<closing>:l04:<month>` |
| S-42 | closed for good | `closing:<closing>:closed:<user>` |
| S-43 | undone | `closing:<closing>:undone:<user>` |
| S-44 | its owner is gone (C1), to the admins | `site:<site>:owner-gone:<user>` |

`<closing>` is `<seller id>:<windDown.requestedAt in milliseconds>`, the id of the `site_closings` row: two sites closed in the same millisecond stay two, and a second close after an undo is told again.

**Purge guard, phase 0:** `purgeDeletedSites` and `purged()` (app/src/lib/delete-site.ts, app/src/lib/sites.ts:173) need `first_order_at IS NULL`; a site with a press but no order is asked about at BuildBase first, one a run. The two queries, the triggers and the move into the 03:00 job: 31-data 4.2, 5.2.

- After a handover (C18) the same runner sends B-50 with its handover words, from a `site_closings` row with reason `handover` written on `workspace.owner_changed`.
- **Errors:** the `why` words above. **Files:** `LIB/closing.ts`, app/src/app/(app)/sites/[workspaceId]/close/, app/src/lib/delete-site.ts, app/src/lib/sites.ts, SW/buyer-email-run.ts.
- **Whose close:** `closing_at` follows only the seller in `sites.seller_ref`. A former seller's close (reason `handover`, C18) writes a `site_closings` row and its buyers' mails, never the site's columns (31-data 4.2, rule 8).
- **Tests:** `seller.closing` delivered again after the undo: nothing closes · a paused site, close, undo: still paused · a checkout opened, the site deleted, then paid: the site is closing, the buyer's link works; the same with the Worker stopped right after the statement: an hour later it is closing · staff close a site: S-40 says Levuche closed it, SS-22 shows no **Undo closing** · SS-21's list · step 2 made to fail: the hour's job finishes it · undone after 5 hours: no B-50 · an agent's session gets 403 · old tab presses Publish: refused · an address of a closed site can't be claimed.

### C44 Where an order came from, and the seller on every row

Phase 1, **Release 1** · needs C25 live first · D-list "nothing says which page sold it"

In `serveBuy`'s `keep()` (SW/buy.ts, after BuildBase answered, before the 303), for every kind of product. **A free claim answered by email returns before `keep()` today** (SW/buy.ts:1309), so it would have no origin and already loses its yes to news: `keep()` and `noteFirstOrder` move before that return.

| # | Write, through `sellingDb()` (31-data 4.3) | Fails: |
|---|---|---|
| 1 | `INSERT INTO order_origins … ON CONFLICT (order_id) DO NOTHING`: site, version, page, block, item, type, press, policies with their hashes, buyer terms version and hash, locale, `source: 'buy'`. At the first order that shows a policy's hash its text is copied to the archive (C45) | logged by name; the sale goes on; C51 writes it from `metadata` with `source: 'repair'`: the terms' hash from `lv_terms`, `policies` from `version_policies` of `lv_version`. The row can't be changed later, so a repair that can't fill both is logged and tried again, not written |
| 2 | consent, tip message, both `ON CONFLICT DO NOTHING`, with `seller_id` | as today |
| 3 | service answers, with `seller_id`: `serviceOrderStore.start` gets `ON CONFLICT (order_id) DO NOTHING` too. Changed answers make another checkout and another order (C49), so a repeat here is always the same words. Today a repeat fails and shows "busy" | stops the sale, as today: work without answers can't be done |

`seller_id`: from `sites.seller_ref`, else from the order BuildBase just answered, and then `setSeller` (31-data 4.1), which writes `site_sellers` and `sites.seller_ref` in one batch, only while `seller_ref` is NULL. Called by Start selling too. **Backfill** once, with the scripts' own key (`levuche-scripts`, 40-infra 6.3), with `scripts/backfill-seller-ref.mjs` from `GET SRV/sellers?workspaceId=` (C24's first half, live before it), for each site with `first_order_at` or a `sale_confirmations` row; `scripts/backfill-origins.mjs` for old orders, `source: 'backfill'`, version left empty when it can't be known.
`noteFirstOrder` runs on a free claim's answer (SW/buy.ts, before the return for one answered by email) and on `order.paid` (app/src/lib/selling-events.ts), **from the release that brings the column** (31-data 5.2, 0.4), not only with the rest of this contract: else an order in between is noted by nobody, and the site could be deleted. The fill 0.4 is run once more after that release is live, for what came in the minutes of the deploy (31-data 4.2).

- **Errors:** as the last column. The buyer sees one only for row 3. **Order:** as numbered, all after BuildBase answered and before the 303. **Files:** SW/buy.ts, `LIB/order-origins.ts`, LIB/records.ts, tips.ts, service-orders.ts, buyer-email-store.ts, app/src/lib/selling-events.ts.
- **Tests:** a claim answered by email has an origin and its yes · press twice: one origin · D1 down at step 1: the buyer still pays, the hour's job repairs · deposit, call, tip, free: each has one.

### C45 The text archive

Phase 0 write, phase 1 read · M52, M81 · keys, bodies, locks: 40-infra 5.2 · SB-13

Two kinds of text, two places, two ways to work out the hash. The object says which: `recipe`.

| | Levuche's own | A seller's policy |
|---|---|---|
| What | Seller terms, buying terms, tick-box sentences, fans' terms | terms, refund, privacy, shipping, legal notice of one site |
| Key | `legal/<hash>.json` in `levuche-archive`, locked for ever, and in `FILES` | `policies/<hash>.json` in `levuche-archive`, **no lock**: it can hold a name, a home address, a tax number (app/src/lib/policies.ts:131 to :146). `policy_versions` in D1 stays its first home |
| Hash | `recipe: 'legal-body'`: `legalTextHash(body)`, SHA-256 of the body with line ends made `\n` and trimmed (LIB/seller-terms-text.ts:69). It must be this one: `consents.text_hash` and LIB/decisions.ts:190 already hold it | `recipe: 'policy-v1'`: SHA-256 of `JSON.stringify({ title, body })` of the `policy_versions` row, worked out when it's needed (that table holds no hash today) |
| Written | before the version can be shown or agreed to | at the **first order** that shows the hash (C44), not at publish, so a site that never sold leaves no copy |
| Goes | never | with the site when it never sold; else kept as a record of sales, and staff can remove it on a proven request (`removePolicyText`, C48), which deletes the object, empties the row's body and leaves the hash; SB-13 then says that the text was removed (50) |

`archiveText(text: { slug, version, locale, title, body, recipe }): Promise<{ hash, state: 'written' | 'already_there' }>` in `app/src/lib/text-archive.ts`: read, write to `ARCHIVE` when missing, then to `FILES` (Levuche's own only). A failed write of Levuche's own text throws, and the caller stops. A failed write of a seller's policy at an order is logged and C51 does it: a sale never waits for an archive.

| Caller | Before |
|---|---|
| deploy step `scripts/archive-terms.ts` | a build that holds a new Levuche terms version or tick-box sentence goes live. The texts of the terms are read from BuildBase Docs, so the step has the key (40-infra 8.3). It fails the deploy only for a hash that is **new in this commit** and not in the archive; when R2 or BuildBase doesn't answer it warns and goes on |
| Seller terms, affiliate terms accept | the consent row is written: `text_hash` must exist |
| the first order with a policy hash (C44) | nothing: after the order |

`readArchived(hash, kind)` serves `/order/policy` and staff: Levuche's own: `FILES`, then `ARCHIVE`; a seller's: `ARCHIVE`, then the `policy_versions` row the origin names. The hash is worked out again by the `recipe`, and a text that doesn't fit is not shown. Not found: "We can't show this text right now", an alert, never a newer text in its place. For an order from before phase 1 with no origin: the policy version live on the day of the order, with the line "This is what the site said on {date}."

- **Errors:** as said for each writer; a reader never answers 500 for a missing text. **Files:** app/src/lib/text-archive.ts, scripts/archive-terms.ts, scripts/archive-legal.mjs, SW/order-policy.ts. No BuildBase route.
- **Tests:** every hash in `consents` opens with its recipe · same text twice, one object · a changed byte fails the check · the policy changed since: the order shows the old one · a site that never sold is purged: no `policies/` object left · no code path deletes under `legal/`.

### C46 Taking BuildBase's events

Phase 1, once migrations 0097 and 0099 are live (31-data 5.2, 0.5); today's events as they are until then. `buyer.erased` is taken this way from Release 1 on, by a branch of its own (C34)

`POST /api/webhooks/buildbase` (exists) · signature, 5-minute window, body up to 1 MB

**Order** (M66): 0 `WRITES_PAUSED` on: 503, nothing read · 1 secret, signature, time · 2 known name, else 200 and one log line (a newly ticked event must not count as a failure) · 3 is there a row in `selling_events` with this id: 200 at once · 4 the work, every step safe to repeat (claims in `notices`, conditional updates, upserts) · 5 `INSERT INTO selling_events … ON CONFLICT DO NOTHING`, with its `outcome` and, for `order.refunded`, `amount` = `order.refundedTotal` · 6 200. A failure in 4 answers 500, and no row was written, so BuildBase tries again and the work is done again from the start.
Never the other way round: the table refuses every update and delete (`selling_events_no_delete`, app/migrations/0055:49), so a row written first could neither be taken back nor be given its outcome, and the retry would answer "at once" for work that was never done. Two deliveries at the same moment may both do 4: that is what "safe to repeat" is for. Which site an event belongs to: `site_sellers` by seller id first (31-data 4.1), then `sites`; "To do" and counts filter by `sites.seller_ref`.

`SELLING_EVENTS` (app/src/lib/selling-events.ts:36) grows by phase; names and payloads in 6.2. The table takes any name since 0097. Nothing read from an event is shown as money: screens ask BuildBase. No email depends on an event that can be lost: S-04, S-50 and S-51 are sent again by C51 when their `notices` or `service_mails` row is missing.

**`servicePaid` must be able to fail** (LIB/service-paid.ts:13). Today it "never throws" and catches everything, so step 4 would succeed for work that wasn't done and step 5 would record it for ever. From now on, called from here and from C51, it throws: when a write or a send fails, and when an order's item is a service but no `service_orders` row exists yet: 500, tried again. An order that isn't custom work returns as before.

- **Errors:** 401 signature or time · 413 too big · 500 the work failed · 503 paused. **Files:** app/src/app/api/webhooks/buildbase/route.ts, app/src/lib/selling-events.ts.
- **Tests:** the work throws once: 500, no row, the second try does it and writes one row · the same event twice at once: one email · `payout.failed` of a handed-over site's old seller: kept, not in the new owner's To do · same id twice, one row · a service paid while its row can't be read: 500, no event row, then done once · old time refused · unknown name 200 · `order.paid` never writes the buyer's address anywhere.

### C47 "To do"

Phase 1 · `GET /api/sites/[workspaceId]/selling/to-do` · session, `selling:orders` (until phase 3: owner, admin) · SS-01, SS-03, menu counts

`{ stage, items: [ { kind, count, title, detail, dueAt, tone: 'danger' | 'warning' | 'info', href } ], total: number, counts: { orders, bookings, services, inbox, disputes }, partial: boolean }`. Sorted by **SS-01's order of kinds**, then by `dueAt`, and only then cut to 12; `total` says how many there are. Cut by date first, a busy shop with 12 dated rows would lose "Your site can't take orders", which has none.

Read side by side, 4 seconds each: `WS/selling`, `WS/selling/open-items?for=todo`, D1 `service_orders`, open disputes, C50's rows. A part that fails is left out, `partial: true`, and the screen says "Some of this couldn't be loaded". Kinds, in the order of 11's SS-01, which decides it: `dispute`, `cant_sell`, `fraud_warning`, `live_problem`, `payout_failed`, `refund_failed`, `balance_negative`, `details_due`, `request`, `message`, `overbooked`, `came_back`, `no_way_to_join`, `deliver`, `ship`, `call_today`, `holder_gone`, `terms_changed`, `fan_waits`, `expired_holds`, `sold_out`, `offline_open`, `closing`, `setup`. `booking_to_answer` isn't among them: no call on Levuche waits for a yes (6.2). From the seller: `cant_sell`, `details_due`, `setup` (with `selling_events` for the step). From C2's `first`: `overbooked`, a word more among its `why` for bookings. From one read of `WS/items` with stock: `sold_out`. From D1 `selling_events` with `order.fraud_warning`, then that order read (not refunded, not disputed): `fraud_warning`. From `WS/threads`: `message`, phase 3.

| Kind | From, and what ends it |
|---|---|
| `refund_failed` | C2's `first.orders` with that `why`. A new refund that settles, or C53 |
| `fraud_warning` | as above. A refund, a dispute, or **Leave it** (C53) |
| `ship` | not for an order whose money a real dispute holds: that one shows as `dispute`. The number is the same as SS-08's To do filter |
| `came_back` | a parcel that reads `returned` or `failure` with no refund and no second parcel (C2's `shipments`, C52) |
| `no_way_to_join` | a call within 48 hours whose item and booking have no link, place or note |
| `balance_negative` | C2's `payouts` with `why: 'negative'` |
| `expired_holds` | over 10 checkouts begun and left unpaid within an hour (C38) |
| `holder_gone` | `holder-missing` (LIB/gates.ts:532): who set up selling has left. What's on sale goes on; the owner agrees again |
| `terms_changed` | a new version isn't agreed. From the day it applies everything that doesn't sell can still be published, and what's on sale stays on sale for 30 days, then stops until the owner agrees (M79) |
| `offline_open` | the site is offline, not closing, and C2's counts aren't 0. Owner and admins |
| `setup` | stage `new`, **and** the Seller terms are agreed or a seller exists, and the country asked for isn't refused (`sites.seller_country_asked`, 31-data 4.1). Someone who only bought a site for links is never told to finish selling |

Kept nowhere; `Cache-Control: private, max-age=30`.

- **Errors:** 401, 403, 404 for a site that isn't theirs; a source that fails is `partial: true`, never an error. It writes nothing. **Files:** `LIB/to-do.ts`, app/src/app/api/sites/[workspaceId]/selling/to-do/route.ts.
- **Tests:** 12 dated rows of kinds below it and one `cant_sell`: it is first · a site bought for links: no `setup` · a new version of the terms: a text change publishes, a price change doesn't, day 31 stops the sale · each kind from its source · one source down · helper sees no `payout_failed`.

### C48 Staff pages

Phase 1 one order; phase 3 requests · switch `STAFF_ORDERS` · SS-29

| Address or action | Does | Call |
|---|---|---|
| `/staff/orders` | the site's address with an order number of 8 characters or the buyer's whole email; or a receipt's link, whose token is cut off in the browser and again on the server. The reason first | C39 `find` |
| `/staff/orders/<order id>` | reason first | C28 |
| action `showBuyerEmail` | second look, logged | C28 `show` |
| actions `newOrderLink`, `correctBuyerEmail` (phase 3) | a new link; an address that is locked (`staff_only`) | C12; C13 `SRV/orders/{id}/buyer-email` |
| `/staff/closing` | sites closing with something open for 30 days, sellers without an owner, sellers without a site | `GET SRV/sellers?windDown=closing`, `?noOwner=true` (C24), D1 `site_closings`, `site_sellers` |
| actions `closeForGood`, `undoClose` | reason `platform`, with a note | C2 `SRV/sellers/{id}/wind-down`, `/undo` |
| action `allowNewSeller` (M92, built when the first person needs it) | why: moved country, new business, came back after closing; what they sent us | C18 `SRV/sellers/{id}/succeed` |
| `/staff/sellers` | names waiting for our yes · sellers we paused, with reason and day · orders whose paid amount doesn't match · sellers near the numbers for large sellers | `GET SRV/sellers?nameReview=asked`, `?paused=ours`, `?inform=near` (C24, C61); C39 `mismatches` |
| actions `allowSellerName`, `refuseSellerName`, `checkoutRoom`, `markSellerAsked`, `markSellerCertified` | the second with a line to the seller; the last two for large sellers of goods | C24 `name-ok`; C38 `checkout-room`; C61 `inform` |
| `/staff/requests`, `/<id>` | what reached Levuche | `GET SRV/requests?state=escalated`, oldest first, with days waited, C10 |
| actions `askSellerAgain`, `askBuyer` | sends Levuche's question with its day; the other side never sees it | `POST SRV/requests/{id}/note` with `tellSeller: true`; `…/ask-buyer` |
| actions `hideMessage`, `showMessage` | the other side reads "Hidden by Levuche" | `SRV/messages/{id}/hide`, `/unhide` |
| action `removePolicyText` | a proven request about a person's address in an old policy | C45, on our side; logged in `moderation_log` |
| action `decideRequest` | outcome and words to both | `…/decide` |
| actions `pauseSelling`, `resumeSelling` | S-35's reason and what to do, both needed; resume with a note | C24 |
| action `resendReceipt` | the same address only (FL-20a) | C13 `SRV/orders/{id}/receipt/resend` |

"Write to Levuche" from a buyer is C10's `escalate`; from a seller, a link to the help form with the order number. L-01 goes to `terms.supportEmail` with number, site, kind and days, never the words. Staff never refund here: the button opens BuildBase's console (master section 4).
All routes: `requireStaff`, "Not found" for others. An agent session is refused. Each action has a reason field, sent on as `reason`, and `staffRef`. A test walks the table: every staff row of C39 has a button here, and every button a call. Notes about an incident or a person go to the private place, never into a public issue (M88).

- **Errors:** a refusal by BuildBase shows its own words from 50 (6.5); 403 means that the keys aren't split yet (40-infra I1-11). **Order of writes:** C39's. Nothing is written on our side but `moderation_log` for `removePolicyText`. **Files:** app/src/app/(app)/staff/…, `LIB/staff-orders.ts`, `staff/actions.ts`.
- **Tests:** the walk above · no reason, no call · the token of a pasted receipt link stands in no request that leaves the browser · a second person who opens the same address within 30 minutes is asked for a reason too.

### C49 Buying twice

Phase 1 · SB-01, SB-02, SB-03

The form gets a hidden `nonce`: time and 16 random bytes, signed (HMAC-SHA-256, first 32 hex characters) with the buy form key. That key is no new secret: HKDF-SHA-256 from the sites Worker's `BUILDBASE_API_TOKEN`, info `buy-form-v1`. When that token changes, an open form is only drawn once more with everything typed kept. On the press: `Idempotency-Key: buy-` + the first 48 characters of SHA-256 over the nonce and **every field of the form as it was sent**, sorted by name: item, variant, price, quantity, amount, slot, name, lower-case email, country, answers to the seller's questions, tip message, ticks. Only the nonce itself, a code from a check (C38) and the files' bytes are left out.
Why all of it: BuildBase hashes the whole body too. A key from picked fields would stay the same when the buyer mends a typo in their name or ticks the news box, and BuildBase would answer 422 `IDEMPOTENCY_KEY_REUSED` until the 25 minutes are over: they couldn't pay. And what isn't in BuildBase's body, such as answers, would silently keep the old words (C44).

| Case | Result |
|---|---|
| Pressed twice, or sent again after a time-out | the same checkout page, one order |
| Changed something, pressed again, a name or an answer included | another key, another checkout, with the new words |
| Came back after over 25 minutes | a fresh nonce: the old checkout may have ended |
| No nonce, or a wrong one | the form again with everything typed kept, no error colour |
| A free product, and this email has it already, or it's too soon after another press | SB-04 with the status, words and headers of a first claim, so nobody learns who has it (M62). The receipt goes again when C13's limit lets it |

BuildBase: `idempotent()` on `SRV/guest/items/{id}/checkout` hashes the whole body today, and some of it can change between two presses without the buyer doing anything, which would answer 422. New optional body field `mayDiffer: string[]`, from the closed list `buyerIp`, `buyerIpCountry`, `buyerCountry`, `referral`, `cancelUrl`, `humanChecked`, `metadata`: the hash leaves those out (S/middleWares/idempotentRequest.ts; routes commerce-guest.ts:79, :130). Who doesn't send it sees no change. Levuche sends all seven: `cancelUrl` has two forms, with and without kept cookies (SW/buy.ts:1185), `metadata` names the live version, which changes when the seller publishes between two presses (C25), `buyerCountry` is the edge's guess when the buyer chose none (:1191), and what the buyer did choose is in the key already. 409 in progress: wait 1 second, ask again, 5 times. All D1 writes after it are safe twice (C44).

- **Errors:** as BuildBase answers them (1.5); the form always comes back with what was typed. **Order:** key, checkout, C44's writes, 303. **Files:** SW/buy.ts, LIB/buy.ts; os: idempotentRequest.ts, order-schemas.ts, commerce-guest.ts.
- **Tests:** the seller publishes between two presses: one checkout · a name mended, the news box ticked, an answer changed: each a new checkout with the new words, none a 422 · the network's country changes between two presses: one checkout · two presses at once, one order, one Stripe page · phone changes from Wi-Fi to mobile between presses · free claim twice, one order, one email · a new email and one that has the product: the same status, words and headers.

### C50 Is the live product still sellable?

Phase 1 · 11's N4, N5 · D21, D40

`liveSellingProblems(site)`: LIB/gates.ts run on the **live** version, item read fresh. Runs when Selling opens and in the hourly job for live sites that sell, 200 sites a run, oldest check first. One row a sale section in `live_checks` (31-data 4.4): `problem` is the gate's word, NULL when it sells. A new problem: a row on SS-01 and S-38 by Levuche, once in 7 days (`told_at`); gone again: `problem` NULL, no email. BuildBase out: nothing is written, so a fault of ours never says a product stopped. The gates `terms-stale` and `holder-missing` (LIB/gates.ts:532) stop a publish only when a **selling** section changed since the live version (the sale rows are compared); everything else always publishes (M79).

**Seller's contact** (N5): the sites Worker and the order page read the seller's email and address from the site row, `sites.legal` (app/src/lib/seller-contact.ts), not from the version, so a correction shows at once and on old orders: the address at the press, a new email once its code was typed (C27). The save also tells BuildBase (C27, `PUT WS/selling/contact`), for receipts and reply addresses.

**The product sheet** (N7): the SDK's `ItemEditor` gets `onDirtyChange(dirty: boolean)`, called on the first change and after a save, in the same SDK release as C8. No route.

- **Errors:** none of its own: a check that can't be made writes nothing. **Order of writes:** `live_checks` first, then S-38 claimed in `notices`, then `told_at`. **Files:** `LIB/live-checks.ts`, LIB/gates.ts, app/src/lib/seller-contact.ts.
- **Tests:** a price removed at BuildBase: one row, one S-38, none again for 7 days · BuildBase out: rows unchanged · a text change publishes while the terms are old, a price change doesn't.

### C51 Catching up

Phase 1 · `SELLING_CATCH_UP_CRON`, `25 * * * *` on the sites Worker

**It keeps its place.** Table `job_state` (31-data 4.4), row `catch_up`: `at` and `after_id`, the last pair that was worked; `ok_at`, the last run that ended well; `again_until`, set only after a restore: until the place has passed it, work is done again even where a row says it was, then it goes back to NULL (31-data 7.2). Each run reads `GET SRV/orders?updatedSince=<at less 10 minutes>&limit=100`, then follows `next`, 50 pages at most, and moves the row **after** each page is worked, **never back**: the 10 minutes of overlap are read again, but the place stays the later of the two. Or a run that began behind its place would, with over 5,000 orders written in ten minutes, read the same ones for ever. So a busy hour is finished by the next run and an outage of up to 32 days loses nothing. Starting each hour at "26 hours ago" would read the same oldest 5,000 again and again and never reach the newest. Once a night, row `catch_up_nightly`, the last 26 hours in full, for whatever slipped by.
The rows of a page are looked up together, one query a table with the ids as one bound value (`json_each(?1)`), never order by order. No row yet: start 26 hours back. `WRITES_PAUSED` on: the job doesn't run (1.8). The place more than 3 hours old: a line in the log that raises an alert.

| For each order of a site of ours | When it's missing |
|---|---|
| `selling_events`. **Missing means:** paid: no `order.paid` row of this order; refunded: no `order.refunded` row of it with `amount >= refundedTotal` (31-data 4.3); disputed: no `order.disputed` row with this `state` | the work of C46 step 4, then the row, with the id `evt_catchup_<order>_<state>`; for a refund `evt_catchup_<order>_<refundedTotal>`, with that `amount`. Whether something is missing is never asked by the id: a row from the webhook has its own |
| `order_origins` | from `metadata`, `source: 'repair'` (C44) |
| the archived copy of a policy the origin names | `archiveText` (C45) |
| `buyer_consents`, kind `seller-news`, when `lv_news` is there | written with the order's time and the words' version. A tip's message can't be repaired: it isn't in `metadata`, because it is the buyer's own words. The screen then says no message was left |
| `sites.first_order_at` | `noteFirstOrder` |
| service work paid but not started | `servicePaid` (LIB/service-paid.ts:13), which claims before it sends S-04 |

Then: `links.storeUrl` (C24) and the seller's contact where `sites.legal` was changed and BuildBase's differs; terms steps, once a night (S-60 and F-16 30 days before, S-61 on the day, S-61 again 7 days before and on day 30, when what's on sale stops (M79), a fan who didn't agree paused 30 days after it, C35; S-62 when who set up selling lost access); fans who agreed and are still paused for terms (C57); closing sites against `GET SRV/sellers?ids=`, sites with `close_reason = 'owner_deleted'` and no `closing_at` (C43), reminders of C43, `GET SRV/erasures?since=` for C34: each run and part without its row `evt_erased_<runId>_<part>` is worked; C50's checks. Each part has its own `try`, so one that fails doesn't stop the next. A line at the end with counts; all zeros for 26 hours while orders exist raises an alert. Each job writes its last good time to `job_state.ok_at`: rows `catch_up`, `catch_up_nightly`, and `nightly` for the 03:00 job. `/_health` reads them (`jobsFresh`, 40-infra 10.3).

- **Errors:** 429 or 5xx from BuildBase: the run stops where it is, the place stays, the next hour goes on. **Order of writes:** the work, its own row, then the place. **Files:** `SW/selling-catch-up.ts`, `LIB/selling-work.ts` (shared with C46).
- **Tests:** `again_until` set: every order since then is worked once more, one email each · 12,000 orders changed in an hour: all worked after three runs, each once · off for 3 days: caught up from its place · the run dies in the middle of page 7: the next begins at page 7 · two part refunds of one order while the webhook was down: **one** row with the last total, one notice · one refund heard and one lost: two rows · every refund arrived: C51 adds nothing · 6,000 orders written within ten minutes: the second run goes on after the first · an order written while the page is read isn't skipped.


### 5.3 After the review, on BuildBase

### C52 Repairing a parcel

Phase 1 · no setting: new routes · SS-09 part 5, FL-12

**Missing.** A seller can create a shipment, set its status and get its label (S/routes/v1/public/workspaces/sales/index.ts:366 to :387), nothing else. A typed number can't be mended, "Mark sent" by mistake can't be taken back (`in_transit` never moves to `cancelled`), and a parcel that came back is the end (`returned` has no move; os/packages/shared/src/utils/commerce/shipping.ts:978 to :993).

| Call | Who | Body | Does | Answer |
|---|---|---|---|---|
| `PATCH WS/sales/{id}/shipments/{shipmentId}` **key** | `selling:respond` (phase 1: `selling:manage`) | `{ carrier?, trackingNumber?, trackingUrl?, tellBuyer?: boolean }` | parcels by hand only, not one with a bought label. Writes the new values and `trackingChangedAt`. `tellBuyer`: B-06 again with "New tracking" | `{ order, shipment }` |
| `POST WS/sales/{id}/shipments/{shipmentId}/undo-sent` **key** | same | `{}` | within 24 hours of marking sent, parcels by hand, no carrier's scan yet: `in_transit` or `out_for_delivery` → `cancelled`, `undoneAt`, `undoneBy`; its units are to be sent again. A new system move, not in `MOVES`, so no other path can do it | same |
| `POST WS/sales/{id}/shipments` **key**, exists | same | gains `resend?: { of: shipmentId, requestId? }` | "Send it again", for a parcel that reads `returned` or `failure`, or as the yes to a request (C10 `redeliver`): a second parcel outside the units still to send. The order isn't charged. B-06 | same |

- **Order of writes**, all under the order's shipping lease (`claimShipLease`, SM/shipments.service.ts): 1 the order and parcel read again · 2 the parcel's row, filter on its status · 3 the order: which units are still to send; for `undo-sent` also `shippedAt` empty when no other parcel is on its way, and those lines back from `in_progress` to `due` · 4 `shipment.updated`, and `shipment.sent` for a new parcel · 5 audit `shipment.tracking_changed`, `shipment.undone` or `shipment.sent_again`. Stopped after 2: the daily shipping job works out 3 again from the parcels.
- **Errors:** 404 · 409 `PARCEL_CHANGE_REFUSED`, `why: 'label' | 'too_late' | 'scanned' | 'delivered' | 'not_back' | 'refunded' | 'disputed'` · 422 a bad address or number.
- **"On its way", once a parcel.** Today `order.shipped` goes once an order (the write asks for `shippedAt: null`, SM/shipments.service.ts:1189 to :1213), so parcel 2 of 2, and one sent after `undo-sent` or by "Send it again", tells the buyer nothing. New event **`shipment.sent`** `{ order, shipment, first: boolean }`, inside BuildBase only, claimed by `sentAt` on the parcel when it is first on its way. **B-06 hangs on it.** `order.shipped` stays as it is, for everybody who listens.
- **Emails:** `undo-sent` always sends B-06 in its form "It hasn't gone yet", once, because the buyer has been told it was on its way. **Limits:** 10 repairs a day per order.
- **Files:** os: shipments.service.ts, shipping-schemas.ts, sales/index.ts, shipping.ts. sdk: `SalesApi.updateShipment`, `.undoSent`, `createShipment`. app: SS-09, SS-01 `came_back`.
- **Tests:** undo after 23 hours, after 25 · a carrier scan came: refused · undo and the buyer's "cancel, it's late" at once: units to send, then refunded, never both sent and refunded · an order in two parcels: two B-06 · taken back, then really sent: "It hasn't gone yet", then "On its way" · sent again: the first parcel's numbers stay in the history · another seller's parcel 404.

### C53 A to-do that can't be done

Phase 1 · no setting: new routes · SS-01, SS-09 parts 1 and 7, S-08

**Missing.** A refund to a closed card fails for good, and an early warning of the card network has "Refund" as its only button. Both rows would stay red for ever, and a red number nobody can clear teaches people to ignore the list.

| Call | Who | Body | Writes | Answer |
|---|---|---|---|---|
| `POST WS/sales/{id}/refunds/{refundId}/settled-outside` **key** | `selling:manage`, a person (A) | `{ note?: string (200) }` | on a refund that reads `failed` and has no later one: `settledOutside: { by, at, note }`. The amount still counts as **not** refunded in every total, the tax too: BuildBase never saw it | sale |
| `POST WS/sales/{id}/settled-outside` **key** | same | `{ lineKeys?: string[], amount: integer, note?: string (200) }` | for a sale no refund can be made on, so no row reads `failed`: allowed when the seller is terminal at Stripe (`rejected`, `disconnected`, `unsupported`), or Stripe refused the payment as too old, or the last refund failed. A row in the order's own `settledOutside` (31-data 4.6). `amount` at most what is still left of those lines (all when none are named) | sale, with the row's `id` |
| `DELETE` either, the second with `/{settledId}` **key** | same | | takes it back, for 30 days | sale |
| `POST WS/sales/{id}/fraud-warning/leave` **key** | `selling:manage`, a person | `{}` | `fraudWarningLeftAt`, `fraudWarningLeftBy` on the order (31-data 4.6), beside today's `risk.fraudWarning` (S/model/marketplace/orders.model.ts:314). A dispute that comes later shows as always | sale |

The buyer's order page then says what 50 has for it ("Not true? {Write to {seller}}") and the request that owed it (C10) becomes `resolved`, `settled`; the buyer can open a new one. `windDown.refunds` counts it as done (C2).
- **Order of writes:** the order's row, filter on the refund's or warning's state · the request that owed it · audit · B-09.
- **Errors:** 409 `ORDER_STATE_CONFLICT` when the refund isn't failed, the warning is gone, or a refund can still be made (`why: 'can_refund'`); 422 more than is left. **Events:** inside BuildBase only, `order.settled_outside` `{ orderId, refundId: string \| null, settledId: string \| null, amount }`, made by either route; it never leaves as a webhook. **Emails:** B-09 in its form "paid another way" to the buyer, once for each such row, on that event: also when no refund ever failed. **Audit:** `refund.settled_outside`, `fraud_warning.left`.
- **Files:** os: refunds.service.ts, fraud.service.ts, sales/index.ts, orders view. sdk: `SalesApi`. app: SS-09.
- **Tests:** the row and the badge go, the totals don't change · pressed on a refund that works: 409 · a disconnected seller settles an order this way: its line no longer counts and the site can close (C2) · an active seller on a fresh payment: 409 `can_refund` · an agent 403 · taken back, the row is there again.

### C54 Who sold it

Phase 1, **Release 1**, before new sellers start; the ask of today's sellers with the new terms · setting `sellerAtSale` · M76

**Missing.** "Sold by {seller}" is the shown name of a site. The legal name stands only in the invoice details, optional, and the invoice takes the seller's details of the day of its first download (SM/invoices.service.ts:134 to :160), so one fetched after a move or a handover names the wrong party. What was true at the sale can't be worked out later.

**Asked:** `POST WS/selling` and `PUT WS/selling/contact` take `legalName: string (2 to 200)`, `business: boolean`, `address: string (300)`. Needed with the setting on: the legal or business name always; the address when a type that ships is sold (`addressForGoods`), else optional. Missing: 422 `SELLER_DETAILS_NEEDED` `{ fields }`, at the start of selling and when an item that ships is published. Existing sellers: "To do" `details_due`, and a new item that ships waits; what's on sale goes on. 

**The SDK's form.** `POST WS/selling` is made by the SDK's own form, which knows only country, shown name and email (sdk/src/components/selling/StartSelling.tsx:114), so with the setting on every new seller would get the 422 in a form without the field. So `SellerHome` and `StartSelling` take a new prop `sellerDetails?: { legalName: string; business: boolean; address?: string }` and send the three with the start. Levuche asks for them **before** the payments step, in its own form (SS-02 step 4), keeps them in `sites.legal.contact` and hands them on; an app that hands on nothing gets the three fields drawn in the SDK's form when `needsSellerDetails: true` stands in its public selling info. **Order:** BuildBase, the SDK, the app with that SDK, and only then the setting.

**`PUT WS/selling/contact` in Release 1** takes these three alone. An email in the body: 422 `CONTACT_EMAIL_LATER`, until C27's codes confirm one; today's contact stays as it is.

They fill the seller's `invoiceIssuer` (P/utils/commerce/invoices.ts:42) in the same write when that is empty, so nobody types twice; Levuche keeps what was typed in `sites.legal.contact` (`legalName`, `business`), so step 5 of SS-02 is filled in before a seller exists; details saved there later win for the invoice's own lines (tax id).

**Kept:** `sellerAtSale: { displayName, legalName, address, country, region, email, taxId }` on the order, written once in `markPaid` (free claims too) from the seller's row as it is then, filter that it is empty. Never changed by a correction, a handover, a close or the seller's deleted account.

**Shown:** the receipt, the invoice and the order page: "Sold by {displayName} ({legalName})", with the address when it is kept. SS-02 and SS-15 say beside the field who will read it. The buy page doesn't name them. An order from before: `sellerAtSale: null`, and the page says the shown name alone; nothing is filled in afterwards.
- **Events, emails:** none of its own. **Audit:** `seller.details_changed`, without the values.
- **Files:** os: sellers.model.ts, sellers.service.ts:404, orders.service.ts:2185, invoices.service.ts, selling/index.ts. sdk: `SellerHome`, `StartSelling` (`sellerDetails`), `SellingApi.start`, `.contact`; the public info's `needsSellerDetails`. app: SS-02, SS-15, `LIB/seller-contact.ts`, B-01's fields.
- **Errors:** 422 `SELLER_DETAILS_NEEDED` `{ fields }`, `CONTACT_EMAIL_LATER`. **Order of writes:** the seller's row; at a sale `sellerAtSale` in `markPaid`'s own update.
- **Tests:** setting on, a new creator on our setup screen: starts, the row holds the name · setting on, another app's form without the prop: draws the fields · an email in the contact call: 422, nothing written · name changed after the sale: receipt and invoice say the old one · a handover: old invoice, old seller · goods without an address: 422, a download goes · the order page of a guest shows it · setting off: nothing asked, nothing written.

### C55 The seller missed the call

Phase 3 · no setting: a new word and a new route · FL-13, FL-09, SB-05, B-35

**Marked** by the attendance call, which takes one more word, `seller_missed` (today `attended`, `no_show`; P/utils/commerce/bookings.ts:123): `missed: { at, chooseBy, answer: null }` on the booking, `chooseBy` = 14 days after this press (`missed.at`), not after the call, or a press on day 12 would leave two days; `booking.updated` sends B-35. `seller_no_show` can be asked at once.

| Call | Body | Does |
|---|---|---|
| `GET …/booking`, exists | | gains `missed: { chooseBy, answer, slots: boolean }` |
| `POST GUEST\|ME/orders/{id}/booking/missed/answer` **key** | `{ do: 'move', slotStart }` | a new time for the same booking, taken as `rescheduleBooking` takes one, but allowed though the old time is over (`afterMiss`), without counting as a move of the buyer. `missed.answer: 'move'`, the attendance is cleared. B-33 or B-32, S-03b |
| same | `{ do: 'refund' }` | what is left of the line goes back in full through `refundOrder`, fixed id `missed-<bookingId>`, `saidBy: 'call_missed'`. **No answer of the seller is needed:** they said themselves that they missed it. The buyer's press moves the money, not a clock. When it settled: B-02 (B-03 when less was left), form `byMissedCall`, and S-07 the same. The booking stays as it is, over and missed: no cancel, no B-34 (C7) |

- **No answer.** 3 days before `chooseBy`: B-35b. At `chooseBy`: a refund request opens by itself, reason `seller_no_show`, `mustRefund`, `openedVia: 'system'` (C10): S-10, 7 days, "To do" says "Refund {buyer}: you missed their call". The clock moves no money, but the claim never dies of silence.
- **Order of writes:** 1 `missed.answer`, filter `answer: null` · 2 the move or the refund · 3 event. Stopped after 1, or the refund refused: the hourly pass runs 2 again under the same id; S-08.
- **Errors:** 409 `MISSED_ANSWER_REFUSED`, `why: 'answered' | 'over' | 'refunded'`; 409 `SLOT_UNAVAILABLE`. The call has no free times left: `slots: false` and only the refund is offered.
- **Files:** os: bookings.model.ts, bookings.service.ts:1788, bookings.ts, guest and me routes, requests.service.ts. app: `/order/missed` (C42), SS-11.
- **Tests:** both presses at once, one wins · refund pressed on an empty balance: owed, sent after money is added · no answer for 14 days: a request, S-10 · a closing site: refund only.

### C56 A fan's tax details, and money that isn't ours

Phase 2 · setting `payeeDetails` · M77, M78 · SB-34, FL-15, FL-16

**What this adds.** A fan's country, name and tax form are asked before their first payout.

| Call | Who | Body | Answer |
|---|---|---|---|
| `GET ME/affiliates/tax-details` | the person | | `{ country, region, legalName, isBusiness, taxForm: { kind, state, at }, needs: string[] }` |
| `PUT` same **key** | recent sign-in | `{ country: 'US', region?, legalName: string (2 to 200), isBusiness: boolean }` | same. Also taken by the `PUT` of C14, so SB-34 is one form |
| `POST ME/affiliates/tax-details/form` **key** | recent sign-in | `{}` | `{ url }`: the form provider's own page. Only when `taxForm` isn't `off`; 503 until a provider is chosen (O3 b) |
| `GET SRV/affiliates/owed` | staff | `date?` | `{ docs: [{ programId, currency, held, ready, review, noAddress }], totals: [{ currency, amount }] }` |
| `GET SRV/affiliates/paid?year=` | staff | | CSV: per person and per program what was paid in the year, country, legal name, which form is on file; never an address of PayPal, never a tax number |

- **Kept** on the payee (31-data 4.11). `taxForm.kind`: `none`, `w9`, `w8ben`, `w8bene`; `state`: `missing`, `asked`, `on_file`, `expired`; `ref` is the provider's own reference. **The number of a tax form is never in our tables, an answer, a log or an email.**
- **Payout job:** a person without country or legal name isn't paid: `why: 'country'`. With the setting `taxForm: 'needed'` and a form that isn't `on_file`: `why: 'tax_form'`. The three blocked countries (M61) and any PayPal doesn't pay to: `problem: 'country_not_paid'`, said on SB-34 before they save. `taxForm` starts `off`; country and name are asked anyway.
- **Fans' money kept apart.** BuildBase's own daily job (section 7), because it holds PayPal's keys and Levuche doesn't: the sum of held, ready, on review and without an address, per currency, against the balance of the PayPal account used for nothing else (40-infra 7.2). INFERRED that PayPal tells our kind of app its balance; if the sandbox says no, the owner types sum and day in the console (`fansMoney`, 31-data 4.18), and one older than 8 days counts as short. Short: L-09 to the owner, once a day; no payout run starts while the balance is below what that run would send. `SRV/affiliates/owed` answers the same sums for the monthly list with the books (40-infra 7.2, row 8).
- **Nobody claims it.** `lastActiveAt` on the payee, set at a sign-in, a click counted for them or a confirmed address. Once a year staff get the list of sums with nothing for 12 months. Nothing is taken by itself.
- **Errors:** 422 `COUNTRY_NEEDED`, or a country not in the list; 403 `reauth_required`. **Order of writes:** the payee's row, one update with `rev` in the filter, then the audit row. **Events:** none to an endpoint. **Audit:** `payee.details_changed`, without the values. **Erasure:** 31-data 8.2; what tax law keeps is said on SB-36.
- **Files:** os: payees model and service (C14), me/affiliates.ts, new S/routes/v1/server/commerce-affiliate-books.ts, the payout queue. sdk: `AffiliatesApi.taxDetails`. app: C41.
- **Tests:** a fan without a country: money ready, not sent, `why: 'country'` · saved: paid next run · the year's sum of two programs · the balance short by a dollar: no run, one L-09 · the answers searched as text: no nine digits.

### C59 The mark of a creator's agent

Phase 1, **Release 1** · the mark: no setting, nobody can notice it; the refusals: setting `personOnlyMoney` · M75, M21, M26

**What this adds.** A session made for an agent that a creator approved carries a mark (`agentClient`), beside the marks a company's agent and the console's agents already have.

1. `SessionService.createSession` there, and every other place that makes a session for an OAuth client (token exchange, refresh), gets `agentClient: true` when `authSetting.clientKind === CLIENT_KIND.AGENT` (S/model/auth/settings.model.ts:227). Kept in the short store and its Mongo mirror; a refreshed session keeps it.
2. The gate puts it beside today's word, not in it: `...(session.agentClient ? { agentClient: true } : {})`. `agent` already makes a company's settings refuse (`agentSessionWrite`, S/middleWares/agentSession.ts:19), and agents of every other app would meet that from one day to the next.
3. `workspaceGuard.requirePerson()` on every line marked A in 9.2: with **`personOnlyMoney`** on, 403 `AGENT_NOT_ALLOWED` when `agent` or `agentClient` is set. It is a setting, because BuildBase serves other apps (M26). New routes of this document (C2, C3, C10, C53) refuse an agent whatever the setting says: nobody uses them yet.
4. Sessions of such clients made before the release are ended once, **for one organization**: script `end-agent-sessions` with `--tenant` (31-data 5.1), dev, then live.
5. Our side keeps its own check, `LIB/person-only.ts`, before any call: two locks, not one.

- **Errors:** 403 `AGENT_NOT_ALLOWED`. **Routes:** none new. **Order:** the release, setting off · point 4 on dev, the setting on dev, the tests · the same live.
- **Files:** os: utils.ts, session.service.ts, session types, public/index.ts, workspaceGuard.ts, owner-policies.ts, new S/migrations/end-agent-sessions.ts. sdk: `agentClient` in `GET /session`. app: person-only.ts.
- **Tests:** an agent connected on dev through `/mcp`: refund 403, a draft saved 200 · the person's own browser at the same moment: 200 · refreshed after an hour: still marked · the setting off: nothing changes, for another organization's agents either · a company's agent and the console's: as before.

### C60 The rest of a deposit

Phase 1 · setting `depositAfterDelivery` · M58 · SS-09, SS-10, SB-05, FL-14

**What this adds.** The rest of a deposit is charged only once the work was delivered, and the buyer is told the last day to pay and what happens then.

| Step | Rule |
|---|---|
| **Charge** `POST WS/sales/{id}/parts/{index}/charge` **key**, exists | with the setting on, kind `deposit`, actor `seller` or `app_server`: the part's line must read `fulfilled`, else 409 `NOT_READY` |
| **Deliver and charge** `POST WS/sales/{id}/lines/{lineKey}/fulfil` **key**, exists | gains `chargeRest?: true`: first the delivery is written, then the part is charged. A refused card doesn't undo the delivery. The answer has `part: { status }` |
| **The card is refused** | `graceUntil` = 7 days (`PART_GRACE_DAYS`, exists). S-04e, B-45 and the order page name the day, and what happens then: "Pay by {graceUntil}. After that your files from this order no longer open." 2 days before: B-45b |
| **The day passes, delivered** | as today: the rest is never charged, access taken back, the state on the order page is "This order wasn't paid in full". **The deposit stays with the seller** |
| **The day passes, nothing delivered** (a milestone, staff's charge, an order from before the setting) | the deposit goes back: `refundOrder` with the paid part's `paymentId`, fixed id `deposit-back-<orderId>`, `saidBy: 'rest_unpaid'`. B-02 |
| **The seller never delivers** | the buyer's way is C10 (`not_received` for late work). A close doesn't refund it by itself: it keeps the site open (C2 `to_deliver`) until the seller delivers or turns it down. Nobody left on the site, or a close by staff: refunded 90 days after it was paid (C2, "Nobody left to deliver") |

- **Order of writes at the end of the grace:** 1 the parts `canceled` (`lapse`) · 2 the refund, or access taken back · 3 `order.part_failed` with `lapsed: true`. Stopped after 1: the hourly pass finds the canceled part with no refund and no revoked access and goes on.
- **Errors:** 409 `NOT_READY`; 502 when the card is refused on the charge alone. **Emails:** B-45, B-45b, S-04e (Levuche), B-02 when the deposit goes back. **Audit:** as every refund and charge today.
- **Files:** os: parts.ts, parts.service.ts:806 to :880, orders.service.ts (fulfil), sales/index.ts. sdk's copy of `partChargeProblem`. app: LIB/service-work.ts:166 (`chargeRest` refuses before `delivered_at` too), SS-09, SS-10, service-night.ts for B-45b.
- **Tests:** charge before delivery: 409, the buyer's card untouched · deliver with charge, card refused: delivered, 7 days · paid on day 6: all as if nothing was · day 7 passed: files closed, deposit kept, the page says why · an undelivered one: the deposit back once though the pass ran twice · setting off: as today.

### C61 Large sellers of goods

**Built only when goods are about to be sold in production** (M96) · setting `largeSellerCheck` · O2, O10

US law asks platforms to know sellers of new goods from 200 sales and $5,000 in 12 months on (INFORM Consumers Act). Nothing has to be counted before that: orders keep place, lines and date, so the first count is one query over the last 12 months.

- **The hourly pass**, per seller with a paid order that ships to the US in the last hour: sales and gross of such orders over the last 12 months, kept on the seller: `inform: { sales, gross, currency, countedAt, state, askedAt, certifiedAt }` (31-data 4.5). `state`: `none`, `near` (from 150 sales **and** $4,000: L-08 to `supportEmail`, once), `asked`, `certified`. Refunded orders count less.
- **Read:** in SellerServerView (C24) as `inform`, and `GET SRV/sellers?inform=near|asked`, for `/staff/sellers`. `POST SRV/sellers/{id}/inform` **key** `{ state: 'asked' | 'certified', staffRef, note }`, staff; audit `seller.inform_changed`.
- **Errors:** 404; 422 no `staffRef`. **Order of writes:** the counts, then L-08 claimed by its key (50), so a count made twice mails once. **Files:** os: new SM/large-sellers.service.ts, sellers.model.ts, commerce-staff.ts.
- Nothing is stopped by itself. The details stand with Stripe. What sellers must send, and what buyers see from $20,000 a year, is built later.
- A buyer can report a product: SB-14 has the reason "Suspicious product".
- **Tests:** 149 and 150 sales · 200 sales of $10: `none` until the gross is there · a refund takes one off · goods to Canada don't count.

### 5.4 After the review, on Levuche

### C57 Fans and new terms

Phase 2 · M80 · SB-20, SB-33, FL-27, F-16

**Missing.** A fan who joined before can't agree to changed terms anywhere, though they are paused for it after 30 days, and are then told the seller did it. Who agreed is Levuche's (`fan_agreements`); the buyer Worker has no database.

| Entry `FanTerms` on the sites Worker, binding `FAN_TERMS` | Answer |
|---|---|
| `due(session: string)` | `{ ok: true, due: [ { version, hash, startsOn, agreeBy, programs: [ { affiliateId, programName, sellerId } ] } ] } \| { ok: false, why: 'signed_out' \| 'busy' }`. One row a version: one press covers every program under it |
| `agree(session: string, version: string, hash: string)` | `{ ok: true, agreed: n, resumed: n } \| { ok: false, why: 'changed' \| 'signed_out' \| 'busy' }` |

- It asks `GET ME/affiliates` with the session itself, all pages, so nobody agrees for someone else. The app's server action `agreeFanTerms` on SB-20 calls the same function with the app's own session.
- **Order of writes in `agree`:** 1 version and hash are the ones in force, else `changed` and the page shows the new text · 2 one `fan_agreements` row for each program under them, `INSERT OR IGNORE`, the text already in the archive (C45) · 3 `POST SRV/affiliates/terms` with `do: 'resume'` for all of them; a row its seller paused stays paused. Stopped after 2: the agreement stands, C51 resumes within the hour.
- **BuildBase's part:** new `POST SRV/affiliates/terms` **key** `{ affiliateIds: string[≤100], do: 'pause' | 'resume' }` → `{ changed: n }`, grant **update** of `marketplace_affiliate_programs`. `pause` touches only `active` rows and writes `pausedFor: 'terms'`; `resume` only rows that say so, and clears it. Today's `approve`, `pause` and `resume` ask for **create** of the same (S/routes/v1/server/commerce-affiliates.ts: a POST is a create), so the public sites Worker's key gets update alone and can neither approve a fan nor lift a seller's pause (40-infra 6.3). A seller can't resume a row paused for terms, 409 `AFFILIATE_REFUSED`. F-05 and F-05b read `pausedFor`; `GET SRV/affiliates` answers it.
- **Errors:** `changed`, `signed_out`, `busy` as above; 403 for a key without the grant. **Limits:** 10 presses a minute per person (`CHANGE_LIMITER`). **Audit:** the consent rows; the pauses as every change of status.
- **Files:** `SW/fan-terms.ts`, `LIB/fan-terms.ts` (shared), join page, `BW/pages/terms.tsx`; os: affiliates.service.ts:1930, commerce-affiliates.ts.
- **Tests:** the sites key on `/approve`, `/pause`, `/resume`: 403 · five programs, one press, five rows, three resumed, one paused by its seller stays · pressed twice: the same · the text changed in between: nothing written · another person's session: their own programs only.

### C58 Signed out everywhere means the stores too

Phase 2; new links to all orders: C12 `replace-all`, phase 3 · SB-35, SB-38, FL-20

**Missing.** "Sign out everywhere" ends BuildBase's sessions only. The sign-in at a seller's address is a sealed cookie good for 30 days with the email inside, which only the browser that holds it can end (LIB/buyer-access.ts:19). Someone who had an hour in the inbox keeps reading "Your purchases" at each seller.

`StoreSessions.endAll(session: string)` → `{ ok: true } | { ok: false, why: 'signed_out' | 'busy' }`: asks `GET /public/profile` itself, and for each proven address writes one row of kind `all` in `buyer_access`: the keyed hash of the address **without a site**, and `at` (31-data 4.21); an older one is overwritten. No address is kept.

The store cookie seals `iat`, the time it was made, from this release on. `/account` and `/order` with a store sign-in look up the row by the same hash, one read by key, kept 60 seconds: `iat` missing or before `at` → the cookie is cleared, SB-08. Sign-in links asked for before `at` don't open either.
**The second way in, for a moment with no session.** Three doors end a person's sessions when nobody holds one: C16's `undo` and C14's `stop` are pressed signed out, and a deletion's day is a job. BuildBase can't write the stores' rows, because only the sites Worker has the secret they are hashed with. So:

1. BuildBase writes one row in `auths_session_ends` (31-data 4.21), addresses sealed, kept 48 hours, in the step that ends the sessions and **before** any address is taken off.
2. New `GET SRV/session-ends?after=` → `{ docs: [{ id, addresses: string[], at }], next }`, oldest first, 100 at a time. Grant: `marketplace_session_ends` read, on the public sites Worker's key alone; the first server route that answers a person's addresses, so it answers nothing else, is `no-store` and stands in the list of paths no log keeps.
3. The sites Worker's five minute cron reads it from its place in `job_state`, row `session_ends`, and writes the same `all` rows, `at` from the answer. It logs a count.

The pages say "within a few minutes" there. Phase 2 for `stop` and the deletion, 4 for `undo`.
- **Order on the press** (C41): 1 `endAll` · 2 `POST /public/logout { all: true }` · 3 the cookie. 1 fails: nothing else is done and the page says so. 2 fails: 1 stays, Try again. Also called at the press that asks for a deletion (C21).
- **What stays open** is each order's own link; the page says it and, from phase 3, offers new ones for all.
- **Errors:** `signed_out`, `busy`. **Limits:** `CHANGE_LIMITER`. **Files:** `SW/store-sessions.ts`, LIB/buyer-access.ts, migration 0098; os: session model beside `auths_sessions`, new S/routes/v1/server/session-ends.ts, account-deletion, payees and email services. **Tests:** two browsers at two stores, one press: both signed out within a minute · someone who signs in afterwards stays in · D1 down: nothing is ended and nobody is told it was · another person's store sign-in goes on · **"This wasn't me" from an old email, signed out everywhere**: the thief's tab at two stores is signed out within ten minutes · the day of a deletion: the same · the answer read twice: the same rows · a key without the grant: 403.

### C62 Who is signed in, for levuche.com

Phase 2 · M73 · with the dashboard's host-only cookie, 40-infra 2.1

Today levuche.com reads the same cookie as the dashboard, which is why it is set for the whole domain. Before the cookie becomes `__Host-` on app.levuche.com alone, the website asks:

`GET https://app.levuche.com/api/who` → `{ signedIn: false } | { signedIn: true, name: string | null, picture: string | null, userId: string }`

- **Never** the session id, an email, a role or a site. `userId` is for the help chat, as today (website/src/lib/crisp.ts:63).
- Called by the browser with credentials: the two are the same site, so a `SameSite=Lax` cookie goes along. CORS: `Access-Control-Allow-Origin` is exactly levuche.com's own address of that environment, `Allow-Credentials: true`, no list, no `*`; any other `Origin`, or none: 403. GET only, `no-store`, 60 a minute a visitor by a limiter of its own. **Not below `/api/auth/`**: levuche.com's one rate rule holds everything there to 10 requests in 10 seconds an address (40-infra 2.3), and every page of levuche.com asks this, so an office reading the website would use up its people's sign-ins.
- What the website does with a session today (buying an add-on, website/src/components/buy-add-on.tsx; signing out, website/src/lib/buildbase.ts:27) moves to a page of the app: the button is a link to app.levuche.com and comes back. The website keeps no session.
- **Errors:** 403 another origin or none; 429; BuildBase out: `{ signedIn: false }` with 503, and the website shows "Sign in". It writes nothing.
- **Order:** 1 this route and the website that uses it when the old cookie is missing · 2 the app sets both cookies for 30 days and reads the new one first · 3 the old one is cleared on each visit and no longer read. In step 2 the old cookie is not renewed, so nobody has one 30 days later. Undo in step 2: read the old one.
- **Files:** app/src/app/api/who/route.ts, app/src/lib/session-cookie.ts; website: auth-buttons.tsx, chat, buy-add-on.tsx, buildbase.ts. **Tests:** from levuche.com signed in and out · from another origin 403 · the answer as text holds no session id · a request to `status` or any other name below levuche.com carries no session: for a new sign-in in a clean browser right after step 2, for everybody only once step 3 is out.


### C63 The order door on levuche.com

**Phase 0** (M91) · changes the addresses of M2, M3, M65 · website repository · no switch of ours: BuildBase's setting is the switch

**Missing.** Every receipt for ever names `levuche.page`, the domain on which strangers publish pages. One page that steals passwords can get the whole domain marked as dangerous, and then every order link shows a red warning; the domain could also lapse. A printed address can't be changed later.

**What is printed:** `https://levuche.com/order?order=<id>&token=<key>`, and for the pages behind it `https://levuche.com/order/late?…`, `/missed`, `/email`, `/undo-withdraw` and so on, as C42 lists them. The door answers 302 to the same path on the page that stands today, and nothing else: no page, no script, no cookie, no line in a log that holds the key. If `levuche.page` is ever marked, one variable changes and every receipt opens again within minutes, on a host of ours that shows no creator's page (`ORDER_HOST`, C42; the steps: 40-infra 12.10).

| | |
|---|---|
| Request | `GET` or `HEAD` `/order`, `/order/<one word of a to z and dashes>` |
| Passed on | `order`, `token`, `gift`, `do`, `promised`, `request`, `confirm`, `stop`, `kind`, `to`, each 1 to 200 of `A-Z a-z 0-9 _ . : -`. Anything else in the address is dropped, so nobody can tell it where to go. What follows a `#` is kept by the browser itself |
| Answer | 302 with `Location`, empty body, `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow`, HSTS |
| No order in it | 302 all the same: the page there says "Open the newest email about your order" |
| Another method | 405 with `Allow: GET, HEAD`. No form ever posts here (C42: a press ends where it began) |
| Where it leads | the variable `ORDER_PAGE` of the website Worker: production `https://levuche.page/order`, dev `https://sites-dev.levuche.com/order`. Missing or not a plain https address ending in `/order`: `https://levuche.page/order` |

**The code**, tried here with Node 22, the addresses that must fail included:

```ts
// website/src/lib/order-door.ts
/**
 * The order door: levuche.com/order, the address printed in every receipt.
 * It draws nothing. It sends the buyer on to where the order page stands
 * today (worker.ts calls it before anything else but https).
 *
 * Why it is here: strangers publish on levuche.page, so that domain can be
 * flagged as dangerous one day. Then ORDER_PAGE changes and every receipt
 * ever sent still opens. The order's key is in the query: it is never logged,
 * and never sent to another host than ORDER_PAGE's.
 * Pure, so it can be tested without a Worker.
 */

/** Where the order page stands when ORDER_PAGE is missing or wrong. */
const DEFAULT_PAGE = 'https://levuche.page/order';

/** /order, and one word behind it (/order/late), as emails link them. */
const DOOR = /^\/order(\/[a-z-]{1,30})?\/?$/;

/** What is passed on. Anything else in the address is dropped. */
const PARAMS = [
  'order', 'token', 'gift', 'do', 'promised', 'request', 'confirm', 'stop',
  'kind', 'to',
];
/** Ids and tokens have no fixed shape, only these letters and this length. */
const VALUE = /^[A-Za-z0-9_.:-]{1,200}$/;

const HEADERS = {
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
  'x-robots-tag': 'noindex, nofollow',
  'strict-transport-security': 'max-age=63072000; includeSubDomains',
};

/** ORDER_PAGE when it is a plain https address ending in /order. */
export function orderPage(setting: unknown): string {
  if (typeof setting !== 'string') return DEFAULT_PAGE;
  try {
    const url = new URL(setting);
    const plain =
      !url.search && !url.hash && !url.username && !url.password && !url.port;
    if (url.protocol === 'https:' && plain && url.pathname.endsWith('/order'))
      return `${url.origin}${url.pathname}`;
  } catch {
    // Not an address: the page we know.
  }
  return DEFAULT_PAGE;
}

/** The answer for an address of the door, or null to go on. */
export function orderDoor(request: Request, setting?: unknown): Response | null {
  const url = new URL(request.url);
  const found = DOOR.exec(url.pathname);
  if (!found) return null;
  if (request.method !== 'GET' && request.method !== 'HEAD')
    return new Response(null, {
      status: 405,
      headers: { ...HEADERS, allow: 'GET, HEAD' },
    });
  const to = new URL(`${orderPage(setting)}${found[1] ?? ''}`);
  for (const name of PARAMS) {
    const value = url.searchParams.get(name);
    if (value && VALUE.test(value)) to.searchParams.set(name, value);
  }
  return new Response(null, {
    status: 302,
    headers: { ...HEADERS, location: to.href },
  });
}
```

```ts
// website/worker.ts, in fetch(), after httpsRedirect and before lowercaseRedirect
const toOrder = orderDoor(request, (env as { ORDER_PAGE?: string }).ORDER_PAGE);
if (toOrder) return toOrder;
```

It stands before the page cache and before Next.js, so a fault in a page of the website doesn't stop it. A Worker that doesn't start does: that is why the deploy's own check asks for it (40-infra 8.3) and Better Stack watches it (10.3).

**The key and the logs.** levuche.com's Worker keeps Cloudflare's own invocation logs today (website/wrangler.jsonc, `"observability": { "enabled": true }`), and those hold the whole address of every request. So `redact_query_string: true` and `invocation_logs: false` go out **in the same pull request** (40-infra 10.1), before BuildBase's setting is changed. The door logs nothing itself.

**BuildBase.** One setting names the page for every receipt, gift, booking and shipment mail: `terms.orderPageUrl` (`URL_FIELDS`, SM/settings.service.ts:538; saved with the settings' `PATCH`, S/routes/marketplace/index.ts:459). It becomes `https://levuche.com/order`, on dev `https://dev.levuche.com/order`. **Four** places build an order's link by hand today, each with `new URL(page)`, the order's id and `orderToken`: system-event-emitter.service.ts:3375 and :3435, shipments.service.ts:249, bookings.service.ts:1867 on. They become one function, `orderUrlFor(order, { path?, params? })`, with C23: `path` is one word (`late`), added behind the setting's own path. Nothing else changes for other apps.

**A gift's link is not one of them.** `giftLink` (gifts.service.ts:299 to :318) stays a function of its own: it sets `gift` and `giftToken(…)`, belongs to another person, and never holds `order` or the order's token, or whoever got a gift could read, cancel and refund the giver's order. It reads the same setting, so its link goes through the door too, which is why `gift` is passed on. Levuche sells no gifts yet and its order page doesn't read `gift` (app/src/lib/selling/order.ts:31): until it does, such a link shows "Open the newest email about your order".

**Levuche.** Every mail of ours takes the address from C23's `url`, never from a constant. `ORDER_URL` in the wrangler files of sites, app and buyer names the door. `levuche.page/order` and `<handle>.levuche.page/order` go on answering for links sent before, and are what a buyer sees in the address bar.

- **Order of work:** 1 the website's release with door, logs and check · 2 a made-up order through the door in both environments · 3 BuildBase's setting on dev, one receipt of each kind opened · 4 production. **Undo:** the setting back; the door stays for ever once one receipt named it.
- **Errors:** 405, as above; nothing else is answered here. **Limits:** none of its own: it does no work, and the page behind it has them. **Audit, events, emails:** none.
- **Files:** website: `src/lib/order-door.ts`, `order-door.test.ts`, `worker.ts`, `wrangler.jsonc` (`vars.ORDER_PAGE` at the top and in `env.dev`, observability), `src/lib/agent-discovery.ts` (`robotsText`, which makes robots.txt: `Disallow: /order`), docs/DEPLOY.md; no page of the website may ever be called `order` (a test on `src/app`). os: `SM/order-token.ts`, the four callers.
- **Tests:** a link with order and key: 302 to the same on `ORDER_PAGE`, `no-referrer`, `no-store`, empty body · `/order/late?…&do=wait&next=https://evil.example`: `next` is gone · `/orders`, `/order/a/b`, `/order.html`, `/order//x`: not the door's · `ORDER_PAGE` empty, http, with a user name, with only a password, with a query: the page we know · POST 405 · http first goes to https · capitals `/ORDER` end at the door after the lower-case redirect (a second hop, 308) · a gift mail's link holds `gift`, no `order`, and its token doesn't open the order · in Workers Logs of dev, a minute after opening a link: no `token=` · an old `levuche.page/order` link still opens · a receipt, a booking and a parcel mail on dev each name the door · in a browser: the address bar ends on `levuche.page`, `document.referrer` is empty.

---

## 6. Events

### 6.1 How they travel

- **Envelope:** `{ "id": "evt_…", "event": "order.paid", "timestamp": "…", "orgId": "…", "data": { … } }`. Headers `x-buildbase-event`, `-event-id`, `-timestamp`, `-signature`. The receiver refuses anything older than 5 minutes.
- **Tries:** 5, with waits of 10, 20, 40, 80 seconds, 15 seconds each (S/constants/webhook-limits.ts:260). Then nothing by itself. A delivery can be sent again by hand for 30 days: `POST /api/organizations/webhooks/{id}/deliveries/{deliveryId}/redeliver`.
- **Other bounds** (40-infra 6.4): 240 deliveries a minute for the organization, an endpoint that fails too long is switched off.
- **No order, and repeats are normal.** Same event, same id. An event about a seller's or a request's state is answered by reading how it stands now, never by its own words (C43).
- **So:** an event only says "look". It never carries the only copy of a fact, never an address or a buyer's words, except where today's payload already does. Everything Levuche does on one is also done by C51.
- **Sending:** main write, then `emitSystemEvent`, then the audit row. If BuildBase stops in between, the hourly pass finds a change of the last 3 days without its audit row and sends the event again, then writes the row. The event's id is made from the audit key (`evt_` + the first 32 characters of its SHA-256; for `buyer.erased` the key holds the part, `buyer.erased:<run id>:<part>`), so a repeat has the same id and is taken once. No field says "sent": the trail takes only new rows (31-data 4.8). For the new events below; existing events stay as they are.
- **What the 3-day pass compares**, each through the audit `type` of 31-data 4.8:

| Events | Rows read |
|---|---|
| `seller.closing`, `.reopened`, `.closed` | sellers with `windDown`, by `updatedAt` |
| `seller.bank_changed` | the account's bank ids at Stripe against the last trail row of that type |
| `dispute.updated` | `marketplace_disputes` by `updatedAt`, the last entry of `history` |
| `order.refund_settled`, `.refund_failed`, `order.payment_mismatch`, `order.link_replaced`, `order.buyer_changed` | orders by `refunds.createdAt` and `updatedAt` (`order_updated`), only refunds made after the release (C7). The pass starts only when that index reads `succeeded` (31-data 5.3, 1.2a), or it would read every order each hour |
| `shipment.sent` | `marketplace_shipments` with `sentAt` |
| `buyer.erased` | `marketplace_erasures` without `sentAt` |
| `order_request.*` | `marketplace_requests`, the last entry of `events` |
| `affiliate.payout_destination_changed`, `.share_decided`, `.payout_returned` | `marketplace_payees`, commissions, payouts by `updatedAt` |
| `workspace.owner_changed`, `user.email_*` | their own rows |

  `checkout.flood`, `email.near_limit` and `email.failed` are alerts: a lost one comes again with the next.

### 6.2 Every event of selling

"Lost" says what makes it right again. "Tick" is the phase in which Levuche's endpoint is ticked for it; `no` means never, because nobody listens. Dev first; production after the release that takes it.

**Existing**

| Event | `data` | Sent when | BuildBase itself does | Levuche does | Lost | Tick |
|---|---|---|---|---|---|---|
| `order.created` | `{ order }` | checkout opened | | | nothing | no |
| `order.paid` | `{ order }` | paid, or free | B-01; S-01 or S-02 (C6); customers recount | first order, service work, notice | C51 | now |
| `order.fulfilled` | `{ order }` | a line done | | notice | C51 | now |
| `order.refunded` | `{ order, refund, full, left }`; the last two new (C7) | a refund counts: `pending` or `succeeded`, as today | customers recount | notice, service work stopped; screens say "is being sent" | C51 | now |
| `order.disputed` | `{ order }` | opened, closed | S-23, S-24; requests held, not by an inquiry | "To do" | C51 | now |
| `dispute.evidence_due` | `{ order, dueBy, stage }` | opened; 72 hours before | S-20, S-21 | "To do" | screen reads C3 | 1 |
| `order.fraud_warning` | `{ order }` | card network warns | | "To do", with "Refund now?" | screen reads the order | 1 |
| `order.part_paid`, `order.part_failed` | `{ order, part }` | parts of a deposit | | service work, S-04d, S-04e, B-45 | C51 | 1 |
| `order.shipped`, `shipment.updated` | `{ order, shipment }` | parcel | B-07; B-06 on `shipment.sent` (below) | Inbox | screen live | 3; second no |
| `return.requested`, `return.updated` | `{ return, order, previousStatus? }` | return steps | B-25, B-27; B-23 when the buyer said it's sent; S-16a, S-16b | Inbox | screen live | 3 |
| `message.created` | `{ thread, message }`, the text cut out for the endpoint | message | B-20 or S-15, once until read | Inbox count | screen live | 3 |
| `booking.confirmed`, `.rescheduled`, `.cancelled`, `.updated` | `{ booking, previous?, movedBy?, overbooked?, joinChanged? }` | calls | B-30 to B-35; S-03, b, c, d | Inbox, calendar feed | screen live | 3; last no |
| `booking.requested`, `.accepted`, `.declined`, `.expired` | `{ booking }` | calls that wait for the seller's yes (os/packages/shared/src/constants/system-events.ts:761 on). Not sold on Levuche: a call is booked at once. C2's `to_answer` holds for the day it is; C47 has no kind for it | | | | no |
| `grant.*` | `{ grant }` | access | | | | no |
| `item_subscription.created`, `.renewed`, `.payment_failed`, `.canceled`, `.ended`, `.access_revoked` | `{ subscription }` | memberships | B-80 to B-88 | notices | screen live | 5 |
| `item_subscription.past_due`, `.recovered`, `.resumed`, `.changed`, `.paused`, `.unpaused` | `{ subscription }` | exist; `.payment_failed` and the live screen say enough | | | | no |
| `affiliate.joined` | `{ affiliate, programName }` | a fan asks or joins | F-02, F-02b | sends S-50, S-51 | nightly read of waiting fans | 2 (dev now) |
| `affiliate.approved`, `.status_changed` | same; `{ affiliateId, programId, previousStatus, status, reason }` | | F-03 to F-06, L-03 (C35) | | | no |
| `commission.created`, `.paid`, `.reversed` | `{ commission… }` | | F-07 to F-09 (C35) | | | no |
| `seller.status_changed` | `{ sellerId, previousStatus, status, reason }` | Stripe or a person | S-32 to S-34 | holder, notice | hourly read of the seller when a page is opened | now |
| `payout.created`, `.paid`, `.failed` | `{ payout }`, with new `bankLast4` | bank payout | S-30, S-31 | notice | screen live | paid, failed: now |
| `user.email_changed`, `user.deletion_scheduled`, `user.deletion_cancelled`, `user.new_device_login` | `{ userId… }` | the account | A-07, A-09, A-13, A-03 | `email_changed`: own copies read again | next sign-in | first: 4; others no |
| `workspace.deleted`, `user.deleted` | the row | | | guest clean-up; C43 | C51 | now |

**New**

| Event | `data` | Phase | Sent by | BuildBase itself does | Levuche does | Lost | Tick |
|---|---|---|---|---|---|---|---|
| `seller.closing` | `{ sellerId, workspaceId, reason, closesAfter, reversibleUntil }` | 1 | C1, C2, C18 | stops sales | C43: reads the seller, writes what stands | C51 | 1 |
| `seller.reopened` | `{ sellerId, workspaceId }` | 1 | C2 undo | items back | same | C51 | 1 |
| `seller.closed` | `{ sellerId, workspaceId, reason }` | 1 | the hourly pass | | `closed_at`, sends S-42 | C51 | 1 |
| `dispute.updated` | `{ orderId, disputeId, sellerId, state, answered: boolean }` | 1 | C3 | | "To do" row changes | screen live | 1 |
| `order.refund_settled` | `{ order, refund, full, left }` | 1 | C7 | B-02, B-03; S-07, S-36; request ends; `windDown.refunds` | nothing kept | hourly pass: a refund made after the release that reads `succeeded` without `settledAt` | no |
| `order.refund_failed` | `{ order, refundId, reason, told: boolean }` | 1 | C7 | S-08, B-09; request `trouble`; access given back | "To do" | screen live | 1 |
| `order.payment_mismatch` | `{ orderId, paymentIntent, sellerId }` | 1 | C7 | L-05 | SS-29's list | staff list is live | no |
| `checkout.flood` | `{ sellerId \| null, starts, limit }` | 0 | C38 | an alert to `supportEmail`, one an hour | | | no |
| `seller.bank_changed` | `{ sellerId, bankLast4, at }` | 1 | Stripe's `account.external_account.*` | S-37 | | hourly pass reads the account | no |
| `email.near_limit`, `email.failed` | `{ day, sent, max }`; `{ key, event }` | 1 | C27 | L-02, L-07 | | | no |
| `buyer.erased` | C34 | 1 | erasure | | C34's steps | `GET SRV/erasures` in C51 | 1 |
| `order_request.created` | `{ requestId, orderId, sellerId, kind, reason, answerBy }`, no words | 3 | C10 | S-10, B-10 | Inbox count | screen live | 3 |
| `order_request.updated` | `{ requestId, orderId, sellerId, from, to, outcome }` | 3 | C10 | B-12, B-13, B-15 to B-17, B-19, B-21, B-22; S-19 when staff decide | same | screen live | 3 |
| `order_request.due` | `{ requestId, orderId, sellerId, step: 'day3' \| 'day6' \| 'late' \| 'do' \| 'send_back' }` | 3 | hourly pass | S-11, S-12, S-13 with B-14, S-18; B-29 | "To do" | next hour | 3 |
| `order_request.escalated` | `{ requestId, orderId, sellerId, why: 'buyer' \| 'not_done' \| 'seller_closed' }` | 3 | C10 | L-01, B-18, S-19 | staff list count | staff list is live | 3 |
| `order.link_replaced` | `{ orderId, sellerId, version }` | 1 | C12, C13 | B-55 | nothing kept | | no |
| `order.buyer_changed` | `{ orderId, sellerId }` | 3 | C13 | B-56c, B-56d | | | no |
| `affiliate.payout_destination_changed` | `{ userId, affiliateIds }` | 2 | C14 | F-11b, F-11c | | | no |
| `affiliate.share_decided`, `affiliate.payout_returned` | C35 | 2 | C35 | F-06b with S-52; F-12 | | | no |
| `workspace.owner_changed` | C18 | 4 | C18 | S-71a, S-71b, S-74, F-15 | `seller_ref`, holder, terms asked again | C51 reads the seller | 4 |
| `user.email_added`, `.email_removed` | `{ userId }` | 4 | C16 | A-06, A-08 | app's own address copies read again | next sign-in | 4 |
| `ticket.checked_in`, `event.changed`, `event.cancelled`, `course.lesson_added` | ids | 5 | C31, C33 | B-92, B-93, B-96 | | | no |

**Inside BuildBase only**, never offered to an endpoint, because each belongs to one email: `shipment.sent` `{ order, shipment, first }`, once a parcel (B-06, C52) · `order.settled_outside` (B-09, C53) · `order.late_told`, `order.late_answered` `{ orderId, do, promisedBy }` · `order.links_replaced_all` · `order_request.asked_seller`, `.asked_buyer` · `seller.contact_code` · `order.buyer_change_asked`, `_stopped`, `_late` · `export.buyers_made` · `affiliate.payout_destination_asked`, `_kept` · `affiliate_program.rate_changed`, `.closed` · `user.export_ready` · `workspace.owner_offer` · `item_subscription.price_changing`.

In C6 the ids of one family share the switch 50-messages names (`selling:sale`, `selling:booking`, `selling:request`); the ids here are the final ones, one a template.

Every new name goes into `SYSTEM_EVENTS` with a label, a group and an example body, and into the webhook docs. `user.registered` is unticked on dev (40-infra 6.4).

### 6.3 Every message, its event and its contract

The words, templates and keys are 50-messages section 3; this is what makes each one go. "Exists" means the event is sent today and only the template is new or changed. A script compares this table with 50-messages: every id marked BB or LV there stands in one row here. Checked on Dec 25 after the review: all of them do.

**Sent by BuildBase, to the buyer**

| Message | Event, and what picks it | Contract |
|---|---|---|
| B-01 (also B-30, B-47, B-95) | `order.paid`, exists; not for a first part (B-41 goes) | C27, C13 to send again |
| B-02 · B-03 | `order.refund_settled`, `full: true` · `full: false`, once a press; lines by `saidBy` and `requestId` | C7, C10, C30, C55, C60 |
| B-04 · B-05 | `order.refunded` with `refund.refusal`, for the address · for the country; exists | C7 |
| B-06 · B-07 | `shipment.sent`, once a parcel, and `shipment.updated` when repaired or not gone after all · `shipment.updated` with every parcel delivered | 3; C52 |
| B-08 | `order.late_told`, in the form of its `silence` | C30 |
| B-23 | `order.late_answered` with `do: 'wait'`, phase 1 · `return.updated` to `in_transit` by the buyer's `/sent`, phase 3 | C30, C10 |
| B-24 | the buyer's press, no event: the invoice as a PDF | C27 |
| B-09 | `order.refund_failed` with `told: true`; its form "paid another way" on `order.settled_outside` | C7, C53 |
| B-10 · B-18 | `order_request.created`, not `openedVia: 'system'` · `.escalated`, in the form of its `why` | C10 |
| B-12 · B-13 · B-15 · B-16 · B-17 · B-19 · B-21 · B-22 | `order_request.updated`: to `declined` · to `waiting_buyer`, or `.asked_buyer` in its form from Levuche · `escalated` to `resolved` by staff · to `on_hold`, a real dispute only · `no_reply` · `on_hold` to live · `redelivered` · to `withdrawn` | C10 |
| B-14 · B-29 | `order_request.due`, `step: 'late'` · `step: 'send_back'` | C10 |
| B-20 | `message.created` by the seller | C11 |
| B-25 · B-27 | `return.updated`: `approved` · `delivered` | C10 |
| B-31 · B-32 · B-33 · B-34 · B-35 · B-35b | reminder job · `booking.rescheduled` by the buyer · by the seller, and `booking.updated` with `joinChanged` · `booking.cancelled` · `booking.updated` with `seller_missed` · hourly pass, 3 days before `chooseBy` | C36, C55 |
| B-55 · B-55b · B-56a, B-56b · B-56c, B-56d · B-57, B-57b | `order.link_replaced` · `order.links_replaced_all` · `order.buyer_change_asked` · `order.buyer_changed` · `order.buyer_change_stopped`; `putBack` for B-57b | C12, C13 |
| B-80 · B-84 · B-85 · B-87 · B-88 | `item_subscription.created` · `.renewed` · `.payment_failed` · `.access_revoked` · `.canceled`; all exist | C32, C19, C2 |
| B-81, B-82, B-86 · B-83 | the hourly pass, by date: before a trial ends, before a renewal, 2 days before access stops · the seller's change of price, `item_subscription.price_changing`, inside BuildBase only | C32 |
| B-90 to B-93 · B-96 | `order.paid` with a ticket, the day before (job), `event.changed`, `event.cancelled` · `course.lesson_added` | C31, C33 |
| B-99 | `order_request.created`, kind `withdrawal`, phase 6 | C10 |

**Sent by BuildBase, to the seller**

| Message | Event | Contract |
|---|---|---|
| S-01, S-01b, S-01c, S-02, S-02b, S-03 to S-03d, S-07, S-08, S-20, S-21, S-23, S-24, S-30 to S-34, S-36, S-37 | C6's table | C6, C3, C7 |
| S-10 to S-13, S-15, S-16a, S-16b, S-18, S-19 | C6's table | C10, C11 |
| S-17 | `order.buyer_change_stopped` | C13 |
| S-39 | `seller.contact_code` | C27 |
| S-52 | `affiliate.share_decided` | C35 |
| S-55 | `export.buyers_made` | C20 |
| S-70, S-72a, S-72b, S-73 · S-71a, S-71b, S-74 | `workspace.owner_offer` · `workspace.owner_changed` | C18 |

**Sent by BuildBase, to a fan, an account, our team**

| Message | Event | Contract |
|---|---|---|
| F-01 to F-09, F-12 to F-15 | C35's table | C35 |
| F-10, F-11a, F-11b, F-11c, F-17 | `affiliate.payout_destination_asked`, `_changed`, `_kept` | C14 |
| A-01, A-04 | the hosted sign-in, exists; A-04 only for the creator client | C9 |
| A-03 | `user.new_device_login`, exists | C9 |
| A-05, A-05b · A-06 · A-07 · A-08 | the code asked for · `user.email_added` · `user.email_changed` · `user.email_removed` | C16 |
| A-09 · A-10 · A-12 · A-13 | `user.deletion_scheduled` · `user.deleted` · `user.export_ready` · `user.deletion_cancelled` | C21 |
| L-01 · L-02 · L-03 · L-05 · L-06 · L-07 | `order_request.escalated`, and once more after 3 days without a step (hourly pass) · `email.near_limit` · `affiliate.status_changed` to `banned` with money unpaid · `order.payment_mismatch` · `order.buyer_change_late`, and the PayPal stop link after its 72 hours, no event · `email.failed` | C10, C27, C35, C7, C13 and C14, C27 |
| L-08 · L-09 | the hourly pass: a seller of goods nears the numbers · the daily check of fans' money, no event | C61 · C56 |

**Sent by Levuche** (`POST /api/v1/server/emails/send`, C27; readers by C6's `notice-readers`; claimed in `notices` or `service_mails`)

| Message | What starts it | Contract |
|---|---|---|
| B-41, S-04 · B-45, S-04e (B-45b: nightly, 2 days before the last day) · S-04d | `order.part_paid` or `order.paid` · `order.part_failed` · `order.paid` after parts | C46, C51 |
| B-43 · B-44 | the seller's press on SS-10; B-44 with a refund `saidBy: 'service_declined'` | C7 |
| S-04b, S-04c | nightly job | 7 |
| B-50, S-40 to S-44, L-04 | closing | C43 |
| B-70 | the seller sends it, 5-minute job, `class: 'news'` | C27 |
| S-35 | staff press | C24, C48 |
| S-38 | the live check | C50 |
| S-50, S-51 | `affiliate.joined`, row `pending` · `active` | C46, C6 |
| S-60, S-61, S-62, F-16 | nightly part of the catch-up; S-61 on the day, 7 days before the stop and on day 30 | C51, C35 |
| A-02 | SB-08 | C27 |

No email, so nothing to build: B-11, B-26, B-28, B-42, B-46, B-51, B-52, S-14, S-22, S-25, A-11.

---

## 7. Jobs

All times UTC. "Twice" says why two runs at once, or one run again, do no harm.

| Job | Where, when | Does | Twice | Missed |
|---|---|---|---|---|
| Stripe catch-up (`connectReconcile.ts:133`, exists) | BuildBase, hourly :17 | Stripe events of every seller, now also closed ones for 540 days and past the first 1,000 (C2); parts; memberships | Stripe's event id kept once; every change conditional | next hour |
| ↳ closing (C1, C2) | same pass, own step, one lock per seller | goes on with half-done closes, sends the refunds a close still owes, ends the ripe ones, deletes the workspaces of leavers; planned deletions of owners whose day came and something still blocks | `windDown.state` **and** `requestedAt` in the filter; `nextCheckAt` moved forward first, with the old value in the filter; refunds under fixed ids | next hour |
| ↳ orders with something to do | same | goes through `ORDER_DUTIES` (31-data 4.6): seven kinds, each its own query on the order's dates with its own index, all due rows page by page, 5 minutes a kind: `late` nobody answered (C30), `contact_change` codes over and moves due (C13), `place` where Stripe didn't answer (C5), `erase_contact` after a dispute ends, `refund` still pending or owed a `refund_settled` (C7), `receipt`. `place` and `receipt` only with their setting on and for orders paid after it | each kind's own claim | next hour |
| ↳ lost events (6.1) | same | changes of the last 3 days without their audit row: event again, then the row | the event's id is made from the key | next hour, for 3 days |
| ↳ missed calls (C55), phase 3 | same | 3 days before `chooseBy` B-35b; at `chooseBy` the request that opens by itself; owed refunds | `missed.answer` null in the filter | next hour |
| ↳ large sellers (C61) | same | sales and gross of 12 months for sellers with a new US order | recount | next hour |
| ↳ deposits (exists; C60) | same | 7 days after a refused card: `lapse`, then the deposit back or access taken | fixed refund id | next hour |
| ↳ seller notices (C6) | same | held sums, claims over 10 minutes old; S-01c in the run of 07:00 UTC | unique `key` in `marketplace_notices` | next hour |
| ↳ fee back (C3) | same | `feeReturn` pending, 3 days | Stripe's idempotency key | next hour |
| ↳ disputes' deadlines (exists) | same | 72 hours before | claimed on the row | next hour |
| ↳ request clocks (C10), phase 3 | same | day 3, 6, 7; `silentAt`; `doBy`, not while the money is `sending`; B-29; returns not sent, whose lines are freed; `reopenUntil`, `undoUntil`; with Levuche 3 days: L-01 once more | step pushed into `clock.reminded` in the same filter that lacks it | next hour, only the newest step is sent |
| ↳ leavers' memberships (C19) | same | ends what still charges, then lets the erasure go on | cancel at Stripe is safe twice | next hour |
| ↳ owner change (C18), phase 4 | same | from the last marked step; an offer 7 days old becomes `expired`, S-72a | steps marked with `rev` | next hour |
| Sales sums (exists) | hourly :17 | stats | recount | next hour |
| Booking reminders (exists) | every 5 min | B-31 | claimed per reminder | late email, dropped once the call began |
| Shipping (exists) | daily 07:17 | parcels; S-02b by the duty `ship_by` (31-data 4.6), not while a real dispute holds the money, claimed in `marketplace_notices` | carrier status compared | next day |
| Affiliate payouts (exists) | daily 06:17 | PayPal batches; reads the payee (C14), skips who has no country, name or needed form (C56), pays a leaver's ready money without the least amount (C21), and that of an ended program (`endedBy`, from the day the undo is over, C15); no run while the fans' balance is short; then the fans' day sums F-07, F-09, and F-13 (C35) | batch row first, `sendingAt` claimed, PayPal's batch id is ours | next day |
| Fans' money check (new, 2) | BuildBase, daily 05:47, before the payouts | what fans are owed against the balance kept apart (C56, 40-infra 7.2); L-09 | a read; L-09's key holds the day | next day; the payout job asks for a check under 24 hours old |
| Contact codes, changed contacts (new, 1) | BuildBase, in the hourly pass | removes `contactEmailPending` a day after its code ended (31-data 8.1) | a delete by age | next hour |
| Trail check (new, 1) | BuildBase, daily 02:47 | yesterday's paid orders, refunds, disputes against `marketplace_events` | unique `key` | next run looks 3 days back |
| Booking local times (new, 1) | BuildBase, daily 03:17 | C36: calls to come whose zone's rules changed | writes only what differs | next night |
| Buyers recount (new, 3) | daily 03:47 | yesterday's buyers (C20) | whole recount | same |
| New links to all orders (new, 3) | queue, when asked | C12 `replace-all`, 500 orders a step, then B-55b | version in the filter | goes on where it stopped |
| Export maker (new, 2) | queue, when asked | C21's zip | row `making` claimed; file name is the export's id | tried 3 times, then `failed` and shown |
| Export and message clean-up (new) | daily 04:47; Sundays | zips after 24 hours; messages after 3 years (31-data 8.1) | delete by age | next run |
| Nightly (exists) | sites Worker 03:00 | old answers (never while a dispute or request on the order is open, then 180 days after it ends), services due (S-04b, S-04c), B-45b, sign-ins, notices out of date, `first_order_at` check, the purge of deleted sites (31-data 5.2; no longer when a creator opens a page) | `service_mails` and `notices` claimed | S-04 rows by day, next night |
| Link cards (exists) | sites 03:30 | pictures | overwritten alike | next night |
| Archive (new, 0) | sites 04:00 | copies `service-files/`; checks `legal/` by each object's recipe; deletes what an `erasure/` list names once its lock is over; its note `runs/<date>.json` is what `/_health` reads (40-infra 5.3) | writes only what isn't there | next night |
| Emails to buyers (exists; B-50 joins, from `site_closings.mail_after`); from phase 2 stores' sign-outs (C58) | sites, every 5 min | 50 a run; `GET SRV/session-ends` | recipient row claimed | next run |
| Live sections (exists) | sites, every 15 min | feeds | overwritten alike | next run |
| Catch-up (C51, new, 1) | sites, hourly :25 | C51, C43's reminders, C50, C57's resumes; once a night the last 26 hours in full, and the terms steps S-60 to S-62, F-16 | unique event id, `notices.key` | goes on from its place in `job_state`, up to 32 days back |
| Backup, sizes, browser checks | GitHub 21:30, Sunday 22:30, 02:30 | 40-infra 4.6 | new file each | alert |

**For every job:** one lock per job and org with an end (BullMQ job id on BuildBase; on Levuche a claim per row, since Workers have no lock) · work in pieces of 500 at most · one row that fails is logged and skipped, never the run · a closing line with counts, never a person, and its last good time kept where the health page reads it (40-infra 10.3) · BuildBase's hourly pass gives each step at most 5 minutes, in the order above, so one slow step can't starve the rest.

---

## 8. When things go wrong

"Kept safe by" is what a test must prove.

### 8.1 Buying

| Case | Buyer sees | Kept safe by |
|---|---|---|
| BuildBase slow, over 8 s | "Busy", form kept | C49: the next press gets the same checkout |
| Pressed twice, or two tabs of one form | one checkout | C49 |
| Two forms, both paid | two orders | No line and no stop: we keep no cookie of earlier purchases, and they may want two |
| A name, a tick or an answer changed, pressed again | a new checkout with the new words | the key covers the whole form (C49) |
| 429 on our key | nothing: tried once more, else "Busy" | C26 |
| Limit on their address | the form kept, a check that they're a person, or a wait | C38 |
| A script starts checkouts by the thousand | others go on buying: limits per visitor and per seller, none for the app; its unpaid holds are at most 2 | C38, an alert |
| Many open checkouts | the page says when to try again | C38: counted per email and visitor |
| Price, stock or country changed since the page was drawn | the form again, what changed on top | item read live on press |
| Time taken | back to the times, 409 | the seat is taken by one conditional write |
| Paid, browser closed | receipt by email | Stripe's event |
| Paid, comes back before Stripe's event | "Confirming your payment"; the page reloads after 3 and 10 seconds, then "Still confirming" with **Check again** | Stripe's event, else the hourly catch-up |
| Stripe's event twice, or late | nothing | id kept once; `markPaid` conditional (SM/orders.service.ts:2185) |
| Paid amount isn't the order's (SM/orders.service.ts:2440) | SB-05's line for it (50) | `order.payment_mismatch` and L-05 at once (C7), the order shows on SS-29; refunded by hand |
| Seller closed between press and paying | they keep the order | C2 step 3; refund stays possible |
| D1 down on press | live page from the last copy, buying says "busy" | nothing was charged |
| Origin or consent row fails | nothing | C44, C51 |
| Service answers can't be kept | "Busy", form kept | they can't pay for work we don't know |

### 8.2 The order, afterwards

| Case | Who sees what | Kept safe by |
|---|---|---|
| BuildBase down or over 8 s on `/order` | "We can't show your order right now. Your link still works." 503 | |
| Wrong, cut or old link | 404, the words of SB-05 "Wrong link", with sign-in while it's on | wrong and old look alike |
| Download link after 5 minutes | storage's error in that tab; the order page gives a new one | never shown raw |
| File removed by the seller | "{seller} removed this file", with the way to ask | `FILE_NOT_FOUND` |
| Downloads used up | says so, with the way to ask | |
| Site closed, removed, handed over | the order as always | C42 |
| Receipt bounced | the buyer on the order page, the seller on SS-09 | C13 `receipt.status` |
| Link pasted into a chat: previews open it | nothing changes; a file isn't counted as taken | C42 |
| Someone else has the link after a day | masked email, first name, town and country; no invoice | C27, `maskOrderLinks` |
| Someone with the link changes the email | nothing moves for 72 hours, the old address stops it, and takes it back for 30 days | C13 |
| Buyer erased | bare order | `buyerErasedAt` |
| Link leaked | "Make a new link", from phase 1 | C12 |
| An old link to a creator's own domain | goes on to levuche.page | C42 |

### 8.3 Money back, requests, disputes

| Case | What happens | Kept safe by |
|---|---|---|
| Refund pressed twice | one | Idempotency-Key |
| Two people refund | second: 409, "Someone refunded {amount} a moment ago" | `seenRefunded` |
| Stripe's answer lost | "Checking with the bank", no second button | `outcomeUnknown`, asked again by the pass |
| Too little balance | nothing changed; reason and a link to payouts. From SS-09 the next press has a new key; from a request it's the same press again | 502 `REFUND_FAILED`; 1.5, C10 |
| A call or a close cancels on an empty balance | the booking stays canceled, the money is owed and counted, sent by a later pass | C2 `windDown.refunds`, C10 |
| A refund never goes through (card closed) | the seller pays another way and says so | C53 |
| Refund fails days later | S-08, B-09, order page line; the files it had taken open again; the request is live again with `trouble` | `order.refund_failed` (C7) |
| The bank only asks | everything goes on; a refund usually ends it | `inquiry` (C3) |
| Refund while a dispute opens | refused once known; in the gap Stripe decides, and the hourly pass writes what it says | request `on_hold` |
| Dispute lost after a full refund | both amounts shown; fee back at most what was taken | `feeReturn` counts what's left |
| Two disputes on one order | two rows, two deadlines | C3 |
| Our server stops between the yes and the money | the request reads `accepted`, anyone on the team presses Try again, or the pass reminds; never two refunds | C10, fixed refund ids |
| Cancel of a late parcel and "Mark sent" at once | one wins | the shipping lease (C30) |
| Two people answer a request | second: 409 with who and what | `rev` |
| Request answered while the buyer takes it back | one wins | same |
| Yes said, never done | 3 reminders, then Levuche, and the buyer reads why | `doBy`, `why: 'not_done'` |
| A cancel went through, its money didn't | the booking stays canceled; S-08; in phase 3 a refund request opens by itself, 7 days | C10 |
| Clock job stopped for a day | only the newest reminder of a request goes, never two; `answerBy` never moves back | `clock.reminded` |
| Fan paid, then the sale refunded | minus line in earnings, taken from the next | commission rows |
| PayPal down, or refuses one person | the batch stays "sending" and is asked again; that person F-12, then `retry` or a new address | batch id is ours |
| A thief puts in their own PayPal address | nothing goes there for 72 hours, the first address ever too; stopped by a link that needs no sign-in | C14 |
| The money for fans isn't all there | no run starts, L-09 | C56 |
| PayPal address changed during a batch | the batch pays the old one | `sendingAt` |

### 8.4 Whole parts down

| Down | Still works | Doesn't | Say |
|---|---|---|---|
| BuildBase | creators' pages, SB-11, policies, reports | buying, order pages, sign-in, buyer site, Selling | SB-12, SB-39, 503 with Try again |
| Stripe | all reading; free claims | paying, refunds, bank screens | "Payments are down right now. Nothing was charged." |
| PayPal | everything | F-09 later | nothing, unless over 3 days |
| `levuche-app` D1 | pages from their last copy; `levuche.page/order` without the site's look | buying, editing | 503. Put back from a copy: writes are paused first (40-infra 12.6) |
| R2 | all but pictures, delivered files, policy as sold; buying (C51 copies the policy later) | those | "We can't show this file right now" |
| STORES binding | buyer site lists | sellers' pictures and links | name and initials |
| Buyer Worker | receipts, `/order`, `/account` at each seller | SB-30 to SB-40 | the receipt never depends on it |
| Email | everything on screens | codes, receipts later | sign-in: "Our emails are slow right now" |
| Day's email limit (M54) | codes, receipts, dispute and money mails | news from 60% of the day; S-01, F-07 from 80%: they wait for tomorrow | C6, C27; L-02 at 80% |
| A wrong key or an ended one | as BuildBase down, for that Worker only | | health page says `key: false`; five keys (40-infra 6.3) |

### 8.5 Accounts

| Case | What happens |
|---|---|
| Session ended elsewhere | next page: cookie cleared, "You were signed out", back to the same address after |
| Code late or lost | "Send again" after 30 seconds; the older code stops working |
| Someone else's session in this browser | "Not you?" on every page that names an address |
| Recent sign-in needed halfway | goes to it and back to the empty form |
| "Sign out everywhere" while D1 or BuildBase is down | what couldn't be ended is said, with Try again; never "you're signed out" when it isn't so (C58) |
| Account to be deleted, buys again, or a dispute or sale comes in at their site | on day 7 the deletion waits, looks again each hour and says for what (C1) |
| Stripe refuses to end a membership on the day | person kept, hourly tries, alert after 24 hours |
| Close pressed, BuildBase said yes, our row failed | the site already sells nothing; C51 finishes |
| Owner deletes the account of a closing site | C1; admins finish; none left: staff list |


---

## 9. Who may, checked on the server

BuildBase checks each line itself; Levuche checks again for its own routes with `allowed(me, action)` (app/src/lib/permissions.ts:156).

### 9.1 People and sessions

| Caller | Proven by | Then |
|---|---|---|
| Owner | `workspaces.createdBy` | all below; closing, hand-over, payout and Stripe details, terms are theirs alone. No living owner while the site closes: C1 |
| Admin | role `admin` | all permissions, not the owner's lines |
| Shop helper | role with `selling:orders`, `selling:respond` | phase 3 |
| Editor, viewer | role | nothing of selling |
| Buyer | the order's `buyer`, or the order's link | their orders |
| Fan | `affiliates.userId` | their rows |
| Agent of a person | same session rights, and the mark on its session (`agentClient`, C59, or a company's `agent`) | reads and drafts. With `personOnlyMoney` refused on every line marked A (M21), 403 `AGENT_NOT_ALLOWED` |
| Levuche staff | `requireStaff` on our side; to BuildBase the dashboard app's key, the only one with the grant `marketplace_staff` (C39) | C39's table, nothing else |

### 9.2 BuildBase, `WS/` routes

O owner · Ad admin · H helper. Editor and viewer: no on every line. "A" = never by an agent. Every line reads and writes the rows of the workspace's **current** seller only, or of `?sellerId=` for its former owner (C18).

| Route group | Today asks for | From now | O | Ad | H | A |
|---|---|---|---|---|---|---|
| `GET WS/sales`, `/{id}`, invoice, returns, shipments, bookings, subscriptions | `view` | `orders`, answer by `saleViewFor` | yes | yes | no money totals | |
| `GET WS/sales/stats` | `view` | `view` | yes | yes | no | |
| `GET WS/sales/export`, `WS/customers/export` | `view`; new | `manage` | yes | yes | no | A |
| `POST …/refund` (sales/index.ts:344), part charge, return's refund | `manage` | `manage` | yes | yes | no | A |
| `POST …/fulfil`, shipments, repairs (C52), labels, attendance, booking move, receipt, link, files for one order | `manage` | `respond`. A label that costs money: `manage`. `chargeRest` in `fulfil`: `manage` | yes | yes | yes | A for `chargeRest` |
| `POST …/late` (C30): silence may cancel and refund | new | `respond` | yes | yes | yes | A |
| `…/settled-outside` (both), `…/fraud-warning/leave` (C53) | new | `manage` | yes | yes | no | A |
| `POST …/bookings/{id}/cancel`, `…/subscriptions/{id}/cancel` | `manage` | `manage`, because money goes back | yes | yes | no | A |
| `POST …/buyer-email` | new | `manage` | yes | yes | no | A |
| `GET WS/disputes` · `/{id}`, `/facts.pdf`, `/refresh` | new | `orders` · `manage` | yes | yes | list only | |
| Stripe's disputes list, `payments` with refund and dispute management | `manage` | `manage` | yes | yes | no | A |
| `POST WS/selling/session`, payouts list without bank details | see 10.3 | `manage` | yes | yes | no | A |
| the same for bank account, onboarding, account, documents, instant payouts, payout days | see 10.3 | **owner** | yes | no | no | A |
| `WS/selling/tax`, `/shipping`, `/invoicing`, `/contact` read · write | `view` · `manage` | same | yes | yes | no | A for write |
| `POST WS/selling` (start), terms, debit terms | `manage` | **owner** | yes | no | no | A |
| `GET WS/selling/open-items` | new | `orders`; helper without `payouts`, `affiliateOwed` | yes | yes | part | |
| `POST WS/selling/wind-down`, `/undo`; `/stop-unsold` (C1, Release 1) | new | owner | yes | no | no | A |
| `WS/selling/notifications` | new | `orders`, own choices only | yes | yes | yes | |
| `WS/items…`, `/releases…` read · write | `view` · `manage` | same; a draft may be saved by an agent, publishing not | yes | yes | no | A for publish |
| `WS/threads…` read · write | `view` · `manage` | `orders` · `respond` | yes | yes | yes | A for write |
| `WS/requests…` read · reply, ask, decline, answer Levuche | new | `orders` · `respond` | yes | yes | yes | A for write |
| `WS/requests/{id}/accept`: return's shipping, move, new file · refund, cancel (M44) | new | `respond` · `manage` | yes | yes | first kind | A |
| `WS/customers…` read · block | new | `orders` · `manage` | yes | yes | read, no money | A for block |
| `WS/affiliate-programs…` read · write, pay, remove | `view` · `manage` | same | yes | yes | no | A for write |
| `WS/ownership…` read · offer | new | admin · owner | yes | read | no | A |
| `DELETE WS` | owner | owner; C1 | yes | no | no | A |

Buyer, fan, guest routes ask for the person or the link and nothing else, and answer 404 for what isn't theirs. The buyer client gets C9's list only.

### 9.3 Levuche's own routes and actions

| Route or action | Needs | A |
|---|---|---|
| `GET /api/sites/{id}/orders` (CSV) | owner, admin (`exportBuyers`, new) | A |
| `GET …/selling/to-do` | owner, admin; helper from phase 3 | |
| `POST …/requests/{orderId}` (service orders) | `sell`; helper with `respond` for start, delivered, late. Turning work down refunds: `manage` | A |
| `POST …/sale-card`, product drafts | `sell` | |
| Put on sale, publish a site that sells, price, policies | `sell`, a person | A |
| `agreeFanTerms` (C57) | the fan's own session | A |
| `GET /api/who` (C62) | a session, asked from levuche.com only | |
| Newsletter to buyers: draft · send | `sell` · `sell`, a person | A for send |
| `closeSite`, `undoClose`, `deleteSite` | owner | A |
| Seller terms, Start selling, bank | owner | A |
| `/staff/…` | `requireStaff`, a reason, `staffRef` | A |
| `POST /api/webhooks/buildbase` | signature | |
| `/api/calendar/{code}/bookings.ics` | the code | |

Seller name, contact, legal name: `sell`, a person.

Every route that changes something also refuses an `Origin` that isn't `app.levuche.com` itself. `https://buyer.levuche.com` is another origin on the same site, and a cookie marked `SameSite=Lax` still goes with it.

**One test for all:** `permissions-matrix.test.ts` in os and in app reads both tables as data and calls each route as owner, admin, helper, editor, viewer, stranger, other workspace's owner, agent, signed out. A route not in the table fails the test, so a new one can't be forgotten.

---

## 10. What gets stricter

### 10.1 Selling permissions come only from what was saved · phase 0 (M53)

**What it changes.** `effectiveRolePermissions` (P/constants/workspace-permissions.ts) takes the two selling words from the role's saved list alone.

**How, three steps, each safe alone:**

1. **Levuche, first.** In app/src/lib/permissions.ts `allowed()` answers false for `seeSales` and `sell` unless `isOwner` or role `admin`.
2. **BuildBase.** New workspace setting `strictSellingRoles: boolean`, false by default, saved with the roles.

```ts
export function effectiveRolePermissions(role, stored, opts: { strictSelling?: boolean } = {}) {
  const defaults = defaultPermissionsForRole(role);
  const own = stored?.[role];
  // C22 step 2 adds SELLING_ORDERS and SELLING_RESPOND in phase 3.
  const selling = [SELLING_VIEW, SELLING_MANAGE];
  if (opts.strictSelling && role !== 'admin') {
    // Only what somebody saved on purpose. Nothing saved: nothing.
    const base = own ? effectiveRolePermissions(role, stored) : [...defaults];
    return [...base.filter((p) => !selling.includes(p)), ...(own ?? []).filter((p) => selling.includes(p))];
  }
  /* as today */
}
```

   `resolveRolePermissions` (os/packages/shared/src/constants/workspace-permissions.ts:507) passes the setting on. Its callers, all four: S/controller/workspace/workspaces.controller.ts:207 (which the guard and `permissions/me` read), S/routes/v1/public/index.ts:395, S/services/workspace/role-ceiling.ts:186, S/services/enterprise/outsiders.service.ts:263. The SDK's own copy is `resolveRolePermissions` in sdk/src/lib/permissions.ts:210. The console's role editor shows the selling words for each role when it's on.
3. **Turn it on** for dev, then production, after the saved lists were looked through.

**Proof:** T0-06.

### 10.2 Where a fan is paid is not in the seller's answer · phase 0 (M53)

**What it changes.** `affiliateView` and `affiliateViewFor` (SM/affiliates.service.ts) answer a seller only whether an address is set.

**How.** Setting `hideAffiliateDestination`. With it, for `scope.as === 'seller'`:

```ts
payoutDestination: { set: Boolean(row.paypalEmail || row.payoutBankHint), method: row.payoutMethod ?? null, problem: Boolean(row.payoutProblem) }
```

the same in every answer, list and event. Exception: a program the seller pays by hand keeps the address for the payouts that are due, because they must know where to send it; Levuche has none. Screen SS-13 then says "PayPal added" or "No PayPal address yet" (50 SS-13).
With C14, `pending` addresses live on the payee and are never in a seller's answer.
**Proof:** a test turns the whole seller answer into text and finds no `@` but in fields a fan agreed to share (`contactShared`).

### 10.3 The owner's bank screens · phase 0 (M53)

**What it changes.** The master gives payout and Stripe details to the owner alone.
**How.** Setting `payoutDetailsOwnerOnly`: `accountSessionComponents` gets `isOwner`; bank account, instant payouts, payout days, onboarding, account management and documents are `isOwner && manage`. An admin still sees the payouts list without details, and disputes. `POST WS/selling`, debit and terms calls ask for the owner too. In Levuche SS-14 says "Only the site's owner can change the bank account." An owner whose account is gone: C1 says who may then.
**Proof:** the session answer for an admin lists those parts in `denied`; the same call as an editor is 403.

### 10.4 The others

| # | What | How | Phase |
|---|---|---|---|
| 4 | A guest's id is their email, and `buyer.id` is in the seller's answers | C20: `buyer.key` | 3, with a first look in 1: Levuche never writes `buyer.id` to a log or a page |
| 5 | One admin-role key in app, sites, website, GitHub | five keys (40-infra 6.3). The sites key can't refund, charge, ship, mark done or cancel: no update on orders at all, only `marketplace_order_links` (C37) | 0, 1 |
| 5b | The address in receipts | the door on levuche.com, C63 (M91) | 0 |
| 6 | Order links stored in `service_orders.order_token` | C23, then the column goes | 1, 3 |
| 7 | An order's link after the buyer was erased | `buyerErasedAt` (31-data 4.6) | 1 |
| 8 | A deleted site's seller is closed | C1, C2 | 1 |
| 9 | The creators' cookie | the host-only cookie and C62 (40-infra 2.1, M73); Origin check (9.3), C9 for the buyer site | 0; 2 |
| 10 | What an agent's session may do | C59, then `AGENT_NOT_ALLOWED` on lines A | 1 |
| 11 | What an erasure takes with it | 31-data 8.4 (M82) | 1 |
| 12 | The buy key could be used for reading every buyer | `levuche-buy` may only create | 0 |
| 13 | Checkout limits | C38 | 0; 1 |
| 14 | Limits of guest calls | C37 | 1 |
| 15 | What an order's link shows | C27, `maskOrderLinks` | 1 |
| 16 | Order links go to creators' own domains | C42 (M65) | 1 |
| 17 | A corrected email address waits | C13 (M60) | 3, before correcting opens |
| 18 | Confirmed reply address, reserved shop names | C27; C24 | 1 |
| 19 | Staff powers behind the public Worker's key | C39 | 1, before any staff route |
| 20 | Typed words in our emails | `mailExcerpt`, C11 | 1 for the closing note, 3 |
| 21 | "Sign out everywhere" leaves the stores open | C58 | 2 |
| 22 | After a handover lists by site or workspace would show the old owner's buyers | 1.1 point 4, C18 | 1 the filters, 4 |

---

## 11. Order of work

What blocks what; packages are in 70-work.md, which also says which of these are **Release 1** (M94) and what each of the others waits for. Built only when somebody asks (M96), whatever phase it stands in: `StoreDoor` (C40), the list of devices (C9), a second email (C16), `GET ME/sellers` as a page of its own (C8), counting large sellers (C61), a new seller for the same site (C18).

| Phase | BuildBase, in order | Then Levuche |
|---|---|---|
| 0 | **`ORDER_LINK_LEGACY_SECRET` saved (M55)** · C12 key ring · 10.1 step 2, 10.2, 10.3 (M53) · C26 · C38 limits · C27 E1, E3 with E7 (M51), before any new email | **first of all: names below levuche.com (10.4 row 9)** · 10.1 step 1 · C45 write · purge guard · **C63, the order door, with BuildBase's setting** · buy key |
| 1 | fields and settings, all off · audit helper · C24's two reads first of all (Release 1) · C39 grant · C37 · the rest of C24, C25, C23 · C5, C54 with the SDK's form · C7 with `order.refund_settled` · C3 rows · C1, C2 · C6 · C8 seller part, `sellerOfWorkspace` · C19 · C27 with masking and the contact's code, C28 · C36 with its words · C60 · C52, C53 · C30 · C38 holds · C12 replace one · C13 resend, the server's too (M46) · C59, then `personOnlyMoney` · C34, with the erasure fixes in Release 1 · C61 before goods in production | C44 · C49 · C46, C51 · C42 with C45 read · `BUYER_ACCOUNTS` on, then C43 and `CLOSING` (M59) · C47 · C48 first part · C50 |
| 2 | C9 with C17, C37's count by client · C8 buyer part · C15 · C14, C56 · C35 with `fanNotices` · C21 | C40 with `BuyerNews` · C58, C57 · C41 · C62 |
| 3 | `rekeyBuyer` · C11 · C22 step 2 · C10 · C55 · C12 `replace-all` · C13 correct · C20 · C29 | C42 phase 3 rows · C48 requests · SS-16 to SS-19 |
| 4 | C16 · C18 | `StoreDoor` · SS-26 · SB-40 |
| 5 | C32 · C31 · C33 | C42 phase 5 rows |

For each BuildBase change: release with the setting off · old apps' contract tests unchanged · SDK release · Levuche dev on · the contract's tests by hand once on dev · production on. Undo is the setting. `cancelAfterSellerMove` and C36's words go on together. What can't be undone by a setting: raised link versions, an order that moved to another address more than 30 days ago, a finished owner change, an erasure, a closed seller after its last day.

---

## 12. Who asked, where it is answered

### 12.1 10-screens-buyer, section 12.1

| Asked | Answered in |
|---|---|
| Resend a receipt with the org key, phase 1 (M46) | C13: by address `SRV/buyers/resend-receipts` for SB-04, by order `SRV/orders/{id}/receipt/resend` for staff; C42 `/buy/<block>/resend` |
| `paidWith {brand, last4}` | C27; stored: 31-data 4.6 |
| All the money back after the seller moved a call | C36 |
| `orderUrl` on one order read | C8, C23 |
| Count of older orders joined | C8 `joined`; C41 callback |
| `BuyerNews`: `list`, `stop` | C40 |
| Fan's switch for F-07; "said no" readable for 30 days | C35; C15 `refused` |
| `GET /public/sessions` with device, place, last used | C9: exists, IP left out by our Worker |
| Reasons `damaged`, `seller_no_show` | C10 (M38). "The file is damaged" and "It arrived damaged" are `not_working` and `damaged`; "I bought it by mistake" is `by_mistake` |
| "You also make pages" on SB-35 | C9 `hasWorkspaces` |
| How many go back (return), day it arrived | C10 `quantities`, `arrivedOn` |
| "I've sent it" with tracking | C10 `/sent` |
| `/order/email` with `confirm` or `stop`; `/go/<workspace id>`; `/account/emails/undo`; no `/api/auth/start` | C42; C41 |
| `GET ME/deletion` naming each order in the way, and open disputes | C19 `first`, `disputesOpen` |
| `Referrer-Policy: same-origin` on `/order*`; GET beside POST on `/order/late` | C42 |
| A fan's `termsDue`, and one press for all programs | C57 |
| Try the same PayPal email again; stop a change while signed out | C14 `retry`, `stop` |
| Which pause it is, what really goes out next | C15 `pausedFor`, `nextPayout.why` |
| Files of every kind before a deletion | C8 `hasFiles`, C41 `/account/delete/files` |
| Kinds closed by time, with their day | C10 `options.closed` |
| The label that never goes stale; the invoice by email | C42 `/order/label`, `/order/invoice-email` |
| Receipt bounced, said to the buyer | C27 `receipt` |
| A choice after a missed call | C55 |
| The bank only asks; a payment that doesn't fit; "Stop it" by the link's holder; finished work and invoice from the buyer site | C27 `dispute.inquiry`, `paymentProblem`; C13 `DELETE`; C41 `/open/<order>/work`, `/invoice` |
| The product's picture on rows and orders | Not answered on purpose (M85) |
| `sellerClosed` on the order page | C27 `seller.closed`; closing from `sites.closing_at` (C42) |

### 12.2 11-screens-seller, section 4

| Asked | Answered in |
|---|---|
| N1 sales search, counts, export without the 1,000 end | C8 |
| N2 "To do" | C47, `?for=todo` of C2 |
| N3 bookings by `orderId`, `sort=start` | C8 |
| N4 live check | C50; stored in `live_checks`, 31-data 4.4 |
| N5 contact at once, on old orders too | C50, C27 `PUT WS/selling/contact` |
| N6 `seenRefunded`, `requestId` | C7; C10, where a yes is one call |
| N7 `onDirtyChange` | C50, last part |
| N8 `unban` | C35 |
| N9 `answerBy`, `answeredAt` on the sale | C3 |
| N10 `sellingWorkspaces` | C19 |
| N11 staff log | C28 (M43): no table |
| Staff find an order by 8 characters or email | C39 `find` |
| Levuche asks the seller, the buyer doesn't see it | C10 `answer-levuche` |
| Mend the tracking, take back "sent", send again | C52 |
| A failed refund or a bank's warning that nobody can clear | C53 |
| Legal name, address, contact code | C54, C27 |
| Charge the rest only once delivered | C60 |
| Part of the money, or none, on a late cancel | C10 `cancel` with `amount` |
| Which filter a request stands in | C10 `box` |
| "Check again" after answering in Stripe | C3 `refresh` |
| An admin who can't answer a dispute yet | C6 `mayAnswer`, `terms.disputesInApp` |
| Kinds `cant_sell`, `message`, `overbooked`, `sold_out`, `setup`, `fraud_warning` | C47 |
| SS-18: sort by orders; Free only, Something open, Blocked | C20 `show`, `-orders`, `freeOrders` |
| N12 helper's permission | C22: `workspace:selling:orders` and `workspace:selling:respond` |
| `pdfUrl` of a dispute's facts (SS-20) | C3 `facts.pdf` |
| A fan-joined choice on SS-23 | C6 `selling:fan_joined` |

### 12.3 12-flows, sections H and G

| Asked | Flow | Answered in |
|---|---|---|
| `seenRefunded` | 06, 10 | C7 |
| `POST ME/purchases/forget` | 19 | Not built (M48). C21 deletes the whole account |
| Cancel for all the money after the seller moved a call | 08 | C36 |
| "It's late, cancel it", "I'll wait" | 08, 12 | C30 `late/answer`; C42 `/order/late` |
| Alert when the paid amount isn't the order's | 02 | C7 `order.payment_mismatch`, L-05 |
| A file for one order only | 09 | C10 `…/lines/{lineKey}/files` |
| Never two overdue reminders of one request | 29 | Section 7, request clocks: `clock.reminded` |
| `GET SRV/orders?updatedSince=` | R-03 | C25, C51; index in 31-data 4.6 |
| Email status on a sale | 10, 20 | C13 `receipt` |
| Entry point that makes the store link | 23 | C40 `StoreDoor`; C41 `/go/<workspace id>` |
| Refund request that opens by itself | 08 | C10, table of states |
| "I missed it" with B-35 | 09, 13 | C55 |
| A new way to join, close to the call | 13 | C36 `joinChanged` |
| Silence after a late notice (K-41), 72 hours and 30 days for an order's email (K-42, K-43), the choice after a missed call (K-44), 30 days under old Seller terms (K-45), 7 days for "I didn't do this" (K-46) | E | C30; C13; C55; C47 and C51; C10 |
| Settled, not only sent (R-21); people and orders counted (R-22); by seller after a handover (R-23) | D | C7; C37, C38; 1.1 point 4 |
| A refund that fails after its request was resolved | 06 | C10, table of states |
| A helper's note, "Ask them" | 06 | C10 `team-note` |
| Staff hide one message | 09 | C10 `SRV/messages/{id}/hide` |
| Monthly email for an offline site | 18 | No: C43 says why |
| Sending S-60, S-61, F-16, S-01c, F-07, F-13; pausing a fan; ending offers | E | C51, C35, section 7 |
| A call's own local time | 13 | C36; 31-data 4.16 `startLocal` |
| A lost yes to news, a lost tip message | 29 | C25 `lv_news`, C51; the tip's words aren't kept twice |
| `?afterWindDown=true`, `SELLER_HAS_OPEN_ITEMS` (FL-18) | 18 | C1: `?closeSelling=true`, `SELLER_HAS_ORDERS`, `open_selling_items` |
| G-01 to G-10 | | 6.3: S-18, B-17, B-09, S-19, S-32, A-12, S-70 to S-74, B-88, B-88, B-56a |

### 12.4 Data, infra, messages

| Asked | Answered in |
|---|---|
| 40-infra 6.4: names of request, link, owner and email events | 6.2 |
| 40-infra 6.8: reply address per message | C27 E2 |
| 40-infra 6.3: pausing a seller by the server | C24, with the staff grant (C39) |
| 40-infra 2.1: how levuche.com knows who is signed in | C62 |
| 40-infra 7.2: what fans are owed, each day | C56 |
| 31-data 4.3: the selling tables through `sellingDb()` | 1.8; C44, C46, C51 (M93) |
| 40-infra 2.2, 6.6: the address in every receipt | C63 (M91) |
| 40-infra 6.3: what the sites Worker's key may do for a guest | C37, `marketplace_order_links` |
| 40-infra 10.5: a send's class | C27 `class`, C6 |
| 50-messages 1.9: E1 to E9 | C27, part 2 |
| 50-messages 11: the sender's name, the four words, names of orders in the way, open disputes, `answerBy` of a question, needs without a date, `termsDue`, the row of `return.updated` | C27; C29, C41, C42, C45; C19; C19, C21; C10; C6 `noDueBy`; C57; 6.2 |
| 50-messages section 3: every trigger | 6.3 |
| 31-data 8.2: list of erasures | C34 |
