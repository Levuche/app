# 12 Flows: every journey, from the first press to the last email

Status: corrected after review rounds 1 and 2, Dec 25, 2026. 00-master.md wins over this file, its sections 2.3 (M91 to M100) and 2.2 (M57 to M90) first. A phase named here is the latest one; what goes first (Release 1, M94) and what every other part waits for stands in 70-work. "Built when asked for" (M96): the flow is written down and kept, and no screen leads to it until it is built. Screens are drawn in 10 and 11, calls in 30, fields in 31, words in 50, tests in 60. This file says **who does what, in what order, what is written, who is told, and what happens when it goes wrong**.

## A. How to read it

| Short form | Means |
|---|---|
| `ME/…` | `/api/v1/public/me/…` on BuildBase, with the person's session |
| `WS/…` | `/api/v1/public/workspaces/{workspaceId}/…`, a team member's session |
| `GUEST/…` | `/api/v1/guest/{orgId}/…`, the order's token in `x-order-token`. Our own pages reach the same handlers as `SRV/guest/orders/{id}/…`, with the org key, the token **and** the visitor's address (`x-buyer-ip`), which BuildBase believes only there (C37, M71). Where a flow says `GUEST/…`, our Worker uses that form |
| `SRV/…` | `/api/v1/server/commerce/…`, Levuche's own key |
| `C1` to `C62` | the contracts of 30-api.md: C1 to C22 research, C23 to C39 new in BuildBase, C40 to C51 Levuche's (M56), C52 to C62 added after review round 1. |
| "the job" | BuildBase's hourly pass at :17 UTC, unless another job is named. Levuche's hourly catch-up is C51, at :25. All jobs: 30-api section 7 |
| Msg | message ids of 50-messages.md. "none" is a decision, not an omission |
| K-01, R-01 | a clock (section E) and a shared rule (section D) of this file |
| BB, LV | BuildBase does it, Levuche does it |
| "Quoted words" | a sketch, so the step can be followed. **50 decides the words.** A test reads them from the words file, never from here |

Each flow has: a head line, steps, what can go wrong, a state diagram where something has states, and "Done when" sentences that 60-tests.md turns into tests.

**Who sends what.** Master M9: BuildBase sends the seller's notices about sales, things to do, refunds, disputes, payouts, status and requests, in our words. Levuche sends service order steps (S-04 family, B-41 to B-45), closing (S-40 to S-44, B-50), a pause by us (S-35), a product that stopped selling (S-38), fans waiting or joined (S-50, S-51), site and terms notices (S-60 to S-62) and news (B-70). The ids stay those of 07, whoever sends.

## B. The map: which screen leads where

No screen may be a dead end. Every row needs at least one way on and one way back. A test (60) walks this table.

### B1. Buyer and fan

```mermaid
flowchart LR
  P[Creator's page] --> SB01[SB-01 Buy]
  P --> SB02[SB-02 Pick a time] --> SB01
  P --> SB03[SB-03 Free download] --> SB04[SB-04 Check your email]
  SB01 --> ST[Stripe's page] --> SB05[SB-05 Order page]
  SB04 -. email .-> SB05
  P -. footer .-> SB08[SB-08 Store sign-in] --> SB09[SB-09 Your purchases here]
  SB09 --> SB05
  SB09 --> SB30[SB-30 Buyer site front]
  SB05 --> SB30 --> SB31[SB-31 All purchases]
  SB31 --> SB05
  SB31 --- SB32[SB-32 Sellers]
  SB31 --- SB33[SB-33 Earnings] --> SB34[SB-34 PayPal]
  SB31 --- SB35[SB-35 Account] --> SB36[SB-36 Delete]
  SB31 --- SB37[SB-37 Requests] --> SB05
  SB05 --> SB05a[SB-05a Get help] --> SB05b[SB-05b Request] --> SB05c[SB-05c Messages]
  SB05 --> SB06[SB-06 Cancel] --> SB05
  SB05 --> SB07[SB-07 Move] --> SB05
  P -. footer .-> SB10[SB-10 Program] --> SB20[SB-20 Join] --> SB33
  SB35 --> SB38[SB-38 Signed out] --> SB30
```

| Screen | Ways on | Way back | Never |
|---|---|---|---|
| SB-01 Buy | Stripe; policies; seller's email; Update (shipped); sign-in is **not** offered before paying | The page the buy section sits on | A blank or bare text answer |
| SB-02 Pick a time | SB-01 with the time; other dates; zone box | The page | |
| SB-03 Free download | SB-04 | The page | A payment page |
| SB-04 Check your email | Send it again; Use another email (back to SB-03 with the form kept) | The page | Showing a different answer for a known email (M62) |
| SB-05 Order page | Files, invoice, join, calendar, move, cancel, pay the rest, track, get help (phase 3), policies as they were, seller's email, "See all your purchases" (SB-08 in phase 1, SB-30 from phase 2), before phase 3 "No answer? Tell Levuche" (SB-14 with the order number filled in) | The seller's home when it's open; when closed or offline, no "Back", only "See all your purchases" | A link to a page that says "Not available" |
| SB-05a, b, c | Each other; Write to Levuche when allowed | SB-05 | |
| SB-06, SB-07 | SB-05 with the result; "Pick another time" goes to the buy page | SB-05 | |
| SB-08 Store sign-in | SB-09; Use another email | The page | Saying whether the email bought anything |
| SB-09 Purchases at one seller | SB-05 for each; SB-30 ("Bought from other sellers too?"); SB-33 for shares | The page | |
| SB-10 Program | SB-20; fans' terms | The page | |
| SB-11 Offline, closing, closed, removed | SB-08 or SB-30; SB-14 Report; policies stay readable (SB-13) | none | "Nothing to report" |
| SB-12 Error pages | Try again; the seller's home; SB-30 on the buyer site; a code to quote | Where they came from | Bare text |
| SB-13 Policies | SB-05 when opened from an order; seller's home | same | |
| SB-14 Report | After sending, "I bought something": what happens next, with or without an email left | The page, if live | |
| SB-15 Stop emails | SB-30 "See everyone who emails you" from phase 2 | none | Asking for a sign-in |
| SB-20 Join | SB-33 when joined; SB-34 for PayPal; "Agree and go on" when the terms changed (FL-27); Save my page for a creator with no email | SB-10, or the page | |
| SB-30 to SB-37 | The five tabs reach each other: Purchases, Sellers, Requests (phase 3), Earnings (only with a program), Account | Browser back; every tab is an address | A link into the dashboard, except "Have a site of your own?" on SB-30 |
| SB-38 Signed out | Sign in again; "Sign in with another email" | none | |
| SB-39 Down | Try again; "The links in your receipts still open each order" | none | |

**Before a screen exists.** Until the buyer site is on (phase 2), every link above to SB-30 or SB-31 goes to SB-08 of that seller. Store sign-in is on in production from phase 1, before closing is switched on (M59). Where it can't be offered, the line reads "Look for our newest email about your order, or write to {seller}" with the email, or our contact page when no seller is known. Never the word "sign in" without a link. The same rule for SB-05a before phase 3: the button is "Email {seller}". A link to a screen that is switched off is never drawn.

### B2. Seller

| Screen | Ways on | Way back |
|---|---|---|
| SS-01 Home, "To do" | Each to-do line opens the exact order, booking, dispute, request or setting; a line with a number opens the list with that filter on | Sites |
| SS-02 Start selling | SS-24 Policies **with a "← Back to Start selling" link**, SS-15 Seller details, SS-04, SS-05 | SS-03 |
| SS-03 Overview | SS-08, SS-09, SS-23, each open setup step | SS-01 |
| SS-04 Products | Product sheet; "Add it to a page" (SS-05); SS-06 | SS-03 |
| SS-05 Sale card | SS-04 when a product is missing; SS-02 when setup is missing; SS-06; SS-07 | Editor |
| SS-07 Publish | One fix link for each failed check; the live page | Editor |
| SS-08 Orders | SS-09 | SS-03 |
| SS-09 One order | SS-10, SS-11, SS-16, SS-17, SS-19, SS-20 for the same sale | The list it came from, with its filter |
| SS-10, SS-11 | SS-09 for each row | SS-03 |
| SS-13 Programs | Public program page; SS-24 when terms aren't agreed | SS-03 |
| SS-12 Emails to buyers | SS-15 when the contact email is missing; SS-07 when the site isn't live; SS-18 for who said yes to news (phase 3) | SS-03 |
| SS-15 Tax, shipping, details | SS-02 when opened from setup; SS-04 for a product waiting on a rate | SS-03 |
| SS-14 Payouts, bank | SS-09 for a refund in a payout; Stripe | SS-03 |
| SS-16 Inbox | SS-17, SS-20, a conversation | SS-03 |
| SS-18, SS-19 Buyers | SS-09 | SS-03 |
| SS-20 Dispute | Stripe's list, Stripe's own dashboard, SS-09 to refund when the bank only asks; an admin who can't open either: "Send the facts to {owner}" | All bank disputes, SS-09 |
| SS-21 Close | Each open item; the email to buyers; above it all "Only want to stop selling? Keep your pages" (the editor, M63) | SS-24 |
| SS-22 Closing or closed | What's left; open it again (30 days); SS-08, SS-14, SS-16 | Sites |
| SS-25 Delete account | SS-21 for each site that sold; the buyer site for files and earnings (one deletion, of the whole account, M48) | Account |
| SS-26 Hand over | SS-21 is never forced; offer can be withdrawn | SS-24 |
| SS-23 Emails you get | SS-27 to add someone | SS-03 |
| SS-27 Team | SS-26 for the owner; the role table in words | SS-24 |
| SS-29 Staff | SS-09's facts read only, the request, pause and resume | Staff list |
| SS-28 No site | SB-31; Make a site | none |

## C. Entry points: where each door leads

"Store session" is the cookie of one seller's address (`__Host-levuche_buyer`, 30 days). "Buyer session" is `__Host-levuche_account` on buyer.levuche.com. One never opens the other's address (FL-23 joins them in phase 4). A link that holds an order's key, a sign-in link and "Your purchases" never stand on a creator's own domain: they open on `<handle>.levuche.page` or `levuche.page`, in the site's look (M65). "The seller's address" below means that one.

| Door | Signed out everywhere | Store session only | Buyer session | Creator signed in to the dashboard |
|---|---|---|---|---|
| Receipt button (B-01 and every buyer email), the door `levuche.com/order?order&token` (M91), which sends on to `levuche.page/order` | SB-05 at the seller's address; drawn on levuche.page when the site is offline, closing, closed or deleted | same | same | same. A team member who opens it sees the buyer's view, nothing more |
| Old receipt link after it was replaced (phase 1) | 404, the same page as for any wrong link, with SB-08 or SB-30 (C12) | same, SB-09 | same, SB-31 | same |
| An order link from before the door, on `levuche.page` or `<handle>.levuche.page` | Works as ever | same | same | same |
| An old order link on a creator's own domain | 302 to `levuche.page/order` with the same query | same | same | same |
| Stripe's return address | SB-05, "Confirming" | same | same | same |
| Buy button, ad, shared link, `?ref=` link | The page, then SB-01 | same | same. Nothing is prefilled from the buyer site | Own team: SB-01 looks the same, it doesn't know who is signed in; the press is refused with 10's neutral words. Free claims work |
| Buy link of a closed site | SB-11 closed | same | same | same |
| Store footer "Your purchases" | SB-08 | SB-09 | SB-08 (phase 1 to 3); from phase 4 "Continue as {email}" | SB-08 |
| Order page "See all your purchases" | SB-30 | SB-30 | SB-31 | SB-30, Sign in, then "Continue as {email}?" with "Not you?" on the hosted page |
| buyer.levuche.com typed or bookmarked | SB-30 | SB-30 | SB-31 | SB-30, Sign in, "Continue as {email}?" on the hosted page and one press, no code |
| B-10, B-12 to B-23, B-25, B-27, B-29 (request, return and message emails) | SB-05 at that request, by the order link. B-22 "I didn't do this": a page with one button | same | same | same |
| B-08 (late parcel, phase 1) | the door, then `/order/late`: a page with the two choices; it ends on a drawn page at the same host | same | same | same |
| B-35, B-35b (missed call, phase 3) | `/order/missed` (C55): Pick a new time, which goes on to SB-07, or Get my money back, which asks once | same | same | same |
| B-24 (invoice), B-50 (site closing), B-55, B-55b (new links), B-56c (corrected) | SB-05 | same | same | same |
| B-56a, B-56b, B-56d, B-57, B-57b (email correction) | `/order/email`: a page with one button; the link is the proof | same | same | same |
| F-01 (invited), F-16 (terms changed) | SB-20. F-16 for more than one program: SB-30, then `/earnings/terms` on the buyer site (C57) | same | SB-20; `/earnings/terms` | One press, then the same |
| F-04 to F-06b, F-08, F-14, F-15, F-17 | SB-30, then SB-33 at that program (F-17: SB-34) | same | SB-33 or SB-34 | One press, then the same |
| F-11a, F-11b, F-11c (PayPal email changed) | A page with **Stop this**, no sign-in, while the 72 hours run; else SB-30, then SB-34 | same | SB-34 | One press, then SB-34 |
| A-03 (new sign-in) | SB-30, then `/account/sign-out-everywhere` | same | that page | One press, then that page |
| A-06, A-07 (another email) | The undo page, no sign-in | same | same | same |
| A-09 (account goes on {date}) | SB-30, then SB-36 with **Keep my account** and Save your files | same | SB-36 | One press, then SB-36 |
| A-12 (your copy is ready) | SB-30, then SB-35 | same | SB-35 | One press, then SB-35 |
| F-02, F-03, F-07, F-09 (fan emails) | SB-30, then SB-33 | same | SB-33 | One press, then SB-33 |
| F-10 "Is this your PayPal email?" | Confirm page, no sign-in; the link is the proof | same | same | same |
| F-12, F-13 | SB-30, then SB-34 | same | SB-34 | One press, then SB-34 |
| News email stop link | SB-15, no sign-in | same | same | same |
| Seller emails (S-) | Dashboard sign-in, then the exact screen | same | Dashboard sign-in: a buyer session opens nothing there | The exact screen. No access any more: "You no longer help run this site" + Sites |
| app.levuche.com by a person with no site | Dashboard sign-in | same | same | SS-28 |
| `/affiliates/join/<program>` | SB-20 signed out | same | SB-20; phase 2 says "You're signed in as {email}" | SB-20; own team sees "You help run this site" |
| Report link | SB-14 | same | same | same |

Rules: a deep link kept through sign-in is a path on our own site from a fixed list (with the few queries that list names), never a full address. No email address is ever put in a link. The buyer site is told only `from=order`, so it can say "Use the email you bought with".

## D. Shared rules, true in every flow

A flow's own table repeats one of these only when it does something different.

