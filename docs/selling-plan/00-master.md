# 00 Master: what we build, the decisions, the words, the phases

This file settles every conflict between the research files. Where another file differs, this one wins. Status: draft for review, Dec 25, 2026. Nothing here is built until the owner says start.

## 1. The product in ten lines

1. A creator has one or more **sites**. A site is up to 10 pages, one workspace, one address set, and **one seller** with one Stripe account of their own.
2. A visitor buys on the creator's own address, as a guest, with no account. Paying is always possible without signing in.
3. Every order has one **order page**, reached by the link in the receipt. Everything a buyer can do about an order is done there.
4. A buyer who proves their email sees all orders from one seller on that seller's address, and from **all** sellers on **buyer.levuche.com**.
5. A fan who shares pages sees earnings from every program there too, and gives one PayPal address for all.
6. Buyers and fans never see the creator dashboard.
7. A seller runs everything in Levuche: products, orders, bookings, service orders, Inbox, buyers, payouts, disputes.
8. A buyer's request (refund, return, cancel, problem) has one form, one place, one clock.
9. A site that ever sold can be closed, never erased. Buyers keep what they paid for.
10. One person has one BuildBase user, whatever they are: buyer, fan, seller, team member.

## 2. Decisions

"Owner" = decided in his words. "Set here" = our decision, he can overturn it. Reasons are short on purpose.

