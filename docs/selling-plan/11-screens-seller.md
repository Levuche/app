# 11 Seller screens: SS-01 to SS-29

What each selling screen in the dashboard is, does and says, in enough detail to build it without asking. `00-master.md` wins over this file. Calls are named by id (`C..`) and written out in `30-api.md`; tables in `31-data.md`; words in `50-messages.md`. **This file decides the menu, the screens, their parts, filters, buttons and steps; 50 decides the words and follows this list (M87)**: a word that differs there wins, a part that is missing there is still built; journeys in `12-flows.md`; tokens and fixes `F..` in `20-design.md`. Today's code was read on Dec 25, 2026 at app `03861b2`. Nothing was run. Names that came in after the reviews (C37 to C62, new To do kinds, `allowNewSeller`) are listed in `reviews/f1-names.md` until every file holds them. Changed after review rounds 1 and 2; master sections 2.1 to 2.3 are followed. **What is built first**: Release 1 (M94) and what every later part waits for stand in 70-work; a phase number here is the latest it may be. **"Built when asked for"** (M96) or **"when first needed"** (M92): written down in full and kept, built only then; until then no screen shows a button, link or empty place for it.

**Short paths**

| Short | Means |
|---|---|
| `SITE/` | `app/src/app/(app)/sites/[workspaceId]/` |
| `SEL/` | `SITE/selling/` |
| `MAIN/` | `app/src/app/(app)/(main)/` |
| `CMP/` | `app/src/components/` |
| `UIK/` | `app/src/components/app-ui/` (20-design calls it `AUI/`) |
| `TBL/` | `app/src/components/data-table/` |
| `LIB/` | `app/src/lib/selling/` |
| `COPY` | `app/src/lib/selling-copy.ts` (`CREATOR_SELLING_WORDS`) |
| `SDK/` | `sdk/src/` |
| `<site>` | `/sites/<workspace id>` |

**Marks**: **keep** = stays as it is · **change** = same screen, listed changes only · **new** = doesn't exist today. "Problem D5" and "F20" are the lists in research 02 part F and 03 section 6.

## Contents

0. Rules every screen follows · 1. The Selling menu · 2. Screens SS-01 to SS-29 · 3. Which problem is fixed where · 4. What answers this file's asks · 5. Order of work

---

# 0. Rules every screen follows

## 0.1 Where a site stands: `sellingStage`

One pure function decides what every screen shows. New file `LIB/stage.ts` (test `LIB/stage.test.ts`), read once per request through `SEL/load.ts`.

| Stage | True when, first match wins | What it means |
|---|---|---|
| `closed` | `sites.closed_at` set, or seller `windDown.state` is `closed` | Final. Nothing sells, everything stays readable |
| `closing` | `sites.closing_at` set, or `windDown.state` is `closing` | No new sales; work goes on |
| `stopped` | It sold (`sites.first_order_at` set, or seller `firstActiveAt` set) and can't sell now: BuildBase says no `canSell`, or the 30 days of new Seller terms are over without the owner's yes (M79) | Reason below |
| `selling` | `first_order_at` set and BuildBase says `canSell` | The normal life |
| `ready` | `canSell`, no order yet | Set up, first sale to come |
| `off` | Never sold, and staff turned selling off (`sites.selling_allowed = 0`) | |
| `new` | Never sold, can't sell yet | Setting up |
| `unread` | BuildBase didn't answer in 5 s | Use local facts: `first_order_at` set → draw as `selling` with the banner of 0.4 row "Part failed"; else as `new` with Try again |

```ts
export type SellingStage =
  'closed' | 'closing' | 'stopped' | 'selling' | 'ready' | 'off' | 'new' | 'unread';
export type StopReason =
  | 'stripe_needs'   // seller.status restricted or displayStatus action_needed and past due
  | 'stripe_ended'   // rejected, unsupported, disconnected, or closed outside our closing: final
  | 'levuche'        // seller paused by the app owner, or selling_allowed = 0
  | 'levuche_all'    // the kill switch ops_flags.selling
  | 'owner_blocked'  // C1 paused the seller because its owner may not use Levuche
  | 'terms'          // new Seller terms, 30 days over, the owner hasn't agreed (M79)
  | 'unknown';
export interface SellingStand {
  stage: SellingStage; everSold: boolean; reason: StopReason | null; reasonText: string | null;
  needsHolder: boolean; holderName: string | null;   // selling_holder left; stage stays what it was
  termsDue: { startsOn: string; stopsOn: string } | null;  // new terms not agreed yet
}
```

**Whoever set up selling left** (`needsHolder`) is not a stop. `canSell` doesn't look at the holder (os/packages/shared/src/utils/commerce/marketplace.ts:764-784); only Publish does (`holder-missing`, app/src/lib/selling/gates.ts:532). So what's on sale stays on sale, and nobody can publish a change to what sells until the owner agrees again.
`stripe_ended` doesn't stop a close: a site whose seller Stripe ended can still press Close (C2), and then reads as `closing`, then `closed`.
A site closed while Levuche had paused it keeps `status = 'paused'`; what visitors and we see goes by `closing_at`, so undoing the close brings the pause back, not a live site.

`everSold` = `first_order_at` set, or `everSold` true in C2's `open-items`.

## 0.2 The gate in front of a screen (fixes D4)

Today `sellingScreen` hides Orders, Refund, Bookings and Payouts the day Stripe pauses the seller (app/src/app/(app)/sites/[workspaceId]/selling/screen.tsx:36-39). Change its second argument from `needsSale` to:

```ts
sellingScreen(workspaceId, { needs: 'everSold' | 'canSell' | 'seller' | 'nothing' })
```

| `needs` | Draws the screen when | Used by |
|---|---|---|
| `nothing` | always | Overview, Seller details, Emails you get, Start selling |
| `seller` | a seller exists in BuildBase (any status) | Payouts, Documents, Bank account, Tax, Shipping, Products |
| `everSold` | `everSold`, or stage is `ready`, `selling`, `stopped`, `closing`, `closed` | Orders, one order, Service orders, Bookings, Inbox, Buyers, Bank disputes, Affiliates |
| `canSell` | stage is `ready` or `selling` | Emails to buyers |

Not met → `SetupPending` (keep), for stage `new` or `off` only. For `stopped`, `closing`, `closed` the screen always draws, with the stage banner of 0.4.
`sellingVisible` must not redirect a site that ever sold: change `SEL/screen.tsx:34` and `SEL/layout.tsx:23` to `sellingVisible(site, env) || everSold`. The kill switch and staff's switch stop **new sales only**.
No `seeSales` (editor, viewer) → `EmptyState kind="no-access"`: "Only the owner and admins can see orders and money." + "Ask {ownerName}." No redirect to Start selling any more: it answered a question nobody asked.

## 0.3 Presses: one behaviour everywhere

| Moment | Rule |
|---|---|
| Look | One `Button look="primary"` per screen. Others `secondary` or `ghost`. `danger` opens a dialog; `danger-fill` only inside it. Never `buttonClasses('outline')` in new code (F23) |
| Working | `loading` on the button pressed, words change to the "-ing" form, the other buttons of the same dialog are disabled. A second press does nothing |
| Key | A press that writes makes one `Idempotency-Key` (`crypto.randomUUID()`) when its dialog opens and keeps it for retries of the same values. BuildBase's hooks do it themselves (`useRefundSale`, `useSellerBookingActions`) |
| Success | Toast (`useToast().show`), 4 s, and the screen shows the new state without a reload. If the thing left the list, focus goes to the list's heading |
| Failure | Toast `err` for a small press; for a dialog, `Banner tone="err"` inside it, dialog stays open, what was typed stays. Always the shared words: "That didn't go through. Your text is still here. **Try again**" with BuildBase's reason in front when it has one |
| 409, someone else was first | "This changed while you were looking. Here's how it stands now." The screen reads again; nothing typed is lost |
| 403, off the team since the page opened | "You no longer help run this site." **Your sites**; what was typed stays on the screen to copy |
| 401 | "You've been signed out. Sign in again and you'll come back here." → sign-in, back to the same address |
| 429 | "Too many tries. Wait a few minutes, then try again." |
| 503, writes paused (`WRITES_PAUSED`) | "We're putting something right. Nothing was changed or charged. Try again in a few minutes." The banner of 0.4 comes with it |
| Offline | `OfflineBanner` (exists). Buttons that write are disabled with the tip "You're offline" |
| Agents | Any press marked **person only** answers 403 `AGENT_NOT_ALLOWED` to an agent's session (`LIB/person-only.ts` on our side, 30-api 9.2 and 9.3, lines A, on the server). BuildBase knows such a session by the mark it gets when it is made (M75, C59); our own check stays beside it. BuildBase refuses it too. Marked on: refund, "I paid them another way", answer or let go of a dispute, a new order link, close, undo, hand over, change payout or contact details, send to buyers |

## 0.4 States every screen has