| Id | Case | What always happens |
|---|---|---|
| R-01 | Pressed twice, or Back and pressed again | Each form carries one key made when it was drawn (hidden field). It goes out as `Idempotency-Key`; the second press gets the first answer. Keys live 24 hours. Buying: C49, whose key is made from **every** field as sent, so a corrected form is a new press |
| R-02 | Two people press at once | Every change is a conditional write on the state that was read (`rev` or status). The second gets 409 and sees the new state with "This changed while you were looking", and who did it. Nothing they typed is lost |
| R-03 | An event is lost | Money facts are always read live from BuildBase, never from Levuche's copy. BuildBase catches Stripe's lost events within the hour (K-05). Levuche's hourly catch-up (C51, :25) reads `SRV/orders?updatedSince=` (C25) from the place it reached last, less 10 minutes, however far back that is, and fills notices, origins and service work |
| R-04 | An event is late, twice, or out of order | The work is done first, each step safe to repeat, and the event is written down last, so a failed one comes again (M66). An event about closing is only a hint: what the seller says now is read and written. A state only moves forward: a late "paid" on a refunded order changes nothing |
| R-05 | The email is late or lost | One row per reader in `marketplace_notices` with a key; taken again by the hourly pass, 5 tries at most (C6); one that fails for good raises L-07; the screen shows the same fact without the email |
| R-06 | A reminder comes due but the thing was settled | The state is read again just before sending. Settled means no email |
| R-07 | Money already moved when something fails after it | The money step is written first and is the truth. The later step is repeated by the job until done. Nobody is asked to pay or refund again; the button is gone while the outcome is unknown. A refund the bank or Stripe **refused** is another thing: "Try again" is then a new try under a new key, made by BuildBase inside the same call (M69) |
| R-08 | The site is offline, closing or closed | Everything about an existing order works at `levuche.page/order` and at the site's own address. Only new orders are refused |
| R-09 | The buyer's account was deleted | The order stays with "Deleted buyer". Nothing can be sent to them. The seller can still refund. Files are closed (M23) |
| R-10 | The seller's owner deleted their account | FL-18. The seller, its Stripe account and its orders stay until the close is final |
| R-11 | A team member was removed, or lost the role, mid-task | BuildBase answers 403 on the next press. The screen says "You no longer help run this site" and leads to Sites. What they typed is shown so they can pass it on. Work already saved stays |
| R-12 | The session ended mid-task | Buyer site and dashboard: sign in, then back to the same screen. Typed text: in the dashboard kept in the browser's session storage; on the buyer site not kept (C41: no store), so a screen that needs a fresh sign-in asks for it before the form is drawn, and nobody types twice. Order links have no session, so nothing ends |
| R-13 | Time zones | Stored in UTC with the zone's name beside a booked time. A page with no script uses the zone Cloudflare gives for the visit and prints its name. An email uses the zone the person picked for a booking, else UTC, named. A deadline is always "date, time, zone" |
| R-14 | Several currencies | Never added together; one line each |
| R-15 | Phone and computer | The same steps, one column. Only what a flow names differs |
| R-16 | Scripts off | Every buyer and buyer-site step works as plain links and forms. Stripe's page, Stripe's parts in the dashboard and the dashboard itself need scripts |
| R-17 | A code word nobody knows (a state from a newer version) | Shown as "Updated" with the date. Never a crash, never a guess |
| R-18 | An AI agent presses | Refused for money, closing, payout details, "Send to the bank", a request's yes or no, and handing over: 403 `AGENT_NOT_ALLOWED` (30-api 9.2, lines A). "A person has to do this. Open it in Levuche and press it there" (M21). It works on the mark BuildBase puts on an agent's session when it is made (`agentClient`, C59, M75); Levuche's own check stays beside it |
| R-19 | Someone else holds the order link | They can do what a guest can. Every change made through it emails the buyer: B-32, B-34, B-10, B-55, B-56b, and B-22 (a request taken back, with **I didn't do this**), B-23 ("I'll wait", "I've sent it"). After 24 hours the link shows the first name, a masked email, city and country, never the card or other orders; the invoice then goes by email to the order's own address, or whole to a signed-in buyer (M64) |
| R-20 | Too many tries | 429 with "Wait a few minutes", drawn (SB-12), the typed text kept |
| R-21 | When a refund is told | "Refunded", B-02, B-03, S-07 and the end of a request wait until the refund has **settled** (`order.refund_settled`, M70). Before that every screen says it "is being sent". Files, booking and share follow the refund at once, as today; if it fails later, files taken for it come back, a canceled call stays canceled (C7) |
| R-22 | Limits | They count the visitor and the order, never our Worker (M71). No app-wide number refuses a sale (M72): caps are per seller and per visitor (C38), the app-wide one only raises an alert |
| R-23 | After a handover | Every list and count of orders, buyers, answers and tips asks by **seller**, never by site (M83) |

## E. Every clock and job

Which job moves which clock is at the end of this section. Names and times are those of 30-api section 7.

| Id | Clock | Length | Starts | Ends or acts |
|---|---|---|---|---|
| K-01 | Checkout stays open, stock and call time held | 30 min | Press on SB-01 | Hold freed, order `expired`. BB |
| K-02 | "Confirming your payment" | reloads twice, after 3 and 10 s | Back from Stripe | Then "Still confirming", no more reloading, **Check again**, and it says we'll email |
| K-03 | A free claim can be sent again | once a minute, 3 a day for each email and product | SB-04 | |
| K-05 | Stripe catch-up | hourly at :17 | | Reads events we missed for open, closing and closed sellers, closed ones for 540 days |
| K-06 | Booking reminders | 1 day and 1 hour before by default; job every 5 min | Booked | B-31. Skipped when it was booked inside that time |
| K-07 | Buyer may cancel, move a call | the creator's rule; new calls start with 24 h and 2 h, 2 moves | Booked | Rule copied onto the order when bought |
| K-08 | Ship by | the seller's own promise, else 30 days | Paid | S-02b 2 days before and on the day; not while a bank dispute holds the money |
| K-09 | Parcel news | daily 07:17 UTC, and the carrier's own events | Shipped | B-07 |
| K-10 | Service due | the product's days | Counted from the payment | S-04b 2 days before; S-04c the day after; LV nightly 03:00 UTC, so up to a day later |
| K-11 | Card refused for the rest of a service | 7 days (`PART_GRACE_DAYS`, os/packages/shared/src/utils/commerce/parts.ts:41), its last day told in B-45 and on SB-05 | First refusal | B-45b 2 days before. Then nothing more is charged. Work delivered: it closes, the seller may keep the deposit (M58). Nothing delivered: the deposit goes back |
| K-12 | Request answer | 7 × 24 h | Request opened | Reminders day 3 and 6; day 7 "Write to Levuche" |
| K-13 | Waiting for the buyer | 14 days | Seller asked something | B-17. Request ends as `resolved`, no reply. Can be reopened for 30 days |
| K-14 | Yes said, not done | 3 days, then a reminder a day, 3 times | `accepted` | S-18 each time, then `escalated`, `why: 'not_done'` (S-19, L-01, and B-18 in the words for a buyer who did **not** write to us) |
| K-15 | Windows to ask (M13); for sending back: the days sold with the line (`lines[].returnPolicy`, C10), never the seller's settings of today | damage or wrong item 14 days after arrival; missing parcel 30 days after the day it should have arrived (`lines[].arriveBy`: the rate's longest days, else 14 days after sending); missed call and "not as described" 14 days, counted for a call from its end | see FL-09 | After it: a question, with no clock, and the line that the law where they live may give more time |
| K-16 | Return parcel | send back by 14 days after the yes; refund within 7 days of arrival | The yes; the arrival | B-29 to the buyer 3 days before the last day; S-16b names the seller's day |
| K-17 | Bank's deadline | the bank's, usually 7 to 21 days | Dispute opened | S-20 at once, S-21 at 72 h before when nothing was sent and S-20 is over 24 h old |
| K-18 | Fan's share held | the program's days, 30 by default and at least 30 | Sale paid | `approved` |
| K-19 | Fan payouts | daily 06:17 UTC, the same run that approves the shares of K-18 | Approved and over the least amount. A program that has ended (closed site once its undo is over, deleted program, ended by its seller) has none (M99) | F-09 |
| K-20 | Confirm a PayPal address | link lasts 48 h | SB-34 | |
| K-21 | Wait after a PayPal address is confirmed, always, the first one too | 72 h | Confirmed | Next payout after it. **Stop this** in F-11b works signed out until then |
| K-22 | PayPal money nobody took | 30 days (PayPal's rule) | Sent | Comes back, F-12 |
| K-23 | Undo a close | 30 days | Close pressed | |
| K-24 | Close is final | the latest of: nothing open, 180 days after the last payment, 30 days after the press. Nothing ever paid for (free only): the first and the last | | S-42. Checked by the hourly pass (C2, `windDown.nextCheckAt`) |
| K-25 | Closing reminder | every 7 days for the first 30 days, then every 30 | Something still open | S-41 (days 7, 14, 21, 28, then every 30), to the admins when the owner is gone; L-04 at 30 days. LV, C43 in the catch-up at :25 |
| K-26 | "Site is closing" email to buyers | 24 h after the press | | B-50. Undo inside 24 h means no email |
| K-27 | Account deletion wait | 7 days | Asked for | A-09, then A-10. BB, every 10 minutes (os/server/src/vendors/bullmq/queue/auth/accountCleanup.ts:64); what still charges is ended first, tried hourly (C19). An owner's sites start closing on the day, not at the press (FL-18a) |
| K-28 | Deleted site that never sold | 30 days | Deleted | Purged. Never a site with `first_order_at` |
| K-29 | Store sign-in link | 15 min, once; 5 asks an hour from one visitor; 10 emails an hour for one address at one seller, 20 over all sellers | SB-08 | Each email has a new link and every link sent works until used or too old. Over the number none goes until the next hour. Links aren't kept, so none can be sent twice |
| K-30 | Buyer site code | 10 min, once; 5 an hour for each email | SB-30 | |
| K-31 | Signed in | 30 days on both | | |
| K-32 | Correct a buyer's email: the new inbox confirms | 24 h, once, inside K-42's 72 | SS-09, or the order's link | Not confirmed: nothing moved (C13) |
| K-33 | Handover offer | 7 days | SS-26 | `expired`, S-72a |
| K-34 | Hand-off into a store | 60 s, once | SB-31 | |
| K-35 | Membership | the paid period + 24 h leeway; unpaid 7 days' grace here (30 at most) | | FL-24 |
| K-36 | Terms change | at least 30 days' notice | S-60, F-16 | S-61 on the day; for fans 30 days more, then the link pauses |
| K-37 | Download link | 5 min | Press on Download | Pressing again makes a new one |
| K-38 | Webhook tries | 5 in about 2.5 min | | Then R-03 |
| K-39 | Answers a buyer gave to a service | 180 days after delivery or refund; never delivered: 180 days after the site's final close or 2 years after the due day, whichever is first | | Deleted, LV 03:00 UTC. Not while a request or bank dispute is open: then 180 days after it ends |
| K-40 | Requests and messages | 3 years after the order's last event | | Text and files blanked, state kept |
| K-41 | Buyer's answer to "it's late" (M57) | First notice with a new day at most 30 days after the ship-by day: no clock, silence means they wait. A later day: until 30 days after the ship-by day. A second or third notice: until the last promised day | B-08 | The day to answer always lies at least 48 hours ahead; with less the notice is refused (C30, `no_time`) and the seller sends or refunds. No answer: the lines not sent are canceled and refunded by the hourly pass, once, `saidBy: 'late_silence'`. The one clock that moves money, because US law asks it |
| K-42 | A corrected email moves the order | 72 h, or at the yes when the receipt had bounced | **The change was asked for** (M98): one start, so the old inbox has 72 hours from its email, whenever the new one says yes | Once the new inbox has confirmed (K-32), the order moves by the hourly pass (M60). The old address can stop it until then |
| K-43 | Put a moved order back | 30 days | The move | The old address presses once and it is back |
| K-44 | Seller missed the call: the buyer's choice (phase 3) | 14 days (`chooseBy`), reminder B-35b 3 days before | The seller's press "I missed it" (`missed.at`, C55), which sends B-35 | No choice: a request `refund` opens by itself, `seller_no_show`. No money moves by the clock |
| K-45 | Selling under old Seller terms (M79) | 30 days | The day new terms begin | S-61 on that day, 7 days before the end, and at the end. Then what's on sale stops until the owner agrees; the rest of the site can always be published |
| K-46 | "I didn't do this" on a request taken back | 7 days | B-22 | Reopens it, and doesn't count as the one reopening |

**Which job moves which clock** (30-api section 7, all UTC)

| Job | When | Clocks and rules |
|---|---|---|
| BuildBase, Stripe catch-up and its steps | hourly :17 | K-01, K-05, K-11, K-35; late parcels K-41; closing K-23, K-24; held and lost notices R-05; bank deadlines K-17; from phase 3 requests K-12 to K-16, K-44, email moves K-42; handover K-33 |
| BuildBase, booking reminders | every 5 min | K-06 |
| BuildBase, shipping | daily 07:17 | K-08 (S-02b), K-09 |
| BuildBase, fan payouts | daily 06:17 | K-18, K-19 |
| BuildBase, clean-up of messages | Sundays 04:47 | K-40 |
| Levuche, catch-up C51 | hourly :25 | R-03, K-25, half-done closes (C43), live products (C50) |
| Levuche, nightly | 03:00 | K-10, K-11's reminder, K-39, used sign-in links of K-29 |
| Levuche, emails to buyers | every 5 min | K-26 |
| None: the time is checked when somebody comes | | K-02, K-03, K-07, K-20, K-21, K-30, K-31, K-32, K-34, K-37, K-43, K-45, K-46 |

Also by those jobs: F-07, F-09 and F-13 as day sums after the payout run (06:17); S-01c at 07:00 UTC (C6: a site has no zone of its own); S-60 to S-62, F-16, S-61 on the day a sale stops (K-45) and pausing a fan who didn't agree (K-36) once a night in C51; an offer nobody answered (K-33) ends in the hourly pass; a call's time after a change of clock rules daily 03:17 (C36).

## FL-01 A creator: first visit to first sale

**Phase** 1 · **Who** a new creator (owner of the site) · **Starts** levuche.com, `/new`, or a free address · **Ends** the first paid order is on SS-08 and the owner has S-01, S-02 or S-03.

| # | Person sees or presses | System does | Msg | Next |
|---|---|---|---|---|
| 1 | "Make your page", then an email and a code, or Continue without an email | BB makes the person; LV makes the site and its workspace with the person as owner | A-01 | 2 |
| 2 | Lands in the editor; adds sections | Draft saved in `sites`, `pages`, `versions` | none | 3 |
| 3 | Menu Selling, or adds a section that sells | SS-02 opens on the first step not done. A creator without an email sees "Add your email first" with a button that saves the page and comes back here | none | 3a |
| 3a | SS-02 step 1, Check your country: picks it | Checked against the countries a seller may be in, before any money, and kept on the site (`sites.seller_country_asked`), so another phone or a teammate sees the same. "Stripe pays sellers in {country}" is all it promises. Not allowed ends here with what still works. An allowed country that is itself blocked for buyers says so (M28) | none | 4 |
| 4 | Step 2: Buy your site | Levuche's own checkout ($9, $29) | Levuche's receipt | 5 |
| 5 | Step 3: reads the Seller terms, ticks 18+, Agree and continue | `consents` row with version, hash of the text, language, fee example; text is in the archive (`legal/<hash>`, C45) first | none | 6 |
| 6 | Step 4: first the legal or business name, person or business, and an address if they like (**Release 1**: BuildBase makes no seller without the name, and its own form has no such field, C54); then the shown name, email, and Stripe's form | Our form keeps the three in `sites.legal` before a seller exists, and hands them to BuildBase's form (`sellerDetails`). `POST WS/selling` makes the seller; `sites.seller_ref` is written (C44); status `onboarding` | none | 7 |
| 7 | Step 5: the name and address of step 4 stand filled in (the address is needed for goods); the email buyers write to | Saved at once, no Publish needed (C50, C27; fixes D40). Each order keeps them as they were at the sale, `sellerAtSale` (M76, C54). A new contact email waits for a code (`contactEmailPending`): until then receipts go without a reply address; the person's own sign-in email counts as confirmed | S-39 with the code | 8 |
| 8 | Step 6: Policies. Each opens in Settings with "Back to Start selling" | Terms, Refund, Privacy; plus Shipping and returns when something ships. A seller's own text goes to the archive only when an order is made under it (`policies/<hash>.json`, M81), never to the locked `legal/` store | none | 9 |
| 9 | Step 7: Add a product: picks a type, name, price | Item in BB, `draft` then `published`. The sheet says "Ready. Now add it to a page" and never "On sale" | none | 10 |
| 10 | Step 8, "Add it to your site": picks the page and section | The sale card (SS-05) shows price, fee split and "I confirm the above" | none | 11 |
| 11 | Put on sale | `POST /api/sites/<id>/sale-card`; `sale_confirmations` row | none | 12 |
| 12 | Publish and put 1 thing on sale | All checks run on the server again; a new version goes live | none | 13 |
| 13 | "{title} is on sale" with the link and **See what buyers see** (SS-06). The own team can't pay on its own site (M19, C4), so no "buy it yourself" | | none | 14 |
| 14 | A buyer pays: FL-02 | `order.paid`; `sites.first_order_at` set once | S-01, S-02 or S-03 | FL-02 |

The step numbers are SS-02's eight. Contact and policies (rows 7, 8) are open from the start; a product (row 9) can be added and saved as a draft as soon as the seller exists (row 6 begun); only "Ready to sell" waits for Stripe. Every done step can be opened again. Stripe may stay "in review": contact, policies and drafts go on, and putting on sale waits.

**What can go wrong**

| Case | What happens | Each person sees | Recovers by |
|---|---|---|---|
| Stripe says "in review" | `in_review`; can't sell yet | "Stripe is checking your details. It's usually minutes, sometimes 1 to 2 days." Contact, policies and product drafts stay open | S-32 when it takes longer; `seller.status_changed` → S-34; To do line goes |
| Stripe refuses for good | `rejected`, final for this site | "Stripe can't open an account for you. They don't tell us why. Write to Stripe at support.stripe.com, or to us." S-32 says it too. The site stays. No Start again button | Staff (SS-29). A new site has a new seller |
| The country isn't on the list | No seller is made; the answer is kept | "Stripe can't pay sellers in {country} yet", links and pages stay usable. SS-02 opens on that answer with Pick another country. The sale card and Publish say the same with **Take it off the page** or a link to a shop elsewhere, and never send them back to SS-02 | One press on SS-07 takes the section off, and the page publishes |
| An admin opens SS-02 | Only the owner may agree and connect | "Ask {owner}, the site's owner, to set up selling", with a copy-link button | Owner opens the link |
| Whoever set up selling has left the team | What's on sale stays on sale; changes to what is sold can't be published (`needsHolder`) | "You can't change what you sell yet. {name} set up selling and has left." Admins: "Ask {owner}" | Owner: Agree again on SS-02 |
| Owner and admin edit the same product | R-02 | The second sees the newer price before saving | Save again |
| Payments ready, product missing on the sale card | | "Add a product" → SS-04, never SS-02 | |
| Terms changed between step 5 and Publish | Publish refuses the sale part only; everything that sells nothing goes live (M79) | FL-27 | Agree |
| A policy is unpublished later, or Stripe restricts the seller | Buying stops; SB-01 says "Not taking orders right now" | Seller: S-33 at once when Stripe restricts, S-38 when one product's policy or rate is missing (C50, within the hour), To do line with the fix link (fixes D21) | Fix; S-34 |
| Browser closes in Stripe's form | Seller row stays `onboarding` | Step 4 says "You've started. Stripe kept what you filled in." with **Carry on** | Same button |
| Two sites by one person | Each site is its own seller | SS-02 offers "Add a page to {site}" before "Make another site" | |

**Phone**: Stripe's form opens full screen; the sale card is a sheet over the editor. **Computer**: steps beside a picture of the page.

**Done when**
- A new person gets from `/new` to a live product in one go, and every step not finished is one press away from SS-01.
- A text change on a page without selling changes publishes with old terms, and with the holder gone.
- Coming back from Settings after writing a policy lands on SS-02 at the next step.
- With Stripe in review, Publish works for the page and says what waits.
- The first sale sends exactly one email to each owner and admin.
- An admin can't agree to terms or open Stripe's bank form, also by calling the route directly.

## FL-02 A guest buys

**Phase** 0 repairs, 1 the rest · **Who** anyone, no account · **Starts** a Buy button, ad or shared link · **Ends** the order page says it's theirs and the receipt is sent.

### Steps, all types

| # | Person sees or presses | System does | Msg | Next |
|---|---|---|---|---|
| 1 | Buy on the creator's page. A sold-out card says so and has no button | `GET /buy/<block>`: site live, selling on, seller can sell, confirmed version, policies there, country allowed | none | 2; call: SB-02 first |
| 2 | SB-01: name, email, what the type asks, price, "Any tax is added before you pay.", terms sentence | Form key made (R-01). Nothing is stored yet | none | 3 |
| 3 | Continue to payment | `POST /buy/<block>`: same-site check, 10 presses a minute, fields, stock, slot, team check (C4), country. Then `SRV/guest/items/{id}/checkout` with the key (C49: a hash of the whole form as sent, so a corrected name, tick or answer is a new checkout) and `metadata` (C25), `buyerIpCountry`, `ref` code. Order row `open`, `taxRecord.responsible`, `ruleVersion` written (M11) | none | 4 |
| 4 | Goes to Stripe | LV writes after BB answered, all by order id: `order_origins` (site, version, section, policies, `locale`; C44), `buyer_consents`, tip message, service answers | none | 5 |
| 5 | Stripe: card, address, shipping, tax. Pays | Stripe charges on the seller's account; the fee is Levuche's | none | 6 |
| 6 | SB-05 "Confirming your payment" (K-02) | `checkout.session.completed` → BB: `paid`, grants made, `buyerPlace` (goods: the shipping address first), tax lines and `sellerAtSale` (M76) filled once, `order.paid` sent | B-01 to the buyer; S-01, S-02 or S-03 to owner and admins | 7 |
| 7 | "Thanks, it's yours", files, invoice, seller's name as sold and contact, "Save this page's address: it opens your order" | LV: `first_order_at` set if empty (C44) | none | FL-04 |

### What differs by type

| Type | Before paying | After paying | Buyer's email | Seller's email |
|---|---|---|---|---|
| Download | nothing more | Files open at once | B-01 | S-01 |
| Pay what you want | Amount box, least and most shown | as above | B-01 | S-01 |
| Tip | Amount, private message up to 300 letters | "Thanks for your support" | B-01 tip | S-01, "They left you a message" |
| Call, paid or free | SB-02: zone, day, time, held 30 min (K-01); "Under 18? A parent or guardian has to book this for you" on SB-02 and SB-01 | FL-13. A free call skips Stripe | B-01 call (B-30) | S-03 |
| Shipped | Options, how many, country, Update draws the price again; address and rate on Stripe | FL-12 | B-01 shipped | S-02 |
| Service | Package, up to 5 questions, deposit line | FL-14 | B-01, or B-41 for a deposit | S-04 |
| Ticket, membership, course (5) | FL-25, FL-24, FL-26 | same | B-90, B-80, B-95 | S-01 |

**Several items.** One checkout holds one product, with a number of units and options. There is no cart (M22 for the buyer site; the same on creator pages, set here). BuildBase can hold up to 10 lines in one cart, so SB-05, refunds and requests are written for several lines from the start.

**Guest and signed-in.** The steps are the same. Someone with a buyer or store session is not prefilled (set here: a shared computer must not show an email). The order joins their account by the email they typed (FL-05).

**What can go wrong**

| Case | What happens | Each person sees | Recovers by |
|---|---|---|---|
| Pressed twice, or Back then again | Same key, same checkout, one order | The same Stripe page | |
| Two tabs, both paid | Two real orders | Both orders. SB-01 says nothing about an earlier purchase: we keep no such cookie, and saying it by the email typed would tell a stranger | FL-06, "I bought it by mistake"; before phase 3 "Email {seller}" |
| Last one, two buyers | The first checkout holds it 30 min | The second: "Sold out" | Hold ends, it's back |
| The time was taken meanwhile | 409 `SLOT_UNAVAILABLE` | SB-02 "That time isn't free any more. Pick another", form kept | |
| Price changed while the form was open | The press compares with what was shown | SB-01 again with "The price changed", "It's {price} now. Check it, then go on." | Press again |
| Stripe page left open past 30 min | Order `expired` | Stripe says it ended; its link leads to SB-01 with the form kept one hour | |
| Card refused | Stripe asks for another card; order stays `open` | Stripe's words | |
| Paid, browser closed | R-03 | B-01 arrives | Receipt |
| Stripe's event is late | K-02, then K-05 within the hour | "Still confirming your payment", "Don't pay again." | Turns paid by itself |
| Amount paid differs from the order | Not marked paid (os: orders.service.ts:2440) | Buyer: that we're checking the payment, not to pay again, and that we'll write | `order.payment_mismatch` (C7): L-05 to Levuche staff at once, the order shows on SS-29; refund by hand the same day |
| Address outside where it ships, or country refused after paying | Refunded by itself | SB-05 says why | B-04 or B-05; S-07 to the seller |
| Not sold in this country | Refused at step 1 or 3 | "Not sold where you are." No reason code | FL-28 |
| BuildBase slow or down | FL-29 | 50 SB-01, payment can't start (nothing was charged), form kept | |
| Server key limit reached | 429 from BB (C26 makes it rare) | 50 SB-01, one quick check, form kept; one quiet retry when the wait is 3 s or less | |
| Someone starts far too many checkouts | Limits for each seller and each visitor, with one check for people on top (C38). The app-wide number only raises an alert (M72) | One check, and the line "Wait 60 seconds, then try again." On a creator's own domain the check stands one press further, on `<handle>.levuche.page` (10 SB-01). Seller: a To do line | Runbook in 40-infra 12 |
| Own team pays | 409 `BUY_OWN_ITEM` | 10's neutral words: the page doesn't know who is signed in, and saying it by the email typed would tell a stranger who is on the team | |
| Seller blocked this buyer | 403 | "Not taking orders right now." Never says blocked | |
| Close pressed while the buyer is on Stripe | BB ends open Stripe pages (C2); one paid in that second still counts | Buyer: a normal order, then B-50 | The seller must deliver or refund: it shows in "What's left" |
| Site offline or seller paused meanwhile | The open Stripe page may still be paid within 30 min; it's a valid order | Normal | |
| Section or page removed while the buyer pays | FL-30 | Normal | |
| Owner deletes a never-sold site while a buyer is on Stripe's page | Deleting first ends open Stripe pages and archives the items at BuildBase; no answer from BuildBase, nothing is deleted. One paid in that second gives the site its `first_order_at` and turns it into a closing site | Buyer: a normal order | FL-18b |
| Email typed wrong | Money taken, order fine | The order page is open in their browser: "A receipt is on its way to {email}.", and "Not your email, or nothing came? Save this page's address: it opens your order." and to write to {seller}. Once the mail has bounced it says so | FL-20 |
| Email in an app's own browser (Instagram) | Works; the bar is 10's section 1.1 | Words before and after paying: 50 | |
| `news` yes ticked | `buyer_consents` kind `seller-news` by seller id, only once paid | | SB-15 |

**Phone and computer**: one layout, 10 SB-01.

### States of an order

`checkout` and `paymentStatus` are two fields in BuildBase; the page draws one word.

```mermaid
stateDiagram-v2
  [*] --> Open: Continue to payment
  Open --> Expired: 30 minutes, or left
  Open --> DepositPaid: a deposit is paid
  Open --> Paid: paid in full, or free
  DepositPaid --> Paid: the rest is paid
  DepositPaid --> Unpaid: work delivered, rest refused, 7 days pass
  Paid --> PartlyRefunded
  PartlyRefunded --> Refunded
  Paid --> Refunded
  DepositPaid --> Refunded: nothing delivered, or the seller refunds
  Paid --> Disputed: bank dispute opens
  PartlyRefunded --> Disputed
  Disputed --> Paid: seller wins
  Disputed --> LostToBank: seller loses
  Expired --> [*]
  Refunded --> [*]
  LostToBank --> [*]
```

"Disputed" is a layer over the paid states: after a win the order goes back to what it was, partly refunded included. When the bank only **asks** (an inquiry), the order isn't `Disputed`: nothing is held and a refund is possible (M68). `Refunded` is drawn as "is being sent" until the refund has settled (M70). An order is `Unpaid` only after delivered work whose rest was refused for 7 days: the work closes and the deposit may stay with the seller (M58); the buyer read that beforehand. With nothing delivered the deposit goes back.

**Done when**
- With scripts off, a download, a tip and a free call can be bought on a phone.
- The same form pressed three times gives one order and one Stripe page.
- Every paid and free order has `buyerCountry`, `buyerPlace`, `taxRecord`, an `order_origins` row and a seller id.
- Killing the webhook for an hour still ends with "paid", the receipt and one seller email.
- Three presses with a name corrected in between: one order for each different form that was paid, never a 422.
- No step answers with a blank page or bare text.

## FL-03 A free download

**Phase** 1 · **Who** anyone, team members too (M19) · **Starts** "Get it free" · **Ends** the emailed link opened SB-05.

| # | Person sees or presses | System does | Msg | Next |
|---|---|---|---|---|
| 1 | SB-03: name, email, Get it free | `POST /buy/<block>` as a claim; 2 a minute per email and section; BB checks one claim per buyer | none | 2 |
| 2 | SB-04: "We sent the link to {product} to {email}." The address is shown only on the answer to this press, never on a plain visit to `?claimed=1` (set here) | Order with total 0, `paid`; country from the request, source `ip`, no address asked; `order_origins`, `first_order_at` and a yes to news are written before the answer, also when the file goes by email | B-01 free | 3 or 4 |
| 3 | Opens the email, Get your file | SB-05 by the order link; grant opens the file | none | FL-04 |
| 4 | Send it again | Same receipt again, K-03: `POST /buy/<block>/resend` (C42) → `SRV/orders/{id}/receipt/resend` (C13) | B-01 again | 3 |
| 5 | Wrong address? Use another email | Back to SB-03, name kept | none | 1 |

The seller gets no S-01 for it, only the daily S-01c if they turned it on (it starts off); the claim shows in SS-04's count and SS-08 under "Free".

**What can go wrong**

| Case | What happens | Each person sees | Recovers by |
|---|---|---|---|
| Claimed before with this email | No new order | The **same** SB-04 as a first claim, word for word, and the receipt is sent again when K-03 allows (M62). A press within a minute of the last one: "We just sent it", and it isn't counted | |
| Claimed as a guest, then again after making an account | One claim per email and per person; the move counts both (31: `rekeyBuyer`) | Same as above | |
| Typo in the address | The email bounces or goes to a stranger | SB-04 shows the address and "Use another email" | Step 5. A stranger gets a free file: accepted |
| Free product later gets a price | Old claims keep their file | | |
| The product is removed | Claimed orders keep the files | SB-05 as before | |
| Seller asks who claimed | SS-08 shows name and email. `mayEmail` stays "No": a claim is not a yes to news | | |
| Asked for from a country that's blocked for paid | Free is allowed in India, Brazil and Mexico, as today. Not in the EU, the UK, the Isle of Man or Monaco until phase 6; never in Cuba, Iran, North Korea (M61, app/src/lib/selling/buyer-countries.ts `NOTHING_PAID`) | | |

**Done when**
- SB-04 for a new email and for a known one can't be told apart.
- "Send it again" works three times, then says to wait until tomorrow.
- A free order can't be refunded, and Get help says "Nothing was paid" with "Ask {seller} a question".

## FL-04 A buyer comes back

**Phase** 1 receipt and store, 2 buyer site · **Who** a buyer, signed in or not · **Starts** the receipt, the store, or buyer.levuche.com · **Ends** the order is open.

### a. By the receipt (always works)

| # | Person | System | Next |
|---|---|---|---|
| 1 | Presses the button in B-01, years later too | The door `https://levuche.com/order?order&token` answers 302 to where order pages stand today, `levuche.page` (M91): no page, no script, no log of the key. If browsers ever call `levuche.page` dangerous because of a stranger's page, only the door's target changes. There: checks the token (key ring first, then the old secret) | 2 |
| 2 | nothing to press | Site open: 303 to `<handle>.levuche.page/order`, in the site's look, never to a creator's own domain (M65). Offline, paused, closing, closed, deleted or not found: drawn right there with every action (M3). A press made on `levuche.page` ends on a drawn page there, never on another host, except Stripe's | 3 |
| 3 | SB-05 | Reads the order live; files, booking, parcel, service, policies as they were. More than 24 hours after the order the link alone shows a masked email, first name, city and country; the invoice row is "Email me the invoice" (M64) | end |

### b. Lost the receipt, one seller (phase 1, on in production before closing is, M59)

| # | Person | System | Msg | Next |
|---|---|---|---|---|
| 1 | "Your purchases" in the footer → SB-08, types their email | Same answer for every email | A-02 only if they bought there | 2 |
| 2 | "Sign in" in the email, then Continue | Link used on the press, not on opening, so a mail scanner can't burn it (K-29) | none | 3 |
| 3 | SB-09 | `SRV/buyers/orders` for that seller, on `<handle>.levuche.page` | none | SB-05 |

### c. From several sellers (phase 2)

| # | Person | System | Msg | Next |
|---|---|---|---|---|
| 1 | buyer.levuche.com, signs in: FL-05 | | A-01 | 2 |
| 2 | SB-31, one list, newest first, the seller's name on each row, 20 a page, search over 20 | `GET ME/orders?status=held` (C8), names and pictures from `STORES` (C40). A seller's name leads to that seller's orders alone; SB-32, the page of sellers (`GET ME/sellers`), is built when asked for (M96) | none | 3 |
| 3 | "Get your files" | `/open/<id>` (C41) reads that one order's `orderUrl` and answers 303, only to `levuche.page` or a host ending in `.levuche.page` (the address BuildBase gives is the door's, M91; the Worker skips that hop); one trail row a day for each person and order (`order.link_given`) | none | SB-05 |

