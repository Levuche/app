# Selling events

What Buildbase tells the app about a page's sales, and what the app does
with it (#351). The rest of selling is in [SITES.md](SITES.md#buying)
(`/buy` and the order page), [ROLES.md](ROLES.md) (who may do what) and the
shared skill `levuche-selling`.

## The endpoint

Selling events come to the one signed webhook,
`POST /api/webhooks/buildbase` ([SITES.md](SITES.md#billing-events), #282).
There is no second endpoint and no second access bypass on app-dev: the
path Cloudflare Access lets through is the same one.

`handleBuildbaseWebhook` (`src/lib/billing-events.ts`) checks, in order:
the signing secret is set (else 503, nothing read), the signature over the
raw body (bad, missing or older than five minutes: 401), the body is JSON
with an `evt_` id that matches `x-buildbase-event-id` (else 400). Only then
does it hand a selling event to `takeSellingEvent`
(`src/lib/selling-events.ts`). Every other event goes on to the billing
events as before.

## Events taken

| Event                   | What the app keeps and does                                                                                                                                            |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `order.paid`            | Kept: the order counts as a sale of the page (`sellingCounts`). For custom work, its delivery time starts and the owner and admins are told (`servicePaid`, below).    |
| `order.refunded`        | Kept with `full` or `partial` (Buildbase's `paymentStatus` `refunded` or not). A full refund counts as refunded.                                                       |
| `order.disputed`        | Sent at open (`dispute.outcome` null: kept as `open`) and at close (`won` or `lost`). An open one shows its notice on Home.                                            |
| `order.fulfilled`       | Kept only (a line the seller delivers was marked sent). Nothing on screen yet.                                                                                         |
| `payout.failed`         | Kept as `failed`: Home shows "Stripe couldn't pay you out" until a later payout is paid.                                                                               |
| `payout.paid`           | Kept as `paid`: clears an earlier failed payout's notice.                                                                                                              |
| `seller.status_changed` | Kept with the new status, for the page whose seller id is kept in `sites.seller_ref`. Nothing else yet (see "Seller changes").                                         |
| `item_subscription.*`   | One email to the member for each (see "Memberships: emails and ends"). Not kept in `selling_events`.                                                                   |
| `affiliate.joined`      | Not kept or logged. When the fan waits for the owner of a page’s own program, the owner and admins get one email (`tellFanWaiting`, `src/lib/selling/fan-waiting.ts`). |

Each event is one row of `selling_events` (migration
`0055_selling_events.sql`): the event id as key, the event, Buildbase's
time, the page, the order, payout or seller id, one word of state and
whether a page matched (`recorded` or `no-site`). A retry or replay of the
same id answers 200 with `duplicate` and changes nothing; two deliveries at
once keep one. The table is insert-only.

**Never the buyer.** A guest buyer's Buildbase id is their email, so
`order.buyer` is not read at all. No amounts, no Stripe failure message,
no names. The log line has ids and the state only.

An event that names no Levuche page is kept as `no-site`, logged
(`Buildbase selling event` with `outcome: "no-site"`) and answered 200, so
Buildbase doesn't retry it. A known event with a broken `data` does the
same; it never throws.

## Finding the page

Levuche's sellers are workspaces (Start selling, #187), and a page is one
workspace. An order or payout is matched by its seller's subject
(`type: 'workspace'`), then by the seller id in `sites.seller_ref`, then by
an item a Put on sale press named (`sale_confirmations.item_id`).
`seller.status_changed` carries only `sellerId`, so it matches only through
the sellers kept in `site_sellers`, former ones included: Start selling
keeps a page's seller once Buildbase has one, and so does the team's pause.

`order.paid` also notes the page's first order (`sites.first_order_at`),
before the event's own row, so a failed write is sent again.

A page with a first order can't be deleted where `WIND_DOWN` is on
([DEPLOY.md](DEPLOY.md)): `src/lib/selling/sold.ts` answers for Settings, its
server action and an agent's `delete_site` alike. `hasSold` reads the day.
`deleteStop` is asked right before a delete: a page with a seller first has
its open checkouts ended by Buildbase, no answer means nothing is deleted,
and an order that came meanwhile is noted, so the page stays.

## Home notices

Home (`src/app/(app)/sites/[workspaceId]/selling-notices.tsx`) shows them
to the owner and admins only (`seeSales`, like every money notice), with
the words in `selling-copy.ts` (`CREATOR_SELLING_WORDS.homeNotices`):

- **A buyer disputed an order**: while any order's dispute is open; it
  links to Selling > Orders. A dispute counts as closed once its closing
  event is kept, even when that came first.
- **Stripe couldn't pay you out**: while the latest failed payout has no
  later paid one; it links to Selling > Payouts.

`sellingNotices(env, workspaceId, siteId)` reads both, scoped to the
workspace, so another workspace's id reads nothing.

## Sales counts

Levuche keeps no sales counts of its own yet (the B6 counts the issue
names don't exist). `sellingCounts(db, workspaceId, siteId)` counts a
page's paid orders and its orders refunded in full from `selling_events`,
once per order. The Selling area still reads its lists from Buildbase.

## Seller changes

Buildbase does send seller events: `seller.status_changed` with
`{ sellerId, previousStatus, status, reason }` (reasons `approved`,
`paused`, `resumed`, `closed`, `account_deleted`,
`stripe_account_updated`), in `@buildbase/sdk` 1.19's `WEBHOOK_EVENTS`.

The sites Worker keeps no seller state to clear. `/buy` reads the item
from Buildbase and keeps that read for `BUY_ITEM_CACHE_SECONDS` (60 by
default) in the Worker's own memory, one copy per isolate, which the app
Worker can't reach. A seller paused or closed meanwhile is refused at
checkout by Buildbase itself (`SELLER_CANNOT_SELL`), so `/buy` shows "not
taking orders" within that minute. If a longer cache is ever added (KV, or
the Cache API), this event is where it should be cleared, by the page the
seller matches.

## Who sells (#1554)

A receipt names the person or business behind a page. Buildbase asks
sellers who they are by law while its setting is on
(`selling.needsSellerDetails` on the `GET .../selling` answer, in
`@buildbase/sdk` 1.25.0); while it's off, or from an older Buildbase,
nothing here changes.

- **Where it's kept.** The legal or business name and person or business
  are kept with the contact in `sites.legal.contact` (`legalName`,
  `business`; `src/lib/seller-contact.ts`), beside the email and the
  address buyers see. The address is the same field: asked once, used for
  both. Limits are the SDK's `SELLER_DETAILS_LIMITS` (2 to 200 for the
  name, 300 for the address), kept equal by a unit test.
- **Start selling.** While Buildbase asks, the contact step ("Say who
  sells") comes before payments and needs the name
  (`startStepOrder`, `startStepWords`). The payments step passes it as
  `<SellerHome sellerDetails>` (`sellerDetailsOf`), so Buildbase's own start
  form doesn't ask it again; without a name its own form asks.
- **A seller who already sells** sees "Say who sells" in Overview's list
  of what's left and on Start selling. Nothing they sell stops meanwhile,
  and no publish gate waits on it.
- **Seller details** changes them (owner and admins, `sell`). With a name,
  the save also calls `PUT .../selling/contact` as the creator
  (`saveSellerDetails`, `src/lib/selling/seller-details.ts`): 404 means no
  seller yet or not asked (it goes with the start instead), 422
  `SELLER_DETAILS_NEEDED` marks the fields it names, and a failure keeps
  the draft and says to save again. An empty address isn't sent, as the
  SDK's own form doesn't send it, so clearing it here leaves Buildbase's.
- **The order page** reads `sellerAtSale` (`readSoldBy` in
  `src/lib/selling/order.ts`: the shown name, legal name and address
  only) and shows "Sold by" with the legal name beside the shown one
  (`soldByLine`, said as the SDK's `soldByName`) and the address of that
  day. An earlier order shows the summary's "Sold by" with the shown name
  alone.
- **Privacy.** The name and address are personal data shown to buyers on
  their receipt and order page; the form says so. Nothing logs them: the
  save logs only Buildbase's status, and the stand-in logs only the
  workspace.

## The most the fee takes in a year

Buildbase holds a yearly limit on Levuche's fee (Billing, Selling, Money:
`feeYearlyLimit`) and works each sale's fee out under it before the buyer
pays: the whole fee while the page's year has room, what's left on the sale
that would pass the limit, then nothing until the page's next year. Nothing
is collected over it, so nothing is given back for it. The app only shows it
(`src/lib/selling/fee-year.ts`), and never writes the amount:

- **Start selling** and **the sale card** say the limit under the fee
  lines (`selling.feeYearlyLimit`).
- **Overview** shows what the page has paid of it and the day the count
  starts again (`seller.feeYear`).
- **levuche.com/fees** gets it as `yearlyLimitMinor` from
  `/api/selling/fee-schedule`.

A year is a page's own: it starts with its first sale with a fee after the
limit is turned on. With no limit, or an older Buildbase, none of these say
anything. The limit isn't part of the fee rule's hash (`feeRuleHash`): it can
only make the fee smaller, so turning it on asks nobody to agree again.

## Setup (owner)

The owner adds the events to the existing webhook endpoint in the
Buildbase console; agents never change webhooks.

1. **Development first.** In the development environment, open the
   endpoint `https://app-dev.levuche.com/api/webhooks/buildbase` and add
   `order.paid`, `order.refunded`, `order.disputed`, `order.fulfilled`,
   `payout.failed`, `payout.paid` and `seller.status_changed` to the events
   it already takes, `affiliate.joined` where `OWNER_AFFILIATES` is on, and
   for memberships `item_subscription.created`, `.renewed`,
   `.canceled`, `.resumed`, `.ended` and `.changed`, and `buyer.erased`
   ([below](#buyers-buildbase-erased-1572)).
   The signing secret stays the same.
2. Check it on app-dev with test keys: buy with the card ending 4242 and
   see `Buildbase selling event` with `order.paid` and `recorded` in the
   Worker log within a minute; refund it in Selling and see
   `order.refunded`; buy with the card ending 0259 and see the dispute
   notice on Home.
3. **Then production**, the same events on
   `https://app.levuche.com/api/webhooks/buildbase`.

Until the events are added, nothing is sent and nothing changes.

## Buyers Buildbase erased (#1572)

When a buyer deletes their account, or the team erases a guest in the
Buildbase console, Buildbase takes their name, email and address off its own
records. Levuche keeps none of those, but it keeps things they wrote. So
Buildbase says which orders were theirs, by id only, and
`src/lib/selling/erase-orders.ts` forgets them here too.

- **What goes.** The message with a tip, the answers to a service's
  questions, both sides' notes, the delivered link and file (its bytes in R2
  first), the token of the order's page, and the copies of emails that went
  to them. A reminder still to go is skipped.
- **What stays.** The order in Selling, that custom work was started and
  delivered and when, what the buyer agreed to, where the order came from,
  and that somebody asked a page for no more emails. None of it has a name,
  an email or a word of theirs.
- **Told by the webhook.** `buyer.erased` comes in parts of up to 500 orders.
  The work is done before the answer, and any failure answers 500, so
  Buildbase sends it again. A part done before changes nothing
  (`buyer_erasures`, 0111).
- **And looked for each night.** The sites Worker reads Buildbase's own list
  (`GET /api/v1/server/commerce/erasures`, kept for 400 days) and does every
  part that has no row (`sites/src/erased-buyers.ts`). That covers an event
  that never came, an erasure from before the event was added, and a database
  put back from an older copy. Its API key needs to read
  `marketplace_erasures`; without that the night's log line `Erased buyers`
  says `"failed":"403"`, and the webhook still works.
- **Check it on dev.** Tip a page with a message as a guest, erase that guest
  in the Buildbase console, then open Selling > Orders: the order is there
  and the message is gone.
- **Not covered.** What someone sends through a form section isn't an order:
  the page's owner deletes it in Form answers. The nightly database copies
  keep an erased buyer until they're deleted after 90 days.

## Discount codes (#263)

The owner and admins make codes in **Selling > Discount codes**: a percent
or an amount off, on every product or the ones they pick, with a limit of
uses, one use for each buyer, a start and an end. Off until
`DISCOUNT_CODES` is `on` in the app and the sites Worker
([DEPLOY.md](DEPLOY.md)); the screen's address then leads to Selling and its
menu item is hidden. The code is `src/lib/selling/codes.ts` (the rules),
`code-names.ts` (what a code is called), `sites/src/codes.ts` and
`sites/src/buy.ts` (the buy page).

- **Where they live.** Each is a coupon of Buildbase's, owned by the page's
  workspace, made and changed with the person's own session. Buildbase
  counts the uses, holds one from the press to pay and gives it back when
  that checkout ends unpaid, 30 minutes later. So a code that's used up may
  work again, and its page keeps asking for one.
- **Names.** Buildbase takes a code once in the whole app, so each is kept
  with its page's own start in front (`codeStart`, from the site id). The buy
  page adds it, and `shownCode` takes it off on every screen, so two pages
  can both have SUMMER. Always show a code with `shownCode`.
- **Never free.** A percent stops at 99, and an amount off asks for an order
  that leaves the least a card can be charged (`leastCharge`, Buildbase's own
  list), so a code never makes a sale of $0, which has no payment page.
- **What takes one.** Anything with one price paid at once: not a free
  download, a tip, pay what you want, or a service with a deposit.
- **On `/buy`.** The box shows only while the page has a code that works
  (`sites.codes_until`, kept by `keepCodesInStep` when the screen opens and
  after each change) or the address brings one (`/buy/<section>?code=SUMMER`,
  the link the screen copies). **Apply** posts `code_check=1` and draws the
  form again with the new price. The press checks the code once more: one
  that can't be used, or that takes less off than the page last said
  (`code_seen`), draws the form again before anything is paid.
- **Asking Buildbase.** `POST /api/v1/public/cart/coupon` with the org key's
  session. Buildbase lets one session ask 60 times a minute, and every buyer
  shares it, so an answer is kept 15 seconds, a visitor asks at most 10 times
  a minute on all pages together, and when it can't be asked the buyer may still continue:
  Buildbase's checkout checks the code either way.
- **Afterwards.** The order page, the order's sheet and the orders' CSV say
  the code and what it took off, from the order's own `coupon`.

## Emails to buyers (#279)

The owner and admins write to buyers who said yes on `/buy`
([SITES.md](SITES.md#emails-from-the-seller-279)), and to people who signed
up on the page and confirmed it, in **Selling > Emails**.
All of it is off until `BUYER_EMAILS` is `on` in the app and the sites
Worker ([DEPLOY.md](DEPLOY.md#emails-to-buyers-279)); the screen is then a
404 and its menu item is hidden. The code is `src/lib/selling/buyer-emails.ts`
(the rules and the message), `buyer-email-store.ts` (the tables, migration 0065) and `buyer-email-run.ts` (the sending).

**Who gets one.** Someone with a `seller-news` yes on an order that is paid
or refunded in part, who hasn't asked this page to stop since that yes. Once
each, however often they bought, and at most 500 people an email, the latest
yes first. An email can go to one product's buyers. Free claimers and buyers
from before the box never get one. The screen shows counts, never names.

**Sign-ups.** Anyone can type any address into a newsletter section, so a
sign-up counts only once that address confirmed it
(`src/lib/selling/news-signups.ts`, `news_signups`, migration 0104). Where the
creator can write to people at all (`BUYER_EMAILS` on, selling open, a postal
address on the live page), the sites Worker emails each new sign-up a link to
`/confirm-news/<code>` in the app, and the section's thanks say to look for it.
Opening the link changes nothing; its button confirms. It works for 7 days. An
address is asked once a day at most, never again once it confirmed, and all
pages together ask at most `BUYER_EMAILS_PER_DAY` people a UTC day. Sign-ups
from before the switch, and those of a page that couldn't sell then, were
never asked and never get an email; signing up again asks them. The address
stays in the answer alone: delete the answer, or let the page's own limit on
keeping answers delete it, and that person is off the list. "Who gets it" has
everyone (each address once), those who signed up, and each product's buyers.

A sign-up's emails and stop page name the seller as its confirm email did (the
page's name, kept in `news_signups.seller_name`). A buyer's name them as their
order does, which is the payment account's name and can differ.

**Sending.** Send only queues it. The sites Worker's five-minute Cron
Trigger starts about 5 minutes later, so it can be cancelled whole; after
that, stopping keeps the rest from going. A run sends 50 copies, one after
another, so buying keeps its room under Buildbase's 300 calls a minute for
the key. For each copy it reads the order again from Buildbase
(`GET /api/v1/server/commerce/orders/{id}`), checks the seller, the refund
and the stops, then sends with an idempotency key of the copy's own, so no
retry sends twice. A send that breaks is tried three times. One Buildbase
refuses for everyone (no sender, a limit, no permission) ends the run and is
tried again by the next. An email not all sent after 3 days stops.

**Limits.** Per page, one email in 24 hours and four in 30 days, checked in
the same write that queues it; one cancelled before any copy went doesn't
count. Over every page, `BUYER_EMAILS_PER_DAY`. Nothing goes while the page
isn't live, staff turned selling off for it, or the kill switch is off.

**What every copy has.** Why it came, a stop link, the seller's name, contact
email and postal address (an email can't be sent without one in Seller
details) and a report link. It goes from Levuche's own sending address, with
"{seller} via Levuche" as the sender's name (`fromName`) and the seller's
contact email as the reply address (`replyTo`), so a buyer's reply goes
straight to the seller and never to Levuche. That email is the one in Seller
details, which we check is an address, not that it's theirs. Double
braces are refused, since Buildbase reads them as merge tags.

**The mailbox's own unsubscribe button.** With `MAIL_FROM_SELLER` on, each copy
carries `/stop-emails/<code>/now` as `unsubscribeUrl`, which Buildbase sends as
`List-Unsubscribe`. Gmail and Yahoo post to it when the buyer presses their
button (RFC 8058), and that alone stops the page's emails, with no question. A
test to the creator carries none.

**Emails about an order.** Buildbase writes the receipt, shipping, refund and
booking emails. With `MAIL_FROM_SELLER` on, the buy page gives it "{seller} via
Levuche" and the published page's contact email with each checkout
(`mailFrom`, `src/lib/selling/mail-from.ts`), and the order keeps them, so a
reply to any of those reaches the seller. Orders from before keep Levuche's
name and reply address, and a contact email changed later counts from the next
order. The owner or an admin can have Buildbase send an order's receipt again
from its sheet in Selling > Orders (#1553): to the address it was bought with
only, once a minute and three times a day for each order.

**Stopping.** `/stop-emails/<code>` in the app asks once, then keeps the stop
in `buyer_email_stops`, for that page alone. Opening the link changes
nothing, since mail apps open links to check them. It works with every switch
off and whatever becomes of the page. It also takes them out of the sign-ups
that wait to go to the creator's email tools ([SITES.md](SITES.md#email-tools)).
A later yes, on a new purchase, starts them again. Buildbase's own suppression (bounces, complaints) is for the
whole app and still applies on top.

**No agent.** Nothing in `src/lib/agent/` reads or sends these; a person
presses Send.

**One reminder of an unpaid checkout.** A second box on `/buy`, unticked too:
"If I don't finish paying, email me one reminder about this from [seller]."
Not for a free claim or a tip, nor on a page without a postal address. A tick
is a `checkout-reminder` row in `buyer_consents`. From 24 hours later the same
five-minute job (`src/lib/selling/checkout-reminder-run.ts`) reads the order
again and sends one email with a link back to `/buy/<section id>`, where the
price and policies are today's and the buyer agrees again. Nothing goes if the
order was paid, the buyer paid this seller for anything since or ever had this
product, the page isn't live or no longer sells it there, they stopped the
page's emails since, or the page reminded that address in the last 30 days. A
payment page still open is looked at again; after three more days it's
dropped. `checkout_reminders` (0104) has a hash of the address, never the
address. The email has the same stop link, and counts toward
`BUYER_EMAILS_PER_DAY`. Buildbase's own `checkout.abandoned` stays off: its
link makes the old checkout again and skips our buy page.

Not built: the box on free claims, and emails from a page that can't sell.

## Free downloads: one claim per buyer (#1279)

A free download's variant carries Buildbase's per-buyer limit,
`stock.perBuyerLimit` (the `free-download` item type allows it). Without
it, Buildbase lets one email claim the same free download again and
again: on dev, one guest email made two complete free orders.

- **Made by an agent** (`save_product`): `newProductBody` gives a free
  download `stock: { mode: 'none', perBuyerLimit: 1 }`
  (`FREE_PER_BUYER_LIMIT`, `stockFor` in `src/lib/selling/seller-items.ts`);
  a paid download keeps `{ mode: 'none' }`. `changedProductBody` adds the
  limit to every variant of a free download that has none
  (`withFreeLimit`), so an agent's next change fixes an older one.
- **Made in Products** (Buildbase's product form, `ItemEditor`): the form
  leaves the limit empty, so after each create or save the Products sheet
  saves a free download that has none once more with one claim per buyer
  (`useSaveItem`, the same `withFreeLimit`). A limit the creator set stays.
- **Free downloads made before this fix have no limit.** Nothing is
  changed on its own: the creator (or an owner on their behalf) opens the
  product in Selling > Products and presses Save, and the limit is added.
  An agent's `save_product` change does the same.
- **The claim page** answers a repeat claim like the first one, "Check
  your email", and has Buildbase send the receipt again. Where Buildbase
  can't yet, it says "You’ve already claimed this. Check your email for the
  link…" ([SITES.md](SITES.md)). The receipt goes again only within 24 hours
  of the first claim; after that the page says the same, and the first email
  is the one to look for. Never a payment page. The same form sent
  twice is one claim ([one press, one order](SITES.md#one-press-one-order-190)).
  `checkoutRefusal(status, code, problems, claim)` reads, on a claim,
  any of `CLAIMED_AGAIN_PROBLEMS`, a limit-style code or problem
  (`LIMIT_LIKE`: per buyer, buyer limit, limit reached, already claimed)
  or a 409 no other code explains as `claimed-already`. Buildbase answers
  a claim past the limit with 422 `CHECKOUT_REFUSED` and the problem code
  `buyer_limit_reached`, counting the buyer's earlier orders, guests
  included (first in `CLAIMED_AGAIN_PROBLEMS`). Before that Buildbase fix,
  a guest's repeat claim went through even with the limit set (dev test,
  Dec 21). The dev check in #366 confirms the refusal once the fix is live.
- The stand-in (`e2e/stand-in-selling.mjs`) refuses a claim only past the
  variant's `perBuyerLimit`, as Buildbase does; a new free download made
  there has 1, and `perBuyerLimit: null` on `/e2e/item` takes it off.

## Custom work: orders, emails and the daily job (#395)

Buildbase has the order, the buyer and the money. Levuche keeps what
Buildbase has no field for: the buyer's answers, when the work is due, the
delivered link and file, and which emails went (`service_orders`,
`order_answers`, `service_mails`; docs/DATABASE.md).

**When the delivery time starts.** Whichever sees the payment first starts
it, once: the webhook's `order.paid`, the order page the buyer lands on
after paying, the creator's first action, or the daily job. A deposit fires
`order.part_paid`, which the webhook doesn't take, so for a deposit it's one
of the last three.

**What the creator does** goes to
`POST /api/sites/<id>/requests/<order id>` (`request-actions.ts`), a form
with `action`: `start`, `deliver`, `replace`, `charge` or `decline`. It
refuses an AI agent's token first (`refuseAgentRequest`), then anyone
without `sell`, then an order that isn't this page's. The order is read from
Buildbase again on every press, Buildbase is asked first (`service-work.ts`:
fulfil the line, charge the part, refund each payment) and Levuche's own row
is written after, so a press that stopped halfway can be made again. The
kill switch doesn't stop any of it.

**A delivered file** is one file of up to `DELIVERY_MAX_BYTES`, of the kinds
in `delivery-file.ts`, in R2 under `service-files/`. Only the buyer's order
page gives it (docs/SITES.md).

**Emails** (`service-mails.ts`), plain text, each once for each order:

| Email               | To               | When                                                        |
| ------------------- | ---------------- | ----------------------------------------------------------- |
| New request         | owner and admins | the delivery time starts; it has the answers                |
| Has your request    | the buyer        | only a deposit is paid; it has the link to their order page |
| Couldn't take it    | the buyer        | turned down and refunded; it has the creator's note         |
| Your order is ready | the buyer        | delivered; it has the link to their own order page          |
| Pay the rest        | the buyer        | the card for the rest of a deposit was refused              |
| Due                 | owner and admins | 2 to 3 days before it's due, for work of more than 3 days   |
| Late                | owner and admins | past its due day and not delivered                          |

Buildbase sends its receipt once all of an order is paid, and nothing for a
deposit, a refund, a refused card or work marked done, so these say it.
Addresses are read from Buildbase when an email goes and never kept. Emails
need `BUILDBASE_API_TOKEN` on both Workers, as the others do.

**The daily job** (`sites/src/service-night.ts`, in the 03:00 UTC run) sends
what's due and what didn't go, starts payments nothing noticed, forgets
checkouts nobody paid after 2 days, deletes answers 180 days after delivery
or a refund, and empties order tokens 30 days after delivery or a week
after a refund. It reads each
order from Buildbase again first, so a request refunded elsewhere gets no
reminder. Its log line, "Service orders", has counts only.

## Memberships: emails and ends (#385)

Buildbase charges a member, tries a refused card again, emails about a
payment that failed (with `itemSubscriptionDunningEmails` on) and sends the
receipt of the first payment. The rest is `src/lib/selling/member-notices.ts`,
from the webhook's `onMemberEvent` and the sites Worker's daily job.

| When                                                                     | What happens                                                                                                                                                                                                          |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A free trial starts                                                      | Email: free until when, then how much                                                                                                                                                                                 |
| 3 days before a trial is charged                                         | Email (7 days for a trial longer than 14)                                                                                                                                                                             |
| 30 days before a yearly membership renews                                | Email: the day and the price                                                                                                                                                                                          |
| Each year after someone who pays by the month joined                     | Email: what they pay, until when, and how to cancel                                                                                                                                                                   |
| A renewal is paid                                                        | Email. After a refused card too, once it went through                                                                                                                                                                 |
| Cancelled, kept, moved to another tier, ended                            | Email. None for an end Buildbase already told them about                                                                                                                                                              |
| The latest payment is given back in full, or the first                   | The membership ends at once: Buildbase stops the access, but would go on charging. While the refund is still on its way, only the next payment is stopped. A part, an older renewal or a move's price changes nothing |
| A dispute opens, or is lost                                              | It ends with the period, or at once                                                                                                                                                                                   |
| The page isn't live for 7 days, or is deleted                            | Its members' memberships end when the period they paid for does. A deleted page counts at once: nobody can open their membership there to cancel it                                                                   |
| The creator takes a membership off sale and ends its members' too (#386) | Each ends with the period paid for (`endTogether`), someone who paid on a page still open at that moment included. Back on sale, nobody else is ended                                                                 |
| The team ends a paused page's memberships, for abuse (#386)              | They end at once, and nothing is refunded by it: refunds stay the creator's. Unpausing brings none back                                                                                                               |
| Someone finished two checkouts on one page                               | All but the one they joined last end with their period, once                                                                                                                                                          |
| Any of these while a payment is refused                                  | It ends at once: waiting would let the card be tried again                                                                                                                                                            |

- Each is one row of `member_notices` (0108), written first: an event sent
  again does nothing. The membership is read again before anything is done,
  so an event that comes late or out of order says nothing untrue. What
  doesn't go through stays undone for the daily job (an email up to 8 times
  and 5 days, money that went back until it's settled). The webhook answers
  200 either way.
- The daily job runs once a day, so a reminder goes up to a day earlier than
  the table says, never later. The yearly note may come up to 30 days late,
  after a refused card.
- **Refund** in Orders gives back a membership's latest payment, by name
  (`refundSteps`). Without a name Buildbase gives back the first one ever
  made. The order's sheet reads the payments first; the list leaves them out.
- Beside each payment in the order's sheet is its own **Refund**
  (`paymentRefunds`, `refundOnePayment`), once there's more than one to give
  back. The first payment ends the membership too: Buildbase takes the access
  back with it.
- Ending many at once is one row of the kind `item-gone` (about the
  workspace and the item) or `taken-down` (the site), written before the
  first is asked for (`member-stops.ts`). The press ends up to 200, and the
  daily job the rest. While the row stands it also ends one a member kept
  after all. It goes when the membership is back on sale, or the page is
  unpaused.
- An address that unsubscribed from Levuche's emails gets none of these:
  Buildbase refuses them (`refused` in the daily job's line), unless
  `MEMBERSHIP_EXTRAS` is `on` ([DEPLOY.md](DEPLOY.md)). It has to be before
  memberships go live.
- Prices are the membership's own, "plus any tax". A discount that goes on
  isn't in them.
- The member's address comes from Buildbase's answer. It
  is never kept or logged.
- The emails are from "{creator} via Levuche", replies go to the page's
  contact email, and each links to `/account` on the page.
- The live webhook has the six events since 2026-12-30. The owner chose to go
  live before a lawyer has read the days before a charge and
  `MEMBER_EMAIL_WORDS`. The order of the steps: [DEPLOY.md](DEPLOY.md).