| State | Look and words |
|---|---|
| Loading | Lists: server-drawn, the shell stays. Client parts: `useSkeleton` (nothing for 300 ms, then at least 400 ms), `TableLoading rows={3}`. Read out once: "Loading…" |
| Whole screen can't load (F20, D34) | `EmptyState kind="error"` · "We can't show {what} right now. Nothing is lost." · Button **Try again**: 20's `TryAgain` (`CMP/try-again.tsx`): a link to the same address, so it works before scripts; once they run, `router.refresh()` in place · `reference` = the request id |
| Part failed | `Banner tone="err"` over that part with **Try again**; the rest of the screen draws. Never an empty list in place of a failed one |
| Empty, first use | `EmptyState kind="first-use"`, at most 2 buttons |
| Nothing matches | `TableEmpty kind="no-results"` + "Clear filters" link |
| No access | `EmptyState kind="no-access"`, says who can |
| Read only (sees, can't act) | Buttons left out, one line: "Only the owner and admins can …" |
| Long names | Wrap, never cut: `[overflow-wrap:anywhere]`. Product names in table cells wrap to 3 lines, then "…" with the full name in the `Tip` |
| Nothing typed is ever lost | Forms keep their fields after any failure |

**Stage banner** (`SEL/stage-banner.tsx`, new; `Banner`, one per screen, over the screen's content; drawn by `SellingFrame` from a new prop `stand`):

| Stage, reason | Tone | Words | Button |
|---|---|---|---|
| `stopped`, stripe_needs | err | **Your site can't take orders.** Stripe needs more details from you{by date}. Orders you have still need sending, delivering or refunding. | Owner: Give the details → `<site>/selling/bank`. Admin: no button, "Ask {ownerName} to do it." |
| `stopped`, stripe_ended | err | **Stripe closed your payments account.** Your site can't take orders. You can still see and finish the ones you have. We can't send refunds from here any more: refund in Stripe if you can still sign in there, or pay the buyer another way and say so on the order. | Write to Levuche → levuche.com/contact |
| `stopped`, levuche | err | **We paused selling on your site.** {reasonText} Orders you have still need sending, delivering or refunding. | Write to Levuche |
| `stopped`, levuche_all | warn | **Selling is paused on Levuche right now.** It's nothing you did. Orders you have are safe, and you can still work on them. | Service status → status page |
| `stopped`, owner_blocked | err | **This site can't take orders.** Its owner can't use Levuche any more. Finish the orders you have. | Write to Levuche |
| `stopped`, terms | err | **Your site can't take orders until the new Seller terms are agreed.** They changed on {startsOn}. Orders you have still need sending, delivering or refunding. | Owner: Read and agree (the terms sheet). Admin: "Ask {ownerName} to agree." |
| any stage that isn't `closing` or `closed`, `needsHolder` | warn | **You can't change what you sell yet.** {holderName} set up selling and has left. What's on sale stays on sale. | Owner: Agree again → `…/setup#sellerTerms`. Admin: "Ask {ownerName} to agree." |
| `termsDue`, still selling | info; warn in the last 7 days | **The Seller terms changed on {startsOn}.** What's on sale stays on sale until {stopsOn}. After that your site can't take orders until {ownerName} agrees. | Owner: Read and agree. Admin: "Ask {ownerName}" |
| `stopped`, unknown | err | **Your site can't take orders right now.** We don't know why yet. | Check your payments account → `<site>/selling/bank` |
| `closing` | info | **{site} is closing.** It takes no new orders. Then 50 SS-22's line: what to finish, or "Nothing is open. It closes for good on {finalOn}." | See what's left → `<site>/selling` |
| `closed` | info | **{site} is closed.** Your buyers keep what they paid for. You can still see your orders, refund and answer. | none |
| Stripe balance below zero | warn | **Your Stripe balance is below zero.** Refunds wait until new sales or money you add cover it. | See your payouts. Shown on Overview and Payouts |
| Payouts off, can still sell | warn | **You can sell, but your payouts wait.** Stripe needs more details from you{by date}. | as stripe_needs. Shown on Overview, Payouts, Bank account only |
| any stage, writes paused (`WRITES_PAUSED`, 40-infra 1.8) | warn | **We're putting something right.** You can read everything here, but nothing can be saved for a few minutes. | Try again. It stands over every other banner; buttons that write are off, and a press that still goes out answers 503 with the same words, what was typed kept |

## 0.5 When scripts are slow or fail

The dashboard needs scripts to work fully, but reading must not wait for them.
- Orders, one order, Service orders, Bookings, Inbox, Buyers, Overview's lists and all closing screens are drawn **on the server** with their data (as Orders is today, `SEL/orders/page.tsx:86`).
- Links are real links. A row's first cell is an `<a>`, not a button that needs a script (change from `OpenRow` + `pushState`).
- Filters, search and pages are links and a GET form (`TableFilters`, `TableSearch`, `TablePagination` already are).
- Forms that only save (contact details, notes, booking feed) are server actions with `PressOnce`.
- Parts that need a script (refund dialog, Stripe's frames, product form) show a `Skeleton` of their real height, and after 10 s without starting: "This part is slow to open. **Reload**".
- `ConfirmDialog` presses never fire twice: the server refuses a repeat by key.

## 0.6 Accessibility every screen must pass

One `h1` (from `ScreenHeader`), sections as `h2`/`h3` in order · every icon-only control named and with a `Tip` · status is always a word · focus: opening a page puts it on nothing new; closing a dialog returns it to its button; after a filter it stays on the filter · results of a press in `role="status"`, problems in `role="alert"` · a list's count is read after a filter ("12 orders") · 44 px targets on touch · dates and money read whole (`<time dateTime>`; "minus $12.00") · names of buyers and what they typed carry `data-clarity-mask="true"` and `dir="auto"` · the accessible name of a button starts with its visible words (D44) · works at 200% text and at 320 px wide with no sideways scroll · a button whose words hold a name ("Refund Ana Pereira") takes `Button`'s prop `wrap`, and a name inside a chip goes through `shortName(name, 24)` while the row shows it whole (20 §4.4, §2.5).

## 0.7 Tests every screen needs

Beside what each screen lists: added to `app/e2e/layout.spec.ts` (320, 390, 768, 1024, 1280, 1440 light; 390 and 1280 dark, with `stress` words); `app/e2e/a11y.ts` on it; one row per role in `app/e2e/roles.spec.ts` (owner, admin, editor, viewer; from phase 3 shop helper) that also calls the server route directly; its row in `app/docs/ROLES.md` and `app/src/lib/permissions.ts`; its guide text in `app/docs/help/selling.md` with its place in `LIB/help-places.ts`.

## 0.8 "Site" and "page" on these screens (M1)

The whole thing is the site; one page in it is a page. In every Selling screen "your page" becomes "your site" when it means the seller: "Your site can sell", "Everything bought from your site". It stays "page" for one page ("Shown on: Home, Shop page"). The change is one pass over `COPY` lines 535 to 1925, in the same pull request as the menu.

## 0.9 Money, dates, order numbers

What was paid, refunded, held, earned or is owed: `formatMoney` (20 §4.3), which always shows the cents, `$9.00`. `formatPrice` only for a product's price tag (SS-04, SS-05, the price of a site), `$9`: it drops the cents of a whole amount (app/src/lib/billing.ts:136-150), so it can't fill a column. Two currencies on one screen: a plain sign, then the code, `$20.00 CAD`, `$9.00 USD`; never added together. **"Refunded" is said only once the refund has settled** (`order.refund_settled`, M70); before that "is being sent". Dates "8 December 2026"; in tables, lists and rows "8 Dec 2026" (`LocalTime`, 'medium'), always with the year in lists of orders and money (`table.ts:104-133` leaves it out after a week today); times end with the zone's name. Dates of a day to act by are drawn by `DeadlineLine`; a bank's day also has its time and zone (SS-20). Order number = the last 8 characters of the id in capitals (`orderNumber`, app/src/lib/selling/orders-view.ts:66), drawn by a new `UIK/order-number.tsx` (`OrderNumber`, F25) with **Copy** on one order.

## 0.10 Shared parts, by name (20-design §4.3, §4.4)

The files named per screen hold only data, the presses, and which part to draw. They draw no steps, rows, money tables or clocks of their own.

| Where | Part |
|---|---|
| To do on SS-01 and SS-03 | `OpenItemsList as="links"`, rows by `ListRow` with `wrap` (both lines are read whole, nothing cut) |
| Still open on SS-21, SS-22, SS-25 | `OpenItemsList as="actions"` |
| Steps of SS-02, the new owner's steps on SS-26 | `StepList` |
| Every "by {date}" | `DeadlineLine` (`soonDays` 2 for requests, 3 for bank disputes, 1 for a service order) |
| Buyer on SS-09, head of SS-19, rows of SS-18 | `PersonLine` (`lg` on one's own page) |
| Money on SS-09, totals on SS-29 | `MoneyLines`, `MoneyLine` |
| What happened on SS-09, SS-17, SS-29 | `Timeline`, fed by `orderTimeline(order, reader)` |
| A request on SS-09 and SS-17 | `RequestCard`; Levuche's private question `LevucheAsks`; the talk `MessageThread`; files `FileDrop` |
| Foot of a list read by cursor | `CursorPager` (0.12) |
| Every chip | `statusLook(domain, statusKey(…), 'seller')` from `LIB/statuses.ts`; the one chip of a row in a list `mainStatus(order, 'seller')`. No screen picks a tone. A tone named in this file is 20 §2.5's; if one differs, 20 wins |
| Order number | `OrderNumber` |
| Errors on top of a form that came back | `FormErrors` |

## 0.11 Two columns beside both menus

From 1024 the app's menu (232) and Selling's (232) stand beside the content, so the screen's width says nothing about the room left. In full: 20 §4.7. `SellingFrame`'s content div gets `@container`, and layouts inside Selling ask it, never `lg:` or `xl:`.

| Window | Room for the screen | Then |
|---|---|---|
| 390 | 358 | one column |
| 768 (rail, no Selling menu) | about 660 | one column |
| 1024 | 512 (688 with the app's menu folded) | one column (two) |
| 1280 | 768 | two columns |
| 1440 | 928 | two columns |

`@2xl` is 672 px of content. Two columns: `grid grid-cols-1 gap-6 @2xl:grid-cols-[minmax(0,1fr)_300px]`; SS-16 turns it round, `@2xl:grid-cols-[280px_minmax(0,1fr)]`. Buttons inside a card: `flex flex-wrap gap-2`, full width under `@sm` of the card. "1280" in a drawing below means "from `@2xl`". One order in the dashboard may be `max-w-app-content`; forms stay 560. Screens outside Selling (SS-01, SS-21, SS-26) have one menu beside them and use the same rule on their own container.
Test: `layout.spec.ts` at 1024 and 1280 reads the main column's width: at least 280 px, and no sideways scroll.

## 0.12 Long lists (M86)

New lists (SS-08, SS-16, SS-18, SS-20's list) are read as `{ docs, next }`: 25 rows, `CursorPager`: **Older** carries `?after=<next>`, **Newest** goes to the first page, the browser's Back goes one page back. Counts on filters are true up to 1,000 and read "1,000+" above; no "of 412" over a list that has more. Lists BuildBase had before (bookings, fans) keep page numbers.
Every list and count is asked **by seller**, never by site or workspace alone (M83, M25): after a handover the new owner sees no order, buyer, answer or tip from before.

---

# 1. The Selling menu

**Files**: `SEL/selling-menu.tsx`, `SEL/layout.tsx`, `LIB/tabs.ts`, `LIB/tabs.test.ts`, `LIB/help-places.ts`, `UIK/sub-menu.tsx`, `app/src/lib/shell-places.ts`, `CMP/app-shell/shell-site.tsx`, `COPY`. New: `LIB/menu.ts` (pure: which items, in which stage, for whom) + test, `app/src/app/api/sites/[workspaceId]/selling/to-do/route.ts` (C47).

## 1.1 Order, names, addresses

| Group | Item (words) | Key | Address under `<site>/selling` | Screen | Phase | Icon |
|---|---|---|---|---|---|---|
| (none, first) | Start selling | `setup` | `/setup` | SS-02 | 1 | Check |
| Every day | Overview | `overview` | (the area itself) | SS-03 | 1 | Chart |
| | Inbox | `inbox` | `/inbox` | SS-16 | 3 | inbox tray, to draw |
| | Orders | `orders` | `/orders`, `/orders/<id>` | SS-08, SS-09 | 1 | Bag |
| | Service orders | `service-orders` | `/service-orders` | SS-10 | 1 | Pencil |
| | Bookings | `bookings` | `/bookings` | SS-11 | 1 | Calendar |
| | Buyers | `buyers` | `/buyers`, `/buyers/<key>` | SS-18, SS-19 | 3 | User |
| | Bank disputes | `disputes` | `/disputes`, `/disputes/<order id>` | SS-20 | 1 | bank dispute, to draw |
| What you sell | Products | `products` | `/products` | SS-04 | 1 | Store |
| | Emails to buyers | `emails` | `/emails` | SS-12 | 1 | Chat |
| | Affiliates | `affiliates` | `/affiliates` | SS-13 | 1 | Users |
| Money | Payouts | `payouts` | `/payouts` | SS-14 | 1 | Card |
| | Bank account | `bank` | `/bank` | SS-14 | 1 | Lock |
| | Documents | `documents` | `/documents` | SS-14 | 1 | Pages |
| Set up | Seller details | `details` | `/details` | SS-15 | 1 | Pin |
| | Shipping | `shipping` | `/shipping` | SS-15 | 1 | Truck |
| | Tax at checkout | `tax` | `/tax` | SS-15 | 1 | BulletList |
| | Emails you get | `notices` | `/emails-you-get` | SS-23 | 1 | Bell, to draw |

Name changes from today: Requests → **Service orders** (master section 3) · Emails → **Emails to buyers**, because "Emails you get" now stands beside it. No two items share an icon in one group: Buyers takes `UserIcon`, so Seller details moves to `PinIcon`.

**Redirects, never taken away** (sent emails and old links): `/requests` → `/service-orders` · `/requests/<order id>` → `/orders/<order id>#work` · `/orders?order=<id>` → `/orders/<id>` · `<site>/sales` → `/orders` (today it goes to Selling). Page files stay as one-line `permanentRedirect` files that carry the query on.

`sellingTabAt` (app/src/lib/selling/tabs.ts:63) must light the parent item for `/orders/<id>`, `/inbox/<id>`, `/buyers/<key>`, `/disputes/<id>`. Replace its look-behind for `/requests` by a list `HAS_ONE = ['orders','service-orders','inbox','buyers','disputes']`.

## 1.2 Who sees which item

| Item | Owner | Admin | Shop helper (phase 3) | Editor, viewer |
|---|---|---|---|---|
| Overview | yes | yes | yes, To do only, no money | no |
| Inbox, Orders, Service orders, Bookings, Buyers | yes | yes | yes, without totals | no |
| Bank disputes | yes | yes | no | no |
| Products | yes | yes | no | no (they place products in the editor by asking an admin, as today) |
| Emails to buyers, Affiliates | yes | yes | no | no |
| Payouts | yes | yes, read | no | no |
| Bank account, Documents | yes | no (left out of their menu; today they open to "Only the owner") | no | no |
| Seller details, Shipping, Tax | yes | yes | no | no |
| Emails you get | yes | yes | yes, own only | no |
| Start selling | yes | yes, sees "Ask {owner}" | no | no |

"Without totals" (C22, `saleViewFor`): a shop helper sees what was bought, who by, where to send it and what the buyer paid on that one order. They never see "You get", Levuche's fee, sums, figures, payouts or a CSV. BuildBase leaves these fields out of the answer for that role; hiding is not enough. In the Inbox a helper sees that a bank dispute is open (C3's list), never its facts or its answer.

When nobody living owns the site any more (the owner deleted their account, C1), its admins also get Bank account and Documents, so a payout that fails while the site closes can be put right (BuildBase answers them as the owner for these two, C1).

Someone with no `seeSales` doesn't get a Selling item in the main menu (keep, `shell-site.tsx`), unless they open Start selling by a link.

## 1.3 Which items show, by stage

Two more conditions apply on top: a type item (Service orders, Bookings, Shipping) shows when BuildBase has the type published in this environment **or the site has ever had one** (today: only the first, `selling-menu.tsx:96-102`); Emails to buyers and Affiliates only where switched on.

| Item | new | ready | selling | stopped | closing | closed | off |
|---|---|---|---|---|---|---|---|
| Start selling | yes, first, "{n} of 8" | until the first product is live, and while `needsHolder` | same | while `needsHolder` | no | no | yes, says why |
| Overview | no | yes | yes | yes | yes = SS-22 | yes = SS-22 | no |
| Inbox, Orders, Buyers | no | yes | yes | yes | yes | yes | no |
| Service orders, Bookings | no | yes | yes | yes | yes, if any ever | yes, if any ever | no |
| Bank disputes | no | no | while one is open or closed in the last 90 days | same | same | same | no |
| Products | yes, once a seller exists: drafts | yes | yes | yes | yes: files only | no; SS-09 opens a product's Files | no |
| Emails to buyers | no | yes | yes | no | no | no | no |
| Affiliates | no | yes | yes | yes, read | yes, read, while a share is unpaid | same | no |
| Payouts, Bank account, Documents | no | yes | yes | yes | yes | yes | no |
| Seller details | yes | yes | yes | yes | yes | yes | no |
| Shipping, Tax | Shipping once a seller exists; Tax no | yes | yes | yes | no | no | no |
| Emails you get | no | yes | yes | yes | yes | yes | no |

An item left out still has an address: opened by a link, it draws its screen, or `SetupPending`, or redirects to Overview when it makes no sense in that stage (Emails to buyers of a closed site). Never a 404.
In phase 3 "Bank disputes" leaves the menu and becomes the Inbox filter of the same name; its addresses stay.

## 1.4 Counts

`CountBadge count words`. A count means "waits for you", nothing else. Read by the client from `GET /api/sites/<workspace id>/selling/to-do` (C47: `counts` for Orders, Bookings, Service orders, Inbox and Bank disputes; Affiliates, Bank account and Start selling are counted from `items` of kinds `fan_waits`, `details_due`, `payout_failed`, `setup`) after the first paint, again when the window gets focus (at most once a minute) and after any press on a Selling screen (`window` event `levuche:selling-changed`, replacing `FANS_CHANGED`). No answer → no badges, no message.

| Item | Counts | Read after it |
|---|---|---|
| Start selling | text "{done} of {total}" in place of a badge; nothing when the seller's country is refused | steps done |
| Inbox | requests and threads waiting for the seller | waiting for you |
| Orders | orders to ship (not while a bank dispute holds the money) + failed refunds not settled: exactly SS-08's filter "To do" | to do |
| Service orders | new, due soon or late, not delivered | to do |
| Bookings | overbooked bookings; bookings over with no "who came" don't count | to sort out |
| Bank disputes | open, not answered | to answer |
| Affiliates | fans waiting for a yes | waiting for you |
| Bank account | 1 when Stripe needs details or a payout failed | needs you |

The main menu's **Selling** item (side menu, rail, and phone's More) shows the sum. `shell-site.tsx` doesn't wait for it: the badge comes from the same call.
Shown as "99+" above 99.

## 1.5 Look and behaviour by width

- **From 1024**: `SubMenu` beside the screen, `w-app-sidebar`, as now. Group titles in the main menu's style, not spaced capitals (F24). The bar beside the open item is `before:bg-lv-primary` (F3). On a touch screen each item is 44 px: `pointer-coarse:min-h-11` (today `min-h-9` everywhere, app/src/components/app-ui/sub-menu.tsx:69). It scrolls on its own when taller than the window, sticky under the top bar.
- **Under 1024** (fixes D33, F2): the sideways row goes. In its place one bar, 48 px, under the top bar:

```
390 wide
┌──────────────────────────────────────┐
│ ☰  Orders                      3 ▾   │  ← whole bar is the button, 44 px+
└──────────────────────────────────────┘
opened:
┌──────────────────────────────────────┐
│ ☰  Orders                        ▴   │
├──────────────────────────────────────┤
│ Every day                            │
│   Overview                           │
│   Inbox                           2  │
│ ▌ Orders                          3  │
│   Service orders                  1  │
│   Bookings                           │
│ What you sell                        │
│   Products …                         │
└──────────────────────────────────────┘
```

  Built with `<details data-selling-menu-phone><summary>`, so it opens before scripts arrive. The summary shows the open screen's name and the total count ("3 to do in Selling" for a screen reader). The list is the same `groups` array, each item `min-h-11`, two columns from 640 px. It closes on a press, on Escape and on a press outside (small client effect); after a press, focus moves to the new screen's `h1`.
- The bar isn't sticky: tables on a phone need the room.

**Tests**: `LIB/menu.test.ts` (every cell of 1.2 and 1.3), `LIB/tabs.test.ts` (every address, redirects), `app/e2e/selling-menu.spec.ts` (new): phone menu opens with scripts off, counts appear and go, a stopped site still lists Orders, a closed one too.

---

# 2. The screens

# SS-01 Site's home: selling parts and "To do"

| | |
|---|---|
| Phase | 1 (rows about requests: 3) |
| Route | `<site>` · **change** |
| Files | change `SITE/page.tsx`, `SITE/selling-notices.tsx` (deleted, its two notices become rows), `SITE/terms-change.tsx` (keep). New `SITE/to-do.tsx`, `LIB/to-do.ts` + test, the route of C47 |
| Roles | "To do" card: owner, admin; shop helper sees rows marked H. Others: nothing, not even that it exists |
| Fixes | D5, D6, D21, D31 |

**What stays**: status, first steps, changes not live, your link, stats, preview, Seller terms card, paused and billing notices, agents' requests.

**New "To do" card**, directly under the site's status and any paused or billing notice, above "Your link". Only when `everSold`, stage is `ready` or later, or row 15 applies.

```
390                                   1280
┌────────────────────────────────┐    ┌───────────────────────────────┬───────────┐
│ To do                       5  │    │ To do                     5   │ Your page │
│ ! Answer a bank dispute        │    │ ! Answer a bank dispute       │ (preview) │
│   Ana P., $25.00, 2 Jan 2027   │    │   Ana P., $25.00, 2 Jan 2027  │           │
│ ! Your bank turned down $140.00│    │ ! Bank turned down $140.00    │           │
│ • 3 orders to send             │    │ • 3 orders to send            │           │
│   first by 28 December         │    │   first by 28 December        │           │
│ • Call today, 15:00            │    │ • Call today, 15:00           │           │
│ See all in Selling →           │    │ See all in Selling →          │           │
└────────────────────────────────┘    └───────────────────────────────┴───────────┘
```

Component: `OpenItemsList as="links"` (0.10) in a `Card` + `CardHeader title="To do"` with `CountBadge`. At most **5 rows** here, in the order given under the table; the rest by "See all in Selling" (`<site>/selling`). Each row: icon by tone, words, a second line with who and by when. Whole row is the link.

**The rows** (`LIB/to-do.ts`, `ToDoKind`; one row per thing for the first five kinds, one row with a number for the others). Kind words are C47's. C47's tone words: `danger` draws as `fix`, `warning` as `draft`, `info` as `info` or `plain`.

**Order** (the # is only a name): `dispute`, `cant_sell`, `fraud_warning`, `live_problem`, `payout_failed`, `refund_failed`, `balance_negative`, `details_due`, `request`, `message`, `overbooked`, `came_back`, `no_way_to_join`, `deliver`, `ship`, `call_today`, `holder_gone`, `terms_changed`, `fan_waits`, `expired_holds`, `sold_out`, `offline_open`, `closing`, `setup`; inside a kind by date. C47 sorts this way first, then cuts at 12 and says in `total` how many there are, so an undated row at the top is never lost behind twelve dated ones:

| # | Kind | Shows when | Words · second line | Tone | Goes to | H | Phase |
|---|---|---|---|---|---|---|---|
| 1 | `dispute` | dispute open, not answered, its day not passed | Answer a bank dispute · {buyer}, {amount} · by {date}, {time}, {zone}. Only asking (`inquiry`): "A bank has a question", tone draft | fix | `<site>/selling/disputes/<order>` | | 1 |
| 2 | `cant_sell` | stage `stopped` | Your site can't take orders · {the banner's first sentence} | fix | as the stage banner's button | | 1 |
| 3 | `live_problem` | a live product stopped being sellable (C50; the email is S-38) | {product} isn't taking orders · {the Publish line for that gate} | fix | that line's own fix address | | 1 |
| 4 | `payout_failed` | latest payout failed, no later one paid | Your bank turned down a payout · Check your bank account details, then it goes out again | fix | owner `…/bank`; admin `…/payouts` (D31) | | 1 |
| 5 | `refund_failed` | a refund failed (Stripe says `failed` or `canceled`), wasn't made again and isn't settled another way (`settledOutside`, C53) | A refund didn't go through · {buyer}, {amount} | fix | `…/orders/<id>#refunds` | | 1 |
| 6 | `details_due` | `requirements.currentlyDue > 0` | Stripe needs more details from you · by {date} | draft; fix in the last 3 days | `…/bank` | | 1 |
| 7 | `request` | request waits for the seller | {n} buyers are waiting for you · first by {date}. One, opened by the system after a missed call: "Refund {buyer}: you missed their call". One with a question from us: "Levuche asks about {buyer}'s request" | draft; fix when late | `…/inbox` (one: `…/inbox/<id>`) | H | 3 |
| 8 | `message` | unread message | {n} new messages | draft | `…/inbox?box=messages` | H | 3 |
| 9 | `overbooked` | overbooked booking to come | Two bookings at the same time · {date, time} | fix | `…/bookings` | H | 1 |
| 10 | `deliver` | not delivered and not refunded, late or due within 2 days (as today's `DUE_SOON_MS`, app/src/lib/selling/service-progress.ts:48) | {service} is late / due {date} · {buyer} | fix / draft | `…/orders/<id>#work` | H | 1 |
| 11 | `ship` | orders to ship: a line counts only while part of its money is still there (refunded less than its total; a free line: while the order isn't canceled); not those whose money a bank dispute has taken, not those waiting for the buyer's yes to a new day (C30) | {n} orders to send · first by {date} | draft; fix when past | `…/orders?state=to-ship` | H | 1 |
| 12 | `call_today` | confirmed booking today, not over, in the reader's zone | Call today, {time} · {buyer}, {product} | info | `…/bookings#<booking>` | H | 1 |
| 13 | `fan_waits` | fans waiting for a yes | {n} people want to share your site | draft | `…/affiliates` | | 1 |
| 14 | `sold_out` | a live product with 0 left | {product} is sold out | plain | `…/products?product=<id>` | | 1 |
| 15 | `setup` | stage `new`, **and Seller terms agreed or a seller exists** (step 3 or 4 done), and the seller's country isn't refused. Buying the site alone (step 2) never counts: most people buy it for their links | Finish setting up to sell · {done} of 8 done. Next: {step} | info | `…/setup` | | 1 |
| 16 | `closing` | stage `closing` | {site} is closing · {n} things left | info | `<site>/selling` | | 1 |
| 17 | `terms_changed` | a new version of the Seller terms is published and not agreed (FL-27) | Before it starts: The Seller terms change on {date}. After: Agree to the new Seller terms · What's on sale stops on {stopsOn} (M79) | info; `draft` once it started, `fix` in the last 7 days; once the day passed `cant_sell` says it | the terms sheet (`TermsChange`) | | 1 |
| 18 | `fraud_warning` | event `order.fraud_warning` (30-api 6.2), order not refunded, not disputed, and nobody pressed **Leave it** (`fraudWarningLeftAt`, C53) | The bank warns about this payment · {buyer}, {amount}. Refund it now, before it turns into a dispute? | fix | `…/orders/<id>#money` | | 1 |
| 19 | `holder_gone` | `needsHolder` (0.1) | Agree to the Seller terms again · {name} set up selling and has left. You can't change what you sell until then | draft | owner `…/setup#sellerTerms`; admin: words "Ask {ownerName}", no link | | 1 |
| 20 | `came_back` | a parcel is `returned` or `failure`, with no refund and no second parcel since | A parcel came back · {buyer}, {product}. A `failure`: "A parcel couldn't be delivered" | fix | `…/orders/<id>#shipping` | H | 1 |
| 21 | `no_way_to_join` | a confirmed call within 48 hours with no meeting link and no place | Say how to join: {product} · {time}, {buyer} | fix | `…/products?product=<id>#gets` | H (words, no link) | 1 |
| 22 | `offline_open` | the site is offline, not closing, and something is open (C2 `for=todo`) | Your site is offline · You still have {n} orders to finish | draft | `<site>/selling` | | 1 |
| 23 | `balance_negative` | C2 `payouts`, `why: 'negative'` | Your Stripe balance is below zero · Refunds wait until new sales or money you add | fix | `…/payouts` | | 1 |
| 24 | `expired_holds` | many checkouts started and left within an hour (C38) | Many checkouts were started and left · If it goes on, write to us | draft | `…/products` | | 1 |

`booking_to_answer` (C47) has no row: calls on Levuche are booked at once, no seller says yes first.

`sendBy` (small decision): the shipping rate's own promise once a rate can hold one; until then 30 days after payment. The last 7 days turn the row `fix` only when past.

**States**: loading: 2 skeleton rows, card height kept · nothing to do: the card isn't drawn on Home (it is on Overview: "Nothing to do. We email you when something comes up.") · can't load: one line in the card, "We can't show what's waiting right now. **Try again**", never "nothing" · partly failed: `partial: true`: rows it has, plus "Some things couldn't be checked." · over 99 of one kind: "99+" · stage `off`, `new` before step 3, or a refused country: no card.
No row stays red without an end: each kind ends by the work being done, or by a press that says why not (**I paid them another way**, **Leave it**, SS-09 part 7).
Working from the row: nothing is done here, only opened.

**Edge cases**: a dispute answered in Stripe's own dashboard disappears when BuildBase reads it again (up to an hour, or at once through SS-20's **Check again**) · two sites: each home shows its own; the sites list shows the sum as a badge on the site's card (`MAIN/page.tsx`, `CountBadge`, words "to do in selling") · an admin removed while looking: the next read answers 403 and the card goes.
**Accessibility**: `<section aria-labelledby>`; rows in a `<ul>`; tone said in words ("Needs you now:" `sr-only` before `fix` rows).
**Tests**: `LIB/to-do.test.ts` one case per kind, order, five-row cut, 12 dated rows plus `cant_sell` (it stands second), a site bought for links only shows no card; `app/e2e/selling-events.spec.ts` changed: dispute row opens the dispute, payout row opens Bank account for the owner and Payouts for an admin; editor sees no card.

---

# SS-02 Start selling (onboarding)

| | |
|---|---|
| Phase | 1 |
| Route | `<site>/selling/setup` · **change** |
| Files | change `SEL/setup/page.tsx` (frame and order only), `LIB/start-selling.ts` + test, `SEL/actions.ts`, `COPY.startSelling`, `SITE/edit/page.tsx` + `section-picker.tsx` (new `?add=`), `SITE/policies/[policyId]/page.tsx` (way back), `MAIN/new/page.tsx`. New `SEL/setup/steps/{country,buy,terms,payments,contact,policies,product,show}.tsx`, `SEL/setup/other-site.tsx` |
| Roles | Owner does it. Admin reads it: "Ask {owner}, the site's owner, to set up selling." + what's done. Editor, viewer: the same line |
| Fixes | D8, D32, D34, F4, os#2753 |
| Flow | FL-01 |

**Title**: Start selling. **Line**: "You're the seller. Taxes, refunds and bank disputes are yours." **Help**: guide, "Before your site can sell".

**The eight steps** (`StepList`, 0.10). Today there are five (`START_STEPS`, app/src/lib/selling/start-selling.ts:46). New order puts what can stop someone first, and the contact email before anything is published.

| # | Step (`StartStep`) | Title | Done when | Done line |
|---|---|---|---|---|
| 1 | `country` | Check your country | a seller exists, or the country kept on the site is an allowed one, or step 3 is done; a refused country keeps it open | Stripe pays sellers in {country} |
| 2 | `buyPage` | Buy your site | `paid` | Your site is bought |
| 3 | `sellerTerms` | Agree to the Seller terms | terms current, holder on the team | Seller terms agreed on {date} |
| 4 | `payments` | Set up payments with Stripe | `canSell` | Payments set up |
| 5 | `contact` | Say who sells, and how buyers reach you | legal or business name saved, contact email confirmed (and the address, once something that ships is for sale) | {legalName}. Buyers write to {email} |
| 6 | `policies` | Add your policies | terms, refund, privacy published (and shipping when a product ships) | Policies added |
| 7 | `firstProduct` | Add your first product | one product published in BuildBase | First product added: {title} |
| 8 | `show` | Put it on your site | the live version holds a confirmed selling section whose product can be bought | {title} is on sale |

Layout: a stepper as now. The current step is an open card; others are one line each. **Changes**: a done step is a button that opens again (`<details>` styled as the line; contents: what was chosen and "Change", so nothing is a dead end); the tick is `text-lv-surface` on `bg-lv-success` (F4); a later step is not a link. `StepList` draws all of it; `setup/page.tsx` hands it the steps.

```
390
┌──────────────────────────────────────┐
│ Start selling                  Help  │
│ You're the seller. Taxes, refunds…   │
│ ▓▓▓▓▓▓░░░░░░░░  3 of 8 done          │
│ ✓ Stripe pays sellers in Canada  ▸   │
│ ✓ Your site is bought            ▸   │
│ ✓ Seller terms agreed 3 Dec 2026 ▸   │
│ ┌──────────────────────────────────┐ │
│ │ (4) Step 4 of 8                  │ │
│ │ Set up payments with Stripe      │ │
│ │ Stripe checks who you are and    │ │
│ │ where to send your money. About  │ │
│ │ 5 to 10 minutes.                 │ │
│ │ Have ready: your ID, your bank…  │ │
│ │ [ Set up payments ]              │ │
│ └──────────────────────────────────┘ │
│ 5  Say who sells, and how to reach…  │
│ 6  Add your policies                 │
│ 7  Add your first product            │
│ 8  Put it on your site               │
└──────────────────────────────────────┘
1280: same column, max-w-180, step 7's table max-w-300. No second column.
```

`Progress` with the words "{done} of 8 done". Steps can be done out of order where it makes sense: 5, 6 are open from the start (a "Do this now" link on their line). **7 opens as soon as a seller exists, for drafts**: BuildBase needs only a seller row to keep one (`loadSeller`, os/server/src/services/marketplace/items.service.ts:686). "Ready to sell" waits for step 4: "Stripe is still checking. Your product is saved." So `loadStartSelling` reads products when a seller exists, not only on `canSell` (app/src/lib/selling/start-selling.ts:262).

## Step 1. Check your country

Why first: today a creator pays for the site, agrees to terms, and only then finds that Stripe doesn't serve their country (the list shows inside BuildBase's form, sdk/src/components/selling/StartSelling.tsx:66).

- Field: `SelectField` "Which country do you live in, or is your business registered in?" Options: every country by name (`countryName`), preset from `cf-ipcountry` when allowed or not. Hint: "Use the country on your ID or business papers. Stripe checks it. Moving to another country later means setting up payments again."
- Button **Continue** → server action `chooseSellerCountry` (new, `SEL/actions.ts`, `connectPayouts`): checks the code against `selling.allowedCountries` from BuildBase and keeps the answer on the site, `sites.seller_country_asked` and `seller_country_asked_at` (31-data 4.1), a refused one too. No cookie: the step must read the same on another phone, for an admin and in the menu's count. The seller's own country wins once there is one.
- A list of countries is no promise: the title and the done line speak of the country, not of the person.

| Answer | What shows |
|---|---|
| Allowed | Step done. Under it, when the country is itself one where buyers are blocked (EU, UK and the others): "You can sell from {country}. Buyers in the EU, the UK, the Isle of Man, Monaco, India, Brazil and Mexico can't buy yet, so people near you may not be able to." (Free downloads do go to India, Brazil and Mexico, M61) |
| Not allowed (any country outside BuildBase's list of 38, such as India, Brazil, Mexico) | `Banner tone="warn"`: **Stripe can't pay sellers in {country} yet.** "So your site can't take payments or give free downloads for now. Everything else works: your pages, links, forms and stats." Buttons: **Add a link to your shop elsewhere** (`<site>/edit?add=link-list`) · **Pick another country** (ghost). Small line: "Don't use another country's address: Stripe closes accounts that don't match." The other steps are drawn but can't be opened; the Buy button isn't offered here (it stays on Publish for the site itself). The answer is kept: the next visit opens on it, with **Pick another country**, and the editor and Publish say it too (SS-05, SS-07) |
| Sanctioned | The same words, no reason given |
| List can't be read | "We can't check your country right now. **Try again**" Nothing else opens |

Not promised: a date, or an email when it opens (no such list exists; small decision, no waiting list in phase 1).

## Step 2. Buy your site
Keep (`BuyForm`, `BuyButton`, price from BuildBase, never written in code). Words: "Selling opens once your site is bought, so nothing is left to pay after you set up payments." Under the button: "Stripe still checks you in step 4. Your pages work whatever it says." Returning from checkout: `?done=bought` → `role="status"` "Your site is bought." Canceled: back on this step, nothing said. Payment still settling: "We're waiting for your payment. This page looks again by itself." every 5 s, 1 minute, then **Check again**. A guest creator: "Add your email first" → Save my page, then back here (keep).

## Step 3. Agree to the Seller terms
Keep: fee example, terms in a fold, one tick (18 or over, both terms), **Agree and continue** (`agreeOnStart`). Change: when the terms can't be shown, `EmptyState error` with **Try again** in place of a dead line; under the button "We keep a copy of exactly what you agreed to."; the terms text comes from the archive by hash (31-data 4.19). Outcomes changed, unticked, failed: keep the words.

## Step 4. Set up payments with Stripe
**First, who sells** (C54, Release 1). BuildBase makes the seller with the first press here and refuses one without a legal name, and its own form has no such field. So while there is no seller yet, the step opens with our form (`SEL/setup/steps/payments.tsx`, part `WhoSells`): "Who sells?" · **Your legal or business name**, needed · `Radio` I sell as a person / I sell as a business, needed · **Address**, optional here · the hints of step 5's table. **Continue** → `saveSellerContact` keeps them in `sites.legal.contact` (this works before a seller exists) and draws the payments part. Wrong or empty: "Add your legal or business name." at the field, everything kept. Filled in before: the part isn't shown, only the line "{legalName}" with **Change**. A seller who exists already is never held up here; they are asked in "To do" (`details_due`) and on SS-15.

Then, before the button: "Have ready: your ID, your home or business address, your bank details, and your tax number if you have a business." Then BuildBase's `SellerHome` (keep), given `defaultCountry` from step 1, `defaultDisplayName` the site's name, `defaultEmail` the owner's, and `sellerDetails` from the form above.

**The name buyers see** may not pass for us or for a bank (one list, kept in BuildBase and the app): such a name waits for our yes (SS-29): "We look at names like this first. Until we've said yes, buyers see your site's address. We answer by email. Or pick another now." Setup goes on with the site's address as the name meanwhile.

| BuildBase / Stripe says | What the step shows |
|---|---|
| no seller | BuildBase's short form: country, name buyers see, email |
| `pending` (Stripe not reached) | "We couldn't reach Stripe. Your answers are kept." **Try again** |
| `onboarding`, never opened | **Set up payments** opens Stripe's form in place |
| `onboarding`, left halfway | "You've started. Stripe kept what you filled in." **Carry on** |
| Back from Stripe's window | the frame's exit runs `sync()`; while it reads: "Checking with Stripe…" (`role="status"`) |
| `in_review` | "Stripe is checking your details. It's usually minutes, sometimes 1 to 2 days. You can do the next steps meanwhile." Steps 5, 6 and 7 open (7 for drafts). The screen reads again every 30 s for 10 minutes while it's in front, then **Check again** |
| `action_needed` | "Stripe needs one more thing{by date}." **Give the details** |
| `awaiting_approval` | not used on Levuche; draws as `in_review` |
| `restricted` before any sale | the same as action_needed, tone err |
| `rejected`, `unsupported`, `disconnected` | "Stripe can't open an account for you. They don't tell us why. Write to Stripe at support.stripe.com, or to us." + "Your site stays yours, with everything but selling." **Back to your site** (`<site>`) |
| `paused` by Levuche | the reason, **Write to Levuche** |
| Active, payouts off | step done, with the warn banner "You can sell, but your payouts wait" |
| Pop-up blocked (os#2753) | "Your browser blocked Stripe's window. Allow pop-ups for this address, then try again." **Try again** |
| Frame doesn't load in 10 s | "Stripe's form is slow to open. Reload, or try another browser." **Reload** |
| Tab closed, came back next week | same step, same state: nothing is lost, because Stripe and BuildBase hold it |

## Step 5. Say who sells, and how buyers reach you
`SellerContactForm` (`SEL/seller-contact.tsx`, one field more). "You're the seller, so your buyers have to know who you are." Name, person or business, and address come filled in from step 4; what is left is the email.

| Field | Needed | Hint |
|---|---|---|
| Your legal or business name | yes (M76, C54) | "The name on your ID or business papers. Buyers see it on their receipt, invoice and order: Sold by {seller} ({legal name})." Under it a `Radio`: I sell as a person / as a business |
| Email buyers write to | yes, preset with the owner's email | "Buyers see it at checkout and on their order. Use one you read." |
| Address | once something that ships is for sale; else optional | "Your business or postal address. Buyers see it on their receipt and invoice. You need it before you can sell something you ship." An address of one's home is said: "If this is your home, buyers will see it. A mailbox address works too." |

**Save and continue** → `saveSellerContact` → `sites.legal` and `PUT WS/selling/contact` (C27, C54). It applies at once (SS-15, C50). What was true on the day of a sale stays on that order (`sellerAtSale`), whatever is changed later.

**The email is confirmed**: the person's own sign-in address counts as confirmed. Before a seller exists (step 4 not started) only that one can be saved here: "You can use another address once payments are set up." After that another one gets a code (S-39) from BuildBase, which keeps it as `contactEmailPending` until it's typed (C27); `sites.legal` changes only then:

| State | Shows |
|---|---|
| Waiting | "We sent a code to {email}." `TextField` "Code" · **Confirm** · **Send it again** (once a minute, 3 codes a day, C27) · "Use another email". The step stays open; the other steps can go on. Until it's confirmed receipts go without a reply address and nothing can be published for sale (`seller-contact-missing`) |
| Wrong or old code | "That code isn't right. Try again, or send a new one." 5 wrong tries, then a new code. Three codes sent today: "You've had 3 codes today. Try again tomorrow." |
| Done | "Buyers write to {email}." |

## Step 6. Add your policies
Today this step throws people to Settings with no way back (app/src/app/(app)/sites/[workspaceId]/selling/setup/page.tsx:448). Now:
- A row each for Terms, Refund policy, Privacy policy, and Shipping and returns once a product ships: name, state chip (Written `ok`, Draft `draft`, Not written `plain`), button **Read and publish** / **Finish** / **Change**.
- Each opens `SITE/policies/[policyId]` with `?back=setup`; its top shows "← Back to Start selling", and after Publish it returns here with "{Policy} published." (`role="status"`).
- **Use our texts for all three** (secondary): opens one `Sheet broad` with the three starting texts (`STARTING_TEXT`, app/src/lib/policies.ts), gaps filled from step 5 and the site's name, each in a fold, and one tick "I've read these and they're right for what I sell". **Publish all three** → new action `publishStartingPolicies` in `policy-actions.ts` that runs `savePolicy` three times in one batch. Any gap left (`hintsLeft`) stops it: "Fill in {what} first."
- Own links instead of our text: keep, in Settings.

## Step 7. Add your first product
"What will you sell first?" The type choice of SS-04 as cards in place (Download, Free download, Tip, Call, Service, Something you ship; only published types). A press opens the product sheet on SS-04's address with `?product=new&type=<type>&back=setup`. Before Stripe's yes it can be made and saved, with files, not made ready (above). When it's published the sheet's end says **Next: put it on your site** → back to step 8.
Already has a draft: "You have a draft: {title}. **Finish it**".

## Step 8. Put it on your site
```
┌─────────────────────────────────────────────┐
│ Step 8 of 8 · Put it on your site            │
│ Guitar tabs, $9                              │
│  ✓ Ready to sell                             │
│  ○ In a section of your site                 │
│  ○ Published                                 │
│ [ Add it to your site ]                      │
└─────────────────────────────────────────────┘
```
The three lines are the product chain of SS-04. The button is always the next one:

| Next | Button | Goes to |
|---|---|---|
| no section | Add it to your site | `<site>/edit?add=<section type>&product=<id>`: the editor adds the right section to the page open (Home by default), picks the product, opens its sale card |
| section, not confirmed | Confirm and put on sale | `<site>/edit?block=<id>` |
| confirmed, not published | Publish | `<site>/publish` |

After the publish: `<site>/selling/setup?done=live`.

**Ready** (all eight done), once, in place of the stepper:
"**{title} is on sale.** Share your link: {address}" · **Copy link** (primary, `CopyAddress`) · **See it live** (opens a new tab) · **Go to Overview**. Line: "We email you when someone buys." → link "Choose which emails" (SS-23). Then the menu item Start selling goes; the address stays and shows the eight done lines with a link each.
No "buy it yourself to test": the site's own team can't pay on its own site (M19). Line: "Want to see it as a buyer? **See what buyers see**" (SS-06).

## A second site of the same person: "add a page" or "make another site"

Shown (a) on `/new` above the form, (b) on top of Start selling while it's at step 1 or 2, when the person already owns a site at stage `ready` or later. `SEL/setup/other-site.tsx`, `Banner tone="info"`:

"**{other site} already sells.** To sell more, add a page to it: same Stripe account, same buyers list, same policies. Make another site only when it's a different business, a different name, or something you may hand over one day. Another site has its own price, its own Stripe setup and its own payouts."

| | Add a page to {other} | Make another site |
|---|---|---|
| Address | {other}/new-page | its own |
| Stripe, terms, policies | already done | again, from the start |
| Orders, buyers, payouts | together | apart |
| Price | {price of the pages add-on, or "included"} | {site price} |
| Can be handed over or closed alone | no | yes |

Buttons: **Add a page to {other}** → `/sites/<other>/edit?addPage=1` · **Make another site** (ghost, hides the banner for this visit). Several sites that sell: a `SelectField` "Which site?" picks one. Where `SITE_PAGES` is off, (a) and (b) aren't drawn. On the second site step 1 is preset with the first seller's country; nothing else is copied (Stripe details can't be, small decision: policies aren't either, because they name the site).

## A new seller on the same site (M92, when first needed)

A site has one seller at a time, not one for good. Four things end one and start the next: the site is handed over (SS-26), its owner moves to another country, starts a new business, or comes back after closing. Stripe can't change the country of a working account, so the first three need a new one. Handing over goes by itself; the other three need our staff's yes (SS-29, `allowNewSeller`), because one person could use them to leave buyers behind.

| | What happens |
|---|---|
| Asking | Seller details (SS-15) and a closed site (SS-22) say where: "Moved to another country, or a new business? Write to us at levuche.com/contact, and we set your site up for it." There is no button |
| After our yes | The old seller winds down as at a close (C2, C18's parts): it keeps its orders, buyers, money, disputes and Stripe account. The pages stay up, only selling stops. The owner goes through steps 1 and 3 to 5 again, and Start selling says on top "Set up selling again for {siteName}. Orders from before {date} stay with your earlier Stripe account." |
| Products | They come over as drafts. What was on sale stops selling until it's put on sale again |
| Old orders | "Your sales on {site}" (SS-26's way, by seller id). They read "Sold by {old seller}". The yes to news doesn't come over (M25) |
| Same company, same country, new form | Stripe may allow it on the same account: tried first, by hand |

## States of the whole screen

| State | Shows |
|---|---|
| Off by staff | "The Levuche team turned selling off for this site." + reason if given + **Write to Levuche** |
| Kill switch | "Selling is paused on Levuche right now. You can carry on setting up." All steps but 8 work |
| Can't check | `EmptyState error`, **Try again** (D34) |
| Not the owner | names the owner, the list of steps with ticks, no buttons |
| Guest | "Add your email first, then set up selling." → Save my page |
| Agent asked | `WaitingRequests` on top (keep) |
| Whoever set up selling left (`needsHolder`) | step 3 opens again for the owner: "{name} set up selling and has left. Agree to the Seller terms again, and you can change what you sell. Everything else is still here." **Agree again**. What's on sale stays on sale meanwhile |
| New Seller terms not agreed (`termsDue`, M79) | step 3 opens again with the new text; the day it stops: "What's on sale stops on {stopsOn}." |
| Stopped setup | nothing expires. Home's To do row 15 and the menu say where they were. No reminder emails (small decision) |
| Closing, closed | redirect to Overview |

**Accessibility**: as `StepList`; opening a step moves focus to its heading; every outcome line is `role="status"` or `alert"` and keeps focus on the step.
**Edge cases**: the kept country says Canada, Stripe seller made with US: the seller's own country wins from then on · two tabs: every action reads the state again · terms change between reading and agreeing: nothing agreed, read again (keep) · policy unpublished later: the step opens again and SS-01 row 3 tells them, because a live site stopped selling.
**Tests**: `LIB/start-selling.test.ts` (eight steps, order, each fact); `app/e2e/start-selling.spec.ts` grows: from `/new` to a live product in one run with the stand-in; country not served never offers Buy, and says so again on another browser; a product draft with a file is saved while Stripe checks, and can't be made ready; no legal name, no way past step 5; another email needs its code; a name with "Stripe" in it waits; contact asked before Publish; policies return to the step; Stripe left halfway and continued; in review lets 5 and 6 go on; an admin reads only; second site shows the choice. Live check: real Stripe form on dev, phone and computer, light and dark.

---

# SS-03 Overview

| | |
|---|---|
| Phase | 1; figures redrawn in 3 |
| Route | `<site>/selling` · **change** |
| Files | `SEL/page.tsx`, `SEL/seller-screens.tsx` (`SellerFigures`), new use of `SITE/to-do.tsx` |
| Roles | Owner, admin. Shop helper (3): To do and latest orders without money |
| Fixes | D6, D34, F17, F25, D17 ("Latest orders" links to Orders) |

**Title** Overview · **Line** "How your site is selling."

Order on the screen, one column; from `@2xl` two (0.11): left To do and latest orders, right figures and the notes card.

| Part | Content | Change |
|---|---|---|
| Stage banner | 0.4 | new |
| Setup left | while a step is open and the site already sells (a policy removed): "Still to set up" with a link straight to that step, `…/setup#<step>` | change: today all links go to the top |
| To do | `OpenItemsList as="links"`: SS-01's rows, all that C47 gives (12 at most, then "and {total − 12} more"), grouped "Now", "Soon". Empty: "Nothing to do. We email you when something comes up." | new |
| Figures | BuildBase's `SellerStats`: range, currency, best sellers | keep in 1. In 3: `Metric` cards "Sales", "You got, before Stripe's fees", "Orders", "Refunded" and a best-sellers list, on headless `useSellerStats`; range Last 7, 30, 90 days, 12 months in the address (`?range=`) |
| Latest orders | 5 rows as `ListRow`s, not a table (about 440 px are left beside the figures at 1280): product, then buyer · amount · date; `StatusChip` from `mainStatus` (F17); each row links to `/orders/<id>`; "See all orders" | change |
| Emails you get | one line: "We email you about new sales, things to do and problems. **Choose which**" → SS-23 | new; keeps the emails' footer sentence true ("in Selling, under Overview") |

**States**: no orders yet (`ready`): figures hidden, big first-use state "Ready to sell. When someone buys, it shows here." with **Copy your link** and **See your products** · latest orders fail: error with **Try again**, figures still draw · figures fail: BuildBase's own banner · two currencies: figures per currency, never a sum · `closing`, `closed`: SS-22 in place of all this.
**Tests**: unit for ranges; e2e: a dispute, a parcel and a call show and lead to the right place; helper sees no money.

---

# SS-04 Products and the product sheet

| | |
|---|---|
| Phase | 1 |
| Route | `<site>/selling/products`, sheet `?product=<id or new>&type=<type>` · **change** |
| Files | `SEL/products-table.tsx` (split: `products-table.tsx`, new `SEL/product-sheet.tsx`, `SEL/new-product.tsx`), `LIB/product-rows.ts` + test, `SEL/service-setup.tsx`, `SEL/new-call.tsx`, `COPY.productsTable`; delete `DownloadFiles` in `SEL/download-files.tsx:40-93` (used nowhere), keep `DownloadFilesOf` |
| Roles | Owner, admin. Others no access |
| Fixes | D8, D33 (six buttons), D36, D19 (seller's side), F20, F23 |

**Title** Products · **Line** "What you sell. Make it here, then show it in a section of your site."

## One word for each state (fixes D8)

`LIB/product-state.ts` (new, pure): BuildBase's status + sections of the draft and whether each is confirmed + sections of the live version + the live check (C50). One rule with 20 §2.5 and 50 §2.2; the words below are 50 §2.2's.

| State | Words | Tone | True when |
|---|---|---|---|
| `draft` | Draft | draft | BuildBase draft |
| `ready` | Ready | info | published, and in no section (line under it: "Not on your site yet. **Add it to a page**"), **or in one that isn't confirmed** ("On {page}, not confirmed yet. **Confirm it**"). An unconfirmed section never goes on sale, so it never says so |
| `waiting` | Goes on sale when you publish | draft | confirmed (the press **Put on sale**), and the site isn't published since |
| `live` | On sale | live | live, and a buyer can buy it now |
| `blocked` | Not taking orders | fix | live, and the check says no: line under it says why. Never "Paused": that reads as if the seller did it |
| `soldOut` | Sold out | plain | live, stock 0 |
| `linkOnly` | Link only | info | unlisted |
| `review` / `refused` | Waiting for review / Turned down | info / fix | |
| `archived` | Archived | plain | |

"On sale" is said only when a buyer can press Buy. The toast after BuildBase's Publish is "Ready. Now add it to a page." with action **Add it** (as SS-02 step 8).

## The list

| Column | Sort | Notes |
|---|---|---|
| Product | A to Z | link, opens the sheet; picture 32 px when it has one |
| Type | yes | words of BuildBase's type |
| Price | yes, high first | "From $12", "Pay what you want, from $5", "Free", "No price yet" |
| Status | yes | chip above |
| On a page | no | "Home: Featured product" · several: "Home, Shop (+2)" with the page named, since a site has several pages; none: "Not on a page yet" |
| Sold, 12 months | yes, high first | "14", free: "14 claimed", "Not known" when BuildBase gave no figure |

Search: name, type, price, status. Filters with counts: All, On sale, Ready, Goes on sale when you publish, Draft, Not taking orders, Sold out, Link only, Archived; only those with a count. 25 a page, state in the address. Today the first 100 products are read (`PRODUCTS_READ_MAX`): read pages of 100 until done, up to 1,000 at 4 at a time; past that "Showing your newest 1,000 products."

**Add a product** (one primary button, D33) → `Dialog` "What are you selling?":

```
┌──────────────────────────────────────┐
│ What are you selling?             ✕  │
│ ▢ A download      A file, for a price│
│ ▢ A free download For a name & email │
│ ▢ A tip           Fans pick the sum  │
│ ▢ A call          Buyers pick a time │
│ ▢ A service       Work for one buyer │
│ ▢ Something you ship  Sizes, stock   │
└──────────────────────────────────────┘
```
Rows are links (`?product=new&type=…`), icon + name + one line, only types BuildBase has published. One type only → the button opens its form at once. It is "Something you ship" everywhere, in `COPY` too (`selling-copy.ts:1129-1130`), never "post"; "Don't post it" becomes "Don't send it" (:1467).

## The sheet

`FormSheet` (keep: BuildBase's lists need a non-modal). Top: title, state chip, **the chain**, then the form.

```
1280 (sheet 90% wide)                          390 (whole screen, one column)
┌───────────────────────────────┬────────────┐
│ Guitar tabs        Ready      │ On your    │   ✕ Guitar tabs   Ready
│ ✓ Made ✓ Ready ○ On a page    │ site       │   ✓ ✓ ○ ○  Next: put it on your site
│   ○ On sale    [Add it]       │ Files      │   [ Add it to your site ]
│ [form]                        │ buyers get │   Details | Files | Questions
└───────────────────────────────┴────────────┘
```

| Part | Component | What it does |
|---|---|---|
| Chain | new `SEL/product-chain.tsx`, `<ol>` of 4 words with ticks: Made, Ready, On a page, On sale | shows the next press only; `live` shows "On sale" + **See it live** |
| Form | BuildBase `ItemEditor` (keep): Save, Publish, Unlist, Archive, Delete | buttons are BuildBase's; Publish is worded "Save and make it ready" (50 §2.2) through SDK words override (`CMP/buildbase-provider.tsx` ui words). While the seller exists but can't sell, only Save: "Stripe is still checking. Your product is saved." Parts it can open at: `#gets` ("What a buyer gets", the way to join a call), `#stock`, `#files` |
| On your site | list of "{page}: {section}" links to `<site>/edit?page=<id>&block=<id>` | page name added |
| Files | `DownloadFilesOf` (keep) | download and free download |
| Shipping | **"You send it within {n} days"**, `TextField` number 1 to 30, needed, preset 3, saved as the item's `shipWithinDays` (C27; missing on old products means 30). Hint: "Buyers see it before they pay. If you can't make it, you have to ask them to wait." Then a link to Shipping, plus "Goes to: {countries}" from the rates | shipped; needs the field in the SDK's `ItemEditor`, same release as C8 |
| Call | `NewCall` first step, then the form (keep); its line on cancel and move rules | |
| Questions and deposit | `ServiceSetup` | service, see D36 below |
| Sold | "14 sold · **See its orders**" → `/orders?item=<id>` | new, once it sold |

**Two saves (D36)**: at 1280 and 390 alike, a service's sheet has `Tabs`: Details · Deposit and questions. Only one form is on screen, so only one Save. Leaving a tab with unsaved changes opens `ConfirmDialog`: "Save your changes first?" **Save and go on** / Drop them; leaving the sheet itself: "Leave without saving?" **Leave** / Keep editing. It needs `ItemEditor` to say when it's dirty (prop `onDirtyChange`, C50, last part); until the SDK has it, the second tab opens only after a Save in this visit or when nothing was typed (`input` event on the form's root).

**Delete, archive** (BuildBase's own buttons): Archive of a live product → our dialog first: "Archive {product}? It comes off your site, and nobody can buy it. People who bought it keep it." **Archive** / Keep it. Delete is refused by BuildBase once sold; words "You sold this, so it can't be deleted. Archive it: nobody can buy it, and people who did keep it." Taking a file off that people bought asks first too (50 SS-04, "Take a file off").

**After a price change** on a live product: chip "Not taking orders", line "Its price changed to $12. Confirm it to put it back on sale." **Confirm** → the sale card. Today only Publish and the editor say so.

**States**: loading `TableLoading`; first use: "No products yet. Add your first one, then show it on a page." **Add a product**; before Stripe's yes: the list and drafts work, line on top "You can make products now. They wait as drafts until Stripe is done."; no match; can't load + Try again; type list can't load: Add a product opens with "We can't show what you can sell right now. **Try again**"; product not found (deleted in another tab): "This product was deleted." **Back to products**; files being checked: "Checking your file…"; read only for an admin without `selling:manage`; `stopped`: list and drafts work, chain's last step says "Your site can't take orders right now"; `closing` **and `closed`**: read only but **Files** still take a new version, because buyers keep their files after a close and a broken one must be mendable. On a closed site it's reached from SS-09.
**Edge cases**: same product in sections on two pages: both named, taking one page off leaves it on sale · page removed from the site that held its only section: state `ready` · product made by an agent: draft with "Made by your assistant" · free product with a price: today's words stay.
**Accessibility**: sheet title is its `h2`, focus goes to it; chain read as "Step 3 of 4: on a page, not done".
**Tests**: `LIB/product-state.test.ts` full table; e2e `selling.spec.ts`: one Add a product button at 390; a section that isn't confirmed keeps the product at Ready, also after a publish; a draft before Stripe's yes; service tabs keep typed text; a price change shows on the list; `layout.spec` with a 120-letter name.

---

# SS-05 Sale card in the editor

| | |
|---|---|
| Phase | 1 |
| Route | `<site>/edit?block=<section id>`; new `?add=<section type>&product=<id>` · **change** |
| Files | `SITE/edit/selling-panel.tsx`, `product-picker.tsx`, `sale-card.tsx`, `edit/page.tsx`, `section-picker.tsx`, `COPY.saleCard` |
| Roles | Owner, admin act. Editor: "The site's owner or an admin picks the product and puts it on sale." |
| Fixes | D8, D32, D19 (seller side) |

Keep: product list, locked price, facts per type, "How the price splits", "I confirm the above", **Put on sale** (`POST /api/sites/<id>/sale-card`), See what buyers see, Creator rules, all wait and change states.

| Change | Exactly |
|---|---|
| No products | Today sends to Start selling even when only a product is missing (`product-picker.tsx:99-111`). Now by stage: `new` → "Set up selling first." **Start selling** · `new` with a refused country (`seller_country_asked`) → "Stripe can't pay sellers in {country} yet, so this section can't sell." **Take it off the page** (removes the section from the draft, Undo as usual) · **Use a link to your shop elsewhere** (`?add=link-list`) · otherwise "You have no products yet. Make one, then pick it here." **Add a product** → `…/products?product=new&type=<type>` in a new tab; the picker reads again on focus |
| Words of state | "Ready" (picked, not confirmed: "Press Put on sale to confirm it") → "Goes on sale when you publish", **only after Put on sale** → "On sale" (live and sellable) → "Not taking orders" + reason. Same words as SS-04 |
| Section picker | when the seller's country is refused, each selling section reads "Not in {country} yet" and can't be added |
| Each `missing` reason | gets one link: draft → the product; gone → pick another (focus the list); no shipping → Shipping; no weight → the product; no terms or fees → Start selling at that step; tip amounts → the Amounts setting |
| Sold out | line "Sold out: your site shows it, with no Buy button." + **Add stock** → product |
| `stopped` | banner in the card, Put on sale off with the reason |
| `closing`, `closed` | editor opens read only for selling sections: "This site is closing, so nothing new can go on sale." |
| `?add=` | adds the section at the end of the open page's draft, scrolls to it, opens its settings with the product picked; the change is undone by the editor's own Undo |
| Scripts slow | the panel is a client part; "Getting your products…" then after 10 s Try again |

After **Put on sale**: toast "Goes on sale when you publish" with action **Publish** when the person may publish.
**Tests**: `app/e2e/selling.spec.ts` `?add=`; `tips`, `calls`, `services`, `shipped` specs re-read the words; unit for the reason links.

---

# SS-06 See what buyers see

Phase 1 · `<site>/buyers/<section id>` · **change** · `SITE/buyers/[blockId]/page.tsx`, `CMP/buyer-preview.tsx`, `COPY.buyerPreview` · Owner, admin.

Keep the four steps (on your site, checkout, payment frame, order page) and "What you get". **Add** a fifth, **Receipt email**: B-01 for that type, drawn with example values from the template's own file, links dead. **Add** under step 4 a `SegmentedControl` "What happens later" with only the states the type has, each drawn by the real `OrderView` with sample data:

| Type | States to pick |
|---|---|
| Download, tip | Paid · Refunded |
| Free download | Check your email · Order |
| Call | Pick a time (step 2 before checkout) · Booked · Moved · Canceled |
| Service | Deposit paid · In progress · Delivered · Turned down |
| Shipped | Paid · On its way · Late, the buyer chooses · Delivered · Partly refunded |
| All (phase 3) | Asked for a refund · Answered |

Fix the white frame in dark: `bg-lv-surface-2` (F28). Buttons in the preview do nothing and are `inert`. Back to the section; also "Back to {product}" when opened from SS-04 (`?from=product`).
**States**: section gone → "That section isn't on your site any more. **Back to the editor**"; card can't load → reason + Try again (keep); page theme dark and auto drawn as the site. **Tests**: `buyer-preview.test.ts` per state; layout check with a dark theme.

---

# SS-07 Publish

Phase 1 · `<site>/publish` and the editor's Publish sheet · **change, small** · `SITE/publish/page.tsx`, `CMP/selling-publish.tsx`, `LIB/gates.ts`, `COPY.publish` · as today (editors publish; owner or admin for a site that sells, `docs/ROLES.md`).

Keep the 21 checks, their lines, one fix each, the summary, "Publish and put {n} things on sale".

**Rule (M79): whatever doesn't sell can always be published.** New function `salesUnchanged(draft, live)` in `LIB/gates.ts` compares the sale rows (section, product, price, options, confirmation) of the draft with the live version. True: the gates marked **soft** below are warnings; false: they block. Without a live version that sells there is nothing to compare, so they block.

| Change | Why |
|---|---|
| `seller-not-ready` line by stage: `new` "Selling isn't set up for this site." → Start selling; `stopped` "Your site can't take orders right now: {reason}. You can publish everything else." → fix of 0.4. For `stopped`, the gate is **soft**: nothing that sells changed: "You can publish this all the same." | a stopped seller must still be able to fix a typo or publish a policy (D4's cousin) |
| `terms-stale`, `holder-missing`: **soft**. Line: "The Seller terms changed. You can publish this, but not changes to what you sell, until {ownerName} agrees." (`holder-missing`: "{name} set up selling and has left. …") Owner: **Read and agree** in place (the sheet); others: "Ask {ownerName}" | FL-27: today both stop the whole publish when any section sells (gates.ts:532-533), so nobody can fix a typo. What's on sale stays on sale for 30 days, then `stopped`, reason `terms` |
| `seller-not-ready`, stage `new`, refused country: "Stripe can't pay sellers in {country} yet, so {n} sections can't sell." **Take them off the page** (one: **Take it off the page**): one press takes them out of the draft, and the publish goes on. Second way: **Use a link to your shop elsewhere** | a creator there can publish the rest without guessing |
| `seller-contact-missing` also when the legal or business name is missing, when the email isn't confirmed, or when something that ships is on sale without an address → `…/setup#contact`, or Seller details once it sells | M76, SS-02 step 5. Sites that sold before this release: a warning for 30 days, then **soft** (small decision) |
| Two color pairs that are hard to read (20 F6) | a **note** under the summary, "Some words are hard to read on these colors. **See which**", never a stop (M84) |
| `closing`, `closed`: publish is off. "This site is closing, so it can't be published. **See what's left**" | M8, 31-data |
| `product-gone` and others link straight to `/products?product=<id>` | D32 |
| After publish, each thing that went on sale: "{title} is on sale." + **See it** · **Copy link** | the chain ends in words |
| A removed page that held a product's only section: a line in "What changed": "{product} is no longer on your site. Buyers who have it keep it." + **Put it on another page** | FL-30 |
| Same check used on live sites, when Selling opens and in the hourly job (C50, C51) | D21: rows on SS-01, email S-38 sent by Levuche, once in 7 days |

**States** keep: can't check stops the publish. **Tests**: `selling-gates.spec.ts`: a stopped seller publishes text; with old terms a text change publishes and a price change doesn't, the same with the holder gone; a refused country's sections come off in one press; a design failing only the two new pairs publishes; a closing site can't; removing a page names the product.

---

# SS-08 Orders

| | |
|---|---|
| Phase | 1 |
| Route | `<site>/selling/orders` · **change** |
| Files | `SEL/orders/page.tsx`, `SEL/orders-table.tsx` (the sheet leaves it), `LIB/orders-view.ts` + test, `app/src/lib/selling.ts` (new `readSales` for one page), `app/src/app/api/sites/[workspaceId]/orders/route.ts`, `COPY.ordersTable` |
| Roles | Owner, admin. Shop helper (3): no "You get", no CSV |
| Calls | C8's seller part: `GET WS/sales` with `q`, `state`, `shipping`, `itemId`, `kind`, `from`, `to`, `buyerCountry`, `sort`, `counts=true`, `after` (answers `{ docs, next }`, 0.12); `GET WS/sales/export` with the same filters, through our `GET /api/sites/{id}/orders` |
| Fixes | D4, D17, D37, F20, F25 |

**Title** Orders · **Line** "Everything bought from your site. Open an order to send it, refund it or answer its buyer."

**Search on the server (D37).** Today the screen reads the newest 1,000 orders and searches those (`ORDERS_READ_MAX`, app/src/lib/selling/orders-view.ts:25). With C8 it asks BuildBase for one page of 25 with `q`, `state`, `sort`, and gets counts. Until C8 is live, keep today's way and change two things: an order beyond the 1,000 opens on its own page (SS-09 reads it by id), and the line under the table reads "Showing your newest 1,000 orders. Search and filters look only in these. **Download all**".

| Column | Sort | Shows |
|---|---|---|
| Date | newest first (default) | `LocalTime` |
| Order | no | `OrderNumber` |
| Product | no | name as the row's link to `/orders/<id>`; "and 2 more"; option, quantity in small |
| Buyer | no | name, "No name given" |
| Email | no | `mailto:`; hidden under 1280, since it's on the order |
| Buyer paid | yes | "$45.00 of $90.00" for a deposit; "Free" |
| You get | yes | before Stripe's fees |
| Status | no | the one chip of `mainStatus`; under it the one thing to do: "To ship by 28 December", "Due 2 January", "Refund failed", "Refund being sent", "$5.00 refunded", "Hold it: bank dispute" (paid goods whose money a dispute has taken) |

Sorting by name, email and status goes: the server can't sort them over all orders at once, and nobody looks for an order that way (small decision).

**Search** (one box, "Buyer, email or order number", 2 letters at least). BuildBase reads what was typed: 8 characters of 0 to 9 and A to F = the order number (a whole id works too); with an @ = that very email, any case; else the start of the buyer's name, over the seller's newest 5,000 paid orders, and when that end is met the line says "Looked in your newest 5,000 orders. An email or an order number finds any." (`capped`). A product is picked in More filters, not typed; a tracking number isn't searched.
**Filters** (`TableFilters`, counts): All · To do · To ship · Shipped · Delivered (last three once anything shipped) · Paid · Deposit paid · Partly refunded · Refunded · Disputed · Free · from phase 3 With an open request. "To do" = to ship (not held by a bank dispute) + failed refund not settled: the same list as the menu's count (1.4). A line that was refunded in full, or a part that lapsed unpaid, is never to ship, to deliver or to charge, whatever its delivery says (31-data 4.5). Service orders, calls and disputes have their own screens. Extra filters in a `Menu` "More filters": product (`item=`), dates (`DateRangeField`, `from`, `to`). Active ones show as removable `FilterChip`s.
**Download CSV** (`secondary`, owner and admin): everything the search and filters match, not only 25 or 1,000; streamed. Columns today plus Country, Tax, Shipping, Refunded, Of which tax, Of which shipping (a tax return is put right with these two), Fan's code, Page. Over 50,000 rows: "That's a lot of orders. Pick dates first." The file's note row isn't added; the words "Use these details only for their orders" sit under the button.

```
390 (each row a card, `stack`)
┌──────────────────────────────────────┐
│ [ Search            ]                │
│ All 412 · To do 3 · To ship 2 · …    │
│ ┌──────────────────────────────────┐ │
│ │ Guitar tabs, size M × 2          │ │
│ │ To ship by 28 December           │ │
│ │ Ana Pereira   $25.00 · [Paid]    │ │
│ │ 24 Dec 2026, 18:57   A1B2C3D4    │ │
│ └──────────────────────────────────┘ │
│ 25 orders         ‹ Newest  Older ›  │
└──────────────────────────────────────┘
```
On a phone Buyer paid and status share the last line; "You get" and email are left out (they're on the order).

**States**: none yet: "No orders yet. They show here as soon as a buyer pays." + **Copy your link** · none match: "No orders like that. Try other words, or **clear filters**." · can't load: whole-screen error · one order: no filters row · 1,000 and beyond: pages go on, "Older" always works · `stopped`, `closing`, `closed`: banner, everything works · order just refunded elsewhere: row shows on next read.
**Edge cases**: an order still being paid isn't listed (`SOLD`, app/src/lib/selling/sales.ts) · a buyer's deleted account: "Deleted buyer", no email · search text that looks like a script or `=1+1`: shown as text, CSV cells that start with `= + - @` stay text (`csvCell`, app/src/lib/csv.ts, does it; the streamed export must use it too) · a sale in another currency: with its code · after a handover: only this seller's orders (M83).
**Accessibility**: the search field's label is read out (`sr-only` in `TableSearch`), its hint says what it finds; count read after a filter; the card's link is the product name with "Order A1B2C3D4 for" before it for a screen reader.
**Tests**: `orders-view.test.ts` query building; e2e: order 1,001 opens and refunds; the 8 characters find it; filter To do equals the menu's number; CSV of a filter; helper has no money columns and the CSV route answers 403.

---

# SS-09 One order

| | |
|---|---|
| Phase | 1; parts marked 3, 4, 5 later |
| Route | `<site>/selling/orders/<order id>` · **new page**, the sheet goes. `?order=<id>` and `/requests/<id>` redirect here |
| Files | (each holds its part's data and presses; drawing is by 0.10's parts) new `SEL/orders/[orderId]/page.tsx` + one file per part in the same folder: `summary.tsx`, `to-do.tsx`, `bought.tsx`, `money.tsx`, `refund.tsx`, `buyer.tsx`, `work.tsx`, `booking.tsx`, `parcels.tsx`, `dispute.tsx`, `facts.tsx`, `history.tsx`, `link-tools.tsx`, phase 3 `request.tsx`, `messages.tsx`; `LIB/one-order.ts` (pure: parts, order of parts, next press) + test. Moved in: `SEL/order-shipping.tsx` → `parcels.tsx`; `SEL/requests/[orderId]/request-work.tsx` → `work.tsx`; `OrderDetail`'s refund → `refund.tsx` |
| Roles | Owner, admin all. Shop helper (3): all but Money, Refund, Dispute, facts for the bank. BuildBase checks each call |
| Calls | `GET …/sales/{saleId}` (read by id, so any age works), `POST …/refund` (C7's body), shipments, bookings (`WS/sales/bookings?orderId=`, C8), `requests` route for service work, C3 (`…/sales/{saleId}/disputes`), C5 (country, tax), C13 (receipt again, `receipt.status`), C12 (new order link), C30 (late), C52 (parcel repairs), C53 (settle a to-do, also with no refund made), C60 (the rest of a deposit) in phase 1; C10, C11, C13 (email) in 3 |
| Fixes | D2 (seller side), D5, D37, D38, F20, F23, F25 |
| Flows | FL-06 to FL-14 |

**Title** (h1): the product's name, "and 2 more". Under it: `OrderNumber` with Copy · date paid · buyer · status chip. Back link: "← Orders" (keeps the list's filters: the row's link carries `?from=<encoded query>`, checked to be ours).

```
1280                                                        390
┌ ← Orders ─────────────────────────────────────────────┐   ← Orders
│ Guitar tabs, size M × 2                    [Paid]      │   Guitar tabs, size M × 2
│ Order A1B2C3D4 ⧉ · 24 December 2026, 18:57 · Ana P.    │   A1B2C3D4 ⧉ · 24 Dec 2026
├────────────────────────────────┬──────────────────────┤   [Paid]
│ ▌ Next: send it by 28 December │ Buyer                │   ▌ Next: send it by 28 Dec
│ ▌ [ Mark shipped ]             │ Ana Pereira          │   ▌ [ Mark shipped ]
├────────────────────────────────┤ ana@… ⧉  [Write]     │   Shipping …
│ Shipping                       │ Canada, Ontario      │   What was bought …
│ Send to …  [Copy address]      │ All 3 of their orders│   Buyer …
│ Parcel 1 …                     ├──────────────────────┤   Money …
├────────────────────────────────┤ Money                │   [ Refund ]
│ What was bought                │ Buyer paid    $31.00 │   What they agreed to ▸
│ Tabs, M × 2            $25.00  │ Shipping       $5.00 │   What happened ▸
│ Bought on: Shop page           │ Tax            $1.00 │
│                                │ Levuche's fee −$1.50 │
├────────────────────────────────┤ You get       $29.50 │
│ What happened                  │ [ Refund ]           │
└────────────────────────────────┴──────────────────────┘
@2xl:grid-cols-[minmax(0,1fr)_300px] gap-6 (0.11), max-w-app-content; one column at 1024
```

**On a phone** the order of parts is: summary, next, request (3), dispute, work or booking or shipping, what was bought, messages (3), buyer, money, facts, history. The right column's parts come after the left's in the page's code, so the phone order needs `order-*` only for Buyer before Money.

### Part 1. Next (one box, `Card` with a tone edge)
The single most urgent thing, worked out by `nextFor(order)`: 1 open dispute · 2 open request (3) · 3 failed refund · 4 to send · 5 service to start or deliver · 6 call to come or "who came?" · 7 nothing: the box isn't drawn. While a dispute has taken the money, 4 is never Next: the dispute is. A fraud warning (row 18 of SS-01) stands right after the dispute. It holds the button of that part, or a link to its anchor. This is the screen's one primary button.

### Part 2. What was bought (all types)
Lines: title, option, quantity, price; discount line with its code; "Bought on {page}, {section}" from `order_origins` (D1, 31-data 4.1), as a link to that section when it still exists; a fan's line: "Came through {fan}'s link: they earn {share}, held until {date}" with a link to SS-13; `useSellerAffiliate…commissions?orderId=`.

| Type | Extra |
|---|---|
| Download, free download | files: name, version, size; "Downloaded 3 times, first on 20, last on 25 December 2026" (BuildBase's grants, `downloadedFirstAt`, `downloadedLastAt`, 31-data 4.6; older orders have the number only); **Give them a new file** → product's Files (works on a closed site too, SS-04). Never downloaded after 3 days: "They haven't downloaded it yet." |
| Tip | "Message from {buyer}", only while paid; "Only you and your team see it." |
| Service | answers to your questions (keep words "What they asked for", kept 180 days) |
| Call | the time, both zones |
| Ticket, membership, course | phase 5: seats and check-in ("Used at {time}, by {name}"); renewals, and in the refund dialog the box "And end it now"; progress ("{n} of {total} lessons opened", on SS-17 too) |

### Part 3. Service order, `#work` (replaces the page of today)
Everything of `request-work.tsx`, same server route `POST /api/sites/<id>/requests/<order id>` with its `action`s; its redirect now points here with `#work`.

| Button | Look | Confirm | Success, failure |
|---|---|---|---|
| Start | primary | none; optional note | "Started" · the 13 problem lines of `COPY.requests.problems` |
| Deliver to the buyer | primary | none; needs a file, link or note; upload shows progress | "Delivered". B message goes |
| Replace the file | secondary | none; once | "File replaced" |
| Charge {rest} / Try the card again | secondary; **drawn only once the work is delivered** (M58, C60: the buyer agreed to pay "when it's ready"; before that BuildBase answers 409 `NOT_READY`). Until then a line: "You can charge the other {rest} once you deliver." | "Charge {rest} to {buyer}'s card? They get a receipt." | paid, refused, pending: words exist |
| in the Deliver form | `Checkbox`, on when a rest is left: "Charge the other {rest} now" | none more | both done in one press: delivered first, then charged; a refused charge leaves the work delivered |
| Can't do it? → Turn down and refund | danger; before delivery only | "{amount} goes back to {buyer}, all of it. It can't be undone." + note | "{amount} is being sent back" |

State line with dates: New · In progress since {date} · Due {date} · Late by {n} days · Delivered on {date}.

**The rest, when the card says no** (M58): "{buyer}'s card was refused. They can pay by {graceUntil}; we've told them." · "{buyer} didn't pay the rest by {graceUntil}. Your delivered files no longer open for them, and nothing more is charged. You keep the {paid} they paid." · nothing was delivered: "The {paid} is being sent back to {buyer}."
"Can't make the day?": "Need more days? **Ask {buyer}**" → the message box (phase 3; `mailto:` before). Words "request" become "service order" (`COPY.requests` → `COPY.serviceOrders`).

### Part 4. Booking, `#booking`
Time in the reader's zone and the buyer's (SS-11's rule); where it is; seats; "Moved once". No way to join yet: "Say how to join before the call."
**Change how to join** (secondary) → the product's "What a buyer gets" (`…/products?product=<id>#gets`), with the line "Everyone booked on this call gets the new way." Changed within 24 hours of a call, BuildBase sends B-33 with "New way to join" (C36, `joinChanged`). Buttons, by `useSellerBookingActions`: **Move** (`SlotPicker` from the SDK in a `Dialog wide`; "Move it to {time}? {buyer} gets an email. If the new time doesn't suit {buyer}, they can cancel until the call starts and get all their money back." The last sentence goes live with C36, M41) · **Cancel booking** (danger: "Cancel {buyer}'s booking? They get all their money back, and that time is free again. We tell them by email." **Cancel and refund** / Keep it) · after it started: **They came** / **They didn't come** (`attendance`, can be changed); phase 3 **I missed it** (`seller_missed`, C36, C55; asks first; B-35 lets the buyer pick a new time or all their money. No choice by {chooseBy}: a refund request opens by itself, and SS-01 says "Refund {buyer}: you missed their call"). Refund failed on cancel: err banner "The booking is canceled, but the refund didn't go through. {Send it from the order}" (jumps to part 7).

### Part 5. Shipping, `#shipping`
All of `order-shipping.tsx` (keep words and presses): what the buyer picked, address + **Copy address**, "I've checked the address", parcels with carrier, number, **Track it**, Mark shipped / Ship the rest / Mark on its way / Mark delivered / Mark returned / Mark collected. **Add**: "Send by {date}" (`DeadlineLine`); **Print packing slip** (secondary: opens `…/orders/<id>/slip`, a plain page with lines, address, order number, "Thank you", print styles, no prices; new `SEL/orders/[orderId]/slip/page.tsx`); after 10 days "On its way" with no change: "No news for 10 days. Check the tracking, and tell {buyer} if it's late." Phase 3: "On its way back since {date}." with **It's back with me** and **Refund {amount}** (request part). Address: 60 days after delivery it's folded behind **Show the address**.

**While a bank dispute has taken the money**: hold. Today's words stay: "The buyer's bank is looking into this payment, so hold it back." (app/src/lib/selling-copy.ts:1494). Mark shipped is behind **Send it anyway** → "If the bank sides with {buyer}, you lose the money and the goods. Send it anyway?" The day to send by isn't counted against the seller meanwhile: no S-02b, no To do row, not in To ship. A bank that only asks (`inquiry`) changes nothing here.

**It'll be late** (secondary, from the day after paying; it tells {buyer} at once; C30, **phase 1**, M57: must be live before anything shipped is on in production). Dialog: "New day you'll send it" (`DateField`, at most 90 days on) · "Why? (optional, {buyer} reads it)" · **Tell {buyer}** · Not now. What silence means is said before the press and follows from the date picked:

| Notice | Under the date |
|---|---|
| First, new day at most 30 days after the first promise | "They can wait, or cancel and get all their money back. If they don't answer, they wait." |
| Later than that, or a second or third notice | "{buyer} has to say yes by {answerBy}. If they don't, the order is canceled and they get all their money back." `{answerBy}` is always at least 48 hours ahead |
| The same, with less than 48 hours left to ask (C30, 422 `no_time`) | "There's no time left to ask {buyer}. Send it now, or refund the order." The press is off |

**Say nothing and the day passes**: {buyer} may cancel by themselves from the day after, for all their money (C30, SB-05). Said under Next on the last day: "Send it today, or tell {buyer} it'll be late. From tomorrow they can cancel."

After: "Waiting for {buyer}'s yes until {answerBy}" (Mark shipped still works; sending it ends the question) · "{buyer} said they'll wait until {date}" · "Canceled on {date}: {buyer} didn't want to wait / didn't answer. {amount} is being sent back." · three times already: "You've moved this day 3 times. Write to {buyer}, or refund the order." Two at once, "Mark shipped" and their cancel: one wins, the other reads what happened.

**Putting a parcel right** (C52, phase 1; owner, admin, helper):

| Control | Shows when | Does |
|---|---|---|
| **Change the tracking** (ghost) | a parcel on its way | carrier, number, link; `Checkbox` "Tell {buyer}", on. `PATCH WS/sales/{id}/shipments/{shipmentId}` |
| **It hasn't gone yet** (ghost) | within 24 hours of Mark shipped | "{buyer} was told it's on its way. We'll show it as not sent again." The products go back to To send. `…/undo-sent` |
| **Send it again** (secondary) and **Refund** | parcel `returned` or `failure` | a new parcel for the same lines, asks to check the address first; or part 7. Each parcel tells the buyer once when it goes (`shipment.sent`, B-06), the second one too |
| **Mark delivered**, with the line "Did it arrive? Mark it, so it's off your list." | a parcel sent by hand with no carrier news, from `arriveBy` on | ends "on its way"; not pressed: from 60 days after `arriveBy` it no longer keeps a close waiting (C2) |

### Part 6. Buyer
Name, email with Copy, **Write to {name}** (`mailto:` in 1 and 2; opens Messages in 3), country and region (C5), `PersonLine size="lg"`. "All {n} of their orders" → `/orders?q=<email>` (phase 3: **See everything from this buyer** → `/buyers/<key>`), news: "Said yes to your news" or not. Unverified guest or account isn't said: it doesn't change what the seller does. Deleted: "Deleted buyer".
**Receipt** (C13's `receipt.status`): "Receipt sent to {email} on {date}"; when it bounced: warn "The receipt didn't arrive: {email} may be wrong." Phase 1 (M46): **Send the receipt again** (C13, same address, 3 a day an order). Bounced, phases 1 and 2, what works then: "Ask {name} to open their order page in the browser they paid in: it still opens there. If they can't, refund the order and ask them to buy again with the right email."
**Make a new order link** (C12, phase 1): "The link in their emails stops opening this order. We email {name} a new one." B-55.
Phase 3: **Correct their email** (C13, M60):

| State | Words |
|---|---|
| Asked | "Waiting for {newEmail} to confirm, until {date}." **Stop it** |
| Confirmed | "{newEmail} said yes. The order moves on {movesAt}, unless the old address says no." (72 hours after it was asked) |
| Receipt had bounced | moves as soon as the new inbox confirms; nobody reads the old one |
| Moved | "This order belongs to {newEmail} since {date}." For 30 days the old address can put it back: then "The person at {oldEmailMasked} took the order back on {date}." |
| Refused (`staff_only`) | "Not while a request or a bank dispute is open, or within 14 days of a file being opened. **Write to Levuche**" |

Words and confirms: 50-messages 5.3 SS-09, emails B-55, B-56a to B-56d, B-57 (to the old address), B-57b (to the new one), S-17.

**No button opens the buyer's own order page.** Its link is a key to their files; a seller has SS-06 to see what it looks like (small decision).

### Part 7. Money and refund, `#money`, `#refunds`
Lines, only those that exist: products · discount · shipping · tax ("Tax, added by Stripe: {place}, {rate}") · **Buyer paid** · refunded, each with date, who and reason, its state ("{amount} is being sent back" until it settles, then "Refunded {amount} on {date}", M70) and "of which tax {tax}, shipping {shipping}" · Levuche's fee · fan's share · **You get, before Stripe's card fee**. For a deposit: paid, left, how it's charged. For a payment in parts: each part. Link "See it in your Stripe dashboard" (owner; opens `https://dashboard.stripe.com/payments`, new tab; small decision: no deep link, since the payment id isn't in the answer today).

**Refund** (`secondary` in the part; primary only as Next after a failure). Opens `Dialog wide`:

```
┌─────────────────────────────────────────┐
│ Refund Ana Pereira?                   ✕ │
│ (•) All that's left, $31.00             │
│ ( ) Part of it   [ $      ] up to $31.00│
│     or pick lines:  ☐ Tabs, M×2 $25.00  │
│                     ☐ Shipping   $5.00  │
│ Why? (optional)                         │
│ [                                     ] │
│ ☐ Tell Ana why                          │
│   Only your team and Levuche see it.    │
│ $31.00 goes back to how they paid, and  │
│ their files from this order stop        │
│ opening. Levuche gives back its fee on  │
│ it. Stripe keeps its card fee.          │
│ It can't be undone.                     │
│            [ Not yet ] [ Refund $31.00 ]│
└─────────────────────────────────────────┘
```
- Calls `useRefundSale` → `POST …/refund` with `amount` or `lines`, `reason`, key, and `seenRefunded` (C7, phase 1). A tick box, off: "Tell {buyer} why" (`tellBuyer`, C7); the line under it is "Only your team and Levuche see it." while off, "{buyer} reads this in the email." while on. The key is checked before `seenRefunded`, so a lost answer to one's own press never reads as somebody else's refund. Part refunds are new on this screen; BuildBase takes them (sdk/src/lib/commerce/orders.ts:481).
- Consequence line by case: whole refund of a file: "{amount} goes back to how they paid, and their files from this order stop opening." · part refund: "{amount} goes back. They keep what they bought." · shipped, not sent: "{amount} goes back, shipping included. Don't send the order." · sent: "{amount} goes back, shipping included. The parcel is on its way, so ask for it back first if you want it." · call to come, whole refund: "{amount} goes back, and the booking is canceled." (M40: BuildBase cancels it with the refund; B-34 goes, not B-02) · call, part refund: "{amount} goes back. The booking stays as it is." · service before delivery: Refund offers **Part of it** only; "Everything left" is drawn as a link that opens Turn down and refund, which does both · a fan's share in it: "{fan}'s share of it is taken back too."
- **After a refund before sending** the part shows: "{quantity} didn't leave. **Add them back to your stock**" → the product's `#stock`. Nothing adds them by itself (M90).
- Paid in parts (a deposit, or steps of the work): by amount only, one payment at a time as today (`refundSteps`); picking lines is offered only for an order paid in one go, because BuildBase refuses lines for a part (C10). With "Refunding 1 of 3…". Some done, one refused: err banner "{amount} went back. {rest} didn't: {reason}. **Try the rest again**".
- Working: "Refunding…", the dialog can't be closed. Unknown outcome: "Checking with the bank whether it went through. Don't refund again." The button stays off until read again (every 5 s, 1 minute).
- Success: toast "{amount} is being sent back", part shows the line. B-02 or B-03 goes to the buyer and S-07 to the rest of the team when it has settled (M70), usually within a minute.
- Refused: too little balance: "There isn't enough in your Stripe balance for this refund. Try again after your next sale, or add money in Stripe." **Open Stripe** (owner; an admin reads the line alone) · already refunded by someone: "{teammate} already refunded {amount}. {left} is left." and the sum changes · disputed **and the money taken** (`inquiry: false`): button isn't offered: "{buyer}'s bank is looking into this payment. Don't refund it now: they could be paid twice." **See the dispute**. **The bank only asks** (`inquiry: true`, M68): offered, with "The bank is only asking. A full refund usually ends it." BuildBase takes it (`chargedBack` is false for `warning_*`, os/packages/shared/src/utils/commerce/orders.ts:743).
- **Failed for good** (closed card, the bank sent it back; Stripe says `failed` or `canceled`): err banner "{amount} didn't reach {buyer}: {reason}." **Try again** (a new try, C7 takes care of the key) · **I paid them another way** (secondary, `ConfirmDialog`: "Say so only once {buyer} has the money. How? (optional)" **I've paid them** / Not yet, person only, `…/refunds/{refundId}/settled-outside`, C53).
- **No refund can be made at all**: Stripe ended the seller's account (`rejected`, `disconnected`, `unsupported`), or refuses the payment as too old. Then no failed refund exists to settle, so the same button stands in place of Refund and calls `POST WS/sales/{id}/settled-outside { lineKeys?, amount, note? }` (C53). Over it: "Stripe closed your account, so we can't send refunds from here. If you can still sign in to Stripe, refund it there. Or pay {buyer} another way and say so here." or "This payment is too old to refund. Pay {buyer} another way, then say so here." The dialog adds "How much did you pay back?" (preset: what is left) and, with several lines, which ones. It ends the to-do, the request and the row in "Still open", so the site can close. **Take it back** for 30 days, if it was a mistake (C53).
  After either press: "Paid another way on {date}, by {who}"; the buyer reads it on their page and in B-09's form "Paid another way", and the to-do ends. What the refund had ended (files) opens again when a refund fails; a canceled call stays canceled: "Their files open again, because the money didn't reach them."
- **Fraud warning**, over the lines: "The bank warns that {buyer} may not have made this payment. Nothing has been taken. Refund it now, or leave it if you know them." **Refund** · **Leave it** (ghost, `…/fraud-warning/leave`, C53; ends the to-do; a dispute can still come).
- Money request in phase 3 carries `requestId`.

### Part 8. Dispute, `#dispute`
Only once a dispute exists. State, amount, reason in words, `DeadlineLine` with day, time and zone, **Answer the dispute** → SS-20. Two disputes on the order: one line each. After: Won, Lost, Let go, with dates and the fee lines of SS-20's Won and Lost.

### Part 9. What they agreed to (`<details>`)
Terms, Refund policy, Shipping and returns, Privacy as they were, each "version {n}, {date}" → `…/orders/<id>/agreed/<kind>` (read only, from the text archive); buyer's news yes; for a call the cancel and move rule it was sold with; country and tax record in words: "Tax: worked out by Stripe. You're the one who owes it." Orders from before phase 1: "We didn't keep the version for orders before {date}."

### Part 10. What happened (`<details>` closed on a phone, open at 1280)
`Timeline`, newest first: paid, receipt sent, file downloaded (first and last only), booked, moved, started, delivered, parcel events, told late and what the buyer said, tracking changed, refund with who, paid another way, request and dispute steps, link replaced, email corrected. Each: time, words, who ("You", teammate's name, buyer's name, "Levuche", "Stripe"). Built in `LIB/one-order.ts` from the order, shipments, bookings, `service_orders`, refunds; no new table.

### Phase 3 parts
**Request**: SS-17's body drawn here too, under Next. **Messages**: thread of the order (`useOrderMessages` as the workspace), box "Write to {buyer}", up to 5 files, 25 MB together (M39), Send; "They get an email once, until they read it." Seen state "Read on {date}". **Note for your team** (one `TextArea`, not sent to anyone): left out, small decision: a private note is one more place for personal data; the thread and reasons cover it.

**States of the page**: loading: server-drawn · not found or another site's: "We can't find that order on this site. **All orders**" · BuildBase down: whole-screen error, 503 · parcels, bookings, files or facts fail alone: part failed · free order: no Money part but "Free" · refunded: Next gone, all else readable · disputed: as part 8 · `stopped`, `closing`, `closed`: banner; every press here still works · `owner_blocked`: banner, every press works · `stripe_ended`: Refund off, and in its place part 7's "No refund can be made at all" with **I paid them another way**. "Questions? **Write to Levuche**" · erased buyer · no `sell`: read only.
**Edge cases**: two people press Refund at once: 409 `ORDER_STATE_CONFLICT`, the dialog shows what's left · buyer's answers deleted after 180 days: said · an order with two types in it: both parts draw · the page it was bought on was removed: "Bought on a page you removed" · order moved to an account: nothing changes here · printing the page: buttons hidden.
**Accessibility**: parts are `<section>` with `h2`; "On this page" skip links before the first part when there are more than 5 parts; refund dialog: amount field is described by "up to $31.00"; money table is a `<dl>`.
**Tests**: `one-order.test.ts`: parts and next per type and state; e2e new `one-order.spec.ts`: refund to the buyer's page saying refunded (not tested today), part refund, refund refused, order in parts half refused, service through to delivered, ship and print slip, a returned parcel sent again, tracking changed, "It hasn't gone yet" at 23 and 25 hours, late notice of both kinds and what silence does, a disputed parcel leaves To ship, an inquiry can be refunded and a real dispute can't, Charge {rest} missing before delivery and refused by the route, "I paid them another way" and "Leave it" clear the to-do, a seller Stripe ended settles an order that never had a refund and the site can close, a refunded service is no longer to deliver, call cancelled with failed refund, `?order=` and `/requests/<id>` redirect, scripts off shows everything but dialogs, 390 dark.

---

# SS-10 Service orders

| | |
|---|---|
| Phase | 1 |
| Route | `<site>/selling/service-orders` · **change** (was `/requests`) |
| Files | move `SEL/requests/page.tsx` → `SEL/service-orders/page.tsx`; `SEL/requests/page.tsx` and `[orderId]/page.tsx` become redirects; `LIB/requests-view.ts` keep; `COPY.requests` → `serviceOrders`; `LIB/service-mails.ts` links → `/orders/<id>#work`; tones from `LIB/statuses.ts` (20 §2.5; `status-tones.ts` goes) |
| Roles | Owner, admin; shop helper sees, and may Start and Deliver, not Charge or Turn down |
| Fixes | D15, D38 |

**Title** Service orders · **Line** "Work buyers paid you for: what they asked, when it's due, and where you deliver it."
**Columns** Due (soonest first, default) · Service (link to `/orders/<id>#work`; package under it) · Buyer · Buyer paid · Status. **Filters** All, New, In progress, Due soon, Late, Delivered, Refunded, with counts. **Add** search (service, buyer, email, number) and pages of 25: the rows are already in Levuche (`service_orders`), so list, filter and count there, and read only the 25 orders shown from BuildBase by id. That removes the 1,000 limit. Due cell: "28 Dec 2026" + "in 3 days" / "2 days late".
**States**: none: "No service orders yet. When a buyer orders a service, what they asked for shows here." · one order can't be read: its row shows "Can't read this one." · all fail: error · `stopped`, `closing`: banner, all works.
**Edge**: webhook lost: opening the screen also starts missing rows (keep, `LIB/service-paid.ts`).
**Tests**: `services.spec.ts` moved words and address; an order past 1,000 is listed; old link lands on `#work`.

---

# SS-11 Bookings

| | |
|---|---|
| Phase | 1 |
| Route | `<site>/selling/bookings` (`?view=upcoming\|past\|canceled`, `?day=`) · **change**: BuildBase's `SellerBookings` is replaced by `app-ui` on the same hooks |
| Files | `SEL/bookings/page.tsx`, new `SEL/bookings/bookings-list.tsx`, `move-booking.tsx`, `cancel-booking.tsx`, `calendar-address.tsx`; `LIB/calls.ts` read by the server; `SellerCalls` in `seller-screens.tsx` deleted |
| Roles | Owner, admin; shop helper sees, moves, marks who came; can't cancel (it refunds) |
| Calls | `GET …/sales/bookings` (`status`, `from`, `to`, `sort=start`, `page`; C8), `reschedule` (C36 keeps who moved it), `cancel`, `attendance`; `setBookingFeed` |
| Fixes | D38, D44, F26, D17 |

**Title** Bookings · **Line** "Calls people booked. Move one, cancel it, or mark who came."

```
390                                    1280
┌ Upcoming 4 · Past · Canceled ──────┐  same list, a row per booking:
│ Today, Friday 25 December 2026     │  time | call + buyer | place | status | buttons
│ ┌────────────────────────────────┐ │
│ │ 15:00 to 15:30                 │ │
│ │ Portfolio review · Ana Pereira │ │
│ │ [Join]  [Order]        ⋯       │ │
│ └────────────────────────────────┘ │
│ Monday 28 December 2026            │
└────────────────────────────────────┘
```
Grouped by day in the **reader's** time zone, said once on top: "Times are in your time zone, {zone}." There is no time zone of the site: each call keeps its own (`booking.timeZone`), so under a row whose call has another one: "{time} in {zone}, where you set your hours". Before scripts run: the zone Cloudflare gives for the visit, named. Past: newest first. 25 a page, Newer, Older.

| Control | Look | Calls, confirm |
|---|---|---|
| Join | secondary, from 15 minutes before to the end | the call's place when it's a link |
| Order | ghost | `/orders/<order id>#booking` |
| Move | in `Menu` | as SS-09 part 4 |
| Change how to join | in `Menu`, calls to come; a `fix` chip "Say how to join" on the row when there is none and the call is within 48 hours | as SS-09 part 4 |
| Cancel booking | in `Menu`, red, last | as SS-09 part 4 |
| Write to {buyer} | in `Menu` | `mailto:`; phase 3 the thread |
| They came / They didn't come | two small buttons on a booking that's over | `attendance`; toast "Saved" ; changeable |
| I missed it (phase 3) | in `Menu`, on a booking that's over | "Tell {buyer}? They pick a new time or get all their money back. If they don't choose by {chooseBy}, we ask you to refund them." → `attendance` with `seller_missed` (C36, C55), B-35 |

Accessible names start with the visible words: "Move, {buyer}'s booking on {date}" (D44).
**Overbooked**: `Banner warn` on top (words keep), and a `fix` chip "Two at this time" on both rows.
**Calendar address** card: keep (make, copy, make a new one, turn off), closed in `<details>` under the list; making a new one asks first: "Calendars that use the old address stop updating."
**Calendar view**: not built (small decision: the private address puts them in the calendar people already use).
**States**: none: "No bookings yet. They show here when someone books a call." + **Show your call on your site** → product · none in this tab · can't load + Try again · a moved time taken meanwhile: "That time isn't free any more. Pick another." · no free times: "No free times. **Change your hours**" · refund failed: err banner on the row, "The booking is canceled, but the refund didn't go through. {Send it from the order}" · `closing`: banner; bookings to come still happen; "Cancel them and refund" for all at once is only in SS-21.
**Edge**: daylight saving change between now and the call: times come from BuildBase as instants, shown by zone · group calls: "{n} of {total} places", each buyer under the time · booking without a name.
**Tests**: `calls-buy.spec.ts`: creator moves, cancels, marks who came (missing today); refund fails; keyboard only; a reader in another zone than the call, across midnight; a call tomorrow with no way to join.

---

# SS-12 Emails to buyers

| | |
|---|---|
| Phase | 1 (on dev now, by the owner's word of Dec 25; production later) |
| Route | `<site>/selling/emails` · **keep, small change** |
| Files | `SEL/emails/page.tsx`, `write-email.tsx`, `stop-email.tsx`, `actions.ts`, `load.ts`, `COPY.buyerEmails` |
| Roles | Owner, admin (`manageAudience` + `seeSales`). Switch `BUYER_EMAILS` in both Workers |
| Fixes | D34, F20 |

**Title** Emails to buyers · **Line** "Write to the buyers who said yes to your news."
Keep: who gets it, subject, message, **Send me a test** (`testBuyerEmail`), **Send email** → confirm (number of people, 5 minutes to cancel, limits) → `sendBuyerEmail`; list with progress; **Cancel email**, **Stop sending** (`stopBuyerEmail`); limits 1 a day, 4 in 30 days, 500 people.

| Change | Exactly |
|---|---|
| Can't load | `EmptyState error` + **Try again** (today a bare line, `SEL/emails/page.tsx:63-66`) |
| Switched off in one Worker | if the site Worker asks buyers but this Worker is off, the menu item stays hidden; a deploy check compares both (40-infra), nothing on screen |
| Who | counted by `sellerId`, never by site address (M25). Until phase 3 from the newest 1,000 orders ("Only your latest 1,000 orders are counted here", keep); from phase 3 from Buyers, with a second choice "People I picked in Buyers" (`?to=<list id>`) |
| Draft kept | subject and message kept in `sessionStorage` until sent, cleared after |
| `stopped` | "You can write to buyers again once your site can sell." The list stays |
| `closing`, `closed` | redirect to Overview; an email still sending is stopped by the close (SS-21) |

Limits, states and words else: keep. **Tests**: `buyer-emails.spec.ts` + try again + draft kept after a reload.

---

# SS-13 Affiliate programs

| | |
|---|---|
| Phase | 1; invite, let back in, fan's sales: 2 |
| Route | `<site>/selling/affiliates`; one fan `?fan=<id>` (sheet) · **change** |
| Files | `SEL/affiliates/page.tsx`, `owner-affiliates.tsx`, `program-form.tsx`, `fans-table.tsx`, new `fan-sheet.tsx`, `invite.tsx`, `COPY.area.affiliates` |
| Roles | Owner, admin. Switch `OWNER_AFFILIATES`; terms version that covers it (`affiliate-terms.ts`) |
| Fixes | D32, D39, F20 |

**Title** Affiliates · **Line** "Let fans earn a share of the sales they bring. You choose how much, and who may join. Levuche pays them for you, through PayPal."
Keep: programs (up to 3), New program, Change, Pause, Open again, Delete, link to join, your affiliate page, what fans earned (Held, Ready to pay, Paid), fans table with search, filters, Say yes, Pause, Let them earn again, Remove.

| Change | Exactly | Phase |
|---|---|---|
| Terms not agreed | Today's button goes to Home, where there may be nothing (`page.tsx:62-65`). Now the terms are agreed **here**: the same `Sheet` as Home's card (`TermsChange` drawn with `openHere`), **Read and agree**. Admin: "Ask {owner}" | 1 |
| Hold | choices from 30 days; the form says "Refunds and bank disputes can come later than that." | 1 |
| Fan's row opens a sheet | name, code, link, program, joined, status with who changed it and when; earned: held, ready, paid; **their sales**: date, order (link), your buyer paid, their share, state, from `…/commissions?affiliateId=`; 25 a page. No PayPal address anywhere; the sheet says "PayPal added" or "No PayPal address yet" | 2 |
| Invite someone | **Invite someone** (secondary) → "Their email" → **Send the invitation** → `POST …/affiliate-programs/{id}/invitations`. The answer is always "Invitation sent." The join mode "Only people you invite" becomes a normal choice in the form | 2 |
| Let someone back in | on a removed fan: **Let them join again** → "Let {fan} ask again? They can ask to join. What they lost stays lost." C35 `unban`; refused when Levuche banned them | 2 |
| Remove | dialog: "New sales won't count for them." and, when something is unpaid, "They have {amount} that isn't paid yet. Levuche looks at it, and tells you both. It's paid to them if the removal wasn't fair." | 1 |
| Over the money | when a refund took a share back: shown as "−{share}, refunded" | 2 |
| New terms for fans | a fan who hasn't agreed in time is paused by the terms, not by the seller (`pausedFor: 'terms'`, C57): chip Paused, line "Hasn't agreed to the new terms yet. Their link starts again when they do." No **Let them earn again** there | 2 |
| `stopped` | read, Say yes and Remove work; new programs off | 1 |
| `closing`, `closed` | read only: "Your site is closing, so nobody new can join. What fans earned is still paid." | 1 |

**States**: keep the four empty ones; can't load + Try again; more than 1,000 fans: server paging with `status` and `page` (route has both). **Edge**: a fan who is also a team member can't join (BuildBase) · fan's account deleted: "Deleted account", sums stay · two admins say yes at once: second gets "They're already in."
**Tests**: `affiliates.spec.ts`: terms agreed in place; invite; removed fan shows unpaid sum; no PayPal address in the page or the network answer.

---

# SS-14 Payouts, bank account, documents

| | |
|---|---|
| Phase | 1 |
| Routes | `<site>/selling/payouts`, `/bank`, `/documents` · **change** |
| Files | `SEL/payouts/page.tsx`, `bank/page.tsx`, `documents/page.tsx`, `SEL/seller-screens.tsx`, new `SEL/stripe-needs.tsx` |
| Roles | Payouts: owner, admin reads. Bank account, Documents: owner; others "Only the site's owner can see and change the bank account. Ask {ownerName}." Exception: no living owner, then its admins (1.2). BuildBase holds the same rule |
| Fixes | D4, D5 (what Stripe needs), D31, F8, F15, F20, F32 |

**What Stripe needs** (new part on all three and Overview): `SellerStripeFrame component="notification-banner" sections={['management']} quietOnError` for the owner (today only inside BuildBase's `SellerHome`, sdk/src/components/selling/SellerHome.tsx:247). Under it our own line from `seller.requirements`: "Stripe needs {n} more details from you by {date}. After that your site can't take orders." Tone: `draft`, `fix` in the last 3 days or when past (F32). Admin: the line without the frame, "Ask {ownerName}".

| Screen | Parts | Change |
|---|---|---|
| Payouts · "Your balance, and every payout to your bank account." | account line (name, status, Refresh), Stripe's `payouts` frame | last failed payout on top: "Your bank turned down {amount} on {date}. The money is back in your balance." **Check your bank account** (owner), "Ask {owner} to check it." (admin). Line for closing: "Your last payouts go out as usual." Balance below zero: the banner of 0.4, with "Add money in Stripe, or wait for new sales." + **Open Stripe** (owner) |
| Bank account · "Your business details and the bank account your payouts go to." | Stripe's `account-management` | above it: "Changing it sends every owner and admin an email." (S-37). After a close: sections `payouts`, `documents`, `payments` stay open, `management` too while money is due (C3.4) |
| Documents · "Tax forms and statements for your payments account, to download." | Stripe's `documents` | keep |

**States** of a Stripe frame: skeleton of its height; "Stripe is slow to open. **Try again**"; session over: SDK asks for a new one; blocked by an ad blocker: "Something in your browser blocks Stripe. Turn it off for this address, or use your Stripe dashboard." + **Open Stripe** (owner); theme changed while open: frame is mounted again on a `data-lv` change (F8) with `key`, **but not on Bank account** (nor SS-02 step 4, SS-20): there the change waits for the next visit, or a phone going dark at sunset would lose a typed account number; seller ended: "Stripe closed this account." + the same link; refused section (`denied`): the owner line.
**Edge**: two currencies in the balance: Stripe draws both · payouts off, selling on: warn banner of 0.4 · no payout yet: Stripe's words + "Your first payout usually takes longer."
**Tests**: failed payout per role; frame blocked; closed site opens payouts. Live check: real frames, dark, phone.

---

# SS-15 Tax at checkout, shipping, seller details

Phase 1 · `<site>/selling/tax`, `/shipping`, `/details` · **change, small** · `SEL/tax/page.tsx`, `SEL/shipping/*`, `SEL/details/page.tsx`, `SEL/seller-contact.tsx`, `SEL/seller-invoicing.tsx`, `SEL/actions.ts` · Owner, admin (`sell`); others none · Fixes D32, D40, F20.

**Seller details** · "How buyers reach you, and the details on the invoice they download."

| Part | Change |
|---|---|
| Who sells and how to reach you: legal or business name (needed), email, address (needed while something that ships is for sale) | the form of SS-02 step 5, with its hints. **Applies at once** (C50: read from the site row, not from the version), like invoice details beside it (D40). `saveSellerContact` also tells BuildBase (C27, `PUT WS/selling/contact`) and says "Saved. Buyers see it now." A changed email also goes on orders already bought, since the order page reads it live. Removing the email or the name of a site that sells is refused: "Buyers need an email they can write to you at." / "Buyers have to know who sold it." The name and address count for new sales only: each order keeps who sold it on that day (`sellerAtSale`, C54): "Orders already made keep the name they were sold under." |
| A new email | gets a code first (S-39), unless it is the person's own sign-in address. Until then: "We sent a code to {pendingEmail}. Until you confirm it, buyers see {email}." **Enter the code** · **Send it again** · **Keep the old one**. |
| Not read by you? | hint: SS-02 step 5's, and "Replies to order emails go there." |
| Invoice details | keep, with its line "Until you add them, buyers can't download one." |
| What buyers see | read-only line: "Sold by {displayName} ({legalName})." + **Change the shown name** (owner → Bank account; a name that reads like a company's own waits for our yes, `nameReview`, SS-02 step 4) |

**Shipping** · keep BuildBase's `ShippingRatesEditor`, countries line, duties line. Add: each rate's "Arrives in {from} to {to} days" (the longest gives the day a parcel should have come, `arriveBy`; missing: 14 days after sending); "Where returns go" (address, used in phase 3 by SS-17, prefilled there), saved in BuildBase's shipping settings `returns` (`PUT …/selling/shipping`, exists); a rate removed that a live product needs: `ConfirmDialog` "{product} can't be sent anywhere without it, so it stops selling. Remove the rate?" **Remove it** / Keep it (D21).
**Tax at checkout** · keep `SellerTaxChoice`; can't load → error + Try again; add under it, always: "You owe the tax on your sales, not Levuche. Not sure? Ask a tax adviser." and what orders record: "Each order keeps where the buyer is (for something you ship: where it went) and the tax that was added."
**States**: `closing`: details editable (email matters most then), tax and shipping read only · `closed`: email editable, rest read only. **Tests**: contact shows on a live order page without a publish; empty email refused; a new email shows nowhere before its code; `shipped.spec.ts` rate removal asks.

---

# SS-16 Inbox

| | |
|---|---|
| Phase | 3 |
| Route | `<site>/selling/inbox` · **new** |
| Files | new `SEL/inbox/page.tsx`, `SEL/inbox/inbox-list.tsx`, `LIB/inbox.ts` + test, `COPY.inbox` |
| Roles | Owner, admin, shop helper. Editor, viewer: "Only the owner, admins and shop helpers can answer buyers." |
| Calls | `GET WS/requests?box&kind&due&q&after` (C10), `GET WS/threads` (exists), `GET WS/disputes?open=true` (C3), merged on the server by `LIB/inbox.ts` |
| Fixes | D2, D15 |

**Title** Inbox, count read as "{n} waiting for you" · **Line** "What buyers ask you, with what's due first."

```
390                                      1280 (from @2xl, 0.11: list left 280 px, the open one right)
┌──────────────────────────────────┐     ┌──────────────────┬─────────────────────────────┐
│ Waiting for you 3 · Waiting for …│     │ Waiting for you 3│ Ana asks for a refund        │
│ · With others · Bank disputes ·…│     │ ▌Ana Pereira     │ Guitar tabs, 24 Dec, $25.00  │
│ [Search]                         │     │  Refund · tabs   │ …                            │
│ ┌──────────────────────────────┐ │     │  3 days left     │ [Say yes and refund]         │
│ │• Ana Pereira      3 days left│ │     │ • Ben            │ [Ask Ana something] [Turn it │
│ │  Refund · Guitar tabs        │ │     │  Message · call  │  down]                       │
│ │  "The file won't open on…"   │ │     └──────────────────┴─────────────────────────────┘
│ └──────────────────────────────┘ │
└──────────────────────────────────┘
```
The right pane at 1280 is the page `/inbox/<id>` (a nested layout `SEL/inbox/layout.tsx`), so links, Back and scripts-off all work; with less room than `@2xl` the list and the one are separate screens.

- **Filters** in the address `?box=`: Waiting for you (default) · Waiting for the buyer · With others · Bank disputes · Messages · Done (table below). **Search** buyer, email, order number, product. **Sort**: due first; Messages and Done newest first. No column sorting: it's a list, not a table. 25 a page (0.12).

| Filter, `?box=` | Holds |
|---|---|
| Waiting for you, `yours` | `open`; `accepted` with something still to do (`doBy`); an accepted return whose parcel has arrived; `escalated` with a question of ours not answered (`asks`; `can` holds `answer_levuche`); any with `trouble` |
| Waiting for the buyer, `buyer` | `waiting_buyer`; an accepted return not sent yet or on its way |
| With others, `others` | `escalated` without an open question; `on_hold`; `accepted` while the money is being sent (`money: 'sending'`): nothing to do, no trouble |
| Bank disputes, `disputes` · Messages, `messages` | C3's open ones · threads with no request |
| Done, `done` | `declined`, `resolved`, `withdrawn` |

Every state is in exactly one filter: BuildBase's `boxOf(request)` (C10) decides it for the list, its `counts` and the menu's count. A `declined` one that the buyer opens again goes back to Waiting for you.
- **Row** `ListRow` (`unread` dot + "New" in words; `wrap`, `chip`, `quote`, 20 §4.4): buyer · kind (Refund, Return, Cancel, Problem, Bank dispute, Message) · product · first 80 letters of what they wrote · chip from `statusLook('request', statusKey(…), 'seller')` (20 §2.5: open is `draft`, late is `fix`, on hold and with Levuche are `info`).
- A request and its thread are one row; the newest of the two orders it. A thread with no request is a Message.

**States**: words in 50 SS-16 (nothing at all, filter empty, can't load) · threads fail but requests load: part failed · 1,000 and more: pages · `stopped`: banner, all works · `closing`, `closed`: works, orders with open requests keep the close waiting · new one arrives while open: line on top "2 new. **Show them**" (read every 60 s while in front), the list never jumps.
**Why not one Inbox with form answers** (app#866 closed): Answers are from anyone and have no clock; these are from people who paid and have one. "Answers" keeps its place and name.
**Accessibility**: `<ul>`; the pane at 1280 is `<section aria-label="Request from {buyer}">`; opening moves focus to its heading; keys: none special.
**Tests**: `inbox.test.ts` merge and order, every state of C10 lands in one filter; clocks at the edges (UTC against the seller's zone); e2e `requests.spec.ts` with FL-06 to FL-09; helper sees no refund button.

---

# SS-17 One request

| | |
|---|---|
| Phase | 3 |
| Route | `<site>/selling/inbox/<request id>`; the same body is drawn on SS-09 as "Request" · **new** |
| Files | `SEL/inbox/[requestId]/page.tsx`, shared `SEL/orders/[orderId]/request.tsx`, `answer-refund.tsx`, `answer-return.tsx`, `answer-ask.tsx`, `answer-no.tsx` |
| Roles | Answer, ask, turn down: owner, admin, helper (`selling:respond`, C22). Say yes with money (refund, cancel, a return's refund): owner, admin (M44). Helper sees "Only the owner and admins can refund or cancel. {Ask them}" (C10 `team-note`, read by the team only), and may say yes to a return's shipping, a new time or a new file (C10, "Who may") |
| Calls | C10 `reply`, `accept`, `decline`, `answer-levuche`, `team-note`. **Saying yes is one call** (M69): `accept` does the refund, cancel, move, return or file itself and answers `{ request, result }`; there is no second call from us, and "Try again" is the same `accept` again. Buttons are drawn from C10's `can`. Person only |

**Title** "{buyer} asks for {a refund / to send it back / to cancel / help}" · line: product, bought on, for how much, order number (link) · clock chip. Opened by the system: "{buyer}'s refund didn't go through" or "You missed {buyer}'s call"; no words of theirs then.
Drawn by `RequestCard` (its head and buttons), `Timeline`, `MessageThread`, `FileDrop` (0.10). Parts in order: a question from Levuche, when there is one (below) · what they wrote and their files (images as thumbnails, `alt` "Picture from {buyer}, 1 of 3"; files scanned first: "Checking this file…") · timeline of earlier steps and messages · **Your policy then**: one line of the refund rule they agreed to (from `policyAtPurchase`) with a link; asked after the window: "They asked after {window}. You decide. The law where they live may give them more time." (`common.lawMayGiveMore`); when C10 answers `mustRefund: true` (reasons `not_received`, `not_working`, `not_as_described`, `damaged`, `wrong_item`, `seller_no_show` of M38, inside their window): "Your terms say: if something is missing, broken or not what you described, refund it in full when they tell you in time. They told you in time." · the four buttons · then the box to write.

| Button | Dialog | Calls | After |
|---|---|---|---|
| **Say yes and refund** (primary; kinds refund, problem, cancel) | SS-09's refund dialog, preset with what they asked for | `accept {do:'refund', lines \| amount, seenRefunded}`: `lines` is `[{ lineKey, amount }]`, only lines of the request, and those refunded in full close; a smaller `amount` alone is split over them, closes none, and the dialog says "They keep what they bought." An order paid in parts: `amount` only, BuildBase takes each payment | "{amount} is being sent back. We tell {buyer} when it has gone." (M70). If the money didn't go: the request stays accepted, err: "That refund didn't go through: {reason}. {buyer} hasn't been told. **Try again**" or **I paid them another way** (SS-09 part 7) |
| **Say yes to the return** (kind return; for a kind problem about a parcel it reads **Ask for it back first**, and BuildBase makes the return itself, C10) | where to send it (from Shipping), who pays, label file (optional PDF), send it by. Reasons `damaged`, `wrong_item`, `not_as_described`: no choice, "You pay for this return, because it's damaged, wrong or not what you described." (else 422 `SELLER_PAYS_RETURN`); without a label: "Tell {buyer} to send you what it cost, and pay them back." Other reasons: the days and who pays as sold with the line (`lines[].returnPolicy`, C10), whatever Shipping says today; it can only change in their favor | `accept {do:'return', …}` | "Waiting for the parcel." Later **It's back with me** → **Refund {amount}**, by {refundBy}. **What came back is broken or missing** → "Tell {buyer} what you found. They read this, and can write to Levuche at once." **Turn the refund down** (`decline`, allowed once it has arrived) |
| **Say yes and cancel** (kind cancel) | "Cancel {product}?" Money back: (•) All, {amount} ( ) Part [ $ ] ( ) None · "{buyer} reads this before the booking ends." They asked after your limit, so part or nothing is allowed; the preset is the rule it was sold with | `accept {do:'cancel', amount, seenRefunded}`, 0 allowed | B-34 |
| **Offer a new time** (kind cancel on a call, and problem `seller_no_show`) | `SlotPicker`, as SS-09 part 4 | `accept {do:'move', slotStart}` | B-33 |
| **Send the files again** (problem with a file) | "Pick the files, or add new ones" · **Send them** | `accept {do:'redeliver', uploadIds}`: files for this order alone; a new version for everybody is made on the product | "Sent. {buyer} gets an email." (B-21) |
| **Send it again** (problem with something that ships) | the parcel form of SS-09 part 5 · "Check the address first. This makes a second parcel. Your stock doesn't change by itself." | `accept {do:'redeliver', shipment}`: a second parcel for the same lines | "We told {buyer} it's on its way again." |
| **Ask {buyer} something** (secondary) | the box, "The 7 days wait until they answer." For a service: also "Need more days? Ask {buyer}", with the new day in the words | `reply` with `ask: true` | state Waiting for the buyer |
| **Turn it down** (danger) | "Tell {buyer} why" (needed, 10 to 2,000 letters) · "They read this. They can still write to Levuche." · Send, Not yet. Within 14 days and faulty: the terms line again | `decline` | "You said no on {date}." |

**Levuche asks** (S-19; `can` holds `answer_levuche`), drawn by `LevucheAsks` (20 §4.3), a panel of its own on top, apart from the talk with the buyer: "**Levuche asks:** "{note}" Answer by {date}. **{buyer} doesn't see this or your answer.**" · `TextArea` "Your answer to Levuche" (1 to 2,000), files · **Send to Levuche** → `POST WS/requests/{rid}/answer-levuche`, kept with `audience: 'staff'`, for whoever may answer requests. After: "You answered Levuche on {date}." The buyer's box stays under it with its own button, **Send to {buyer}**, `secondary` meanwhile, so the two can't be mixed up.

**States.** Every state of C10; the words are in 50 SS-17, the chip is `statusKey`'s (20 §2.5). Buttons only from `can`.

| `state` (C10) | What the screen says | Buttons |
|---|---|---|
| `open`, by days left | the clock chip: Answer by {date}, {n} days left, Last day | all that fit its kind |
| `open`, late | "{buyer} can write to Levuche now. Answer today to settle it between you." | the same |
| `open` again (asked again, or a take-back undone) | "{buyer} opened this again. Answer by {deadline}." | the same |
| `waiting_buyer` | "Waiting for {buyer} until {date}. The 7 days have stopped." | the yes buttons, Turn it down |
| `accepted`, nothing gone yet | "You said yes on {date}. Do it by {doBy}."; another yes or another amount may be picked | the yes buttons |
| `accepted`, `money: 'sending'` | "{amount} is being sent back. We tell {buyer} when it has gone." | none |
| `accepted`, `trouble: 'refund_failed'` | "That refund didn't go through: {reason}. {buyer} hasn't been told." | **Try again**, **I paid them another way** |
| `accepted`, `trouble: 'not_done'` (the move, label or file was refused) | "That didn't go through: {reason}. {buyer} hasn't been told." | **Try again** |
| `accepted`, a return | "Waiting for the parcel." · "On its way back since {date}." ("{n} of {total} sent back" when fewer came) · "It's back. Refund {buyer} by {refundBy}." | **It's back with me**, **Refund {amount}**, **What came back is broken or missing** |
| `declined` | "You said no on {date}." | a yes stays possible while `can` says so |
| `escalated`, `why: 'buyer'` · `'not_done'` · `'seller_closed'` | "{buyer} wrote to Levuche. You can still answer or refund." · "You said yes, and it wasn't done, so Levuche is looking at it." · on a closed site: the first line | the same as `open` |
| `escalated` with `asks` | the panel **Levuche asks** above; told to refund: "Levuche looked at it: refund {amount} by {date}." | **Send to Levuche** |
| `on_hold` (the money was taken) | "On hold: {buyer}'s bank is looking into it. Don't refund it now." | **See the dispute** only |
| any live, the bank only asks (M68) | "The bank is asking about this payment. Refund now, or explain." | as without it |
| `resolved`: `refunded`, `returned`, `cancelled` | "Refunded {amount} on {date}." | none |
| `resolved`: `moved`, `redelivered`, `sent_again`, `settled` | "Settled on {date}." | none |
| `resolved`: `agreed_buyer`, `agreed_seller` | "Levuche looked at it: “{note}”" | none |
| `resolved`: `return_not_sent` | "{buyer} didn't send it back by {date}, so this ended." | none |
| `resolved`: `no_reply` | "Closed on {date}: {buyer} didn't answer in 14 days. They can open it again until {reopenUntil}." | none |
| `resolved`: `declined` (30 days after a no) | "You said no on {date}." | none |
| `resolved`: `dispute_lost` | "Closed on {date}: the bank gave {buyer} their money back." | none |
| `withdrawn` | "{buyer} took this back. There's nothing to do." | none |
| not found · read only | "We can't find that request on this site." · the helper's line above | |

409 (`REQUEST_STATE_CONFLICT`): "{teammate} answered this a moment ago." and reads again.
**Edge**: answered from the order instead: same rows, both change · request on an order refunded in Stripe: closes itself · buyer asks for more while open: added to the same one · 5 files, 25 MB together (M39) · buyer has no name: "A buyer" · request opened by staff.
**Accessibility**: clock said whole: "Answer by 31 December 2026, 3 days left" · each dialog's first field focused.
**Tests**: e2e per kind and answer; the money refused once, then Try again: one refund; an order paid in parts, one press; two files asked, one line paid back: its file closes and the other opens; an answer to Levuche appears nowhere in the buyer's page, email or data copy; a damaged return can't be made the buyer's cost; an empty parcel is turned down; two people at once; helper can't refund by calling the route; dispute opens mid-answer.

---

# SS-18 Buyers

| | |
|---|---|
| Phase | 3 |
| Route | `<site>/selling/buyers` · **new** |
| Files | `SEL/buyers/page.tsx`, `LIB/buyers.ts` + test, `app/src/app/api/sites/[workspaceId]/buyers/route.ts` (CSV), `COPY.buyers` |
| Roles | Owner, admin; helper without Paid you and CSV |
| Calls | C20 `GET WS/customers`, `/export` (S-55 to the owner and who made it); news yes from `buyer_consents` and `seller_email_stops` by `sellerId`. Filters go as `show=paid\|free\|open\|blocked`, sorting as `-orders`, `-spent`, `name`, `lastOrderAt`. Said yes to news is ours to filter |

**Title** Buyers · **Line** "Everyone who bought from your site."

| Column | Sort | Shows |
|---|---|---|
| Buyer | A to Z | name, link to one buyer; "Deleted buyer" |
| Email | no | with Copy; hidden under 1280 |
| Orders | yes | number, free ones counted apart: "3 + 1 free" |
| Paid you | yes | per currency, refunds taken off |
| Last order | newest first (default) | date |
| News | no | Said yes / No |
| Open | no | "1 request" chip when any |

Search name or email (2 letters, 60 a minute). Filters: All · Bought · Free only · Said yes to news · Has something open · Blocked. Product filter in More filters. 25 a page (0.12), sorted and searched by BuildBase, any case.
**Download CSV** (owner, admin; `secondary`): `ConfirmDialog` first: "Download your buyers list? It holds names and emails. Use it only for their orders, or for news if they said yes. We tell the site's owner." **Download it** / Not now. Audit logged (`export.buyers`).
**Write to these buyers** (ghost, only with filter "Said yes to news"): → SS-12 with the list.
**States**: none: "No buyers yet. They show here as soon as someone buys." · no match · can't load · one buyer · 50,000: same screen · an erased buyer's row stays, no search by old name.
**Edge**: same person bought as a guest with two emails: two rows (one id per email until they join them) · the site's key never equals another site's (no shared id on screen, export or address) · after a handover the list is the new seller's own, empty at first; the old seller keeps theirs (M83). **Tests**: ids differ between two sites; a helper's answer has no sums; export capped note `X-Export-Capped`.

---

# SS-19 One buyer

Phase 3 · `<site>/selling/buyers/<key>` · **new** · `SEL/buyers/[key]/page.tsx` · as SS-18 · C20 `/{key}`, C29 `POST`, `DELETE WS/customers/{key}/block`.

Head: name, email (Copy), country, "Buyer since {date}", "Paid you {amount}", "Refunded {amount}". `PersonLine size="lg"`. **Write to {name}** (primary): opens the thread of their latest order.
Parts: **Orders** (table of SS-08, 10, "See all") · **Requests and messages** (rows of SS-16) · **Bookings to come** · phase 5: memberships, tickets, courses · **News**: "Said yes to your news on {date}.", "Hasn't said yes to news. Write to them only about their orders." or "Stopped your news on {date}."
**Block from buying** (danger, bottom): "Block {name}? They can't buy from your site. Orders they have stay, and you still answer for them." → **Block** / Not now. After: chip Blocked, **Let them buy again**. The buyer only ever sees "Not taking orders right now".
Small decision, as C29: a block stops buying, claiming and plain messages, not asking: a blocked buyer can still open a request on an order they have, because the clock and the terms still run.
**States**: not found, erased ("This buyer deleted their account. Orders stay for your books."), can't load, part failed. **Tests**: block then buy refused with neutral words; request still possible.

---

# SS-20 Answer a bank dispute

| | |
|---|---|
| Phase | 1 (Stripe's list after its proof on dev; the link from the first day) |
| Routes | `<site>/selling/disputes` (all), `<site>/selling/disputes/<order id>` (one) · **new** |
| Files | new `SEL/disputes/page.tsx`, `SEL/disputes/[orderId]/page.tsx`, `SEL/disputes/facts.tsx`, `SEL/disputes/stripe-list.tsx`, `LIB/disputes.ts` + test, `COPY.disputes`; `LIB/stage.ts` |
| Roles | Owner, admin. Helper, editor, viewer: "Only the owner and admins can answer a dispute." Person only |
| Calls | C3: `GET WS/disputes?open=` (all), `GET WS/sales/{saleId}/disputes` (this order's), then `GET WS/disputes/{disputeId}` (`dispute`, `order`, `facts`), `SellerStripeFrame component="disputes-list" sections={['payments']}`; the date is `answerBy`, answered is `answeredAt` |
| Fixes | D5 · Flow FL-11 · Emails S-20, S-21, S-23, S-24. S-22 (sent) and S-25 (let go) are lines on this screen, no email |

**One dispute.** Title: "{buyer}'s bank took back {amount}" (only asking: "{buyer}'s bank is asking about {amount}"). Line (`DeadlineLine`, `soonDays={3}`): "Answer by {date}, {time}, {zone}. {n} days left. The bank decides, not Stripe or Levuche." The time is Stripe's own cut-off, in the reader's zone, always with the zone's name: a seller in India or on the US west coast could miss it by half a day otherwise.

```
390 (from @2xl, 0.11: facts left, "How to answer" right and sticky)
┌────────────────────────────────────────┐
│ ← Bank disputes                        │
│ Ana's bank took back $25.00            │
│ Answer by 2 January 2027, 11:59 pm,    │
│ London time. 8 days left               │
│ The bank's reason                      │
│  The buyer says they didn't get it.    │
│ What helps                             │
│  Tracking, delivery, download times…   │
│ How to answer                          │
│  1 Copy what you need from below       │
│  2 [ Answer in Stripe ]  opens Stripe  │
│     or answer it here ▾ (Stripe's list)│
│ Don't refund this order now: the buyer │
│ would be paid twice.                   │
│ Facts to send                [Copy all]│
│  Receipt        #A1B2 …            ⧉   │
│  Downloaded     25 Dec, 09:12 …    ⧉   │
│  Tracking       CP123…             ⧉   │
│  Policy agreed  Refund, version 3  ⧉   │
│  Messages       2                  ⧉   │
│  [ Download as PDF ]                   │
└────────────────────────────────────────┘
```

| Control | Look | Does |
|---|---|---|
| Answer in Stripe | primary | opens C3's `dashboardUrl` (that very dispute; without it `https://dashboard.stripe.com/disputes`), new tab, "(opens in a new tab)". Owner: works with their own Stripe sign-in. Admin: see the next row |
| Send the facts to {ownerName} | primary for an **admin while `DISPUTES_LIST` is off** (how production starts): nobody but the owner can sign in to Stripe | `mailto:` with the deadline, this page's address and the facts as text; then **Download as PDF**; line "Only the owner can sign in to Stripe." With the flag on, **Answer it here** is the admin's primary |
| Sent it? | appears after **Answer in Stripe** was pressed and the tab comes back | "Sent it? It can take up to an hour to show here. **Check again**" reads the dispute from Stripe now |
| Email me this link | ghost, under 640 px | `mailto:` to oneself with this page's address: files are easier on a computer |
| Answer it here | `<details>`, only when flag `DISPUTES_LIST` is on | mounts Stripe's list; its own buttons send proof, save, or accept. Our words round it: "This part is Stripe's. What you send can't be changed afterwards." Admins can use it, which is why it matters |
| Copy (each), Copy all | `CopyAddress`-style button | plain text; toast "Copied" |
| Download as PDF | secondary | `GET WS/disputes/{disputeId}/facts.pdf` (C3) |
| See the order | ghost | SS-09 |

Reason, and what helps, by Stripe's reason word (the lines of 50 4.13 and SS-20, "What helps"; unknown word → "The bank didn't give a clear reason."). A fact we don't have is left out. A service's facts hold what the buyer asked for and what was delivered (`brief`, `delivered_work`, from Levuche); a refund made before is the first fact.
**We don't build our own form with "Send to the bank" in phase 1** (M10): saving, sending and letting go are Stripe's own buttons; the state lines below are ours.

| State | Words |
|---|---|
| Open | as drawn |
| Bank only asking (`inquiry`, M68) | "The bank is asking a question. No money has moved. Refund it, which usually ends it, or explain the sale." + **Refund the order** → SS-09. "Don't refund this order now" isn't drawn here |
| Answered (Stripe says under review) | "Your answer went to the bank on {date}. It can take 2 to 3 months. We'll email you." |
| Due in 3 days or less | chip `fix`, "{n} days left", "1 day left"; S-21 went |
| The last day | chip `fix`, "Last day"; line "Last day: answer before {time} today, {zone}. {n} hours left." (whole hours, under one "Less than an hour left"); never "0 days" |
| Too late | "The day to answer passed on {date}, so the money stays with the buyer." |
| Won / Lost | "You won. {amount} is back in your balance." / "The bank sided with the buyer. Its decision is final. Their files from this order no longer open." + "Levuche gave back its {ownFee} fee." (M24) and, when a fan brought the sale, "and the {fanShare} set aside for {fan}." The fan's share always comes back to the seller, whatever is decided about the fee (`feeReturn: { own, share }`, C3.5). Each half is left out while it hasn't gone |
| Can't be answered | "This dispute can't be answered. The money stays with the buyer." |
| Facts don't load | part failed; the link and the date stay |
| Stripe's list doesn't open | "Stripe's form didn't open. Use **Answer in Stripe** instead." |
| Closing, closed, stopped | works (C3.4) |

**All disputes** (`/disputes`): table Date · Buyer · Product (link) · Amount · Reason · Answer by · Status; filters Open, Answered, Won, Lost; none: "None. When a buyer's bank takes back a payment, it shows here with the day to answer by."
**Edge**: two disputes on one order (os#3280): both rows, the page shows the one due soonest with a link to the other · one dispute over several orders paid together: a row per order, each with its own share of the amount (M68), "The bank took back {chargeAmount} for {n} orders" · dispute on a payment in parts: names which payment · a dispute on a sale from a removed page or closed site · currency of the bank differs from the order's: the bank's amount with its code.
**Accessibility**: the date is text, not only a chip; copy buttons named with their fact, "Copy, parcel".
**Tests**: `disputes.test.ts` each reason and state; the last day in Asia/Kolkata and America/Los_Angeles; e2e: from Home row to the page, copy, admin's view with the flag off and on, Check again, closed site. **Live check before the flag**: a test dispute on dev with the owner's and an admin's sign-in, answered once in the frame and once in Stripe's dashboard.

---

# SS-21 Close this site

| | |
|---|---|
| Phase | 1 |
| Route | `<site>/close` · **new**; entry: Settings > More (SS-24) and SS-25 |
| Files | new `SITE/close/page.tsx`, `close-form.tsx`, `SITE/close/actions.ts` (`closeSite`, `undoClose`), `LIB/closing.ts` + test, `COPY.closing`; change `SITE/delete-site.tsx` (never-sold sites only), `SITE/actions.ts` (`deleteSite` refuses when `first_order_at` is set), `app/src/lib/shell-places.ts` (part of Settings) |
| Roles | Owner only. Others: "Only the site's owner can close it." Person only; typing the address is the second step, no fresh sign-in is asked |
| Calls | C2 `GET WS/selling/open-items?for=close`, `POST WS/selling/wind-down`, `/undo`, through C43's `closeSite`, `undoClose` |
| Fixes | D1 (seller side) · Flow FL-17 · Emails S-40 to S-43, B-50, B-34 for canceled calls, F-15 to fans |
| Needs first | Sign-in at the seller's address on in production (M59), so buyers of a closed site still get in |

**Title** Close {site} · one column, `max-w-app-form`.

**On top, before anything else** (M63), `Banner info`: "**Only want to stop selling? Keep your pages.** Take your products off your pages and publish. Your pages and links stay, and buyers keep what they bought." Under it what that means here, read from the live version: a line per section that sells, "{page}: {product}", each a link to `<site>/edit?page=<id>&block=<id>`, then "{n} products sell by their own link only." **Take them off sale** (Products, filter Link only). Button **Open the editor** (secondary). Nothing sells on the pages: the banner says "Nothing is on sale on your pages now. You don't have to close."

1. **What happens** (words: 50 SS-21, "What happens", "When it's final", "Your page's price"; this is their order): "**All your pages come down now**, the ones that sell nothing too. Visitors read that {site} takes no new orders." · "You can undo this until {undoUntil}." (30 days) · "It closes for good once nothing is open, and not before {finalOn}. After that it can't sell again without our team's help." · "Your buyers keep their orders, invoices and files." · "Fans are still paid what they earned, however little it is." · "Your address stays yours: nobody else gets {siteAddress}." · "You can still see your orders, send, deliver, refund and answer." · "Closing doesn't refund what you paid for your site."
   (The address is never free for others: old links and bookmarks lead to it, M31, 31-data 4.2.)
2. **Still open** (live from open-items, `OpenItemsList as="actions"`): a row per count above 0, each a link in a new tab: {n} orders to send · {n} services to deliver · {n} calls to come · {n} requests (3) · {n} bank disputes · {n} payments still to charge · {n} memberships (5) · {n} refunds that didn't go through → that order · {n} parcels that came back → that order · "A payout your bank turned down" → Bank account · "Your Stripe balance is below zero" → Payouts. Then, apart, under "**Nothing for you to do**" and without a link: {amount} still to reach your bank · {amount} fans are owed · {n} parcels on their way (each at most until 60 days after it should have come) · {n} disputes with the bank. The first group is work; the second only takes time. A line refunded in full, and a part that lapsed unpaid, are in neither (31-data 4.5). None: "Nothing is open. It closes for good on {finalOn}." {finalOn} is C2's `closesAfter`: 180 days after the last payment or 30 days after the press, whichever is later (M8); 30 days after the press when nothing was ever paid. Never "closes today" or "right away" (M32).
3. **Choices**, only when they apply: calls to come: `Radio` "They still go ahead" (default) / "Cancel them and refund" with "{n} buyers get {total} back." · memberships: "End them when their paid time ends" (default) / "End them now, and refund the time that's left: {total}" (C2 makes the refunds; nobody has to do them by hand).
4. **Tell your buyers**: "We email {n} buyers tomorrow that you're closing." **See the email** (`Sheet`, B-50 with the site's name) · optional line of theirs, 300 letters (C43 `note`). Sent 24 hours after the press; undone before then, no buyer hears of it. Who: buyers of the last 12 months and anyone with something open.
5. **Your bank account**: "Keep your Stripe account open until {finalOn}. Refunds and bank disputes can still come, and they need it." Left out when nothing was ever paid.
6. **Take your buyers with you**: Download orders CSV; Download files you delivered (list).
7. "Type {handle} to confirm" (`TextField`, compared without case or spaces) · **Close this site** (`danger-fill`) · **Not now**.

**The press**: `closeSite` (C43) → C2 `wind-down` with `confirmSellerId` filled by the server; then `sites.closing_at` and offline in one write (a site we paused stays `paused`, 0.1); then S-40. What the close owes (calls canceled, unused membership time) is written down first and paid by the hourly pass until each one has gone (`windDown.refunds[]`, C2); one that fails is a row of "Still open". From this moment the site's pages answer 410 with the closed page (M30); `/order…`, `/access`, `/account` and policies keep answering 200. Working: "Closing…". Success: SS-22 with `role="status"` "{site} takes no new orders." Failure: "That didn't go through. Your site is as it was. **Try again**" (BuildBase refused), or, when BuildBase said yes and our part failed: the hourly catch-up (C51, :25) finishes it and the screen says "{site} is closing" already, since BuildBase is the truth.

**States**: loading open-items: skeleton rows, button off · can't load them: "We can't check what's open right now, so you can't close it yet. Nothing changed. **Try again**" · already closing: redirect to Overview · Stripe ended the account (rejected, disconnected): closing works all the same; what buyers are still owed is paid another way and said on each order (SS-09, **I paid them another way**), and the list says "Stripe closed your account, so pay {n} buyers another way and say so on their orders." · only free things were ever given: "People got something from this site, so it can be closed but not deleted." · never sold: redirect to Settings > Delete · someone sells during the press: a checkout open now is ended by BuildBase; a payment that lands anyway is an open order · wrong name typed: "Type {handle}, exactly as shown." · agent: refused · own domain: "Your domain keeps showing the closed site until its year ends on {date}." · the site's own price was refunded: closing still works.
**Undo** (30 days): **Undo closing** on SS-22 → `ConfirmDialog`: "Open {site} again? It sells again once you put it back online." and "{n} buyers were told it's closing. They get no email that it's back." (inside the first 24 hours: "No buyer has been told yet.") **Open it again** / Keep closing → C43 `undoClose`: C2 undo, `closing_at` cleared, items archived by the close put back in the state they had (`archivedFrom`; one that can't is named: "{title} is a draft again."), S-43; then Home opens, where **Put it back online** is the one primary button: "{site} is open again. Your site is offline until you put it back online." It isn't Publish: that would also send out whatever is in the draft. A site we had paused stays paused. The close is still being worked on: "Give it a minute, then try again." (`why: 'busy'`). Canceled calls and refunds don't come back: said in the dialog when there were any: "The calls you canceled stay canceled."
**Tests**: `closing.test.ts` rows and dates; e2e new `close-site.spec.ts`: the banner names each selling section and closing isn't needed to stop; the first line says that all pages come down; with an order to send, ten calls canceled on an empty balance leave ten rows open, only free claims, a seller Stripe rejected, with nothing, undo, buyer's download from `levuche.page/order` before and after, a stranger's tries as admin and editor, BuildBase down in the middle.

---

# SS-22 A closing or closed site in the dashboard

Phase 1 · `<site>/selling` and `<site>` while `closing` or `closed` · **new drawing of two screens** · new `SITE/closing-panel.tsx`, change `SITE/page.tsx`, `SEL/page.tsx`, `SITE/deleted-site.tsx` (never-sold only), `MAIN/page.tsx` (cards, chips Closing `info`, Closed `plain`), `CMP/app-shell/shell-site.tsx` · Owner, admin (all), helper (rows H), editor and viewer: the site's draft, read only, with "This site is closing".

| Part | Closing | Closed |
|---|---|---|
| Title line | Something open: **{site} is closing.** "It takes no new orders. Finish these and it can close:" Nothing open, before `closesAfter` (M8): **{site} is closing.** "It takes no new orders. Nothing is open. It closes for good on {finalOn}." | **{site} is closed.** "Your buyers keep what they paid for. You can still see your orders, refund and answer." |
| List | `OpenItemsList as="actions"`: open-items rows with counts, each to its screen; done ones ticked; "Nothing for you to do" apart, as on SS-21 | "Nothing is open." New ones can appear (a late dispute): row + S email |
| Dates | the day in the title line (`closesAfter`: the later of 180 days after the last payment and 30 days after the press, and not while something is open) · beside the button: until {undoUntil} (`reversibleUntil`) · after it: "Want it back? Write to us at levuche.com/contact." | "Closed since {date}" (`closedAt`) |
| Buttons | **Undo closing** (secondary, owner, until the 30 days end). Not when we closed it (`close_reason: 'platform'`): no button, no {undoUntil}; the title line is "We're closing {site}." with {reasonText}, and "Think it's wrong? Write to us at levuche.com/contact." | none. "Want to sell here again? Write to us at levuche.com/contact." (M92) |
| Money | "Your last payouts go out as usual." → Payouts · "Keep your Stripe account open until {finalOn}. Refunds and bank disputes can still come, and they need it." | "Keep your Stripe account open if you can. A bank dispute or refund can still come, though that's rare now." |
| Downloads | Orders CSV, delivered files, policies as they were | the same, as long as Levuche runs |

The main menu keeps Home, Selling, Settings (name, own domain, team, payment); Page opens read only; Stats stays; Publish goes. Visitors' screen is SB-11.
**States**: can't check what's open: "We can't check what's left right now. **Try again**", never "nothing is open" · closed by us or because the owner's account ended (`close_reason`): the reason in words and who may act: "The owner's account was deleted on {date}. Admins can finish the orders." · still open: S-41 every 7 days for 30 days, then every 30; L-04 to us once it's open for 30 days (C43, K-25) · its owner is gone: S-44 to the admins, and S-41 goes to them from then on; they get Payouts, Documents and Bank account (1.2) · owner tries Publish or Put on sale by an old tab: "This site is closing." **Tests**: with SS-21; an admin finishes an order on a closed site; menu per 1.3.

---

# SS-23 Emails you get

| | |
|---|---|
| Phase | 1 |
| Route | `<site>/selling/emails-you-get` · **new** |
| Files | `SEL/emails-you-get/page.tsx`, `notices-form.tsx`, `LIB/notices.ts` + test, `COPY.notices` |
| Roles | Each owner and admin (and helper in 3) sets **their own** |
| Calls | C6 `GET/PUT WS/selling/notifications` `{events: {<id>: 'each' \| 'daily' \| 'off'}}`, `locked[]`. Ids of the rows that can be changed: `selling:sale`, `selling:free_claim`, `selling:refund`, `selling:payout_paid`, `selling:message`, `selling:fan_joined` |

**Title** Emails you get · **Line** "Sent to {email}, for {siteName}. Each person on the team chooses their own."

| Row (`Switch`, or `SelectField` where "daily" is possible) | Starts | Can be off | Message |
|---|---|---|---|
| New sales | each, one sum an hour when busy | each · once a day · off | S-01, S-01b |
| Free downloads and free calls | off | once a day, at 07:00 UTC, shown as that hour in the reader's zone · off | S-01c |
| Things to do: send, deliver, a new or changed booking | on | no | S-02, S-02b, S-03 to S-03d, S-04 to S-04e |
| Refunds sent by others | on | yes (S-36, a refund by Levuche, always) | S-07, S-36 |
| A refund that failed | on | no | S-08 |
| Bank disputes | on | no | S-20, S-21, S-23, S-24 |
| Payout failed, details needed, your site or a product can't sell, bank account changed | on | no | S-31 to S-35, S-37, S-38 |
| Payout sent | off | yes | S-30 |
| Buyers' requests and returns (3) | on | no | S-10 to S-13, S-16a, S-16b, S-18, S-19 |
| New messages (3) | on | yes | S-15 |
| A fan wants to join / joined (2) | on / on | first no, second yes | S-50, S-51 |
| Closing your site, the Seller terms, who set up selling left | on | no | S-40 to S-44, S-60 to S-62 |

Locked rows show a tick and "Always on: money or a deadline depends on it." Switch saves at once (`role="status"` "Saved"); failure puts it back: "That didn't save. **Try again**".
**Send me an example** (ghost) per row group: not built (small decision).
**States**: can't load; person with no email (guest creator): "Add your email first"; email wrong: link to Account; helper: only their rows. **Tests**: owner's choice doesn't touch the admin's; a locked one is refused by the server.

---

# SS-24 Settings that touch selling

Phase 1 · `<site>/settings` · **change** · `SITE/settings/page.tsx:671-712`, `SITE/policies/policy-cards.tsx`, `SITE/domain/page.tsx`, `SITE/change-handle.tsx`, `CMP/buildbase-provider.tsx:57-66` · roles as today.

| Part | Change |
|---|---|
| **Take your site offline** | the words by stage. Always: "Visitors read that it isn't available until you put it back. Nothing is deleted." Sold, with it: "It takes no new orders. People who bought still open their orders. You still have to send, deliver and answer." and what's open, each a link. Button **Take it offline**. Not a way to stop for good: "Stopping for good? {Close this site}". **Put it back online** puts the last published version up again |
| **Close this site** (replaces Delete once it sold) | "People got something from this site, so it can be closed but not deleted. They keep what they got. All your pages come down." Above the button (M63): "Only want to stop selling? Take your products off your pages and publish. Your pages stay. **Open the editor**". **Close this site…** → SS-21. Owner only; others `Allowed` line |
| Until closing is switched on in production (`CLOSING` off; Release 1, M94) | A site that sold has neither Delete nor Close, for an agent neither: "People got something from this site, so it can't be deleted. Want to stop? Take your products off your pages, or write to us at levuche.com/contact." Staff take it off sale by hand. Deleting the owner's account answers the same (SS-25) |
| **Delete this site** (never sold) | as now. Between opening and pressing, a first order can arrive: `deleteSite` first has BuildBase end open checkouts (`stop-unsold`, C1; no answer: nothing is deleted, "We can't check that right now. **Try again**"), and refuses after an order: "Someone just bought from it, so it can't be deleted. You can close it." (before `CLOSING` is on, the row above in place of the last sentence). The products stay as they are, so bringing the site back within 30 days brings them back too |
| Policies | removing or unpublishing one a live product needs: `ConfirmDialog` "Your site sells, so it needs your {policy}. Without it buyers can't pay." **Remove it anyway** / Keep it. Each says "Buyers of earlier orders keep the policy they agreed to." Under the editor: "Your full name and address in it become part of what buyers keep." |
| Address, own domain | on change: "Your old address keeps working for links and orders." when true for that change (40-infra); an own domain that ends: orders keep opening, because the order page, sign-in and Your purchases always stand on the levuche.page address, in the site's look (M65). Said when a domain is added: "Your pages move to it. Buyers' order pages stay on {handle}.levuche.page, so their links always work." |
| Payment | several-pages add-on or site refunded: "Your page's payment went back, so the site is offline. Your orders stay. {See your orders}" |
| Pages (editor's strip, FL-30) | removing a page that sells: "{n} products are only on this page. They leave your site when you publish. Buyers who have them keep them." Phase 5, content for members: refused, "{n} members use this page. Move it first." |
| BuildBase's settings window | `settings.sections` add `selling: false`, `'my-selling': false` (D18), so there is one Selling area |

**Tests**: `sites.spec.ts` delete refused once sold; settings window has no Selling; policy removal asks.

---

# SS-25 Delete an account that sells

Phase 1 · the account window > Security > Delete account (BuildBase's `DeleteAccountSection`, sdk/src/providers/workspace/ui/DeleteAccountSection.tsx) · **change in the SDK and BuildBase**, words by us · anyone signed in · C1 (`closeSelling`), C19 (`GET ME/deletion` with `sellingWorkspaces`) · Fixes D1 · FL-18.

**Release 1:** only a refusal. The owner of a site that sold presses Delete account and reads BuildBase's own sentence: "People bought something from "{site}", so your account can't be deleted yet. Write to the team behind this app." (C1, "Before closing exists"; no change in the SDK). Our team helps by hand. Everything below comes with closing.

Pressing **Delete account** first reads what's in the way and shows, in this order:

| What they have | Words | Way on |
|---|---|---|
| Sites that sold, with something open that a buyer waits for | "You own {n} sites with orders. Finish these first, so buyers get what they paid for." `OpenItemsList as="actions"`, per site: orders to send or deliver, calls to come, requests, disputes to answer, refunds that failed, a payout the bank turned down, a Stripe balance below zero (**See your payouts**). Server: 409 `open_selling_items` with `blocking` | each row's own button · **Close {site}** → SS-21, so nothing new comes in |
| The same sites, what only takes time | "Nothing for you to do: {amount} still to reach your bank, {amount} fans are owed, {n} parcels on their way, {n} disputes with the bank. These don't stop you." Never counted as open here: an owner doesn't wait half a year for a fan's PayPal address (C1) | none |
| Sites that sold, nothing that blocks | "On {day} we close {site} for you: all its pages come down, and buyers keep what they paid for. Refunds and disputes can still come until {date}." then, with admins, "{names} can answer them.", without "Nobody can answer them, and disputes are lost." Server, without the tick: 409 `owns_selling_workspaces` | **Hand it to someone** (4, built when asked for) · tick "I understand" sends `closeSelling: true` |
| The same | `TextField` **"Email buyers can write to until {date}"**, needed, filled with the contact email; another one needs its code (S-39). Kept in `sites.legal` and on the order pages before the deletion is planned | |
| Other people on the team | "{names} stay and can finish the orders." They're no obstacle (C1). Your own paid plan for the site is one: "Cancel {plan} first." | Settings > Payment |
| Sites never sold | "{n} sites will be deleted." | |
| On someone else's team as the person who set up selling | "What {site} has on sale stays on sale, but nobody can change it until its owner agrees to the Seller terms again." | tick |
| Earnings not paid (fan, M89) | ready: "{amount} is paid out before your account goes, also when it's less than {minimum}." (no PayPal address: "Give a PayPal email first."; PayPal can't deliver it, by C19's `why` `problem`, `country`, `tax_form`: "PayPal can't pay you the {amount} that's ready. Check how you're paid, or give it up." with the same Give up) · held: "{amount} is held until {date}." `Radio`: Wait for it, and delete after that / Give up {amount} | buyer site `/earnings` |
| Purchases | "You lose the files you bought. **Download everything first**" (M23) | buyer site |

Then as today: type DELETE (sdk/src/providers/workspace/ui/DeleteAccountSection.tsx:81; the one confirm word, here and in FL-18), 7 days to change your mind. **At the press nothing closes**; during the 7 days the sites stay as they are, and **Keep my account** costs nothing. On the day the checks run again. Something came in that a buyer waits for: "Your account isn't deleted yet: {n} orders came in. It goes as soon as they're done." with the list; it looks again every hour. Nothing in the way: C1 runs; a site that ever sold is never erased, it is or goes to `closing` with reason `owner_deleted`, its admins keep access and get S-44, and if there are none L-04 tells us. "Delete only my purchases" isn't offered (M48): deletion is of the whole account.
**States**: can't check: "We can't check what's open, so you can't delete right now. **Try again**" · recent sign-in needed (exists) · a console delete by us skips the list with a reason (SS-29).
**Tests**: SDK unit per row; e2e: owner of a selling site is refused with the link; $3 in the balance and a fan without an address stop nobody; an owner with one admin goes, and the admin refunds an order afterwards; Keep my account on day 2: the site still sells; a dispute on day 5: day 7 waits and says why; the email left behind stands on the order page; after close and the day, a buyer still downloads.

---

# SS-26 Hand a site over

| | |
|---|---|
| Phase | 4, when the first person needs it (M92) |
| Routes | owner: `<site>/settings?open=team#hand-over` → `<site>/hand-over` · new owner: `/handover/<offer id>` · **new** |
| Files | `SITE/hand-over/page.tsx`, `actions.ts`, `MAIN/handover/[offerId]/page.tsx`, `LIB/handover.ts` + test, `COPY.handover` |
| Roles | Owner offers and takes back; the named person answers. Person only, recent sign-in |
| Calls | C18: `GET WS/ownership`, `POST`, `DELETE WS/ownership/offer`, `GET ME/ownership-offers`, `/{id}/accept`, `/{id}/decline` · FL-22 · app#578 |

**Owner's screen.** Title "Hand {siteName} to someone else". Fields: who (`SelectField` of teammates, or "Someone else" + "Their email") · "And you?" **Stay as an admin** / Leave the team · "Type {handle} to confirm". Said before the press, four lines (50 SS-26, "What happens"): they own the site, its address, its pages and its team, and get your products as drafts · "Your Stripe account stays yours. The site takes no new orders until they set up their own payments." · orders from before stay yours, with their money, until {finalOn} · buyers' yes to news doesn't go with it (M25). When it's the same business with a new sign-in: `Checkbox` "Same business, same Stripe account" (only when `keepSeller` is allowed).
Can't yet (C18's `problems[]`, each with a link): `dispute_open` · `payout_failing` · `refund_pending` · `closing` · `offer_open` · `plan_paid_by_owner` · `not_a_person`.
Button **Offer it to them** / Not now (S-70 to them, S-73 to the owner). After: "{email} has until {date} to say yes." (7 days, K-33) **Take the offer back** (S-72b).
**New owner's screen**: "{owner} offers you {siteName}.", what they get, what they take on ("You sell everything from then on."), the Seller terms to agree to, their steps (Stripe, contact, bank), **Say yes** / Say no, then "Become the owner of {siteName}? You answer for it from now on." **Become the owner** / Not yet. Signed in with another email: "This offer is for {emailMasked}." Expired ("This offer ended on {date}. Ask {owner} for a new one."), taken back, already answered: said, with a way home.
**After**: owner of record changes at once; selling is off until SS-02 steps 1 and 3 to 5 are done by the new owner; the old seller winds down (C2, reason `handover`), reached by `?sellerId=` (C18); each old order shows "Sold by {old seller}". Emails: S-71a to the old owner, S-74 to the new one, S-71b to the team, B-50 with its handover words to buyers with something open, F-15 to fans. Declined or run out: S-72a to the owner.
**Order page for old orders**: `Banner info` "Sold by {seller} before {date}. They answer for it." The new owner doesn't see orders, buyers, answers or tips from before, in no list, count or To do (M83: every read goes by seller; `sites.seller_ref` is empty from Accept until the new seller exists, and `site_sellers` keeps who sold when; C18); the old owner reaches them by seller id under "Your sales on {site}" (FL-22).
**States**: loading, can't check, offer refused, two offers (one at a time), old owner's account deleted later. **Tests**: every `problem`; old order's refund by new owner refused; buyer's emails name the right seller.

---

# SS-27 Team and the shop helper

Phase 3 · `<site>/settings?open=team`, BuildBase's Members screen, `<site>` leave · **change** · `SITE/settings/page.tsx:573-606`, `SITE/leave-page.tsx`, `app/src/lib/permissions.ts` (`TEAM_ROLES`, `ROLE_SCOPE`, `ROLE_LETS_YOU`), `docs/ROLES.md`; new role `shop_helper` in both BuildBase environments with the new permissions `workspace:selling:orders` and `workspace:selling:respond` (C22 step 2) · app#442.

| Role in the invite form | Line under it |
|---|---|
| Admin | Everything, but not deleting the site or its bank account |
| Shop helper (new) | Sees orders, sends them, answers buyers, and can say yes to a return's shipping. Can't see totals, refund, or change what's on sale |
| Editor | Changes and publishes your pages. No orders or buyers |
| Viewer | Looks, changes nothing |

`selling:orders` lets them read sales without money fields, bookings, shipments, requests, threads, the list of bank disputes, customers without sums. `selling:respond` lets them move a booking, mark who came, send parcels (a label that costs money: owner, admin), start and deliver service work, put a parcel right (C52), reply, ask, answer Levuche, decline, say yes to a return's shipping, a new time or a new file, send the receipt or a new link, say it's late. Together they refuse refund, cancel with refund, charge, exports, stats, payouts, blocklist. BuildBase answers 403 for each; every screen above says what the helper sees.
Their dashboard: menu Home (To do only), Selling (1.2), Account. Opening the editor: "Only editors and admins can change the site."
**Leave this site** and removing someone: when they set up selling (`selling_holder`): "{name} set up selling. What's on sale stays on sale. Until the owner agrees to the Seller terms again, nobody can change what you sell." (S-62; the stage doesn't change, 0.1). Today it speaks only of access (`SITE/leave-page.tsx:80`).
Phase 0 part of this screen: `allowed()` in `permissions.ts` answers no to `seeSales` and `sell` for everyone but owner and admin, and BuildBase holds the same rule (C22 step 1).
**Tests**: `roles.spec.ts` new column; each refused call made directly; helper demoted while a dialog is open.

---

# SS-28 The dashboard for someone with no site

Phase 2 · `/` (`MAIN/page.tsx:86-104`, `CMP/invitations-waiting.tsx` `NoPagesYet`) · **change** · anyone signed in with no site · Fixes D7 (this side).

Today a person with no site is sent straight to `/new`, also when they only came for something they bought.
Rule: with no site and no invitation, ask BuildBase once (1 s at most) whether this person has orders or shares pages (`GET ME/orders?status=held&limit=1`, C8, with `GET ME/affiliates`). No → `/new` as today, so a new creator has no extra step. Yes, or no answer in time → this screen:

"**This is where people make their sites.**" · card 1 "Looking for something you bought?" **See your purchases** (primary, buyer site `/purchases`) · card 2, only for a fan: "Pages you share" **See your earnings** (`/earnings`) · card 3 "Want a site of your own?" **Make a site** (secondary, `/new`).
Side by side from 640, stacked under it. Invitations first, as today. The dashboard's `/affiliates` keeps Levuche's own program; its "Pages you share" list becomes one line with a link to the buyer site.
**States**: buyer site off (`BUYER_SITE` of the app Worker not "on", 40-infra 1.8): card 1 says "Open the link in your receipt." · guest creator with no email: "Add your email first" with **Save my page** · someone whose only site is closed: that site's card, not this screen. **Tests**: new creator from levuche.com lands on `/new`; a buyer sees the screen; slow BuildBase.

---

# SS-29 Staff: one order, a request that reached us

| | |
|---|---|
| Phase | 1: find and see one order, receipt again, new link, sites that can't close, close for good and undo, pause and resume, sellers to look at. 3: requests that reached us, hiding a message, email fixes. Switch `STAFF_ORDERS` (C48) |
| Routes | `/staff/orders`, `/staff/orders/<order id>`, `/staff/closing`, `/staff/sellers`, `/staff/requests`, `/staff/requests/<id>` · **new** |
| Files | `MAIN/staff/orders/page.tsx`, `orders/[orderId]/page.tsx`, `closing/page.tsx`, `sellers/page.tsx`, `requests/…`, `staff/actions.ts`, `app/src/lib/staff-orders.ts` + test, `STAFF_SELLING_WORDS`; staff menu |
| Roles | Levuche team (`requireStaff`); "Not found" for all others. Reads by the org key on the server. Every power here sits behind BuildBase's own grant `marketplace_staff`, which only the dashboard app's key holds, never the public sites Worker's (M74, C39). No agent |
| Calls | C48's actions over C39 `POST SRV/orders/find` (a POST, so no address stands in a URL), `GET SRV/orders/mismatches`, C28 `POST SRV/orders/{id}/staff-view`, C24 `GET SRV/sellers?windDown=closing`, `/pause`, `/resume`, C2 `POST SRV/sellers/{id}/wind-down`, `/undo`, C13 (receipt), C10 `GET SRV/requests`, `/{rid}/note`, `/{rid}/ask-buyer`, `/{rid}/decide`, `SRV/messages/{id}/hide`, `/unhide`, C12 `POST SRV/orders/{id}/link/replace` |

**Find** (`/staff/orders`). People who write to us know a site and the 8 characters on their receipt, or only their email.

| Field | |
|---|---|
| Site's address | needed, unless the receipt's link or a whole order id is given. Closed and own-domain addresses count. "We don't know that address." |
| One of: Order number (8 characters) · The receipt's link (its token is cut off in the browser and never kept) · The buyer's whole email, exactly | "Fill in one of these." No search by name, no part of an email, nothing over several sellers |
| Why are you looking? | needed first, as below |

**Find** → C39 `find`, its own log row `staff.searched_orders` before the answer. The result holds date, product and order number only, newest first, 20 at most, each a link to the order; "Nothing found on {site}." The reason goes along, so it isn't asked twice. "Write to Levuche" from an order (buyer's or seller's side) carries the whole id in the form, so support can paste it.

Before anything of an order shows: "Why are you looking?" (needed; Buyer wrote · Seller wrote · Bank dispute · Test · Other + words; "This is written down: who, when, why."), written first in BuildBase's `marketplace_events` as `staff.viewed_order` (who, order, reason, when; C28, M43); no write, no look: "This can't be written down right now, so nothing is shown." **Try again**. Good for 30 minutes on that order, then "Say again why you're looking."
**One order** (phase 1, read only): facts of SS-09 parts 2, 5, 9, 10, seller, site, stage; buyer's email as {emailMasked} with **Show** (logged again); money lines; "What the buyer sees" as `OrderView`. No files, no answers' text, no messages unless a request says so. Banners: "The paid amount doesn't match this order. Nothing was given out." (`order.payment_mismatch`, C7, L-05) · "The card network warned about this payment."

**Every action**, what it asks, and where it stands (C48's names). Each asks a reason, is written down with who pressed it, and can't be pressed by an agent:

| Action | Screen | Asks | Does | Phase |
|---|---|---|---|---|
| **Open in BuildBase** | order | | a refund is made in the console only (master section 4) | 1 |
| **Copy facts** | order | | plain text | 1 |
| **Show** the email, `showBuyerEmail` | order | | logged again | 1 |
| **Send the receipt again**, `resendReceipt` | order | "Same address, {emailMasked}. It isn't changed." | C13 | 1 |
| **Make a new order link**, `newOrderLink` | order | "The old link stops at once. The buyer gets the new one by email." | C12, B-55 | 1 |
| **Correct the buyer's email**, `correctBuyerEmail` | order | new address twice, "How do we know it's theirs?", and a box "Skip the 72 hours" that needs its own reason · **Move it** | C13, for the cases it leaves to staff (M60) | 3 |
| **Pause selling**, `pauseSelling` | order, sellers, request | why, and what they should do: both read by the seller | C24, S-35 | 1 |
| **Let them sell again**, `resumeSelling` | order, sellers | "Buyers can pay on {site} again." | C24, S-34 | 1 |
| **Close for good**, `closeForGood` | closing, sellers | "Type {handle} to confirm"; calls to come: They still go ahead / Cancel them and refund | C2, reason `platform`; S-40 in its form `byLevuche`, B-50 the same. The owner can't undo it (409 `not_yours`) | 1 |
| **Allow a new seller**, `allowNewSeller` | closing, sellers | why: Moved country / New business / Came back after closing, and the words we got from them | the old seller winds down and keeps its orders; the owner may go through Start selling again (SS-02, "A new seller on the same site"). Reasons `moved_country`, `new_business`, `came_back` (C18) | when first needed (M92) |
| **Undo the close**, `undoClose` | closing, sellers | "Works for a close we made, and for an owner's within 30 days." | C2 `/undo` | 1 |
| **Say yes to the name**, **Ask for another name**, `allowSellerName`, `refuseSellerName` | sellers | the second: a line to the seller | the shown name goes live, or stays the site's address | 1 |
| **We asked them**, **They answered**, `markSellerAsked`, `markSellerCertified` | sellers | a note | C61's `inform` | built when asked for (M96), at the latest once goods sell |
| **Raise the checkout limit**, `checkoutRoom` | sellers | checkouts an hour, a day, and until when | C38 `checkout-room` | 1 |
| **Take the policy text away**, `removePolicyText` | order | "Buyers then read that the text was removed. This can't be undone." | C45, M81; SB-13 says so | 1 |
| **Ask the seller**, `askSellerAgain` | request | the question, answer by a day | `/note` with `tellSeller`, S-19 | 3 |
| **Ask the buyer**, `askBuyer` | request | the question | `/ask-buyer` | 3 |
| **Decide**, `decideRequest` | request | outcome + words to both | `/decide`, B-15 and S-19 | 3 |
| **Hide this message**, **Show it again**, `hideMessage`, `showMessage` | request's thread | "The other side reads: Hidden by Levuche." | C10 | 3 |

There is no "forget this buyer": a guest signs in once and deletes their account themselves (SB-36).
**Sites that can't close** (`/staff/closing`): list of `closing` sites with something open for 30 days, sellers whose owner is gone, sellers without a site: site, what's open, since when, last email, closed by whom; **Close for good**, **Undo the close**.
**Sellers to look at** (`/staff/sellers`): shown names waiting for our yes · paused by us, with the reason and since when · orders whose paid amount doesn't match · built when asked for (M96): sellers of goods near the large-seller numbers (C61, L-08: from 150 sales and $4,000 in 12 months): sales, sum, what was asked, state.
**Requests that reached us** (3, `/staff/requests`): oldest first, with days waiting; over 3 days `fix` and L-01 goes again, because a request here has no other clock and holds a closing site open. One request: why it's here ({buyer} wrote / the seller said yes and did nothing / the seller has closed), buyer's and seller's words, the seller's answers to us apart ("Only we and the seller see this."), clock, policy, facts, then the buttons of the table.
**Decide**, "The buyer is right" can't be sent on words alone: it needs a settled refund, a file sent or a new time tied to this request. Until then the button is off and the line says "Refund it in BuildBase first, with this request's number, or ask the seller." (409 `REQUEST_REFUSED`, `nothing_done`). After a refund in the console the request is already settled; Decide then only adds the words and B-15. "The seller is right" and "They settled it" need only words.
**States**: wrong number, order of another app in the org (never shown), BuildBase down, look expired, a sites Worker's key refused by the server. **Tests**: no reason, no data; 8 characters with the site find the order, without it nothing; an email finds only that site's orders; each action writes its row; the public Worker's key gets 403 on every one; "The buyer is right" refused before any money moved; a non-staff person; the log row exists even when the read fails; an owner whose site we closed reads our reason and has no Undo; email hidden in the page's HTML until Show.

---

# 3. Which problem is fixed where

| Problem | Screen | Problem | Screen |
|---|---|---|---|
| D1 (seller side) | SS-21, 22, 24, 25 | D34 | 0.4, SS-02, 03, 12, 15 |
| D2 (seller side) | SS-09, 16, 17 | D36 | SS-04 |
| D4 | 0.1, 0.2, menu, all | D37 | SS-08, 09, 10 |
| D5 | SS-01, 09, 14, 20 | D38 | SS-09, 10, 11 |
| D6 | SS-01, 03, 23 | D39 | SS-13 |
| D7 | SS-28 (buyer side in file 10) | D40 | SS-15 |
| D8 | SS-02, 04, 05 | D44 | 0.6, SS-11 |
| D15, D17 | menu, SS-08, 10 | F2, F3, F24 | menu |
| D18 | SS-24 | F4 | SS-02 |
| D19 | SS-04, 05 (buyer side in file 10) | F8, F15, F32 | SS-14 |
| D21 | SS-01, 04, 07, 15 | F17, F25 | SS-03, 08, 09 |
| D31 | SS-01, 14 | F20, F23, F26, F28 | 0.3, 0.4, SS-11, SS-06 |
| D32 | SS-02, 05, 07, 13 | D33 | menu, SS-04 |

Open issues each touches: app#187, #195, #356 (SS-02), #343 and #344 (SS-11), #403 (SS-17), #431, #438, #441 (roles), #442 (SS-27), #443 (SS-23), #562 (SS-21), #578 (SS-26), #866 (SS-16), #1018 to #1028 (SS-13), #1039 (SS-04), os#3274 (SS-21, 25), os#2753 (SS-02), os#3280 (SS-20).

# 4. What answers this file's asks

The first draft asked for twelve calls as N1 to N12. They are contracts of `30-api.md` now (M56, and its section 12.2); use only the numbers of the second column. Checked there on Dec 25, 09:25 UTC: nothing is missing in 30 any more.

| Was | Answered by | For | Phase |
|---|---|---|---|
| N1 | C8, seller part: `GET WS/sales` with `q`, `state`, `shipping`, `itemId`, `kind`, `from`, `to`, `buyerCountry`, `sort`, `counts`; the export with the same filters, 50,000 rows | SS-08, D37. Today it takes only `limit`, `page`, `paymentStatus` | 1 |
| N2 | C47: `GET /api/sites/[workspaceId]/selling/to-do` | SS-01, 03, menu counts | 1 |
| N3 | C8: `GET WS/sales/bookings` with `orderId`, `sort=start` | SS-09, 11 | 1 |
| N4 | C50 `liveSellingProblems(site)`, when Selling opens and in the hourly job (C51) | D21 | 1 |
| N5 | C50 (contact read from the site row), C27 (told to BuildBase) | D40 | 1 |
| N6 | C7: `seenRefunded` on every refund (409 `ORDER_STATE_CONFLICT`); C10: `requestId` | two people refund at once | 1, 3 |
| N7 | C50, last part: `ItemEditor` prop `onDirtyChange(dirty)` | D36 | 1 |
| N8 | C35 `POST WS/affiliate-programs/affiliates/{affiliateId}/unban` | D39 | 2 |
| N9 | C3: `answerBy`, `answeredAt` on the sale and on each dispute (today the sale has status, reason, amount, outcome only, sdk/src/lib/commerce/orders.ts:236) | SS-01, 20 | 1 |
| N10 | C19: `sellingWorkspaces: [{ id, name, state, openItems, closesAfter }]` in `GET ME/deletion`; the SDK draws it with an app-given link per workspace | SS-25 | 1 |
| N11 | C28, written in `marketplace_events` (M43) | SS-29 | 1 |
| N12 | C22: `workspace:selling:orders`, `workspace:selling:respond`, `saleViewFor` | shop helper, app#442 | 3 |
| new | C20 `show`, `-orders` | SS-18 | 3 |
| new | C3 `facts.pdf` | SS-20 | 1 |
| new | C6 `selling:free_claim`, `selling:fan_joined` | SS-23 | 1, 2 |
| new | C10 `team-note` | SS-17 "Ask them" | 3 |
| r1 | C10: one `accept` (M69); `answer-levuche`; `amount` 0 on a cancel; `decline` once a return arrived | SS-17 | 3 |
| r1 | C12 `link/replace`, C30 late | SS-09, SS-29 | 1 |
| r1 | C27 `shipWithinDays`, `contactEmailPending`; C54 `legalName`, `sellerAtSale` | SS-02, 04, 15 | 1 |
| r1 | C38 holds, C52 parcels, C53 `settled-outside` and `leave`, C60 the rest | SS-01, 09 | 1 |
| r1 | C39 `find` and the staff grant, C61 large sellers | SS-29 | 1 |
| r1 | C47: kinds 19 to 24, sorted before cutting, `total`; C2 `why` words `refund_failed`, `negative` | SS-01, 21, 25 | 1 |
| r1 | `sites.seller_country_asked` | SS-02, 05, 07 | 1 |
| r2 | C53 `POST WS/sales/{id}/settled-outside`; C10 `accept { do: 'refund', lines }`; C30 `no_time`; C2 counts without refunded lines, `came_back`; `shipment.sent` | SS-08, 09, 17, 21 | 1, C10 in 3 |
| r2 | C18 with the four reasons of M92 | SS-02, 22, 29 | when first needed |

# 5. Order of work

Phase 1: (1) `stage.ts`, gate, banner, menu (nothing else may ship before D4 is fixed) → (2) SS-09 with redirects, parcel repairs (C52), C53 and the late notice (C30), then SS-08 → (3) C47, C50, SS-01, SS-03 → (4) SS-21, 22, 24 with C2 → (5) SS-20, SS-14, SS-23 with C3 and C6 → (5a) SS-25 with C1 → (6) SS-02 with SS-04, 05, 07 → (7) SS-10, 11, 15, 13, 12, 06 → (8) SS-29 orders.
Two orders that can't be swapped: `BUYER_ACCOUNTS` (sign-in at the seller's address) on in production before `CLOSING` (M59); `DISPUTES_LIST` proven and on in production before SS-25 lets the owner of a selling site go, because without it nobody left could answer a dispute. Late notices and parcel repairs are live before anything shipped is on in production. Types go on in production in the order calls, goods, services.
Before them, in phase 0: 30-api 10.1 step 1 (SS-27's phase 0 part), and small changes to SS-13 and SS-14.
Each is one pull request into `dev`, behind no switch except: Stripe's disputes list (`DISPUTES_LIST`), closing (`CLOSING`, C43) and staff's order page (`STAFF_ORDERS`, C48), all off in production until their live checks pass. All Worker switches with who flips them: 40-infra 1.8.
Phase 2: SS-28, SS-13's rest. Phase 3: SS-27 (role first), SS-16, 17, SS-09's phase 3 parts, SS-18, 19, SS-29's requests. Phase 4: SS-26, when the first person needs it (M92). Phase 5 adds parts to SS-04, 09 and 19, never a new list of orders.