**What can go wrong**

| Case | What happens | They see | Recovers by |
|---|---|---|---|
| Bought with another email | Not in the list | "Nothing here yet." and "Used another email? Sign in with it" | FL-21 from phase 4 |
| Bought before the account existed | Joined on this read (FL-05) | "We found 3 orders made with {email}." | |
| More than 5 asks in an hour from one visitor, or 10 emails for one address at this seller | No more email until the next hour; the ones sent still work (K-29) | "We've sent the last few links already. Look for the newest one." Same words for unknown emails | An hour |
| Link opened on another device | Works there; signs in there | SB-09 on that device | |
| Link older than 15 min, or used | refused | "This link doesn't work any more" + the email box | |
| The site changed address | Old address leads to the new; the store cookie doesn't follow | Sign in once more | |
| Own domain lapsed, or its owner points it elsewhere | The receipt never went there: its link is our door, which opens levuche.page (M65, M91). Old order links on the own domain are sent to levuche.page while it is ours | SB-05 | |
| Seller list can't be read | R-08, FL-29 | Orders without pictures, seller's name from the order | |
| File removed or replaced | Old buyers get every version up to theirs and newer ones | "Updated {date}" or "We can't open this file right now" + Get help | FL-09 |
| Download limit used up | 403 | "You've used every download of this file" + Get help | Seller raises it, or sends a file |
| Refunded in full | Files closed; "is being sent" until it has settled (M70) | "This order was refunded" + amount and date | |
| Account deleted | R-09 | SB-05 with date, product, amounts and "This order's account was deleted", "Its files no longer open." No name, email or address | none |

**Done when**
- One receipt link, through the door, opens the order in each of: open, offline, paused, closing, closed, deleted, purged site, and every button on it works.
- No answer of ours holds an order's key in an address outside levuche.page and the door at levuche.com/order, and the door's log lines hold none.
- SB-08 answers the same, in the same time, for a buyer and a stranger.
- A buyer with orders from two sellers reaches either order in two presses from SB-31.

## FL-05 First sign-in at the buyer site, old orders joined

**Phase** 2 · **Who** a buyer, fan or creator · **Starts** SB-30 · **Ends** SB-31 lists every order made with the proven email.

| # | Person sees or presses | System does | Msg | Next |
|---|---|---|---|---|
| 1 | SB-30: Sign in. The email is typed on BuildBase's hosted page: Email me a code | Buyer Worker starts sign-in with the **buyer client** (`access: 'buyer'`, C9), `state` in a sealed 10-minute cookie (C41). PKCE only if BuildBase takes it beside the client's secret (M35), then the hosted page | A-01 | 2 |
| 2 | Types the 6 digits | BB proves the email, makes the person if new. Welcome email A-04 is off for this client | none | 3 |
| 3 | nothing to press | `/api/auth/callback` swaps the code, checks that the session says `access: 'buyer'`; the session id is sealed into `__Host-levuche_account`; 303 to the kept path | none | 4 |
| 4 | SB-31 "Signed in as {email}" | First read runs the join: guest orders, files, gifts, seats, bookings, memberships of that email move to the person; from phase 3 also requests, messages, coupon uses (`rekeyBuyer`) | none | 5 |
| 5 | "We found {n} orders made with {email}." once | | none | FL-04c |

**Someone already signed in as a creator in this browser**

| # | Person | System |
|---|---|---|
| 1 | SB-30: Sign in. The hosted page shows "Continue as {email}?", Continue, "Not you? Use another email" | Shown whenever BuildBase remembers a sign-in. We never go straight through (set here: they must see whose purchases will open). It can only be asked on the hosted page: SB-30 never reads the dashboard's cookie (10-screens-buyer 7.4). Today BuildBase sends a signed-in person **straight through** (40-infra 3.4), so that page has to be built there first, and seen on dev (60, UN-09): it blocks phase 2 |
| 2 | Continue | A new session for the buyer client; no code. The dashboard session isn't used, read or changed |
| 3 | Not you? | Ends the remembered sign-in, asks for an email. The dashboard session of the other person stays until they sign out there; the page says so |

**Signing out** (SB-35 → SB-38): our cookie is cleared first, then the BuildBase session and the remembered sign-in end. The dashboard stays signed in. "Sign out everywhere" ends every session of the person, dashboard included, **and** the sign-ins at each seller's address: `StoreSessions.endAll` (C58) writes a row for each proven email, and a store cookie older than it is refused. It says so before the press, and from phase 3 offers "Also make new links to all your orders" (FL-20d).

**What can go wrong**

| Case | What happens | They see | Recovers by |
|---|---|---|---|
| The join stopped halfway | Each part runs again on the next read, and for everyone nightly | Orders appear, at worst files a moment later | By itself |
| Order made as a guest **after** signing up | Joined on the next read, at most once a minute | SB-31 after a reload | |
| Two devices sign in at once | Two sessions, one join | Same list | |
| Code typed wrong 5 times | That code ends | "Too many tries. Wait a few minutes, then ask for a new code." | |
| Callback opened twice | The second finds the code used | If a session cookie is there, go on; else SB-30 | |
| Cookies off | Can't stay signed in | "Your browser didn't keep you signed in. Allow cookies for this site, then try again." Receipts' links still work | |
| Person blocked by Levuche | 403 | "This account can't sign in. Write to us." | Staff |
| Buyer session sent to a creator route | 403 `CLIENT_NOT_ALLOWED` | nothing | A test |
| Seal secret changed | Every cookie is unreadable | SB-30, "You've been signed out. Sign in again and you'll come back here." | |
| BuildBase ended the session | 401 on the next read | Cookie cleared, SB-30, then back | |

**Phone**: the code box takes the code from the message (`autocomplete="one-time-code"`). The person may leave for their mail app: coming back must show the code box, not the email box. That the hosted page does so is INFERRED: try it on a phone on dev.

**Done when**
- Two guest orders from two sellers with one email are both listed after the first sign-in.
- A creator signed in to the dashboard opens buyer.levuche.com and sees their email before anything else.
- After "Sign out" the Back button shows no purchases.
- The buyer session answers 403 on `/workspaces`, `ME/sales`, `ME/selling`, `ME/items` and `ME/billing`, and on changing the account's main email (C9).

## Requests in general (FL-06 to FL-09)

One path, four kinds. FL-06 tells it in full; FL-07 to FL-09 say only what differs.

**States of a request** (`marketplace_requests.state`, M12, M37)

```mermaid
stateDiagram-v2
  [*] --> open: buyer sends it
  [*] --> escalated: the site is closed for good
  [*] --> open: opened by the system, a cancel's refund failed or a missed call unanswered
  open --> waiting_buyer: seller asks something
  waiting_buyer --> open: buyer answers
  waiting_buyer --> resolved: 14 days silent
  open --> accepted: seller says yes
  waiting_buyer --> accepted
  accepted --> resolved: refund, cancel, return or file done
  accepted --> escalated: not done after 3 days and 3 reminders
  accepted --> declined: a return came back and the seller turns the refund down, with why
  open --> declined: seller says no, with why
  waiting_buyer --> declined
  declined --> escalated: buyer writes to Levuche
  open --> escalated: 7 days, buyer writes to Levuche
  escalated --> accepted: seller says yes after all
  escalated --> resolved: Levuche decides
  open --> withdrawn
  waiting_buyer --> withdrawn
  accepted --> withdrawn: only while the try failed, a return until it's sent
  declined --> open: buyer reopens within 30 days, once
  declined --> resolved: 30 days of nothing
  resolved --> open: only after no reply, within 30 days, once
  resolved --> accepted: the refund bounced days later
  withdrawn --> open: I didn't do this, within 7 days
  open --> on_hold: the bank takes the money
  waiting_buyer --> on_hold
  accepted --> on_hold
  escalated --> on_hold
  on_hold --> open: dispute won or withdrawn
  on_hold --> resolved: dispute lost
  resolved --> [*]
  withdrawn --> [*]
```

An inquiry, where the bank only asks, puts nothing on hold (M68): the seller may refund, which usually ends it. `accepted` turns into `resolved` only when the refund has **settled** (M70). `on_hold` goes back to the state it came from (kept in `events`); the drawing shows only `open`. A full refund made any other way ends every live request on those lines as `resolved`.

**The clock.** K-12 starts when the request is saved. It stops in `waiting_buyer`, `on_hold` and `accepted`. When the buyer answers, it goes on with what was left, at least 2 days. A clock never moves money (M13). At the deadline nothing closes: the buyer gains "Write to Levuche" and the seller stays able to answer.

**One yes, one call** (M69). The seller's yes is `POST WS/requests/{id}/accept` and nothing else. BuildBase itself makes the refund, the cancel, the move, the return's approval or the file, through its own services, under a fixed key for each try, and answers `{ request, result }`. "Try again" is the same call again; after a refused refund BuildBase takes a new key inside. An order paid in parts is refunded one payment at a time, newest first, inside that one call, always by amount: BuildBase takes lines only for a payment in full, and the lines close when all that was paid is back (C10). For an order paid in one go the seller may tick lines (`lines`), and those close, or name one smaller `amount`, which is split over them and closes none.

**Opened by the system.** The panel says the refund didn't go through (or the call was missed) and until when the seller has to settle it. It never says the buyer asked, and has no "Take it back". No B-10.

**One live request for each bought line.** A request may hold several lines. A second ask with the same reason about a line that has a live one is added to it (200, not 201) and doesn't restart the clock. A request that was turned down doesn't block an ask with **another** reason: it ends as `resolved`, and the new one gets its own 7 days. Limits: 5 new requests a day for each order, 20 a day for each buyer, 1 escalation for each opening of a request.

**Reasons** (M38), one list for every kind: `not_received`, `not_working`, `not_as_described`, `damaged`, `wrong_item`, `by_mistake`, `changed_mind`, `cannot_attend`, `seller_no_show`, `charged_wrong`, `other`. Which screen words send which one: 10-screens-buyer, SB-05a.

**Files** (M39): up to 5 with a request or message, 25 MB together, scanned.

**Which choices show on SB-05a**

| Choice | Shown when | Kind |
|---|---|---|
| Something's wrong with it | Inside K-15 for that line, or a service past its due day, or a parcel not arrived by its day | problem |
| I'd like a refund | Paid, not fully refunded, the bank hasn't taken the money, and inside the later of 14 days after delivery and the seller's own refund window copied at purchase | refund |
| I'd like to send it back | Shipped line, delivered, inside the return window sold with the line, when the seller took returns then; for damaged, wrong or not as described 14 days after arrival, also when they take none | return |
| I'd like to cancel | Call to come past its own cancel limit, service not delivered, goods not sent, membership | cancel |
| Just a question | Always, no limit of time | opens SB-05c, no clock |

A choice that is closed only by time doesn't vanish: it stays as text with the day it ended, "You can still ask {seller}, and they decide", and that the law where they live may give them more time (C10 `options.closed`).

Free orders and tips: only "Just a question"; a tip adds "Tipped by mistake?" which is kind refund for 14 days. A site whose close is final: "Email {seller}", and a request goes to Levuche at once (`escalated`, `why: 'seller_closed'`, C10; staff are reminded with L-01 after 3 days), because no one is bound to answer inside 7 days any more (set here).

## FL-06 Request: a refund

**Phase** 3 (C10). Before it (phase 1 and 2) the button "Email {seller}" stands in this place, then FL-10 · **Who** buyer by order link or signed in; owner or admin answers · **Starts** SB-05, Get help, or SB-31 row menu · **Ends** `resolved`, `withdrawn` or `declined` with no further step.

| # | Person sees or presses | System does | Msg | Next |
|---|---|---|---|---|
| 1 | Buyer: Get help with this order → I'd like a refund | SB-05a from the live order: lines with their paid amounts, the seller's rule as bought | none | 2 |
| 2 | Picks the lines (all ticked), why, writes up to 2,000 letters, up to 5 files, 25 MB together | Uploads through the thread's route, scanned | none | 3 |
| 3 | Sees "{seller} has until {deadline} to answer. Your money doesn't move until they say yes." Send to {seller} | `POST ME/orders/{id}/requests` or `GUEST/orders/{id}/requests` (C10) with key. Row `open`, `clock.answerBy` | B-10 to the buyer; S-10 to owner, admins, shop helpers | 4 |
| 4 | Seller: opens S-10 → SS-17: what they wrote, order, rule, "They told you in time." when something was missing, broken or not as described | `GET WS/requests/{id}` | none | 5a to 5d |
| 5a | Say yes and refund: amount (whole or part), Refund {amount} | One call: `POST …/accept` `{do:'refund', lines: [{lineKey, amount}]` or `amount, seenRefunded}` with its key → `accepted`, and BuildBase makes the refund itself (M69). An order in parts: one refund for each payment, newest first, still one press and one email | none | 6 |
| 5b | Ask {buyer} something | `/reply` with `ask: true`, `waiting_buyer`, clock stops | B-13 (no B-20 beside it) | 7 |
| 5c | Turn it down: why is needed | `/decline`, `declined` | B-12 | 8 |
| 5d | Nothing | K-12 | S-11 day 3, S-12 day 6 | 9 |
| 6 | Seller: "{amount} is being sent back. We tell {buyer} when it has gone." | The last refund settles (`order.refund_settled`, M70) → `refundIds`, `resolved` | B-02 or B-03 with "said yes to your request"; S-07 to the others on the team | end |
| 7 | Buyer answers on SB-05b | `/reply`, `open` | S-15 | 4 |
| 8 | Buyer reads the reason: Ask again (reopen, once, 30 days), sends a message (SB-05c, no clock), leaves it, or Write to Levuche | `/reopen` or `/escalate` | S-10 again, or L-01, B-18 to the buyer, S-19 to the seller | 4 or 10 |
| 9 | Day 7: buyer sees "Write to Levuche"; the seller can still answer | the job | B-14, S-13 the same hour | 4 or 10 |
| 10 | FL-09 part b | | | |

**Guest and signed-in.** Same form, same words. A guest is "You're writing as {email}". Someone signed in also finds it on SB-37. When a guest signs in later, the request moves with the order; the link still opens it.

**What can go wrong**

| Case | What happens | Each person sees | Recovers by |
|---|---|---|---|
| Sent twice | One row (R-01, and the unique index) | "{seller} has your request." | |
| Owner and admin answer at once | The first wins; the second gets 409 before any money call | "{teammate} already answered this" and the answer | |
| Yes is saved, the refund is refused (balance too low, Stripe down) | Stays `accepted` with `trouble: 'refund_failed'`; K-14 | Seller: "That refund didn't go through: {reason}. {buyer} hasn't been told." Try again. Buyer: "{seller} said yes, but the refund didn't go through yet. They've been told." | Try again: `accept` again, also by a teammate or after a reload; a new key inside. S-08; S-18 by K-14, then `escalated` |
| Stripe's answer is lost | Refund `pending`; the button is replaced by "Checking with the bank" | both as above, and no "Refunded" yet | The job asks Stripe |
| Refund bounces days later (closed card; Stripe says `failed` or `canceled`) | `order.refund_failed` (C7); the request goes back to `accepted` with `refund_failed`. Also when it was already `resolved` (C10, table of states). Files that were taken for this refund open again | S-08; buyer: B-09 "You're still owed {refund}", and the line on SB-05 | Seller settles by message; Levuche can't pay. **I paid them another way** on SS-09 ends the to-do and is shown to the buyer (`settledOutside`) |
| No refund can be made at all: Stripe ended the seller's account, or the payment is too old | 422 before any refund row exists | Seller: "Stripe closed your account, so we can't send refunds from here." or "This payment is too old to refund.", with **I paid them another way** in its place (`POST WS/sales/{id}/settled-outside`, C53) | The same press ends the to-do and the request, and a closing site can close |
| Buyer takes it back while the seller presses Refund | Refund written first wins. An `accepted` request can be taken back only while its last try failed (`act.state: failed`), a return until it's sent; else 409 | Buyer sees "is being sent back" | |
| Taken back by someone else with the link | `withdrawn`; B-22 to the order's email | Buyer: **I didn't do this** reopens it for 7 days, and doesn't use up the one reopening (K-46) | By the buyer |
| Part refund where the buyer asked for all | `resolved` with the amount | B-03; "Not what you asked for?" starts a **new** request for the same line: the old one is ended, so the line is free | New request |
| Several lines, one refunded | Those lines end access; the others stay. The request is resolved only for what it named | SB-05 shows each line's own state | |
| Already part refunded by another person | `seenRefunded` differs → 409 `ORDER_STATE_CONFLICT` | "Someone already refunded {amount}. {left} is left." | Choose again |
| The buyer goes to their bank | The money is taken: `on_hold`, FL-11. The bank only asks: nothing is held | Taken: seller "Don't refund it now.", buyer B-16. Asked: seller "Refund now, or explain."; buyer on SB-05 "They can still refund you", no B-16 | |
| Shop helper opens it | May ask and turn down, not refund (M44) | "Only the owner and admins can refund or cancel. Ask them" leaves a note only the team reads (`team-note`, C10); S-15 to owner and admins | |
| Helper removed mid-answer | R-11 | | |
| Buyer deletes their account | Blocked while the request is live (FL-19) | | |
| Seller closed the site | Works the same until the close is final | "{seller} is closing their site but still answers for your order." | |
| Fan's share | Refund voids or takes back the share by its part | F-08 | FL-15 |
| Email not delivered | The state is on SB-05, SB-37, SS-16 | | R-05 |

**Phone**: SS-17 shows the ask first and the three buttons in a bar at the bottom; the order folds below. **Computer**: order at the side.

**Two weeks of silence** (K-13): B-17 "Your request is closed", with Open it again until {date}.

**Done when**
- A guest and a signed-in buyer both ask, and the seller's yes ends with the money sent, one email each and the request closed.
- With Stripe refusing the refund, the buyer is never told it was refunded; after money is added, Try again sends exactly one refund.
- With Stripe holding the refund as pending, no "Refunded" is said anywhere until it settles.
- A deposit order with two payments is refunded in one press, two refunds, one email.
- Of two files asked for, one is paid back: its file closes and the other still opens.
- Day 3, 6 and 7 emails go once each, and none goes after an answer, tested with a moved clock.
- Two team members pressing Yes and No together give one result.

## FL-07 Request: sending something back

**Phase** 3 (app#403 becomes this) · **Starts** SB-05a "I'd like to send it back" · **Ends** refunded, or turned down and left.

| # | Person sees or presses | System does | Msg | Next |
|---|---|---|---|---|
| 1 | Buyer picks lines and how many, why. Sees "You have until {date}", who pays for the way back (both as sold with the line, `returnPolicy`), and, for a change of mind, that what they paid for shipping isn't part of the refund | Request `return` written first, then `marketplace_returns` `requested`, then `returnId` on the request | B-10, S-10 | 2 |
| 2 | Seller, a shop helper too (M44; a label that costs money: owner, admin): Say yes to the return: address to send to, who pays, label file, send by (14 days, K-16). Damaged, wrong or not as described: the seller pays, there is no choice | One call, `accept {do: 'return', to, labelFileId?, provider?, parcel?, sendBy?}`: return `approved`; request `accepted`. `labelPaidBy` may only change from buyer to seller; for those three reasons `buyer` is 422 `SELLER_PAYS_RETURN` | B-25 | 3 |
| 3 | Buyer: address and label on SB-05; I've sent it (tracking number, wanted but not needed) | `/requests/{rid}/sent` (C10): return `in_transit`. Not pressed 3 days before the last day: B-29 | S-16a; B-23 to the buyer | 4 |
| 4 | Seller: It's here | `delivered`; 7 days to refund start | B-27; S-16b with "Refund by {date}" (not when a teammate pressed) | 5 |
| 5 | Owner or admin: Refund {amount}, or Turn the refund down with why (came back damaged or empty). Shown: goods, less the label if the buyer pays it; the first shipping isn't refunded, unless the item was wrong, damaged or not as described, when all of it is | The same `accept` once more: BuildBase refunds the return and ends the request when it settles (M69, M70) | B-28 (B-02 or B-03 with the return's lines); S-07 | end |

```mermaid
stateDiagram-v2
  [*] --> requested
  requested --> approved
  requested --> rejected
  requested --> refunded: seller lets them keep it
  approved --> in_transit
  approved --> delivered
  approved --> lapsed: not sent in 14 days
  in_transit --> delivered
  delivered --> refunded
  delivered --> delivered: refund turned down, the request is declined
  rejected --> [*]
  refunded --> [*]
  lapsed --> [*]
```

`lapsed` isn't a return status in BuildBase today (`shipping-returns.ts:178`). Set here: the return stays `approved` with `lapsedAt`, its `liveLineKeys` are unset and `returnCounts` leaves it out; the request ends as `resolved` with `return_not_sent`, so its lines are free to be asked for again. The panel says why it ended. If the parcel comes after all, "It's here" still works from `approved`.

**What can go wrong**