| # | Decision | By | Why, and what it replaces |
|---|---|---|---|
| M1 | **Site = workspace = seller.** "Page" means one page inside a site. Pages of a site can't be sold, closed or handed over alone; removing one is always allowed and touches no order | Set here | Sites hold up to 10 pages since Dec. The plan's "page" mostly meant site |
| M2 | **One order page, drawn once**, by the sites Worker (`OrderView`), at the store's address or `levuche.page/order`. The buyer site lists and links; it never draws a second order page | Set here | The receipt link must work for ever anyway. Custom work, files and bookings live there. Replaces the separate order screen on the buyer site in 03 §5 and 07 §6.5 (its words apply to this one page) |
| M3 | The neutral order page `levuche.page/order` does **every** action itself, for open, offline, closed and deleted sites | Set here | Fixes D1 for good |
| M4 | **Buyer site = a new Worker `levuche-buyer`** in `app/buyer/`, server-drawn, works without scripts, no org key, no database, no R2. Imports views from `app/src/components` | Set here | 06 §5.1 option c. A hole there reaches one person, not every seller |
| M5 | **Session = BuildBase's session id sealed (AES-GCM) in one host-only cookie** `__Host-levuche_account`. No session table, no `BUYER_DB` | Set here | 06 §5.2 over 05 §4.11. BuildBase already holds, ends and lists sessions, and asks for a fresh sign-in on payout changes |
| M6 | The buyer client has `access: 'buyer'` **from its first day** (04 C9 + C17), so a buyer session can never act on a creator's site | Set here | Moved from phase 4 to phase 2 |
| M7 | **New D1 database `levuche-selling`** in phase 1 for rows that grow with orders (05 §4.1) | Set here | A few tables today, moved in one short stop (M67); a live migration of evidence later. 10 GB is a hard limit per database |
| M8 | **Closing**: seller field `windDown` with 05 §4.2's shape; routes from 04 C2 (`/selling/open-items`, `/selling/wind-down`, `/wind-down/undo`). Not a new `status` word. Final after nothing is open **and** 180 days since the last payment. The owner can undo within 30 days, so a close is final at the latest of the three: nothing open, 180 days after the last payment, 30 days after pressing Close | Set here | One name for one thing |
| M9 | **Seller notices are sent by BuildBase** (04 C6): sale, to do, refund, dispute, payout failed, status, request. Audience: owner, and admins with `selling:manage`. Words are ours, set as the org's event templates. Levuche sends only what BuildBase can't know: service order steps, closing, site and terms notices | Set here | Levuche's webhook copy can be lost after about 2.5 minutes. One sender means never two emails |
| M10 | **Disputes**: phase 1 gives the seller an email, the deadline, a panel on the order with the facts to copy, and two ways to answer: Stripe's own disputes list inside Levuche, and a link to their Stripe dashboard (they have one: `dashboard: full`). The list is shown only after it's proven on dev; the link always | Set here | 01 fact 7. Owner's own sign-in to a seller's dashboard on Dec 24 confirms it |
| M11 | **Country and tax on every order**: stored as `buyerPlace` and `taxRecord` (05 §4.3); `buyerCountry` always filled too. 04 C5's names are the API's answer, not the storage | Set here | |
| M12 | **Requests**: collection `marketplace_requests` (05 §4.5) with 04 C10's states: open, waiting_buyer, accepted, declined, escalated, resolved, withdrawn, on_hold. Kinds: problem, refund, return, cancel. app#403's return is one kind of it | Set here | Two drafts joined |
| M13 | **Clocks**: the seller has 7 days to answer any request. Windows to ask: damage or wrong item 14 days after it arrived; missing parcel 30 days after it was sent; missed call and "not as described" 14 days; no time limit on asking a question. A clock never moves money, with one exception: a second or long late-parcel notice nobody answers (M57). A missing parcel counts from the day it should have come | Set here | One clock for every kind |
| M14 | **One payout address per person** for all programs: `marketplace_payees` (05 §4.9) with 04 C14's routes. PayPal only | Owner (PayPal, one place) | |
| M15 | Payout minimum stays per program | Set here | Each seller funds their own program |
| M16 | **Order link**: key ring in phase 0, replaceable per order (`link.version`) in phase 1 | Set here | |
| M17 | **Emails of one person**: collection `users_emails` (05 §4.7), phase 4 | Set here | |
| M18 | **Buyers list**: `marketplace_customers` (05 §4.5), one id per seller, phase 3. On screen: **Buyers** | Set here | "Buyer" is the word everywhere else |
| M19 | Own team can't pay on its own site; free claims stay allowed | Set here | |
| M20 | Messages use BuildBase's **order threads**, not os#2724. Guests get them by order link in phase 3 | Set here | |
| M21 | Agents may read and draft. A refund, a close, a payout change and "Send to the bank" always need a person's press on our screen | Set here | app#790 to be changed to match |
| M22 | Buyer site has **no** search of products, cart, checkout, ads or recommendations | Set here | It would make Levuche a marketplace, with other duties |
| M23 | Deleting a buyer's account ends access to files. The screen says so first and offers a download of everything | Set here, owner may change | |
| M24 | Levuche's fee goes back to the seller when a dispute is lost | Set here, owner may change | Fair, and small |
| M25 | `mayEmail` and stops belong to a seller, found by `sellerId`, never by site address, never carried to a new owner | Set here | |
| M26 | Everything new on BuildBase is an optional setting, off by default, on for Levuche dev, then production | Set here | It serves other apps |
| M27 | Every screen shares `app-ui` (dashboard, buyer site) or `@levuche/ui` (creator pages, order page). No third set. `app-ui` and `data-table` lose their `next/*` imports (seven files) so a Worker can draw it | Set here | 03 §5 |
| M28 | Phase 6 is **blocked countries**: EU and UK, then India, Brazil, Mexico. Cuba, Iran, North Korea never | Set here | 01 §2.2 |
| M29 | The seller is the creator, by law and on every screen: "Sold by {seller}" | Recommended | |

### 2.1 Settled after the parts were written (Dec 25, 09:10 UTC). These win over every part