| Case | What happens | Each person sees | Recovers by |
|---|---|---|---|
| Not delivered yet | The choice isn't shown | "You can send it back once it has arrived. Want to stop it? Choose I'd like to cancel." | FL-08 |
| The window ended | Not shown | "The time to send this back ended on {date}. The law where you live may give you more time. You can still ask {seller}." | Question |
| Seller takes no returns | Not shown | "{seller} doesn't take returns. If it's damaged, wrong or not what the page described, choose Something's wrong." And that the law where they live may give them more | FL-09 |
| 3 of 5 sent back | Each unit once; the rest stays theirs | "{n} of {total} sent back" on SS-17 | |
| Parcel arrives damaged or empty | Seller turns the refund down, writes why: request `accepted` → `declined`; the return stays `delivered` | B-12; the buyer sees the reason and **Write to Levuche** at once | Buyer writes to Levuche |
| Seller got it and does nothing 7 days | S-16b's day passes | S-18 a day for 3 days, then `escalated`: S-19, buyer B-18 | Levuche |
| Parcel lost on the way back | Who pays the way back carries the risk (terms) | Buyer adds proof of posting | Levuche decides |
| No label, and the seller has to pay the way back | Said on SB-05 and in B-25 | "Tell {seller} what it cost to send, and they pay you back." | |
| Return row missing after a stop between the two writes | Hourly pass closes a `return` request with no return after 1 hour and asks the buyer to send it again | Buyer: "That didn't go through. Your text is still here." Try again | |
| Bank dispute | `on_hold` | "Your bank is looking into this" | |
| Site closed | Same address the seller gave | | |

**Done when**
- One of two shipped lines can be returned and refunded while the other stays paid.
- The refund amount equals the units returned, less only what the screen said before.
- A seller can't make the buyer pay to send back a damaged item, also by calling the route.
- A return approved and never sent stops blocking the order after 14 days.

**A return that began as a problem.** For a damaged or wrong parcel asked about as a `problem` the seller may say "Ask for it back first": the same `accept {do: 'return'}`. BuildBase then makes the return row itself, for the lines and numbers of the request, without the window and without needing news of its arrival, writes `returnId` and approves it, fixed by the request's id, so a second press finds it (C10). From there on it is steps 3 to 5.

**A seller who stops taking returns** changes later sales only: each line keeps the return rule it was sold with.

## FL-08 Request: cancel, or move

**Phase** 1 for what a buyer may do alone; 3 for asking · **Starts** SB-05 or SB-05a.

**First question: may the buyer do it alone?** If yes, no request is made.

| Bought | Alone, until | Money back | After that |
|---|---|---|---|
| Call | Cancel until the seller's limit; move until theirs, so many times | By the seller's rule as shown when it was booked, by itself. A rule without money back says "{seller}'s rule, shown when you booked, was to cancel without a refund", never "you were too late" | Request `cancel` |
| Call the **seller** moved | Cancel until it starts, whatever the rule, the window or the count (C36, `lastMovedBy`, phase 1; B-33's sentence goes live with it, M41) | All | Request |
| Goods not marked sent | Ask; the seller confirms, since it may be in the post | All, shipping included | FL-07 once it's there |
| Goods not sent by the promised day, and the seller says nothing (C30, **phase 1**) | From the day after, one press, no answer of the seller needed: SB-05 has **Cancel and get a refund** under "{seller} planned to send it by {date}." | All of the lines not sent, their shipping too; B-02 or B-03 when settled, S-07 | |
| Goods the seller said will be late (B-08, C30, **phase 1**, M57) | One press, no answer of the seller needed. "Cancel and get a refund" or "I'll wait": `/order/late` (C42), `late/answer` (C30). First notice with a day at most 30 days on: silence waits. A later day, or a second notice: silence cancels (K-41) | All of the lines not sent, their shipping too; B-02 or B-03 when settled, S-07. "I'll wait": B-23 | |
| Service, not started | Ask | All, a deposit too | |
| Service, started | Ask | What both agree | |
| Membership | One press, any time (FL-24) | None for the running period | |
| Ticket | By the event's rule (FL-25) | | |
| Download, course | Not offered | | FL-06 |

| # | Person sees or presses | System does | Msg | Next |
|---|---|---|---|---|
| 1 | Cancel booking → SB-06: when, what comes back | Reads BB's rule now, not from the page | none | 2 |
| 2 | Cancel booking | `POST /order/cancel` with the key: booking `cancelled`, seats free, refund by rule | B-34; S-03c | end |
| 3 | Move booking → SB-07: a free time, Move booking | New time taken first, then the old one given back | B-32; S-03b | end |
| 4 | Too late: I'd like to cancel | Request, FL-06 steps 3 to 9. The seller's yes: `accept {do:'cancel', amount}`, all, a part, or 0 ("None" is allowed here and the buyer reads it); BuildBase cancels the booking, then sends the money | as FL-06, with B-34 in place of B-02 | end |

**What can go wrong**

| Case | What happens | Each person sees | Recovers by |
|---|---|---|---|
| Limit passes while SB-06 is open | 422 `BOOKING_CHANGE_REFUSED` | "This booking can't be canceled here any more. Ask {seller}." with the request form filled in | |
| Buyer cancels, seller moves, same second | One write wins; the other reads the new state | The loser: "This changed while you were looking" | |
| Canceled, refund failed, at once or later | Booking stays canceled; refund `failed`, and `order.refund_failed` goes in both cases (C7) | B-34 "Your money didn't go back by itself. You're still owed {refund}, and {seller} has been told."; S-08 | Seller presses Try again; from phase 3 a request `refund` is opened by itself with K-12 (set here; C10, `openedVia: 'system'`), told as "didn't go through", never as "you asked" |
| Seller marks sent while the cancel request is open | Request stays; seller must answer it | Buyer: "On its way"; "You can send it back once it has arrived." | |
| "Cancel" under B-08 and "Mark sent" at once | `lateAnswer` is written first, with the order's revision and the lines still unsent in the filter; both go under the order's one shipping lease (C30), and the second reads 409, `busy`, for as long as the first runs, 90 seconds at most | One of the two wins, never both goods and money | |
| Pressed by a stranger with the link | R-19: B-32 or B-34 tells the buyer | The email says what changed and how to write to {seller} | Seller books again; new link (FL-20) |
| Clock change between booking and call | The local time stays, UTC is worked out again | The same local time | |

**Done when**
- A buyer in another time zone sees the right last moment to cancel, with the zone's name.
- A failed refund on a cancel is visible to both and ends with the money sent.
- A late parcel nobody answers about follows K-41: tested one minute before and after, for a first and a second notice.
- After a call was moved by the seller, the buyer can cancel for all their money until it starts.

## FL-09 Request: a problem, and "Write to Levuche"

**Phase** 3 · **Starts** SB-05a "Something's wrong".

### a. A problem

| Reason picked | `reason` (M38) | May be asked | What "yes" can be |
|---|---|---|---|
| The file is missing or won't open; isn't what was described | `not_working`; `not_as_described` | Files: 14 days after paying. Goods: after arrival. A call or event: after its end. A service: after delivery. A membership: after each payment | New file, or refund |
| It arrived damaged, or it's the wrong thing | `damaged`; `wrong_item` | 14 days after it arrived. No delivery date known: 14 days after the day the buyer says it came, at most 44 days after it was sent (set here) | Send it again, return, or refund |
| It didn't arrive | `not_received` | From the day it should have arrived (`arriveBy`), until 30 days after that day. Never marked sent: from the ship-by day, no end | Send it again, or refund |
| Nobody came to the call | `seller_no_show` | 14 days after the call | New time, or refund |
| The service is late, or isn't what we agreed | `not_received` while nothing was delivered; `not_as_described` after | From the due day, until 14 days after delivery | New file, or refund. Needs more days: that is a question to the buyer ("Ask {buyer}", K-13), not a yes |
| I was charged wrong | `charged_wrong` | 14 days after paying (set here) | Refund, whole or part |
| Something else | `other` | 14 days, counted as in the first row | Any |

B-35 is another door to the same end (C36): the seller presses "I missed it" (`seller_missed`), and the buyer chooses by themselves, without an answer of the seller, until `chooseBy`, 14 days after that press (K-44): **Pick a new time** or **Get my money back**, `POST GUEST|ME/orders/{id}/booking/missed/answer` (C55) with `{do: 'move' | 'refund', slotStart?}`. Reminder B-35b 3 days before. No choice by then: a request `refund`, `seller_no_show`, opens by itself, and SS-01 says "Refund {buyer}: you missed their call". Without the seller's press the buyer asks with `seller_no_show` as in the table.

Steps are FL-06's, the yes one call (M69). The seller's yes picks one: Refund · Send the files again (`redeliver`: the file is added to this order alone, C10 `…/lines/{lineKey}/files`, B-21) · Send it again (`redeliver` with a second parcel, FL-12) · A new time (booking moved, no limit counted) · Send it back (FL-07, "A return that began as a problem"). The step that does it closes the request; a refund closes it when it has settled.

Inside the 14 days SS-17 says "Your terms say: if something is missing, broken or not what you described, refund it in full when they tell you in time." It informs; it doesn't press the button. After the 14 days SS-17 adds that the law where the buyer lives may give them more time.

### b. Write to Levuche

| # | Person sees or presses | System does | Msg | Next |
|---|---|---|---|---|
| 1 | Buyer, once the seller said no or 7 days passed: Write to Levuche, tells what happened | `/escalate`, `escalated`; staff may now read this order, request and messages; each reading is logged | L-01 to Levuche; B-18 to the buyer; S-19 to the seller. The buyer can still add words and photos (`/reply`) | 2 |
| 2 | Levuche staff on SS-29 (found by the site's address with the 8-character order number, the receipt's link or the whole email): order, rule as bought, both sides, tracking | `GET SRV/requests/{rid}` (C10), with the grant `marketplace_staff`, on the dashboard app's key only (C39, M74); `staff.viewed_order` with a reason in `marketplace_events` first (C28, M43) | none | 3 |
| 3a | Staff: Ask the seller, with a day to answer | `/note` with `tellSeller` | S-19. The seller answers on SS-17, "Levuche asks", in a box of its own: `POST WS/requests/{rid}/answer-levuche` (C10), `audience: 'staff'`. The buyer sees neither the question nor the answer | 2 |
| 3a2 | Staff: Ask the buyer | `POST SRV/requests/{rid}/ask-buyer` | B-13 in Levuche's name; the panel says "Levuche asked you:" with the question | 2 |
| 3b | Staff: They're right, asks the seller to refund | the same, still `escalated` | S-19 with why | 4 |
| 3c | Staff: Levuche refunds. Only a person with console rights, only for a sale the terms allow | Refund by `app_owner` with `requestId`; when it settles the request is `resolved`; `/decide` then adds the words | B-02 "Levuche refunded"; S-36; B-15 | end |
| 3d | Staff: The seller was right | `/decide`, `resolved` | B-15; S-19 | end |
| 4 | Seller refunds, or doesn't within 3 days. `decide` with `agreed_buyer` is refused (409, `nothing_done`) until a refund, a file or a new time with this request exists | Then 3c, or selling paused (FL-18c) | S-35 | end |

**What can go wrong**

| Case | What happens | Each person sees |
|---|---|---|
| Asked before day 7 with no answer | Not shown yet | "You can write to Levuche from {date}" |
| Seller answers after it reached Levuche | `escalated` → `accepted`; staff see it's settled | Buyer: the answer as usual |
| Seller's account deleted or site final | Goes to Levuche from the start | "Write to Levuche" is the first choice |
| Levuche is slow | No promise of days (O8) | "We have your message. We'll read what you both wrote and email {email}." |
| The buyer sends threats, or private data of others | Staff can hide a message from the other side; the text is kept 3 years for the bank (`POST SRV/messages/{id}/hide`, C10, with a button on SS-29, C48) | "Hidden by Levuche" |
| Problem found after 14 days | Question, no clock | "It's more than 14 days ago. The law where you live may give you more time. You can still ask {seller}." |
| The yes was said and never done (K-14) | `escalated`, `why: 'not_done'` | "{seller} said yes on {date}, but it hasn't been done. We're asking them why." Never "You wrote to Levuche" |
| Before phase 3 | No request form | "No answer? Tell Levuche": SB-14 with "I bought something", the order number and an optional email for the answer |

**Done when**
- Each reason shows only inside its window, checked one minute before and after with a moved clock.
- "Write to Levuche" can't be reached earlier by calling the route.
- What a seller answers to Levuche never appears on the buyer's page, in their emails or in their copy of data.
- Staff reading an order leaves a line with who, when and why.

## FL-10 The seller refunds alone

**Phase** 1 · **Who** owner or admin · **Starts** SS-09, Refund · **Ends** the money is on its way and the buyer knows.

| # | Person sees or presses | System does | Msg | Next |
|---|---|---|---|---|
| 1 | SS-09: Refund. Picks everything left, an amount, or lines; a reason the buyer reads if ticked (`tellBuyer`, C7) | Shows what's left, "their files from this order stop opening" for a full refund, "and the booking is canceled" for a call (M40), "Levuche gives back its fee on it. Stripe keeps its card fee."; the reason says who reads it: with the tick the buyer, without it only the team and Levuche. A shipped product: "Your stock doesn't change by itself" (M90) | none | 2 |
| 2 | Refund {amount} | `POST WS/sales/{id}/refund` `{amount or lines, reason, seenRefunded}`, key. Stripe refunds; row `pending` or `succeeded` | none | 3 |
| 3 | "{amount} is on its way back", then "Refunded {amount}" once it has settled | At the press: Full: grants ended, booking canceled, parts stopped, parcel not to be sent, share taken back. Part: everything stays, a booking too. The refund row keeps how much was goods, shipping and tax: goods with their tax first, then shipping, as the money is worked out (C7) | When it settles (`order.refund_settled`, M70): B-02 or B-03; S-07 to the others, never to the presser. At once: B-34 alone when a booking ended with it | end |

An order paid in parts is refunded one payment at a time, the newest first, by amount and never by line; the screen does it in one press and shows each. A service not delivered yet: "Everything left" opens Turn down and refund (FL-14); Refund itself offers a part.

**What can go wrong**

| Case | What happens | Each person sees | Recovers by |
|---|---|---|---|
| Pressed twice, two tabs, two people | R-01, and `seenRefunded` for two people | Second: "Someone already refunded {amount}" | |
| Balance too low | 502, nothing changed, or `pending` until money comes in | "There isn't enough in your Stripe balance for this refund." Link to SS-14 | S-08; Try again |
| Refund on a disputed order | The money was taken by the bank: 422. The bank only asks (`inquiry: true`): allowed | Taken: "{buyer}'s bank is looking into this payment. Don't refund it now: they could be paid twice." Asked: "The bank is only asking. A full refund usually ends it." | FL-11 |
| A dispute opens in the same minute | Stripe refuses one of the two; if both went, the facts of the dispute show "Refunded before": that's the proof to send | SS-20 puts the refund first in the facts | |
| Refund made in the seller's own Stripe dashboard | `charge.refunded` arrives; same rows, `by: stripe` | Same emails; S-07 "in Stripe" | |
| Order older than 180 days, card closed, or Stripe ended the seller's account | Stripe refuses, or there is no account to refund from. The refund that failed is settled by its row; with none made, the sale itself (`…/settled-outside`, C53) | S-08 "Ask them how they'd like to be paid" | By message, then **I paid them another way** on SS-09: kept as `settledOutside` (C53), ends the to-do, shown to the buyer, and told in B-09's form "Paid another way" |
| Site closed, final too | Works while the Stripe account is open | SS-09 as usual | |
| Seller account restricted | Refunds still allowed (fixes D4: SS-08, SS-09 open for anyone who ever sold) | | |
| The seller's owner is gone | Admins, else staff | | FL-18 |
| Fan was already paid for it | Share `reversed`; comes off later earnings | F-08 with `alreadyPaidLine` | |
| Tip refunded | The message is hidden from the seller | | |
| Buyer's email bounces | Refund stands | SS-09: "The receipt didn't arrive: {email} may be wrong" (`receipt.status`, C13; for the receipt's own mail only) | FL-20 |
| Refund came back days later | `order.refund_failed`, also when it's refused at once. Files that were taken for it open again; a canceled call stays canceled; parts don't start again. Levuche's fee that already went back isn't given back a second time by the next try; the fan's share comes back when nothing replaces the refund within 30 days (C7) | S-08; the buyer B-09, and a line on SB-05 | Try again, else by message as above |

**Done when**
- A part refund keeps files open and a full one closes them within a minute, on every address.
- The sum of refunds can never pass what was paid, with ten presses at once.
- No B-02 while a refund is pending; one when it settles, tested with an event 3 days late.
- A refund made in Stripe sends the buyer the same B-02.

## FL-11 A bank dispute

**Phase** 1 · **Who** the buyer's bank, owner or admin · **Starts** Stripe reports a dispute · **Ends** won, lost or closed.

| # | Person sees or presses | System does | Msg | Next |
|---|---|---|---|---|
| 1 | The buyer asks their bank. Nothing happens on Levuche | Stripe event → one row in `marketplace_disputes` for each dispute **and order** (a cart of two orders: two rows, each with its share, M68); copy on the order; `order.disputed`. The bank **took the money**: live requests `on_hold`. The bank **only asks** (`inquiry: true`): nothing is held | S-20 to owner and admins, an inquiry in its own words; B-16 only if the money was taken and a request was live | 2 |
| 2 | Buyer's SB-05: "Your bank is looking into this payment", "Your files stay here until then." An inquiry: "Your bank asked {seller} about this payment. They can still refund you." | Access stays while it's open (console setting `revokeOnOpenDispute` off) | none | |
| 3 | Seller: S-20 or the To do line → SS-20: reason in words, "Answer by {date}, {time}, {zone}. {n} days left", on the last day "before {time} today", then hours left; facts to copy, and as a PDF | `GET WS/sales/{id}/disputes`, then `GET WS/disputes/{disputeId}` with its `facts` (C3) | none | 4 |
| 4 | Answer: Stripe's own list inside Levuche (shown once proven on dev, `DISPUTES_LIST`), or "Open Stripe" (always, with the owner's own Stripe sign-in). An admin while the list is off: **Send the facts to {owner}**, Download as PDF. An inquiry: **Refund** (FL-10), or explain the sale | Stripe's session with the `payments` section | none | 5 |
| 5a | Sends proof in Stripe's form | Stripe status `under_review` → row updated, `dispute.updated` | none: S-22 is a line on SS-20. Until the event is read: "Sent it? It can take up to an hour to show here. Check again" | 6 |
| 5b | Lets it go in Stripe's form | `lost` | S-24 (S-25 is a line on SS-20, no email) | end |
| 5c | Does nothing | 72 h before: reminder if nothing was sent | S-21 | 6 |
| 6 | The bank decides. It can take 2 to 3 months | `won`: money back, request returns from hold. `lost`: grants, booking, parts and share end; request `resolved`; the fan's share always goes back to the seller, and Levuche's own fee too (M24), each once and less what a refund already gave back (`feeReturn: { own, share }`) | S-23 or S-24; the buyer's bank tells the buyer; B-19 when a held request goes on | end |

```mermaid
stateDiagram-v2
  [*] --> question: bank only asks, no money moved, nothing held
  [*] --> needs_answer: money taken
  question --> closed: refunded or explained
  question --> needs_answer
  needs_answer --> under_review: proof sent
  needs_answer --> lost: deadline passed, or let go
  under_review --> won
  under_review --> lost
  won --> [*]
  lost --> [*]
  closed --> [*]
```

These are our words for Stripe's `warning_needs_response`, `needs_response`, `under_review`, `won`, `lost`, `warning_closed`; the row keeps Stripe's own word (R-17).

**The fee, an example.** A sale of $50.00 through a fan's link, with $2.50 for Levuche and $5.00 set aside for the fan, together $7.50 taken by Stripe as the application fee. Lost: the bank takes $50.00. The seller gets back $5.00 and $2.50 (M24). The fan's $5.00 is taken back (F-08). Had $25.00 been refunded before, half of each was given back then, and only the other half now. (Numbers of the example, not our prices.)

**What can go wrong**

| Case | What happens | Each person sees | Recovers by |
|---|---|---|---|
| The bank only asks | No money moved, no request is held, refund is allowed and usual | Seller, on SS-20 **and** SS-09: "Refund it, which usually ends it, or explain the sale.". Buyer: "They can still refund you" | Refund ends it |
| Stripe's list won't load | | "Stripe's form didn't open. Use Answer in Stripe instead." The day to answer stays on the screen | |
| Owner and admin both answer | Stripe takes one answer; the second sees it was sent | "Sent on {date}" | |
| Two disputes on one order (deposit and rest) | Two rows in `marketplace_disputes`, two deadlines, two emails (C3). The copy on the order shows the open one due soonest; a late event of a closed one changes nothing | Both listed on SS-09 | |
| Event lost | K-05 | S-20 up to an hour late; S-21 still works from the stored day | |
| Learned with less than 3 days left | S-20 says the days left; S-21 is skipped inside 24 h of S-20 (set here) | | |
| Partly refunded before | The bank takes the rest | SS-20 lists the refund as a fact | |
| The buyer asked for a refund and got it, and also went to the bank | Refund first in the facts | | |
| Lost with a booked call to come, or goods not sent | Booking canceled; the order leaves "orders to send" | Buyer: "Your bank gave your money back" | |
| Goods to send while it's open (money taken) | Held: S-02b and "orders to send" leave it out | SS-09: "The buyer's bank is looking into this payment, so hold it back." **Mark shipped** stands behind "Send it anyway" | |
| Site closing or closed | Full access to SS-20; `sellerSession` allowed (C3.4) | | K-24 waits |
| The team member who had it left | S-21 goes to who is there then | | |
| The time of day | The bank's cut-off is a moment, not a day: S-20, S-21 and SS-20 name time and zone | | |
| Owner's account deleted | Admins, else staff; Stripe still emails the account's own address. Admins need Stripe's list for that: `DISPUTES_LIST` is proven and on in production before a selling owner can delete their account | | FL-18 |
| Fan's share | Held while open, taken back when lost | F-08 on lost | |
| Seller can't be reached | Lost by default | | |
| The card network warns before any dispute (`order.fraud_warning`) | No money moved | To do `fraud_warning` on SS-01, high in the list because hours count: refund now, or **Leave it** (C53), which ends the row | FL-10 ends it |

**Phone**: SS-20's facts copy one by one; files are easier on a computer, and the screen says so with a link that opens a mail to oneself with this page's address.

**Done when**
- A test dispute on dev sends S-20 within minutes, with the right day and its zone named.
- No S-21 after proof was sent.
- A lost dispute closes the files and gives Levuche's fee and the fan's share back exactly once, with the event sent three times.
- A cart of two orders with one dispute gives two rows, two orders marked, one deadline each.
- An inquiry leaves a live request `open`, and a refund from SS-17 goes through.
- A won dispute puts a held request back with at least 2 days.

## FL-12 An order to ship

**Phase** 1, the late notice too (type on in production after O10, and not before K-41 works live, M57); returns 3 · **Who** seller team, shop helper from 3, buyer · **Starts** FL-02 paid · **Ends** delivered, or refunded.

| # | Person sees or presses | System does | Msg | Next |
|---|---|---|---|---|
| 1 | Buyer pays: address and rate on Stripe | Address outside the countries covered → refunded by itself, end. Else line `due`, stock down | B-01 shipped; S-02 with "Send it by {date}" (K-08) | 2 |
| 2 | Seller: To do or SS-08 "To ship" → SS-09: address, Copy address | Address read live, never stored by Levuche | none | 3 |
| 3 | Mark sent: lines and units, carrier, number | `POST WS/sales/{id}/shipments`; `in_transit`; `lines[].arriveBy` is written: the rate's longest days, else 14 days (it starts K-15) | B-06 for **each** parcel, when that parcel goes (`shipment.sent`; `order.shipped` goes once an order) | 4 |
| 4 | Buyer: SB-05 Track; the number as text when the carrier has no page | Carrier news K-09 | none | 5 |
| 5 | Delivered: by the carrier's news or Mark delivered | `delivered`, date kept: it starts K-15 | B-07 | end |
| 6 | Not sent yet | 2 days before and on the ship-by day | S-02b | 3 or 7 |
| 7 | Tell the buyer it's late: new date, why | `POST WS/sales/{id}/late` (C30); date kept on the order beside the first promise, 3 times at most. SS-09 says before the press what silence will mean | B-08: wait, or cancel and get everything back, with the day an answer is needed when there is one | 8 |
| 8 | Buyer: "I'll wait", "Cancel and get a refund", or nothing | K-41. First notice, new day at most 30 days after the ship-by day: nothing means they wait. A later day: no yes within 30 days after the ship-by day cancels. Second or third notice: no yes by the last promised day cancels. Marked sent before that: the question is over | Wait: B-23. Canceled, by press or by silence: B-02 or B-03 when settled, S-07 | 3, FL-08 or end |

**Late, step by step** (M57)

```mermaid
stateDiagram-v2
  [*] --> on_time
  on_time --> asked_soft: first notice, at most 30 days later
  on_time --> asked_hard: first notice, a later day
  asked_soft --> waiting: I'll wait, or silence
  asked_soft --> canceled: Cancel
  asked_hard --> waiting: I'll wait
  asked_hard --> canceled: Cancel, or silence until the day
  waiting --> asked_hard: second or third notice
  waiting --> sent
  asked_soft --> sent
  asked_hard --> sent
  on_time --> sent
  canceled --> [*]: refunded in full, shipping too
  sent --> [*]
```

**A parcel**

```mermaid
stateDiagram-v2
  [*] --> to_send
  to_send --> label_created
  to_send --> in_transit: Mark sent
  label_created --> in_transit
  in_transit --> out_for_delivery
  out_for_delivery --> delivered
  in_transit --> delivered
  in_transit --> failure: carrier can't deliver
  failure --> in_transit
  in_transit --> returned
  failure --> returned
  label_created --> cancelled
  delivered --> returned
```

**What can go wrong**

| Case | What happens | Each person sees | Recovers by |
|---|---|---|---|
| Two parcels | Units counted for each; the order stays To send for the rest | "Parcel 1 of 2" on both sides | |
| Two people mark it sent | The second finds no units left, 409 | "This order can't be sent or delivered now. Look at it again." | |
| Wrong number typed | **Change the tracking**: `PATCH WS/sales/{id}/shipments/{shipmentId}` (C52); the buyer's page changes; B-06 again in its form "New tracking" when "Tell {buyer}" is ticked (`tellBuyer`) | | |
| Marked sent by mistake | **It hasn't gone yet**, within 24 hours: `POST …/shipments/{shipmentId}/undo-sent`; the units go back to `to_send`, and the real sending later tells the buyer again | Buyer's page: "Being prepared"; B-06 in its form "It hasn't gone yet", always | |
| Refunded before sending | To do line goes; stock **doesn't** change by itself (M90) | Buyer: "Nothing will be sent." Seller: "{quantity} didn't leave. Add them back to your stock" with a link to the field | Seller changes the stock |
| Partly refunded | Lines refunded leave the "to send" list, the rest stay | | |
| Buyer wants another address | Not changeable alone. A question; the seller changes what they write on the parcel | "Write to {seller}" | |
| Address typed wrong, parcel comes back | `returned`, or `failure`; To do `came_back`: **Send it again** / **Refund** | Buyer: "On its way back" | Send again makes a new parcel with its own B-06 |
| A parcel sent by hand, and nobody presses Mark delivered | It reads "On its way". From `arriveBy` on SS-09 asks "Did it arrive? Mark it, so it's off your list."; from 60 days after that day it no longer keeps a close waiting (C2) | | |
| Never delivered, no news | Buyer: FL-09 "didn't arrive" | | |
| Ship-by passed and seller silent | The buyer may cancel by themselves from the day after, for all their money: **Cancel and get a refund** on SB-05, `late/answer {do: 'cancel'}` without a notice (C30, phase 1). Or wait, or ask | S-02b on the day, then the To do line turns red. | The buyer's press, FL-09 |
| Carrier's feed is down | Last news and its date stay | The last word and its date | |
| Site closing | Open orders must be sent or refunded | FL-17 | |
| A bank holds the money | Hold it back: FL-11 | | |
| Many sales of goods to the US | A count for each seller over 12 months (sales, sum); staff hear at 150 sales and $4,000 (C61, L-08; built when asked for, M96, at the latest once goods sell), before the 200 and $5,000 of the US rules on large sellers. | SB-14 has the reason "A product looks suspicious" | Staff ask the seller for the details |
| Buyer deletes their account | Blocked until it's delivered or refunded | "{product} is still to arrive. {seller} needs your address to send it." | |
| Personal: address kept | Blanked with the buyer's data, and by the seller's own need: hidden from SS-09 60 days after delivery (set here), kept in BuildBase for the books | | |

**Phone**: Mark sent is one screen: carrier, number, done; the camera may read the number's barcode later, not in this plan. **Computer**: several orders at a time is not in phase 1.

**Done when** each of two parcels sends its own B-06; a refund before sending removes the To do line; S-02b doesn't go once it's sent; a buyer whose seller says nothing can cancel the day after the ship-by day and not before; a late order nobody answers about is refunded or kept as K-41 says, once, also when "Mark sent" is pressed in the same second; a buyer abroad is refunded without anyone pressing.

## FL-13 A booked call

**Phase** 1 (production after O10); the missed call answer 3 · **Starts** SB-02 · **Ends** the call is held, canceled, or refunded.

| # | Person sees or presses | System does | Msg | Next |
|---|---|---|---|---|
| 1 | Buyer: SB-02, zone box set from the browser's visit, a day, a time; "Under 18? A parent or guardian has to book this for you" | `GET` slots; both zones shown when they differ | none | 2 |
| 2 | SB-01 with the time, Change time | `POST /buy` holds it (`held`, K-01) | none | 3 |
| 3 | Pays, or free: Book it | `confirmed`; the rules for canceling and moving are copied onto the order | B-01 call (B-30); S-03 | 4 |
| 4 | Add to calendar; How to join | One calendar file per booking, changed by later emails | none | 5 |
| 5 | Reminders | Skips the one whose moment has passed when booked | B-31 | 6 |
| 6 | Seller moves it (SS-11, SS-09) | New time first, then the old given back; `lastMovedBy: 'seller'` (C36), so the buyer may cancel for all the money until it starts, whatever rule, window or count stands on the order; `sequence` on the calendar file goes up | B-33 | 5 |
| 7 | Seller cancels: reason | All money back, always; a refund that fails is owed and shown, never forgotten (FL-08) | B-34; S-07 to the others | end |
| 8 | Buyer moves or cancels | FL-08 | B-32, B-34, S-03b, S-03c | |
| 9 | The call. Afterwards the seller marks Came or Didn't come | `attended` or `no_show`; no money moves. Not marked: nothing happens | none; from phase 3 "I missed it" (`seller_missed`, C36) sends B-35 and the buyer chooses a new time or all the money (K-44, FL-09a) | end |

```mermaid
stateDiagram-v2
  [*] --> held: time picked, 30 minutes
  held --> confirmed: paid or free
  held --> expired: not paid
  confirmed --> confirmed: moved
  confirmed --> cancelled: buyer, seller, refund or lost dispute
  confirmed --> held_done: time passed
  held_done --> attended
  held_done --> no_show
  attended --> [*]
  no_show --> [*]
  cancelled --> [*]
  expired --> [*]
```

`held_done` isn't stored: it's `confirmed` with a past end time.

**What can go wrong**

| Case | What happens | Each person sees | Recovers by |
|---|---|---|---|
| Two buyers want one time | The first hold wins | "That time isn't free any more" | |
| Paid just after the hold ended and someone else has it | Booked as `overbooked` | Seller: S-03d "Two bookings at {bookingTimeShort}: move one"; To do | Move or cancel one |
| Clocks change between booking and call | `startLocal` (31-data 4.16) and the zone's name win; UTC is worked out again nightly at 03:17 (C36) | Nothing is said when the local time stays the same; B-33 only if the buyer's own time changed | |
| Buyer travels | Their zone at booking stays on emails; SB-05 shows both | | |
| Seller's lists | A site has no zone of its own; the calendar of each call has one | SS-11 groups by day in the **reader's** zone, named on top; a call whose hours stand in another zone says that time too | |
| The meeting link comes late or is wrong | **Change how to join** on SS-09 and SS-11 leads to the product's "What a buyer gets"; everyone booked gets the new way. No link and a call within 48 hours: To do `no_way_to_join` | SB-05 always has the newest; B-31 reads it when it's sent; changed within 24 h of the call: `booking.updated` with `joinChanged: true` for each such call sends B-33 with "New way to join", once for each new link (set here; C36) | |
| Free call, person never comes | No money; seller may cancel future ones and block | | |
| Several bookings in one order (seats, units) | Each canceled alone; the refund is its share | | |
| Refund in full from SS-09 | The booking is canceled too (M40, as BuildBase does today) | B-34 "because the order was refunded" only, no B-02 | |
| Part refund | The booking stays | B-03 | |
| Seller takes hours off the calendar | Bookings already made stay | "Some bookings are at times you're taking off. Move them first." | |
| Product archived, page removed, site offline | Booked calls go on; reminders go on | | |
| Site closing | Seller picks: keep, or cancel all and refund | B-50 line or B-34 | |
| The host left the team | The booking belongs to the site | S-03 family goes to who is there | |
| Buyer under 18 | A guardian books; no screen checks age | The line on SB-02 and SB-01 (step 1) is part of the terms version kept with the order | |

**Phone and computer**: 10 SB-02.

**Done when** a buyer in Tokyo and a seller in New York see the same moment before and after a clock change; one time can't be paid twice without the seller being told; a reminder is never sent for a canceled call.

## FL-14 A service order (work done for one buyer)

**Phase** 1 · **Starts** FL-02 with a package · **Ends** delivered and paid in full, or refunded.