| # | Point | Settled |
|---|---|---|
| M30 | Closed site's answer | Its pages answer **410** with the drawn closed page, from the first press of Close. `/order*`, `/access`, `/account` and policies keep answering 200 |
| M31 | A sold site's address | Kept for ever, never given to anyone else |
| M32 | Closing words | The site "takes no new orders" at once and "is closed" when final. Never "closes today" or "right away" |
| M33 | Buyer site and scripts | Everything works without scripts. One own file, `/buyer.js`, may add comfort (copy a link, show a code box). CSP `script-src 'self'`, `manifest-src 'self'`. Theme choice in the cookie `__Host-levuche_theme` |
| M34 | Buyer site when BuildBase is down | A drawn "can't show right now" page. No kept copy (M4) |
| M35 | Sign-in return address | `/api/auth/callback`. PKCE is used only if BuildBase accepts it together with a client secret; until then `state` in a short cookie and the secret are enough |
| M36 | Joining a program (SB-20) | Stays on the app with the app's own sign-in; earnings are read on the buyer site |
| M37 | Names of states | New collections store and answer the same field, **`state`** |
| M38 | Request reasons | One list: `not_received, not_working, not_as_described, damaged, wrong_item, by_mistake, changed_mind, cannot_attend, seller_no_show, charged_wrong, other` |
| M39 | Files with a request or message | Up to 5, 25 MB together |
| M40 | Refund of a call | A full refund cancels the booking, as BuildBase does today. A part refund doesn't |
| M41 | The seller moved a call | BuildBase keeps `lastMovedBy` on the booking; when it's the seller, the buyer may cancel for all the money back until the call starts. Phase 1. The words go live with it |
| M42 | Owner changes | `createdBy` changes, `originalCreatedBy` keeps the maker. No `ownerId` |
| M43 | Staff opening an order | Written in BuildBase's `marketplace_events` as `staff.viewed_order`. No `staff_looks` table |
| M44 | Shop helper | May answer, ask, and say yes to a return's shipping. Anything that moves money needs owner or admin |
| M45 | Correcting a buyer's email | Only after the new inbox confirms; the old address is told and can stop it |
| M46 | Resend a receipt | Phase 1, with a route for the org key too |
| M47 | Two accounts of one person | Not joined in this plan. The screens explain and offer signing in with the other one |
| M48 | "Delete only my purchases" | Not offered. One deletion, of the whole account |
| M49 | One tap into a store (FL-23) | The press answers a page with a "Continue to {seller}" link that also moves on by itself. No redirect of a form to another domain |
| M50 | News from sellers on the buyer site | Entry `BuyerNews` on the sites Worker, given the session, which it checks with BuildBase itself |
| M51 | Emails with choices in them | BuildBase templates get `{{#if}}` and `{{#each}}` in phase 0, before any new order email |
| M52 | Terms texts and delivered files | New bucket `levuche-archive`, never emptied by a timer |
| M53 | **Who may see what in selling**, in phase 0 | Each role reads only what it needs. Details are with the team |
| M54 | Email budget | News stops at 60% of the day, useful notices at 80%, receipts, sign-in and money notices go last |
| M55 | Order link tokens | The shape in 31-data (no separator, today's tokens stay valid for ever). Every link ever sent keeps working |
| M56 | Ids | Contracts C1 to C22 research; C23 to C39 and C52 to C62 new, see 30-api for whose; C40 to C51 Levuche's. Seller screens' asks N1 to N12 are answered by those numbers |

### 2.2 Settled after the first review round (Dec 25, 10:00 UTC). These win over everything above

Rule: **every finding in reviews/r1-*.md is accepted with the fix it names**, unless a line here says otherwise. A finding that names several files is fixed in each of them.

| # | Point | Settled |
|---|---|---|
| M57 | Late parcels | First notice, new day at most 30 days later: no answer means the buyer waits. A later day, or a second notice: no answer means canceled and refunded. The choice exists before goods open in production, so C30 and B-08 move to phase 1 |
| M58 | The rest of a deposit | Charged only once the work is delivered, or together with Deliver. A refused card: the buyer reads the last day (7 days), and what happens then. Nothing delivered: the deposit goes back. Delivered: the seller may keep it |
| M59 | Store sign-in | On in production in phase 1, **before** closing is switched on |
| M60 | Correcting a buyer's email (changes M45) | After the new inbox confirms, the order moves 72 hours later, unless the old address stops it; at once only when the receipt bounced. For 30 days the old address can put it back. Refused while a request or bank dispute is open, or a file was opened in the last 14 days: then only our staff |
| M61 | Free downloads | Same countries as today's code: not in the EU, UK, Isle of Man, Monaco; India, Brazil, Mexico yes; never the three |
| M62 | Claiming a free thing twice | Looks exactly like the first time |
| M63 | "Stop selling, keep my pages" | Offered above Close, with how. Close says plainly that all pages come down |
| M64 | What a person with only the link may see (changes part of M2, M3) | After 24 hours: masked email, first name, city and country. The invoice then goes by email to the order's own address, or whole to a signed-in buyer |
| M65 | Order links and creators' own domains (changes M2) | A link with a key never goes to a creator's own domain. The order page, sign-in and Your purchases stand on `<handle>.levuche.page` or `levuche.page`, in the site's look. Old own-domain order links are sent there |
| M66 | Events taken by Levuche | Do the work first, each step safe to repeat; insert the row last; no deletes. Same for `buyer.erased` |
| M67 | Moving rows to `levuche-selling` (changes 31 5.3) | No double writing. Selling and buyer emails off for minutes, copy, compare whole rows, on. Dev first, then production |
| M68 | Bank disputes | One row per dispute **and order**. An inquiry (bank only asks) holds nothing, and a refund is allowed and usual |
| M69 | Saying yes to a request (changes C10) | **One call.** BuildBase does the refund, cancel, move or file through its own services with a fixed key per try, and answers the result. "Try again" is the same call; a refused refund gets a new key inside |
| M70 | "Refunded" | Said only when the refund has settled (`order.refund_settled`). Before that: "is being sent" |
| M71 | Visitor's address | BuildBase takes `buyerIp` only on calls with the org key. The guest calls the order page uses are mounted under `SRV/guest/…` with key and order link. Limits count people and orders |
| M72 | Caps that stop everybody | No app-wide cap refuses a sale. Caps are per seller and per visitor; the app-wide number only raises an alert |
| M73 | Creator's session cookie | Only our own names stand below levuche.com. Later: a host-only cookie for the dashboard |
| M74 | Staff powers | An own grant `marketplace_staff`, only on the dashboard app's key |
| M75 | Agents | BuildBase marks sessions made for a creator's agent; the refusals in 9.2 lean on that mark |
| M76 | Who sold it | The order keeps `sellerAtSale`: shown name, legal or business name, address, country, email. Onboarding asks the legal or business name (needed) and the address (needed for goods). Receipt, invoice and order page name them |
| M77 | Fans' details for tax | Before the first live payout a fan gives country and legal name; the record keeps which tax form is on file, never its number |
| M78 | Fans' money | Kept apart from Levuche's own, with a daily check |
| M79 | New Seller terms | Everything that doesn't sell can always be published. What's on sale stays on sale for 30 days, then stops until the owner agrees |
| M80 | Fans and new terms | Agree in one press for every program under the same terms; agreeing starts a paused link again |
| M81 | Sellers' own policy texts | Not in the locked `legal/` store: they can hold a home address. Kept only when an order was made under them, removable by staff |
| M82 | Erasure | Also covers sent-email records and stored webhook bodies at BuildBase |
| M83 | After a handover | Every read of buyers, orders, answers, tips goes by seller, never by site. `site_sellers` remembers who sold when |
| M84 | Contrast pairs of F6 | A note to the creator, never a stop at Publish |
| M85 | Product picture on orders and purchase rows | Left out. The words and the seller's picture are enough |
| M86 | Lists | New ones answer `{ docs, next }`; no totals above 1,000 |
| M87 | One order of words for the menu | 11 decides menu, screens and filters; 50 decides words and follows 11 |
| M88 | Incident notes and security tickets | A private place, never the public repository. This document is public since December 28, 2026, by the owner's decision, without the parts that belong there |
| M89 | Deleting an account with a small earnings balance | Ready money is paid out without the least amount; held money may be waited for or given up |
| M90 | A page's stock after a refund | Doesn't change by itself |

### 2.3 Settled after the second round (Dec 25, 11:15 UTC). These win over everything above

Rule: every finding in reviews/r2-*.md is accepted with the fix it names, unless a line here says otherwise.

| # | Point | Settled |
|---|---|---|
| M91 | The address printed in every receipt | **`https://levuche.com/order?order=…&token=…`**, a plain door on our own domain that sends on (302, no page, no script, no log of the key, `no-referrer`) to where the order page stands: `levuche.page` today. Strangers publish on `levuche.page`, so it can get flagged as dangerous one day; then only the door's target changes. Old links stay valid. Phase 0 |
| M92 | One seller at a time, not one ever (changes M1, M8) | A site may get a new seller for four reasons: handover, moved country, new business, came back after closing. The last three need our staff's yes. The old seller winds down and keeps its orders. Built when the first person needs it |
| M93 | **One database for now** (changes M7, M67) | New and changed selling tables go into `levuche-app`. All code reads them through one function `sellingDb()`, never joins them to `sites`, never writes them in one batch with page tables. The move to `levuche-selling` stays written down as a runbook and happens at 3 GB |
| M94 | **Release 1 first** | Phases 0 and 1 are a lot for one release. 70-work marks 43 packages as Release 1: nothing lost, facts that can't be repaired later, buyer and seller safe for downloads, tips and free things. Every other package names what it waits for (a type going live, the first closing, the first dispute, 100 sellers, 50 buyers with two sellers, fans' programs live, ten refund emails). Nothing is dropped from this document |
| M95 | A real order first | One real order, bought, refunded, every email read (app#195) |
| M96 | Built only when asked for | One tap into a store, list of devices, second email, sellers' page on the buyer site, counting large sellers |
| M97 | Ids from outside | Stored as text of 1 to 64 characters, no fixed shape |
| M98 | Correcting a buyer's email (M60) | The 72 hours run from the ask, and the new inbox has 24 hours to confirm |
| M99 | Fans of a closed or ended program | Paid without the least amount |
| M100 | Domain care | `levuche.com` and `levuche.page` paid years ahead, renewed by themselves, locked, two people get the notices |

## 3. Words

| Thing | Screens and emails | Code |
|---|---|---|
| The whole | the seller's name; else "site" to sellers, never "store" or "shop" | `site`, `workspaceId`, `sellerId` |
| One page in it | page | `page` |
| Who paid | buyer | `buyer` |
| Who shares | to sellers: fan. To the person: "you", "pages you share" | `affiliate` |
| What a fan gets | your share (one sale), earnings (all), payment | `commission`, `payout` |
| Bought things | Your purchases (list), order (one) | `order` |
| Asking for something | request | `request` (never for bookings or services) |
| Paid custom work | service order. Menu item **Service orders** (was Requests; `/selling/requests` redirects) | `service_order` |
| Where sellers answer | **Inbox**, inside Selling. Form answers stay **Answers** | `inbox` |
| Bank takes money back | bank dispute | `dispute` |
| Repeated payment | membership | `subscription` |
| Time with someone | call (product), booking (the time) | `booking` |
| Stop for good | close, closing, closed. "Delete" only for a site that never sold | `windDown` |
| Money to the seller's bank | payout | `payout` |
| "Guest" | only a buyer without a sign-in. A creator without an email is "unsaved page" | `guestBuyer`, `guestCreator` |

Dates: "8 December 2026" in sentences and emails, "8 Dec 2026" in tables, lists and rows. Times with the zone's name. Money with its code when a page shows two currencies. Curly apostrophes, sentence case, American spelling.

## 4. Roles

| Can | Owner | Admin | Shop helper (phase 3, app#442) | Editor, viewer | Buyer | Fan | Levuche staff |
|---|---|---|---|---|---|---|---|
| See orders, buyers, Inbox | yes | yes | yes, no totals | no | own | no | one order, with a reason, logged |
| Answer a request, message | yes | yes | yes | no | own | no | on "Write to Levuche" |
| Refund, accept money requests | yes | yes | no | no | no | no | console only |
| Answer a bank dispute | yes | yes | no | no | no | no | no |
| Payout and Stripe details, terms | yes | no | no | no | no | own PayPal | no |
| Close, undo, hand over | yes | no | no | no | no | no | console, with a reason |
| Export buyers | yes | yes | no | no | own data | own data | no |

BuildBase must enforce every line itself; hiding a button isn't a rule.

## 5. Phases. Groundwork first

A phase starts when the one before is live and its tests pass. Inside a phase, the order is: BuildBase, data, infra, screens, words, checks.

| Phase | Name | Done when |
|---|---|---|
| 0 | **Repairs and groundwork** | Error alerts arrive; dev key renewed; server key limit raised; names reserved; purge guard live; the order door on levuche.com (M91); key ring; text archive; shared UI ready; tests drive dark and auto themes |
| 1 | **Make selling safe** | A site with orders can close and every buyer keeps everything; sellers hear about sales, refunds, disputes, failed payouts; a dispute can be answered; every order knows country, tax and origin |
| 2 | **Buyer site and earnings** | buyer.levuche.com lists purchases from two sites and earnings from two programs with one PayPal address; a buyer session is refused on creator routes |
| 3 | **Requests, Inbox, Buyers** | A guest and a signed-in buyer both ask for a refund, talk to the seller, get an answer and the money, with the clock and "Write to Levuche" |
| 4 | **Finish the account** | Second email, handing a site over, one tap from the buyer site into a store |
| 5 | **New types** | Tickets, memberships, courses, each through the same order page, request path and Buyers list |
| 6 | **Blocked countries** | Once each region's rules are built |

**In phase 0 or 1, never later**, because old orders can't be repaired: country, tax record, order origin, terms text archive, seller id on every row.

## 6. What the owner still decides

None blocks writing this document. Those marked * block their phase.

| # | Question | Our answer if he says nothing | Blocks |
|---|---|---|---|
| O1* | Address buyer.levuche.com | Yes | 2 |
| O2* | Terms texts | Nothing new goes live in production without them | 1 (terms part), 3 |
| O3* | Tax rules per region | Record data now, open nothing new | 1 for goods in production, 2 live, 6 |
| O4 | Fee back on a lost dispute | Yes (M24) | |
| O5 | 180 days before a closed site is final | Yes (M8) | |
| O6 | Files end with a deleted account | Yes (M23) | |
| O7 | Sale emails on from the start | On, hourly sum when busy | |
| O8 | Reply time promised by Levuche support | No number promised | |
| O9 | PayPal Business account with Payouts, money moved in | Needed before fans are paid live | 2 live |
| O10* | Calls, then goods, then services on in production | Each with its own terms | that type |
| O11 | A private place for incident notes | A new private repository in the Levuche organization | 0 |

### 6.1 Terms needed

Each new part goes live with its own terms: who sells, refunds and parcels, services, calls, closing, requests, new terms, handover, fans, one account across sellers. The list and its state are with the team.

## 7. The files

| File | Holds |
|---|---|
| 00-master.md | this |
| 10-screens-buyer.md | every screen a buyer, fan or visitor meets |
| 11-screens-seller.md | every selling screen in the dashboard, onboarding included |
| 12-flows.md | every journey from first press to last email, with what can go wrong |
| 20-design.md | tokens, themes, components, assets, fixes F1 to F33 |
| 30-api.md | every call: today's and new, with fields, errors, limits; events; jobs |
| 31-data.md | every table and field, migrations, ten-year view |
| 40-infra.md | Cloudflare, GitHub, domains, BuildBase console, Stripe, PayPal; steps, who, undo |
| 50-messages.md | every word: emails, screens, errors |
| 60-tests.md | acceptance tests, security and abuse cases, live checks |
| 70-work.md | work packages in order, with what blocks what, existing tickets, and the trace table: every D, F, C and risk to a package |

Rules for the files: use the ids (screen `SB-..`, `SS-..`; flow `FL-..`; call `C..`; message `B- S- F- A- L-`; package `P0-01`); link by id, never copy another file's content; every new thing names its phase; today's code cited as path:line; "open" things only in section 6 here.

## 8. Ids everyone uses

**Buyer side (10)**

| Id | Screen | Address | Phase |
|---|---|---|---|
| SB-01 | Buy | `/buy/<block>` | 0, 1 |
| SB-02 | Pick a time | `/buy/<block>` for a call | 1 |
| SB-03 | Get a free download | `/buy/<block>` | 1 |
| SB-04 | Check your email | `/buy/<block>?claimed=1` | 1 |
| SB-05 | Order page, every kind and state | store `/order`, `levuche.page/order` | 1 |
| SB-05a | Get help: the request form | on SB-05 | 3 |
| SB-05b | A request's status | on SB-05 | 3 |
| SB-05c | Messages on an order | on SB-05 | 3 |
| SB-06, SB-07 | Cancel, move a booking | `/order/cancel`, `/order/move` | 1 |
| SB-08 | Sign in at one seller | `/access` | 1 |
| SB-09 | Your purchases at one seller | `/account` | 1, 2 |
| SB-10 | A seller's affiliate program, terms | `/affiliates` | 1 |
| SB-11 | Offline, closing, closed, removed site | any address of it | 1 |
| SB-12 | Error pages 400, 403, 404, 405, 429, 503 | everywhere | 1 |
| SB-13 | Policies, and as they were when bought | `/policies/..`, on SB-05 | 1 |
| SB-14 | Report a site | app `/report/<handle>` | 1 |
| SB-15 | Stop emails | app `/stop-emails/<code>` | 1 |
| SB-20 | Join a program | app `/affiliates/join/<program>` | 1, 2 |
| SB-30 | Front and sign-in | buyer site `/`, hosted sign-in | 2 |
| SB-31 | Your purchases, all sellers | `/purchases` | 2 |
| SB-32 | Sellers | `/sellers` | 2 |
| SB-33 | Earnings | `/earnings` | 2 |
| SB-34 | PayPal address | `/earnings/paypal` | 2 |
| SB-35 | Account | `/account` | 2 |
| SB-36 | Delete account | `/account/delete` | 2 |
| SB-37 | Requests and messages, all sellers | `/requests` | 3 |
| SB-38 | Signed out, "Not you?" | `/signed-out` | 2 |
| SB-39 | Buyer site down, busy, off | any | 2 |
| SB-40 | Second email | on SB-35 | 4 |
| SB-50, 51, 52 | Ticket, membership, course | on SB-05 and own pages | 5 |

**Seller side (11)**

| Id | Screen | Phase |
|---|---|---|
| SS-01 | Site's home, selling parts and "To do" | 1 |
| SS-02 | Start selling (onboarding) | 1 |
| SS-03 | Overview | 1 |
| SS-04 | Products and product sheet | 1 |
| SS-05 | Sale card in the editor | 1 |
| SS-06 | See what buyers see | 1 |
| SS-07 | Publish | 1 |
| SS-08 | Orders | 1 |
| SS-09 | One order (own page; the sheet goes) | 1, 3 |
| SS-10 | Service orders | 1 |
| SS-11 | Bookings | 1 |
| SS-12 | Emails to buyers | 1 |
| SS-13 | Affiliate programs | 1 |
| SS-14 | Payouts, documents, bank account | 1 |
| SS-15 | Tax, shipping, seller details | 1 |
| SS-16 | Inbox | 3 |
| SS-17 | One request | 3 |
| SS-18 | Buyers | 3 |
| SS-19 | One buyer | 3 |
| SS-20 | Answer a bank dispute | 1 |
| SS-21 | Close this site | 1 |
| SS-22 | A closing or closed site in the dashboard | 1 |
| SS-23 | Emails you get | 1 |
| SS-24 | Settings that touch selling | 1 |
| SS-25 | Delete an account that sells | 1 |
| SS-26 | Hand a site over | 4 |
| SS-27 | Team and the shop helper | 3 |
| SS-28 | Dashboard for someone with no site | 2 |
| SS-29 | Staff: one order, a request that reached us | 1, 3 |

**Flows (12)**

FL-01 creator: first visit to first sale · FL-02 guest buys (per type) · FL-03 free download · FL-04 buyer comes back (receipt, store, buyer site) · FL-05 first sign-in at the buyer site, old orders joined · FL-06 request: refund · FL-07 request: return · FL-08 request: cancel, move · FL-09 request: problem, "Write to Levuche" · FL-10 refund by the seller alone · FL-11 bank dispute · FL-12 shipped order · FL-13 booking · FL-14 service order · FL-15 fan joins, earns, is paid · FL-16 fan with several programs · FL-17 seller closes a site · FL-18 owner deletes account; workspace deleted; Levuche stops a seller; site offline or $29 refunded · FL-19 buyer deletes account; asks what's kept · FL-20 wrong or lost email, leaked link · FL-21 second email · FL-22 handover · FL-23 one tap into a store · FL-24 membership life · FL-25 ticket life · FL-26 course life · FL-27 terms change · FL-28 buyer moves country · FL-29 something is down (BuildBase, Stripe, email, D1) · FL-30 a page is removed from a site