| # | Person sees or presses | System does | Msg | Next |
|---|---|---|---|---|
| 1 | Buyer: package, answers, deposit line | Answers kept only once the checkout starts; forgotten after 2 days unpaid | none | 2 |
| 2 | Pays all, or the deposit | Whichever sees the payment first starts the days (webhook, order page, seller's press, daily job): `paid_at`, `due_at` | All paid: B-01. Deposit: B-41. S-04 with the answers (no S-01 or S-02 beside it: `sellerNoticeSkipTypes`, C6) | 3 |
| 3 | Seller: SS-10 → Start (wanted, not needed) | `started_at`; the buyer's page says In progress (B-42, no email) | none | 4 |
| 4 | Deliver: file or link, note; "Charge {rest} now" ticked when a rest is open | Line `fulfilled`, file in R2 `service-files/`; may replace the file once. Then the rest | B-43 | 5 |
| 5 | Charge the rest: with Deliver, or any time after it. Never before (M58: the buyer agreed to "when it's ready") | `POST WS/sales/{id}/parts/{n}/charge` on the saved card (C60); before `delivered_at` 409 `NOT_READY`, and SS-09 shows no button but "You can charge the other {rest} once you deliver." | Paid: B-01 (B-47 has no email of its own), S-04d | end |
| 6 | Can't take it: Turn down and refund | Every payment refunded; only before delivery | B-44; S-07 to the others | end |

```mermaid
stateDiagram-v2
  [*] --> requested: paid or deposit paid
  requested --> in_progress: Start
  requested --> delivered
  in_progress --> delivered
  requested --> late: due day passed
  in_progress --> late
  late --> delivered
  requested --> refunded
  in_progress --> refunded
  late --> refunded
  delivered --> not_paid_in_full: rest refused, 7 days pass
  delivered --> refunded: from the order
```

**What can go wrong**

| Case | What happens | Each person sees | Recovers by |
|---|---|---|---|
| Card refused for the rest | Part `failed`; buyer pays on SB-05 through Stripe | B-45 and SB-05: "Pay it by {graceUntil}", and once delivered "After that your files from this order no longer open, and {seller} may keep the {paid} you paid."; S-04e | 7 days (K-11), B-45b 2 days before. Then BuildBase never charges the rest and closes the delivered work. The seller refunds the deposit or keeps it (M58) |
| Nothing was delivered (turned down, never done, or an older order whose rest was refused before delivery) | The deposit goes back, all of it (M58, C60, `saidBy: 'rest_unpaid'` when the job does it) | Buyer: "Your {deposit} is on its way back"; SS-10 drops the row | By itself, or Turn down and refund |
| Rest not paid in time, work delivered | Order `Unpaid` | SB-05: "This order wasn't paid in full": what was paid, that nothing more is charged, that the files no longer open. No Pay the rest | Ask {seller} |
| Late | Buyer: "It was due by {date}" and, from phase 3, Get help | S-04b, S-04c | FL-09 |
| Payment seen by nobody | Daily job finds it; days start from the payment, not from the finding | S-04 a day late | |
| Two people deliver | First wins; the second's file is deleted | "This service order changed since you opened it. Look at it again." | |
| Delivered, then a full refund | File closes | | |
| Order link replaced (from phase 1) | Levuche asks BuildBase for the link each time it writes (C23); no stored token | | |
| Two payments, the first refund goes and the second fails | `some-refunded` | Seller: "{amount} went back. {rest} didn't: {reason}. Try the rest again" Buyer isn't told until all is back | Try again |
| Site closing | The close waits (`to_deliver`): the seller delivers, or turns it down and refunds. The close itself refunds nothing here | FL-17. Closed by us, or the owner gone with nobody left: 30 days past its due day it is refunded by itself | |
| Answers contain private things | Deleted 180 days after delivery (K-39), never while a request or bank dispute is open: they show what was asked, and are part of the facts for the bank | | |

**Done when** a deposit order never sends two receipts; "due" is counted from the payment; a refused card leaves the buyer one button that pays and one day by which; the rest can't be charged before delivery, also by calling the route; a member with no `sell` right gets 403 on each action.

## FL-15 A fan joins, earns, is paid

**Phase** joining and paying work on dev; SB-33, SB-34 and all F- emails 2 · **Who** fan, owner or admin, Levuche for removals · **Ends** money at PayPal.

| # | Person sees or presses | System does | Msg | Next |
|---|---|---|---|---|
| 1 | Fan: SB-10 → SB-20: share (of what buyers pay after discounts, before tax and shipping), held days, least amount, the 72 hours after a PayPal email, terms | Public read of the program | none | 2 |
| 2 | Join with your email | Sign-in with the app's own client, as today (SB-20 is on app.levuche.com and the buyer client only returns to the buyer site); back to SB-20. SB-33 then takes one press, because BuildBase remembers the sign-in | A-01 | 3 |
| 3 | 18+ box, own code if wanted, Agree and join | `joinProgram`; `fan_agreements` with the terms' hash; affiliate `active`, or `pending` when the owner approves each | Open: F-02, S-51. Approval: F-02b, S-50 | 4 |
| 4 | Owner on SS-13: Say yes, or no | `active`, or `banned` before ever active (read as "said no") | F-03 or F-04 | 5 |
| 5 | Fan: Copy your link, `…/?ref=CODE` | Code travels in the page's own links and forms; no cookie | none | 6 |
| 6 | A buyer opens it and buys in the same visit | `ref` goes with the checkout; share `pending`; taken from the sale when it's paid | F-07 (at most one a day); S-01 with the row "Fan's share, {fanName}" | 7 |
| 7 | On SB-34: country, legal name, business or not, PayPal email twice | FL-16 b. A PayPal email alone is saved too; money waits for the country and name. Without them, F-13 when the first share is ready. The record keeps which tax form is on file, never its number (M77, C56) | F-10, F-11b | 8 |
| 8 | Held days pass, no refund | The daily 06:17 run: `approved` | none | 9 |
| 9 | The same run | For each program over its least amount (M15): one payout row, sent by PayPal from the money kept apart for fans (M78). Skipped, and still owed, with `why`: `no_address`, `country`, `tax_form`, `hold`, `below_minimum`, `review` | F-09 | end |

**A person in a program**

```mermaid
stateDiagram-v2
  [*] --> pending: approval needed
  [*] --> active: open program
  pending --> active: owner says yes
  pending --> refused: owner says no
  active --> paused: owner pauses, or new terms not agreed
  paused --> active: owner resumes, or the fan agrees
  removed --> pending: owner lets them ask again
  active --> removed: broke the terms
  paused --> removed
  removed --> active: Levuche finds it unfair, owner agrees
  active --> closed: program or site closes, or account deleted
  paused --> closed
```

BuildBase stores `refused` and `removed` as `banned`, and `closed` as `paused` with `account_deleted` or a deleted program. Screens show our words.

**One share, and one payment**

```mermaid
stateDiagram-v2
  [*] --> held: sale paid
  held --> ready: days passed
  held --> taken_back: refund, lost dispute
  ready --> in_payment: daily run
  ready --> taken_back
  in_payment --> paid: PayPal says done
  in_payment --> ready: PayPal says failed or came back
  paid --> owed_back: refunded after it was paid
  owed_back --> settled: comes off later shares
```

**What can go wrong**

| Case | What happens | Each person sees | Recovers by |
|---|---|---|---|
| Buyer comes back next day without the link | No share: same visit only | Said on SB-20 and F-02 | |
| The fan buys through their own link | Refused as a referral; the sale goes on | "you don't earn on what you buy yourself" (SB-10, SB-20) | |
| Part refund | The share shrinks by the same part | F-08 with the part | |
| Refund after payment | Balance below zero | "You're {amount} below zero, because sales you were paid for were refunded. It comes off what you earn next." Never asked to send money | |
| PayPal takes it, nobody has that account | Unclaimed up to 30 days, then back; `problem` stays until they act | F-12 | **Try this email again** (`payout-destination/retry`, C14) once a PayPal account exists for it, or a new address |
| PayPal down, or too little in the fans' balance (a daily check compares all owed shares with it and tells the owner before it runs short, L-09) | Rows stay `ready` or `in_payment`; the run asks PayPal for the state before sending again; staff alert | The payment reads "On its way" on SB-33 | Next day's run |
| Payout run twice | One row per person, program and run; PayPal gets our own batch id | | |
| Removed with money waiting | New sales stop at once; ready and held shares wait for Levuche (owner's decision, Dec 23) | F-06; SB-33 keeps showing the amount and **SB-34 stays open** (fixes D14, C14); L-03 to staff | F-06b, S-52 |
| Bank dispute on the sale | The share waits, in no payment, until it closes | The share stays "Held" | |
| Program's share changes | Later sales only | F-14 | |
| Program paused or site closing | Links open the page; no new shares; earned shares are still paid | F-15. A program that has **ended** pays without the least amount (M99): a closed site's once the 30 days of undo are over (`endedBy: 'wind_down'`), a deleted one at once; a paused one keeps it. A pause for terms says so, F-05 with its own words: "Agree, and new sales count again" (`pausedFor: 'seller' \| 'terms'`, C15) | |
| Site offline | The link shows SB-11; earned shares are still paid | | |
| Seller blocked, or on hold with Stripe | Shares already set aside are paid | | |
| Owner and admin decide at once | First wins | "They're already in." | |
| Fan can't be paid in their country | Money waits | "PayPal can't pay people in {country} yet", from the country they gave. No country yet: the PayPal email is saved, nothing is sent, `why: 'country'` | They give it on SB-34 |
| Fan never adds an address | Waits, F-13 every 90 days, which promises only that the earnings wait. `lastActiveAt`, country and region are kept, and once a year a report lists sums nobody touched for 12 months | | Never given to anyone else |
| Terms change | F-16, 30 days, then 30 more | One press agrees for every program under the same terms (M80) | FL-27 |
| Seller lets a removed fan come back (phase 2) | C35: they may ask to join again, no more than that; what was taken stays taken | F-02b, then F-03 | |
| A team member of the site joins | Refused | "You help run this site" | |

**Phone**: Share uses the phone's own share button on SB-33 when scripts run, else the link is shown to copy.

**Done when** a sale through a link on dev ends in a sandbox PayPal payment; the same sale refunded on day 29 pays nothing; a fan with $8 in a closed site's program with a least amount of $25 is paid on day 31; nobody is paid live without a country and a legal name; a removed fan can still see and fix their address; the seller never sees a fan's PayPal address in any answer.

## FL-16 A fan with several programs

**Phase** 2 · **Who** a fan of two or more sellers, maybe Levuche's own program too.

### a. One place

| # | Person | System | Msg |
|---|---|---|---|
| 1 | SB-33: Held, Ready, Paid (all time; the year's sum stands on the payments page) for each currency, and under Ready what happens next, by `nextPayout.why`: an amount goes out, each seller's least amount isn't reached, no address, waiting 72 hours; then a card for each program with its own link, share, held days, least amount | `GET ME/affiliates/summary` (C15) | none |
| 2 | Opens a program: its shares by date (never who bought or what), its payments | `GET ME/affiliates/commissions?programId` | none |
| 3 | "We pay you at {email}" → SB-34 | | none |
| 4 | Joining one more program | SB-20 "You're signed in as {email}."; the PayPal address is used by itself | F-02 without the "Add your PayPal email" line |

### b. One PayPal address (M14)

| # | Person sees or presses | System does | Msg |
|---|---|---|---|
| 1 | SB-34: country, legal name (once), address twice, Save | Needs a sign-in in the last 10 minutes; older: the code again, then back (`reauth_required`) | A-01 maybe |
| 2 | "We sent a link to {address}. Open it within 48 hours." | `marketplace_payees.pendingDestination`; the old address stays in use until confirmed | F-10 to the new address, F-11a to the account's email (the first address too) |
| 3 | Yes, pay me here (no sign-in needed) | `confirmedAt`; K-21 after **every** confirm, the first address too. **Stop this** in F-11b works without a sign-in for the 72 hours (`POST GUEST/payout-destination/stop`, C14) | F-11b to the account's email, always; F-11c to the old PayPal address when there was one |
| 4 | Next daily run after the wait | All programs use it | F-09 |

F-09 lists each program's amount in one email a day, though PayPal shows one payment for each program.

**What can go wrong**

| Case | What happens | They see | Recovers by |
|---|---|---|---|
| Different addresses from before | Nothing is guessed; each program goes on paying its own until they choose | "You gave different PayPal emails before. Pick one for all of them" | |
| Program A is over its least amount, B isn't | A is paid, B waits | "You're {left} away" on B; the total never says that all of it goes out | |
| Five programs of $8.00, each with a least amount of $25.00 | Nothing goes out | "Each seller pays once you reach their least amount" | |
| Signed in with another email than they joined with | SB-33 is empty | "Nothing here for {email}. Joined with another email? Sign in with it", then how to join | One press |
| Changed while a payment is being sent | That payment keeps the old address | The payment's line on SB-33: "To {paypalEmailMasked}", "On its way" | |
| Link opened after 48 h | Dead; the old address stays | "Add your PayPal email again"; F-17 | |
| Someone else changed it (stolen inbox) | F-11a and F-11b go to the account's email, F-11c to the old PayPal address; 72 h wait, a first address too | "Wasn't it you?" with **Stop this** | Stop, sign out everywhere, change back, write to us |
| Two people with one PayPal address | Allowed (a family), marked for staff to look at | nothing | |
| Two currencies | Two totals, two payments | | |
| Owes on A, ready on B | Each program settles alone: another seller's money never pays A's debt | | |
| Fan is also a seller | SB-33 for shares, SS-14 for payouts; never mixed | | |

**Done when** two programs of two sellers are paid to one address after one confirm; a first address and a changed one both wait 72 hours, and **Stop this** pressed signed out ends it; the totals equal the sum of the cards for each currency.

## FL-17 A seller closes a site

**Phase** 1, switched on in production only after store sign-in is (M59) · **Who** the owner only · **Starts** SS-24 "Close this site" · **Ends** the close is final.

A site is sorted once: `first_order_at` is empty → "Delete this site" as today (K-28). Any order ever, free ones too → "Close this site" (M8). A site Stripe rejected, or whose seller left Stripe, can be closed the same way.

**Someone who only wants to stop selling** is offered that first (M63): "Take your products off your pages and publish. Your pages and links stay, and buyers keep what they bought." It leads to the editor (FL-30) and is no close: nothing below happens.

| # | Person sees or presses | System does | Msg | Next |
|---|---|---|---|---|
| 1 | SS-21: **all pages come down now**, the ones that sell nothing too; "{siteName} takes no new orders"; undo until {date}; can't sell again after that without our team's help; buyers keep everything; and "Still open": orders to send, services to deliver, calls to come, requests, disputes, memberships, fans owed, payouts. The day it is closed is C2's `closesAfter`; never "closes today" (M32) | `GET WS/selling/open-items` (C2) | none | 2 |
| 2 | Chooses: booked calls keep or cancel and refund; memberships stop at the end of the paid time, or now with the unused time paid back (the sum is shown); a message to buyers (optional, up to 300 letters, C43 `note`); sees B-50 | | none | 3 |
| 3 | Types the address, Close this site | `closeSite` (C43) calls C2 `wind-down`. In this order, each step safe to repeat: (1) seller `windDown.state: closing`, `reversibleUntil`; (2) items archived `archivedBy: wind_down`, open Stripe pages ended; (3) memberships set to end; (4) calls canceled if chosen. Before each cancel that owes money, what is owed is written (`windDown.refunds`: due, sent, failed) and the pass sends each until it has gone, under a fixed id; (5) programs paused; (6) LV `closing_at`, site offline (one Levuche had paused stays paused), Publish and Put on sale refused | S-40 to owner and admins; B-34 for canceled calls; F-15 to fans | 4 |
| 4 | Visitors: SB-11, the drawn closed page. Buyers: everything on SB-05 | From this press the site's pages answer 410 (they go by `closing_at`, not by `status`); `/order*`, `/access`, `/account` and policies keep answering 200 (M30). Address and own-domain rows kept | B-50 24 h later (K-26) | 5 |
| 5 | SS-22 "{site} is closing": the list, Undo closing | SS-08, 09, 10, 11, 14, 16, 20 stay | S-41 (K-25) | 6 |
| 6 | Finishes each: sends, delivers, refunds, answers | The list goes down by itself | the flow's own | 7 |
| 7 | nothing | Hourly pass, K-24 → `closed`; event `seller.closed` → LV `closed_at` | S-42 | end |

```mermaid
stateDiagram-v2
  [*] --> open
  open --> closing: owner presses Close
  closing --> open: Undo closing, within 30 days
  closing --> closing: something open, or under 180 days
  closing --> closed: K-24 met
  closed --> [*]
```

**What keeps it open.** A refund that failed and is still owed (`refund_failed`), and a Stripe balance below zero (`negative`), count until they are settled. A line refunded in full, and a part that lapsed unpaid, never count as something to send, deliver or charge. A parcel on its way counts until 60 days after the day it should have come; one that came back, until it's sent again or refunded. Money on its way to the bank counts for 90 days after the last payment at most; fans' shares nobody can be paid for 180 days after the last sale. Rows nobody can act on say "Nothing for you to do". A request waiting at Levuche counts too: staff are reminded after 3 days.

After `closed`: order pages, files, invoices, SB-09 and SB-31 go on. The dashboard shows SS-22 with SS-08, SS-09 and SS-14; refunds still work while Stripe has the account. No new sales, no undo, and this site can't sell again without our team's help: a new seller for it is one of the four cases of FL-22 (M92). S-42 asks them to keep the Stripe account open if they can: a bank dispute or refund can still come. Files and order pages stay as long as Levuche runs; the least number of years, and what happens if Levuche ends or passes to someone else, stand in the one list of terms (00-master 6.1).

**Before closing is switched on** (Release 1, M94) the refusal to erase stands already. A site that sold shows neither Delete nor Close, but says why and to write to us (SS-24); staff take it off sale by hand. Agents get the same answer. The owner's own account can't be deleted either while such a site is theirs (`owns_selling_workspaces`, SS-25). BuildBase's setting `windDown` is on by then and does this refusing alone: no site is closing, no clock runs, nobody gets an email (30-api C1, "Before closing exists").

**The address.** The handle of a site that sold stays reserved for good (M31): receipts, search results and other people's links must never lead to a stranger. No screen or email gives a day when it is free for others. An own domain is the seller's: it stops when they stop paying for it, and receipts don't need it.

**What can go wrong**

| Case | What happens | Each person sees | Recovers by |
|---|---|---|---|
| Pressed twice | Same answer | | |
| `seller.closing` and `seller.reopened` come late or crossed | Levuche reads the seller's own state and writes that, whatever the event is called | | By itself |
| Stopped halfway (BuildBase answered, Levuche didn't) | Levuche's catch-up at :25 (C51) finds `windDown` with no `closing_at` and finishes; BuildBase's own half-done steps are finished by its pass at :17 | "Closing…" then the list | By itself |
| A buyer pays in the same second | Real order; the list shows it | Seller must deliver or refund | |
| Undo within 24 h | Items archived by the close come back as they were (`archivedFrom`: a "link only" product stays link only), programs resume. The site stays offline until the owner presses **Put it back online**; it sells again from then. A site Levuche had paused stays paused. S-43 | No B-50 was sent | |
| Undo after B-50 | As above | "{n} buyers were told it's closing. They get no email that it's back." | |
| Undo with calls already canceled, memberships set to end | Those stay so; a member can press Keep my membership while it still runs. During the closing that press is refused (`SELLER_WINDING_DOWN`) | Said before the press | |
| Calls canceled on an empty balance | Each refund is owed, tried hourly, and keeps the site open | Seller: "A refund didn't go through" for each, and "Your Stripe balance is below zero", S-08; buyers: "You're still owed {refund}" | Money in the balance |
| Only free things were ever given | Final 30 days after the press when nothing is open; the words say "got something from this site", and nothing about payments | | |
| The last payment was 200 days ago, nothing is open | Final 30 days after the press, not at once, so the undo is real (set here) | "Nothing is open. It closes for good on {finalOn}." | |
| A dispute comes in month 5 | Back on the list; K-24 waits | S-20 | FL-11 |
| A dispute after the close is final | `sellerSession` still opens the payments part; SS-20 works | S-20 | |
| Something can't be finished (buyer silent, call far away) | Refund ends it | S-41; L-04 at 30 days | Staff help |
| Closed by us, or its owner and every admin gone, and services or parcels are still owed | From 30 days past `dueAt` or `shipBy` each gets a row in `windDown.refunds` (`kind: 'line'`) and is refunded, so buyers aren't left waiting (C2). A seller who is there does it themselves: a close by the owner refunds nothing of this kind | Buyer: B-02; staff: L-04 for what's left | By itself |
| Stripe ended the seller's account and buyers are owed money | No refund can be sent. Each order is settled by **I paid them another way** (C53) and leaves the list | "Stripe closed your account, so pay {n} buyers another way and say so on their orders." | The seller, else staff |
| Admin presses Close | 403 | "Only the site's owner can close it." | |
| Ownership offer open | One at a time | "You already offered it to {email}. Take that back first." | FL-22 |
| Negative Stripe balance | Listed under payouts, `why: 'negative'` (To do `balance_negative`); the close waits | "Your Stripe balance is below zero. Refunds wait until new sales or money you add cover it." | |
| The plan's own $9 refund | Not given for a site that sold (terms) | | Staff |
| Emails to buyers off or over the day's limit | B-50 is an order email, goes first, spread over days | | |
| Buyer signs in after | SB-09 works on the closed address | "{seller} closed their site. Your order and files stay here." | |

B-50 goes once to each buyer with a paid order in the last 12 months or anything open; not for free downloads only, refunded orders or blocked buyers.

**Phone**: the same single screen; the list first, the press last. **Computer**: same.

**Done when** the plan's test passes: a site with one order of each type is closed, each item ends, and every buyer still opens files and invoice from the old receipt; undo on day 29 works and on day 31 doesn't; a service refunded before it was delivered, an unsent parcel paid back and a deposit that lapsed keep nothing open; no job deletes a row of a site with `first_order_at`; a close that cancels ten calls on an empty balance isn't final before ten buyers have their money; a paused site closed and undone is still paused.

## FL-18 The seller goes away without pressing Close

**Phase** 1.

### a. The owner deletes their account (SS-25)

| # | Person sees or presses | System does | Msg |
|---|---|---|---|
| 1 | Account → Delete my account. SS-25 lists each site: never sold (goes with the account), sold (must be closed), and what they bought or earned (goes too: one deletion, M48) | `GET ME/deletion` with `sellingWorkspaces` and their open items (C19) | none |
| 2 | For each site that sold: Close it, or Hand it over (4) | FL-17, FL-22 | |
| 3 | Delete is allowed once **nothing is open** on any of them. The 180 days need not be over (set here: half a year is too long to hold a person) | 409 `owns_selling_workspaces` without `closeSelling: true`, 409 `open_selling_items` while something is open that somebody can do (C1). What only takes time or a stranger doesn't count here: `balance`, `fans_owed`, `with_bank`, `on_the_way`. Other members of the team are no obstacle; the owner's own paid plan is. **At this press nothing closes** | none |
| 4 | "Email buyers can write to until {date}" (filled with the contact email, needed), types DELETE, Delete my account | K-27; the email is saved at once. During the 7 days the sites go on as they are, and "Keep my account" leaves them untouched | A-09 |
| 5 | Day 7 | First step: C2 starts for each site that sold, reason `owner_deleted`. Something open came in between: the deletion waits, looks again hourly, SS-25 says what for, and the day moves. Then the person is scrubbed. The workspace, seller, Stripe account and orders are **kept** with reason `owner_deleted`; other admins stay and can act; K-24 runs on | A-10; S-44 to the admins, L-04 when there are none |

After that a request or dispute goes to the admins, else to Levuche's staff (L-01), and the contact email the owner left stays on SB-05 until the close is final. With no living owner BuildBase lets the admins of a closing seller put a payout or a bank account right, or refunds would stop. S-41 goes to them.

### b. A workspace is deleted (console, or an old path)

`DELETE` of a workspace whose seller ever had an order answers 409 `SELLER_HAS_ORDERS`; `?closeSelling=true` starts FL-17 with reason `workspace_deleted` and answers 202; the workspace itself is deleted only when the close is final and no member is left (C1). S-44 to the admins. Levuche hears `workspace.deleted`, sets `closing_at` if it wasn't, and never purges a site that sold. A site deleted before its first order whose buyer pays on an open Stripe page a moment later is a site that sold: `first_order_at` and `close_reason = 'owner_deleted'` are set in one write, it is taken out of "deleted", and `POST SRV/sellers/{id}/close-abandoned` starts the close (31-data 4.2; C51 does it for every site with that reason and no `closing_at`). The seller's own words "rejected" or "disconnected" at Stripe don't stand in the way of a close. Backfill: one report of sellers whose workspace is already gone, closed after the owner's yes.

### c. Levuche stops a seller

| Step | What happens | Buyers | Seller |
|---|---|---|---|
| Pause selling (SS-29, a reason needed; C24) | Checkouts refused, items stay | SB-01 "Not taking orders right now"; orders work | S-35; SS-01 line; refunds, sending, answering all go on |
| Resume (C24) | | | S-34 |
| Their owner is blocked at BuildBase (`owner_blocked`) | The seller is paused | as paused | Admins: "This site can't take orders. Its owner can't use Levuche any more. Finish the orders you have" + Write to Levuche |
| Pause the whole site (report upheld) | SB-11 "isn't available right now" + purchases, Report | Orders work at levuche.page | Today's notice and "Ask us to look again" |
| Close for good | FL-17 by staff (`POST SRV/sellers/{id}/wind-down`, C2), reason `platform`; undo only by staff; calls canceled and refunded | B-50 in its form for a close by Levuche | S-40 in its form `byLevuche`: that we close it, why, that calls were canceled and refunded from their balance, and how to object. No undo line; SS-22 has no **Undo closing** |
| Stripe restricts or rejects the account | `restricted`: selling stops. `rejected`: final | as paused | S-32 14 and 3 days before Stripe's date, S-33 when it stops; SS-08 to SS-11, SS-14 stay open (D4) |

### d. The owner takes the site offline, or the $9 or $29 is refunded

Offline is not closing. New orders stop because the page isn't live; everything already sold goes on. SS-24 says before the press: "It takes no new orders. People who bought still open their orders. You still have to send, deliver and answer." A refunded $29 takes the whole site offline and $9 brings back Home alone; a refunded $20 leaves what's live. The owner gets today's email about it; To do (`offline_open`, owner and admins) says "Your site is offline", "You still have {n} orders to finish"

**What can go wrong**

| Case | What happens | Each person sees |
|---|---|---|
| Offline for a year | Same as day one; a To do line while something is open. No monthly email: S-02b, S-04b, S-04c, S-11 and S-20 go for each thing that is due, whatever the site's state (C43) | |
| Buyer reads the policy on an offline site | SB-13 stays readable for a site that sold | |
| The person who set up selling leaves the team | What's on sale stays on sale; changes to what is sold wait until the owner agrees again (`needsHolder`, To do `holder_gone`); everything else can be published | S-62; "You can't change what you sell yet" with **Agree again** for the owner |
| Owner dies or can't be reached | Staff close with reason `platform` on proof | |
| Two reasons at once (paused, then owner closes) | Closing wins; the pause stays under it (`status` stays `paused`), so an undo doesn't lift it | |
| Levuche stops a seller by mistake | Resume restores all; no item was changed | |

**Done when** deleting a workspace through BuildBase never leaves something buyable; an owner's account can go while buyers' files stay, with a fan who never gave an address and with an admin on the team; "Keep my account" on day 2 leaves every site selling; a paused seller can still refund; each case shows SB-11 with a way to the orders.

## FL-19 A buyer deletes their account, or asks what we keep

**Phase** 2 (memberships part C19 in phase 1's BuildBase work; row 6's erasure and our half of it in **Release 1**, C34) · **Starts** SB-35 → SB-36 · **Ends** A-10.

| # | Person sees or presses | System does | Msg | Next |
|---|---|---|---|---|
| 1 | SB-36: one deletion, of the whole account. "Delete only my purchases" isn't offered (M48). Someone with a site is told so and closes or hands over first (FL-18a) | `GET ME/deletion` (C19): memberships, bookings, open orders, requests, disputes, money waiting | none | 2 |
| 2 | "What happens": **your files stop opening, also from your receipts** (M23) · sellers keep the sale without your name and address · links in old receipts show the order only | | none | 3 |
| 3 | "Before you go": Download everything (orders, invoices, messages, earnings; it holds no files and no order links), and **Save your files**: a page `/account/delete/files` with one row for each file, product and seller, each with Download (`hasFiles=true`, C8) | `POST ME/export` → 202, with a sign-in in the last 10 minutes, also for fetching it; one export at a time, ready within an hour, link lasts 24 h | A-12 | 4 |
| 4 | Types the email, Delete my account | Sign-in in the last 10 minutes; every other session ends, at the sellers' addresses too (C58), once now and once on the day; memberships set to end at the paid period; K-27 starts | A-09 | 5 |
| 5 | Within 7 days: signs in, Keep my account | Deletion off. Memberships stay set to end; each shows Keep my membership | A-13 | end |
| 6 | Day 7 | Any charge still running is stopped first; if Stripe refuses, the whole step waits and tries hourly. Then person, name, email, addresses, message texts blanked; `buyer.erased` to Levuche (C34; done step by step, repeated until finished, M66): tips, answers, delivered files (the archive's copies by its nightly job), stop keys re-keyed (a stop is never lost). Last, the record of emails sent and the stored webhook bodies at BuildBase (M82) | A-10, sent before the address is erased | end |

**Can't delete yet**, each with its way out on the screen: goods on the way (wait or cancel), a call to come (cancel), a service not delivered (cancel or wait), a request still live (take it back), a PayPal payment being sent (a day; when PayPal holds it because nobody has that account: until the day it comes back, which is said, or until they open one). **Not** a reason: a bank dispute (set here: the order's contact details are kept until it closes, everything else goes), a membership.

**Money waiting as a fan** (M89), by what holds it: ready money is paid out **without** the least amount before the account goes; held until {date}: wait for it, or tick "Give up {amount}"; no PayPal email yet: add it, or tick; **ready, but PayPal can't deliver it** (`problem`, a country PayPal doesn't serve, a tax form missing): "PayPal can't pay you the {amount} that's ready. Check how you're paid, or give it up.", with the same tick, so nobody is stuck with an account they can't delete (C21 `forfeit`).

**A person with a site who wants only their purchases gone**: not offered (M48), and no call is needed for it. SB-36 says "This is your whole Levuche account. It also signs you in to your site's dashboard."

**Asking what's kept.** Signed in: "Download everything" above, any time, without deleting; A-12 says when it was asked for, with "Wasn't it you?". A guest: SB-08 or SB-30 first, which proves the inbox; then the same button. By mail to us: staff ask them to sign in, never send data to an address that isn't proven.

**A guest who wants to be forgotten**: signs in once at SB-30 and uses SB-36. No second path, and no staff call that erases a person (`SRV/buyers/forget` goes).

**What can go wrong**

| Case | What happens | Each person sees | Recovers by |
|---|---|---|---|
| They sign in during the wait | Not canceled by itself | Banner "Your account goes on {date}." with Keep my account | |
| They buy again during the wait | Allowed; the order is blanked with the rest, unless it's still open on day 7: then deletion waits until it's done and says so | Banner with the new date | |
| They buy again after it | A new person; nothing joins | | |
| Bought as a guest with another email | Not found, not deleted | "Bought with another email? Sign in with it and delete that too." | |
| The seller refunds later | Money goes back to the card; no email | SS-09 "Deleted buyer" | |
| The buyer disputes later | Works by the bank; facts have no name | | |
| Seller exports buyers after | "Deleted buyer", no email | | |
| Backup restored after a deletion | The list kept outside the backup is run again | | |
| Fan with a paid share taken back later | Written off for the seller (set here: nobody to take it from) | | |
| Two devices press Keep and Delete | R-02 | Last state shown | |

**Done when** after day 7 the old receipt opens a bare order with no file, name or address; no membership charges again; a search of both databases, the sent-email records and the webhook bodies finds neither name nor email; the copy has every order the list had; a creator is told before the press that their dashboard goes too.

## FL-20 A wrong or lost email, a leaked link

**Phase** 1 for a and d, 3 for b and "Make new links to all", 4 for c. Until 3 no call corrects an address (C13), and SS-09 says what works: ask {buyer} to open the order page from the browser they paid in; if they can't, refund the order and ask them to buy again with the right email.

### a. Nothing arrived

| # | Person | System | Msg |
|---|---|---|---|
| 1 | SB-05 (still open after paying) shows "A receipt is on its way to {email}.", and for 24 hours "Not your email, or nothing came? Save this page's address: it opens your order." and to write to {seller} (from phase 3 a link to correct it). **Send the receipt again** from 10 minutes after paying | When the mail bounced (`receipt.status`, C27, also for the buyer): "Your receipt couldn't reach {email}" | |
| 2 | Free download: Send it again, or Use another email | FL-03 | B-01 |
| 3 | SB-08 or SB-30 with the right email | FL-04 | A-02, A-01 |
| 4 | Seller on SS-09: "The receipt didn't arrive: {email} may be wrong" or "Receipt sent to {email} on {date}"; Send the receipt again, same address only, 3 a day. Phase 1 (M46), for the holder of the link and staff on SS-29 too | `POST WS/sales/{id}/receipt/resend`, `POST GUEST/orders/{id}/receipt/resend`, and with the org key `POST SRV/orders/{id}/receipt/resend` (C13) | B-01 |

### b. The email was typed wrong (seller corrects it)

| # | Person | System | Msg |
|---|---|---|---|
| 1 | Buyer writes to the seller; seller checks it's them (order number, last 4 digits, day) | SS-09 shows those to compare | |
| 2 | SS-09: Correct their email, twice. The buyer can ask it too, on SB-05 with the order's link | C13: nothing moves yet (`contactChange`: `asked`); link to the new address, K-32 | B-56a to the new address, with **Yes, this is my email**; B-56b to the old address at the same moment: "An order may move off this email on {movesOnShort}", with **This is my order, keep it here** (M60) |
| 3 | New address: Yes, this is my email, within 24 hours of the ask | `ready`: still nothing moves; `movesAt` was set at the ask, 72 hours after it (K-42, M98). SS-09 and SB-05 say the day. Only when the order's receipt had **bounced** it moves at once | none |
| 3b | Old address presses its button before that | Nothing moves; when the buyer's side asked, the link is made new as well | B-57 to the old address, S-17 to who asked and the owner |
| 4 | Nobody stopped it | The hourly pass: `rekeyBuyer` for this order, link version up, receipt; the old address is kept sealed for 30 days (`contactFix.fromSealed`) | B-56c, the receipt, to the new address; B-56d to the old one, with **This is my order** still in it |
| 5 | Within 30 days the old address presses its button after all (K-43) | The order goes back by itself, link version up; it can't move again without staff | B-57 to the old address, B-57b to the new one, S-17, L-06 to staff |

```mermaid
stateDiagram-v2
  [*] --> asked
  asked --> ready: new inbox says yes, within 24 hours
  asked --> dropped: 24 hours pass, or the seller cancels
  asked --> stopped: old address
  ready --> stopped: old address
  ready --> moved: 72 hours after it was asked, or at once after a bounce
  moved --> put_back: old address, within 30 days
  moved --> [*]
  put_back --> [*]
  stopped --> [*]
  dropped --> [*]
```

The proof step wins over the version without it, because a typed-wrong address twice would hand files to a stranger. The new inbox proves only itself, not that it is the buyer's: the 72 hours and the way back are the buyer's protection against a leaked link or a dishonest seller (M60).

### c. The buyer's own email changed or is lost

From phase 4, signed in: SB-40 makes another email the main one (code to the new one), and the join runs for the **old** address first so guest orders follow. Before that: sign in with the new email; old orders stay with the old one. A buyer session can't change the address that opens a dashboard (C9). Lost inbox: b, for each seller; or FL-21 if a second email was added before. Levuche's staff never move a whole account on someone's word.

### d. The link leaked (phase 1)

| # | Person | System | Msg |
|---|---|---|---|
| 1 | Buyer (signed in or by the link), seller, or Levuche's staff (C48 `newOrderLink`): Make a new order link | C12 raises `link.version`; old links, the calendar file, files' links end. A gift's link belongs to another person and stays | B-55, to the order's email only |
| 2 | Anyone with the old link | 404, as for any wrong link (C12) | none: the page says "Look for our newest email about your order", with sign in |

**What can go wrong**

| Case | What happens | Each person sees |
|---|---|---|
| Leaker presses "Make a new order link" | The new one goes to the real buyer; the leaker loses theirs | |
| Correcting refused | Buyer has an account, or it was moved in the last 30 days: 409 `BUYER_EMAIL_LOCKED`. A request or bank dispute is open, or a file was opened in the last 14 days: the same code, `problem: 'staff_only'`, and only our staff can do it (M60) | "{buyer} has an account, so they change the email there." |
| New address never confirms | Nothing moved | SS-09 "Waiting for {newEmail} to confirm, until {date}.", Stop it |
| Old address says "This is my order" after it moved | Within 30 days it goes back by itself. Later: L-06 to staff | A page that says which, with a way to write to Levuche |
| Someone with a leaked link corrects the email to their own | Their inbox confirms, nothing moves for 72 hours, the buyer has B-56b in the old inbox | The buyer: **This is my order, keep it here**; the link is new at once |
| Stolen inbox | They can sign in as the buyer, at buyer.levuche.com and at each seller | A-03. Sign out everywhere ends every session, the sign-ins at sellers' addresses too (`StoreSessions.endAll`, phase 2). The "This wasn't me" links work signed out, so there the sites Worker reads from BuildBase whose sign-ins end, every five minutes (C58). Then "Also make new links to all your orders" (`POST ME/orders/links/replace-all`, phase 3, one email with the list, B-55b). Staff can hold the person |
| Request or call link in an older email | All old emails' buttons for that order end together | same page as above |
| The buyer has six orders with this seller and one is corrected | Only that one moves. The other five stay with the old email, and in Buyers both rows are counted again, none is merged (31-data 4.13) | |
| Two rotations at once | One version step; both get "New link sent" | |

**Done when** an order can't change hands without a press in the new inbox **and** 72 hours from the first email to the old one, in which it could stop it; the old inbox gets it back on day 29 with one press and not on day 31; the old link and the old file links die within 5 minutes; nobody but the order's inbox ever gets the new link; phase 0's key ring change leaves all links already sent working.

## FL-21 A second email

**Phase** 4, built when asked for (M96); until then "sign in with the other email" is the way · **Who** a signed-in person · **Starts** SB-35 "Add an email" (SB-40).

| # | Person sees or presses | System does | Msg | Next |
|---|---|---|---|---|
| 1 | Types the new email | Sign-in in the last 10 minutes. Same answer whatever the address is. `users_emails` `pending` (C16) | A-05 | 2 |
| 2 | Types the code | `verified`; orders of that address join (`rekeyBuyer`); "We found {n} orders" | A-06 to every other address | 3 |
| 3 | Make main, or Remove | Someone who also has a site signs in fully again first (403 `reauth_required`): that address opens the dashboard. Main: receipts of account orders go there from now. Remove: never the only one; its orders stay | A-07, A-08 | end |

**What can go wrong**

| Case | What happens | They see |
|---|---|---|
| The address has its own Levuche account | Told only after the code proves it. Not joined together in this plan (M47) | A-05b in place of the code. "That email has its own Levuche account, so it can't be added here. Sign in with it to see its orders." |
| Two people add the same address | The first code wins | "That code no longer works" |
| Bought as a guest with an added address later | Joins the account | |
| News stops | One row per address for each seller; Stop on SB-35 stops all of them | |
| Added by a thief with a stolen session | A-06 to the others; Remove and Sign out everywhere in it | |
| A seller sees | Only the email that order was made with | |
| Deleted account | All addresses are forgotten together | |

**Done when** signing in with either email opens the same purchases; removing one keeps its old orders; an unproven address never shows a count or an order.

## FL-22 Hand a site over

**Phase** 4, or when the first person needs it (M92) · **Who** owner gives, someone else takes · **Starts** SS-26, or SS-25 "Hand it to someone".

**A site has one seller at a time, not one for good** (M92). Four reasons bring a new one, and all use the parts of this flow: the old seller winds down (C2) and keeps its orders, buyers, money and Stripe account; products come over as drafts; `site_sellers` gets a row; every read goes by seller (M83).

| Reason (C18) | Who | Starts | Differs |
|---|---|---|---|
| `handover` | someone else takes the site | the steps below, no staff | |
| `moved_country` | the same owner in another country: Stripe can't change the country of a working account | our staff's yes, SS-29 `allowNewSeller` | no offer and no second person: steps 3 to 5, with the owner on both sides |
| `new_business` | the same owner, another company or person by law. Inside one country Stripe may take it on the same account: tried first | staff's yes | the same |
| `came_back` | a site closed for good that wants to sell again | staff's yes | the old seller is closed already; the site goes back online with step 4 |

What moves: the site, pages, address, own domain's setting, drafts, pictures, products (as drafts). What never moves: the Stripe account, old orders, buyers, their yes to news (M25), requests, disputes, the fans' program. Those stay with the **old seller**, which closes by FL-17's clock.

| # | Person sees or presses | System does | Msg | Next |
|---|---|---|---|---|
| 1 | Owner: SS-26, the two lists above, the new owner's email, keep me as admin or leave, types the site's address, Offer it | `POST WS/ownership/offer` (C18), K-33. Refused while: a dispute is open, a refund is pending, payout failing, a close is running, another offer is open, or the owner's own card pays for the site | S-70 to the new owner, S-73 to the owner | 2 |
| 2 | New owner: signs in with that email, reads what they get and don't, Take it over or No thanks | Email proven; terms of Levuche | No thanks, or 7 days: S-72a to the owner. Taken back: S-72b to the person offered | 3 |
| 3 | Accept | In order: `workspaces_owner_changes: accepted`; old seller `windDown` reason `handover` with `formerOwnerId`; items off sale, copied as drafts; `createdBy` changed, `originalCreatedBy` kept (M42); new seller row allowed (`generation: 2`); `sites.seller_ref` set to NULL, and `site_sellers` keeps who sold here from when to when, so events that name only the old seller still find the site; state `done` or `waiting_seller` | S-71a to the old owner, S-71b to the team, S-74 to the new owner; B-50's handover wording to buyers with something open; F-15 | 4 |
| 4 | New owner: SS-02 steps 1 and 3 to 8: country, terms, their own Stripe, contact, policies, each product again | FL-01 rows 3a and 5 to 12 | none | end |
| 5 | Old owner: "Your sales on {site}" in their dashboard: SS-08, 09, 14, 16, 20, 22 for the old seller only | Reached by `?sellerId=`, checked against `formerOwnerId` (C18), not by workspace. Every read of orders, buyers, answers, tips and emails goes by `seller_id`, on both sides (M83) | S-41, S-42 | FL-17 |

```mermaid
stateDiagram-v2
  [*] --> offered
  offered --> accepted
  offered --> declined
  offered --> cancelled: owner takes it back
  offered --> expired: 7 days
  accepted --> waiting_seller: site kept selling before
  accepted --> done: never sold
  waiting_seller --> done: new owner sells, or 90 days pass
```

**What can go wrong**

| Case | What happens | Each person sees |
|---|---|---|
| Site never sold | Steps 1 to 3 without the seller parts | |
| New owner wants to go on with the same Stripe account (same company, new login) | Not offered | "Write to us" |
| Buyer opens an old receipt | "Sold by {old seller}", their contact, their policies; the site's new look isn't used, the neutral page is (set here) | |
| Buyer bought from both | SB-31 shows two sellers, with the site's name on both and "until {date}" on the first | |
| Members | Old membership ends with its paid period; joining the new one is a new purchase | |
| Booked calls | Stay with the old owner: keep or refund before offering | |
| Offer to someone who has a site | Fine: one more site | |
| Email is an admin of the site | Fine, they become owner | |
| Accept pressed twice, or accept and take back at once | One write wins | |
| Stopped halfway | Steps are listed on the row; the hourly pass goes on from the last | "Moving" |
| Old owner deletes their account after | FL-18a for the old seller | |
| Own team member leaves while it's open | Nothing | |

**Done when** after a handover the new owner can't read one old buyer, order, answer, tip or news yes, on any screen, count or export; the old owner can refund and answer a dispute; the old receipts work; the address never went dark for longer than a publish.

## FL-23 One tap from the buyer site into a seller's address

**Phase** 4, built when asked for (M96); until then the order's own page opens a course or members area · **Why** memberships and courses live on the seller's address, which has its own cookie. That address is `<handle>.levuche.page`, never the creator's own domain, so member pages and courses are opened there too (M65) · **Starts** SB-31, or SB-32 once it's built, "Open {seller}" · **Ends** SB-09, a course, or member pages, signed in.

| # | Person sees or presses | System does | Next |
|---|---|---|---|
| 1 | "Go to the course" (a plain form, `POST /go/<workspace id>`, C41) | Buyer Worker calls the sites Worker's `StoreDoor` (binding `STORE_DOOR`, C40) with the session id and the place wanted (from a fixed list: account, member page, course) | 2 |
| 2 | nothing | The sites Worker itself asks BuildBase who the session is and whether they bought from that seller, then makes a sealed link for that site: K-34, once | 3 |
| 3 | "Continue to {seller}", or nothing: the page moves on by itself | The press answers a drawn page, not a redirect, because a form may not be sent on to another domain (M49). Its link is `https://<handle>.levuche.page/access/<code>?to=…`; there the store cookie is set, then 303 to the place, code gone from the address bar | 4 |
| 4 | "Signed in as {email}" on every signed-in page of the store | | end |

**What can go wrong**

| Case | What happens | They see |
|---|---|---|
| Nothing bought there | No link is made | The page, not signed in |
| Link opened twice or late | Dead | SB-08 |
| Already signed in there as someone else | Replaced | "Signed in as {email}" |
| Several emails (FL-21) | The cookie holds the person's proven emails for that seller | |
| Site closed or offline | Goes to SB-05 or SB-09 there | |
| The site has a domain of its own | Never used for this link: levuche.page address of the site | |
| Someone sends their own fresh link to another person | They'd be signed in as the sender for that store: 60 seconds and the shown email limit it. Accepted | |
| The other way, store to buyer site | A plain link to SB-30. A store cookie is never proof there | |
| Sign out at the buyer site | Doesn't sign out of sellers' addresses. SB-38 says so: "Still signed in at a seller's site? Sign out there too." "Sign out everywhere" ends those as well (FL-05) | |

**Done when** one press opens a member page, with scripts off two; the link in the browser's history opens nothing; a buyer session id never appears in an address, a log or a page.

## FL-24 The life of a membership

**Phase** 5, after O2 · **Starts** FL-02 with a membership · **Ends** `ended`.

| # | Person sees or presses | System does | Msg | Next |
|---|---|---|---|---|
| 1 | SB-01: price each period, first and next charge days, how to stop, free trial days, all beside the button | Stripe subscription on the seller's account; the yes is kept with the hash of price, period and how to stop (`buyer_consents`, `membership-terms`); grants run to the period's end + 24 h | B-80, S-01 | 2 |
| 2 | Member pages on the store: signs in at SB-08, or FL-23 | Checked on each open | A-02 | 3 |
| 3 | Trial ends in 3 days | the job | B-81 | 4 |
| 4 | Renews | Invoice paid: one payment more on the same order, tax record for each | B-84; B-82 30 days before a yearly one, once a year for a monthly one | 4 |
| 5 | Card refused | `past_due`, grace 7 days (set here, and 40-infra 6.6); Stripe tries again | B-85, day 4 B-86 | 6 |
| 6 | Pays, or changes the card on SB-51 | `active` | B-84 | 4 |
| 7 | Not paid | Access stops at the grace's end; ended when Stripe stops trying, at most 21 days | B-87 | end |
| 8 | Stop my membership, one press, then confirm | Ends at the period's end | B-88 | 9 |
| 9 | Keep my membership, before that day | Goes on, no new charge now | none | 4 |
| 10 | The day | `ended`; member pages show what they had and "Join again" | none | end |

```mermaid
stateDiagram-v2
  [*] --> incomplete
  incomplete --> trialing
  incomplete --> active
  incomplete --> ended: never paid
  trialing --> active: first payment
  trialing --> ended: stopped
  active --> past_due: card refused
  past_due --> active: paid
  past_due --> ended: Stripe gives up
  active --> ending: stopped, or site closing
  ending --> active: Keep my membership
  ending --> ended: paid period over
  active --> ended: refund and stop now, lost dispute
```

`ending` is `active` with an end day.

**What can go wrong**

| Case | What happens | Each person sees |
|---|---|---|
| Guest | Can stop by the order link; needs a sign-in only for the member pages | |
| Joined twice | SB-01, for that email, before paying: "You've already bought this, and {seller} sells one to each buyer." | |
| Price goes up | B-83 on the 30th day before, not earlier; the seller sets it at least 35 days ahead; needs no yes if they can stop; members keep the old price until then | |
| Refund of one payment | That period's money; access goes on unless "And end it now" is ticked | B-02 |
| Dispute on one renewal | That payment only; membership set to end; lost → ends now | B-16 rules |
| Seller ends one member | At period end, or now with the rest refunded | B-88 "{seller} stopped {membership}", and what comes back |
| Site closing | Ends at the period's end, or now with the unused time paid back (FL-17 step 2); a yearly one with over 3 months left: seller must refund the rest or keep serving; on the "open" list until then (set here). Keep my membership is refused while the site closes | B-50, B-88 |
| Buyer deletes account | FL-19 | |
| Buyer moves to a blocked country | FL-28 | |
| Renewal event lost | Grants have 24 h leeway; K-05 finds it | nothing |
| Stopped on the renewal day | Renewal already charged: the new period is theirs; asks for a refund | |
| Handover | Ends with its period | |
| Owner's Stripe restricted | Stripe may stop charging; access stays to the paid day; To do | S-33 |

**Done when** a member can stop with two presses from an email; no charge ever comes after `ended`; a failed card gives 7 days and then stops; tested with Stripe's test clock over 13 months.

## FL-25 The life of a ticket

**Phase** 5 · **Starts** FL-02 with a ticket · **Ends** used, refunded, or the event passed.

| # | Person sees or presses | System does | Msg | Next |
|---|---|---|---|---|
| 1 | Picks a kind and how many; places left are shown under 20 | Held 30 min; `marketplace_tickets` one row for each place, own code | B-90, S-01 | 2 |
| 2 | SB-50: one code for each place, big, works offline once opened; Add to calendar | Event time with zone and local date | none | 3 |
| 3 | The day before | the job | B-91 | 4 |
| 4 | Door: a team member scans with the phone's camera (shop helper may) | `valid` → `used` once, with who and when | none | end |
| 5 | Seller changes the event | Time or place: all tickets stay valid; full refund offered until a day the seller sets, at least 14 days or the event's start, whichever is first | B-92 | 6 |
| 6 | Seller cancels the event: one press, sees the sum first | Each order refunded, 20 at a time, by the job; the screen counts | B-93 | end |

```mermaid
stateDiagram-v2
  [*] --> valid
  valid --> used
  used --> valid: undo within 10 minutes
  valid --> refunded
  valid --> cancelled: event cancelled
  valid --> passed: event over
```

**What can go wrong**

| Case | What happens | Each person sees |
|---|---|---|
| Same code shown twice | The second scan is red: "Used at {time}, by {name}" | |
| Two doors at the same second | One wins | |
| No internet at the door | Scanner keeps the list and marks; sends them later; the same code at two offline doors both pass, and shows later | "2 to look at" |
| 3 of 5 tickets refunded | Those codes end | |
| Given to a friend | The code is enough; no name on it unless the seller asks | |
| Refund fails for some after a cancel | To do with the names; others go on | S-08 |
| Balance too low to refund an event | Stops, keeps its place, goes on when there's money | S-08; staff L-04 |
| Event moved to another zone's day | B-92 shows old and new with zones | |
| Dispute won by buyer | Code ends | |
| Site closing | Event to come is an open item | |
| Sold out, then refunded | Place comes back on sale | |

**Done when** 500 codes are checked in with two phones and none passes twice online; canceling an event of 200 orders refunds each once, after a stop in the middle.

## FL-26 The life of a course

**Phase** 5 · **Starts** FL-02 with a course · **Ends** never, unless refunded or the account goes.

| # | Person sees or presses | System does | Msg | Next |
|---|---|---|---|---|
| 1 | Pays | A grant for the course | B-95, S-01 | 2 |
| 2 | Start the course: signs in on the store (SB-08, or one tap FL-23) | Store cookie | A-02 | 3 |
| 3 | SB-52: lessons, "Go on with {lesson}" | `course_progress` by grant, saved every 15 s and on leaving | none | 4 |
| 4 | Lesson that opens later | Date from the day they paid | none, or B-96 if they turned it on | 3 |
| 5 | Last lesson | 100% shown | none | end |

**What can go wrong**

| Case | What happens | They see |
|---|---|---|
| Phone and computer at once | The furthest point wins; a lesson done is never undone by an older device | |
| Refund within 14 days, after a few lessons | Seller sees "{n} of {m} lessons opened" on SS-17 and decides | |
| Refund in full | Lessons close; progress is kept for 30 days in case it's undone | "This order was refunded" |
| Seller removes a lesson | Others stay; count is of today's lessons | |
| Seller replaces the video | Same lesson, progress kept if within 10% of the length, else back to the start | |
| Site closing or closed | Lessons go on at the store's address for as long as the site exists there; the video keys belong to Levuche | |
| Handover | Old buyers keep the old seller's course | |
| Bought twice | Furthest of the two | |
| Joined as a guest, then signed in with a new email | Progress is by grant, so it follows | |
| Signs in on ten devices | Allowed; over 3 at one moment pauses the oldest | The oldest player stops |

**Done when** progress survives a change of email, an address change and a device change; a refunded course opens nothing within 5 minutes.

## FL-27 Terms change

**Phase** 1 for sellers' terms (S-60 to S-62), 2 for fans' (F-16).

| # | Who | Sees or presses | System does | Msg |
|---|---|---|---|---|
| 1 | Levuche | New text goes to the archive and the site at least 30 days before (K-36). Each round costs 30 days' notice, so what the terms need goes into one version (O2) | `legal/<hash>` first, then the version list | S-60 to each site's owner; F-16 to each fan. To do row 17 on SS-01 (`terms_changed`, C47) |
| 2 | Owner | "What's different:" in S-60 and the terms sheet: old and new side by side, what it means for money. Agree now, or later | `consents` row, valid from the day | none |
| 3 | Everyone | The day comes, not agreed (M79) | For 30 days (K-45) the site keeps selling what is on sale, under the old terms. Everything that sells nothing can always be published, by editors too. New products, prices, Put on sale and publishing a selling change are refused | S-61, with the day selling stops; once more 7 days before it |
| 3b | Everyone | 30 days later, still not agreed | What's on sale stops: SB-01 says it isn't taking orders right now; pages, orders, refunds and requests go on | S-61, step `stopped` |
| 4 | Owner | Agrees, before or after | Refusal ends at once, and what was on sale is on sale again | none |
| 5 | Fan | The day | New rules for later shares; "Agree and go on" on SB-20 (one program) or `/earnings/terms` from SB-33: **one press for every program under the same terms** (M80, C57 `FanTerms.agree`), a `fan_agreements` row for each. Not agreed in 30 more days: `paused`, `pausedFor: 'terms'`, earned shares paid. Agreeing later starts the link again at once | F-16; F-05 in the words for terms |

**A seller changes their own policy**: a new version goes live at once; each order keeps the version it was bought under (`order_origins.policies`), shown on SB-05 and used by the request form. The text is kept only when an order was made under it, apart from Levuche's own terms, and staff can take a home address out of it (M81).

**What can go wrong**

| Case | What happens |
|---|---|
| Admin tries to agree | "Only {owner} can agree" |
| Whether a seller may go on for 30 days under old terms | Yes (M79) |
| Owner is closing the site | No need to agree; the old terms rule what's left |
| Two versions pass before the owner looks | They agree to the newest; both notices stay readable |
| A buyer had SB-01 open when the policy changed | The press saves the version **shown** (hash in the form); if it's older than a day, the form is drawn again |
| Calls, goods or services open for sale by new terms | O10; same 30 days |
| Text and archive don't match | The nightly check alerts staff; the version isn't shown |
| A copy change with no change of meaning | Still a new version and hash, no new agreement (set here: staff mark it "small") |

**Done when** an order from two years ago shows its own words; no version of our terms is ever shown before its text is in the archive; with old terms a text change publishes and a price change doesn't; a site whose owner never agrees sells yesterday's products for 30 days and not on day 31; a fan with five programs agrees once.

## FL-28 A buyer moves country

**Phase** 1; membership part 5; tax part 6.

| # | Situation | What happens |
|---|---|---|
| 1 | Opens an old order from anywhere | Works. SB-05, SB-08, SB-09, SB-31 never check the country. |
| 2 | Travels and wants to buy | The country of the visit is checked on SB-01 and again on the press. In a blocked country: "Not sold where you are." |
| 3 | Lives in an allowed country, card from a blocked one | Refused after paying by BuildBase's check where the type limits countries: refunded by itself, B-05 |
| 4 | Has a membership and moves to a blocked country | Runs to the end of the paid period, then ends (set here: a renewal there is a new sale). B-88 with its country line |
| 5 | Has a booked call | Goes on. Zones: FL-13 |
| 6 | Goods on the way | The address on the order rules; can't be changed alone |
| 7 | Return from another country | Who pays is the rule sold with the line; for damaged, wrong or not as described always the seller (C10) |
| 8 | Fan moves | PayPal decides whether it can pay there; the money waits |
| 9 | Changes nothing on old orders | `buyerPlace` and `taxRecord` of an order are never rewritten |
| 10 | Unknown country (Tor, some networks) | Free: allowed, saved as unknown. Paid: refused, as today |
| 11 | A free download from a country blocked for paid | India, Brazil, Mexico: allowed. EU, UK, Isle of Man, Monaco: not until phase 6. Cuba, Iran, North Korea: never (M61) |

**What can go wrong**

| Case | What happens | They see |
|---|---|---|
| Our two signs differ (visit DE, card US) | Both kept as evidence; what is sent somewhere: the shipping address decides, everything else: the billing address (C5) | |
| VPN | Treated as the country it shows | |
| Country opens in phase 6 | Old refusals don't change; new orders carry the new rule version | |
| Seller moves country | Stripe can't change the country of a working account, so the site gets a new seller: FL-22, reason `moved_country`, with our staff's yes. The site, its address and its pages stay; orders from before stay with the earlier account | SS-02 "Set up selling again" |

**Done when** a buyer in Germany opens, downloads and asks for a refund on an order bought in the US, and can't buy a new paid product.

## FL-29 Something is down

**Phase** 0 and 1 · **Words**: the quotes here are sketches; the tests read 50. **Rule**: say what is true, keep what was typed, never show an empty list for "we couldn't read it", never say "paid" or "not paid" without knowing.

| Down | Buyer | Fan | Seller | Money | When it's back |
|---|---|---|---|---|---|
| **BuildBase API** | Creator's page stays up. SB-01: payment can't start, nothing was charged (50 SB-01). SB-05: SB-12, the order is safe (50 SB-12). SB-31: SB-39 at once, because the buyer site keeps no copy of anyone's list (M4) | SB-39 | "We can't show this right now. Nothing is lost." Try again. Editor works | Stripe pages already open can be paid | Stripe's own tries and K-05 fill in; receipts go late, not twice |
| **BuildBase jobs or queue** | Emails late | Payments next day | Reminders late | none lost | Each reminder reads the state first (R-06); nothing older than 48 h is sent as if new: day 3 and 6 merge into the latest one |
| **Stripe** | Checkout can't open: same words. Card page is Stripe's | | Refund "Checking with Stripe"; SS-14, SS-20 "Stripe is slow to open." | A refund may be sent: stays `pending`, never pressed twice | K-05 settles |
| **Stripe events only** | "Still confirming your payment", "Don't pay again." | | Order appears up to an hour late | Right at Stripe | K-05 |
| **Email (Mailgun)** | Order page is the receipt. SB-04 "It may take longer than usual". Sign-in codes don't come: SB-30 says that emails are having trouble and that receipts' links still work. | | SS-01 shows everything | none | Tried again by the hourly pass, 5 tries (R-05), then L-07; codes older than 10 min are not sent |
| **Email near the day's limit** (M54) | News from sellers stops at 60% of the day. Receipts, sign-in and money notices always go, last to stop | At 80% F-07 waits | At 80% the notices one can turn off wait, then one sum; disputes, failed payouts, things to do go on | | L-02 at 80%; the rest the next morning |
| **Levuche D1 `DB`** | Pages from the last copy; `/buy` can't check: the same words as above; receipts: `levuche.page/order` draws the order without the site's look (set here: it must not need `DB`) | Join page down | Dashboard down | none | |
| **Levuche's selling tables** (in the same `DB` for now, read through `sellingDb()`, M93; on their own only after the move) | Buying goes on, except a service: its answers must be kept first, so that press says "Busy" with the form kept (C44). SB-05 without answers and tip | | SS-10 "Can't read this one." | none | The hourly catch-up (C51) writes missing `order_origins` from the order's `metadata` (C25). A yes to news is written again from `lv_news` in the same place. A tip's message lost in that hour stays lost: it isn't kept twice, and the screen says no message was left |
| **R2** | Delivered work and pictures: "We can't open this file right now". Bought files are BuildBase's: they open | | Uploads refused, form kept | | |
| **sites Worker** | All creator pages and SB-05 | SB-10 | | none | Buyer site still lists; order buttons fail with SB-39's words |
| **Buyer site** | Receipts, stores and SB-05 work | Waiting money is safe | | none | |
| **PayPal** | | The payment reads "On its way" | | Never sent twice: state asked first | Next daily run |
| **Cloudflare itself** | Nothing opens | | | Stripe goes on | Status page |
| **The whole BuildBase database is restored from a copy** | An order of the last hour may be missing: "We're putting some orders back" | | Selling is paused by the kill switch while it runs | Stripe is the truth: its events since the copy are replayed, compared with Levuche's `selling_events`, then selling opens | Runbook in 40-infra 12.6; deletions run again after it |

**What can go wrong**

| Case | What happens |
|---|---|
| Half down: slow, over 8 s | Treated as down for that press; the same key makes the retry safe |
| A seller presses Refund and the answer never comes | "Checking"; the button returns only once Stripe says no |
| Kill switch pulled by staff | SB-01 "Not taking orders right now"; every order, refund and request goes on |
| A site gets very busy | Its own buyers may see 50 SB-01's "One quick check"; other sites don't (own bucket for buying, 3,000 a minute, C26; caps per seller and visitor, M72) |
| Someone floods checkouts | No app-wide stop. Alert at 5 times the usual hour, then the runbook: that seller's switch, block the range |
| A webhook's work fails half way | 500 and no row: BuildBase sends it again, and the catch-up finds it too (M66) |
| Down on day 7 of a request | Buyer's right to write to Levuche counts from the deadline, not from the email |
| Down on the last day to answer a dispute | "Open Stripe" link stays on the page even when nothing else can be read |

**Done when** each row was provoked on dev with the stand-in and shows the words given; a sale made during a one-hour stop of webhooks ends up complete; no screen shows zero orders when it couldn't read them.

## FL-30 A page is removed from a site

**Phase** 1 · **Who** anyone who may edit the site takes it out of the draft (app/docs/ROLES.md:53); it goes live by someone who may publish, checked by the server · **Starts** the editor's page strip · **Ends** the next publish.

Removing one page is always allowed and touches no order (M1). It isn't closing. It is also the way of someone who wants to stop selling and keep the pages (M63): take each selling section off, publish; the site stays, orders go on.

| # | Person sees or presses | System does | Msg | Next |
|---|---|---|---|---|
| 1 | Remove page. If it sells: "{n} products are only on this page. They leave your site when you publish. Buyers who have them keep them." | Draft only | none | 2 |
| 2 | Undo, or Publish | Publish's list: the page, and for each product "{product} is no longer on your site. Buyers who have it keep it." | none | 3 |
| 3 | Live | The page and its sections are gone; `sale_confirmations` rows stay; menu and links fixed or listed as broken | none | end |
| 4 | SS-04: the product reads "Not on your site yet. Add it to a page." | Product in BuildBase isn't changed | none | FL-01 step 10 |

**What can go wrong**

| Case | What happens | Each person sees |
|---|---|---|
| Buyer has `/buy/<block>` open | The press finds the section isn't live and refuses. Nothing is charged | "Not on sale right now" + Back to {seller} |
| Buyer is on Stripe's page | Pays: a normal order. `order_origins` keeps page, section, version | SB-05; "Back" goes to the site's Home |
| Someone opens the page's old address | 404 with the site's menu, or a redirect if the owner set one | |
| Ad or fan link to that page | 404 page keeps `ref=` in its links | "Page not found", Go to {seller} |
| The same product is on another page | Still on sale there | SS-04 names the other page |
| Page comes back from an older version | Its sections come back **not** on sale; Put on sale is asked again if the price or text changed | |
| Home is removed | Not possible; another page must be Home first | |
| $20 upgrade refunded | What's live stays; the next publish with several pages asks | |
| The page held member or course content (5) | Refused while members can see it: "{n} members use this page. Move it first." | |
| Two people: one edits the page, one removes it | The editor's next save: "This changed while you were looking. Here's how it stands now." with their text to copy | |
| A page takes a reserved address (`/members`, `/learn`, `/purchases`, `/messages`) | Refused at naming, from phase 0 | |

**Done when** an order bought on a removed page opens with its product, files and policies as before; the product can be put on another page without making it again.

---

## F. Cross-check: what every flow covers

y = in the flow's own table, R = by a shared rule (section D), n/a = can't happen.

| Flow | Guest / signed in | Phone / computer | Two at once | Pressed twice | Lost or late event | Money moved | Closed site | Deleted account | Member removed | Zones | Part refund | Several items | Free / paid |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 01 | n/a | y | y | R | R | n/a | n/a | n/a | R | n/a | n/a | y | y |
| 02 | y | y | y | y | y | y | y | R | n/a | y | states | y | y |
| 03 | y | R | n/a | R | R | n/a | R | R | n/a | n/a | n/a | n/a | y |
| 04 | y | y | R | R | R | n/a | y | y | n/a | R | R | R | R |
| 05 | y | y | y | y | y | n/a | R | R | n/a | n/a | n/a | y | R |
| 06 | y | y | y | y | y | y | y | y | y | R | y | y | y |
| 07 | R | R | R | R | y | y | y | R | R | R | y | y | n/a |
| 08 | y | R | y | R | R | y | R | R | R | y | R | R | y |
| 09 | R | R | R | R | R | R | y | y | R | R | R | R | R |
| 10 | R | R | y | y | y | y | y | y | R | n/a | y | y | n/a |
| 11 | R | y | y | R | y | y | y | y | y | R | y | y | n/a |
| 12 | R | y | y | R | y | y | y | y | R | R | y | y | n/a |
| 13 | R | y | y | R | R | y | y | R | y | y | y | y | y |
| 14 | R | R | y | R | y | y | y | R | R | R | y | n/a | n/a |
| 15 | y | y | y | R | y | y | y | y | y | R | y | n/a | n/a |
| 16 | n/a | R | y | R | y | y | R | R | n/a | R | R | y | n/a |
| 17 | R | y | y | y | y | y | y | R | y | R | R | y | y |
| 18 | R | R | y | R | y | R | y | y | y | R | R | y | y |
| 19 | y | R | y | R | y | y | R | y | n/a | R | R | y | R |
| 20 | y | R | y | R | R | R | R | R | R | y | n/a | n/a | y |
| 21 | y | R | y | R | R | n/a | R | y | n/a | n/a | n/a | y | n/a |
| 22 | R | R | y | y | y | y | y | y | y | R | R | y | y |
| 23 | y | R | R | y | n/a | n/a | y | R | n/a | n/a | n/a | n/a | n/a |
| 24 | y | R | R | y | y | y | y | y | R | R | y | n/a | y |
| 25 | R | y | y | y | y | y | y | R | R | y | y | y | R |
| 26 | y | y | y | R | R | R | y | R | n/a | R | R | y | n/a |
| 27 | R | R | R | R | n/a | n/a | y | R | R | n/a | n/a | n/a | n/a |
| 28 | R | R | n/a | n/a | n/a | y | R | n/a | n/a | y | n/a | n/a | y |
| 29 | R | R | R | y | y | y | R | R | n/a | R | R | R | R |
| 30 | R | R | y | R | y | y | y | R | y | n/a | n/a | y | R |

## G. Messages: where each gap went

The first draft had ten gaps, G-01 to G-10. All are written in 50-messages.md now; use the ids of the second column only.

| Was | Id in 50 | Flow | Says |
|---|---|---|---|
| G-01 | S-18 | FL-06, FL-07 | You said yes, and it isn't done yet (K-14, 3 times) |
| G-02 | B-17 | FL-06 | Your request is closed because we didn't hear from you; open it again until {date} (K-13) |
| G-03 | B-09 | FL-06, FL-10 | A refund came back |
| G-04 | S-19 | FL-09 | {buyer} wrote to Levuche; Levuche's question; what Levuche decided |
| G-05 | S-32 | FL-01 | Stripe needs details, is still checking, or refused |
| G-06 | A-12 | FL-19 | Your copy is ready |
| G-07 | S-70, S-71a, S-71b, S-72a, S-72b, S-73, S-74, B-50 (handover words) | FL-22 | Offer, done, ended, taken back |
| G-08 | B-88 | FL-24 | The seller stopped your membership, and what comes back |
| G-09 | B-88 | FL-28 | It stops because it isn't sold where you live now |
| G-10 | B-56a, B-56b, B-56c, B-57 | FL-20 | Confirm at the new address (it moves 72 hours after the ask), stop at the old one, receipt after the move, stopped or put back |

Added by review round 1 (words: 50, sending: 30 section 6):

| Id | Flow | Says |
|---|---|---|
| B-24 | FL-04 | Your invoice, sent to the order's own address (M64) |
| B-22 | FL-06, R-19 | Your request was taken back. **I didn't do this** reopens it for 7 days |
| B-23 | FL-07, FL-08, FL-12 | You said you'll wait; you said you've sent it |
| B-29 | FL-07 | Send it back by {date}, 3 days before |
| S-39 | FL-01 | The code that confirms the email buyers write to |
| L-08 | FL-12 | To staff: a seller nears the US numbers for large sellers of goods |
| B-08 | FL-12 | Two endings: silence waits, or silence cancels by {answerBy} (K-41) |
| B-18 | FL-09 | Two openings: you wrote to us, or the seller said yes and didn't do it |
| B-35, B-35b | FL-09, FL-13 | Two choices, a reminder, and what happens without one |
| B-45, B-45b | FL-14 | The last day, what closes, what happens to the deposit; once more 2 days before |
| B-55b | FL-20 | New links to all orders, one email |
| B-56d, B-57b | FL-20 | To the old address when the order moved; to the new one when it went back |
| L-09 | FL-15 | To the owner: the fans' balance is short |
| F-05 | FL-15, FL-27 | Paused by the seller, or until you agree to the new terms |
| F-11a, F-11b | FL-16 | Also for the first address; **Stop this** works signed out for 72 hours |
| S-61 | FL-27 | Three steps: `day` (what is refused, when selling stops), `week` (7 days before), `stopped` |

What this file asked to change in 07's words, and where it stands in 50 on Dec 25:

| Where | Must say | In 50 |
|---|---|---|
| A-09, SB-36 | Files no longer open, not even from receipts (M23) | done |
| S-40, SS-21 "Nothing is open" | Takes no new orders now, is closed on {date} (M32, K-24) | S-40 done |
| S-42 | Nobody else can take the address (M31) | done |
| SB-40 "Bring them together" | Not in this plan (M47) | done |
| SB-05a "It didn't arrive" | M13's windows (K-15) | done |
| B-56 "The old link stops working" | Only after the move, 72 hours after it was asked and once the new address has confirmed (M60, M98) | done |
| SB-36 "A membership: stop these first" | Set to end by the deletion itself (C19) | done |
| SS-25 "once they've closed, from {finalOn}" | Once nothing is open that somebody can do; nobody waits the 180 days (C1) | with 50 |
| SS-15 "Buyers see changes once you publish" | At once (C50, D40) | with 50 |
| SB-36 "Bank looking: wait until it decides" | A bank dispute doesn't stop a deletion (C21) | done |
| SB-05a, SB-05c files "25 MB each" | 25 MB together (M39) | done |
| SS-02 has six steps | Eight, as 11-screens-seller SS-02 and FL-01: country first, "Put it on your site" last | with 50 |
| SS-20 "Download as a PDF (phase 3)" | Phase 1 (C3 `facts.pdf`) | with 50 |
| Hosted sign-in page | "Continue as {email}?", "Not you? Use another email" (FL-05) | with 50; the page itself has to be built at BuildBase (FL-05) |

## H. What these flows asked of 30-api.md

Its own answer is 30-api section 12.3. Looked up on Dec 25, 09:25 UTC.

| Need | Flow | Answered by |
|---|---|---|
| `seenRefunded` on the refund body, 409 `ORDER_STATE_CONFLICT` when it differs | 06, 10 | C7, for every refund, checked in the write that counts it, after the look-up of a retry |
| Deleting only what one bought | 19 | Dropped: M48 |
| Once the seller moved a call, the buyer may cancel until it starts for all their money | 08, 13 | C36 |
| The buyer's "Cancel and get a refund" and "I'll wait" after B-08 | 08, 12 | C30 `late/answer`, C42 `/order/late` |
| Alert to staff when the amount paid isn't the order's | 02 | C7 `order.payment_mismatch`, L-05 |
| Request `redeliver`: add a file to one order only | 09 | C10 `…/lines/{lineKey}/files` |
| Reminder merge after a stop: never two overdue reminders of one request | 29 | Section 7, request clocks: only the newest step is sent |
| What changed since | R-03 | C25, read by C51 |
| Email status on a sale | 10, 20 | C13 `receipt.status`, for the receipt |
| Entry point on the sites Worker that checks a buyer session itself and makes the store link | 23 | C40 `StoreDoor`, C41 `/go/<workspace id>` |
| The seller's "I missed it" on a call, with B-35 and the buyer's choice | 09, 13 | C36 `seller_missed` |
| A request opened by the system when a cancel's refund failed | 08 | C10 |
| Sending S-60 to S-62, F-16, S-01c, F-07, F-13 | E | C51, C35, C6 |
| One call for the seller's yes, and "Try again" as the same call (M69) | 06 to 09 | C10 `accept` |
| An event when a refund has settled, and `order.refund_failed` also for one refused at once (M70) | 02, 06, 10, 17 | C7, 6.2 `order.refund_settled` |
| What a close still owes, kept and tried until it has gone | 17 | C2 `windDown.refunds`, `why: 'refund_failed'`, `'negative'` |
| Silence after a late notice cancels and refunds, once (M57) | 12 | C30, phase 1 |
| Tracking changed, "It hasn't gone yet" | 12 | C52 |
| 72 hours before an order moves, 30 days to put it back (M60) | 20 | C13 `movesAt`, `fromSealed` |
| A new order link in phase 1, by staff too | 20 | C12, C48 `newOrderLink` |
| The buyer's choice after a missed call | 09, 13 | C55 |
| The seller's answer to Levuche, Levuche's question to the buyer | 09 | C10 `answer-levuche`, `ask-buyer` |
| "I didn't do this" on a request taken back | 06 | C10, C42 `/order/undo-withdraw` |
| "I paid them another way", "Leave it" | 06, 10, 11 | C53 |
| Stop a PayPal change signed out; try the same address again; country and name | 15, 16 | C14, C56 |
| Why a fan is paused, why nothing goes out | 15, 16, 27 | C15 `pausedFor`, `nextPayout.why`; C57 |
| Ready money paid before an account goes (M89) | 19 | C21 |
| The guest calls with the visitor's address (M71) | all | C37 |
| New way to join a call that starts within 24 hours | 13 | C36, `booking.updated` with `joinChanged` |
| Limits for each seller and visitor, open holds | 02, 29 | C38 |
| The rest of a deposit only after delivery | 14 | C60 |
| Sign out everywhere, at the stores too | 05, 20 | C58 |
| A refund that fails after its request was `resolved` | 06 | C10, table of states |
| A helper's note to the team, "Ask them" | 06 | C10 `team-note` |
| Staff hide one message | 09 | C10 `SRV/messages/{id}/hide` |
| Monthly email for a site that is offline with orders open | 18 | No (C43): each due thing has its own email |
| Pausing a fan 30 days after unagreed terms; the job that ends an unanswered offer | 27, 22 | C51 with C35; section 7, owner change |
| A booking's own local time, worked out again when the clocks change | 13 | C36, `startLocal` in 31-data 4.16 |
| A yes to news or a tip's message lost while the selling tables can't be written | 29 | C25 `lv_news`, C51; a tip's words stay lost |

The rows of review round 1 (from "One call for the seller's yes" to "Sign out everywhere") stand here in the names the findings give; 30 is changed to them at the same time, with C52 to C62.

## I. Decided in this file

Small open details, each one line. Overturn any here and change the flow it names.

| # | Decision | Flow |
|---|---|---|
| 1 | Seller contact is a setup step of its own and saved at once | 01 |
| 2 | One product for each checkout; no cart on creator pages. Everything after paying is written for several lines | 02 |
| 3 | Nothing is prefilled on SB-01, also for signed-in people | 02 |
| 4 | A repeat free claim looks like a first one, and sends the receipt again | 03 |
| 5 | An address typed is shown back only on the answer to that press | 03 |
| 6 | The buyer site always shows whose account it is and asks for one press, even when BuildBase remembers the sign-in | 05 |
| 7 | Signing out at the buyer site leaves the dashboard signed in; "everywhere" ends both | 05 |
| 8 | A refund can be asked for until the later of 14 days and the seller's own window; after that it's a question without a clock | 06 |
| 9 | Damage window when no delivery day is known: from the day the buyer names, at most 44 days after sending | 09 |
| 10 | A cancel whose refund failed opens a refund request by itself | 08 |
| 11 | B-33 also goes when the way to join changes within 24 hours of the call | 13 |
| 12 | B-50 waits 24 hours after Close | 17 |
| 13 | A close is never final before its 30 days of undo are over | 17 |
| 14 | The address of a site that sold is never given to someone else (now M31) | 17 |
| 15 | An owner may delete their account once nothing is open that somebody can do, without waiting 180 days, a bank's payout or a fan's address | 18 |
| 16 | A bank dispute doesn't stop a buyer from deleting their account | 19 |
| 17 | A guest who wants to be forgotten signs in once and uses the same screen | 19 |
| 18 | A corrected email moves the order 72 hours after it was asked for, once the new inbox has confirmed, and can be put back for 30 days (now M60, M98) | 20 |
| 19 | After a handover, old receipts use the neutral page with the old seller's name and policies | 22 |
| 20 | Membership grace is 7 days | 24 |
| 21 | A yearly membership with over 3 months left keeps a closing site open until refunded or served | 24 |
| 22 | SB-20 keeps the app's own sign-in; only buyer.levuche.com uses the buyer client | 15 |
| 23 | A membership ends with its paid period when the buyer now lives in a blocked country | 28 |
| 24 | A part refund that was less than asked is answered by a **new** request, not by reopening | 06 |
| 25 | A return that came back damaged or empty can be turned down; the buyer may write to Levuche at once | 07 |
| 26 | A missed call nobody chose about opens a refund request, it doesn't refund by itself | 09, 13 |
| 27 | A disputed parcel is held back, with "Send it anyway" behind it | 11, 12 |
| 28 | Deliver is saved first and the rest charged after it, so a refused card never stops a delivery | 14 |
| 29 | An owner's sites start closing on day 7, not at the press | 18 |
| 30 | A new order link can be made from phase 1 | 20 |
| 31 | "Unpaid" exists only after delivered work; else the deposit goes back | 14 |

## J. Order of building the flows

| Phase | Flows, in this order |
|---|---|
| 0 | the order door under FL-04a (M91); FL-29 drawn error pages, FL-30's reserved addresses, purge guard of FL-17, key ring and text archive under FL-04a and FL-27, who may read what (SS-08, SS-13, SS-14), and limits on checkouts (FL-02) |
| 1 | FL-04a (the order page with **every** action, on `levuche.page` and every site), FL-04b (store sign-in, on before closing), FL-02, FL-03, FL-10, FL-11, FL-20 a and d, FL-17, FL-18, FL-13 and FL-08's part a buyer may do alone, FL-12 with the late notice (K-41), FL-14, FL-01, FL-27, FL-28, FL-30 |
| 2 | FL-05 (after BuildBase's "Continue as" page), FL-04c, FL-16, FL-15 (screens and emails), FL-27's fans, FL-19 |
| 3 | FL-06, FL-08's asking, FL-09, FL-07, FL-13's missed call, FL-20 b and "Make new links to all" |
| 4 | FL-22 when the first person needs it (M92); FL-21 (with FL-20 c) and FL-23 when asked for (M96) |

**Inside phases 0 and 1 Release 1 comes first** (M94, 70-work): downloads, tips and free things: FL-01, FL-02, FL-03, FL-04a and b, FL-10, FL-20 a and d, and of FL-11 the one email with the date. Of FL-19 Release 1 has the erasure itself (row 6, asked for in BuildBase's own account window) with our half on `buyer.erased` (C34); its screens on the buyer site wait. FL-17 and FL-18 wait for the first seller who wants to close (deleting what sold is refused from Release 1 on), FL-12 to FL-14 for their type going live, the rest of FL-11 for the first dispute.

| Phase | Flows, in this order |
|---|---|
| 5 | FL-25, FL-24, FL-26 (after FL-23) |
| 6 | FL-28's tax part, with EU and UK withdrawal beside FL-06 as its own button |
