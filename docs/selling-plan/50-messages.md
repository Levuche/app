# 50 Messages: every word a buyer, seller or fan gets

Final words. Copy them as they are. Where this file and `00-master.md` differ, the master wins, its sections 2.1 to 2.3 (M30 to M100) included. A phase here is the latest one: which messages go first (Release 1, M94) stands in 70-work. "Built when asked for" (M96) means the words are ready and nothing shows them yet. 11 decides the seller's menu, screens and filters, 10 the buyer's; this file decides the words on them (M87). Where this file and a word in today's code differ, this file wins, from the phase named.

Contents: 1 Rules · 2 Glossary and banned words · 3 Table of all messages · 4 Every email in full · 5 Every screen's words · 6 Error codes · 7 Keys and files · 8 Translation · 9 Checks · 10 Small decisions · 11 Asks of 30-api

**How to read the words**

| Mark | Means |
|---|---|
| `{seller}` | A field. In a BuildBase template it is written `{{seller}}` |
| `[if refund] … [end]` | A whole sentence or block that is there only when the flag is true. Written `{{#if refund}} … {{/if}}` (rule 1.9). Never cut inside a sentence |
| `[each line] … [end]` | Repeats for each row |
| `[Get your files]` | The one button |
| `See your order →` | A second link, plain text |
| `> {text}` | Someone else's words, in a quote |
| `(sr)` | Read out by a screen reader, not seen |
| `**bold**` | Heading or button in a state table |

Example values used in checks: seller "Desi Origins", site `desiorigins.levuche.page`, product "Origins reel templates", order `7F3A91C2`. Never a real person.

---

# 1. Rules

## 1.1 Voice

1. Sentence case. Short, plain, second person. Contractions are fine. Curly quotes (’ “ ”). American spelling: color, canceled, canceling, license, recognize. "Cancellation" keeps two l's.
2. No dashes used as punctuation, no "please" more than once on a screen, no exclamation mark in anything about money, refunds or problems.
3. An error says three things: what happened, that nothing is lost (only when true), and what to do now.
4. A confirm dialog names the consequence in its text and the action on its button. Never "OK", "Yes" or "Are you sure?" alone.
5. An empty state says what will show here and gives one action, or none when there is none.
6. "Choose" a button, "pick" from a list, "type" in a field, "turn on" a switch.
7. Never blame a buyer. A dispute is "the bank took back", never "the buyer lied". A refund asked for is normal, never "claims".
8. Never promise what no code does: no date for a payout ("usually"), no reply time from Levuche, no "we'll fix it". Nothing is promised for ever: a file, an order page or an address is there "as long as Levuche runs" at most, and a site that closed "can't sell again without our team's help", never "never".
9. Buyers never read the name Stripe, that a seller is under review, or why a seller can't sell. They read what is true ("Not taking orders right now") and a way back.
10. Sellers may read "Stripe" for card fees, payouts, bank details and disputes, because the account there is their own.
11. Every buyer screen and email names the seller: "Sold by {seller}" (M29).
12. Words a seller or buyer typed are shown in quotes or a quote block, never mixed into our sentence, never translated, always escaped.

## 1.2 How things are written

| Thing | One rule | Example |
|---|---|---|
| Price on a page | No decimals when whole | $9, $12.50 |
| Money paid, refunded, held, earned, owed | Always the currency's decimals (`formatMoney`, 20-design 4.3) | $20.00, ¥1,000 |
| A dollar that isn't USD | Prefix kept. Two currencies on one screen or in one email: a plain sign, then the code | CA$20.00; $20.00 CAD and $9.00 USD |
| Refunds in a sentence | No minus sign. In a sum: − (U+2212) | You get $20.00 back; −$20.00 |
| Date in a sentence, and everywhere in an email | Day, month as a word, year | 8 December 2026 |
| Date in a table, a list or a row on a screen | Short month | 8 Dec 2026 |
| Date in the same year in a sentence | Year stays in emails; may go on screens | 8 December |
| Time | Weekday, date, time, zone's name | Thursday 7 January 2027, 3:00 pm, New York time |
| Two zones | The reader's own first, then "({time} for {seller})" | 9:00 pm, Berlin time (3:00 pm for Desi Origins) |
| How long | Words | within 7 days, about 5 minutes |
| Deadline | A date first, then days left | until 15 December, 4 days left |
| A bank's deadline | Date, time and the zone's name, always. Left: "{n} days left", "1 day left", then "{n} hours left" on the last day | 2 January 2027, 3:59 pm, New York time |
| Order number | Last 8 characters of the order's id, in capitals: `orderNumber(id)`, today at `app/src/lib/selling/orders-view.ts:66`. BuildBase's templates get the same as `{{orderNumber}}` | 7F3A91C2 |
| Product | At most 40 characters in a subject, then "…". Several: "{product} and 2 more" | |
| Seller's name | The site's name, at most 60 characters. Never the address when a name exists | |
| Who sold it, by law | "Sold by {seller} ({legalName})": the shown name, then the legal or business name kept with the order (`sellerAtSale`, M76). The brackets go when the two are the same or none was kept | Sold by Desi Origins (Asha Rao Studio) |
| Buyer's name | As typed. None: "A buyer" at the start, "this buyer" inside | |
| Missing name in a greeting | We write no greetings, so nothing is missing | |

Money back, always the same sentence: **"Banks usually show it within 5 to 10 business days."**

**"Refunded" is said only when the refund has settled** (M70, `order.refund_settled`). Before that every screen says "is being sent". No email says "refunded" earlier either: B-02, B-03, S-07 and S-36 wait for that event.

**A time limit is never told as the end of a buyer's rights.** Every line that says a time to ask or to send back is over, or that a seller takes no returns, ends with the key `common.lawMayGiveMore`: to a buyer "The law where you live may give you more time.", to a seller "The law where they live may give them more time." It stands in B-12, SB-05a, SB-05b, SS-17 and 6.4.

## 1.3 Every message

1. One message, one button. A second link only where this file shows one.
2. The subject never holds a code, a full address, a card number, a buyer's reason, or the word "dispute" to a buyer.
3. A sign-in code and a sign-in link never go in one email.
4. **No adverts in anything about an order, request, refund, booking, payout or account**: no other products, no "make your own site", no social links. One such line makes it advertising under US law. News (B-70) is the only email that sells.
5. No email holds a card number, a card's expiry, a postal address in the subject, another buyer's name, or a password. The seller's emails never hold the buyer's email or postal address; they link to the order. The one paper with a buyer's name and address is the invoice in B-24, and it goes only to the order's own email.
6. The buyer's order link is a key. It goes only to the order's own email. It is never in a seller's, Levuche's or old address's email. It is never click-tracked, and neither are sign-in, confirm, "This wasn't me" and stop links. Its address is always our own door, `https://levuche.com/order?order=…&token=…` (M91), which sends on to where the order page stands (10 3.1); the other links that work with that key go through the same door, with their path: `levuche.com/order/late`, `/order/email`, `/order/missed`, `/order/undo-withdraw`. No email prints `levuche.page` or a creator's own domain for them (M65). A-02, a sign-in link that lives 15 minutes, stays on `<handle>.levuche.page`.
7. Before a reminder goes, the state is read again. Answered, canceled or closed meanwhile: nothing goes.
8. Once each: every message has a key (section 3). A replayed event sends nothing. The key is claimed before sending.
9. Nothing goes to a made-up address of an unsaved page, to a suppressed address, or to someone who no longer has the role.
10. **What a buyer or seller typed can be bait** (one function, `mailExcerpt(text)`, in BuildBase and in Levuche's sender). In every quote web addresses and email addresses are shown as `[link]`, so no mail app makes them pressable. It's cut with "…" at 200 characters in B-20, S-10 and S-15, at 500 elsewhere, and the whole text stands on our page. B-70 is the seller's own mail and is left as typed.
11. **A press that can hurt the buyer tells the buyer.** Whoever holds an order's link can press for them, so taking back a request (B-22), saying "I'll wait" or "I've sent it" (B-23), moving or canceling a call (B-32, B-34) and changing the email (B-56b) each send an email to the order's own address.

## 1.4 From and reply

| Message | From | Reply goes to |
|---|---|---|
| B- about an order | "{seller} via Levuche" | The seller's contact email |
| B-15, B-18, B-13 when Levuche asks | "Levuche" | Levuche support |
| B-20 New message | "{seller} via Levuche" | Nobody. The text says to answer from the order |
| B-70 News | "{seller} via Levuche" | The seller's contact email |
| A-02, a seller's sign-in link | "{seller} via Levuche" | Nobody |
| S-, F-, A-, L- | "Levuche" | Levuche support |

The sending address stays Levuche's own. The display name is `fromName`, the reply address `replyTo`: both are new in BuildBase (1.9). Until they exist: from "Levuche", no reply line, and "Reply to this email and it goes to {seller}" is replaced by "Write to {seller} at {sellerEmail}." That is the flag `canReply`.

**Only a confirmed contact email is used** (C27). A seller's new address waits for the code of S-39. Until then receipts and SB-05 use the old one. With no old one, receipts go without a reply address: `canReply` is false, and "Write to {seller} at {sellerEmail}." is left out too. The owner's own sign-in address counts as confirmed.

**A site's name becomes a sender's name**, so names that hold Levuche, Stripe, PayPal, "support", "security" or "payments" need our yes first (SS-02, SS-15, 6.5).

## 1.5 Who gets seller messages

| Group | Who | Gets |
|---|---|---|
| Owner | The site's owner | All S- |
| Admins | Everyone with `selling:manage` | All S- except S-30, S-32, S-39, S-41, S-60, S-61, S-70, S-71a, S-72a, S-72b, S-73, S-74. **When the owner is gone** (`owner_deleted`, `workspace_deleted`, `owner_blocked`) S-41 goes to the admins. The last step of S-61, "stopped", goes to them too |
| Shop helper (phase 3) | app#442 | S-02, S-02b, S-03 to S-03d, S-04 to S-04c, S-10 to S-13, S-15, S-16a, S-16b. Amounts are left out: flag `showMoney`. A button that moves money opens the order or request instead, because only owners and admins refund (M44) |
| Editors, viewers | | None |

S-39 goes to one inbox only: the address that was typed.

## 1.6 What can be turned off

Per person, on SS-23. Everything not listed is always sent.

| Setting | Messages | Starts | Kept under (C6, `GET`, `PUT WS/selling/notifications`) |
|---|---|---|---|
| New sales | S-01, S-01b | As they happen. Choices: As they happen, Once a day, Never | `selling:sale`: `each`, `daily`, `off`; one choice for both |
| Free downloads and free calls | S-01c | Never. Choices: Once a day, Never | `selling:free_claim`: `daily`, `off` |
| Refunds made by the team | S-07 | On | `selling:refund` |
| New messages | S-15 | On | `selling:message` |
| Payouts on their way | S-30 | Off | `selling:payout_paid` |
| Fans who join | S-51 | On | `selling:fan_joined`. Levuche sends it, BuildBase keeps the choice |

A fan can turn off F-07, for each program (C35). A buyer can turn off B-70 and B-96. Nobody can turn off sign-in, money going out, disputes, requests, payout failures, or closing.

## 1.7 Busy days

- New sales: after 30 S-01 emails to one site in an hour, the rest wait and go as one S-01b at the end of the hour.
- Several open requests due the same day: one email that lists them (S-11, S-12, S-13, plural form).
- Near the day's limit (M54). What stopped waits for the next day; L-02 goes to Levuche's team at 80%.

| Stops at | What | Messages |
|---|---|---|
| **60%** of the day | news | B-70, B-96 |
| **80%** | useful notices, all that a reader can turn off | S-01, S-01b, S-01c, S-07, S-15, S-30, S-51, F-07 |
| last of all | everything else: receipts, sign-in codes and links, money notices (refunds, disputes, failed payouts), order and request emails | the rest. They go out as long as anything does |

## 1.8 Footers

**Buyer, about an order**

```
Sold by {seller}[if legalName] ({legalName})[end]
[if sellerAddress]{sellerAddress}[end]
{seller} sells this through Levuche, which hosts the site. How buying works: levuche.com/buying-from-a-creator
© {year} Jagodana LLC. Levuche is a product managed by Jagodana LLC.
```

**Seller**

```
You get this because you own or help run {siteName} on Levuche. Choose which emails you get: Selling, under Emails you get.
© {year} Jagodana LLC. Levuche is a product managed by Jagodana LLC.
```

The second sentence is left out of messages nobody can turn off.

**Fan**

```
You get this because you share {seller} on Levuche.
© {year} Jagodana LLC. Levuche is a product managed by Jagodana LLC.
```

**Account**

```
You get this because this email signs in to Levuche.
© {year} Jagodana LLC. Levuche is a product managed by Jagodana LLC.
```

**News from a seller** (B-70): see there. **Levuche's team**: none.

The header of a buyer's email has one line under the logo: "Sold by {seller}". The name, legal name and address in the footer are those kept with the order (`sellerAtSale`, M76); the email is the seller's of today. SS-02 and SS-15 say beside the box that buyers will see it, and that a mailbox address works too.

## 1.9 What the sender must be able to do

All in BuildBase, all optional, all off for other apps (M26).

| # | Change | Why | Phase |
|---|---|---|---|
| E1 | `{{#if name}}`, `{{#each name}}` in subject, HTML and plain text of a template (M51). One block may sit inside another, no deeper; no else. A flag is true when the field is set and not empty | Today an empty field prints an empty line and nobody is told (`os/server/src/services/email/merge-tags.service.ts`). Whole sentences can then stay in the template, where they can be translated. Values inside a block are escaped like any other; a value that holds `{{` is printed, never read again; line breaks are cut from subjects | 0, before any new order email |
| E2 | `fromName` and `replyTo` on a send and on order templates (C27). A name is cleaned of line breaks and `<>` | 1.4. Today the reply address belongs to the sender (`os/server/src/model/email/senders.model.ts:38`) and the send call has no field for it (`os/server/src/routes/v1/server/emails.ts:50-81`) | 1 |
| E3 | A template's subject, HTML and plain text are saved together, from one source, by one new route (`PUT …/templates/:id/content`, C27), which refuses a save without all three. The two routes of today stay for other apps | Today changing HTML leaves the old plain text, which still goes out (`design/.claude/skills/levuche-brand/SKILL.md`, Emails) | 0 |
| E4 | Date, time and money style per organization, as 1.2 | Today "December 8, 2026" (`os/server/src/services/email/notification.service.ts:559, 2099`) | 1 |
| E5 | An own notice id for each message marked "new" in section 3, so turning one off never stops another. The ids that are there are in 3.6; the missing ones in section 11 | Today one switch can hold two emails (`os/packages/shared/src/constants/system-events.ts:942`) | 1, 3 |
| E6 | Click tracking off for the links in 1.3 rule 6 | They are keys | 1 |
| E7 | An unknown field in a template is refused by that new route | Today it prints nothing | 1 |
| E8 | `List-Unsubscribe` and `List-Unsubscribe-Post` on B-70 and B-96 | Mail apps expect it for news | 1 |
| E9 | The day's limit for order emails grows with sales, with news stopping first, useful notices next and receipts last, and an alert (L-02) before it is reached (M54) | Receipts go out as long as anything does | 1 |
| E10 | One PDF attached to an order email, made by BuildBase itself, at most 2 MB | B-24. The mail queue can attach files already, as it does for calendars (`os/server/src/vendors/bullmq/queue/mails/sendEmails.ts:1798`) | 1 |
| E11 | `mailExcerpt` (1.3 rule 10) on every typed text that goes into an email | Words typed by other people are shown as plain text | 1, 3 |

## 1.10 Plain text

1. Every email has a plain-text part made from the same source as its HTML.
2. The title is the first line, with a blank line under it. No row of signs under it.
3. The button is its words, a colon, and the address on the next line. Nothing else on that line.
4. Second links the same way, after the button.
5. A list of values is one per line: "Order: 7F3A91C2".
6. Quotes start with "> " on every line.
7. Lines are not wrapped by hand. UTF-8, curly quotes kept.
8. The footer comes after a line holding "-- " (two hyphens and a space).
9. Every fact that is in the HTML is in the text. No "view in browser".

## 1.11 HTML

A line `[if x]…[end]` in a content file becomes `{{#if x}}…{{/if}}` in HTML and text. `build.py` doesn't know blocks today: it would make each a paragraph of its own, so an empty one would leave a gap. It learns them with the first emails that need them (Release 1): a block that is alone on its lines wraps the whole element (paragraph, list row, button), one inside a sentence stays inside it, and the build fails on a block that isn't closed or stands deeper than one in another.

One shell: `design/brand/email/html` (600 px, navy header, one navy button, light only). A row of hero pictures exists: orders, bookings, billing, messages, earnings, security, welcome, team. Section 3 names one for each message. Nothing new to draw. `lang="en"` on the root. Buyer and seller words from other people sit in `<bdi>`.

---

# 2. Glossary and banned words

## 2.1 The words

| Thing | To buyers | To sellers | To fans | Never |
|---|---|---|---|---|
| The whole site | {seller} by name | your site, {siteName} | {seller} by name | store, shop, storefront, marketplace |
| One page in it | page | page | page | "site" for one page |
| Person who paid | you | buyer | | customer, client, user, guest |
| Person who sold | {seller}; "the seller" when no name | you | {seller} | vendor, merchant, creator (legal texts only) |
| All bought things | Your purchases | | | library, my account, orders |
| One of them | order, with its number | order | sale | transaction |
| Asking for money back, return, cancel, help | request | request | | ticket, claim, case, complaint |
| Work for one buyer | service; service order once paid | service; service order | | custom work, request, commission |
| Where sellers answer buyers | | Inbox (inside Selling) | | support, helpdesk |
| Answers to a form | | Answers | | inbox |
| Who bought | | Buyers | | customers, audience |
| Bank takes money back | your bank is looking into it | bank dispute | | chargeback, fraud, claim |
| Paid again and again | membership | membership | | subscription, plan (for a seller's product) |
| Time with someone | call; booking once a time is held | call; booking | | appointment, session, meeting |
| Shares and earns | | fan, in your affiliate program | you, "pages you share" | partner, referrer. "Affiliate" only in "affiliate program" and legal texts |
| What a fan gets | | their share | your share (one sale), your earnings (all), payment | commission, payout, referral |
| Money to the seller's bank | | payout | | withdrawal |
| Taking part in a program | | says yes, says no | join | approve, reject, apply |
| Saying no to a request | {seller} said no | Turn down | | reject, deny, refuse |
| A refund before it settled | is being sent | is being sent | | refunded, on its way back (only after it settled) |
| Sending a parcel | send, ship | send, ship | | post, postage, posting |
| Stop for good (M32) | from the press: takes no new orders, is closing. When final: is closed | close; closing (takes no new orders); closed only when final | closed | delete, shut down, wind down, "closes today", "right away" |
| Remove a site that never sold | | delete | | close |
| Out of view for now | not available right now | offline; "Take your site offline", "Put it back online" | not live | taken down, unpublished |
| Levuche's part of a sale | | Levuche's fee | | platform fee, commission |
| Stripe's part | | Stripe's card fee, about | | |
| Product states | | see 2.2 | | |
| Creator with no email yet | | unsaved page | | guest |
| Paid with no sign-in | | bought without signing in | | guest |
| Main site for buyers | Your purchases (its name on screen) | your buyers' "Your purchases" site | Your purchases | portal, hub, dashboard |

A person's list of programs is headed "Pages you share"; each row and every sentence names {seller}.

## 2.2 Product states, one list (fixes D8)

| State in code | Word in tables | Line under it |
|---|---|---|
| draft | Draft | Not finished. Publish it to use it on your site. |
| published, in no section | Ready | Not on your site yet. Add it to a page. |
| published, in a section, not confirmed | Ready | On {page}, not confirmed yet. **Confirm it** |
| confirmed, site not published since | Goes on sale when you publish | Said only once **Put on sale** was pressed. Never for a section that isn't confirmed |
| confirmed and live | On sale | |
| live, no stock | Sold out | |
| live, but a buyer can't buy it now | Not taking orders | Buyers read “Not taking orders right now”. Then why, with its fix (S-38). "Paused" stays for programs and for a pause by Levuche |
| unlisted | Link only | Only people with its link can buy it. |
| archived | Archived | Nobody can buy it. People who did keep it. |
| pending_review, rejected | Waiting for review, Turned down | Not used by Levuche; kept so nothing is blank |

The states of `product-state.ts` (20-design 2.5) and these rows: `draft`, `ready` (both "Ready" rows), `waiting`, `live`, `blocked`, `soldOut`, `linkOnly`; then `archived`, `review`, `refused`. The filters on SS-04 use the same words, in 11’s order: All, On sale, Ready, Goes on sale when you publish, Draft, Not taking orders, Sold out, Link only, Archived.

The button that publishes a product reads **Save and make it ready**. "Put on sale" stays the press on the sale card. The toast after publishing a product is "Ready. Now add it to a page.", not "On sale".

## 2.3 Banned everywhere a buyer, seller or fan reads

The test's list today (`app/src/lib/selling-copy.test.ts:40-58`) plus new ones:

| Word or pattern | Why | Say |
|---|---|---|
| beta, wait list | Levuche is live | |
| approv… | We don't approve people | says yes |
| Buildbase | Not the reader's business | |
| Stripe Connect, merchant of record, platform fee | Jargon, wrong promise | Levuche's fee |
| donat…, charit… | A tip isn't a gift to a cause | tip, support |
| subscri… | | membership; "said yes to your news" |
| mailing list, newsletter, marketing | | news |
| pack, for a creator's product | Levuche's own section packs only | product |
| customer, client, vendor, merchant | | buyer, seller |
| store, shop, storefront, marketplace | M22, glossary | the seller's name, site. Allowed: "shop helper", "Shipping", "your shop elsewhere" (one that isn’t on Levuche) |
| chargeback | | bank dispute |
| ticket, for help | It means an event ticket | request |
| appointment, session, for a call | | call, booking |
| post, postage, posting, for a parcel | British | send, shipping, "proof that you sent it" |
| refunded, before the refund settled | Not true yet (M70) | is being sent |
| for ever, forever, always yours, never sell again (whole words: "for every" is fine) | Nobody can promise it (M92, 00-master 6.1) | as long as Levuche runs · without our team’s help |
| custom work | | service, service order |
| cancelled, cancelling, colour, licence, recognise | American spelling | canceled, canceling, color, license, recognize |
| Wise, wire, "paid through Stripe", to a fan | PayPal only (M14) | PayPal |
| your account password, change your password | Nobody has one | sign out everywhere |
| contact support, with no address | | write to us at levuche.com/contact |
| refund guaranteed, protected, secure, safe, as a promise | | say what happens |
| unfortunately, sorry for any inconvenience, oops | Filler | say what happened |
| kindly, valued | Filler | |

**Buyer and fan words only, also banned**: Stripe, payout, review (of a seller), suspended, restricted, terminal, reconcile, ID, token, session.

**Exempt**: Stripe's own agreement sentence (`STRIPE_AGREEMENT_SENTENCE`), Levuche's section packs, legal texts, staff screens (SS-29), and what people typed.

---
# 3. All messages

**Sender.** BB = BuildBase, from its own event, template in BuildBase (Messaging > Templates), words kept in `design/brand/email/html/content/<template>.md`. LV = Levuche, through `sendTransactionalEmail` with a template id (`app/src/lib/transactional-email.ts:77`), words kept in the same folder. "new" = the template or event doesn't exist yet. "No email" rows are there so nobody builds one.

**Off** = can be turned off by its reader. **Key** = sent once for each value. `{to}` is the reader's person id, or `guest`. These keys are the ones used: BuildBase claims them in `marketplace_notices` (C6), Levuche in `notices` or `service_mails` (C43). Where a key names no reader and several people get the message, the reader's id is added at the end. `{closing}` is `<seller id>:<windDown.requestedAt in milliseconds>`, the id of the row in `site_closings` (31 4.4), so two sites closed in one millisecond never share it and a second close after an undo is told again. **Trigger** names the event of 30-api 6.2 when there is one; 3.6 says where they are all listed.

**Families.** An id without its letter means all of them: B-35 = B-35, B-35b · B-45 = B-45, B-45b · B-55 = B-55, B-55b · B-56 = B-56a to B-56d · B-57 = B-57, B-57b · F-11 = F-11a to F-11c · S-16 = S-16a, S-16b · S-71 = S-71a, S-71b · S-72 = S-72a, S-72b.

**Why this split (M9):** money, orders, disputes, payouts, requests, messages, fans and accounts happen in BuildBase, which retries and logs every send. Levuche sends only what BuildBase can't know: service order steps, closing, a product that stopped selling, its own pause, site and terms notices (sellers' and fans'), fans who ask or join, the sign-in link of one seller, and sellers' news. This replaces 07 §5.1's table.

## 3.1 Buyer

| Id | Name | Phase | Sender, template | Trigger | Off | Key | Not sent when |
|---|---|---|---|---|---|---|---|
| B-01 | Order paid, or free download | 1 | BB `order-receipt`, changed | `order.paid` | no | `receipt:{orderId}` | Not paid yet. A deposit: B-41 goes, and B-01 follows the last part |
| B-02 | Refunded in full | 1 | BB `order-refunded`, new (C7, `buying:refund`) | `order.refund_settled`, `full: true` (M70). Never `order.refunded`: that one goes while the bank still works on it | no | `refund:{refundId}:buyer` | B-04, B-05, B-34 or B-44 says it (4.1, "One refund, one email"). Several refunds of one order in parts: one email when the last has settled, with the sum; if one is still on its way after 10 minutes, B-03 for what has settled, then one more for the rest (4.1). Money taken by the bank: there is no refund |
| B-03 | Refunded in part | 1 | BB `order-partly-refunded`, new (C7, `buying:refund_part`) | `order.refund_settled`, `full: false` | no | same | same |
| B-04 | Address outside where it ships | 1 | BB `order-shipping-refused` | `order.refunded` with `refund.refusal`, for the address | no | `receipt:{orderId}` | |
| B-05 | Not sold where the buyer is | 1 | BB `order-country-refused` | `order.refunded` with `refund.refusal`, for the country | no, own notice id | `receipt:{orderId}` | |
| B-06 | On its way | 1 | BB `order-shipped` | `shipment.sent`, once for each parcel, the second one and one sent again too (`order.shipped` goes only once an order and sends nothing); `shipment.updated` for its forms "New tracking" and "It hasn’t gone yet" (C52) | no | `parcel:{shipmentId}:sent`; the forms: `parcel:{shipmentId}:tracking:{trackingChangedAt}`, `parcel:{shipmentId}:undone` | The parcel has no buyer email |
| B-07 | Delivered | 1 | BB `order-delivered` | `shipment.updated`, all delivered | no | `delivered:{orderId}` | Already refunded in full |
| B-08 | Late to send | 1, before goods open in production (M57) | BB `order-delayed`, new | `order.late_told` (C30) | no | `late:{orderId}:{newDate}` | Sent, canceled or refunded |
| B-09 | A refund didn't arrive | 1 | BB `buying-refund-failed`, new (C7, `buying:refund_failed`) | `order.refund_failed` (Stripe says `failed` or `canceled`), when the buyer was told the money comes: B-02, B-03, B-04, B-05, B-15, B-34 or B-44 went, or SB-05 said "is being sent" for a day; its form "Paid another way" on the seller’s press (C53), also when no refund was ever made (`order.settled_outside`: Stripe ended the account, or the payment is too old) | no | `refund:{refundId}:failed`; the form: `refund:{refundId}:outside`, without a refund `order:{orderId}:outside:{at}` | Nobody told the buyer yet, and a new try is running |
| B-10 | We have your request | 3 | BB `request-received`, new (C10) | `order_request.created` | no | `request:{id}:opened` | Text added to an open request. A plain question. `openedVia: 'system'`: the buyer didn't ask (SB-05b says why it's there) |
| B-11 | Seller said yes to a refund | 3 | No email of its own | | | | B-02 or B-03 goes, with the line in it |
| B-12 | Seller said no | 3 | BB `request-declined`, new | `order_request.updated`, to `declined`, also from `accepted` when a return came back and the seller turns the refund down | no | `request:{id}:declined:{n}` | |
| B-13 | Seller, or Levuche, asks something back | 3 | BB `request-question`, new; from Levuche with the flag `levucheAsks` | `order_request.updated`, to `waiting_buyer`; staff's `/ask-buyer` (C10) | no | `request:{id}:question:{eventId}` | |
| B-14 | 7 days, no answer | 3 | BB `request-overdue`, new | `order_request.due`, step `late` | no | `request:{id}:overdue` | Answered, taken back, on hold |
| B-15 | Levuche's answer | 3 | BB `request-decided`, new | `order_request.updated`, from `escalated` to `resolved` by staff (C10 `decide`) | no | `request:{id}:decided` | |
| B-16 | On hold, bank is looking | 3 | BB `request-on-hold`, new | `order_request.updated`, to `on_hold` | no | `request:{id}:hold:{disputeId}` | No request was open. The bank only asks (`inquiry: true`): that holds nothing (M68) |
| B-17 | Closed, no reply from you | 3 | BB `request-closed`, new | `order_request.updated`, to `resolved` with `no_reply`, after 14 days in `waiting_buyer` | no | `request:{id}:no_reply` | |
| B-18 | Levuche looks at your request | 3 | BB `request-escalated`, new | `order_request.escalated`; the words by its `why`: `buyer`, `not_done`, `seller_closed` | no | `request:{id}:escalated` | |
| B-19 | Request is open again | 3 | BB `request-reopened`, new | `order_request.updated`, from `on_hold` back to live | no | `request:{id}:resumed:{disputeId}` | The dispute was lost by the seller |
| B-20 | New message | 3 | BB `message-to-buyer`, new | `message.created` by the seller | no | once until read, per thread | The buyer has the thread open. B-13 says it |
| B-21 | Files sent again | 3 | BB `order-redelivered`, new | `order_request.updated`, to `resolved` with `redelivered` | no | `redeliver:{requestId}` | |
| B-22 | You took back your request | 3 | BB `request-withdrawn`, new | `order_request.updated`, to `withdrawn` | no | `request:{id}:withdrawn:{n}` | |
| B-23 | You said you'll wait · You said you sent it back | 1 · 3 | BB `order-link-press`, new (security) | `order.late_answered` with `do: 'wait'` (C30) · `return.updated` after the buyer's `/sent` (C10) | no | `press:{orderId}:wait:{promisedBy}` · `press:{returnId}:sent` | |
| B-24 | Your invoice, by email | 1 | BB `order-invoice`, new (C27, M64) | The press **Email me the invoice** on SB-05: `POST GUEST/orders/{id}/invoice/send` | no | none: each press sends one, 3 a day an order | No invoice can be made: SB-05 says so |
| B-25 | Return accepted | 3 | BB `return-approved` | `return.updated` to `approved` | no | `return:{id}:approved` | |
| B-26 | Return refused | 3 | No email of its own | | | | B-12 with the return words |
| B-27 | Return arrived | 3 | BB `return-received`, new | `return.updated` to `delivered` | no | `return:{id}:received` | Refunded in the same hour |
| B-28 | Return refunded | 3 | No template of its own | `order.refunded` naming a return | | | B-02 or B-03 goes, with the flag `afterReturn`. Where 30-api says B-28, this is it |
| B-29 | Send it back by {day} | 3 | BB `return-due`, new | `order_request.due`, step `send_back`, 3 days before `sendBy` | no | `return:{id}:due` | Sent, taken back, on hold |
| B-30 | Booked | 1 | B-01 | | | | |
| B-31 | Call reminder | 1 | BB `booking-reminder` | The reminder job (30-api 7), no event: one day and one hour before, as the calendar's settings say | no | `booking:{id}:remind:{start}:{step}` | Canceled, moved, started, booked less than 3 hours before the reminder |
| B-32 | You moved it | 1 | BB `booking-moved-by-buyer`, new | `booking.rescheduled`, `movedBy` the buyer | no | `booking:{id}:moved:{start}` | |
| B-33 | Seller moved it, or a new way to join | 1 | BB `booking-moved-by-seller`, new | `booking.rescheduled`, `movedBy` the seller. `booking.updated` with `joinChanged: true`, for each confirmed call that starts within 24 hours (C36). Its line on canceling goes live with C36 (M41) | no | `booking:{id}:moved:{start}` · `join:{bookingId}:{hash of the link}` | |
| B-34 | Booking canceled | 1 | BB `booking-canceled-buyer`, new | `booking.cancelled`, also when a full refund canceled it (M40) | no | `booking:{id}:canceled` | |
| B-35 | The seller missed the call | 3 | BB `booking-missed`, new | `booking.updated` with `seller_missed` (C55): the seller pressed "I missed it" on SS-11 | no | `booking:{id}:missed` | |
| B-35b | Last days to choose, after a missed call | 3 | BB `booking-missed-due`, new | The hourly pass, 3 days before `chooseBy` | no | `booking:{id}:missed:due` | Chosen, refunded |
| B-41 | Deposit paid | 1 | LV `service-order-received` | `order.part_paid`, the first part | no | `service:{orderId}:received` | Paid in full (B-01) |
| B-42 | Work started | 1 | No email; order page | | | | |
| B-43 | Service order ready | 1 | LV `service-order-ready` | Seller delivers | no | `service:{orderId}:ready:{n}` | A replaced file |
| B-44 | Couldn't take the order | 1 | LV `service-order-declined` | Seller turns it down | no | `service:{orderId}:declined` | |
| B-45 | Pay the rest | 1 | LV `service-order-pay-rest` | `order.part_failed` | no | `service:{orderId}:rest:{partId}` | Paid meanwhile |
| B-45b | Two days left to pay the rest | 1 | LV `service-order-rest-due`, new | Nightly, 2 days before the part's `graceUntil` (C60) | no | `service:{orderId}:rest:{partId}:due` | Paid, refunded |
| B-46 | Late | 1 | No email; order page | | | | |
| B-47 | Rest paid | 1 | B-01 | `order.paid`, all parts paid | | | |
| B-50 | Site is closing | 1 | LV `site-closing-buyers`, new (C43) | 24 hours after the owner pressed Close | no | `closing:{siteId}:{closing}:{buyerKey}` | Closing was undone in those 24 hours. Only free downloads. All refunded. Blocked. No paid order in 12 months and nothing open |
| B-51 | Site is closed | 1 | No email; SB-05, SB-11 | | | | |
| B-52 | Seller's contact changed | 1 | No email; SB-05 shows the new one | | | | |
| B-55 | New link to your order | 1 | BB `order-link-replaced`, new (C12) | `order.link_replaced` | no | `link:{orderId}:{version}` | It came with B-56c, B-57 or B-55b |
| B-55b | New links to all your orders | 3 | BB `order-links-replaced`, new (C12) | `POST ME/orders/links/replace-all` | no | `links:{userId}:{at}` | No order's link changed |
| B-56a | Confirm this email | 3 | BB `buyer-email-confirm`, new (C13) | `order.buyer_change_asked` | no | `buyer-email:{changeId}:new` | |
| B-56b | Email change, to the old address | 3 | BB `buyer-email-changing`, new (C13, M60) | `order.buyer_change_asked`, the same moment | no | `buyer-email:{changeId}:old` | The order's receipt bounced: the old address can't be reached |
| B-56c | Receipt at the new address | 3 | B-01 with one more line | `order.buyer_changed`: 72 hours after the change was asked for, once the new inbox confirmed; at once only when the receipt had bounced (M60) | no | `receipt:{orderId}:{linkVersion}` | |
| B-56d | The order has moved, to the old address | 3 | BB `buyer-email-moved`, new (C13) | `order.buyer_changed`, the same moment | no | `buyer-email:{changeId}:moved` | The old address bounced |
| B-57 | Email change stopped, or put back | 3 | BB `buyer-email-kept`, new (C13) | `order.buyer_change_stopped`, before the move or within 30 days after it | no | `buyer-email:{changeId}:stopped` | |
| B-57b | The order went back, to the new address | 3 | BB `buyer-email-put-back`, new (C13) | `order.buyer_change_stopped`, after the move | no | `buyer-email:{changeId}:back` | It was stopped before the move |
| B-70 | News from a seller | 1, live | LV, no template | Seller sends it | yes | `news:{emailId}:{buyerKey}` | No yes. A stop. Refunded. Site offline or closing |
| B-80 to B-88 | Memberships | 5 | BB `item-subscription-*`, changed | see 4.8 | no | `membership:{subId}:{step}:{period}` | see 4.8 |
| B-90 to B-93 | Tickets | 5 | BB `ticket-*`, new | see 4.9 | no | `ticket:{orderId}:{step}` | see 4.9 |
| B-95 | Course bought | 5 | B-01 | | | | |
| B-96 | New lesson | 5 | BB `course-lesson-new`, new | `course.lesson_added` | yes, starts off | `lesson:{lessonId}:{grantId}` | |
| B-99 | Withdrawal received (EU, UK) | 6 | BB `withdrawal-received`, new | `order_request.created`, kind `withdrawal` | no | `withdrawal:{requestId}` | Never held back |

## 3.2 Seller

| Id | Name | Phase | Sender, template | Trigger | Reader | Off | Key | Not sent when |
|---|---|---|---|---|---|---|---|---|
| S-01 | New sale | 1 | BB `selling-sale`, new (C6) | `order.paid`, total above 0 | owner, admins | yes | `sale:{orderId}:{to}` | S-02, S-03 or S-04 says it. B-04, B-05 |
| S-01b | Several sales | 1 | BB `selling-sales-sum`, new | More than 30 in an hour, or the reader chose Once a day | same | yes | `sales:{sellerId}:{hour or day}:{to}` | None left to tell |
| S-01c | Free downloads and calls | 1 | BB `selling-free-sum`, new | Daily, 07:00 UTC | same | yes, starts off | `free:{sellerId}:{day}:{to}` | None that day |
| S-02 | New order to send | 1 | BB `selling-to-ship`, new (C6 `selling:to_do`) | `order.paid` with goods, `selling:to_do` | owner, admins, shop helper | no | `toship:{orderId}:{to}` | Address refused (B-04) |
| S-02b | Not sent yet | 1 | BB `selling-to-ship-due`, new (C6 `selling:to_do_due`) | The daily shipping job: 2 days before the day to send, and that day | same | no | `toship:{orderId}:due:{step}` | Sent, refunded, canceled. The bank has taken the money (an open dispute, not an inquiry): then the order is held |
| S-03 | New booking | 1 | BB `selling-booking`, new (C6 `selling:booking`, in place of `booking-new`) | `booking.confirmed` | same | no | `booking:{id}:new` | |
| S-03b | Buyer moved it | 1 | BB `booking-moved-seller`, new | `booking.rescheduled`, `movedBy` the buyer | same | no | `booking:{id}:moved:{start}:s` | The seller did it |
| S-03c | Buyer canceled it | 1 | BB `booking-canceled-seller`, new | `booking.cancelled` by the buyer | same | no | `booking:{id}:canceled:s` | The seller did it |
| S-03d | Two bookings at one time | 1 | BB `booking-overlap`, new | `booking.confirmed` with `overbooked: true` | same | no | `booking:{id}:overlap` | One was moved or canceled |
| S-04 | New service order | 1 | LV `service-order-new` | `order.paid` or `order.part_paid` | same | no | `service:{orderId}:new` | |
| S-04b | Service order due | 1 | LV `service-order-due` | Nightly, 2 days before | same | no | `service:{orderId}:due` | Delivered, refunded |
| S-04c | Service order late | 1 | LV `service-order-late` | Nightly, the day after | same | no | `service:{orderId}:late` | same |
| S-04d | Rest paid | 1 | LV `service-order-paid` | `order.paid`, after parts | owner, admins | no | `service:{orderId}:paid` | Paid in one go |
| S-04e | Rest refused | 1 | LV `service-order-refused` | `order.part_failed`; and when the last day passed without the money (`ended`) | owner, admins | no | `service:{orderId}:refused:{partId}`, `:ended` | |
| S-07 | Refund sent | 1 | BB `selling-refund`, new (C6) | `order.refund_settled` (M70) | owner, admins, not who pressed | yes | `refund:{refundId}:{to}` | S-03c or S-36 says it |
| S-08 | Refund didn't go through | 1 | BB `selling-refund-failed`, new (C6) | `order.refund_failed`: refused at once, or days later (C7) | owner, admins | no | `refund:{refundId}:failed:{to}` | "I paid them another way" was pressed for it |
| S-10 | A buyer asks for something | 3 | BB `selling-request`, new (C6, C10) | `order_request.created` | owner, admins, shop helper | no | `request:{id}:opened:{to}` | |
| S-11 | Day 3 | 3 | BB `selling-request-reminder`, new | `order_request.due`, step `day3` | same | no | `request:{id}:d3:{to}` | Not `open` any more |
| S-12 | Day 6 | 3 | same template | `order_request.due`, step `day6` | same | no | `request:{id}:d6:{to}` | same |
| S-13 | 7 days passed | 3 | BB `selling-request-overdue`, new | `order_request.due`, step `late` | same | no | `request:{id}:overdue:{to}` | same |
| S-14 | Taken back | 3 | No email; Inbox | | | | | |
| S-15 | New message | 3 | BB `message-to-seller`, new | `message.created` by the buyer | same | yes | once until read, per thread | The Inbox thread is open. S-10 says it |
| S-16a | A return is on its way | 3 | BB `selling-return-sent`, new | `return.updated`, after the buyer's `/sent` (C10) | same | no | `return:{id}:sent:{to}` | |
| S-16b | A return arrived, refund it | 3 | BB `selling-return-arrived`, new | `return.updated` to `delivered`, by tracking | same | no | `return:{id}:arrived:{to}` | A teammate marked it by hand |
| S-17 | Email change stopped, or put back | 3 | BB `selling-buyer-email-kept`, new (C13) | `order.buyer_change_stopped` | who asked, owner | no | `buyer-email:{changeId}:stopped:{to}` | The buyer asked for the change, and it was stopped before the move |
| S-18 | You said yes, not done yet | 3 | BB `selling-request-unfinished`, new (C10) | `order_request.due`, step `do`, once a day for 3 days | owner, admins | no | `request:{id}:undone:{day}` | Done |
| S-19 | Levuche is looking at a request; asks you; decided | 3 | BB `selling-request-escalated`, `selling-request-asked`, `selling-request-decided`, new | `order_request.escalated`; C10 `note` with `tellSeller`; `order_request.updated`, from `escalated` to `resolved` | owner, admins | no | `request:{id}:escalated:{to}`, `:asked:{noteId}:{to}`, `:decided:{to}` | |
| S-20 | Bank dispute opened | 1 | BB `selling-dispute-opened`, new (C6) | `dispute.evidence_due`, stage opened | owner, admins | no | `dispute:{id}:opened:{to}` | |
| S-21 | Last days to answer | 1 | BB `selling-dispute-due`, new | `dispute.evidence_due`, stage reminder, 72 hours before | same | no | `dispute:{id}:due:{to}` | Something was sent, it's closed, or S-20 went less than 24 hours ago |
| S-22 | Answer sent to the bank | 1 | No email; SS-20 | | | | | |
| S-23 | Won | 1 | BB `selling-dispute-won`, new | `order.disputed`, won | same | no | `dispute:{id}:closed:{to}` | |
| S-24 | Lost | 1 | BB `selling-dispute-lost`, new | `order.disputed`, lost | same | no | same | |
| S-25 | Let it go | 1 | No email; S-24 follows | | | | | |
| S-30 | Payout on its way | 1 | BB `selling-payout-sent`, new | `payout.created` | owner | yes, starts off | `payout:{id}:sent` | |
| S-31 | Payout failed | 1 | BB `selling-payout-failed`, new (C6) | `payout.failed` | owner, admins | no | `payout:{id}:failed:{to}` | |
| S-32 | Stripe needs details, is still checking, or refused | 1 | BB `selling-details-needed`, new (C6 `selling:details_due`) | Stripe's needs with a date: 14 and 3 days before it. Still checking 24 hours after the details went. Refused: `seller.status_changed` | owner | no | `seller:{id}:details:{dueBy}:{step}` | |
| S-33 | Can't take orders | 1 | BB `selling-stopped`, new (C6 `selling:status`) | `seller.status_changed`, can't sell | owner, admins | no | `seller:{id}:stopped:{changedAt}` | Reason is ours (S-35), new terms not agreed (S-61), closing (S-40), owner gone (S-44) |
| S-34 | Can take orders: first time, or again | 1 | BB `selling-resumed`, new | `seller.status_changed` to selling | same | no | `seller:{id}:resumed:{changedAt}` | First time and Stripe was done while the owner was on SS-02 |
| S-35 | Levuche paused selling | 1 | LV `site-selling-paused`, new (C24) | Staff paused the seller with `SRV/sellers/{id}/pause`; the words are its `noticeText` | same | no | `site:{siteId}:paused:{at}` | |
| S-36 | Levuche refunded your sale | 1 | BB `selling-refund-by-levuche`, new (C6 `selling:refund_by_levuche`) | `order.refund_settled`, `refund.by.type` is Levuche | owner, admins | no | `refund:{refundId}:{to}` | |
| S-37 | Bank account changed | 1 | BB `selling-bank-changed`, new (C6 `selling:bank_changed`), made from Stripe's `account.external_account.*` | `seller.bank_changed` | owner, admins | no | `seller:{id}:bank:{changedAt}` | |
| S-38 | A product stopped selling | 1 | LV `site-product-stopped`, new (D21, C50) | C50's hourly check, or the buy page refuses for a reason only the seller can fix | owner, admins | no | `stopped:{siteId}:{blockId}:{reason}:{day}` | S-33 or S-35 covers it. Told in the last 7 days |
| S-39 | Confirm the email buyers write to | 1 | BB `seller-contact-code`, new (C27) | `PUT WS/selling/contact` with a new address | that address | no | none; 3 a day a site | The address is the owner's own sign-in email, which counts as confirmed |
| S-40 | You started closing | 1 | LV `site-closing`, new | Close pressed | owner, admins | no | `closing:{closing}:started:{to}` | |
| S-41 | Still open | 1 | LV `site-closing-open`, new | Day 7, 14, 21, 28, then every 30 days | owner; the admins when the owner is gone | no | `closing:{closing}:open:{day}:{to}` | Nothing they must do: only things with "Nothing for you to do" are left |
| S-42 | Closed for good | 1 | LV `site-closed`, new | `seller.closed` (M8) | owner, admins | no | `closing:{closing}:closed:{to}` | |
| S-43 | Closing undone | 1 | LV `site-closing-undone`, new | Undo pressed | owner, admins | no | `closing:{closing}:undone:{to}` | |
| S-44 | Site stopped, its owner is gone | 1 | LV `site-owner-gone`, new (C1) | Reason `owner_deleted`, `workspace_deleted`, `owner_blocked` | admins; the owner's email if it still exists | no | `site:{siteId}:owner-gone:{to}` | Nobody left to read it: L-04 |
| S-50 | A fan waits for a yes | 2 | LV `fan-waiting` | `affiliate.joined`, needs a yes | owner, admins | no | `fan:{affiliateId}:waiting` | Already answered |
| S-51 | A fan joined | 2 | LV `fan-joined`, new | `affiliate.joined`, open program | owner, admins | yes | `fan:{affiliateId}:joined` | |
| S-52 | A removal, looked at | 2 | BB `selling-fan-reviewed`, new | `affiliate.share_decided` (C35) | owner, admins | no | `fan:{affiliateId}:reviewed` | |
| S-55 | Buyers list downloaded | 3 | BB `selling-buyers-exported`, new (C20) | `export.buyers_made` | owner, and who made it | no | `export:{exportId}:{to}` | |
| S-60 | Seller terms change | 1 | LV `seller-terms-change`, new | At least 30 days before | owner | no | `terms:{version}:{siteId}` | Already agreed |
| S-61 | Terms changed, not agreed: the day, a week left, stopped | 1 | LV `seller-terms-due`, new | The day itself (`day`), 7 days before selling stops (`week`), and 30 days after the terms started (`stopped`, M79) | owner; `stopped` also the admins | no | `terms:{version}:{siteId}:{step}` | Agreed |
| S-62 | Who set up selling left | 1 | LV `seller-holder-gone`, new | That person loses access | owner, admins | no | `holder:{siteId}:{at}` | |
| S-70 | You're offered a site | 4 | BB `ownership-offered`, new (C18) | `workspace.owner_offer`, made | the person offered | no | `handover:{offerId}:offered` | |
| S-71a | Done, to the old owner | 4 | BB `ownership-accepted`, new | `workspace.owner_changed` | old owner | no | `handover:{offerId}:accepted` | |
| S-71b | Done, to the team | 4 | BB `ownership-team`, new | same | everyone else on the team | no | `handover:{offerId}:team:{to}` | |
| S-72a | Offer ended | 4 | BB `ownership-ended`, new | `workspace.owner_offer`, declined, or 7 days passed | owner | no | `handover:{offerId}:ended` | |
| S-72b | Offer taken back | 4 | BB `ownership-withdrawn`, new | `workspace.owner_offer`, taken back | the person offered | no | `handover:{offerId}:withdrawn` | |
| S-73 | You offered your site | 4 | BB `ownership-offer-sent`, new | `workspace.owner_offer`, made | owner | no | `handover:{offerId}:sent` | |
| S-74 | It's your site now | 4 | BB `ownership-new-owner`, new | `workspace.owner_changed` | new owner | no | `handover:{offerId}:new` | |

Buyers with something open get B-50 with its handover words; fans get F-15.

**Names used elsewhere.** 12-flows' gaps: G-01 is S-18 · G-02 is B-17 · G-03 is B-09 · G-04 is S-19, with its "asks you" form · G-05 is S-32 · G-06 is A-12 · G-07 is S-70 to S-74 and B-50 · G-08 and G-09 are B-88 · G-10 is B-56a. Where a flow sends S-15 for "They asked Levuche to look", S-19 goes. Where it sends S-33 for one product's missing policy or rate, S-38 goes.

## 3.3 Fan

All from BuildBase, but F-16 from Levuche, which keeps the terms and who agreed. "Off" only for F-07. {seller} is the program's seller; for Levuche's own program it is "Levuche". Event names as 30-api 6.2.

| Id | Name | Phase | Template | Trigger | Key | Not sent when |
|---|---|---|---|---|---|---|
| F-01 | Invited | 2 | `affiliate-invited` | Seller invites | `fan-invite:{id}` | |
| F-02 | Joined, here's your link | 2 | `affiliate-approved` | `affiliate.joined`, row `active` | `fan:{id}:in` | |
| F-02b | You asked to join | 2 | `affiliate-asked`, new | `affiliate.joined`, row `pending` | `fan:{id}:asked` | |
| F-03 | Seller said yes | 2 | `affiliate-approved` | `affiliate.approved` | `fan:{id}:in` | |
| F-04 | Seller said no | 2 | `affiliate-refused`, new | `affiliate.status_changed`, refused while waiting | `fan:{id}:refused` | |
| F-05 | Paused, by the seller or for the terms | 2 | `affiliate-paused`, new | `affiliate.status_changed`; the words by `pausedFor`: `seller`, `terms` (C15, C35) | `fan:{id}:paused:{at}`; `terms`: `fan-terms:{version}:{userId}:paused`, one email for all programs | |
| F-05b | Started again | 2 | `affiliate-resumed`, new | same | `fan:{id}:resumed:{at}` | They agreed to the terms themselves: SB-20 said it |
| F-06 | Removed | 2 | `affiliate-removed`, new | same | `fan:{id}:removed` | |
| F-06b | What Levuche decided | 2 | `affiliate-reviewed`, new | `affiliate.share_decided` | `fan:{id}:reviewed` | Nothing was unpaid |
| F-07 | Your sales counted | 2 | `commission-earned` | Daily sum of `commission.created` | `earned:{userId}:{day}` | Turned off. None that day |
| F-08 | Taken back | 2 | `commission-reversed`, new | `commission.reversed` | `reversed:{commissionId}` | The share was never told (F-07 not sent yet). A ban voided it: F-06 says it |
| F-09 | We sent your money | 2 | `affiliate-payout-paypal` | `commission.paid` | `payout:{payoutId}` | |
| F-10 | Confirm your PayPal email | 2 | `affiliate-destination-confirm` | `affiliate.payout_destination_asked`, and `…/resend` (C14) | `paypal:{changeId}:confirm:{n}` | |
| F-11a | You asked to change it, or to add one | 2 | `affiliate-destination-pending`, new | same | `paypal:{changeId}:asked` | |
| F-11b | It changed | 2 | `affiliate-destination-changed` | `affiliate.payout_destination_changed`, the first address too | `paypal:{changeId}:done` | |
| F-11c | To the old PayPal email | 2 | `affiliate-destination-old`, new | `affiliate.payout_destination_changed` | `paypal:{changeId}:old` | There was no old one, or it is the account's own email |
| F-12 | Payment came back | 2 | `affiliate-payout-returned`, new | `affiliate.payout_returned` | `payout:{payoutId}:returned` | |
| F-13 | Money waits: no PayPal email, or details missing | 2 | `affiliate-destination-missing`, new | First share ready, then every 90 days; the words by `nextPayout.why`: `no_address`, `country`, `tax_form` (C14, M77) | `paypal-missing:{userId}:{n}` | Nothing is missing any more |
| F-14 | Your share changes | 2 | `affiliate-rate-changed`, new | `affiliate_program.rate_changed` | `rate:{programVersion}:{id}` | |
| F-15 | Program or site closed | 2 | `affiliate-program-closed`, new | `affiliate_program.closed`: `site_closing`, 24 hours after the press as B-50, or `program_ended` | `program:{programId}:closed:{id}` | |
| F-16 | The terms change | 2 | LV `affiliate-terms-change`, new (M9) | At least 30 days before (FL-27) | `fan-terms:{version}:{userId}`: one email for every program under the same terms (M80) | |
| F-17 | PayPal change stopped | 2 | `affiliate-destination-kept`, new | `affiliate.payout_destination_kept`: C14 `…/keep`, or the link ran out | `paypal:{changeId}:kept` | |

`affiliate-tier-reached` and `affiliate-payout-sent` stay off: Levuche offers no tiers and pays only by PayPal.

## 3.4 Account

| Id | Name | Phase | Sender, template | Trigger | Key | Not sent when |
|---|---|---|---|---|---|---|
| A-01 | Sign-in code | 2 | BB `sign-in-code` | A code is asked for | none; at most 5 an hour to one address | |
| A-02 | Sign-in link to one seller | 1, live on dev | LV `category: auth`, no template | Asked on SB-08 | `access:{linkId}` | This email bought nothing there and shares nothing there |
| A-03 | New sign-in | 2 | BB `new-device-login`. `account-login` stays off for the buyer client | `user.new_device_login` | `login:{sessionId}` | First sign-in ever |
| A-04 | Welcome | 2 | BB `welcome`, only for the creator client | New account | | **Always off for buyers and fans** |
| A-05 | Add an email: the code | 4 | BB `email-add-code`, new (C16) | Asked | same limits as A-01 | |
| A-05b | That email is already used | 4 | BB `email-add-taken`, new | Asked for an address with its own account | same | |
| A-06 | An email was added | 4 | BB `email-added`, new | `user.email_added`; to every other address | `email:{id}:added` | |
| A-07 | Main email changed | 4 for the buyer site (SB-40); the dashboard's own change of email as today | BB `email-changed` | `user.email_changed`; to the old one and the new one | `email:{changeId}` | |
| A-08 | An email was removed | 4 | BB `email-removed`, new | `user.email_removed`; to it and to the main one | `email:{id}:removed` | |
| A-09 | Account will be deleted | 2 | BB `account-deletion-asked`, new (C21) | `user.deletion_scheduled` | `delete:{requestId}` | |
| A-10 | Account deleted | 2 | BB `account-deleted`, new | `user.deleted`, sent before the address goes. After it the address is wiped from the sent-email records too (M82) | `delete:{requestId}:done` | |
| A-11 | Couldn't delete yet | 2 | No email; SB-36 | | | |
| A-12 | Your copy is ready | 2 | BB `data-export-ready`, new (C21) | `user.export_ready` | `export:{exportId}` | |
| A-13 | You kept your account | 2 | BB `account-deletion-canceled`, new | `user.deletion_cancelled` | `delete:{requestId}:kept` | |

**"This wasn't me."** These carry a link that works without a sign-in, once, and names its row by id, so nothing has to be searched for: A-06, A-07 `/account/emails/undo?u=<id>&token=…`, 72 hours (C16) · B-56b, B-56d `/order/email?order=<id>&stop=…`, until 30 days after the move (C13, M60) · B-22 `/order/undo-withdraw?order=<id>&token=…&request=<rid>`, 7 days · F-11a, F-11b `/earnings/paypal/stop?p=<id>&token=…`, until 72 hours after the change (C14). Each opens a page with one button; opening it changes nothing. A-03, A-09, A-12 and F-11a send the reader to a sign-in first, because the inbox is still theirs.

## 3.5 Levuche's team

To the support address. Plain text, no names, no buyer's or seller's words. The BB rows have no design file: their words (4.21) stand as BuildBase's own default templates in S/setup/emailTemplates/defaults.ts, written by the contract that sends them (L-05: C7, Release 1).

| Id | Name | Phase | Sender | Trigger | Key |
|---|---|---|---|---|---|
| L-01 | A request reached us | 3 | BB | `order_request.escalated`; again once after 3 days without an answer from us | `request:{id}:l01`, `:l01:late` |
| L-02 | Emails near today's limit | 1 | BB | `email.near_limit`, 80% sent | `limit:{day}` |
| L-03 | A removed fan has unpaid shares | 2 | BB | `affiliate.status_changed` to `banned`, with money unpaid | `fan:{id}:l03` |
| L-04 | A site can't close | 1 | LV | Open for 30 days, or no owner left | `closing:{closing}:l04:{month}` |
| L-05 | Money came in that fits no order | 1 | BB | `order.payment_mismatch` (C7) | `mismatch:{paymentId}` |
| L-06 | "This wasn't me" after it was done | 2 for PayPal, 3 for orders | BB | `order.buyer_change_late`: over 30 days after the move · the PayPal stop link after its 72 hours (C14) | `buyer-email:{changeId}:l06`, `paypal:{changeId}:l06` |
| L-07 | An email couldn't be sent | 1 | BB | `email.failed`: a buyer, dispute or payout message failed for good | `failed:{key}` |
| L-08 | A seller of goods nears the large-seller numbers | built when asked for (M96), at the latest once goods sell | BB | The hourly count: sales of goods to US buyers in 12 months, against the law's numbers for large sellers | `large-seller:{sellerId}:{year}` |
| L-09 | The fans' balance is short | 2 | BB | The daily check: what fans are owed, by currency, against the money kept apart (M78) | `fans-short:{day}:{currency}` |

## 3.6 What makes each one go

30-api.md 6.3 names the event, or the call, and the contract of every message, and C6, C7 and C35 the notice ids that switch one off. The Trigger column here says the same in short; the event names are those of 30-api 6.2, letter for letter. A script compares the two: each id marked BB or LV here stands in one row there, and each event named here is in 6.2.

An event only starts a send. The sender reads the thing again first (1.3 rule 7).

---
The names this file counts on since the first review: `order.refund_settled` (M70; offered to endpoints too, Levuche never ticks it), and inside BuildBase only `order.late_answered` (C30), `order_request.due` with the step `send_back` (C10), `booking.updated` with `joinChanged` (C36). The new calls that send: `…/invoice/send` (C27), `…/ask-buyer` (C10), `…/links/replace-all` (C12), `…/payout-destination/stop` (C14).

# 4. Every email in full

Each block is the source for `content/<template>.md`: subject, preview line, title, body, one button, second links. The footer is the group's in 1.8 unless said. After the block: its fields that aren't in 4.0, and what each optional block needs.

## 4.0 Fields used in many emails

| Field | What | Example |
|---|---|---|
| `{seller}` | Seller's name on screens | Desi Origins |
| `{siteName}`, `{siteAddress}` | Same name; the address without https:// | desiorigins.levuche.page |
| `{sellerEmail}`, `{sellerAddress}` | The confirmed contact (1.4); address may be empty | hello@example.com |
| `{legalName}` | Legal or business name kept with the order (`sellerAtSale`, M76); empty when it's the same as the seller's name | Asha Rao Studio |
| `{product}` | Title, cut at 40 in a subject, whole in the body | Origins reel templates |
| `{orderNumber}`, `{orderDate}` | 1.2 | 7F3A91C2, 8 December 2026 |
| `{total}`, `{refund}`, `{paid}`, `{left}` | Money with decimals | $20.00 |
| `{orderLink}` | The buyer's own order page with its key, always through the door `https://levuche.com/order` (M91), from BuildBase's `terms.orderPageUrl` | |
| `{sellerOrderLink}` | `/sites/<id>/selling/orders/<orderId>` | |
| `{buyerName}` | As typed; "A buyer" when empty | |
| `{canReply}` | Flag: E2 is live and the contact email is confirmed | |

**Names in the template.** The names here are for reading. In a template each field has the name that 30-api's contracts give it; `index.json` (7.1) holds the pair, and `build.py` writes the second one.

| Here | In the template | From |
|---|---|---|
| `{seller}`, `{legalName}`, `{sellerEmail}`, `{sellerAddress}` | `sellerName`, `sellerLegalName`, `sellerEmail`, `sellerAddress` | C7, C27 |
| `{siteName}` | `siteName` | C6 |
| `{product}`, `{option}`, `{quantity}` | `itemTitle`, `variantLabel`, `quantity`; several: `lines` | C6, C27 |
| `{total}`, `{net}`, `{tax}`, `{refund}` | `total`, `net`, `tax`, `refundAmount` | C6, C7, C27 |
| `{orderNumber}`, `{orderLink}` | `orderNumber`, `orderLink` | C7, C27 |
| `{sellerOrderLink}` | `orderUrl` | C6 |
| `{buyerName}`, `{actor}` | `buyerName`, `actorName` | C6 |
| `{bookingTime}` in S-03 to S-03d | `when` | C6 |
| `{last4}` | `paidWith.last4` | C27 |
| `{refundSummary}` | `refundWords` | C27 |
| the calendar button | `calendarLink` | C27 |
| `{reason}` in S-07, and in B-02, B-03 when the seller ticked `tellBuyer` | `reason` | C7 |
| flags `isDownload` in B-02, `keepsAll` in B-03 | from `keptAccess` and the kinds of the lines | C7 |
| `{sendBy}`, `{arrivalDate}`, `{feeBack}` · `{last4}` in S-30, S-31, S-37 | the same names · `bankLast4` | C6 |

## 4.1 Buyer: the order

### B-01 · Order paid
Template `order-receipt` · hero orders · footer Buyer

```
Subject: Your order from {seller}: {product}
Preview: Order {orderNumber}, {total}. Keep this email: it opens your order.

[if moved]This order moved to this email, so here is your receipt. Its link is new.[end]

--- title, first line and button, by what the order holds ---
[if isDownload]
## Thanks, it’s yours
You bought {product} from {seller}.
[Get your files]
[end]
[if isFreeDownload]
## Here’s your download
You asked for {product} from {seller}. It’s free.
[Get your files]
[end]
[if isTip]
## Thanks for your support
You tipped {seller} {total}.
[See your order]
[end]
[if isCall]
## You’re booked
{product} with {seller}: {bookingTime}[if bookingTimeSeller] ({bookingTimeSeller} for {seller})[end].
{callRules}
[See your booking]
Add it to your calendar →
[end]
[if isShipped]
## Thanks for your order
{seller} is getting {product} ready to send. We’ll email you when it’s on its way.
[See your order]
[end]
[if isService]
## {seller} has your order
{product}. It’s due by {dueDate}. We’ll email you when it’s ready.
[See your order]
[end]
[if isMixed]
## Thanks for your order
You bought {count} products from {seller}.
[See your order]
[end]

--- the receipt ---
- Order: {orderNumber}
- Date: {orderDate}
[each line]- {title}[if option], {option}[end] × {quantity}: {amount}[end]
[if discount]- Discount: −{discount}[end]
[if shipping]- Shipping, {shippingWay}: {shipping}[end]
[if tax]- Tax: {tax}[end]
- Total paid: {total}
[if last4]- Paid with: card ending {last4}[end]

[if refundSummary]Refunds: {refundSummary}[end]
[if termsLink]Read {seller}’s [Refund policy]({refundPolicyLink}) and [Terms]({termsLink}), as they were when you bought.[end]

Keep this email. Its button opens your order without signing in, so share it only with someone you trust.

[if canReply]Questions? Reply to this email and it goes to {seller}.[end]
[if cantReply]Questions? Write to {seller} at {sellerEmail}.[end]
```

- `callRules` is one of these whole sentences, picked by the rules the booking was sold with: "You can cancel until {cancelUntil} and get all your money back." · "You can cancel until {cancelUntil}, without getting money back." · "Need to cancel? Ask {seller}." · for a free call "You can cancel until {cancelUntil}."
- A free order shows "Total: free" in place of "Total paid", and no refund line.
- Tip: no policy lines when the seller has none. A service with a deposit gets B-01 only when all is paid, with "Total paid".
- `count` is always 2 or more. `termsLink` opens the saved copy (P1 text archive), not the seller's page of today.
- In the plain text every link is written out (1.10).
- Must be there by law in some places (Ontario; EU later): seller's name, legal name and contact (footer, 1.8), date, what was bought, price with tax and shipping, how to cancel or get a refund.

### One refund, one email

A refund makes one email to the buyer and at most one to the seller's side, whoever pressed. Only Levuche's answer to a request adds a second one, because it is an answer. B-02, B-03, S-07 and S-36 go when the refund **has settled** (M70), usually within minutes; until then SB-05 and SS-09 say "is being sent". An order paid in parts is refunded payment by payment: one email, when the last one has settled. One of them still on its way 10 minutes after the first: B-03 goes for what has settled, and one more email when the rest has. Never a sum that isn't true yet.

| What happened | Buyer | Seller's side |
|---|---|---|
| Owner or admin refunds all that is left | B-02 | S-07, not to who pressed |
| Owner or admin refunds a part | B-03 | S-07, not to who pressed |
| All that is left on an order with a call: the refund cancels the booking (M40, C7) | B-34, form `afterRefund`, with the amount. No B-02 | S-07, not to who pressed. No S-03c |
| A part on an order with a call: the booking stays | B-03 with "Your booking stays as it is." | S-07 |
| A yes to a request | B-02 or B-03 with "{seller} said yes to your request." | S-07 |
| A return came back and was refunded | B-02 or B-03 with the return lines (this is B-28) | S-07 |
| A booking canceled in time by the buyer, by the seller, or after the seller moved it (M41) | B-34 with the amount | S-03c when the buyer did it; when the seller did it S-07 to the others |
| The buyer chose the money after a missed call (C55, `saidBy: 'call_missed'`) | B-02 or B-03, form `byMissedCall`. No B-34: the call is over | S-07, form `byMissedCall` |
| The address or the country was refused at payment | B-04, B-05 | S-07, form `byAddress`, `byCountry` |
| A service order turned down | B-44, by Levuche | none: they pressed it. The other admins: S-07 |
| Levuche refunds | B-02 or B-03, form `byLevuche` | S-36 |
| The buyer cancels an order that will be late, or that wasn't sent by its day with no word from the seller (B-08, C30, `saidBy: 'late'`) | B-02 or B-03, form `byLate` | S-07, form `byLate` |
| The buyer didn't answer about a long or second delay in time (M57) | B-02 or B-03, form `byLateSilence` | S-07, form `byLateSilence` |
| The rest of a deposit wasn't paid in 7 days and nothing was delivered (M58, C60, `saidBy: 'rest_unpaid'`) | B-02, form `byUnpaidRest` | S-04e, `ended`. No S-07 |
| Levuche decides a request with a refund | B-15 with the answer, and B-02 or B-03, form `byLevuche` | S-19, decided, and S-36 |
| The bank took the money | none; SB-05 says it | S-24 |
| A refund that was told fails later | B-09 | S-08 |

### B-02 · Refunded in full
Template `order-refunded` · hero orders · footer Buyer

```
Subject: {seller} refunded your order: {product}
Preview: {refund} is on its way back to how you paid.

## Your refund is on its way
[if yesToRequest]{seller} said yes to your request.[end]
[if afterReturn]{seller} got {product} back.[end]
[if bySeller]{seller} refunded {refund} for {product}. It goes back to how you paid. Banks usually show it within 5 to 10 business days.[end]
[if byLate]You canceled {product}, because it wasn’t sent in time. You get {refund} back to how you paid. Banks usually show it within 5 to 10 business days.[end]
[if byLateSilence]{seller} needed more time to send {product}, and we didn’t hear from you by {answerBy}. So your order is canceled, and you get {refund} back to how you paid. Banks usually show it within 5 to 10 business days.[end]
[if byMissedCall]{seller} missed your call on {bookingTime}, so you get {refund} back to how you paid. Banks usually show it within 5 to 10 business days.[end]
[if byUnpaidRest]The rest of your order for {product} wasn’t paid by {graceUntil}, and nothing was delivered. So your order is canceled, and you get the {refund} you paid back. Banks usually show it within 5 to 10 business days.[end]
[if byLevuche]Levuche refunded {refund} for {product}, sold by {seller}. It goes back to how you paid. Banks usually show it within 5 to 10 business days.[end]
[if reason]{seller} wrote:
> {reason}[end]
[if labelCost]The return label, {labelCost}, came off your refund.[end]
[if shippingKept]What you paid for shipping isn’t part of this refund.[end]

[if isDownload]Your files from this order no longer open.[end]
[if notSent]Nothing will be sent.[end]
[if alreadySent]If the parcel still arrives, ask {seller} what to do with it.[end]

[See your order]

- Order: {orderNumber}
- Refunded: {refund}
[if taxPart]- Of that, tax: {taxPart}[end]
- Date: {refundDate}
```

"Refunded" is true here: this email waits for the refund to settle (M70). Subject for `byLate`, `byLateSilence`, `byUnpaidRest`: "Your order from {seller} was canceled and refunded: {product}". `taxPart` from the refund row (C7).

### B-03 · Refunded in part
Template `order-partly-refunded` · hero orders · footer Buyer

```
Subject: {seller} refunded part of your order: {product}
Preview: {refund} of {total} is on its way back to how you paid.

## Part of your money is on its way back
[if yesToRequest]{seller} said yes to your request.[end]
[if afterReturn]{seller} got back what you returned.[end]
[if bySeller]{seller} refunded {refund} of the {total} you paid for {product}. It goes back to how you paid. Banks usually show it within 5 to 10 business days.[end]
[if byMissedCall]{seller} missed your call on {bookingTime}, so you get {refund} back to how you paid. Banks usually show it within 5 to 10 business days.[end]
[if byLate]You canceled what wasn’t sent in time in your order: {product}. You get {refund} back to how you paid. Banks usually show it within 5 to 10 business days.[end]
[if byLateSilence]{seller} needed more time to send {product}, and we didn’t hear from you by {answerBy}. So that part of your order is canceled, and you get {refund} back to how you paid. Banks usually show it within 5 to 10 business days.[end]
[if byLevuche]Levuche refunded {refund} of the {total} you paid for {product}, sold by {seller}. It goes back to how you paid. Banks usually show it within 5 to 10 business days.[end]
[if reason]{seller} wrote:
> {reason}[end]
[if labelCost]The return label, {labelCost}, came off your refund.[end]
[if shippingKept]What you paid for shipping isn’t part of this refund.[end]
[if keepsAll]You keep what you bought.[end]
[if isCall]Your booking stays as it is.[end]

[See your order]

- Order: {orderNumber}
- Refunded now: {refund}
[if taxPart]- Of that, tax: {taxPart}[end]
- Refunded so far: {refundedTotal} of {total}
- Date: {refundDate}
```

`reason` only when the seller ticked "Tell {buyer} why" (`tellBuyer`, C7). `isCall` here is true only while the booking is still to come, so never with `byMissedCall`. A full refund cancels a booking only while it is still to come (C7).

### B-04 · The address is outside where it ships
Template `order-shipping-refused` · hero orders · footer Buyer

```
Subject: Your order was refunded: {product}
Preview: {seller} doesn’t ship to that address. You get {total} back.

## {seller} doesn’t ship to that address
{seller} doesn’t send {product} to the address you gave, so nothing is sent. You get all {total} back to how you paid. Banks usually show it within 5 to 10 business days.

[See your order]

- Order: {orderNumber}
```

### B-05 · Not sold where the buyer is
Template `order-country-refused` · hero orders · footer Buyer

```
Subject: Your order didn’t go through: {product}
Preview: {seller} doesn’t sell this to buyers in {country}.

## This isn’t sold where you are
{seller} doesn’t sell {product} to buyers in {country}, so your order didn’t go through.
[if charged]You get all {total} back to how you paid. Banks usually show it within 5 to 10 business days.[end]
[if notCharged]Nothing was charged.[end]

[See your order]

- Order: {orderNumber}
```

### B-06 · On its way
Template `order-shipped` · hero orders · footer Buyer · once for each parcel (os#3258), on `shipment.sent`, when that parcel first is on its way. After "It hasn’t gone yet" the real sending sends it again

```
Subject: On its way: {product}
Preview: {seller} sent your order.

## Your order is on its way
{seller} sent {product}[if carrier] with {carrier}[end].

[if trackingUrl]
[Track the parcel]
See your order →
[end]
[if noTrackingUrl]
[See your order]
[end]

- Order: {orderNumber}
[if trackingNumber]- Tracking number: {trackingNumber}[end]
[if several]- Parcel: {n} of {parcels}[end]
[if typedTrackingPage]- Tracking page from {seller}: {typedTrackingPage}[end]
```

`trackingUrl` is set only for a carrier BuildBase knows. A page the seller typed stays plain text, not a link.

**New tracking** (`trackingChanged`, C52: the seller changed the number and left "Tell {buyer}" ticked):

```
Subject: New tracking: {product}
Preview: {seller} changed the tracking for your parcel.

## New tracking for your order
{seller} changed the tracking for {product}. Use this one from now on.
```

Then the buttons and rows of the first form.

**It hasn’t gone yet** (`notGone`, C52: the seller took "Sent" back within 24 hours; always sent, because the buyer had been told):

```
Subject: Not sent yet: {product}
Preview: {seller} marked it as sent too early.

## Your order hasn’t gone yet
We told you {product} was on its way. {seller} marked it as sent too early.
[if shipBy]{seller} plans to send it by {shipBy}. [end]We email you when it goes.

[See your order]

- Order: {orderNumber}
```

### B-07 · Delivered
Template `order-delivered` · hero orders · footer Buyer

```
Subject: Delivered: {product}
Preview: Not there, or something wrong with it? Tell {seller} from your order.

## Your order was delivered
{product} from {seller} was delivered on {deliveredDate}. Not there, or something wrong with it?
[if requestsOpen]Tell {seller} from your order.[end]
[if requestsNotOpen]Write to {seller} at {sellerEmail}.[end]

[See your order]

- Order: {orderNumber}
```

`requestsOpen` is on from phase 3.

### B-08 · The seller will be late sending (phase 1)
Template `order-delayed` · hero orders · footer Buyer · live before goods open in production (M57)

```
Subject: {seller} needs more time to send {product}
Preview (waits):   You can wait, or cancel and get all your money back.
Preview (cancels): Say you’ll wait by {answerBy}, or you get all your money back.

## Your order will be late
{seller} planned to send {product} by {oldDate}. The new date is {newDate}.
[if note]{seller} wrote:
> {note}[end]

[if silenceWaits]You can wait, or cancel and get {amount} back, shipping included. If you don’t answer, we take it that you’ll wait until {newDate}. You can still cancel until it’s sent.[end]
[if silenceCancels]Do you want to wait? Tell us by {answerBy}. If you don’t say yes by then, your order is canceled and you get {amount} back, shipping included.[end]

[if silenceWaits][Cancel and get a refund]
I’ll wait →[end]
[if silenceCancels][I’ll wait]
Cancel and get a refund →[end]

- Order: {orderNumber}
```

- Which form (M57): `silenceWaits` on a first notice whose new day is at most 30 days after the first promised day (`shipBy`). `silenceCancels` on a first notice with a later day, and on every second or third notice. One of the two, never both.
- `answerBy` (C30): on a first notice, 30 days after `shipBy`; on a later one, the day last promised to the buyer. It always lies at least 48 hours ahead: with less than that left the notice is refused (`no_time`, 6.5), and the seller sends or refunds.
- `amount` is what hasn't been sent yet, with its shipping.
- Both links open `/order/late` through the door (M91), with one button; opening it does nothing by itself. The press is C30's `late/answer`. It works until the parcel is marked sent.
- The seller gives a day every time (C30: at most 90 days on, 3 times an order). There is no "can't give a date".
- It's the one place where silence moves money: a law on mail orders asks for it. `byLateSilence` in B-02 and B-03 says it afterwards.
- No notice at all: from the day after the promised one SB-05 lets the buyer cancel by themselves (C30, `byLate`). No email tells them to.

### B-09 · A refund didn't arrive
Template `buying-refund-failed` · hero orders · footer Buyer

```
Subject: Your refund from {seller} didn’t go through
Preview: You’re still owed {refund}. {seller} has been told.

## Your refund didn’t go through
We told you {refund} for {product} was on its way back. It didn’t go through, so you’re still owed it. {seller} has been told.
[if filesBack]Your files from this order open again until your money is sent.[end]
[if callStaysCanceled]Your call stays canceled.[end]

[if canReply]You don’t need to do anything yet. If the card you paid with is closed, reply to this email and tell {seller}.[end]
[if cantReply]You don’t need to do anything yet. If the card you paid with is closed, tell {seller} at {sellerEmail}.[end]

[See your order]

- Order: {orderNumber}
- Owed to you: {refund}
```

The form "Paid another way" below goes with C53; Release 1 has this email without it. `afterFailed`: a refund had been tried first. Without it (Stripe ended the seller’s account, or the payment is too old) the email says only the second sentence. `filesBack`: the access this refund had ended is given back (C7). A canceled call stays canceled, and the parts of a service aren't charged again.

**Paid another way** (`settledOutside`, C53: the seller pressed "I paid them another way"):

```
Subject: {seller} says they paid you back another way
Preview: {refund} for {product}.

## {seller} says they paid you back
[if afterFailed]Your refund of {refund} for {product} didn’t go through. [end]{seller} says they paid you {refund} another way on {date}, for {product}.

[if canReply]Not true, or nothing came? Reply to this email and tell {seller}.[end]
[if cantReply]Not true, or nothing came? Tell {seller} at {sellerEmail}.[end]

[See your order]

- Order: {orderNumber}
```

### B-24 · Your invoice
Template `order-invoice` · hero orders · footer Buyer · one PDF attached (E10)

```
Subject: Your invoice from {seller}: {product}
Preview: Order {orderNumber}, {total}.

## Here’s your invoice
The invoice for {product} is attached to this email.

[See your order]

- Order: {orderNumber}
- Total paid: {total}
[if refundedTotal]- Refunded so far: {refundedTotal}[end]
```

It goes only to the order's own email, whoever pressed (M64). The invoice holds the buyer's name and address, so it's never handed to someone who has only the link after the first 24 hours. Signed-in buyers download it on the page.

## 4.2 Buyer: requests (phase 3)

**The four kinds.** Whole sentences, one set for each `kind`. A flag picks one: `kindRefund`, `kindReturn`, `kindCancel`, `kindProblem`. Never build them from a small word like "a refund".

| Part | refund | return | cancel | problem |
|---|---|---|---|---|
| `{askedLine}` (buyer) | You asked for a refund for {product}. | You asked to send {product} back. | You asked to cancel {product}. | You asked for help with {product}. |
| `{askedOnLine}` (buyer) | You asked {seller} for a refund for {product} on {askedDate}. | You asked {seller} to take {product} back on {askedDate}. | You asked {seller} to cancel {product} on {askedDate}. | You asked {seller} for help with {product} on {askedDate}. |
| `{asksTitle}` (seller) | {buyerName} asks for a refund | {buyerName} wants to send something back | {buyerName} wants to cancel | {buyerName} has a problem |
| `{askedOnSeller}` (seller) | {buyerName} asked for a refund on {askedDate}. | {buyerName} asked to send it back on {askedDate}. | {buyerName} asked to cancel on {askedDate}. | {buyerName} asked for help on {askedDate}. |

In the templates each cell is its own optional block. The table saves writing them four times here.

**Opened by the system** (`openedVia: 'system'`, C10): the buyer asked for nothing, so none of these lines is used. In their place, on SB-05b and in S-10: buyer "Your refund for {product} didn’t go through, so {seller} has to settle it.", both followed by "They have until {deadline}.", seller "{buyerName}’s refund for {product} didn’t go through." After a missed call nobody chose about: buyer "{seller} missed your call, and you didn’t choose, so we asked them to refund you.", seller "You missed {buyerName}’s call, and they’re owed {amount}."

### B-10 · We have your request
Template `request-received` · hero messages · footer Buyer

```
Subject (refund):  You asked {seller} for a refund: {product}
Subject (return):  You asked to send back {product}
Subject (cancel):  You asked to cancel {product}
Subject (problem): You asked {seller} for help: {product}
Preview: {seller} has until {deadline} to answer.

## {seller} has your request
{askedLine} {seller} has until {deadline} to answer. We’ll email you when they do.

You wrote:
> {text}

Your money doesn’t move until {seller} says yes.

[See your request]

- Order: {orderNumber}

Changed your mind? You can take the request back there.
```

### B-12 · The seller said no
Template `request-declined` · hero messages · footer Buyer

```
Subject: {seller} answered your request: {product}
Preview: {seller} said no, and wrote why.

## {seller} said no
{askedLine} {seller} wrote:
> {answer}

[if afterReturn]This is about what you sent back, which arrived on {receivedDate}.[end]
[if faultyWindow]If something is missing, broken or not what the page described, you can get a full refund when you tell {seller} by {faultyUntil}, whatever their policy says.[end]
The law where you live may give you more time.

You can ask again once, or send a message, from your order. If you can’t agree, you can write to Levuche.

[See your request]
Write to Levuche →
```

`faultyWindow`: the window of M13 is still open for this product. `afterReturn`: the parcel came back damaged or empty, so the seller turned the refund down (from `accepted`, C10). Then "ask again" is left out: "You can send a message from your order, or write to Levuche."

### B-13 · The seller asks something back
Template `request-question` · hero messages · footer Buyer

```
Subject: {seller} asked about your request: {product}
Preview: Answer to keep your request going.

## {seller} asked you something
> {answer}

Your request waits for your answer. If we hear nothing by {closesOn}, we close it. You can open it again for 30 days after that.

[Answer {seller}]

[if levucheAsks]
Subject: Levuche asks about your order from {seller}: {product}
Preview: Answer, and we can go on.
## We have a question
> {note}
We’re looking at your request to {seller}. Answer by {answerBy} if you can.
[Answer Levuche]
[end]
```

`levucheAsks`: staff's `/ask-buyer` (C10), from "Levuche". The seller doesn't see the question or the answer, and the email says so: "{seller} doesn’t see this question or your answer." stands under the quote.

### B-14 · Seven days passed with no answer
Template `request-overdue` · hero messages · footer Buyer

```
Subject: {seller} hasn’t answered yet: {product}
Preview: You can write to Levuche now.

## You can write to Levuche now
{askedOnLine} They haven’t answered in 7 days. Write to us and we’ll look at what you both wrote.

Your request stays open, so {seller} can still answer it.

[Write to Levuche]
See your request →
```

### B-15 · Levuche's answer
Template `request-decided` · hero messages · footer Buyer · from Levuche

```
Subject: About your order from {seller}: {product}
Preview: We looked at what you and {seller} wrote.

## We looked at your request
You wrote to us about your order from {seller}. Here is what we found:
> {note}

[if refunded]You get {refund} back to how you paid. Banks usually show it within 5 to 10 business days.[end]
[if notRefunded]No refund comes from this. You can still write to {seller}.[end]

[See your request]

- Order: {orderNumber}

Something we missed? Reply to this email.
```

`note` is written by a person. The money has its own email: Levuche's refund in the console carries the `requestId` (C10), so B-02 or B-03 goes too, form `byLevuche`. B-15 gives the answer and the reason.

### B-16 · On hold, the bank is looking
Template `request-on-hold` · hero messages · footer Buyer

```
Subject: Your request to {seller} is on hold: {product}
Preview: Your bank is looking into this payment.

## Your bank is looking into this payment
Your bank was asked to take back what you paid for {product}, so your request to {seller} waits. Your bank decides. It can take 2 to 3 months.

{seller} can’t refund you while it’s open, so the same money doesn’t go back twice.

[See your order]
```

Only for a real dispute. When the bank only asks (`inquiry: true`, M68) the request isn't held, and nothing is sent: SB-05 says that the bank asked and that {seller} can still refund.

### B-17 · Closed, no answer from you
Template `request-closed` · hero messages · footer Buyer

```
Subject: We closed your request: {product}
Preview: You can open it again until {reopenUntil}.

## Your request is closed
{seller} asked you something on {questionDate}, and we didn’t hear back, so your request is closed. Still need it? Open it again until {reopenUntil}, and it goes on from where it was.

[Open it again]
```

### B-18 · Levuche looks at your request
Template `request-escalated` · hero messages · footer Buyer · from Levuche

```
[if byBuyer]
Subject: We have your message about {product}
Preview: We’ll read what you and {seller} wrote.
## We have your message
You wrote to Levuche about your order from {seller}. We’ll read what you both wrote and answer you by email.
{seller} can still answer you, and refund you, while we look.
[end]

[if notDone]
Subject: We’re looking at your request: {product}
Preview: {seller} said yes, but it hasn’t been done.
## We’re looking at your request
{seller} said yes on {answeredDate}, but it hasn’t been done. We’re asking them why. You don’t need to do anything.
[end]

[if sellerClosed]
Subject: We have your request about {product}
Preview: {seller} closed their site, so it came to us.
## We have your request
{seller} closed their site, so your request came to Levuche. We’ll read it and answer you by email.
[end]

[See your request]

- Order: {orderNumber}
```

`byBuyer`, `notDone`, `sellerClosed` are the event's `why`: `buyer`, `not_done`, `seller_closed` (C10). No number of days is promised (O8).

### B-19 · Your request is open again
Template `request-reopened` · hero messages · footer Buyer

```
Subject: Your request to {seller} is open again: {product}
Preview: Your bank is done looking into the payment.

## Your request is open again
Your bank decided the payment stands, so your request goes on. {seller} has until {deadline} to answer.

[See your request]
```

### B-20 · New message
Template `message-to-buyer` · hero messages · footer Buyer · no reply address

```
Subject: {seller} wrote about {product}
Preview: {messagePreview}

## {seller} sent you a message
> {messagePreview}
[if hasFiles]With {fileCount} files.[end]

[Read and answer]

Please answer from your order, not by email, so {seller} gets it.

- Order: {orderNumber}
```

`messagePreview` is the first 200 characters, one paragraph, ending "…" when cut.

### B-21 · Your files, sent again
Template `order-redelivered` · hero orders · footer Buyer

```
Subject: {seller} sent your files again: {product}
Preview: They’re on your order.

## Your files are ready again
{seller} said yes to your request and sent {product} again.
[if note]{seller} wrote:
> {note}[end]

[Get your files]

Still not right? Send {seller} a message from your order.

- Order: {orderNumber}
```

### B-22 · You took back your request
Template `request-withdrawn` · hero security · footer Buyer

```
Subject: You took back your request to {seller}: {product}
Preview: Wasn’t it you? You can open it again.

## Your request is taken back
You took back your request to {seller} about {product} on {date}, so they stop working on it.

[See your order]
I didn’t do this →

Someone with your order’s link can press for you. If it wasn’t you, open the request again by {undoUntil}, then make a new link to your order.

- Order: {orderNumber}
```

"I didn’t do this" opens a page with one button, **Open my request again**; the press puts the request back where it was, with at least 2 days on its clock. It works 7 days and doesn't count as the one time a request may be opened again (C10).

### B-23 · You said you'll wait, or that you sent it back
Template `order-link-press` · hero security · footer Buyer

```
[if waits]
Subject: You said you’ll wait for {product}
Preview: {seller} plans to send it by {newDate}.
## You’ll wait until {newDate}
You told {seller} that you’ll wait for {product}. Changed your mind? You can still cancel until it’s sent, and get your money back.
[See your order]
[end]

[if sentBack]
Subject: You said you sent {product} back
Preview: {seller} has been told.
## You sent it back
You told {seller} that {product} is on its way back[if carrier] with {carrier}[end].
[if trackingNumber]- Tracking number: {trackingNumber}[end]
[See your order]
[end]

Wasn’t it you? Someone may have your order’s link. Write to {seller}, and make a new link from your order.

- Order: {orderNumber}
```

`waits` from phase 1 (C30), `sentBack` from phase 3.

## 4.3 Buyer: sending something back (phase 3)

### B-25 · Return accepted
Template `return-approved` · hero orders · footer Buyer

```
Subject: You can send {product} back
Preview: Send it by {returnBy}.

## {seller} said yes to your return
Send {product} back by {returnBy}.
[if hasLabel]Print the label from your order and put it on the parcel.[end]
[if noLabel]Send it any way you like, and keep the proof that you sent it. The address is on your order.[end]
[if note]{seller} wrote:
> {note}[end]

[if sellerPays]{seller} pays for the return.[end]
[if sellerPaysBack]{seller} pays for the return. Tell them what it cost when you send it, and they pay you back.[end]
[if buyerPays]You pay for the return.[end]
[if labelComesOff]The label, {labelCost}, comes off your refund.[end]
[if shippingKept]What you paid for shipping when you bought it isn’t part of the refund.[end]
If it isn’t sent by {returnBy}, the request ends.
Once it arrives, {seller} has 7 days to refund you.

[See how to send it back]
```

The address is on the order, not in the email.

- Damaged, wrong or not what the page described: the seller always pays (C10 `SELLER_PAYS_RETURN`). With a label: `sellerPays`. Without one: `sellerPaysBack`. `buyerPays` and `labelComesOff` are never set then.
- `shippingKept` for `by_mistake`, `changed_mind`, `other`.
- **Print the label** opens `/order/label`, which fetches a fresh link each time (C42); the email never holds the label's address.

### B-27 · Return arrived
Template `return-received` · hero orders · footer Buyer

```
Subject: {seller} has your return: {product}
Preview: {seller} has until {refundBy} to refund you.

## Your return arrived
{product} arrived back on {receivedDate}. {seller} has until {refundBy} to refund you. We’ll email you when it goes out.

[See your order]
```

### B-29 · Send it back soon
Template `return-due` · hero orders · footer Buyer

```
Subject: Send {product} back by {returnBy}
Preview: After that the request ends.

## Send it back by {returnBy}
{seller} said yes to your return, and it isn’t marked as sent yet. After {returnBy} the request ends, and you’d have to ask again.
[if noLabel]Send it any way you like. The address is on your order.[end]
[if hasLabel]The label is on your order.[end]

[See how to send it back]

Sent it already? Say so on your order.
```

## 4.4 Buyer: calls

### B-31 · Reminder
Template `booking-reminder` · hero bookings · footer Buyer

```
Subject (day before):  Tomorrow: {product} with {seller}
Subject (same day):    Today: {product} with {seller}
Subject (hour before): In 1 hour: {product} with {seller}
Preview: {bookingTime}

[if tomorrow]## Your call is tomorrow[end]
[if today]## Your call is today[end]
[if inAnHour]## Your call is in 1 hour[end]
{product} with {seller}: {bookingTime}[if bookingTimeSeller] ({bookingTimeSeller} for {seller})[end].

[How to join]
Add it to your calendar →

[if canStillChange]You can still move or cancel it until {cutoff}.[end]
[if cantChangeReply]Can’t make it? Reply to this email and it goes to {seller}.[end]
[if cantChangeWrite]Can’t make it? Write to {seller} at {sellerEmail}.[end]
```

The button opens the order, where the way to join is. The meeting link itself is never in the email.

### B-32 · You moved it
Template `booking-moved-by-buyer` · hero bookings · footer Buyer

```
Subject: New time for {product}: {newTimeShort}
Preview: You moved it from {oldTimeShort}.

## Your call has a new time
You moved {product} with {seller}.

- New time: {newTime}
[if newTimeSeller]- For {seller}: {newTimeSeller}[end]
- Was: {oldTime}

[See your booking]
Update your calendar →

Wasn’t it you? Someone may have your order’s link. Tell {seller} and ask for a new one.
```

### B-33 · The seller moved it
Template `booking-moved-by-seller` · hero bookings · footer Buyer

```
Subject: New time for {product}: {newTimeShort}
Preview: {seller} moved it from {oldTimeShort}.

## {seller} moved your call
[if note]{seller} wrote:
> {note}[end]

- New time: {newTime}
[if newTimeSeller]- For {seller}: {newTimeSeller}[end]
- Was: {oldTime}

[See your booking]
Update your calendar →

[if newWayToJoin]There’s a new way to join. It’s on your booking.[end]
[if canCancelInFull]If the new time doesn’t suit you, cancel it from your order and get all your money back.[end]
[if paidCall]If the new time doesn’t suit you, ask {seller} for another one or for your money back.[end]
[if freeCall]If the new time doesn’t suit you, you can cancel it.[end]
```

- `canCancelInFull` for a paid call: from phase 1, live together with C36 (M41). BuildBase keeps `lastMovedBy` on the booking; while it says the seller, `GET …/booking` answers `cancel: true`, `refund: 'full'`, `cancelWhy: 'seller_moved'` until the call starts, whatever the rule was. Today it cancels by the rule the booking was sold with (`os/server/src/services/marketplace/bookings.service.ts:892`), so an environment without C36 sends `paidCall`. Never both.
- `newWayToJoin`: also sent when only the way to join changes within 24 hours of the call (`booking.updated` with `joinChanged: true`, C36), once for each new link. Subject then: "New way to join {product}", title "## There’s a new way to join", and no time lines.

### B-34 · Booking canceled
Template `booking-canceled-buyer` · hero bookings · footer Buyer

```
Subject: Canceled: {product}, {timeShort}
Preview: Your call with {seller} is canceled.

## Your call is canceled
[if byBuyer]You canceled {product} with {seller} on {bookingTime}.[end]
[if bySeller]{seller} canceled {product} on {bookingTime}.[end]
[if sellerMoved]{seller} had moved it, so you get all your money back.[end]
[if afterRefund]{product} with {seller} on {bookingTime} is canceled, because the order was refunded.[end]
[if afterBank]{product} with {seller} on {bookingTime} is canceled, because your bank took the payment back.[end]
[if note]{seller} wrote:
> {note}[end]

[if refunded]You get {refund} back to how you paid. Banks usually show it within 5 to 10 business days.[end]
[if noRefundRule]You don’t get money back: {seller}’s rule, shown when you booked, was to cancel without a refund.[end]
[if refundFailed]Your money didn’t go back by itself. You’re still owed {refund}, and {seller} has been told.[end]

[See your order]
[if canBookAgain]Pick another time →[end]
```

`sellerMoved`: together with `byBuyer`, when `cancelWhy` was `seller_moved` (C36). `afterRefund`: a full refund canceled it (`cancelledBy: 'system'`, M40, C7); this email goes alone, with no B-02.

### B-35 · The seller missed the call (phase 3)
Template `booking-missed` · hero bookings · footer Buyer

```
Subject: {seller} missed your call
Preview: Pick a new time, or get your money back.

## {seller} missed your call
{seller} says they missed {product} on {bookingTime}. You choose: a new time, or all {total} back.

[Pick a new time]
Get my money back →

Choose by {chooseBy}. If you don’t, we ask {seller} to refund you.
```

Free call: "You choose: a new time, or cancel it.", the second link is "Cancel it →", and the last line is "Choose by {chooseBy}." `chooseBy` is 14 days after the seller’s press (`missed.at`, C55), so B-35b’s day is never past already. Both links open a page with one button: a new time is SB-07 with `why=missed`; the money is "Get your money back?" on SB-05. The press is C55's `…/booking/missed/answer { do: 'move' | 'refund' }` on `/order/missed`, and needs no yes from the seller. With no answer by `chooseBy` a refund request opens by itself (`openedVia: 'system'`, `seller_no_show`, `mustRefund`), and S-10 tells the seller. A clock still moves no money.

### B-35b · Last days to choose (phase 3)
Template `booking-missed-due` · hero bookings · footer Buyer

```
Subject: Choose by {chooseBy}: a new time or your money back
Preview: {seller} missed your call.

## Choose by {chooseBy}
{seller} missed {product} on {bookingTime}. Pick a new time, or get all {total} back. If you don’t choose, we ask {seller} to refund you.

[Pick a new time]
Get my money back →
```

## 4.5 Buyer: service orders (Levuche)

### B-41 · Deposit paid
Template `service-order-received` · hero orders · footer Buyer

```
Subject: {seller} has your order
Preview: {product}. You paid {deposit} of {total}.

## {seller} has your order
You ordered {product}. You paid {deposit} of {total}. It’s due by {dueDate}. We’ll email you when it’s ready.

{left} is left to pay. {seller} charges it to the card you used when they deliver your order, not before.

[See your order]

- Order: {orderNumber}

Your receipt comes once all of it is paid. Keep this email: its button opens your order without signing in.
```

### B-43 · Ready
Template `service-order-ready` · hero orders · footer Buyer

```
Subject: Your order from {seller} is ready
Preview: {product} is on your order page.

## Your order is ready
{seller} finished your order: {product}.
[if note]{seller} wrote:
> {note}[end]

[if restToPay]The last {left} is charged to the card you used.[end]

[See it]

- Order: {orderNumber}

[if canReply]Questions? Reply to this email and it goes to {seller}.[end]
[if cantReply]Questions? Write to {seller} at {sellerEmail}.[end]
```

### B-44 · Couldn't take the order
Template `service-order-declined` · hero orders · footer Buyer

```
Subject: {seller} couldn’t take your order
Preview: You get all {paid} back.

## {seller} couldn’t take your order
{seller} couldn’t take this order: {product}. You get all {paid} back to how you paid. Banks usually show it within 5 to 10 business days.
[if note]{seller} wrote:
> {note}[end]

[See your order]

- Order: {orderNumber}
```

### B-45 · Pay the rest
Template `service-order-pay-rest` · hero billing · footer Buyer

```
Subject: Pay the rest of your order from {seller}
Preview: Your card was refused for the last {left}. Pay it by {graceUntil}.

## Pay the rest by {graceUntil}
Your card was refused for the last {left} of your order: {product}. That {left} wasn’t charged. You can pay it on your order page with any card, until {graceUntil}.

[if delivered]After {graceUntil} your files from this order no longer open, and {seller} may keep the {paid} you paid.[end]
[if notDelivered]After {graceUntil} your order is canceled, and you get the {paid} you paid back.[end]

[Pay the rest]

- Order: {orderNumber}
- Left to pay: {left} of {total}
```

`graceUntil` is the part's own (7 days, `os/packages/shared/src/utils/commerce/parts.ts:41`). What happens to the deposit is M58. Every environment sends the pair that its rule keeps: until BuildBase gives the deposit back by itself, services with a deposit stay off in production.

### B-45b · Two days left to pay the rest
Template `service-order-rest-due` · hero billing · footer Buyer

```
Subject: Pay the last {left} by {graceUntil}: {product}
Preview: Your order from {seller} isn’t paid in full.

## {left} is still to pay
Your order from {seller}, {product}, isn’t paid in full. Pay the last {left} by {graceUntil}, with any card.
[if delivered]After that your files from this order no longer open, and {seller} may keep the {paid} you paid.[end]
[if notDelivered]After that your order is canceled, and you get the {paid} you paid back.[end]

[Pay the rest]

- Order: {orderNumber}
```

## 4.6 Buyer: closing, links and corrections

### B-50 · The site is closing
Template `site-closing-buyers` · hero orders · footer Buyer · from "{seller} via Levuche"

```
Subject: {seller} is closing their site
Preview: What you bought stays yours.

## {seller} is closing their site
{seller} is closing {siteAddress} on Levuche. It takes no new orders.
[if nothingOpen]Nothing changes for your orders.[end]
[if openOrder]{seller} still has to finish your order for {product}. It stays open until they do, or you get your money back.[end]
[if openCall]Your call on {bookingTime} still goes ahead.[end]
[if canceledCall]Your call on {bookingTime} is canceled. A separate email says what you get back.[end]
[if membership]Your membership ends on {periodEnd}, and you won’t be charged again.[end]
[if openRequest]Your request stays open, and {seller} still has to answer it.[end]
[if refundOwed]You’re still owed {refund} for {product}. The site can’t close for good until you have it.[end]
[if note]{seller} wrote:
> {note}[end]

Your order and invoice, and your files if you bought any, still open from your receipt after the site is gone. You may want to save a copy of your files now.

[See your order]
[if severalOrders]You have {count} orders from {seller}. Each one opens from its own receipt.[end]

[if canReply]Questions about an order? Reply to this email and it goes to {seller}.[end]
[if cantReply]Questions about an order? Write to {seller} at {sellerEmail}.[end]
```

- The button opens the newest order, or the newest open one.
- `membership` when the seller ends memberships now: "Your membership ended on {date}, and you get {refund} back for the time that’s left." B-88 says it too.
- It isn't news. The seller may add up to 300 characters (`note`, C43); SS-21 says it must be about orders, with no adverts.
- **Closed by Levuche, or the owner's account is gone** (`byLevuche`): subject "{seller}’s site on Levuche is closing", title "## {seller}’s site is closing", first line "The site {siteAddress} on Levuche is closing.", no `note`, from "Levuche", and the last line is "Questions about an order? Reply to this email." The rest is the same.
- **Handed to someone else** (`handover`, phase 4, only to buyers with something open): subject "{seller}’s site has a new owner", title "## {seller}’s site has a new owner", first line "{siteAddress} belongs to someone else since {date}. {seller} still answers for your order, and their contact is on it.", then the open-item lines, the button, and nothing about closing or saving files.
- Sent 24 hours after the press, so a closing undone the same day tells nobody.

### B-55 · New link to your order (phase 1)
Template `order-link-replaced` · hero security · footer Buyer

```
Subject: New link to your order from {seller}
Preview: The link in your earlier emails no longer opens it.

## Your order has a new link
[if bySeller]{seller} made a new link to your order.[end]
[if byBuyer]You asked for a new link to your order.[end]
[if byLevuche]Levuche made a new link to your order from {seller}.[end]
The old one, in your earlier emails, no longer opens it. Use this email from now on.

[See your order]

- Order: {orderNumber}

[if bySeller]This is done when a link may have been shared. Your order hasn’t changed.[end]
[if byLevuche]This is done when a link may have been shared. Your order hasn’t changed.[end]
[if byBuyer]Wasn’t it you? Someone had your old link. It no longer works, and only this email has the new one.[end]
```

### B-55b · New links to all your orders (phase 3)
Template `order-links-replaced` · hero security · footer Account

```
Subject: New links to your {count} orders
Preview: The links in your earlier emails no longer open them.

## Your orders have new links
You asked for new links to all your orders. The old ones, in your earlier emails, no longer open them. Use this email from now on.

[See all your purchases]

[each order]- {product}, {seller}, {orderDate}: {orderLink}[end]
[if more]And {n} more. Each one opens from your purchases.[end]

Wasn’t it you? Sign out everywhere, then make sure only you can open this inbox.
```

At most 100 orders in the list, newest first. It goes to the email each order belongs to, so a person with two emails gets two.

### B-56a · Confirm this email (phase 3)
Template `buyer-email-confirm` · hero security · footer Buyer

```
Subject: Confirm your email for an order from {seller}
Preview: The link works for 24 hours.

## Is this your email?
[if bySeller]{seller} is moving an order to this email, because it was typed wrong before.[end]
[if byBuyer]Someone asked to move an order from {seller} to this email.[end]
[if waits]If the order is yours, confirm it. Then the order and its receipt come here on {movesOn}. We tell the email it has now first, so nobody can take an order that isn’t theirs.[end]
[if atOnce]If the order is yours, confirm it. Then the order and its receipt come here.[end]

[Yes, this is my email]

The link works once, for 24 hours. Not yours? Do nothing, and nothing changes.
```

No product, amount or order number: the address may be wrong again. The button opens `levuche.com/order/email?order=<id>&confirm=<code>`, the door (M91), with C13's code in it; that page has one button, which posts to `GUEST/buyer-email/confirm`. Nothing moves before that press.

`waits`: the order moves 72 hours after the change was asked for, once this inbox has confirmed within its 24 hours, unless the old address stops it (M60, M98). `movesOn` is that day and time, with the zone. `atOnce`: only when the order's receipt had bounced.

### B-56b · To the old address (phase 3)
Template `buyer-email-changing` · hero security · footer Buyer · no button to the order

```
Subject: An order may move off this email on {movesOnShort}
Preview: If it’s your order, you can stop it.

## Someone wants to move an order to another email
[if bySeller]{seller} is moving an order that has this email to another one, because it was typed wrong.[end]
[if byBuyer]Someone with the link to an order from {seller} asked to move it from this email to another one.[end]
Once the other email confirms, the order moves on {movesOn}.

If you didn’t buy from {seller}, you don’t need to do anything.

If it’s your order and this email is right, stop the change.

[This is my order, keep it here]

The button also works for 30 days after the order has moved. Then it brings the order back.
```

Sent when the change is asked for, so the old inbox has 72 hours to stop it, whenever the new one says yes (M60, M98). The button is the "This wasn't me" link, `/order/email?order=<id>&stop=<token>`: a page with one button that posts to `GUEST/buyer-email/stop`. It works without a sign-in. After the 30 days the page says so, with a way to write to Levuche, and L-06 goes once.

### B-56c · Receipt at the new address
B-01, with the flag `moved`. Its link is new, and the old one stops working.

### B-56d · The order has moved, to the old address (phase 3)
Template `buyer-email-moved` · hero security · footer Buyer · no button to the order

```
Subject: An order from {seller} moved to another email
Preview: If it was yours, you can bring it back until {undoUntil}.

## An order moved to another email
An order from {seller} that had this email belongs to another one since {date}. Links in your earlier emails no longer open it.

If you didn’t buy from {seller}, you don’t need to do anything.

If it’s your order, bring it back. It works until {undoUntil}.

[This is my order, bring it back]
```

The same link as B-56b's.

### B-57 · Change stopped, or put back (phase 3)
Template `buyer-email-kept` · hero security · footer Buyer · to the old address

```
Subject: Your order from {seller} stays with this email
Preview: You have a new link to it.

[if stopped]## Nothing was moved
Your order from {seller} stays with this email. The other address can’t open it.[end]
[if putBack]## Your order is back
Your order from {seller} belongs to this email again since {date}. The other address can’t open it any more.[end]
[if newLink]We made a new link to your order as well, because someone else had the old one. Use this email from now on.[end]

[See your order]
```

`putBack`: always with `newLink`. `newLink` with `stopped` when a holder of the link asked for the change, not the seller.

### B-57b · The order went back, to the new address (phase 3)
Template `buyer-email-put-back` · hero security · footer Buyer · no button

```
Subject: An order from {seller} went back to its first email
Preview: It no longer opens from this one.

## The order went back
On {date} the first email of an order from {seller} said that the order is theirs, so it went back there. It no longer opens from your emails.

Is it yours all the same? Write to {seller}, or to us at levuche.com/contact.
```

## 4.7 B-70 · News from a seller

As built (`app/src/lib/selling/buyer-emails.ts:219`), from "{seller} via Levuche". Subject and body are the seller's own words.

```
{body}

--
You get this because you bought from {seller} and said yes to their news.
Stop these emails: {stopLink}

{seller}
{sellerAddress}
Write to {seller}: {sellerEmail}

Sent with Levuche. Report this email: {reportLink}
© {year} Jagodana LLC. Levuche is a product managed by Jagodana LLC.
```

Changes from today: the ownership line; `List-Unsubscribe` (E8); the stop belongs to seller and buyer, not to the site's address (M25). Colors from the shared shell (F7).

## 4.8 Memberships (phase 5)

Templates keep BuildBase's names, `item-subscription-*`. All: hero billing, footer Buyer, button first, then details. A lawyer reads them before phase 5 opens. "Stop any time" must be one press from the order.

| Id | Template | When | Subject | Preview |
|---|---|---|---|---|
| B-80 | `item-subscription-started` | Joined | You’re a member: {membership} | {price} every {period} until you stop. |
| B-81 | `item-subscription-trial-ending` | 3 days before a free trial ends; 7 for trials over 30 days | Your free trial of {membership} ends on {date} | Stop before then and you pay nothing. |
| B-82 | `item-subscription-renewing` | 30 days before a yearly one (a law asks for 15 to 45); once a year for a monthly one | {membership} renews on {date} | {price}. You can stop it before then. |
| B-83 | `item-subscription-price` | On the 30th day before a higher price, not earlier (a law asks for 7 to 30). The seller sets the new price at least 35 days ahead | {membership} will cost {newPrice} from {date} | You pay {oldPrice} now. |
| B-84 | `item-subscription-renewed` | Renewed | Receipt: {membership}, {periodDates} | {total} paid to {seller}. |
| B-85 | `item-subscription-payment-failed` | Card refused | We couldn’t take the payment for {membership} | You keep it until {graceDate}. |
| B-86 | `item-subscription-access-ending` | 2 days before access stops | {membership} stops on {date} | {amount} is still to pay. |
| B-87 | `item-subscription-ended-unpaid` | Stopped, not paid | {membership} has stopped | It wasn’t paid, so it stopped. |
| B-88 | `item-subscription-canceled` | The buyer stopped it, the seller did, or the site closed | {membership} stops on {date} | You won’t be charged again. |

```
B-80
## You’re a member
Thanks for joining {membership} from {seller}. You pay {price} every {period}, from {startDate}, until you stop.
[if trial]Your free trial runs until {trialEnd}. Your first payment is that day.[end]
You can stop any time from your order, and you keep it until the end of the time you’ve paid for.
[See your membership]
+ the receipt list of B-01 when something was paid

B-81
## Your free trial ends on {date}
On {date} you start paying {price} every {period} for {membership}. Stop before then and you pay nothing.
[See your membership]

B-82
## {membership} renews on {date}
Your {membership} from {seller} renews on {date} for {price}. To keep it, do nothing. To stop, open your membership.
[See your membership]

B-83
## The price goes up on {date}
You pay {oldPrice} every {period} for {membership}. From {date} it’s {newPrice}. Don’t want to pay that? Stop before {date}, and you never pay the new price.
[See your membership]

B-84
## Thanks, that’s paid
{membership} from {seller} is paid until {periodEnd}.
[See your membership]
+ the receipt list of B-01

B-85
## Your payment didn’t go through
Your card was refused for {amount}. We’ll try again on {retryDate}. You keep {membership} until {graceDate}.
[Pay now]
See your membership →

B-86
## {membership} stops on {date}
{amount} is still to pay. Pay by {date} to keep {membership}.
[Pay now]

B-87
## {membership} has stopped
It wasn’t paid, so it stopped on {date}. You won’t be charged for it again. You can join again from {seller}’s site.
[See your order]

B-88
## {membership} stops on {date}
[if byBuyer]You stopped {membership}.[end]
[if bySeller]{seller} stopped {membership}.[end]
[if closing]{seller} is closing their site, so {membership} stops.[end]
[if country]{seller} doesn’t sell {membership} in {country}, where you live now, so it stops.[end]
[if keepsUntil]You keep it until {date}, and you won’t be charged again.[end]
[if endsNow]It ended today, and you won’t be charged again.[end]
[if refunded]You get {refund} back to how you paid, for the time that’s left. Banks usually show it within 5 to 10 business days.[end]
[See your membership]
[if canResume]Changed your mind? You can keep it from the same place until {date}.[end]
```

07's "You owe nothing" is out: the code doesn't decide what the seller may still ask for.

- `canResume`: the buyer stopped it, and the site isn't closing (BuildBase answers 409 `SELLER_WINDING_DOWN` then).
- `closing` with `endsNow` always comes with `refunded`: ending memberships now gives back the unused part (C2).

## 4.9 Tickets and courses (phase 5)

Hero orders, footer Buyer.

```
B-90 · template ticket-bought
Subject: Your ticket for {event}
Preview: {eventTime}, {place}
## You’re going
{event} by {seller}.
- When: {eventTime}
- Where: {place}
- Tickets: {count}
[See your ticket]
Add it to your calendar →
Show the code on your order at the door. On your phone or printed, both work.
+ the receipt list of B-01

B-91 · template ticket-reminder · one day before
Subject: Tomorrow: {event}
Preview: {eventTime}, {place}
## See you tomorrow
{event} by {seller}: {eventTime}, {place}.
[See your ticket]
Can’t go? Look on your order for what you can do.

B-92 · template ticket-changed
Subject: {event} has changed
Preview: Here’s what’s different.
## {event} has changed
[if newTime]- New time: {newTime} (was {oldTime})[end]
[if newPlace]- New place: {newPlace} (was {oldPlace})[end]
Your ticket still works.
[See your ticket]
[if refundOffer]If it doesn’t suit you, ask for all your money back by {askBy}.[end]

B-93 · template ticket-canceled
Subject: {event} is canceled
Preview: You get {total} back.
## {event} is canceled
{seller} canceled {event} on {eventTime}. You get all {total} back to how you paid. Banks usually show it within 5 to 10 business days.
[See your order]

B-95 · B-01 with the flag isCourse
## You can start {course}
You bought {course} from {seller}.
[Start the course]

B-96 · template course-lesson-new · only when turned on for that course
Subject: New in {course}: {lesson}
Preview: {seller} added a lesson.
## A new lesson is ready
{seller} added “{lesson}” to {course}.
[Watch it]
You asked for emails about new lessons. Stop them →
```

## 4.10 B-99 · Withdrawal received (phase 6)

Template `withdrawal-received` · hero orders · footer Buyer · sent the moment the button is pressed. No setting, limit or busy rule holds it back.

```
Subject: You withdrew from your order: {product}
Preview: We got it on {date} at {time}.

## We have your withdrawal
On {date} at {time} {zone} we received this:

> I, {buyerName}, withdraw from the contract for {product}, order {orderNumber}, bought on {orderDate} from {seller}.

{seller} has to pay you back within 14 days, to how you paid.

[See your order]
```

The buttons on SB-05 read exactly "Withdraw from contract here", then "Confirm withdrawal". Lawyer confirms the wording in each language.

---
## 4.11 Seller: sales and orders

Footer Seller for all. The buyer is named, never with their email. `{showMoney}` is off for a shop helper: every line with an amount is left out.

**Which site.** When the reader helps run more than one site (flag `severalSites`), the facts of S-02, S-02b, S-03 to S-03d, S-08, S-20 and S-21 start with "- Site: {siteName}".

### S-01 · New sale
Template `selling-sale` · hero orders

```
Subject: New sale: {product}[if showMoney], {total}[end]
Preview: {buyerName} bought it on {siteName}.

## You made a sale
{buyerName} bought {product} on {siteName}.

- Order: {orderNumber}
[if showMoney]- Buyer paid: {total}
- Levuche’s fee: −{levucheFee}
[if fanShare]- Fan’s share, {fanName}: −{fanShare}[end]
- You get, before Stripe’s card fee: {net}[end]

[if isDownload]There’s nothing to do. They have their files.[end]
[if isTip]There’s nothing to do.[end]
[if tipMessage]They left you a message. Read it in the order.[end]
[if isMembership]They’re a member now, and pay again every {period}.[end]

[See the order]
```

### S-01b · Several sales
Template `selling-sales-sum` · hero orders

```
Subject (hour): {count} sales in the last hour on {siteName}
Subject (day):  {count} sales yesterday on {siteName}
Preview: {total} in all.

## You made {count} sales
- Sales: {count}
- Buyers paid: {total}
- You get, before Stripe’s card fees: {net}

The most bought:
[each top]- {title}: {times}[end]

[See your orders]

[if hour]You’re selling a lot right now, so we send one email an hour.[end]
```

Two currencies: one "Buyers paid" and one "You get" line for each, with the code. `top` is at most 3. `count` 1: S-01 goes instead.

### S-01c · Free downloads and calls
Template `selling-free-sum` · hero orders

```
Subject: {count} people got something free on {siteName}
Subject (1): 1 person got something free on {siteName}
Preview: Yesterday’s free downloads and calls.

## Yesterday on {siteName}
[each item]- {title}: {times}[end]

[See your products]
```

### S-02 · New order to send
Template `selling-to-ship` · hero orders

```
Subject: To ship: {product}, order {orderNumber}
Preview: Send it by {sendBy}.

## You have an order to send
{buyerName} bought:
[each line]- {title}[if option], {option}[end] × {quantity}[end]

- Order: {orderNumber}
- Shipping they picked: {shippingWay}
- Send it by: {sendBy}
[if showMoney]- Buyer paid: {total}[end]

[See the address and mark it shipped]

Mark it shipped when it’s gone, so {buyerName} hears about it.
```

`sendBy` is the time the seller gives for the product, else 30 days after payment (`shipBy`, C27), or the newer date they told the buyer (`promisedBy`, C30). The address stays in Levuche.

### S-02b · Not sent yet
Template `selling-to-ship-due` · hero orders

```
Subject (2 days before): Send by {sendBy}: {product}, order {orderNumber}
Subject (the day):       Send today: {product}, order {orderNumber}
Preview: It isn’t marked as shipped.

## This order hasn’t been sent
{buyerName}’s order for {product} isn’t marked as shipped. Send it by {sendBy}.

[if delayButton]Can’t make it? Tell them the new day from the order, before this one passes. They can wait, or get their money back.[end]
[if noDelayButton]Can’t make it? Write to them, or refund the order.[end]

[Open the order]

Already sent it? Mark it shipped in the order.
```

`delayButton` where C30 is live (phase 1, M57).

### S-03 · New booking
Template `selling-booking` · hero bookings · BuildBase's own `booking-new` is off on Levuche (C6)

```
Subject: Booked: {product}, {bookingTimeShort}
Preview: {buyerName}, {bookingTime}.

## You have a new booking
{buyerName} booked {product}.

- When: {bookingTime}
[if bookingTimeBuyer]- For them: {bookingTimeBuyer}[end]
[if places]- Places: {places}[end]
[if paidCall]- Buyer paid: {total}
- You get, before Stripe’s card fee: {net}[end]
[if freeCall]- Price: free[end]

[See the booking]
Add it to your calendar →
```

### S-03b · The buyer moved it
Template `booking-moved-seller` · hero bookings

```
Subject: Moved: {product}, now {newTimeShort}
Preview: {buyerName} picked a new time.

## A booking has a new time
{buyerName} moved {product}.

- New time: {newTime}
- Was: {oldTime}

[See the booking]
Update your calendar →
```

### S-03c · The buyer canceled it
Template `booking-canceled-seller` · hero bookings

```
Subject: Canceled: {product}, {bookingTimeShort}
Preview: That time is free again.

## A booking was canceled
{buyerName} canceled {product} on {bookingTime}. That time is free for others again.
[if refunded]{refund} goes back to them, by your rule.[end]
[if sellerMoved]You had moved this call, so all {refund} goes back to them.[end]
[if noRefund]Nothing went back to them, by your rule.[end]
[if refundFailed]Their refund of {refund} didn’t go through. Send it from the order.[end]

[See the booking]
```

`refunded` or `sellerMoved` (C36, `cancelWhy: 'seller_moved'`), never both.

### S-03d · Two bookings at one time
Template `booking-overlap` · hero bookings

```
Subject: Two bookings at {bookingTimeShort}: move one
Preview: Someone paid after that time filled up.

## Two people have the same time
{buyerName} paid for {product} on {bookingTime} a moment after that time was taken. Move one of the two, or cancel one with a full refund. We tell the buyer by email.

[See your bookings]
```

### S-04 to S-04e · Service orders
Sent by Levuche. Hero orders (S-04e: billing). Today's words, with "request" replaced.

```
S-04 · template service-order-new
Subject: New order: {service}
Preview: Due by {dueDate}.
## You have a new service order
{buyerName} ordered {service}. It’s due by {dueDate}.
[if deposit]They paid {deposit} of {total}. You can charge the rest once you deliver.[end]
[if answers]What they asked for:
[each answer]- {question}: {answer}[end][end]
[Open the order]

S-04b · template service-order-due
Subject: Due {dueDate}: {service}
Preview: It isn’t delivered yet.
## A service order is due soon
{service} for {buyerName} is due by {dueDate}, and it isn’t delivered yet.
[Open the order]

S-04c · template service-order-late
Subject: Late: {service}
Preview: It was due by {dueDate}.
## A service order is late
{service} for {buyerName} was due by {dueDate}, and it isn’t delivered yet. Their order page says it’s late and how to write to you.
[Open the order]
Need more time? Write to them from the order, before they ask.

S-04d · template service-order-paid
Subject: Paid in full: {service}
Preview: {buyerName} paid the last {left}.
## The rest is paid
{buyerName} paid the last {left} for {service}. That’s all {total}.
[Open the order]

S-04e · template service-order-refused
Subject: Card refused: {service}
Preview: We asked {buyerName} to pay on their order page.
## The card was refused
{buyerName}’s card was refused for the last {left} of {service}. We asked them to pay it on their order page by {graceUntil}. You can also try the card again.
[if delivered]If it isn’t paid by then, their files from this order close, and the {paid} they paid stays with you.[end]
[if notDelivered]If it isn’t paid by then, the order is canceled and they get their {paid} back.[end]
[Open the order]

S-04e, `ended` · the last day passed
Subject: The rest wasn’t paid: {service}
Preview: {left} of {total} is still missing.
## The rest wasn’t paid
{buyerName} didn’t pay the last {left} for {service} by {graceUntil}, so nothing more is charged.
[if delivered]Their files from this order no longer open, and the {paid} they paid stays with you. You can still refund it.[end]
[if notDelivered]Nothing was delivered, so the order is canceled and their {paid} goes back to them.[end]
[Open the order]
```

Answers: up to 5, each cut at 500 characters with "…". They are what the buyer typed for this seller, so they may be in the email, as today.

### S-07 · Refund sent
Template `selling-refund` · hero billing

```
Subject: Refunded: {product}, {refund}
Preview: {actor} sent it.

## A refund went out
[if byTeam]{actor} refunded {refund} to {buyerName} for {product}.[end]
[if inStripe]{refund} went back to {buyerName} for {product}. Someone did it in Stripe.[end]
[if byAddress]{refund} went back to {buyerName} by itself, because you don’t ship to that address. Don’t send the order.[end]
[if byCountry]{refund} went back to {buyerName} by itself, because you don’t sell to their country.[end]
[if byLate]{refund} went back to {buyerName}, because {product} wasn’t sent in time and they didn’t want to wait. Don’t send what was canceled.[end]
[if byMissedCall]{refund} went back to {buyerName}, because you missed their call.[end]
[if byLateSilence]{refund} went back to {buyerName} by itself. They didn’t say by {answerBy} that they’d wait for {product}. Don’t send what was canceled.[end]
[if isCall]The booking is canceled, and that time is free again.[end]

- Order: {orderNumber}
- Refunded: {refund} of {total}
[if taxPart]- Of that, tax: {taxPart}[end]
- Levuche’s fee you get back: {feeBack}
[if reason]- Reason: {reason}[end]
[if notSentStock]- Not sent: {quantity}. Add them back to your stock if you still have them.[end]

Stripe keeps its card fee.

[See the order]
```

`isCall`: a call still to come, refunded in full (M40). `notSentStock`: goods refunded before they were sent; a page's stock doesn't change by itself (M90).

### S-08 · A refund didn't go through
Template `selling-refund-failed` · hero billing

```
Subject: A refund didn’t go through: {product}
Preview: {buyerName} is still owed {refund}.

## A refund didn’t go through
{refund} to {buyerName} for {product} didn’t go back. They’re still owed it.
[if noBalance]There isn’t enough in your Stripe balance. Try again after your next sale, or add money in Stripe.[end]
[if bankRefused]Their bank turned it down. Ask them how they’d like to be paid.[end]
[if otherReason]Stripe didn’t say why. Try again, and write to us if it fails twice.[end]
[if buyerTold]We told {buyerName} that it didn’t arrive.[end]
[if filesBack]Their files open again until the money is sent.[end]

[if noBalance][Try again][end]
[if otherReason][Try again][end]
[if bankRefused][See the order][end]
[if canSettle]Paid them another way? Say so on the order, and this goes off your list.[end]
```

`canSettle`: set by the sender with `bankRefused` once **I paid them another way** exists (C53, 30-api). In Release 1 it is never set, so the line isn't there. The buttons lead to the site's list of orders until SS-09 has an address of its own (40-infra 6.6).

`buyerTold` only when B-09 went. `bankRefused`: the same card can't take it, so a second try can't help; SS-09 has **I paid them another way**.

## 4.12 Seller: requests and messages (phase 3)

Hero messages, footer Seller.

### S-10 · A buyer asks for something
Template `selling-request`

```
Subject (refund):  {buyerName} asks for a refund: {product}
Subject (return):  {buyerName} wants to return {product}
Subject (cancel):  {buyerName} wants to cancel {product}
Subject (problem): {buyerName} has a problem with {product}
Subject (by the system): {buyerName} is still owed money: {product}
Preview: Answer by {deadline}.

## {asksTitle}
About {product}, bought on {orderDate}[if showMoney] for {total}[end]:
> {text}
[if hasFiles]With {fileCount} files.[end]

[if faulty]They told you within the time for something that’s missing, broken or not what you described. Then they can get a full refund, whatever your policy says.[end]
[if policy]Your refund policy: {refundSummary}[end]

Answer by {deadline}. After that they can write to Levuche.

[Answer in your Inbox]
```

`text` is cut at 200 characters (1.3 rule 10). Opened by the system: title "## {buyerName} is still owed {amount}", the line of 4.2 in place of the quote, and "Send it by {deadline}. After that this goes to Levuche." in place of "Answer by".

### S-11, S-12 · Reminders
Template `selling-request-reminder`

```
S-11, day 3
Subject: Still waiting for you: {buyerName}, {product}
Preview: You have until {deadline}.
## {buyerName} is waiting for your answer
{askedOnSeller} You have until {deadline}, {daysLeft} days from now.
[Answer in your Inbox]

S-12, day 6
Subject: Last day to answer {buyerName}: {product}
Preview: From {deadline} they can write to Levuche.
## Last day to answer {buyerName}
{askedOnSeller} From {deadline} they can write to Levuche about {product}.
[Answer in your Inbox]

Several at once
Subject: {count} buyers are waiting for your answer
Preview: The first is due {firstDeadline}.
## {count} buyers are waiting
[each request]- {buyerName}, {product}: answer by {deadline}[end]
[Answer in your Inbox]
```

### S-13 · Seven days passed
Template `selling-request-overdue`

```
Subject: You haven’t answered {buyerName}: {product}
Preview: They can write to Levuche now.

## Seven days have passed
{askedOnSeller} We told them they can write to Levuche now. You can still answer, and settle it between you.

[if mayPause]If buyers wait often, we may pause selling on your site.[end]

[Answer in your Inbox]
```

`mayPause` only when the Seller terms in force say so.

### S-15 · New message
Template `message-to-seller`

```
Subject: {buyerName} wrote about {product}
Preview: {messagePreview}

## {buyerName} sent you a message
> {messagePreview}
[if hasFiles]With {fileCount} files.[end]

[Read and answer]

Please answer in Levuche, not by email, so {buyerName} gets it.

- Order: {orderNumber}
```

### S-16a, S-16b · Returns
Templates `selling-return-sent`, `selling-return-arrived` · hero orders

```
S-16a
Subject: On its way back: {product}
Preview: {buyerName} sent it.
## A return is on its way
{buyerName} sent {product} back[if carrier] with {carrier}[end].
[if trackingNumber]- Tracking number: {trackingNumber}[end]
- Order: {orderNumber}
[See the return]

S-16b
Subject: Back with you: {product}. Refund it by {refundBy}
Preview: Check it, then refund {buyerName}.
## A return arrived
The tracking says {product} is back with you. Check it, then refund {buyerName} by {refundBy}.
[if mayRefund][Refund {buyerName}][end]
[if helper][See the return][end]
Something wrong with it? Tell them from the return before you refund.
```

`helper`: the shop helper may say yes to a return's shipping, but the refund needs the owner or an admin (M44).

### S-17 · The buyer kept their email
Template `selling-buyer-email-kept` · hero security

```
Subject: The email on order {orderNumber} stays as it was
Preview: The buyer says it’s right.

## The email wasn’t changed
You asked to move order {orderNumber} to another email. The person at the first email says it’s theirs, so nothing moved.

[if putBack]The order had moved on {movedOn}. It’s back with its first email since {date}.[end]

If someone else told you it was theirs, don’t send them anything about this order.

[See the order]
```

### S-18 · You said yes, and it isn't done
Template `selling-request-unfinished`

```
Subject: Finish what you agreed with {buyerName}: {product}
Preview: You said yes on {acceptedDate}.

## You said yes, and it isn’t done yet
[if doRefund]You agreed to refund {amount} to {buyerName}. It hasn’t gone out.[end]
[if doCancel]You agreed to cancel {product} for {buyerName}. It isn’t canceled yet.[end]
[if doRedeliver]You agreed to send {buyerName} their files again. They aren’t there yet.[end]

[Finish it]

[if doReturn]{buyerName} sent {product} back, and it reached you on {receivedDate}. Their refund hasn’t gone out.[end]

[if lastDay]Tomorrow this goes to Levuche, and we’ll look at it.[end]
```

### S-19 · Levuche looks at a request, asks you, and decides
Templates `selling-request-escalated`, `selling-request-asked`, `selling-request-decided`

```
Looking
Subject: Levuche is looking at {buyerName}’s request: {product}
Preview: You can still settle it yourself.
[if byBuyer]## {buyerName} wrote to Levuche
They wrote to us about {product}. We’ll read what you both wrote.[end]
[if notDone]## This request came to Levuche
You said yes to {buyerName} on {answeredDate}, and it isn’t done. So we’re looking at it.[end]
You can still answer them, or refund them, and then it’s settled.
[Open the request]

Asks you (staff's `note` with `tellSeller`, C10)
Subject: Levuche asks about {buyerName}’s request: {product}
Preview: Answer by {answerBy}.
## We need your answer
We’re looking at {buyerName}’s request about {product}, and ask you:
> {note}
Answer by {answerBy}. Only Levuche reads your answer. {buyerName} doesn’t see it, and doesn’t see this question.
[Answer Levuche]

Decided
Subject: About {buyerName}’s request: {product}
Preview: Here’s what we found.
## We looked at the request
> {note}
[if refunded]We refunded {refund} to {buyerName} from your sale.[end]
[if notRefunded]Nothing was refunded.[end]
[Open the request]
Something we missed? Reply to this email.
```

When `refunded`, S-36 goes too, with the money (C10). `answerBy` in "Asks you" is the day staff type. Its button opens SS-17 at the box **Levuche asks**, whose own button **Send to Levuche** posts C10's `answer-levuche`; never the box that {buyerName} reads.

## 4.13 Seller: bank disputes (phase 1)

Hero billing, footer Seller. The button opens SS-20 on that order.

**The day to answer** is always written `{dueDate}, {dueTime}, {zone}`: the bank's own cut-off, in the reader's zone when we know it, else in UTC. A date alone can be half a day off.

**An admin while Stripe's list isn't on** (`DISPUTES_LIST` off, as production starts): flag `askOwner`. Only the owner can sign in to Stripe then, so S-20 and S-21 say it and the button reads **See the facts**: SS-20 has **Send the facts to {ownerName}**. **Until SS-20 is live** (Release 1): the flag `hasFacts` isn't set, so an admin's email ends at "only they can sign in to Stripe and answer." and has no button. The owner's button, **Answer the dispute** or **See what to do**, then opens Stripe's own page of that dispute (`dashboardUrl`, C3).

The bank's reason, in words, whole sentences:

| Stripe's reason | `{reasonLine}` |
|---|---|
| fraudulent | The bank’s reason: the cardholder says they didn’t make this payment. |
| unrecognized | The bank’s reason: the cardholder doesn’t recognize this payment. |
| product_not_received | The bank’s reason: they didn’t get what they paid for. |
| product_unacceptable | The bank’s reason: it wasn’t what they expected. |
| credit_not_processed | The bank’s reason: they were told they’d get a refund. |
| duplicate | The bank’s reason: they were charged twice. |
| subscription_canceled | The bank’s reason: they had already stopped it. |
| anything else, or new | The bank didn’t give a clear reason. |

### S-20 · Opened
Template `selling-dispute-opened`

```
Subject: Answer by {dueDate}: a bank took back {amount}
Preview: {product}, order {orderNumber}.

## A buyer’s bank took back a payment
[if taken]{buyerName}’s bank took back the {amount} paid for {product} on {orderDate}.[end]
{reasonLine}

To get it back, send the bank proof of the sale by {dueDate}, {dueTime}, {zone}. If you don’t, the money stays with the buyer. You can also let it go.

[if askOwner]Ask {ownerName}: only they can sign in to Stripe and answer. [if hasFacts]You can send them the facts.[end][end]

[if canAnswer][Answer the dispute][end]
[if hasFacts][See the facts][end]

- Order: {orderNumber}
- Amount: {amount}
[if disputeFee]- Stripe’s fee for a dispute: {disputeFee}[end]

Don’t refund this order now. The buyer could be paid twice.
[if toSend]This order isn’t sent yet. Hold it back until the bank decides.[end]
[if requestOnHold]{buyerName}’s request about this order is on hold until the bank decides.[end]
```

When the bank only asks and no money moved (`warning_needs_response`):

```
Subject: Answer by {dueDate}: a bank is asking about {product}
Preview: No money has moved.

## A buyer’s bank is asking about a payment
{buyerName}’s bank is asking about the {amount} paid for {product} on {orderDate}. No money has moved.
{reasonLine}

You can refund the order now, which usually ends it, or explain the sale to the bank by {dueDate}, {dueTime}, {zone}.

[See what to do]
```

Here a refund is allowed and usual (M68). The line "Don’t refund this order now" and `requestOnHold` never go with this form: nothing is held while a bank only asks.

### S-21 · Last days to answer
Template `selling-dispute-due`

```
Subject (2 days or more): {daysLeft} days left to answer a dispute: {product}
Subject (1 day):          1 day left to answer a dispute: {product}
Subject (last day):       Answer the dispute today, before {dueTime}: {product}
Preview: The bank needs your proof by {dueDate}, {dueTime}, {zone}.

## The bank needs your answer by {dueDate}
You haven’t sent proof for the {amount} from {buyerName}’s bank. The last moment is {dueDate}, {dueTime}, {zone}. After that you can’t send any, and the money stays with the buyer.

[if askOwner]Ask {ownerName}: only they can sign in to Stripe and answer.[end]

[if canAnswer][Answer the dispute][end]
[if hasFacts][See the facts][end]

Choosing to let it go? Then there’s nothing to do.
```

`daysLeft` is counted when the email goes, not when it was planned. When the bank only asks (`inquiry`): title "## The bank’s question is still open", and "No money has moved. Refund the order, or answer by {dueDate}, {dueTime}, {zone}." in place of the paragraph.

### S-23 · Won
Template `selling-dispute-won`

```
Subject: The bank agreed with you: {product}
Preview: {amount} is back in your balance.

## You won the dispute
The bank agreed with you, so {amount} for {product} is back in your balance.
[if disputeFee]Stripe keeps its {disputeFee} fee for the dispute.[end]
[if keepsProduct]{buyerName} keeps what they bought.[end]

[See the order]
```

### S-24 · Lost
Template `selling-dispute-lost`

```
Subject: The bank sided with the buyer: {product}
Preview: {amount} stays with them.

## The bank sided with the buyer
{amount} for {product} stays with {buyerName}. The bank’s decision is final.
[if accessEnded]Their files from this order no longer open.[end]
[if notAnswered]No proof was sent by {dueDate}.[end]
[if feeAndShareBack]Levuche gives you back its {ownFee} fee and the {fanShare} set aside for {fanName}.[end]
[if feeOnlyBack]Levuche gives you back its {ownFee} fee on this sale.[end]
[if shareOnlyBack]The {fanShare} set aside for {fanName} comes back to you.[end]

[See the order]
```

The three fee lines come from `feeReturn: { own, share }` (C3): the fan's share always comes back to the seller on a lost dispute; Levuche's own fee by M24, and only when BuildBase says that it went back. One of the three, or none.

## 4.14 Seller: getting paid

Hero billing, footer Seller.

### S-30 · Payout on its way
Template `selling-payout-sent` · starts off

```
Subject: Your payout of {amount} is on its way
Preview: To your bank account ending {last4}.

## Your payout is on its way
{amount} is going to your bank account ending {last4}. Banks usually show it by {arrivalDate}.

[See your payouts]
```

### S-31 · Payout failed
Template `selling-payout-failed`

```
Subject: Your bank turned down a payout of {amount}
Preview: The money is back in your balance.

## A payout didn’t arrive
Your bank turned down {amount} for {siteName}, so it’s back in your balance. Nothing is lost.
[if owner]Check your bank account details. Once they’re right, it goes out again.[end]
[if admin]Ask {ownerName} to check the bank account. Only the owner can change it.[end]

[if owner][Check your bank account][end]
[if admin][See your payouts][end]
```

### S-32 · Stripe needs details, is still checking, or refused
Template `selling-details-needed`

```
[if needsDetails]
Subject: Add a few details to get paid
Preview: Your payouts wait until you do.
## Your payments account needs more from you
[if dueBy]Stripe needs a few more details from you by {dueBy}.[end]
[if noDueBy]Stripe needs a few more details from you.[end]
[if stillSells]You can still sell meanwhile, but your payouts wait.[end]
[if stopsSelling]After that your site can’t take orders until you add them.[end]
[Give the details]
[end]

[if stillChecking]
Subject: Stripe is still checking your details
Preview: There’s nothing you need to do.
## Stripe is still checking your details
{siteName} can’t sell yet. We email you when Stripe is done. There’s nothing you need to do. You can add products and write your policies meanwhile.
[See what’s left]
[end]

[if refused]
Subject: Stripe can’t open a payments account for {siteName}
Preview: Your site stays. It can’t sell.
## Stripe can’t open your payments account
Stripe looked at your details and said no, so {siteName} can’t sell. Your site and everything on it stay as they are. Stripe can tell you why, from your account there.
[Open Selling]
Think it’s a mistake? Reply to this email.
[end]
```

The button of `needsDetails` opens Bank account (SS-14); of `stillChecking` Start selling, where products can be made as drafts while Stripe checks (SS-02, step 7). `needsDetails` goes 14 and 3 days before `dueBy` (C6 `selling:details_due`), and once at once when there is no date. `stillChecking` goes once, 24 hours after the details were sent. `refused` goes when the seller's status says so.

### S-33 · Can't take orders
Template `selling-stopped`

```
Subject: {siteName} can’t take orders right now
Preview: Buyers read “Not taking orders right now”.

## Your site can’t take orders
Buyers at {siteAddress} read “Not taking orders right now”.
[if detailsMissing]Your payments account needs more details from you.[end]
[if onHold]Stripe put your payments account on hold. Look in your Stripe account for what it asks.[end]
[if unknown]Stripe stopped your payments account and didn’t say why.[end]

You can still see, send, deliver and refund the orders you have.

[See what to do]
```

### S-34 · Can take orders
Template `selling-resumed`

```
[if firstTime]
Subject: {siteName} can take orders now
Preview: Put your first product on sale.
## Your site can sell
Stripe is done with your details. Add your product to a page, put it on sale, then publish.
[Go on with Selling]
[end]

[if again]
Subject: {siteName} takes orders again
Preview: There’s nothing you need to do.
## Your site takes orders again
Everything that was on sale is on sale again. There’s nothing you need to do.
[See your site]
[end]
```

### S-35 · Levuche paused your selling
Template `site-selling-paused` · from Levuche, reason typed by a person

```
Subject: We paused selling on {siteName}
Preview: Here’s why, and what to do.

## We paused selling on your site
We paused selling on {siteAddress} on {date}.

Why:
> {reason}

What to do:
> {whatToDo}

Your site stays up. Orders you already have still need sending, delivering or refunding, and you can still do all of that.

[Open Selling]

Think this is a mistake? Reply to this email.
```

Staff can't send it with `reason` or `whatToDo` empty. Both together are `noticeText` in C24's pause call. BuildBase's own S-33 stays quiet for a pause that came from Levuche.

### S-36 · Levuche refunded one of your sales
Template `selling-refund-by-levuche`

```
Subject: We refunded one of your sales: {product}
Preview: {refund} went back to {buyerName}.

## We refunded one of your sales
We refunded {refund} to {buyerName} for {product}, from your sale.

Why:
> {reason}

- Order: {orderNumber}
- Levuche’s fee you get back: {feeBack}

[See the order]

Questions? Reply to this email.
```

### S-37 · The bank account changed
Template `selling-bank-changed` · hero security

```
Subject: The bank account for {siteName} changed
Preview: Payouts go to the account ending {last4} now.

## Your payouts go to a new bank account
Payouts for {siteName} go to the bank account ending {last4} since {date} at {time}, {zone}.

[Check your bank account]

Wasn’t it one of you? Write to us at once: reply to this email.
```

Who did it isn't said: Stripe doesn't tell us.

### S-38 · A product stopped selling (new, fixes D21)
Template `site-product-stopped` · hero orders · from Levuche

```
Subject: Buyers can’t buy {product} right now
Preview: One thing needs fixing on your site.

## Buyers can’t buy {product}
It’s on your site, but buyers read “Not taking orders right now”.
[if policy]Your {policyName} is missing. Write it or link to it, then publish.[end]
[if shipping]No shipping rate can send it any more. Add one for the countries you ship to.[end]
[if contact]There’s no email buyers can write to. Add one in Seller details. It counts at once.[end]
[if product]The product was changed, archived or taken off sale. Check it, then put it on sale again.[end]

[if policy][Write your policy][end]
[if shipping][Set up shipping][end]
[if contact][Add your email][end]
[if product][Open the product][end]
```

### S-39 · Confirm the email buyers write to
Template `seller-contact-code` · hero security · footer Seller, first sentence only

```
Subject: Confirm this email for {siteName}
Preview: The code works once, for 30 minutes.

## Confirm this email
## {code}
Someone on the team of {siteName} wants buyers to write to this email. Type the code in Levuche to confirm it. It works once, for 30 minutes.

Buyers get this address on their orders, and their replies come here.

Didn’t ask? Ignore this email, and nothing changes.
```

Sent by `PUT WS/selling/contact` to a new address (C27). Until it's confirmed, buyers see and use the old one (1.4). The code never stands in the subject.

## 4.15 Seller: closing a site (phase 1, Levuche)

Hero billing, footer Seller.

### S-40 · You started closing
Template `site-closing`

```
Subject: You’re closing {siteName}
Preview: Its pages are down. You can undo this until {undoUntil}.

## {siteName} is closing
{actor} started closing {siteName} on {date}. All its pages are down since then, and visitors read that it takes no new orders.

[if somethingOpen]Still to finish:
[each open]- {line}[end][end]
[if nothingOpen]Nothing is open. It closes for good on {finalOn}.[end]

[See what’s left]

Changed your mind? Undo it until {undoUntil}. Only wanted to stop selling? Undo it, take your products off your pages, and publish.
[if buyersTold]We email {buyerCount} buyers tomorrow that you’re closing. Undo it before then and they hear nothing.[end]

[if paidEver]Keep your Stripe account open. Refunds and bank disputes can still come until {finalOn}, and they need it.[end]
```

`{line}` is a whole sentence, singular and plural: "1 order to send" / "{n} orders to send" · "1 service order to deliver" / "{n} service orders to deliver" · "1 call to come" / "{n} calls to come" · "1 request to answer" / … · "1 bank dispute" / … · "1 refund on its way" / … · "1 membership, until its paid time ends" / … · "1 refund that didn’t go through" / "{n} refunds that didn’t go through" · "{amount} still to reach your bank" · "A payout your bank turned down" · "Your Stripe balance is {amount} below zero" · "Fans are owed {amount}. We pay it when it’s due."

`{line}` also: "1 parcel that came back" / "{n} parcels that came back". What was refunded in full or lapsed unpaid is no line (C2).

**Closed by Levuche** (`byLevuche`, reason `platform`): the same rows and button, other words, and nothing about undoing, which the owner can't do:

```
Subject: We’re closing {siteName}
Preview: Its pages are down. Your buyers keep their orders and files.

## {siteName} is closing
Levuche started closing {siteName} on {date}. {reasonText} All its pages are down, and it takes no new orders.
[if callsCanceled]We canceled {n} calls and refund your buyers from your balance.[end]

[if somethingOpen]Still to finish:
[each open]- {line}[end][end]

[See what’s left]

[if paidEver]Keep your Stripe account open. Refunds and bank disputes can still come until {finalOn}, and they need it.[end]

Think it’s wrong? Reply to this email.
```

Lines nobody can press end in "Nothing for you to do": fans owed, money on its way to the bank, a dispute that is already with the bank, a refund on its way.

`finalOn` = `closesAfter` (C2): the later of 180 days after the last payment and 30 days after the press (M8); a site with only free orders has no payment to count from, so it's the 30 days, and `paidEver` is false. Never "closes today" or "right away" (M32).

### S-41 · Still open
Template `site-closing-open`

```
Subject: {count} things left before {siteName} can close
Subject (1): 1 thing left before {siteName} can close
Preview: {firstLine}

## Still open on {siteName}
[each open]- {line}[end]

[Finish them]

{siteName} closes for good once nothing is open, and not before {finalOn}.
```

### S-42 · Closed for good
Template `site-closed`

```
Subject: {siteName} is closed
Preview: Your buyers keep what they paid for.

## {siteName} is closed
{siteAddress} is closed for good. Your buyers can still open their orders, invoices and files. You can still see your orders and answer buyers in Levuche.

Nobody else gets the address. Want to sell here again one day? Write to us at levuche.com/contact.

[See your orders]

Keep your Stripe account open if you can. A bank dispute or a refund can still come, though that’s rare now.
```

### S-43 · Closing undone
Template `site-closing-undone`

```
Subject: {siteName} is open again
Preview: Check it, then put it back online.

## {siteName} is open again
{actor} undid the closing on {date}. What was on sale when you closed is back. Your site is offline until you put it back online.

[if membershipsEnded]Memberships that were set to end still end. Members can join again.[end]
[if buyersTold]We told {buyerCount} buyers that you were closing. They get no email that you’re back.[end]
[if callsCanceled]The calls you canceled stay canceled.[end]
[if itemsNotBack]These aren’t back on sale, because something is missing: {itemTitles}. Check them under Products.[end]

[Open your site]
```

The button opens the site's Home, where **Put it back online** is the one main button.

### S-44 · The owner is gone
Template `site-owner-gone`

```
Subject: {siteName} takes no new orders
Preview: Its owner’s account is gone.

## {siteName} takes no new orders
[if ownerDeleted]Its owner deleted their Levuche account, so {siteName} is closing. Buyers keep their orders and files.[end]
[if ownerBlocked]Its owner can’t use Levuche any more, so {siteName} no longer takes orders.[end]
[if workspaceDeleted]{siteName} was deleted from its owner’s account, so it’s closing. Buyers keep their orders and files.[end]

[if somethingOpen]Still to finish:
[each open]- {line}[end]
As an admin you can still send, deliver and answer. If you can’t, reply to this email.[end]

[See what’s left]
```

## 4.16 Seller: fans

Hero earnings, footer Seller. A fan's email or PayPal address is never shown.

```
S-50 · template fan-waiting
Subject: Someone wants to share {siteName}
[if fanName] Subject: {fanName} wants to share {siteName}[end]
Preview: They can’t earn until you say yes.
## Someone is waiting for your answer
[if fanName]{fanName} asked to join “{program}”.[end]
[if noFanName]Someone asked to join “{program}”.[end]
They get their link once you say yes.
[See who it is]

S-51 · template fan-joined
Subject: {fanName} shares {siteName} now
Preview: They earn {percent}% of the sales they bring.
## A new fan joined
{fanName} joined “{program}” and earns {percent}% of the sales they bring.
[See your fans]

S-52 · template selling-fan-reviewed
Subject: About {fanName}, who you removed
Preview: We looked at what they hadn’t been paid.
## We looked at the removal
[if fair]{fanName} broke the terms, so the {amount} they hadn’t been paid comes back to you.[end]
[if unfair]{fanName} didn’t break the terms, so we pay them the {amount} they earned before you removed them.[end]
> {note}
[See your fans]
```

Without a name, "A fan" stands at the start of a sentence, "this fan" inside.

## 4.17 Seller: lists, terms, team

```
S-55 · template selling-buyers-exported · hero security
Subject: Your buyers list was downloaded
Preview: {actor} downloaded it on {date}.
## Your buyers list was downloaded
{actor} downloaded the list of buyers of {siteName} on {date} at {time}, {zone}: {count} buyers, with their names and emails.
Use it only for their orders, or for news if they said yes.
[See your buyers]
[if notReader]Didn’t expect this? Check who’s on your team, then reply to this email.[end]

S-60 · template seller-terms-change · hero billing
Subject: The Seller terms change on {date}
Preview: Here’s what’s different.
## The Seller terms change on {date}
What’s different:
[each change]- {change}[end]
Agree to them any time, once for {siteName}. What’s on sale stays on sale until {stopsOn}. If you haven’t agreed by then, your site stops selling until you do. Your pages stay up either way.
[Read and agree]

S-61 · template seller-terms-due · hero billing

day · the terms start
Subject: Agree to the new Seller terms for {siteName}
Preview: Your site keeps selling until {stopsOn}.
## The new Seller terms are here
They started today. What’s on sale stays on sale until {stopsOn}, then your site stops selling until you agree. Until you agree you can publish everything but changes to what you sell.
[Read and agree]

week · 7 days before the stop
Subject: {siteName} stops selling on {stopsOn}
Preview: Agree to the new Seller terms to go on.
## Your site stops selling on {stopsOn}
You haven’t agreed to the new Seller terms yet. Agree before {stopsOn}, and nothing changes for your buyers.
[Read and agree]

stopped · 30 days after the terms started
Subject: {siteName} stopped selling
Preview: Agree to the new Seller terms to start again.
## Your site stopped selling
[if owner]You haven’t agreed to the new Seller terms, so {siteName} takes no new orders since {date}. Agree, and everything that was on sale is on sale again at once.[end]
[if admin]{ownerName} hasn’t agreed to the new Seller terms, so {siteName} takes no new orders since {date}. Only the owner can agree.[end]
Your pages stay up. Orders you have still need sending, delivering or refunding.
[if owner][Read and agree][end]
[if admin][See your orders][end]

S-62 · template seller-holder-gone · hero billing
Subject: {siteName} needs someone to set up selling again
Preview: {name} no longer has access.
## Selling needs setting up again
{name} set up selling for {siteName} and no longer has access to it. What’s on sale stays on sale. Nobody can publish changes to what you sell until the owner agrees to the Seller terms again. Everything else can be published.
[if owner][Start selling][end]
[if admin]Ask {ownerName}: only the owner can do this.
[Open Selling][end]
```

`stopsOn` is 30 days after the day the new terms start (M79). A site that never agrees isn't closed: it only stops selling.

## 4.18 Handing a site over (phase 4)

Hero team. Footer: S-70, S-72b Account; the others Seller.

```
S-70 · template ownership-offered
Subject: {ownerName} wants to hand {siteName} to you
Preview: Say yes or no by {expiresOn}.
## You’re offered a site
{ownerName} wants to make you the owner of {siteAddress} on Levuche.
If you say yes:
- You own the site, its pages and its team.
- You set up your own payments before it sells again.
- Orders made before stay with {ownerName}, who still answers for them.
[See the offer]
The offer ends on {expiresOn}. Don’t know {ownerName}? Do nothing, and nothing happens.

S-73 · template ownership-offer-sent
Subject: You offered {siteName} to {newOwnerEmail}
Preview: They have until {expiresOn}.
## Your offer is out
You offered {siteName} to {newOwnerEmail} on {date}. They have until {expiresOn} to say yes. Until then nothing changes, and you can take it back.
[See the offer]
Wasn’t it you? Take the offer back, sign out everywhere, then reply to this email.

S-71a · template ownership-accepted
Subject: {newOwnerName} is the owner of {siteName} now
Preview: Your earlier orders stay with you.
## {siteName} has a new owner
{newOwnerName} said yes on {date}, so the site is theirs.
[if staysAdmin]You’re still on the team as an admin.[end]
[if leaves]You’re no longer on its team.[end]
Orders from before {date} stay yours: you still send, deliver, refund and answer for them, and their money still goes to your bank.
Keep your Stripe account open until {finalOn}, for refunds and bank disputes.
[See your orders]

S-72a · template ownership-ended
Subject: Your offer of {siteName} ended
Preview: You’re still its owner.
## You’re still the owner of {siteName}
[if declined]{newOwnerEmail} said no.[end]
[if expired]{newOwnerEmail} didn’t answer by {expiresOn}.[end]
Nothing changed. You can offer it again, to them or to someone else.
[Open your site]

S-72b · template ownership-withdrawn
Subject: {ownerName} took back the offer of {siteName}
Preview: There’s nothing to do.
## The offer is taken back
{ownerName} took back the offer to make you the owner of {siteName}. There’s nothing you need to do.

S-74 · template ownership-new-owner
Subject: {siteName} is yours now
Preview: Set up your payments to sell again.
## {siteName} is yours
The site, its pages and its team are yours since {date}. It’s live, but it doesn’t sell until you agree to the Seller terms and set up your own payments.
Buyers from before said yes to news from {ownerName}, not from you, so you can’t email them news.
[Start selling]

S-71b · template ownership-team
Subject: {siteName} has a new owner
Preview: {newOwnerName}, since {date}.
## {siteName} has a new owner
{newOwnerName} owns {siteName} since {date}. Your place on the team stays the same.
[Open the site]
```

Where one company keeps its Stripe account (C18 `keepSeller`), the lines on earlier orders and payments are replaced by: "Orders, payments and payouts go on as before."

---
## 4.19 Fans (phase 2)

Hero earnings (F-10, F-11, F-17: security). Footer Fan. PayPal only. The buyer is never named and the product never said.

```
F-01 · template affiliate-invited
Subject: {seller} invites you to share their site and earn
Preview: You get {percent}% of what people buy through your link.
## Share {seller} and earn
{seller} invites you to share {siteAddress}. You get your own link, and {percent}% of what people buy through it.
[See how it works]
Nothing happens until you join. Don’t know {seller}? You can ignore this email.

F-02, F-03 · template affiliate-approved
Subject: You share {seller} now
Preview: Your link is ready.
[if joined]## Here’s your link[end]
[if saidYes]## {seller} said yes. Here’s your link[end]
{fanLink}
When someone opens it and buys in the same visit, you earn {percent}%. Your share is held for {holdDays} days, in case the buyer gets a refund. Then we pay it to you through PayPal[if minimum], once you have {minimum}[end].
[if noPayPal]Add your PayPal email, your country and your legal name, so we can pay you. A new PayPal email waits {hold} before the first payment.[end]
[See your earnings]
When you share it, say next to your link that you earn from it. You don’t earn on what you buy yourself.

F-02b · template affiliate-asked
Subject: You asked to share {seller}
Preview: We’ll email you their answer.
## {seller} has your request to join
{seller} says yes to each person. We’ll email you their answer. You get your link then.

F-04 · template affiliate-refused
Subject: About sharing {seller}
Preview: They said no this time.
## {seller} said no this time
You asked to share {seller}, and they said no. There’s nothing you need to do.
If you think it’s for a reason the law forbids, write to us at levuche.com/contact.

F-05 · template affiliate-paused
Subject: {seller} paused your link
Preview: What you earned before is still paid.
## Your link is paused
Sales through your link to {seller} don’t count from {date}. What you earned before is still paid after its hold.
[See your earnings]

F-05, for the terms · the same template, flag `terms`, one email for all programs
Subject: Your links are paused until you agree to the new terms
Preview: Agree, and new sales count again.
## Your links are paused
You haven’t agreed to the new terms for sharing sites, so sales through your links don’t count since {date}. Agree, and new sales count again at once. What you earned before is still paid.
[each program]- {seller}[end]
[Read and agree]

F-05b · template affiliate-resumed
Subject: Your link to {seller} works again
Preview: New sales count from {date}.
## Your link counts again
Sales through your link to {seller} count again from {date}.
[See your earnings]

F-06 · template affiliate-removed
Subject: You no longer share {seller}
Preview: New sales through your link don’t count.
## {seller} ended your part in their program
New sales through your link don’t count from {date}.
[if unpaid]You have {unpaid} that isn’t paid yet. Levuche looks at why first. If you kept to the terms, we pay it to you.[end]
[if nothingUnpaid]Nothing you earned is still waiting.[end]
[See your earnings]
Read the terms →
Think it’s unfair? Reply to this email.

F-06b · template affiliate-reviewed
Subject: About what you earned from {seller}
Preview: We looked at it.
## We looked at your earnings
[if kept]You kept to the terms, so we pay you {amount} after its hold.[end]
[if broke]You didn’t keep to the terms, so the {amount} that wasn’t paid goes back to {seller}.[end]
> {note}
[See your earnings]
Something we missed? Reply to this email.

F-07 · template commission-earned · once a day, all programs
Subject: You earned {amount} yesterday
Preview: From sales through your links.
## Someone bought through your link
[each program]- {seller}: {amount}, held until {holdUntil}[end]
It’s held in case the buyer gets a refund.
[See your earnings]
Don’t want these? Turn them off under Earnings, for one seller or for all.

F-08 · template commission-reversed
Subject: {share} from {seller} was taken back
Preview: A sale was refunded.
## A sale you brought was refunded
A buyer of {seller} got their money back, so your {share} for that sale goes too.
[if alreadyPaid]We had already paid you for it, so it comes off what you earn next.[end]
[See your earnings]

F-09 · template affiliate-payout-paypal
Subject: We sent you {amount} by PayPal
Preview: To {paypalEmailMasked}.
## Your money is on its way
We sent {amount} to {paypalEmailMasked}.
[each program]- {seller}: {amount}[end]
No PayPal account on that email yet? Open one with it within 30 days, or the money comes back and waits for you.
[See your earnings]

F-10 · template affiliate-destination-confirm · to the new address
Subject: Confirm your PayPal email for Levuche
Preview: The link works for 48 hours.
## Is this your PayPal email?
Someone asked us to pay their Levuche earnings to {paypalEmail}. If that’s you, confirm it.
[Yes, pay me here]
The link works once, for 48 hours. After you confirm, the first payment here waits {hold}. Not you? Do nothing, and no money goes here.

F-11a · template affiliate-destination-pending · to the account's email
[if change]Subject: You asked to change your PayPal email[end]
[if first]Subject: You asked us to pay you at a PayPal email[end]
Preview: Nothing changes until it’s confirmed.
[if change]## You asked to change where we pay you
We sent a link to {paypalEmailMasked}. Until it’s opened, we still pay you at {oldPaypalEmailMasked}.[end]
[if first]## You told us where to pay you
We sent a link to {paypalEmailMasked}. Until it’s opened, we don’t pay anywhere.[end]
[Check where you’re paid]
This wasn’t me, stop it → (without signing in)

F-11b · template affiliate-destination-changed · to the account's email
Subject: Your PayPal email for Levuche changed
Preview: Your next payment waits until {holdUntil}.
## We pay you at a new PayPal email
From now on we pay you at {paypalEmailMasked}, for every program you’re in.
Your next payment waits until {holdUntil}, so there’s time to stop it if this wasn’t you.
[Check where you’re paid]
This wasn’t me, stop it → (works until {holdUntil}, without signing in)
It also signs you out everywhere. Then make sure only you can open this inbox.

F-11c · template affiliate-destination-old · to the old PayPal address
Subject: Levuche earnings no longer go to this PayPal email
Preview: Someone changed it on {date}.
## This PayPal email was taken off
Levuche earnings that went to this PayPal email go to another one since {date}.
Wasn’t it you? Reply to this email at once.

F-12 · template affiliate-payout-returned
Subject: Your payment of {amount} came back
Preview: It’s safe and waits for you.
## We couldn’t pay you
PayPal sent back the {amount} we sent to {paypalEmailMasked}. Nothing is lost. No PayPal account with that email yet? Open one, then press **Try this email again**. Or give us another email. Then we send it again.
[Check how you’re paid]

F-13 · template affiliate-destination-missing
[if noAddress]
Subject: Add your PayPal email to get {amount}
Preview: Your earnings are ready.
## Your earnings are ready
You have {amount} ready to pay, and we don’t know where to send it.
[Add your PayPal email]
[end]
[if noDetails]
Subject: Two details, and we can pay you {amount}
Preview: Your country and your legal name.
## Tell us who we’re paying
You have {amount} ready to pay. Before the first payment we need your country and your legal name, for tax records.
[Add them]
[end]
[if taxForm]
Subject: A tax form is missing for your {amount}
Preview: It takes a few minutes.
## We need a tax form from you
You have {amount} ready to pay. Before we can send it, the tax rules ask for a form from you.
[See what’s needed]
[end]
[if noPayPalThere]
Subject: PayPal can’t pay people in {country}
Preview: Your earnings wait for you.
## We can’t pay you there yet
You have {amount} ready to pay, but PayPal can’t pay people in {country}. If your country changes, tell us on your earnings page.
[See your earnings]
[end]
Your earnings wait for you.

F-14 · template affiliate-rate-changed
Subject: Your share from {seller} changes on {date}
Preview: {newPercent}% from {date}.
## Your share changes
From {date} you earn {newPercent}% of sales through your link to {seller}. Until then it’s {oldPercent}%. What you earned before keeps the old share.
[See your earnings]

F-15 · template affiliate-program-closed
Subject: {seller}’s program has ended
Preview: What you earned is still paid.
## {seller}’s program has ended
[if siteClosing]{seller} is closing their site, so your link no longer opens it.[end]
[if programEnded]{seller} ended their affiliate program, so new sales don’t count.[end]
[if unpaid]The {unpaid} you’ve earned is still paid after its hold, however little it is.[end]
[if paidLater]A small amount like this is paid after {date}, once {seller} can’t open again.[end]
[See your earnings]

F-16 · template affiliate-terms-change
Subject: The terms for sharing sites change on {date}
Preview: Here’s what’s different.
## The terms change on {date}
What’s different:
[each change]- {change}[end]
They count for sales after {date}. Agree to them by {agreeBy}, once for every seller you share:
[each program]- {seller}[end]
If you don’t, your links stop counting after that, until you agree. What you earned before is still paid.
[Read and agree]

F-17 · template affiliate-destination-kept
Subject: Your PayPal email stays the same
Preview: The change was stopped.
## Your PayPal email stays the same
[if stopped]The change you asked about was stopped.[end]
[if ranOut]Nobody opened the link we sent, so the change ended.[end]
We still pay you at {oldPaypalEmailMasked}.
[Check where you’re paid]
```

- `{paypalEmailMasked}`: first letter, dots, the domain: "s•••@example.com".
- `{hold}`: "72 hours", from the setting. It counts after every confirmed address, the first one too (C14): someone whose money waits and who never gave an address is the best target for a thief.
- F-02 to F-15 for Levuche's own program: "Levuche" as {seller}, and the link line reads the same.
- F-10's button opens `/earnings/paypal/confirm?p=<payee id>&token=…` on the buyer site, the stop link of F-11a and F-11b `/earnings/paypal/stop?p=<payee id>&token=…`: each a page with one button that posts (C14), so a mail scanner presses nothing. Both work signed out.
- F-16 is sent by Levuche, which keeps the terms' texts and who agreed (M9, FL-27). Its button opens SB-20's **Agree and go on**: one press agrees for every program under the same version (M80). Someone who hasn't agreed 30 days after the day is paused (`pausedFor: 'terms'`): F-05 goes in its form for the terms, and agreeing starts every link again at once.
- F-15 (M99): an ended program pays without the least amount. `paidLater` for a closing site whose undo is still possible (`reversibleUntil`) when the sum is under the least amount; never for a program its owner deleted.
- F-13 never says that money will be lost: no rule in the code ends it. `taxForm` is sent only where a form is needed. We never ask for a tax number in an email, a message or on our own pages.
- "Stop it" in F-11a and F-11b (C14 `…/stop`): the earlier address counts again, or none, and every session of the person ends, at the sellers’ addresses within about five minutes (C58). After the 72 hours the page says it's too late, and L-06 goes.

## 4.20 Accounts

Hero security unless said. Footer Account.

```
A-01 · template sign-in-code
Subject: Your sign-in code for Levuche
Preview: It works once, for 10 minutes.
## Your sign-in code
## {code}
It works once, for 10 minutes. Type it on the page where you asked for it. Nobody from Levuche will ever ask you for it.
Asked for on {date} at {time}, {zone}[if where], near {where}[end][if device], on {device}[end].
Didn’t ask? You can ignore this email. Nobody can sign in without the code.

A-02 · Levuche, no template · from "{seller} via Levuche" · hero orders
Subject: Sign in to see what you bought from {seller}
Preview: The link works once, for 15 minutes.
## Sign in to {seller}
[if bought]Open your purchases from {seller}.[end]
[if shares]Open your link and earnings at {seller}.[end]
[Sign in]
The link works once, for 15 minutes. Didn’t ask? You can ignore this email. Nobody can sign in without the link.

A-03 · template new-device-login
Subject: New sign-in to your Levuche account
Preview: {date}, {time}[if where], near {where}[end].
## Was this you?
Someone signed in to your Levuche account.
- When: {date}, {time}, {zone}
[if where]- Near: {where}[end]
[if device]- On: {device}[end]
If it was you, there’s nothing to do. If it wasn’t, sign out everywhere, then make sure only you can open this inbox: whoever reads it can sign in.
[Sign out everywhere]
It also signs you out at every seller’s site.

A-04 · template welcome · creator client only
Today’s words stay (content/welcome.md). It must never go to someone who signs in at the buyer site or joins a program: it greets a person who makes a site.

A-05 · template email-add-code · to the new address
Subject: Confirm this email for Levuche
Preview: The code works once, for 10 minutes.
## Confirm this email
## {code}
Type this code to add {newEmail} to your Levuche account. It works once, for 10 minutes. Didn’t ask? Ignore this email, and nothing changes.

A-05b · template email-add-taken · to an address that has its own account
Subject: Someone tried to add this email to another account
Preview: Nothing changed.
## This email has its own Levuche account
Someone asked to add {newEmail} to another Levuche account. It already has one, so nothing changed.
If it was you, sign in with {newEmail} to see what you bought with it. If it wasn’t, there’s nothing to do.
[Sign in]

A-06 · template email-added · to every other address
Subject: An email was added to your Levuche account
Preview: {newEmailMasked} can sign in now.
## An email was added
{newEmailMasked} can sign in to your account since {date}, and orders made with it show there.
[See your account]
Wasn’t it you? Take it off and sign out everywhere → (works for 72 hours)

A-07 · template email-changed
To the old address:
Subject: Your Levuche email changed
Preview: You sign in with another email now.
## Your email changed
You sign in to Levuche with {newEmailMasked} since {date}. Emails about your orders go there. This address no longer signs in.
Wasn’t it you? Undo it and sign out everywhere → (works for 72 hours)
To the new address:
Subject: You sign in to Levuche with this email now
Preview: Your orders and earnings came with you.
## This is your email for Levuche now
You sign in with {newEmail} since {date}. What you bought and earned is still there.
[See your account]

A-08 · template email-removed · to it and to the main one
Subject: An email was taken off a Levuche account
Preview: {emailMasked} no longer signs in.
## An email was taken off
{emailMasked} no longer signs in to this Levuche account since {date}. Orders made with it stay in the account.
[See your account]
Wasn’t it you? Reply to this email.

A-09 · template account-deletion-asked
Subject: Your Levuche account will be deleted on {date}
Preview: Until then you can keep it.
## We’ll delete your account on {date}
You asked us to delete your account. Until {date} you can change your mind.
After {date}:
- Your files no longer open, not even from your receipts. A receipt’s link shows the order without your name.
- Your purchases, requests and messages no longer show.
[if payOut]- The {ready} you’ve earned that is ready is paid out before then, also when it’s less than the least amount.[end]
[if giveUp]- You chose to give up {held} that is still held.[end]
[if memberships]- Your memberships end with the time you’ve paid for.[end]
[if disputeOpen]- An order your bank is looking into keeps your details until the bank decides.[end]
Before then, save the files you want to keep.
[Keep my account]
Save your files →
Wasn’t it you? Keep the account, then sign out everywhere.

A-10 · template account-deleted · the last email
Subject: Your Levuche account is deleted
Preview: We won’t email you again.
## Your account is deleted
Your Levuche account and what was in it are gone. Sellers keep a record of each sale without your name and address, because sellers have to keep records of their sales. We won’t email you again.

A-12 · template data-export-ready
Subject: Your copy of your Levuche data is ready
Preview: It’s there for 24 hours.
## Your copy is ready
You asked for it on {askedDate}[if where], near {where}[end]. It holds your orders, invoices, requests, messages and earnings. The files you bought aren’t in it, and it holds no links that open an order.
[Get your copy]
It’s there for 24 hours. You sign in again to get it. After that, ask for a new one.
Wasn’t it you? Sign out everywhere →

A-13 · template account-deletion-canceled
Subject: You kept your Levuche account
Preview: Nothing was deleted.
## Your account stays
Nothing was deleted. Everything is where it was.
[if membershipsEnd]Memberships that were set to end still end. You can keep them from each order.[end]
[See your purchases]
```

- A-02's HTML uses the shared shell, not its own colors (F7). It still sends no BuildBase template, and needs `category: "auth"` (os#3352).
- A-12's button opens `/account` on the buyer site, never the file itself, so a forwarded email opens nothing (C21). Making the copy and getting it both ask for a recent sign-in.
- A-03's button opens `/account/sign-out-everywhere`, A-09's `/account/delete`, its files link `/account/delete/files`.
- A-05 to A-08 on the buyer site come with SB-40, which is built when asked for (M96). Until then nobody changes the main email there: they sign in with the other one.
- A-01's subject keeps the code out, so it doesn't show on a locked phone.
- A-09, and SB-36, say one thing about receipts: they open the order without your name, not the files (M23, C21).
- A-09's money lines (M89): `payOut` when something is ready, paid without the least amount; `giveUp` only when the person ticked it (`forfeit`, C21). Held money nobody gave up makes the deletion wait first (SB-36).
- A-09 on files: M23. If the owner decides that receipts keep opening files, that line becomes "- Your files open only from the links in your receipts." and nothing else changes.

## 4.21 Levuche's team

```
L-01
Subject: A request reached us: order {orderNumber}
{siteAddress}. Kind: {kind}. Asked on {askedDate}, {daysWaiting} days ago. Why it's here: {the buyer wrote / a yes wasn't done / the site is closed}. [if again]Nobody answered it for 3 days.[end] Seller answered: {yes or no}. Amount: {total}.
Open it: {staffLink}

L-02
Subject: Emails: {sent} of {limit} sent today
{sent} of {limit} order emails are sent today at {time} UTC. News waits since 60%. Emails that readers can turn off wait from now. Receipts, order emails, sign-in and money emails still go.
Waiting: {waiting}. Raise the limit: {consoleLink}

L-03
Subject: A removed fan has {amount} unpaid
Program {program} at {siteAddress}. Removed on {date}. Decide whether it was fair: {staffLink}

L-04
Subject: A site can’t close: {siteAddress}
Closing since {date}. Open: {openList}. [if noOwner]Nobody is left on its team.[end]
Open it: {staffLink}

L-05
Subject: A payment fits no order: {amount}
Paid {paid}, the order says {total}. Order {orderNumber}, {siteAddress}. The buyer has nothing yet and reads "We’re checking your payment". Refund it or fix it by hand: {staffLink}

L-06
Subject: “This wasn’t me” after a change was done
[if order]Change {changeId} on order {orderNumber}, {siteAddress}, moved {movedAt}, reported {reportedAt}.[end]
[if paypal]PayPal email of a fan changed {changedAt}, reported {reportedAt}, after its 72 hours.[end] Check it: {staffLink}

L-07
Subject: An important email couldn’t be sent: {messageId}
{messageId} for order {orderNumber}, {siteAddress}. Reason: {code}. Tries: {tries}. Open it: {staffLink}

L-08
Subject: A seller of goods nears the large-seller rules
{siteAddress}: {sales} sales of goods to US buyers in 12 months, {gross}. The rules start at 200 sales and $5,000. Check what to ask them: {staffLink}

L-09
Subject: The fans’ balance is short by {amount} {currency}
Owed to fans: {owed}. In the fans’ balance: {balance}. Held {held}, ready {ready}, under review {review}, no address {noAddress}. Move the money before the next run: {staffLink}
```

---
# 5. Every screen's words

**How to use.** Each screen lists every string on it. "Keep" means the string is in code today with these words. A string that is in today's code and not listed here is removed, except where a line says "the rest stays". The key names follow section 7.

## 5.0 Shared words

| Key | Where | Words |
|---|---|---|
| `common.loading` (sr) | Any part that loads | Loading… |
| `common.cantLoad` | A part didn't load | We can’t show this right now. Nothing is lost. · **Try again** |
| `common.cantLoadStillBad` | After 2 failed tries | Still not working. Try again in a few minutes. · **Try again** |
| `common.offline` | No connection | You’re offline. What’s here may be old. |
| `common.tooMany` | 429 | Too many tries. Wait a few minutes, then try again. |
| `common.notSaved` | A form failed | That didn’t go through. Your text is still here. · **Try again** |
| `common.notSavedNoText` | A press failed | That didn’t go through. Nothing changed. · **Try again** |
| `common.changed` | 409, the thing moved on | This changed while you were looking. Here’s how it stands now. |
| `common.paused` | Any press while writes are paused (`WRITES_PAUSED`, 40-infra 1.8) | We’re putting something right. Nothing was changed or charged. Try again in a few minutes. · **Try again** |
| `common.signedOut` | 401 | You’ve been signed out. Sign in again and you’ll come back here. · **Sign in** |
| `common.fix` | Form came back with errors | **Fix {count, plural, one {1 thing} other {# things}} to go on:** then a link to each field, by its label (D35) |
| `common.fixTitle` | Browser tab, same case | Fix this: {page title} |
| `common.showMore` | A long list that is folded | Show {n} more |
| `common.slowPart` | A part that needs a script and hasn’t started after 10 seconds (dashboard) | This part is slow to open. · **Reload** |
| `common.taking` | 409 in progress, asked 5 times | This is taking longer than usual. Look again in a minute. |
| `common.saved`, `common.copied` | Toast | Saved · Copied |
| `common.copyByHand` | Copy failed | Select it to copy it. |
| `common.older`, `common.newer` | Lists | Show older · Show newer |
| `common.newTab` (sr) | A link that leaves | (opens in a new tab) |
| `common.optional` | Field label | {label} (optional) |
| `common.charactersLeft` (sr, polite) | From 20 left | {n} characters left |
| `common.close`, `common.cancel`, `common.notYet` | Dialogs | Close · Cancel · Not yet |
| `common.busy.*` | A button while it works | Sending… · Saving… · Opening… · Refunding… · Closing… · Checking… · buyer site, any button: Working… |
| `common.back` | | Back |
| `common.lawMayGiveMore` | After every "too late" and "no returns" line (1.2) | The law where you live may give you more time. · seller: The law where they live may give them more time. |
| `common.beingSent` | A refund that hasn't settled (M70) | {amount} is being sent back to you. · seller: {amount} is being sent back to {buyer}. |
| `common.lastDay` | A deadline's last hours (sellers' disputes) | 1 day left · Last day: before {time} today · {n} hours left |

- A dialog's title is read first, then its text, then the focus is on the safe button.
- A toast is `role="status"`; an error is `role="alert"` and stays until closed.
- 429 in a form: `common.tooMany`. 429 as a whole page: SB-12's words. No third version.
- "Try again" always keeps what is on the screen. A list that didn't load never shows as empty.

## 5.1 Buyer screens at the seller's address

Names of the pages for the browser tab: "{product} | {seller}" (SB-01 to SB-03, SB-05), "Your order | {seller}" (SB-05 when nothing was found), "Your purchases | {seller}", and those named under their screen. Never an order number or email in the tab. On `levuche.page/order` without a site: "{product} | Levuche".

### SB-01 · Buy

| Part | Words | Today |
|---|---|---|
| Sold by | Sold by {seller} · where the legal name is shown (M76): Sold by {seller} ({legalName}) | keep |
| Free price | Free | keep |
| Pay what you want, label | Your price ({currency}) | keep |
| Its hint | From {least} to {most}. · {least} or more. | keep |
| Tip, label | Your tip ({currency}) | keep |
| Tip message | A message for {seller} (optional) · Only {seller} sees it, never anyone visiting the site. | "the page" becomes "the site" |
| Name, email | Your name · Your email | keep |
| Email hint, paid | Your receipt and the link to your order go here. | was "download link" (07 §4.1, 3) |
| Email hint, free | We’ll send it here. | keep |
| Tax line (new, D20) | Everything paid: Any tax is added before you pay. · Tax in the price (later; Australia once a seller collects there): Tax included. | words exist in ui, unused |
| Before Stripe, not on a free claim | You pay on the next page, which is secure and run by our payment partner. | new; never the name Stripe to a buyer |
| Shipping | Shipping: {list}. You pick one when you pay. · Shipping is free. | keep |
| Options | Pick one · How many · Up to {max} | "Choose one" becomes "Pick one" |
| Country | Country · Pick a country · **Update** · Changed the country? Press Update to see how it ships. | keep |
| Service | Pick a package · Delivered within {days} of your order. · Pay {now} now and {later} when it’s ready. · under it: {seller} charges the {later} to the same card when they deliver, not before. | the last line is new (M58) |
| Service, under email | {seller} may not be able to take your order. If so, you get all your money back. | was "turn your request down" |
| Questions | Questions from {seller} | keep |
| Call | Your time: {when} · {time} for {seller} · **Change time** · the rule sentences of B-01 · Under 18? A parent or guardian has to book this for you. | keep; the last line is new, part of the buyer terms' version |
| Refunds | Refunds: {refundSummary} · Read the whole {Refund policy}. | keep |
| Legal, paid | By buying, you agree to {seller}’s {Terms} and {Refund policy}. | keep |
| Legal, tip | By tipping, you agree to {seller}’s {Terms} and {Refund policy}. | keep |
| Legal, free | By getting it, you agree to {seller}’s {Terms}. | keep |
| Privacy | How {seller} uses your name and email: {Privacy policy} | keep |
| News box, unticked | Email me news from {seller}. I can stop it any time. | keep; raising its version when changed |
| Button | **Continue to payment** · free: **Get it free** · free call: **Book it** | "Book it" is new |
| Small print | {seller} sells this through Levuche, which hosts the site. {Buying from a creator} | "page" becomes "site" |
| Contact | Questions? Write to {seller} at {email}. · {seller}’s address: {address} | keep |
| Way back | ← Back to {seller} | was "Back to the page" |

Waiver (phase 6): "I want to download now and understand I lose my 14-day right to cancel." Keep, off.

**Field errors**

| Field | Words |
|---|---|
| Name empty | Add your name. |
| Email wrong | Add an email address, like name@example.com. |
| Amount not a number | Type an amount in numbers. |
| Too low, too high | Type at least {least}. · Type no more than {most}. |
| Message too long | Keep your message to {max} characters. |
| Answer missing | Answer this to go on. |
| Link answer | Add a link that starts with https://. |
| Option not picked | Pick one to go on. |
| Quantity | Pick a number from {min} to {max}. |
| Country | Pick the country it ships to. |

**States**

| State | Title | Words | Button |
|---|---|---|---|
| Sold out | Sold out | {seller} hasn’t added more yet. | Back to {seller} |
| Sold out while buying | That one just sold out | Nothing was charged. Pick another, or check back later. | Back to {seller} |
| Not on sale | Not on sale right now | | Back to {seller} |
| Can't take orders | Not taking orders right now | Bought something here before? {See your order} | Back to {seller} |
| Closing or closed site | | SB-11, 410, from the first press of Close (M30) | |
| Not sold here | Not sold where you are | {seller} doesn’t sell this in {country}. · country unknown: We can’t tell which country you’re in, so we can’t sell you this. | Back to {seller} |
| Many checkouts at this seller or from here (C38) | One quick check | A lot of people are paying here right now. Your details are kept. · the check, in its own frame · always under it: Wait 60 seconds, then try again. · scripts off: **Try again** · on a creator’s own domain, where the check can’t be drawn: the same words and **Continue**, which leads to the page with the check | Continue to payment |
| Over this visitor’s own number after a passed check (C38) | Too many tries | A lot of payments were started from your connection. Try again after {time}. Nothing was charged. | Try again |
| Team email typed by a guest | | Under the email box: {seller} can’t sell to that email. Use another one. | |
| Refused, no reason given | This can’t be bought right now | Nothing was charged. Need help? Write to {seller} at {email}. | Back to {seller} |
| Price changed | The price changed | It’s {price} now. Check it, then go on. | Continue to payment |
| That combination | That combination isn’t sold | Pick another. | |
| Few left | | Only {n} left. | |
| Too many tries (429) | Too many tries | Wait a few minutes, then try again. Your details are still here. | Try again |
| Agreed terms changed while the page was open | The terms changed | {seller} changed their terms a moment ago. Read them, then go on. Nothing was charged. | Continue to payment |
| New Seller terms not agreed (M79) | Not taking orders right now | Bought something here before? {See your order} | Back to {seller} |
| BuildBase or Stripe down (D22) | We can’t start your payment right now | Nothing was charged, and your details are still here. Try again in a minute. | Try again |
| Several unpaid tabs | You have several payments open | Finish or close them, or try again in 30 minutes. | Try again |
| Back from Stripe, not paid | You haven’t paid yet | Nothing was charged. Your details are still here. | Continue to payment |
| Free, claimed before, or pressed again | SB-04 | word for word as the first time (M62): nobody can learn who has it | |
| Section gone | Page not found | SB-12, 404 | |

### SB-02 · Pick a time

| Part | Words |
|---|---|
| Title | Pick a time |
| Step | Step 1 of 2 (then "Step 2 of 2" on SB-01) |
| Zone | Times are in {zone} time. · label: Time zone · **Show times** |
| Days, times | Days · Times on {day} · {time} for {seller} |
| Group | {price} each · Places · {n} left |
| Moving about | Earlier dates · Later dates |
| Nothing here | No free times on these dates. |
| Nothing at all | No free times right now. Check back soon. |
| Taken meanwhile | That time isn’t free any more. Pick another. |
| Can't load | We can’t show the free times right now. Try again in a minute. · **Try again** |
| Rules | the sentences of B-01 |
| Under 18 | Under 18? A parent or guardian has to book this for you. |
| Step (sr) | Step 1 of 2, pick a time |
| Day link (sr) | {weekday} {date}, {n} free times |

### SB-03 · Get a free download
As SB-01, with "Free", email hint "We’ll send it here.", button **Get it free**. Small print: "{seller} gives this away through Levuche, which hosts the site." 
Claimed before with this email, or pressed again too soon: SB-04, with the same words, status and headers as a first claim (M62). The receipt goes again when the limit allows it. No screen says that someone already has it.
Where it can be had (M61): everywhere but the EU, the UK, the Isle of Man, Monaco, Cuba, Iran and North Korea. There SB-01's "Not sold where you are" reads: {seller} doesn’t give this away in {country}.

### SB-04 · Check your email

| Part | Words |
|---|---|
| Tab | Check your email \| {seller} |
| Title | Check your email |
| Line | We sent the link to {product} to {email}. It can take a minute. |
| Opened without the email known | We sent you a link. It can take a minute. |
| Hint | Nothing yet? Look in your spam folder. · emails are slow right now: It may take longer than usual today. |
| **Send it again** | We sent it again to {email}. It can take a few minutes. · pressed again within a minute, nothing is sent and it isn't counted: We just sent it. Give it a minute, then try again. · third time: We’ve sent it 3 times. Look for the newest one, or try another email. · failed: We couldn’t send it. Try again in a few minutes. |
| **That’s not my email** | Back to SB-03 with the name kept: Type the right email, and we’ll send it there. |
| Way back | ← Back to {seller} |

`{email}` comes from the form just sent, never from the address of the page.

### SB-05 · Order page

One page for every kind and state, at the seller's address or `levuche.page/order` (M2, M3). Order of parts: what and who · where it stands · files, booking, parcel, service, tip · what you paid · help · small print.

**Titles and lines by state**

| State | Title | Line |
|---|---|---|
| Confirming | Confirming your payment | This takes a few seconds. The page looks again by itself twice. |
| Still confirming: after the second look, 13 seconds in; the page never reloads again (D11) | Still confirming your payment | It’s taking longer than usual. Don’t pay again. You can close this page: we’ll email {email} when it’s done. · **Check again** |
| The amount doesn't match the order (`order.payment_mismatch`) | We’re checking your payment | Don’t pay again. We’ll write to {email}. |
| Orders being put back after a failure of ours | We’re putting some orders back | Yours is safe, and so is your money. Look again in an hour. · **Check again** |
| Not paid | This order wasn’t paid | Nothing was charged. · **Go back to {product}** (D25) |
| Paid today, download | Thanks, it’s yours | A receipt is on its way to {email}. |
| Paid today, tip | Thanks for your support | A receipt is on its way to {email}. |
| Paid today, call | You’re booked | The details are on their way to {email}. |
| Paid today, shipped or mixed | Thanks for your order | A receipt is on its way to {email}. |
| Paid today, service | {seller} has your order | It’s due by {dueDate}. We’ll email you when it’s ready. |
| Download, tip, or shipped and not sent yet, from the second day (D24) | Your order from {seller} | Your receipt went to {email} on {date}. Calls keep "You’re booked" until the call is over; services keep the heading of their work; parcels have their own two below |
| The receipt couldn't be delivered (`receipt.status: bounced`), from the moment it's known, any type | as before | Your receipt couldn’t reach {email}. Save this page’s address: it opens your order. phase 1: Then write to {seller}. · no contact: Then write to us at levuche.com/contact. · phase 3: Then {change your email}. |
| First 24 hours, small, under the receipt line, any type | | Not your email, or nothing came? Save this page’s address: it opens your order. phase 1: Then write to {seller}. · phase 3: Then {change your email}. |
| In an app's own browser (Instagram and the like), the bar after paying | | Open your order in your browser to keep it. · **Open in browser** |
| Deposit paid | {seller} has your order | You paid {paid} of {total}. {left} is left. {seller} charges it to the card you used when they deliver your order, not before. |
| Service in progress | {seller} is working on it | It’s due by {dueDate}. We’ll email you when it’s ready. |
| Service late | This is taking longer than planned | It was due by {dueDate}. phase 1: Write to {seller} to ask when it’ll be ready, or for a refund. · phase 3: **Get help with this order** |
| Service ready | Your order is ready | {seller} finished it on {date}. |
| Rest refused | Pay the rest | Your card was refused for the last {left}. Pay it by {graceUntil}, here, with any card. + delivered: After that your files from this order no longer open, and {seller} may keep the {paid} you paid. + not delivered: After that your order is canceled, and you get the {paid} you paid back. · **Pay the rest** |
| Rest not paid in time, delivered | This order wasn’t paid in full | You paid {paid} of {total}. The rest wasn’t paid by {graceUntil}, so nothing more is charged and its files no longer open. Ask {seller} about your {paid}. |
| Rest not paid in time, nothing delivered | This order was canceled | The rest wasn’t paid by {graceUntil}, and nothing was delivered. Your {paid} is being sent back to you. · settled: Your {paid} went back to how you paid on {date}. |
| Service not taken | {seller} couldn’t take your order | All {paid} is being sent back to you. · settled: You got all {paid} back. Banks usually show it within 5 to 10 business days. |
| Shipped | Your order is on its way | |
| Delivered | Your order was delivered | Delivered on {date}. |
| Address refused | {seller} doesn’t ship to that address | Nothing is sent. {total} is being sent back to you. · settled: {total} went back to how you paid. |
| Country refused | This isn’t sold where you are | {total} is being sent back to you. · settled: {total} went back to how you paid. · or: Nothing was charged. |
| Refund not settled yet (M70) | as before | {amount} is being sent back to you. We email you when it’s through. |
| Refunded | This order was refunded | {refund} went back to how you paid on {date}. Banks usually show it within 5 to 10 business days. + download: Your files no longer open. + call: Your booking is canceled. (M40) + parcel already sent: If the parcel still arrives, ask {seller} what to do with it. |
| Part refunded | Part of this order was refunded | {refund} of {total} went back to how you paid on {date}. Banks usually show it within 5 to 10 business days. You keep what you bought. + call to come: Your booking stays as it is. |
| Refund didn't go through | Your refund didn’t go through | You’re still owed {refund}. {seller} has been told. + access given back: Your files open again until your money is sent. + the seller says they paid another way: {seller} says they paid you {refund} another way on {date}. Not true? {Write to {seller}} |
| Bank looking (a real dispute) | Your bank is looking into this payment | Your bank decides. It can take 2 to 3 months. + download: Your files stay here until then. + request: Your request to {seller} is on hold. |
| Bank only asks (`inquiry: true`, M68) | as before | Your bank asked {seller} about this payment. They can still refund you. |
| Bank gave it back | Your bank gave your money back | {amount} went back to you, so this order is closed. + download: Your files no longer open. |
| Bank closed it | Your bank closed the dispute | It decided the payment stands. What you bought is still yours. |
| Booking canceled | This booking is canceled | + the money line of B-34: You don’t get money back: {seller}’s rule, shown when you booked, was to cancel without a refund. · {refund} is being sent back to you. · Your money didn’t go back by itself. You’re still owed {refund}, and {seller} has been told. |
| Call over | This call has already happened | {date} |
| Seller missed the call (phase 3, C36) | {seller} missed your call | You choose: a new time, or all {total} back. Choose by {chooseBy}. If you don’t, we ask {seller} to refund you. · **Pick a new time** · **Get my money back** → its own page: Get your money back? · You get all {total} back to how you paid. · **Get my money back** · Pick a new time instead · done: {total} is being sent back to you. · free call: You choose: a new time, or cancel it. · too late: The time to choose is over. We asked {seller} to refund you. · another refusal: the lines of 6.4, `MISSED_ANSWER_REFUSED` |
| Site offline or paused | as before | {seller}’s site isn’t available right now. Your order still works here. |
| Site closing | as before | {seller} is closing their site. Your order stays here. + something still to deliver: {seller} still has to finish your order. |
| Site closed | as before | {seller} closed their site. Your order and files stay here. (no files: Your order stays here.) Need something? Write to {seller} at {email}. |
| Account deleted (C21) | This order’s account was deleted | Its files no longer open. The seller keeps a record of the sale. Below it only number, date, amounts |
| Wrong link, or a link replaced | This link doesn’t open an order | sign-in is on: It may be an old one. Look for our newest email about your order, or sign in with the email you bought with. · **Sign in** · sign-in is off: It may be an old one. Look for our newest email about your order, or write to {seller}. · no seller known: …or write to us at levuche.com/contact. Never "sign in" without the button |
| Can't read it now | We can’t show your order right now | Nothing is lost. · **Try again** |

A wrong link and a replaced one get the same words, because BuildBase answers 404 for both and the page can't tell which it was (C12).

**Notice on top, after something was pressed**

| After | Words |
|---|---|
| Booking moved | Your call has a new time. We emailed you. |
| Said you'll wait, sent it back, took back a request | You said you’ll wait. · {seller} knows it’s on its way. · Taken back. (each also goes by email: B-22, B-23) |
| The label can't be opened (phase 3) | We can’t open the label right now. Try again in a few minutes. |
| Invoice sent | We sent the invoice to {emailMasked}. · over 3 a day: We’ve sent it 3 times today. Look for the newest one. |
| Receipt sent again | Receipt sent again to {emailMasked}. · over 3 a day: We’ve sent it 3 times today. Look for the newest one. |
| A press whose answer got lost | We couldn’t check whether that worked. Look at your order before you try again. |

**A part that can't load on its own** (each with "Nothing is lost." and **Try again**): We can’t show your files right now. · We can’t show how the work is going right now. · We can’t show your parcel right now. · We can’t show your messages right now. Nothing is lost. · the booking: We can’t show your changes right now. Try again in a minute.

**Files**

| Part | Words |
|---|---|
| Heading | What you bought |
| File | {name} · {kind} · {size} · **Download** (sr: Download {name}) |
| Version | Version {version}, {date} · Latest |
| New version since you bought | {seller} added version {version} on {date}. You have both. · folded, over the older ones: Earlier versions |
| Many files | Show {n} more |
| None at all | There’s nothing to download here. {seller} will be in touch, or ask them. |
| Limit | {n} downloads left · You’ve used every download of this file. Ask {seller} if you need it again. |
| Taken away | {seller} took this file off. Ask them for it. |
| Can't open now | We can’t open this file right now. Try again in a few minutes. |
| Being checked | {name} is being checked. Look again in a few minutes. |
| Text, link, key | From {seller} · **Open {title}** · Your key (text that can be selected; no Copy button: these pages have no script) |

**Booking**

| Part | Words |
|---|---|
| Heading | Your booking |
| Time | {bookingTime} · {bookingTimeSeller} for {seller} · a group: {n} places |
| Buttons | **Join online** · Add to calendar · Move booking · Cancel booking |
| Rule | the sentences of B-01, or: You can still cancel and get all your money back. · You can still cancel, without getting money back. · You can still move it. To cancel, ask {seller}. · Can’t make it? Ask {seller}. |
| Moved | Moved to a new time on {date}. |
| Moved by the seller (C36, M41) | If the new time doesn’t suit you, cancel it from your order and get all your money back. · free: If the new time doesn’t suit you, you can cancel it. |
| No way to join yet | {seller} sends the way to join before the call. |
| Over, for 14 days (phase 3) | Nobody came? {Tell {seller}}. |

**Parcel**: Your parcel · Ships to {city}, {country} · Parcel {n} of {total} · Being prepared · On its way · Out for delivery · Delivered on {date} · Couldn’t be delivered · On its way back · **Track it** (sr: Track parcel {n}) · Tracking number: {number} · Sent on {date} · Still being prepared: {lines} · {seller} plans to send it by {date}. · past that day, with nothing sent and no notice waiting (C30): {seller} planned to send it by {date}. · **Cancel and get a refund** (the same page as below) · The carrier couldn’t deliver it yet. Check the tracking.

**Late, told by the seller** (phase 1, C30, `/order/late`): {seller} will send it by {newDate} instead of {oldDate}. · then by B-08's form: If you don’t answer, we take it that you’ll wait. You can still cancel until it’s sent. / Do you want to wait? Tell us by {answerBy}. If you don’t say yes by then, your order is canceled and you get {amount} back. · **I’ll wait** · **Cancel and get a refund** → "Cancel what hasn’t been sent? You get {amount} back to how you paid, shipping included." · **Cancel it** · Keep it · done: You said you’ll wait. · Canceled. {amount} is being sent back to you. · nobody answered in time: We didn’t hear from you by {answerBy}, so this was canceled. {amount} is being sent back to you. · refused, by `why`: `sent` It was sent a moment ago, so it can’t be canceled here. · `refunded` You already got your money back for this order. · `answered` You already answered this. · `changed` The date changed again. Look at it below. · `busy` {seller} is getting it ready to send right now. Look again in 2 minutes.

**Service**: What you asked for · Note from {seller} · Finished work · **Download {name}** · **Open the link** · {seller} sent a new file on {date}. · {left} is being charged to the card you used now.

**Tip**: From {seller} (their thank-you) · Your message (what the buyer wrote).

**Product's summary**, folded when it is long: More about it

**What you paid** (D26)

| Row | Words |
|---|---|
| Heading | What you paid |
| Rows | Order {orderNumber} · Bought on {orderDate} · each line with its price · Sold by {seller} ({legalName}), {legalAddress} · Discount · Shipping, {shippingWay} · Tax · **Total paid** · deposit: Paid so far · Left to pay · Refunded on {date} · not settled yet: Refund being sent · Paid with card ending {last4} (left out when the bank or wallet gives none) |
| Free | Free. Nothing was paid. |
| Receipt (phase 1, M46), from 10 minutes after paying | **Send the receipt again** (to the order's own email only) |
| Invoice (M64) | first 24 hours, or signed in: **Download the invoice** · later, by the link alone: **Email me the invoice** (it goes to {emailMasked}) · not set up: {seller} hasn’t added their invoice details yet. Ask them for one. |
| Who bought it, by the link alone after 24 hours (M64) | {first name} · {emailMasked} · Ships to {city}, {country} |
| Policies | As they were when you bought: Terms · Refund policy · Privacy policy · Shipping and returns policy |

**Help** (phase 1)

| Part | Words |
|---|---|
| Heading | Questions or a problem? |
| Words | Write to {seller}. They sold you this and answer you. |
| Contact | **Write to {seller}** · {email} · {address} · phases 1 and 2, under it: No answer? {Tell Levuche} (SB-14, with the reason chosen and the order number filled in) |
| Refund rule | You can ask for a refund until {date}. · over: {seller}’s time for refunds ended on {date}. The law where you live may give you more time. |
| No contact | {seller} hasn’t given an email here. Write to us at levuche.com/contact. |
| Sign in | See everything you bought from {seller} · phase 2: See all your orders from every seller |

**Help** (phase 3): Heading the same. "{seller} sold you this and answers you." · **Get help with this order** · **Write a message** · then the contact line.

**Something wrong with this link or email?** is the folded line under Help; the forms below are in it: a new link from phase 1, another email from phase 3.
**Seen through the link** (small): "You opened this with your order’s link, so anyone with the link can see it. {Make a new link}" (phase 1).
**Make a new link?** (phase 1) "The link you have now stops working. We email the new one to {emailMasked}." · **Make a new link** · Keep this one. Done: "Check {emailMasked} for the new link. This page closes now." · not done: "We couldn’t do that right now. The old link still works." · 3 a day: "You’ve made several new links today. Try again tomorrow."
**Wrong email?** (phase 3, no account): "Is {emailMasked} not your email? {Change it}" → New email · Type it again · "We ask the new email to confirm, and tell the old one. The order moves 72 hours from now, so its owner can stop it." (the receipt bounced: "We ask the new email to confirm. Then the order moves at once.") · **Change it** · done: "Check {newEmail}, and open the link there within 24 hours." · confirmed, waiting: "This order moves to {newEmailMasked} on {movesOn}. {Stop it}" · only our team can (a request or a bank dispute is open, or a file was opened in the last 14 days): "This order’s email can’t be changed here right now. {Write to Levuche} and we’ll help." · locked for another reason: "This order’s email can’t be changed here. Ask {seller}." · stopped: "Nothing was moved. Your order stays with {emailMasked}." · put back: "Your order is back with {emailMasked}. We sent you a new link." · over 30 days: "The time to bring it back is over. {Write to Levuche} and we’ll look."
**The page behind B-56a's button**: "Is this your email?" · "An order from {seller} moves to it, with its receipt." · **Yes, this is my email** · done: "Confirmed. The order moves here on {movesOn}, with its receipt." · at once (the receipt had bounced): "Done. We sent the receipt to {newEmail}." · old or used: "This link no longer works. Ask {seller} for a new one."
**The page behind B-56b's button**: "Keep this order with {emailMasked}?" · **This is my order, keep it here** · after the move: "Bring this order back to {emailMasked}?" · "The other email can’t open it any more, and you get a new link." · **Bring it back** · then the "stopped", "put back" or "over 30 days" line above.
**The page behind B-22's "I didn’t do this"**: "Open your request again?" · "{seller} goes on with it, with at least 2 days to answer." · **Open my request again** · done: "Your request is open again." · over 7 days: "The time for this is over. You can ask {seller} again from your order."

**Way back**: ← Back to {seller}; not shown when the site is offline, paused, closing or closed (D16).

**On `levuche.page/order`**: the same words. Under the title: "Sold by {seller}". Footer, one list wherever Levuche's own footer stands (10 1.1, 20 4.3): Terms · Privacy · Cookie policy · Buying from a creator · Help · Report this site (when the site is known) · the ownership line. A page drawn here after a press on `/order/late` or another of its forms for a live site ends with **Open your order**.

**(sr)** After a press, the notice on top takes the focus and the tab's title starts with its words. While it confirms, the page reloads at most twice, after 3 and 10 seconds, then waits for a press (D43); each reload starts a screen reader over, so there is no third.

### SB-05a · Get help: the request form (phase 3)

Tab: Get help \| {seller}. Way back: ← Back to your order.

**What do you need?** · "{seller} sold you this and answers you. Levuche hosts the site."

| Choice | Shown for | Then |
|---|---|---|
| **Something’s wrong** | all paid | What happened? The files are missing or won’t open · It isn’t what the page described · It didn’t arrive · It wasn’t delivered in time (service) · It arrived damaged · I got the wrong thing · {seller} missed our call · I was charged the wrong amount · Something else |
| **I’d like my money back** | all paid, not tips refunded before | Why? It isn’t what the page described · I bought it by mistake · I changed my mind · Something else. Under it: {seller}’s rule: {refundSummary} |
| **I’d like to send it back** | shipped, delivered; shown as text with its reason when only time stands in the way | What are you sending back? (each line, how many) · Why? It arrived damaged · I got the wrong thing · It isn’t what the page described · I bought it by mistake · I changed my mind · Something else · You have until {returnBy}. |
| **I’d like to cancel** | not sent, not started, call to come | Why? I can’t make it (call) · I changed my mind · Something else. Call, still allowed: "You can cancel it yourself and get all your money back. {Cancel booking}". Service: "{seller} may have started. They’ll tell you what they can refund." |
| **Just a question** | all | Opens SB-05c. No clock |

A choice that is over by time alone stays in the list as text, from `options.closed` (C10): refund · Asking for your money back ended on {date}. The law where you live may give you more time. You can still ask {seller}, and they decide. {Ask a question} · return · the "Return too late" or "No returns" line below · cancel: It’s too late to cancel this here. {Ask a question}.

**The words and the codes** (M38). One list of reasons, sent as `reason`; no other word exists. The seller reads the second column on SS-16, SS-17 and in S-10.

| `reason` | The buyer picks | The seller reads |
|---|---|---|
| `not_received` | It didn’t arrive · It wasn’t delivered in time | It didn’t arrive · It wasn’t delivered in time |
| `not_working` | The files are missing or won’t open | The files are missing or don’t open |
| `not_as_described` | It isn’t what the page described | It isn’t what your page described |
| `damaged` | It arrived damaged | It arrived damaged |
| `wrong_item` | I got the wrong thing | They got the wrong thing |
| `by_mistake` | I bought it by mistake | They bought it by mistake |
| `changed_mind` | I changed my mind | They changed their mind |
| `cannot_attend` | I can’t make it | They can’t make it |
| `seller_no_show` | {seller} missed our call | You missed the call |
| `charged_wrong` | I was charged the wrong amount | They were charged the wrong amount |
| `other` | Something else | Something else |

| Part | Words |
|---|---|
| Box | Tell {seller} what happened · hint: Say what you’d like them to do. |
| Damaged or wrong, and we don't know when it arrived | When did it arrive? |
| Files | Add pictures or files (optional) · Up to 5 files, 25 MB together. (M39) |
| Amount (refund) | All of it, {total} · Part of it: {amount box} · hint: Up to {refundMax}. |
| Return, for `by_mistake`, `changed_mind`, `other` | What you paid for shipping isn’t part of the refund. |
| Return, for `damaged`, `wrong_item`, `not_as_described` | {seller} pays for sending it back. |
| Before the button | {seller} has until {deadline} to answer. Your money doesn’t move until they say yes. |
| Buttons | **Send to {seller}** · Not now |

| State | Words |
|---|---|
| Sent | **{seller} has your request.** They have until {deadline}. We’ll email {email}. |
| Open already | You asked for this on {date}. · **Add to your request** · sent again meanwhile: You already asked for this on {date}. We added what you wrote. |
| Box empty | Tell {seller} what happened. |
| No choice | Pick what fits best. |
| Too long | Keep it to 2,000 characters. |
| File too big, too many, wrong kind | {name} is too big. Your files can be 25 MB together. · Add up to 5 files. · {name} can’t be sent. Use a picture or a PDF. · after any of them: Pick your files again. |
| File still being checked | We’re checking {name}. You can send your request meanwhile. |
| Damaged or wrong, over 14 days | It’s more than 14 days since it arrived. The law where you live may give you more time. You can still ask {seller}. |
| Didn't arrive, over 30 days (counted from the day it should have come, `arriveBy`) | It’s more than 30 days since it should have arrived. The law where you live may give you more time. You can still ask {seller}. |
| Didn't arrive, too early | It should arrive by {arriveBy}. If it hasn’t by then, tell us here. Worried already? {Ask {seller}} |
| Not as described, over 14 days (from paying; goods: from arrival; a call: from its end; a service: from delivery) | It’s more than 14 days ago. The law where you live may give you more time. You can still ask {seller}. |
| File won't open, or charged wrong, over 14 days | the same line |
| Missed call, over 14 days | It’s more than 14 days since the call. The law where you live may give you more time. You can still ask {seller}. |
| Return too late | The time to send this back ended on {date}. The law where you live may give you more time. You can still ask {seller}. |
| No returns | {seller} doesn’t take returns. If it’s damaged, wrong or not what the page described, choose Something’s wrong. The law where you live may give you more time. |
| Not delivered yet | You can send it back once it has arrived. Want to stop it? Choose I’d like to cancel. |
| Refunded in full | You already got your money back for this order. |
| Bank looking (a real dispute; not when it only asks) | Your bank is looking into this payment, so {seller} can’t refund it now. |
| Uploads busy | We can’t take files right now. Your text is still here. · **Try again** · Send it without files |
| Tip | Tips aren’t usually refunded. Tipped by mistake? Tell {seller}. |
| Free product | Nothing was paid. · **Ask {seller} a question** |
| Closing site | {seller} is closing their site but still answers for your order. |
| Closed for good (C10, `seller_closed`) | {seller} closed their site, so your request comes to Levuche. · **Send to Levuche** |
| Too many today | You’ve asked several times today. Your last request is still open. · **Add to your request** |
| Didn't send | That didn’t go through. Your text is still here. · **Try again** |

### SB-05b · A request's status (phase 3)

Line 1, whole sentences: the `{askedLine}` of 4.2 plus "on {date}". Opened by the system: the buyer's line of 4.2, "Opened by the system", and no **Take it back**: it would drop the claim to their own money.

| State | Words | Buttons |
|---|---|---|
| open | Waiting for {seller}. They have until {deadline}, {n} days left. | Add to your request · Take it back |
| waiting_buyer | {seller} asked you something. Answer by {closesOn}. | **Answer** |
| accepted, a refund | {seller} said yes. {amount} is being sent back to you. | |
| accepted, `trouble: refund_failed` | {seller} said yes, but the refund didn’t go through yet. They’ve been told. | |
| accepted, a new file or a new time | {seller} said yes. They’ll add it here. | |
| accepted, a cancel | {seller} said yes. {product} is canceled, and {amount} of {total} is being sent back to you. · nothing back: {seller} said yes. {product} is canceled, and no money comes back. | |
| accepted, a return | {seller} said yes. Send it back by {returnBy}, or this request ends. + the seller pays, no label: Tell {seller} what it cost to send, and they pay you back. | **Print the label** · **I’ve sent it** |
| accepted, a return on its way | It’s on its way back since {date}. | |
| resolved, refunded | {seller} said yes. {refund} went back on {date}. | |
| resolved, by another refund | {refund} went back on {date}. | |
| resolved, `return_not_sent` | Closed on {date}, because it wasn’t sent back by {returnBy}. | Get help with this order (a new request) |
| resolved, other | Settled on {date}. + You have a new time. · The new file is above. · A new parcel is on its way. | |
| resolved, the bank took the money | Closed on {date}, because your bank gave your money back. | |
| declined | {seller} said no: “{answer}” + when a time was the reason: The law where you live may give you more time. | **Write to Levuche** · Ask again (once, 30 days) · Send {seller} a message (SB-05c) |
| past 7 days | {seller} hasn’t answered in 7 days. | **Write to Levuche** |
| declined, after a return came back | {seller} has your parcel and said no to the refund: “{answer}” | **Write to Levuche** · Send {seller} a message |
| escalated, `why: buyer` | You wrote to Levuche on {date}. We answer {email}. {seller} can still answer too. | Add something |
| escalated, `not_done` | {seller} said yes but hasn’t done it, so Levuche is looking at it. We answer {email}. | Add something |
| escalated, `seller_closed` | {seller} closed their site, so this came to Levuche on {date}. We answer {email}. | Add something |
| Levuche asked the buyer | Levuche asked you: “{note}” {seller} doesn’t see this or your answer. | **Answer Levuche** |
| decided | Levuche looked at it: “{note}” | |
| on_hold (a real dispute only) | On hold while your bank decides. | |
| withdrawn | You took this back on {date}. | (none; **Get help with this order** starts a new one) |
| closed, no reply | Closed on {date}, because we didn’t hear from you. | **Open it again** (until {reopenUntil}) |

- **Take back your request?** "{seller} stops working on it. You can ask again later. We email you that it’s taken back." · **Take it back** · Keep it. Toast: Taken back.
- **Write to Levuche**: "Tell us what happened. We see your order, and what you and {seller} wrote to each other. We don’t see your card." · box: What should we know? · **Send to Levuche** · done: "We have your message. We’ll read what you both wrote and email {email}."
- Below it: "Levuche doesn’t sell this and usually can’t refund it for {seller}. In a few cases, such as files that can’t be delivered, we may refund you ourselves."
- A part refund where all was asked for: Not what you asked for? {Get help with this order} (a new request; the old one has ended).
- A message Levuche hid from the other side: Hidden by Levuche.
- What was said (heading over the history) · a state this page doesn't know yet: Updated on {date}. · after a reply: Sent to {seller}. · to us: Sent to Levuche. · Way back: ← Back to your order.
- Return: "Send it back by {returnBy}" · Send to: {address} · **Print the label** · **I’ve sent it** → Carrier · Tracking number (optional) · **Save** · "On its way back" · "{seller} has it since {date}, and has until {refundBy} to refund you."

### SB-05c · Messages on an order (phase 3)

| Part | Words |
|---|---|
| Heading | Messages with {seller} · none yet: Ask {seller} a question |
| Note | Only you, {seller}’s team and, if you ask for help, Levuche can read this. Don’t send card details or passwords. |
| Box | Write to {seller} · Attach a file · Up to 5 files, 25 MB together. (M39) · **Send** · a free download, its first 24 hours: You can add files from tomorrow. |
| Own message | You · Sent · Read |
| None | Nothing here yet. Ask {seller} anything about your order. |
| Not sent | Not sent. Your text is still here. · **Try again** |
| Empty | Write something first. |
| Too long | Keep it to 4,000 characters. |
| Too many | You’ve sent a lot of messages. Wait a little, then go on. |
| Closed thread | This conversation is closed. Need help? · **Get help with this order** |
| Through the link | You’re writing as {emailMasked}. Your receipt’s link brings you back here. |
| New (sr) | New message from {seller} |
| Hidden by staff (C10) | Hidden by Levuche |
| Hidden by BuildBase (`masked`) | Part of this was hidden, because it held contact or card details. |
| Older, way back | Show older · ← Back to your order |

### SB-06 · Cancel a booking

| Part | Words |
|---|---|
| Tab | Cancel this booking? \| {seller} |
| Title | Cancel this booking? |
| What | {product} with {seller}, {bookingTime} |
| Money | You get {amount} back to how you paid. · You don’t get money back if you cancel. That was {seller}’s rule when you booked. + phase 3: {Ask {seller} for it instead} · free: nothing |
| The seller moved it (C36, M41) | {seller} moved this call, so you get all {amount} back. |
| Buttons | **Cancel booking** · Keep my booking |
| Too late | This booking can’t be canceled here any more. Ask {seller}. |
| Started | This booking has already started. |
| Not active | This booking isn’t active any more. |
| Changed meanwhile | This booking changed a moment ago. Look again below. |
| Deposit | {paid} comes back. The rest isn’t charged. |
| Refund failed | Your booking is canceled, but your money didn’t go back by itself. You’re still owed {amount}, and {seller} has been told. |

### SB-07 · Move a booking

| Part | Words |
|---|---|
| Tab | Move this booking \| {seller} |
| Title | Move this booking |
| Parts | Booked now · Pick a new time · New time · after a missed call, in place of "Booked now": {seller} missed your call on {date}. · no other times then: **Get my money back** |
| Buttons | **Move booking** · Pick another time · Keep my booking |
| No times | No other times are open right now. + phase 3: {Ask {seller} for another time} |
| Taken | That time isn’t free any more. Pick another. |
| Too soon | That time is too soon to move to. Pick a later one. |
| Moved too often | You’ve moved this booking as often as you can. Ask {seller}. |
| Too late | This booking can’t be moved here any more. Ask {seller}. |
| Done | Your call has a new time. We emailed you. |

### SB-08 · Sign in at one seller

| Part | Words |
|---|---|
| Tab | Sign in \| {seller} |
| Title | See what you bought from {seller} |
| Lead | Type the email you bought with, and we’ll email you a link to sign in. |
| With a program | If you share this site to earn, use the email you joined with. |
| Field, button | Your email · **Email me a link** |
| Bad email | Type an email like name@example.com. |
| Sent | **Check your email** · If you bought here, a link is on its way to {email}. It can take a minute. Look in your spam folder too. · **Use another email** |
| Under it, small | Nothing came? You may have used another email. Or look for your receipt: its button opens your order. |
| Cookies refused | Your browser didn’t keep you signed in. Allow cookies for this site, or open your receipt’s link. |
| Asked again within the hour (D27): over 5 asks from one visitor, or 10 emails for one address at one seller (20 over all). Each email had a new link, and each works until used or 15 minutes old; none is kept, so none can be sent twice | We’ve sent the last few links already. Look for the newest one. It works for 15 minutes. |
| Landing | **Sign in** · Go on to see what you bought as {email}. · **Continue** |
| From phase 4, or when BuildBase remembers a sign-in on its own page (FL-05) | Continue as {email}? · **Continue** · Not you? {Use another email} |
| Link too old | **This link doesn’t work any more** · It was used already, or it’s older than 15 minutes. Get a new one below. |
| Way back | ← Back to {seller} |
| From phase 2 | Bought from several sellers? {See all your purchases} (to buyer.levuche.com, never saying whether there are any) |

"If you bought here" stays: the page never says whether the email is known.

### SB-09 · Your purchases at one seller

| Part | Words |
|---|---|
| Title | Your purchases from {seller} |
| Signed in | Signed in as {email} · Not you? {Use another email} · **Sign out** |
| Kinds | Download · Call · Service · Sent to you · Tip · Membership · Course · Ticket · Order |
| Row | {product} · Bought on {date} (8 Dec 2026) · {price} · status · the button |
| Buttons | Get your files · See the booking · See how it’s going · Track it · Manage membership · Go to the course · See your ticket · See your order (sr: {button}: {product}) |
| Statuses | the words of 5.4, "person". Paid shows no word. Phase 3, when the seller wrote back: Waiting for you |
| Older, newer | Older purchases · Newer purchases |
| Empty | **Nothing here yet.** What you buy from {seller} with {email} shows here. Used another email? **Sign in with it** |
| Can't load | We can’t show your purchases right now. Nothing is lost, and the links in your receipts still work. · **Try again** |
| Share part | Pages you share · Your link to {seller} (text that can be selected; no Copy button, no script here) · Held · Ready · Paid · until phase 2: Set how you’re paid (to SB-20) · **See all your earnings** (phase 2, to SB-33) |
| Under the link | Press and hold the link, or select it, to copy it. · phase 2: Open your earnings to copy it |
| Privacy | Delete or get a copy of your data (phase 2: the buyer site's Account; before: levuche.com/contact) |
| Phase 2 link | Bought from other sellers too? {See everything in one place} |
| Sign out done | SB-08, with: You’re signed out here. |

### SB-10 · A seller's affiliate program

| Part | Words |
|---|---|
| Title | Share {seller} and earn |
| Lead | Join and get your own link. When someone opens it and buys in the same visit, you earn a share of the sale. |
| Facts | You earn {percent}% of each sale, after discounts, before tax and shipping. · Held for {days} days, in case the buyer gets a refund. Then it’s paid to you. · You’re paid through PayPal. (D29) · each only when it's set: Paid once you have {minimum}. · A new PayPal email waits {hold} before we pay to it. |
| Who | {seller} says yes to each person before they earn. / You can share as soon as you join. · You need to be 18 or older, and you don’t earn on what you buy yourself. |
| Buttons | **Join the program** · Read the terms · ← Back to {seller} |
| Under it | You join with your email. It’s free. |
| Who pays | {seller} runs this program and pays for it from their own sales. Levuche sends you the money. |
| Tab | Affiliate program \| {seller} · terms: Terms for sharing this site \| {seller} |
| Several programs (sr) | Join {program} |
| Terms page | Terms for sharing this site · Version {version}, {date} |
| Can't load | This can’t be shown right now. Nothing is lost. · **Try again** |
| None open | SB-12, 404 |

### SB-11 · Offline, closing, closed, removed

| State | Status | Title | Words |
|---|---|---|---|
| Offline by its owner | 404 | This site isn’t available right now | {seller} took it offline. Bought something here? Open the link in your receipt, or {see your purchases}. |
| Paused by Levuche | 404 | This site isn’t available right now | Bought something here? Open the link in your receipt, or {see your purchases}. |
| Closing, from the first press of Close | 410 | This site takes no new orders | {seller} is closing it. Bought something here? Your orders and files stay. Open the link in your receipt, or {see your purchases}. |
| Closed, only when it is final | 410 | This site is closed | {seller} closed it. Bought something here? Your orders and files stay. Open the link in your receipt, or {see your purchases}. |
| Contact, closing and closed | | | Questions about an order? Write to {seller} at {email}. |
| Deleted, never sold | 410 | This page was removed | Its owner removed it. |
| All, where sign-in is off (never in production from phase 1 on, M59) | | | the "or {see your purchases}" half goes, and the line ends: Open the link in your receipt. If it doesn’t work, look for our newest email about your order, or write to {seller}. |
| Selling stopped, pages up | 200 | | SB-01's "Not taking orders right now"; the pages stay |
| All | | | {Report a problem with this site} |

Closing and closed are one drawn page with one status (M30). "Closed" is said only when it's final, and nowhere "closes today" or "right away" (M32). `/order*`, `/access`, `/account` and the policies answer 200.
"See your purchases" goes to SB-08 at that address; from phase 2 to buyer.levuche.com. A site that never sold shows no line about buying. The seller's policies stay readable at their addresses.

### SB-12 · Error pages

In the seller's look when it is known, else Levuche's (D9). Every one has a title, a line and a way on. Tab: {title} \| {seller}.

| Code | Title | Words | Button |
|---|---|---|---|
| 400 | That didn’t come through right | Go back and send it again. If you added files, make them smaller. | Go back |
| 403 | This can’t be done from here | Open the page again, then try once more. Nothing was changed or charged. · small: Using a privacy tool? Turn it off for this site, or try another browser. | Open it |
| 404 | Page not found | There’s no page at this address. · where sign-in is on: Looking for something you bought? {See your purchases} | Go to {seller} |
| 405 | That didn’t come through right | as 400, or the nearest page | Go back |
| 410 | see SB-11 | | |
| 429 | Too many tries | Wait a minute, then try again. Nothing is lost. | Try again |
| 500 | Something went wrong | This page didn’t load. Nothing is lost. | Try again |
| 502, 503 | We can’t show this right now | Nothing is lost. Try again in a minute. · order address, title: We can’t show your order right now · small, when known: Still not working? Write to {seller} | Try again |
| 503, writes paused (`WRITES_PAUSED`), after a press | We’re putting something right | You can still read your orders and open your files. What you pressed didn’t go through: nothing was changed or charged. Try again in a few minutes. | Go back |
| 503 after a press that may have worked | We couldn’t check whether that worked. Look at your order before you try again. | | See your order |

On an order address, 404 is SB-05's "This link doesn’t open an order", and every other code adds: "The link in your receipt still works."

### SB-13 · Policies

| Part | Words |
|---|---|
| Tab | {policy} \| {seller} · from an order: {policy} on {date} \| {seller} |
| Date | Last updated {date} |
| Copy from an order | **{Terms}, as it was when you bought** · You bought {product} on {orderDate}. {See today’s version} |
| Copy missing (old orders), the day's version is known | This is what the site said on {date}. |
| Not even that | We don’t have a copy from the day you bought. This is today’s version. |
| The policy was a link | {seller} linked to a page of their own for this, so we don’t have a copy. |
| The archive can't be read | We can’t show this text right now. Nothing is lost. · **Try again** |
| We took the text off (it held someone's address, M81) | This text was removed. Ask {seller} for a copy, or write to us at levuche.com/contact. · {See today’s version} |
| Site offline, closing or closed | This site isn’t open. This is the policy as it last was. · {seller}’s site isn’t open, but their policies still apply to your order. |
| Way back | ← Back to your order · ← Back to {seller} |

### SB-14 · Report a site

| Part | Words |
|---|---|
| Title | Report a site · tab: Report a site \| Levuche · way back, only when live: ← Back to {seller} |
| Lead | Tell the Levuche team what’s wrong with {address}. You don’t need an account, and {seller} won’t see who reported it. |
| Reasons | keep, plus **I bought something and there’s a problem** |
| That reason chosen | Your order’s own page is the fastest way: open the link in your receipt. Site gone, or no answer? Tell us here, with your order number. · fields: Order number (optional) · Your email, if you want an answer (optional) |
| Reason, new (goods, O2) | A product looks suspicious |
| Not live, but sold (D3) | The same form. "This site isn’t open right now. You can still report it." |
| Never existed | There’s no site at {address}, so there’s nothing to report. |
| Details, button | More details (optional) · **Send report** |
| Done | Thanks. The Levuche team will look at it. · bought something, with an email: We’ll read it and answer {email}. · without: We’ll look at it, but we can’t answer you without an email. · already today, the same site and order number: You’ve reported this today. We have it. · limit: You’ve sent a lot of reports today. Try again tomorrow, or write to us at levuche.com/contact. |

### SB-15 · Stop emails

| State | Words |
|---|---|
| Tab | Stop emails \| Levuche |
| Ask | **Stop emails from {seller}?** · You’ll still get receipts and anything about your orders. · **Stop these emails** |
| Done | **You won’t get news from {seller} any more.** · One already on its way may still arrive. To hear from them again, tick the box the next time you buy. |
| Stopped before | You already stopped news from {seller}. |
| Test email | This is a test email’s link, so there’s nothing to stop. In a real email it stops them for that buyer. |
| Unknown link | This link doesn’t work. Open it again from the email. If it still doesn’t, write to the seller: their address is at the end of the email. |
| Didn't save | That didn’t save. Try again. |
| Phase 2 | {See everyone who emails you} (SB-35) |

### SB-20 · Join a program

| State | Words |
|---|---|
| Tab | Share {seller} and earn \| Levuche |
| Not signed in | Share {seller} and earn · the facts of SB-10 · **Join with your email** · You sign in with a code we email you. It’s free. |
| Signed in, not joined | You’re signed in as {email}. {Use another email} · **First, agree to the terms** · They say what you earn, when you’re paid and how you may share this site. · Read the terms · box: I’m 18 or older and I agree to the terms for sharing {seller}. · Choose your own code (optional) · 3 to 32 letters, numbers, - or _. It goes at the end of your link. · **Agree and join** · pressed: Joining… |
| Unsaved page | Your page isn’t saved with an email yet. Add your email first, then come back to join. · **Add your email** (D12) |
| Invited | {seller} invited you to share their site and earn. |
| Asked | **You asked to share {seller}** · {seller} says yes to each person. We’ll email {email} when they answer. |
| In | **You share {seller}** · Your link · **Copy your link** · When someone opens it and buys in the same visit, you earn. · phase 2: **See your earnings** |
| In, the terms changed | **The terms for sharing {seller} changed on {date}** · Read them and agree by {agreeBy}, or your link stops counting. · What’s different: {changes} · Read the terms · box: I’m 18 or older and I agree to the terms for sharing these sites. (the same sentence as on SB-33c: it is what is stored) · **Agree and go on** · several programs under the same terms: This is for {n} sellers you share: {list}. One press agrees for all. · done: Thanks. Your link goes on. · several: Thanks. Your links go on. |
| Paused for the terms | Your link is paused, because you haven’t agreed to the new terms. Agree, and new sales count again. · **Agree and go on** · done: as above · agreed, but starting again failed: Thanks. Your link starts again within an hour. |
| Let back by the seller (C35 `mayJoin`) | You can ask to join again. What you lost before stays lost. · **Ask to join** |
| Paused | {seller} paused you, so new sales don’t count right now. What you earned before is still paid. |
| Removed | You’re no longer in this program, so new sales don’t count. + unpaid: You have {amount} that isn’t paid yet. Keep your PayPal email up to date. (D14) |
| Said no | {seller} said no this time. |
| Program closed | This program isn’t open, so new sales don’t count. What you earned so far is still paid. |
| Site offline | {seller}’s site isn’t open right now, so your link doesn’t work. What you earned so far is still paid. |
| Not in, not open | This link isn’t open right now. Ask the person who sent it for a new one. |
| Can't load | This can’t be shown right now. Nothing is lost. · **Try again** |
| Refused | You help run this site, so you can’t join its program. · A code is 3 to 32 letters, numbers, - or _. · Someone else has that code. Try another one. · This program just closed, so you can’t join it. · That didn’t go through. · Tick the box to agree. · The terms changed while you were reading. Read them again, then agree. |
| Always | When you share a site you earn from, say so next to your link. |
| Footer (D30) | Privacy · Terms · Report this site · the ownership line |

PayPal words until phase 2 are those of SB-34. From phase 2 the box is a link: "One PayPal email for every program. {Set it on your earnings page}".

---
## 5.2 The buyer site (buyer.levuche.com, phase 2)

Name on screen: **Your purchases**, with the Levuche logo. Browser tabs: "{Screen} | Levuche". Skip link (sr): Skip to the page. A pressed button, with the script: Working… Avatar (sr: Your account, {email}). Menu, in 10's order (7.2): Purchases · Sellers · Requests (phase 3) · Earnings (only with a program) · Account. Badge on Requests (sr): {n} waiting for you.
Footer: Privacy · Terms · Buying from a creator · Help · the ownership line. No other link (M22).

### SB-30 · Front and sign-in

| Part | Words |
|---|---|
| Tab | See what you bought \| Levuche |
| Title | See what you bought |
| Lead | Your orders and files from every seller on Levuche, in one place. If you share sites to earn, your earnings are here too. |
| Button | **Sign in** (goes to BuildBase's hosted page, where the email is typed) |
| Under it | Use the email you bought with. We send you a code, so there’s no password. |
| Under that | By signing in you agree to Levuche’s {Terms}. See how we use your details in our {Privacy policy}. |
| Small link | Have a site of your own? {Open your dashboard} |
| Lost your receipt | No sign-in needed for one order: open the link in its receipt. |

| State | Words |
|---|---|
| Hosted page, step 1 | **Sign in to Levuche** · Use the email you bought with. · Email · **Email me a code** |
| Hosted page, side panel | Your orders and files in one place. · No password. We email you a code. (for the creator client: today's panel words) |
| Bad email | Type an email like name@example.com. |
| Code step | **Check your email** · We sent a 6-digit code to {email}. It works for 10 minutes. · Code · **Sign in** · Send a new code · Use another email |
| Who is known | The same screen for every email. It never says whether we know it |
| Someone signed in here before (FL-05) | **Continue as {email}?** · **Continue** · Not you? {Use another email} |
| Emails are slow or held up (`EMAIL_TROUBLE`) | Our emails are slow right now, so your code may take longer. The links in your receipts still work. |
| New code sent | We sent a new code. Only the newest one works. |
| Wrong code | That code isn’t right. Look for the newest email. |
| Old or used code | That code no longer works. · **Send a new code** |
| Too many | Too many tries. Wait a few minutes, then ask for a new code. |
| Nothing after a minute | Nothing yet? Look in your spam folder, and check the spelling: {email}. |
| Can't send | We couldn’t send the code. Try again in a few minutes. |
| Blocked | This account can’t sign in. Write to us at levuche.com/contact. |
| From a receipt or a seller | Sign in with the email that order came to. |
| From a join page, or from any email about earnings | Sign in with the email you joined with. |
| Didn't finish | That sign-in didn’t finish. Try again. |
| Button, once pressed (script) | Working… |
| Cookies off | Your browser didn’t keep you signed in. Allow cookies for this site, then try again. |
| Asked again before a payout change | Sign in again to change where you’re paid. It keeps your money safe. |
| Signed in | Straight to SB-31, or where the person came from |

The code step is BuildBase's hosted page with the buyer client's own words (`copy` on the client). The strings above go there.

### SB-31 · Your purchases, all sellers

| Part | Words |
|---|---|
| Title | Your purchases |
| Under it | Signed in as {email} |
| First visit, orders joined (`joined`, C8) | We found {count, plural, one {1 order} other {# orders}} made with {email}. |
| Order | One list, newest first. Not grouped by seller (10, small decision 13) |
| Row | {product} · {seller} · {orderDate} (8 Dec 2026) · {price} ($12.00), or Free · one status, `mainStatus(order, 'person')` of 20-design 2.5 with the words of 5.4 · what opens: words of SB-09 |
| Filters | No filter buttons. A line with a way out, when one is on: "From {seller}. {Show all}" · "Orders with files. {Show all}" |
| Search (over 20) | Search your purchases · Product, seller or order number |
| Row button | as SB-09; it opens SB-05 at the seller's address |
| Row (sr) | {product}, from {seller}, {date}, {price}, {chip}. {action} |

| State | Words |
|---|---|
| Empty | **Nothing here yet.** What you buy with {email} shows here, from any seller on Levuche. Used another email? **Sign in with it** · phase 4: **Add that email** |
| None, but earns | Looking for what you’ve earned? {Earnings} |
| Seller wrote back (phase 3) | Waiting for you |
| Seller’s name in a row, once someone bought from two | a link to that seller’s orders · (sr) All orders from {seller} |
| Past the last page | No more purchases. |
| No match | No purchases like that. Try other words. · **Clear** |
| Filter empty | Nothing here. |
| Can't load | We can’t show your purchases right now. Nothing is lost, and the links in your receipts still work. · **Try again** |
| Not one order yet, right after a failure of ours | We’re putting some orders back. Look again in an hour. |
| One tap into a store (phase 4, built when asked for, M49, M96), a page between | **Opening {seller}** · **Continue to {seller}** (it also goes on by itself) |

### SB-32 · Sellers (built when asked for, M96)

| Part | Words |
|---|---|
| Title | Sellers |
| Lead | Everyone you’ve bought from. |
| Row | {seller} · {n} orders, the last on {date} · 1: 1 order, on {date} · **See your orders** · **Visit {seller}** · Write to {seller} (phase 2: email; phase 3: opens SB-05c on the last order). News is on SB-35, not here |
| Offline, closed | Not open right now · Closed. Your orders and files stay. |
| Empty | **No sellers yet.** They show here when you buy something. |

### SB-33 · Earnings

| Part | Words |
|---|---|
| Title | Earnings |
| Lead | What you’ve earned from the pages you share. |
| Totals | Held · Ready to pay · Paid (all of it, ever; the year's sum stands only over Payments to you) |
| Hints | Held: In case a buyer gets a refund. · Ready, by `nextPayout`: {amount} goes out in the next payment, usually within a day. · `below_minimum`: Each seller pays once you reach their least amount. See below. · `no_address`, `country`, `tax_form`, `hold`, `review`: the words of that banner · on a program's card, below its least amount: {seller} pays once you have {minimum}. You’re {left} away. |
| Two currencies | One row for each, with its code ($20.00 CAD, $9.00 USD). Never added together |
| Each program | **{seller}** · {percent}% of each sale, after discounts, before tax and shipping · held {days} days · Your link · **Copy** · Held, Ready, Paid · status |
| Statuses (C15 `active`, `pending`, `paused`, `ended`, `refused`; `pausedFor`) | Active · Waiting for {seller} to say yes · Paused by {seller} · Paused until you agree to the new terms · Ended · refused: see below |
| Levuche's own program (`owner: 'org'`) | **Levuche** · Your link (levuche.com with your code) · Paused by Levuche · everything else the same, and never "not live" |
| Each sale | {date} · {share} · Held until {date} / Ready / Paid / Taken back · never the buyer or product |
| Taken back | −{share}, a sale was refunded |
| Payments | Payments to you · a year's sum: {year}: {amount} paid · {date} · {amount} · To {paypalEmailMasked} · On its way / Paid / Came back |
| How you're paid | PayPal: {paypalEmailMasked} · One PayPal email for every program. · **Change** |
| Emails (C35), one form under the cards | Email me when a sale counts, once a day at most: a box for each seller · None of them · one **Save** |
| Terms | {Read the terms} · When you share a site you earn from, say so next to your link. · Paid through PayPal once you have {minimum}. A new PayPal email waits {hold}. |

| State | Words |
|---|---|
| Nothing earned yet | Nothing yet. Your first sale shows here. Share your link to start. |
| No PayPal email | **Add your PayPal email to get paid.** Your earnings wait here until you do. · **Add it** |
| Waiting for the link | We sent a link to {paypalEmailMasked}. Open it within 48 hours. · **Send it again** |
| Held after a new PayPal email (`hold`), the first one too | Your next payment waits until {date}. It keeps your money safe. |
| Country or legal name missing (`country`, M77) | **Tell us your country and legal name to get paid.** We need them for our tax records. · **Add them** |
| Tax form missing (`tax_form`) | We need a tax form from you before we can pay you. · **Fill it in** |
| Being looked at (`review`) | the "Removed, unpaid" line below |
| Came back | Your last payment came back. No PayPal account with that email yet? Open one, then try it again, or give us another email. · **Check it** |
| Country | PayPal can’t pay people in {country}, so we can’t pay you yet. Your earnings stay here. |
| Below zero | You’re {amount} below zero, because sales you were paid for were refunded. It comes off what you earn next. |
| Removed, unpaid | You no longer share {seller}. Levuche is looking at the {amount} that wasn’t paid yet. We’ll email you. |
| Different old emails | You gave different PayPal emails before. **Pick one for all of them** |
| Not in a program | The menu item isn't there. Its address says: **Nothing here for {email}.** Joined with another email? **Sign in with it** · You don’t share any sites yet. You can join from the foot of a site you like, where it says Affiliate program. |
| Program closed or site closing (M99) | What you’ve earned is still paid after its hold, however little it is. · under the least amount while the closing can still be undone: A small amount like this is paid after {date}, once {seller} can’t open again. |
| Paused by the seller | Sales through your link don’t count now. What you earned before is still paid. |
| Paused for the terms | Paused until you agree to the new terms. Agree, and new sales count again. · **Read and agree** |
| Said no, for 30 days | {seller} said no this time. |
| The terms changed (FL-27) | New terms for the sites you share. Agree by {agreeBy}, or your links stop counting. · **Read and agree** (to SB-33c) |
| SB-33c New terms (`/earnings/terms`, C57) | **New terms for sharing** · They start on {date}. This covers every site you share: {sellers}. · What’s changing · box: I’m 18 or older and I agree to the terms for sharing these sites. · **Agree and go on** · done: Thanks. Your links go on. · changed meanwhile: The terms changed while you were reading. Read them again, then agree. |
| Can't load | We can’t show your earnings right now. Nothing is lost. · **Try again** |

### SB-34 · PayPal address

| Part | Words |
|---|---|
| Title | How you’re paid |
| Lead | We pay you through PayPal, for every program you’re in. |
| Now | PayPal: {paypalEmailMasked} · none: Not set yet. |
| Fields | PayPal email · Type it again · hint: No PayPal account yet? Use an email you can open one with within 30 days. |
| Before the first one | We send a link there to check it’s yours. After that your first payment waits {hold}, so nobody else can take it. |
| About you (M77), a form of its own, before the first payment | **About you** · We keep this for tax records. Sellers never see it. · Country · Legal name · As on your tax papers. · I’m paid as a business · **Save** · Tax form on file since {date}. · **Fill in the tax form** · empty: Pick your country. · Type your legal name. · PayPal can’t pay people in {country}, so we can’t pay you yet. Your earnings stay here. |
| Button | **Save** (first time) · **Change it** |
| Before a change | We send a link to the new email. Until you open it, we keep paying the old one. After that your next payment waits {hold}. |
| Pick one (old emails, `different`) | Which one should we use from now on? (radio list; one that was confirmed before is used at once) · Another one · **Use this one** |

| State | Words |
|---|---|
| Needs a fresh sign-in | Sign in again to change this. It keeps your money safe. · **Sign in** · back, with an empty form: You’re signed in again. Type your PayPal email once more. |
| Empty or bad | Type the email you use for PayPal. |
| Don't match | The two emails don’t match. |
| Same as now | That’s the one we use now. |
| The last payment came back (`problem`) | PayPal couldn’t pay {paypalEmailMasked}. Opened a PayPal account with it? **Try this email again**. Or type another one below. · done: We’ll try {paypalEmailMasked} again tomorrow. |
| The wait after a confirm | Your next payment waits until {date}. It keeps your money safe. |
| Sent | **Check {paypalEmailMasked}.** Open the link there within 48 hours. · **Send it again** · **Keep my old one** |
| Sent too often | We’ve sent it a few times. Look for the newest one. |
| The page behind F-10's button (`/earnings/paypal/confirm`, C14) | **Is this your PayPal email?** · {paypalEmail} · **Yes, pay me here** |
| Confirmed there | **Done.** We pay you at {paypalEmailMasked} now. Your next payment waits until {holdUntil}. |
| The page behind the stop link of F-11a and F-11b (signed out too, until 72 hours after the change) | **Stop payments to this PayPal email?** · We go back to the one before, or to none. · **Stop it** · done: Stopped. Nothing is paid to it, and every device is signed out within a few minutes. Change the password of your email account, then sign in again. · **Sign in** · too late: The time to stop this is over. Write to us at levuche.com/contact. |
| Link too old | This link no longer works. Add your PayPal email again. |
| Change stopped | We still pay you at {oldPaypalEmailMasked}. |
| A program doesn't take PayPal | {programs} can’t pay by PayPal, so this isn’t used there. |
| Didn't save | That didn’t go through. Nothing changed. · **Try again** |

### SB-35 · Account

| Part | Words |
|---|---|
| Title | Your account |
| Email | Email you sign in with · {email} · To use another email, sign out and sign in with it. Orders stay with the email they were made with. · phase 4: SB-40 |
| Name | Name · Sellers see it on your orders. · **Save** · too long: Keep it to 100 characters. |
| News | News from sellers · {seller} · You said yes on {date} · **Stop** · done: You won’t get news from {seller} any more. · none: No seller sends you news. · You always get receipts and anything about your orders. |
| Where you're signed in | the list, built when asked for (M96): {device}, {place}, {date} · This device · **Sign out** (each) · done: Signed out there. · from the start: **Sign out everywhere** |
| Sign out of this one | Not you, or a shared computer? · **Sign out** |
| Your data | asks for a fresh sign-in first: Sign in again to get your data. It keeps it safe. · **Get a copy of your data** → "We put your orders, invoices, requests, messages and earnings in one file and email you when it’s ready. The files you bought aren’t in it, and it holds no links that open an order." · **Make the file** · done: We’re making it. We’ll email {email}. · one is still being made: We’re already making one. · one a day: You asked for a copy today already. Look for the email. · failed: We couldn’t make your copy. Try again. · ready: **Get your copy** (24 hours) |
| Delete | **Delete your account** (to SB-36) |

- **Sign out everywhere?** "You’ll need a new code on every device, this one too, and a new link at each seller’s site. If you have a site, you’re signed out of its dashboard as well. A seller’s site may take a minute more." · **Sign out everywhere** · Not now.
- Under the list of devices: "Something you don’t know? Sign out everywhere, then change the password of your email account." In phase 3, here and on the page after it: "Someone read your emails? Every receipt’s link opens its order." · **Also make new links to all your orders** → "Every link in your older emails stops working. We send you one email with the new ones." · **Make new links** · Not now. It and SB-34's stop page are the places where a password is meant: the inbox's own.
- Someone with a site (`hasWorkspaces`, C9): "You also have a site. {Open your dashboard}"

### SB-36 · Delete your account

| Part | Words |
|---|---|
| Title | Delete your account |
| Lead | This ends your access to what you bought. |
| Someone with a site | This is your whole Levuche account. It also signs you in to your site’s dashboard. |
| What happens | Your files no longer open, not even from your receipts. · Your purchases, requests and messages no longer show. · Sellers have to keep records of their sales: they keep each one without your name and address. · Receipts already in your inbox stay there. Their links show the order without your name. · bank dispute open: Your bank is looking into a payment to {seller}. That order keeps your details until it decides. · You have {days} days to change your mind. After that it can’t be undone. |
| Before you go | **Save your files** ({n} orders with files) → its own page (`/account/delete/files`): **Save your files** · Everything you can still open. After your account is deleted none of it opens. · {file} · {product}, {seller} · **Download** · a link, a key or a used-up file: **Open the order** · none: You have no files to save. · ← Back to deleting your account · **Get a copy of your data** · **Get paid what you’ve earned** ({amount}) |
| Confirm | Type {email} to confirm · **Delete my account** · Keep my account |
| Doesn't match | That isn’t the email of this account. |
| Asked | **Your account goes on {date}.** Changed your mind? · **Keep my account** |
| Kept | Good. Your account stays, and nothing was deleted. |
| Bought with other emails (M47) | Bought with another email? Sign in with it and delete that too. |

| Can't delete yet | Words |
|---|---|
| Membership (it doesn't stand in the way, C19) | You pay for {list}. They stop when you delete your account, and you keep them until the time you’ve paid for ends. |
| Service order or call to come | You still have {product} from {seller} on {date}. Cancel it, or wait until it’s done. · **See the order** |
| Parcel to come | {product} is still to arrive. {seller} needs your address to send it. · **See the order** |
| Open request | You have an open request with {seller}. Take it back, or wait for the answer. · **See the request** |
| The day came and something is open again (C1) | Your account goes once {what} is done. (it tries again each hour; {what} is a whole phrase: "your order from {seller}", "a payment to you") |
| Bank looking | Doesn't stand in the way (C21): the line under "What happens" says it |
| A payment to them is being sent (`payout_sending`) | We’re sending you a payment right now. Try again tomorrow. · PayPal has it and nobody took it yet (`payoutSending.until`): PayPal holds {amount} for you until {date}. Open an account with {paypalEmailMasked}, or wait until it comes back. |
| Earnings ready, but PayPal can’t deliver them (`problem`, `country`) | PayPal can’t pay you the {amount} that’s ready. {Check how you’re paid}, or give it up. · box: Give up {amount} |
| Earnings ready, a tax form missing (`tax_form`) | We need a tax form from you before we can pay the {amount} that’s ready. {Fill it in}, or give it up. · box: Give up {amount} |
| Earnings ready, PayPal email known (M89) | Doesn't stand in the way. Under "What happens": We pay you the {amount} that’s ready first, whatever the least amount. |
| Earnings, no PayPal email, or no country and name given yet (`no_address`, `country` with none kept) | You have {amount} that isn’t paid yet. · **Add your PayPal email** · or tick: Give up {amount} |
| Earnings still held | You have {amount} that’s held until {date}. Wait for it, or give it up. · box: Give up {amount} |
| Earnings under review | Levuche is looking at {amount} of yours. Wait for our answer, or give it up. · box: Give up {amount} |
| Owns a site | You own {sites}. Close {them} first, or hand {them} to someone else. · **Open your dashboard** (hand over: phase 4) |
| Pays for a site | You pay for {sites}. Stop that first in your dashboard. |
| Didn't work | That didn’t go through. Your account is as it was. · **Try again** |

There is one deletion, of the whole account: "delete only my purchases" isn't offered anywhere (M48). `{days}` is `waitDays` of C19, 7 today.

### SB-37 · Requests and messages, all sellers (phase 3)

| Part | Words |
|---|---|
| Title | Requests and messages |
| Tabs | Requests · Messages |
| Request row | {product} from {seller} · the state line of SB-05b · its chip, `statusLook('request', …, 'person')` with the words of 5.4 · **Open** |
| Late parcel, or a missed call to answer | {product} from {seller} · Answer by {answerBy} · or: Choose by {chooseBy} · **Open** |
| Message row | {seller} · {product} · last words · {date} · New (sr: {n} new) |
| None, requests | No requests. Need help with an order? Open it and choose **Get help with this order**. |
| None, messages | No messages yet. To write to a seller, open an order. |
| Can't load | We can’t show these right now. Nothing is lost. · **Try again** |

### SB-38 · Signed out, "Not you?"

| State | Words |
|---|---|
| Signed out | **You’re signed out** · The links in your receipts still open each order. · **Sign in** · phase 4: Still signed in at a seller’s site? Sign out there too. |
| Signed out everywhere | **You’re signed out on every device.** · **Sign in** |
| Ended by itself | not here: the front page says it (SB-30, `?why=ended`): You’ve been signed out. Sign in again and you’ll come back here. |
| "Not you?" on SB-31 (empty) and SB-35 | Not you? {Use another email} |

### SB-39 · Buyer site down, busy, off

| State | Words |
|---|---|
| Down (no old list is shown, M34) | **We can’t show your purchases right now** · Nothing is lost, and the links in your receipts still work. · **Try again** |
| Too many tries (429) | **Too many tries** · Wait a minute, then try again. Nothing is lost. · **Try again** |
| An order that isn't theirs, or is gone | We can’t find that order. It may have been made with another email. · **Your purchases** · Use another email |
| Off (switch) | **This is closed for a short while** · Your orders still open from the links in your receipts. |
| No such address | **Page not found** · **Your purchases** |

### SB-40 · Second email (phase 4, built when asked for, M96)

| Part | Words |
|---|---|
| List | Emails you sign in with · {email} · Main · **Make it your main email** · **Remove** |
| Add | **Add an email** · Bought with another email? Add it, and those orders show here. · **Send me a code** |
| Code step | We sent a code to {newEmail}. Type it here. · **Add it** |
| Done | {newEmail} is added. We found {count} orders made with it. |
| Has its own account | We sent {newEmail} an email about what to do. (the same words as a normal code step until the inbox is proven) · after proof: That email has its own Levuche account, so it can’t be added here. Sign in with it to see its orders. · **Sign in with it**. Two accounts are never joined (M47) |
| The only one | You need one email to sign in with. Add another first. |
| Five already | You can have up to 5 emails. Remove one to add another. |
| Main one | You can’t remove your main email. Make another one your main email first. |
| Remove? | **Remove {email}?** · You can’t sign in with it any more. Orders made with it stay in your account. New orders made with it won’t show here. · **Remove** · Keep it |
| The page behind "This wasn't me" in A-06, A-07 (72 hours, C16) | **Undo this change?** · The email that was added goes, or your old main one comes back. Every device is signed out within a few minutes. · **Undo it** · done: Undone. Sign in again with your own email. · too late: The time to undo this is over. Write to us at levuche.com/contact. |

### SB-50, SB-51, SB-52 · Ticket, membership, course (phase 5)

| Screen | Words |
|---|---|
| SB-50 Ticket | Your ticket · several: Your tickets · {event} · {eventTime} · {place} · Ticket {n} of {total} · code: {code} · **Show my ticket** · Show this at the door. · Open this before you go, or print it. · {Open the map} · (sr) QR code for ticket {code} · Checked in at {time}. (another day: with its date) · {event} is canceled · refunded or taken back: This ticket no longer works. · This has already happened. · **Add to calendar** |
| SB-51 Membership | Your membership · **Go to the members area** · **Manage membership** · {price} every {period} · Next payment: {amount} on {date} · Free trial until {date}. Then {price} every {period}. · Card ending {last4}, **Use another card** · **Stop my membership** · What you’ve paid: list of receipts · **Change plan** → Today you pay {amount}. Then {price} every {period}. |
| Stop? | **Stop {membership}?** · You keep it until {date}, and you won’t be charged again. · **Stop it** · Keep it |
| Stopped | It ends on {date}. · **Keep my membership** |
| Unpaid | Your last payment didn’t go through. Pay now to keep it. · **Pay now** |
| Ended by the seller | {seller} ended this membership on {date}. You get back {amount} for the time that was left. |
| Ended | This membership has ended. · **Join again** (only while the seller sells it) |
| SB-52 Course | {done} of {total} done · Lessons · **Start the course** · **Go on with {lesson}** · You’ve finished {course}. · That lesson has moved. · refunded: This course isn’t part of your order any more. · This lesson isn’t open yet. It opens on {date}. · Mark as done · Mark as not done · See all lessons · Previous · Next · ← Back to the course · Opens on {date} · No lessons yet. · Email me when {seller} adds a lesson |

---
## 5.3 Seller screens in the dashboard

**Two sweeping changes in today's words (phase 1).**

1. **"your page" becomes "your site"** wherever it means the whole: in `selling-copy.ts`, `settings/page.tsx`, `delete-site.tsx`, `permissions.ts` (`WHO_CAN`). "On your page" as a column stays "On a page". Keep "page" for one page inside the site ("Add it to a page"). "The page's owner" becomes "the site's owner". "Buy your page" stays: it is the name of what is bought, on Levuche's own price page.
2. **American spelling**: canceled, color, license, recognize.

Strings of today that aren't named below stay, with those two changes.

### Menu
As 11 1.1, group by group (M87):

| Group | Items |
|---|---|
| (none, first) | Start selling ("{n} of 8" beside it) |
| Every day | Overview · **Inbox** (phase 3) · Orders · **Service orders** · Bookings · **Buyers** (phase 3) · **Bank disputes** (phases 1 and 2, only after one; from phase 3 a filter in the Inbox) |
| What you sell | Products · Emails to buyers · Affiliates |
| Money | Payouts · Bank account · Documents |
| Set up | Seller details · Shipping · Tax at checkout · **Emails you get** |

Counts (sr): {n} waiting for you · {n} to do · {n} to sort out · {n} to answer · needs you · Start selling: steps done · on the phone's bar: {n} to do in Selling.

### On every selling screen
The parts are 11’s (0.2 to 0.12).

| Part | Words |
|---|---|
| No access | Only the owner and admins can see orders and money. · Ask {ownerName}. |
| Can read, can’t press | Only the owner and admins can {what}. (one line in place of the buttons) |
| Taken off the team meanwhile | You no longer help run this site. · **Your sites** |
| A part that starts slowly | `common.slowPart` |
| Nothing matches | **Clear filters**, a link after the line of that screen |
| Someone else was first | `common.changed` |
| Offline, on a button (tip) | You’re offline |
| Buyer who deleted their account | Deleted buyer |
| Foot of a long list | Newest · Older {noun} · 1,000+ (a count above a thousand) |
| Writes paused | the banner of 5.5 |
| Shown on | {page}: {section} · more than one: {pages} (+{n}) |

### SS-01 · Site's home: "To do"

Heading: **To do**. Nothing: the card isn't on Home; on Overview: Nothing to do. We email you when something comes up. Up to 5 lines on Home, then **See all in Selling**. Each line is a link with a second line of who and by when. Kinds, their order on the screen, tones and addresses are 11's (SS-01); here are the words:

| Kind | Words · second line |
|---|---|
| `dispute` | Answer a bank dispute · {buyer}, {amount} · by {date}, {time}, {zone} · only asking: A bank has a question · the same second line |
| `cant_sell` | Your site can’t take orders · {the banner's first sentence} |
| `fraud_warning` | The bank warns about this payment · {buyer}, {amount}. Refund it now, before it turns into a dispute? · **Leave it** (it goes off the list) |
| `live_problem` | {product} isn’t taking orders · {reason of S-38} |
| `payout_failed` | Your bank turned down a payout · Check your bank account details, then it goes out again. Admin: Ask {owner} to check the bank account. (D31) |
| `refund_failed` | A refund didn’t go through · {buyer}, {amount} |
| `balance_negative` | Your Stripe balance is below zero · Refunds wait until new sales or money you add |
| `details_due` | Stripe needs more details from you · by {date}. Admin: Ask {owner} to give them. |
| `holder_gone` | Agree to the Seller terms again · {name} set up selling and has left. You can’t change what you sell until then · Admin: Ask {owner} |
| `terms_changed` | The Seller terms change on {date} · Read and agree · once they started: Agree to the new Seller terms · What’s on sale stops on {stopsOn} |
| `request` | {n} buyers are waiting for you · first by {date} · after a missed call: Refund {buyer}: you missed their call · with a question from us: Levuche asks about {buyer}’s request |
| `message` | {n} new messages |
| `overbooked` | Two bookings at the same time · {date, time} |
| `no_way_to_join` | Say how to join: {product} · {time}, {buyer} |
| `deliver` | {service} is late · {buyer} · or: {service} is due {date} · {buyer} |
| `ship` | {n} orders to send · first by {date} |
| `came_back` | A parcel came back · {buyer}, {product} · the carrier gave up (`failure`): A parcel couldn’t be delivered · the same second line |
| `call_today` | Call today, {time} · {buyer}, {product} |
| `fan_waits` | {n} people want to share your site |
| `sold_out` | {product} is sold out |
| `expired_holds` | Many checkouts were started and left · Stock and times they held come free by themselves. If it goes on, write to us |
| `setup` | Finish setting up to sell · {done} of 8 done. Next: {step} |
| `offline_open` | Your site is offline · You still have {n} orders to finish |
| `closing` | {site} is closing · {n} things left |

Every line has a singular form ("1 order to send · by {date}"). Orders whose money a bank has taken aren't among "orders to send": they are held (S-02b).

New sales line, not a to-do: "{n} sales since you were last here, {total}." · **See your orders**. Can’t load: We can’t show what’s waiting right now. · **Try again** · partly: Some things couldn’t be checked. · before a row in red (sr): Needs you now:

### SS-02 · Start selling

Title: Start selling. Lead: You’re the seller. Taxes, refunds and bank disputes are yours. Bar: {done} of 8 done. The eight steps, their order and states are 11's.

| Step | Title · words | Done line |
|---|---|---|
| 1 | **Check your country** · Which country do you live in, or is your business registered in? · Use the country on your ID or business papers. Stripe checks it. Moving to another country later means setting up payments again. · **Continue** | Stripe pays sellers in {country} |
| 1, not served | **Stripe can’t pay sellers in {country} yet.** So your site can’t take payments or give free downloads for now. Everything else works: your pages, links, forms and stats. · **Add a link to your shop elsewhere** · Pick another country · Don’t use another country’s address: Stripe closes accounts that don’t match. | |
| 1, served, but buyers there can't buy | You can sell from {country}. Buyers in the EU, the UK, the Isle of Man, Monaco, India, Brazil and Mexico can’t buy yet, so people near you may not be able to. | |
| 2 | **Buy your site** · Selling opens once your site is bought, so nothing is left to pay after you set up payments. Stripe still checks you in step 4. Your pages work whatever it says. · **Buy for {price}** · back from paying: Your site is bought. · We’re waiting for your payment. This page looks again by itself. · **Check again** | Your site is bought |
| 3 | **Agree to the Seller terms** · the fee example · box · **Agree and continue** · We keep a copy of exactly what you agreed to. | Seller terms agreed on {date} |
| 4, first (Release 1, C54) | **Who sells?** · Your legal or business name · The name on your ID or business papers. Buyers see it on their receipt, invoice and order: Sold by {seller} ({legalName}). · I sell as a person · I sell as a business · Address · Your business or postal address. Buyers see it on their receipt and invoice. You need it before you can sell something you ship. If this is your home, buyers will see it. A mailbox address works too. · **Continue** · filled in before: {legalName} · **Change** | |
| 4 | **Set up payments with Stripe** · Stripe checks who you are and where to send your money. It takes about 5 to 10 minutes. You can leave and come back. · Have ready: your ID, your home or business address, your bank details, and your tax number if you have a business. · **Set up payments** · left halfway: You’ve started. Stripe kept what you filled in. **Carry on** · checking: Stripe is checking your details. It’s usually minutes, sometimes 1 to 2 days. You can do the next steps meanwhile. | Payments set up |
| 4, the shown name reads like a company’s own (C24) | We look at names like this first. Until we’ve said yes, buyers see your site’s address. We answer by email. Or pick another now. | |
| 4, other states | We couldn’t reach Stripe. Your answers are kept. · **Try again** · back from Stripe’s window: Checking with Stripe… · Stripe needs one more thing[ by {date}]. · **Give the details** · Your browser blocked Stripe’s window. Allow pop-ups for this address, then try again. · **Try again** · Stripe’s form is slow to open. Reload, or try another browser. · **Reload** | |
| 4, Stripe said no | Stripe can’t open an account for you. They don’t tell us why. Write to Stripe at support.stripe.com, or to us. Your site stays yours, with everything but selling. · **Back to your site** | |
| 5, name and address filled in from step 4 | **Say who sells, and how buyers reach you** · You’re the seller, so your buyers have to know who you are. · Your legal or business name · The name on your ID or business papers. Buyers see it on their receipt, invoice and order: Sold by {seller} ({legalName}). · I sell as a person · I sell as a business · Email buyers write to · Buyers see it at checkout and on their order. Use one you read. · Address · Your business or postal address. Buyers see it on their receipt and invoice. You need it before you can sell something you ship. If this is your home, buyers will see it. A mailbox address works too. · **Save and continue** | {legalName}. Buyers write to {email} |
| 5, another email | before step 4: You can use another address once payments are set up. · then: We sent a code to {email}. · Code · **Confirm** · **Send it again** · Use another email · wrong or old: That code isn’t right. Try again, or send a new one. · 3 codes sent today: You’ve had 3 codes today. Try again tomorrow. | Buyers write to {email} |
| 6 | **Add your policies** · Buyers read these before they pay. Start from our text and change what you need. · a row each: Written · Draft · Not written · **Read and publish** · **Finish** · **Change** · **Use our texts for all three** · I’ve read these and they’re right for what I sell · **Publish all three** · Fill in {what} first. · on return: ← Back to Start selling · {Policy} published. | Policies added |
| 7 | **Add your first product** · What will you sell first? · a draft is there: You have a draft: {title}. **Finish it** · while Stripe still checks: Stripe is still checking. Your product is saved. · at the end of its sheet: **Next: put it on your site** | First product added: {title} |
| 8 | **Put it on your site** · Ready to sell · In a section of your site · Published · **Add it to your site** · **Confirm and put on sale** · **Publish** | {title} is on sale |
| All done | **{title} is on sale.** Share your link: {address} · **Copy link** · **See it live** · **Go to Overview** · We email you when someone buys. {Choose which emails} · Want to see it as a buyer? {See what buyers see} | |

Done steps open again, each with **Change**. A step that can be done out of order: **Do this now**. Not the owner: "Ask {owner}, the site’s owner, to set up selling. Only they can agree to the Seller terms and set up payments."
A second site: "**{other site} already sells.** To sell more, add a page to it: same Stripe account, same buyers list, same policies. Make another site only when it’s a different business, a different name, or something you may hand over one day. Another site has its own price, its own Stripe setup and its own payouts." · more than one: Which site? · rows of the comparison: Address · Stripe, terms, policies: already done / again, from the start · Orders, buyers, payouts: together / apart · Price: {price}, or included / {sitePrice} · Can be handed over or closed alone: no / yes · **Add a page to {other}** · **Make another site**.
States: can't check: "We can’t check selling right now. Nothing changed." · **Try again**. Country list can't be read: We can’t check your country right now. · **Try again**. Turned off by Levuche: "The Levuche team turned selling off for this site. {Why, and what to do}" (S-35's words). Paused everywhere: "Selling is paused on Levuche right now. You can carry on setting up." · a page not saved with an email: Add your email first, then set up selling. · **Save my page** Someone left (`needsHolder`): "{name} set up selling and has left. Agree to the Seller terms again, and you can change what you sell. Everything else is still here."
A new seller on the same site (M92, when first needed): Moved to another country, or a new business? Write to us at levuche.com/contact, and we set your site up for it. · after our yes: Set up selling again for {siteName}. Orders from before {date} stay with your earlier Stripe account.

### SS-03 · Overview

| Part | Words |
|---|---|
| Intro | How your site is selling. |
| To do | as SS-01, all lines |
| Figures | Sales · You got, before Stripe’s fees · Orders · Refunded · Last 30 days (pick) |
| Latest orders | Latest orders · **See all orders** · None yet. They show here as soon as a buyer pays. · We can’t show your latest orders right now. **Try again** (D34) |
| Can't sell now | the banner of 5.5, with its button. Orders, Refund and the rest stay (D4) |
| Closing | the banner of SS-22 |
Ready, no sale yet: Ready to sell. When someone buys, it shows here. · **Copy your link** · **See your products**. A step left open: Still to set up. Under it: We email you about new sales, things to do and problems. {Choose which}

### SS-04 · Products and product sheet

| Part | Words |
|---|---|
| Intro | What you sell. Make it here, then show it in a section of your site. |
| Button (D33) | **Add a product** → What are you selling? A download (A file, for a price) · A free download (For a name and email) · A tip (Fans pick the amount) · A call (Buyers pick a time) · A service (Work for one buyer) · Something you ship (Sizes, stock) · can’t load: We can’t show what you can sell right now. · **Try again** |
| Status words | section 2.2, one list for table, filters, toasts and the picker |
| Column | On a page: {page}: {section} · {pages} (+{n}) · Not on a page yet |
| Price, sold | {price} · From {price} · Pay what you want, from {price} · Free · No price yet · Sold, 12 months: {n} · free: {n} claimed · Not known |
| Chain in the sheet | Made ✓ · Ready ✓ · On a page · On sale. Next: {one step with its button} · (sr) Step {n} of 4: {step}, not done |
| Parts of the sheet | On your site · Files buyers get · What a buyer gets · {n} sold · **See its orders** · **See it live** · Made by your assistant · Checking your file… |
| Shipping | You send it within {n} days · Buyers see it before they pay. If you can’t make it, you have to ask them to wait. · Goes to: {countries} |
| A service’s two tabs | Details · Deposit and questions |
| Not on a page, sells by its link only (M63) | {n} products sell by their own link only. · **Take them off sale** |
| Price changed on a live one | Not taking orders · Its price changed to {price}. Confirm it to put it back on sale. · **Confirm** |
| Next steps | **Save and make it ready** · **Add it to a page** · **Put it on sale** · **Publish your site** |
| Toasts | Saved · Ready. Now add it to a page. · Taken off sale. People who bought it keep it. · Archived · Product deleted |
| Two Save buttons (D36) | One button at a time: **Save** · to the other tab with changes: **Save your changes first?** · **Save and go on** · Drop them · leaving the sheet with changes: **Leave without saving?** Your changes aren’t saved. · **Leave** · Keep editing |
| Delete, sold before | You sold this, so it can’t be deleted. Archive it: nobody can buy it, and people who did keep it. · **Archive** |
| Archive? | **Archive {product}?** It comes off your site, and nobody can buy it. People who bought it keep it. · **Archive** · Keep it |
| Take a file off | **Take {file} off?** {n} people who bought it can’t download it any more. Adding a new version instead lets them keep both. · **Take it off** · Keep it |
| Stripe is still checking | You can make products now. They wait as drafts until Stripe is done. |
| None | No products yet · Add your first one, then show it on a page. · **Add a product** |
| Can't load | We can’t show your products right now. · **Try again** |
| Gone meanwhile | This product was deleted. · **Back to products** |
| Site can’t take orders | Your site can’t take orders right now. (the chain’s last step) |
| More than 1,000 | Showing your newest {n} products. |

Words per kind of product in the sheet stay (`sheet.kind`, `sheet.notOnPage`), with "custom work" replaced by "work you do for one buyer".

### SS-05 · Sale card in the editor

Keep, with: status words of 2.2 · no products: **You have no products yet** · Make one, then pick it here. · **Add a product** (goes to Products, D32) · each "missing" line ends in its link: **Open the product** · **Set up shipping** · **Open Amounts** · can't check: We can’t check this product right now. · **Try again** · team can't buy: "Buying your own product isn’t possible. To try it, make a free download." · after the press: "Goes on sale when you publish.", never before it · picked, not confirmed: Press Put on sale to confirm it. · Sold out: your site shows it, with no Buy button. · **Add stock** · selling not set up: Set up selling first. · **Start selling** · slow: Getting your products… · an editor reads: The site’s owner or an admin picks the product and puts it on sale. · closing: This site is closing, so nothing new can go on sale. · country Stripe can't serve: "Stripe can’t pay sellers in {country} yet, so this section can’t sell." · **Take it off the page** · **Use a link to your shop elsewhere** · in the section picker: Not in {country} yet

### SS-06 · See what buyers see

Steps, as 11: On your site · Buy · Payment · Order · Receipt email (B-01 for that type, with example values; its links do nothing). Back: ← Back to the section, or ← Back to {product}. Under step 4, "What happens later", only the states the type has: Paid · Refunded · Check your email · Pick a time · Booked · Moved · Canceled · Deposit paid · In progress · Delivered · Turned down · On its way · Late, the buyer chooses · Partly refunded · phase 3: Asked for a refund, Answered. Line: "This is what buyers see. Nothing here is real." · section gone: That section isn’t on your site any more. · **Back to the editor**

### SS-07 · Publish

Keep the gate lines (`publish.needsAFix`). Changed: "Buy your page" stays; "Your page sells" becomes "Your site sells". New: closing: "This site is closing, so it can’t be published." · **See what’s left**. Button: **Publish and put {n} things on sale**.

| Case | Words |
|---|---|
| New Seller terms not agreed, or who set up selling left; nothing that sells changed (M79) | a warning, not a stop: The Seller terms changed. You can publish this, but not changes to what you sell, until {ownerName} agrees. · who set it up left: {name} set up selling and has left. You can publish this, but not changes to what you sell, until {ownerName} agrees. · Owner: **Read and agree** · others: Ask {ownerName}. |
| The same, and something that sells changed | This changes what you sell, so {ownerName} has to agree to the Seller terms first. You can undo that change and publish the rest. |
| Legal name or confirmed email missing | Buyers have to know who sells and how to reach you. · **Add it** |
| Two colors that are hard to read (M84) | a note: Some words are hard to read on these colors. {See which} |
| Country Stripe can’t serve | Stripe can’t pay sellers in {country} yet, so {n} sections can’t sell. (1: so this section can’t sell.) · **Take them off the page** (1: **Take it off the page**), in one press · **Use a link to your shop elsewhere** |
| Can’t take orders now, nothing new goes on sale | a warning: Your site can’t take orders right now: {reason}. You can publish this all the same. |
| Can’t take orders now, something that sells changed | Your site can’t take orders right now: {reason}. You can publish everything else. |
| After publishing | {title} is on sale. · **See it** · **Copy link** |
| "What changed", a removed page held its only section (FL-30) | {product} is no longer on your site. Buyers who have it keep it. · **Put it on another page** |

### SS-08 · Orders

| Part | Words |
|---|---|
| Intro | Everything bought from your site. Open an order to send it, refund it or answer its buyer. |
| Search | Search orders · Buyer, email or order number · a name was typed (`capped`): Looked in your newest 5,000 orders. An email or an order number finds any. |
| Filters | All · To do · To ship · Shipped · Delivered · Paid · Deposit paid · Partly refunded · Refunded · Disputed · Free · With an open request (phase 3). More filters: Product · Dates. Service orders and calls have their own screens |
| Status words | the words of 5.4, "seller" |
| None | **No orders yet** · They show here as soon as a buyer pays. · **Copy your link** |
| Columns | Date · Order · Product · Buyer (No name given) · Email · Buyer paid ({paid} of {total} for a deposit) · You get · Status |
| Under the status, one line | To ship by {date} · Due {date} · Refund failed · Refund being sent · {amount} refunded · Hold it: bank dispute |
| A card on a phone (sr) | Order {orderNumber} for {product} |
| No match | No orders like that. Try other words, or **clear filters**. |
| Can't load | We can’t show your orders right now. Nothing is lost. · **Try again** |
| Export | **Download CSV** · Use these details only for their orders. · done: {n} orders downloaded |
| All pages (D37) | Older orders · Newest. Until C8 is live: Showing your newest 1,000 orders. Search and filters look only in these. · **Download all** · then that line goes · over 50,000 in a download: That’s a lot of orders. Pick dates first. |
| Refund on its way | {amount} is being sent back |
| Role | Shop helper: amounts and Download CSV aren’t there. |

### SS-09 · One order

Title: **{product}** · Order {orderNumber}, {date} · the status word.

| Part | Words |
|---|---|
| Way back, order | ← Orders · **Copy** (the order number) |
| Buyer | {name} · {email} · **Copy** · **Write to {name}** · {country} · phases 1 and 2: All {n} of their orders · phase 3: **See everything from this buyer** · Receipt sent to {email} on {date} |
| Next, the box on top | the button of the part it points to · a call that’s over: Did they come? |
| What | What they bought · lines · Message from {buyer} · Only you and your team see it. |
| Money | Buyer paid · Tax · Shipping · Levuche’s fee · Fan’s share, {fan} · You get, before Stripe’s card fee · Tax, added by Stripe: {place}, {rate} · {amount} is being sent back · Refunded {amount} on {date}, of which tax {tax}, shipping {shipping} · Sold under Seller terms {version} · Sold by {legalName} · See it in your Stripe dashboard (owner) |
| Origin | Bought on {page}, {section} · Bought on a page you removed · Came through {fan}’s link: they earn {share}, held until {date} |
| Files | Downloaded {n} times, first on {date}, last on {date} · They haven’t downloaded it yet. · **Give them a new file** |
| What they agreed to | {policy}, version {n}, {date} · Tax: worked out by Stripe. You’re the one who owes it. · We didn’t keep the version for orders before {date}. |
| Linked | See the booking · See the service order · See the parcel (D38) |
| Shipping | keep; "1 item" becomes "1 product" |
| Receipt (phase 1, M46) | **Send the receipt again** → "Send the receipt to {email} again?" · **Send it** · Not now · toast: Sent to {email} · limit: You’ve sent it 3 times today. Try again tomorrow. |
| Email problem (`receipt.status: bounced`, C13) | The receipt didn’t arrive: {email} may be wrong. phases 1 and 2: Ask {buyer} to open their order page in the browser they paid in: it still opens there. If they can’t, refund the order and ask them to buy again with the right email. · phase 3: {Correct their email} |
| History | {date}: Paid · Receipt sent · File downloaded, {name} · Sent · Tracking changed · Marked as not sent · Refund started, {amount}, by {who} · Refunded {amount} · Paid another way, by {who} · Told {buyer} it’s late · {buyer} said they’ll wait · Request opened · Bank dispute opened · Link replaced |
| Service, before it's delivered (M58) | You can charge the other {rest} once you deliver. · in the Deliver form, a box, ticked: Charge the other {rest} now · after it: **Charge {rest}** → Charge {rest} to {buyer}’s card? They get a receipt. · Can’t make the day? Need more days? **Ask {buyer}** · refused: {buyer}’s card was refused. They can pay by {graceUntil}; we’ve told them. · not paid: {buyer} didn’t pay the rest by {graceUntil}. Your delivered files no longer open for them, and nothing more is charged. You keep the {paid} they paid. · nothing delivered: The {paid} is being sent back to {buyer}. |
| Call | **Change how to join** · Everyone booked on this call gets the new way. · none yet: Say how to join before the call. · Moved once · the move, the cancel and who came: SS-11 |
| Shipping, new | Send by {date} · I’ve checked the address · **Copy address** · **Print packing slip** (on it: Thank you) · No news for 10 days. Check the tracking, and tell {buyer} if it’s late. · 60 days after delivery: **Show the address** · no carrier news, from the day it should have come: Did it arrive? Mark it, so it’s off your list. · the last day to send, under Next: Send it today, or tell {buyer} it’ll be late. From tomorrow they can cancel. |
| Messages (phase 3) | Write to {buyer} · They get an email once, until they read it. · Read on {date} |
| Page not found, or can’t act | We can’t find that order on this site. · **All orders** · Stripe closed your account, so we can’t send refunds from here. If you can still sign in to Stripe, refund it there. Or pay {buyer} another way and say so here. · **I paid them another way** · Questions? **Write to Levuche** |
| Held by the bank | The buyer’s bank is looking into this payment, so hold it back. · **Send it anyway** → If the bank sides with {buyer}, you lose the money and the goods. Send it anyway? |
| A parcel put right (C52) | **Change the tracking** · Tell {buyer} · **It hasn’t gone yet** (24 hours) → {buyer} was told it’s on its way. We’ll show it as not sent again. · came back: **Send it again** · **Refund** |
| A ticket at the door (phase 5) | Used at {time}, by {name} |
| The bank warns | The bank warns that {buyer} may not have made this payment. Nothing has been taken. Refund it now, or leave it if you know them. · **Refund** · **Leave it** |

**Refund**

| Part | Words |
|---|---|
| Button | **Refund** |
| Title | Refund {buyer}? |
| Amount | All that’s left, {amount} · Part of it: {box} · up to {left} · or pick lines: {line, amount} |
| Reason | Why? (optional) · off: Only your team and Levuche see it. · box, off by default: Tell {buyer} why · on: {buyer} reads this in the email. |
| What happens, all, download | {amount} goes back to how they paid, and their files from this order stop opening. |
| all, call to come (M40) | {amount} goes back, and the booking is canceled. |
| all, not sent | {amount} goes back, shipping included. Don’t send the order. · after: {quantity} didn’t leave. {Add them back to your stock} (a page's stock never changes by itself, M90) |
| all, sent | {amount} goes back, shipping included. The parcel is on its way, so ask for it back first if you want it. |
| Part | {amount} goes back. They keep what they bought. |
| Part, call to come (M40) | {amount} goes back. The booking stays as it is. |
| Fees | Levuche gives back its fee on it. Stripe keeps its card fee. |
| Fan | {fan}’s share of it is taken back too. |
| Always | It can’t be undone. |
| Buttons | **Refund {amount}** · Not yet |
| Sent | {amount} is being sent back. We tell {buyer} when it has gone. · settled: Refunded {amount} on {date}. |
| Paid in parts | Refunding {n} of {total}… · one refused: {amount} went back. {rest} didn’t: {reason}. · **Try the rest again** |
| Checking | Checking with the bank whether it went through. Don’t refund again. |
| No balance | There isn’t enough in your Stripe balance for this refund. Try again after your next sale, or add money in Stripe. {Open Stripe} |
| Someone else did | {teammate} already refunded {amount}. {left} is left. |
| Bank dispute, money taken | {buyer}’s bank is looking into this payment. Don’t refund it now: they could be paid twice. {See the dispute} |
| The bank only asks (M68) | The bank is only asking. A full refund usually ends it. |
| Before a service is delivered | Part of it: here · Everything left: {Turn down and refund} |
| Refused for good | {amount} didn’t reach {buyer}: {reason}. Their files open again, because the money didn’t reach them. · **Try again** · **I paid them another way** → Say so only once {buyer} has the money. How? (optional) · **I’ve paid them** · Not yet · after: Paid another way on {date}, by {who} · **Take it back** (30 days) |
| No refund can be made at all (C53) | Stripe ended the account: the line of "Page not found, or can’t act" · too old: This payment is too old to refund. Pay {buyer} another way, then say so here. · **I paid them another way** → How much did you pay back? · {amount} (what is left) · several lines: For which? · then the same question and buttons as above |
| A yes to a request, a smaller amount for several lines | They keep what they bought. |
| Nothing left | This order is fully refunded. |
| Not allowed | Only the owner and admins can refund orders. |
| Too much | You can refund up to {left}. |
| A membership (phase 5), a box | And end it now |
| Failed | That refund didn’t go through. {Nothing went back}, and {buyer} hasn’t been told. · **Try again** |

**Correct their email** (phase 3, M60): New email · Type it again · "We ask the new address to confirm, and tell the old one. The order moves 72 hours from now, once the new address has confirmed (it has 24 hours), unless the old address says no." (the receipt bounced: "The order moves as soon as they confirm.") · **Correct it** · Not now · asked: "Waiting for {newEmail} to confirm, until {date}. {Stop it}" · confirmed: "{newEmail} said yes. The order moves on {movesAt}, unless the old address says no." · moved: "This order belongs to {newEmail} since {date}." · stopped by the old address: "The person at {oldEmailMasked} says it’s right, so nothing moved." · put back: "The person at {oldEmailMasked} took the order back on {date}." · has an account: "{buyer} has an account, so they change the email there." · too soon: "This order moved less than 30 days ago. Write to us if it’s wrong again." · only our team can: "Not while a request or a bank dispute is open, or within 14 days of a file being opened. {Write to Levuche}"
**Make a new order link** (phase 1): "The link in their emails stops opening this order. We email {buyer} a new one." · **Make a new link** · Not now · toast: New link sent to {buyer}. · limit: You’ve made 3 today. Try again tomorrow.
**It’ll be late** (phase 1, C30, M57): New day you’ll send it (at most 90 days on) · Why? (optional, {buyer} reads it) · first notice, at most 30 days later: "They can wait, or cancel and get all their money back. If they don’t answer, they wait." · later than that, or a second or third notice: "{buyer} has to say yes by {answerBy}. If they don’t, the order is canceled and they get all their money back." · **Tell {buyer}** · Not now · toast: {buyer} has been told. · waiting: "Waiting for {buyer}’s yes until {answerBy}." · "{buyer} said they’ll wait until {date}." · "Canceled on {date}: {buyer} didn’t want to wait. {amount} is being sent back." · "Canceled on {date}: {buyer} didn’t answer. {amount} is being sent back." · under 48 hours left to ask: There’s no time left to ask {buyer}. Send it now, or refund the order. · 3 times already: You’ve moved this day 3 times. Write to {buyer}, or refund the order.

### SS-10 · Service orders (was Requests)

Intro: Work buyers paid you for: what they asked, when it’s due, and where you deliver it. · toasts: Started · Delivered · File replaced · one that can’t be read: Can’t read this one. · Address stays `/selling/requests/<order>` as a redirect. All words of `requests` in `selling-copy.ts:1254-1374` stay, with "request" replaced:

| Was | Now |
|---|---|
| Your requests · Show requests · noun requests | Your service orders · Show service orders · service orders |
| No requests yet | No service orders yet · When a buyer orders a service, what they asked for shows here. |
| We can’t read your requests right now. | We can’t show your service orders right now. |
| All requests · We can’t find that request on this page. | All service orders · We can’t find that service order on this site. |
| Start this request · Keep the request | Start this order · Keep the order |
| Only the owner and admins can work on requests. | Only the owner, admins and shop helpers can work on service orders. (helpers: phase 3) Filters: All · New · In progress · Due soon · Late · Delivered · Refunded |
| We can’t find that request. Go back to all requests and open it again. | We can’t find that service order. Go back to all of them and open it again. |
| This request changed since you opened it. Look at it again. | This service order changed since you opened it. Look at it again. |
| Turn down and refund | keep, with: {amount} goes back to {buyer}, all of it. It can’t be undone. |
| delivered lead | …The buyer gets an email with a link to their order, where it all is. |
| | After delivering: Need to give money back? {Refund it from the order} (D38) |
| Charge the rest, before delivery | not drawn. Its line: You can charge the other {rest} once you deliver. (M58) |

### SS-11 · Bookings

Intro: Calls people booked. Move one, cancel it, or mark who came. BuildBase's part, words set through the SDK's `messages` (section 7):

| Was | Now |
|---|---|
| Attended · No-show | They came · They didn’t come · new, phase 3: **I missed it** → "Tell {buyer}? They pick a new time or get all their money back. If they don’t choose by {chooseBy}, we ask you to refund them." · **Tell them** · Not now |
| cancel text | Cancel {buyer}’s booking? They get all their money back, and that time is free again. We tell them by email. · **Cancel and refund** · Keep it |
| "Refund the order from your sales." | The booking is canceled, but the refund didn’t go through. {Send it from the order} |
| move, before the press (phase 1, C36, M41) | Move it to {time}? {buyer} gets an email. If the new time doesn’t suit {buyer}, they can cancel until the call starts and get all their money back. |
| overbooked | One booking took a time that was already full. Move it or cancel it. We tell the buyer by email. |
| new | Times are in your time zone, {zone}. · a call whose hours are set in another: {time} in {zone}, where you set your hours |
| new | **Change how to join** · no link, within 48 hours: Say how to join |
| tabs, chips | Upcoming · Past · Canceled · Two at this time · {n} of {total} places · **Join** · **Order** |
| calendar address | Calendars that use the old address stop updating. |
| no free times on a move | No free times. · **Change your hours** |
| new | **Write to {buyer}** · **See the order** · Where: {place or link} |
| Move, spoken name (D44) | the seen word first: "Move, {buyer}’s booking on {date}" |
| None | No bookings yet · They show here when someone books a call. · **Show your call on your site** |

### SS-12 · Emails to buyers
Keep `buyerEmails`. Status "Cancelled" becomes "Canceled". Title of the screen: Emails to buyers. Intro: Write to the buyers who said yes to your news. · from Buyers (phase 3): People I picked in Buyers. Closing or offline: "Emails go out only while your site is live." · can’t take orders: You can write to buyers again once your site can sell. New note: "Emails about their orders aren’t sent from here. Open the order to write to someone."

### SS-13 · Affiliate programs
Keep `area.affiliates`, with "your page" as above, plus: terms not agreed: the terms open here in a sheet, button **Read and agree** (owner) or "Ask {owner} to agree" (D32) · Fan: payment problem isn’t shown · **Let them join again** on Removed: "Let {fan} ask again? They can ask to join. What they lost stays lost." (D39, C35) · paused for the terms: Hasn’t agreed to the new terms yet. Their link starts again when they do. · **Invite someone** · Their email · **Send the invitation** · toast: Invitation sent. · Sales they brought: {n}, {amount} · closing: "Your site is closing, so nobody new can join. What fans earned is still paid."
Remove dialog: "New sales won’t count for them." · unpaid: "They have {amount} that isn’t paid yet. Levuche looks at it, and tells you both. It’s paid to them if the removal wasn’t fair."
Intro: Let fans earn a share of the sales they bring. You choose how much, and who may join. Levuche pays them for you, through PayPal. · how long a share is held: Refunds and bank disputes can come later than that. · who may join, a third choice: Only people you invite · a fan’s sheet: PayPal added · No PayPal address yet · −{share}, refunded · Deleted account · someone else said yes first: They’re already in.

### SS-14 · Payouts, documents, bank account

| Part | Words |
|---|---|
| On | You can sell, and payouts go to your bank account. |
| Off | You can sell, but payouts are off until Stripe has what it needs. · **Finish the details** (owner) · Ask {owner} to finish the details. (admin) |
| Can't sell | Your site can’t take orders right now. {reason of S-33} |
| Due | Stripe needs {n} more details from you by {date}. After that your site can’t take orders. · Admin: Ask {owner}. |
| Failed payout | Your bank turned down {amount} on {date}. The money is back in your balance. · **Check your bank account** · Admin: Ask {owner} to check it. |
| Intros | Payouts: Your balance, and every payout to your bank account. · Bank account: Your business details and the bank account your payouts go to. Changing it sends every owner and admin an email. · Documents: Tax forms and statements for your payments account, to download. |
| Below zero | Add money in Stripe, or wait for new sales. · **Open Stripe** (owner) |
| Closing | Your last payouts go out as usual. |
| Stripe’s part | Stripe is slow to open. · **Try again** · Something in your browser blocks Stripe. Turn it off for this address, or use your Stripe dashboard. · **Open Stripe** · Stripe closed this account. |
| When | Stripe sets when you’re paid. Your first payout usually takes longer. |
| Changed bank | Payouts go to the account ending {last4} since {date}. |
| Owner only | Only the site’s owner can see and change the bank account. Ask {owner}. · Only the site’s owner can see these documents. |
| Can't load | We can’t show your payments account right now. Nothing changed. · **Try again** |

### SS-15 · Tax, shipping, seller details
Intro of Seller details: How buyers reach you, and the details on the invoice they download. Keep the rest. Seller details, one line under each part (D40). Who sells and how to reach you: the fields and hints of SS-02 step 5, and "Changes count at once. Orders already made keep the name they were sold under." · toast: Saved. Buyers see it now. · a new email: the code lines of SS-02 step 5, and "Until you confirm it, buyers see {oldEmail}." · **Enter the code** · **Send it again** · **Keep the old one** · under the email: Replies to order emails go there. · email or name removed on a site that sells: Buyers need an email they can write to you at. · Buyers have to know who sold it. · Name buyers see (the site's name), when it holds Levuche, Stripe, PayPal, support, security or payments: "We look at names like this first. Until we’ve said yes, buyers see your old name." · turned down: "Buyers could take that name for someone else. Pick another one." What buyers see: Sold by {displayName} ({legalName}). · **Change the shown name**. Invoice: "Changes count for the next invoice right away." · Until you add them, buyers can’t download one.
Shipping: a rate’s Arrives in {from} to {to} days · Where returns go · taking off a rate a live product needs: {product} can’t be sent anywhere without it, so it stops selling. Remove the rate? · **Remove it** · Keep it.
Tax: You owe the tax on your sales, not Levuche. Not sure? Ask a tax adviser. · Each order keeps where the buyer is (for something you ship: where it went) and the tax that was added. · can’t load: with **Try again**.

### SS-16 · Inbox (phase 3)

| Part | Words |
|---|---|
| Title, intro | Inbox · What buyers ask you, with what’s due first. |
| Filters (11, `?box=`) | Waiting for you · Waiting for the buyer · With others · Bank disputes · Messages · Done |
| Search | Search your Inbox · Buyer, email, order number or product |
| New ones came in | {n} new. **Show them** |
| Row | {buyer} · Refund, Return, Cancel, Problem, Bank dispute or Message · {product} · Answer by {date} |
| Soon, late | {n} days left · Last day · Late by {n} days |
| Counter (sr) | {n} waiting for you |
| Nothing at all | **Nothing to answer.** When a buyer asks for help, a refund or a return, it shows here with the day to answer by. |
| Filter empty | Nothing here right now. |
| Can't load | We can’t show your Inbox right now. We still email you about anything new. · **Try again** |
| Editor, viewer | Only the owner, admins and shop helpers can answer buyers. |
| Form answers? | Looking for answers to a form? They’re under {Answers}. |

### SS-17 · One request (phase 3)

Title: `{asksTitle}` of 4.2. Under it: {product}, bought on {date} for {total}. Then: what they wrote, files, earlier messages, "Your refund policy: {refundSummary}", "Sold under your policy of {date}. {Read it}".

Opened by the system: {buyer}’s refund didn’t go through · You missed {buyer}’s call. Files: (alt) Picture from {buyer}, {n} of {total} · Checking this file…

| Button | Then |
|---|---|
| **Say yes and refund** | the refund dialog of SS-09, title: Say yes and refund {buyer}? |
| **Say yes to the return** · for a problem with something sent: **Ask for it back first** | Where should they send it? · Who pays for it? You / {buyer} / The label comes off the refund · damaged, wrong or not as described, no choice: You pay for this return, because it’s damaged, wrong or not what you described. · without a label: Tell {buyer} to send you what it cost, and pay them back. · Add a label (optional) · Send it by {date} · A note (optional) · **Tell {buyer}** · Not yet |
| **Say yes and cancel** | Cancel {product}? · Money back: All, {amount} · Part: {box} · None · {buyer} reads this before the booking ends. · **Cancel it** · Not yet |
| **Offer a new time** (a call: cancel, or a missed call) | Pick a new time for {buyer} · **Move it** · Not yet |
| **Send it again** (something that ships) | Check the address first. This makes a second parcel. Your stock doesn’t change by itself. · **Mark it sent** · done: We told {buyer} it’s on its way again. |
| **What came back is broken or missing** (a return that arrived) | Tell {buyer} what you found · They read this, and can write to Levuche at once. · **Turn the refund down** · Not yet |
| **Send the files again** | Pick the files, or add new ones · **Send them** · done: Sent. {buyer} gets an email. |
| **Ask {buyer} something** | The 7 days wait until they answer. · a service that needs longer: Need more days? Ask {buyer}, and say the new day. · **Send** |
| **Turn it down** | Tell {buyer} why · They read this. They can still write to Levuche. · **Send** · Not yet |

| State | Words |
|---|---|
| Faulty, in time | Your terms say: if something is missing, broken or not what you described, refund it in full when they tell you in time. They told you in time. |
| Window over | They asked after {window}. You decide. The law where they live may give them more time. |
| Refund window over | Your policy’s time to ask ended on {date}. You can still say yes. The law where they live may give them more time. |
| Refund being sent | {amount} is being sent back. We tell {buyer} when it has gone. |
| Refunded | Refunded {amount} on {date}. |
| You said yes, not done yet | You said yes on {date}. Do it by {doBy}. |
| Refund failed after yes | That refund didn’t go through: {reason}. {buyer} hasn’t been told. · **Try again** (the same yes; it can't be paid twice, M69) · **I paid them another way** |
| Someone answered | {teammate} answered this a moment ago. |
| Taken back | {buyer} took this back. There’s nothing to do. |
| Waiting | Waiting for {buyer} until {date}. The 7 days have stopped. |
| Late | {buyer} can write to Levuche now. Answer today to settle it between you. |
| With Levuche | {buyer} wrote to Levuche. You can still answer or refund. · not done in time: You said yes, and it wasn’t done, so Levuche is looking at it. |
| Levuche says: refund it | Levuche looked at it: refund {amount} by {date}. |
| Decided | Levuche looked at it: “{note}” |
| Said no | You said no on {date}. |
| `trouble: 'not_done'` | That didn’t go through: {reason}. {buyer} hasn’t been told. · **Try again** |
| Open again (asked again, or taken back by someone else and undone) | {buyer} opened this again. Answer by {deadline}. |
| Settled another way (`moved`, `redelivered`, `sent_again`, `settled`) | Settled on {date}. |
| `no_reply` | Closed on {date}: {buyer} didn’t answer in 14 days. They can open it again until {reopenUntil}. |
| `dispute_lost` | Closed on {date}: the bank gave {buyer} their money back. |
| Not found | We can’t find that request on this site. |
| A course (phase 5), beside the facts | {n} of {total} lessons opened |
| Bank, money taken | On hold: {buyer}’s bank is looking into it. Don’t refund it now. · **See the dispute** |
| The bank only asks (M68) | The bank is asking about this payment. Refund now, or explain. |
| No reason typed | Say why, so {buyer} understands. |
| Helper (M44) | You can answer, ask, and say yes to a return’s shipping. Only the owner and admins can refund or cancel. {Ask them} → Note for the team · "The buyer doesn’t see it." · **Send** · done: Sent to your team. |
| **Levuche asks** (S-19), a panel of its own on top | **Levuche asks:** “{note}” Answer by {date}. **{buyer} doesn’t see this or your answer.** · Your answer to Levuche · **Send to Levuche** · after: You answered Levuche on {date}. · the buyer's box under it keeps its own button: **Send to {buyer}** |
| Return on its way, back | Waiting for the parcel. · On its way back since {date}. · {n} of {total} sent back (when fewer came than were asked) · **It’s back with me** · It’s back. Refund {buyer} by {refundBy}. · not sent in time: {buyer} didn’t send it back by {date}, so this ended. |

### SS-18 · Buyers (phase 3)

| Part | Words |
|---|---|
| Title, intro | Buyers · Everyone who bought from your site. |
| Columns | Buyer · Email · Orders ({n} + {free} free) · Paid you · Last order · News · Open ({n} requests) |
| News | Said yes · No |
| Search, filters | Search buyers · Name or email · All · Bought · Free only · Said yes to news · Has something open · Blocked · More filters: Product |
| Only with the filter Said yes to news | **Write to these buyers** |
| Search too short | Type at least 2 letters. |
| Export | **Download CSV** → "Download your buyers list? It holds names and emails. Use it only for their orders, or for news if they said yes. We tell the site’s owner." · **Download it** · Not now · done: {n} buyers downloaded · cut: This file holds the first {n}. Pick dates to get the rest. |
| None | **No buyers yet** · They show here as soon as someone buys. |
| No match | No buyers like that. Try other words. |
| Deleted | Deleted buyer |
| Can't load | We can’t show your buyers right now. Nothing is lost. · **Try again** |

### SS-19 · One buyer (phase 3)

{name} · {email} · **Copy** · {country} · Buyer since {date} · Paid you {amount} · Refunded {amount} · **Write to {name}**. Parts: Orders (**See all**) · Requests and messages · Bookings to come · News. A deleted buyer: This buyer deleted their account. Orders stay for your books.
News: "Said yes to your news on {date}." · "Hasn’t said yes to news. Write to them only about their orders." · "Stopped your news on {date}."
**Block from buying** → "Block {buyer}? They can’t buy from your site. Orders they have stay, and you still answer for them." · **Block** · Not now · chip and toast: Blocked · **Let them buy again**. The buyer only reads "Not taking orders right now".

### SS-20 · Answer a bank dispute (phase 1)

Two ways, as M10. Levuche writes the words around them; Stripe's form has its own.

| Part | Words |
|---|---|
| Title | {buyer}’s bank took back {amount} · only asking: {buyer}’s bank is asking about {amount} |
| Line | Answer by {date}, {time}, {zone}. {n} days left. The bank decides, not Stripe or Levuche. · 1: 1 day left. · the last day: Last day: answer before {time} today, {zone}. {n} hours left. · under one: Less than an hour left. |
| Reason | `{reasonLine}` of 4.13 |
| What helps: didn't make it, doesn't recognize it | Show that it was them: the receipt, their name and email, when they opened the files. |
| didn't get it | Show that they got it: when they opened the files, the tracking, the day it was delivered, the call’s time. |
| not as described | Show what your page said, and what you wrote to each other. |
| promised a refund | Show your refund policy, and what you wrote to each other. |
| charged twice | Show that they are two orders, or that you refunded one. |
| other | Show the receipt, your policy and what they got. |
| Facts | **Facts you can copy** · What was sold · Who bought it · Order and date · Receipt sent on · Files opened on · Parcel · Call · What they asked for, what you delivered (a service) · Refunded before · Policy they agreed to · Messages · **Copy** (each; sr: Copy, {fact}) · **Copy all** · **See the order** · **Download as PDF** (phase 1, C3) |
| How | How to answer · Copy what you need from the facts |
| Way 1 | **Answer it here** (only once proven on dev) · This part is Stripe’s. What you send can’t be changed afterwards. |
| Way 2 | **Answer in Stripe** (opens in a new tab) · Sign in to your own Stripe account, open the payment, and choose to answer the dispute. · back in this tab: Sent it? It can take up to an hour to show here. · **Check again** · on a phone: **Email me this link** |
| Way 3, an admin while way 1 is off | **Send the facts to {owner}** · Only the owner can sign in to Stripe. |
| Before | You can send your answer once. After that it can’t be changed. |
| Let it go | You don’t have to answer. If you don’t, the money stays with the buyer after {date}. |
| Warning, money taken only | Don’t refund this order now. The buyer could be paid twice. |
| Not sent yet, money taken | Hold the parcel back until the bank decides. |

| State | Words |
|---|---|
| Only asking (M68) | The bank is asking a question. No money has moved. Refund it, which usually ends it, or explain the sale. · **Refund the order** |
| Can't be answered | This dispute can’t be answered. The money stays with the buyer. |
| Sent | Your answer went to the bank on {date}. It can take 2 to 3 months. We’ll email you. |
| Too late | The day to answer passed on {date}, so the money stays with the buyer. |
| Won | You won. {amount} is back in your balance. |
| Lost | The bank sided with the buyer. Its decision is final. Their files from this order no longer open. + Levuche gave back its {ownFee} fee and the {fanShare} set aside for {fan}. (each half only once it went) |
| One dispute over several orders | The bank took back {chargeAmount} for {n} orders. This is {amount} of it. |
| Facts won't load | We can’t show the facts right now. You have until {date}. · **Try again** |
| Stripe's part won't load | Stripe’s form didn’t open. Use **Answer in Stripe** instead. |
| Admin, form owner-only | Only the owner can sign in to Stripe. Send {owner} the facts and the day. |
| Not allowed | Only the owner and admins can answer a dispute. |
| List | Bank disputes · Open · Answered · Won · Lost · Date · Buyer · Product · Amount · Reason · Answer by · Status · None. When a buyer’s bank takes back a payment, it shows here with the day to answer by. |

### SS-21 · Close this site (phase 1)

In Settings, last part. A site that sold: **Close this site** · "People got something from this site, so it can be closed but not deleted. They keep what they got. All your pages come down." · above it: "Only want to stop selling? Take your products off your pages and publish. Your pages stay. {Open the editor}" · **Close this site…** A site that never sold: **Delete this site**, today's words with "page" as "site".

| Part | Words |
|---|---|
| Title | Close {siteName} |
| On top (M63) | **Only want to stop selling? Keep your pages.** Take your products off your pages and publish. Your pages and links stay, and buyers keep what they bought. · {page}: {product} (each a link) · {n} products sell by their own link only. **Take them off sale** · **Open the editor** · nothing sells: Nothing is on sale on your pages now. You don’t have to close. |
| What happens | **All your pages come down now**, the ones that sell nothing too. Visitors read that {siteName} takes no new orders. · You can undo this until {undoUntil}. · then "When it's final" · Your buyers keep their orders, invoices and files. · Fans are still paid what they earned, however little it is. · Your address stays yours: nobody else gets {siteAddress}. · You can still see your orders, send, deliver, refund and answer. · then "Your page's price" |
| When it's final | It closes for good once nothing is open, and not before {finalOn}. After that it can’t sell again without our team’s help. |
| Still open | **Still open** · the lines of S-40, each a link · apart, without a link: **Nothing for you to do** · {amount} still to reach your bank · {amount} fans are owed · {n} parcels on their way · {n} disputes with the bank · Stripe ended the account: Stripe closed your account, so pay {n} buyers another way and say so on their orders. · Nothing is open. It closes for good on {finalOn}. |
| Choice: memberships | Memberships · **End them when their paid time ends** · End them now, and refund the time that’s left: {total} |
| Choice: calls | Calls to come · **They still go ahead** · Cancel them and refund |
| Buyers | We email {n} buyers tomorrow that you’re closing. · **See the email** · Add a few words about their orders (optional) · Up to 300 characters. No adverts: this goes out as an order email. |
| Stripe, only when something was ever paid | Keep your Stripe account open until {finalOn}. Refunds and bank disputes can still come, and they need it. |
| Your page's price | Closing doesn’t refund what you paid for your site. |
| Take your buyers with you | **Download your orders** · **Download files you delivered** |
| Confirm | Type {handle} to confirm · **Close this site** · Not now |
| Wrong name | Type {handle}, exactly as shown. |
| Not the owner | Only the site’s owner can close it. |
| Didn't work | That didn’t go through. Your site is as it was. · **Try again** |
| Can't check | We can’t check what’s open right now, so you can’t close it yet. Nothing changed. · **Try again** |

"End them now": "Members lose it today, and get back what they paid for the time that’s left: {total}." We send those refunds (C2). Cancel calls: "{n} buyers get {total} back." A refund that fails stays under "Still open" until it's paid.
A payout or the balance under "Still open": the lines of SS-01 `payout_failed` and `balance_negative`. Pressed: Closing… · done: {siteName} takes no new orders. · own domain: Your domain keeps showing the closed site until its year ends on {date}.

### SS-22 · A closing or closed site

| State | Words |
|---|---|
| Closing, things open | **{siteName} is closing.** It takes no new orders. Finish these and it can close: {lines} · **Undo closing** until {undoUntil} |
| Closing, nothing open | **{siteName} is closing.** It takes no new orders. Nothing is open. It closes for good on {finalOn}. · **Undo closing** until {undoUntil} |
| After the 30 days | the same, without Undo · Want it back? Write to us at levuche.com/contact. |
| Closed by Levuche (`close_reason: 'platform'`) | **We’re closing {siteName}.** {reasonText} It takes no new orders. · {lines} · Think it’s wrong? Write to us at levuche.com/contact. · no Undo, and no day for it |
| Undo? | **Open {siteName} again?** · It sells again once you put it back online. · told: {n} buyers were told it’s closing. They get no email that it’s back. · not told: No buyer has been told yet. · calls canceled: The calls you canceled stay canceled. · **Open it again** · Keep closing · busy: Give it a minute, then try again. |
| Undone (on Home) | {siteName} is open again. Your site is offline until you put it back online. · **Put it back online** · a product that couldn't go back: {title} is a draft again. |
| Closed | **{siteName} is closed.** Your buyers keep what they paid for. You can still see your orders, refund and answer. · Keep your Stripe account open if you can. A bank dispute or refund can still come, though that’s rare now. · Closed since {date} · Want to sell here again? Write to us at levuche.com/contact. |
| Its owner is gone | The owner’s account was deleted on {date}. Admins can finish the orders. |
| Editor and other screens | This site is closing, so it can’t be changed. · **See your orders** |
| Money, while it closes | Your last payouts go out as usual. |
| Can’t check | We can’t check what’s left right now. · **Try again** |
| List of sites | Closing · Closed |

### SS-23 · Emails you get

Title: Emails you get · "Sent to {email}, for {siteName}. Each person on the team chooses their own."
Rows and choices as 1.6. Hints: New sales: "More than 30 in an hour come as one email." Payouts: "When money leaves for your bank."
Always sent: "You always get these: orders to send, bookings, service orders, requests, bank disputes, refunds and payouts that fail, closing, and changes to the Seller terms." · beside a locked row: Always on: money or a deadline depends on it. · toast: Saved · not saved: That didn’t save. · **Try again** · no email of one’s own: Add your email first. · Editor: "Only people who can see orders get these emails."

### SS-24 · Settings that touch selling

| Part | Words |
|---|---|
| Take your site offline | Visitors read that it isn’t available until you put it back. Nothing is deleted. · sold: It takes no new orders. People who bought still open their orders. You still have to send, deliver and answer. · {lines of what's open} · **Take it offline** · Stopping for good? {Close this site} |
| Put it back online | Your last published version goes live again at the same address. · **Put it back online** |
| Policies | Buyers of earlier orders keep the policy they agreed to. · under its editor: Your full name and address in it become part of what buyers keep. · removing one that’s needed: Your site sells, so it needs your {policy}. Without it buyers can’t pay. · **Remove it anyway** · Keep it |
| Change the address, own domain | Your old address keeps working for links and orders. · when a domain is added (M65): Your pages move to it. Buyers’ order pages stay on {handle}.levuche.page, so their links always work. |
| Delete, while closing isn’t switched on yet (Release 1, M94) | People got something from this site, so it can’t be deleted. Want to stop? Take your products off your pages, or write to us at levuche.com/contact. |
| Delete, and an order arrived meanwhile | Someone just bought from it, so it can’t be deleted. You can close it. · while closing isn’t switched on yet: Someone just bought from it, so it can’t be deleted. Write to us at levuche.com/contact. · can’t be checked: We can’t check that right now. · **Try again** |
| A page that sells is taken away (FL-30) | {n} products are only on this page. They leave your site when you publish. Buyers who have them keep them. · phase 5, content for members: {n} members use this page. Move it first. |
| $29 refunded | Your page’s payment went back, so the site is offline. Your orders stay. {See your orders} |

"$29" is never written on a screen; the price comes from BuildBase.

### SS-25 · Delete an account that sells

Release 1, BuildBase's own sentence, the same for every app (30-api C1): `People bought something from "{site}", so your account can't be deleted yet. Write to the team behind this app.`

With closing: BuildBase's screen, with our lines before its button, in 11's order:

| What they have | Words |
|---|---|
| A site that sold, with something a buyer waits for | You own {n} sites with orders. Finish these first, so buyers get what they paid for. · {site}: {lines of S-40} · **Close {site}** |
| Only what takes time | Nothing for you to do: {amount} still to reach your bank, {amount} fans are owed, {n} parcels on their way, {n} disputes with the bank. These don’t stop you. |
| Nothing that blocks | On {day} we close {site} for you: all its pages come down, and buyers keep what they paid for. Refunds and disputes can still come until {date}. · {names} can answer them. / Nobody can answer them, and disputes are lost. · box: I understand · phase 4: **Hand it to someone** |
| The way to reach them after | Email buyers can write to until {date} · (filled with the contact email; another one needs its code) |
| Team | {names} stay and can finish the orders. · their own paid plan: Cancel {plan} first. |
| Sites never sold | {n} sites will be deleted. |
| Set up selling on someone else's site | What {site} has on sale stays on sale, but nobody can change it until its owner agrees to the Seller terms again. |
| Earnings (M89) | {amount} is paid out before your account goes, also when it’s less than {minimum}. · no PayPal email: Give a PayPal email first. · PayPal can’t deliver it: PayPal can’t pay you the {amount} that’s ready. Check how you’re paid, or give it up. · held: {amount} is held until {date}. · Wait for it, and delete after that · Give up {amount} |
| Purchases | You lose the files you bought. {Download everything first} |
| Confirm | Type DELETE to confirm · **Delete my account** · Keep my account |
| Asked | Your account goes on {date}. Until then nothing changes, and your sites go on. · **Keep my account** |
| Something came in on the day | Your account isn’t deleted yet: {n} orders came in. It goes as soon as they’re done. |
| Can't check | We can’t check what’s open, so you can’t delete right now. · **Try again** |

DELETE is the one word to type, here and in FL-18.

### SS-26 · Hand a site over (phase 4, when first needed, M92)

| Part | Words |
|---|---|
| Title | Hand {siteName} to someone else |
| What happens | They own the site, its address, its pages and its team, and get your products as drafts. · Your Stripe account stays yours. The site takes no new orders until they set up their own payments. · Orders from before stay yours, with their money: you send, refund and answer for them until {finalOn}. · Buyers who said yes to your news didn’t say yes to theirs. · where it applies: Same business, same Stripe account |
| Fields | Someone on your team, or Someone else · Their email · And you? **Stay as an admin** · Leave the team · Type {handle} to confirm |
| Button | **Offer it to them** · Not now |
| Waiting | {email} has until {date} to say yes. · **Take the offer back** |
| Can't yet (words by `problems`: section 6.7) | First: answer the bank dispute · fix your payouts · wait for a refund to go through · it’s closing · you pay for it with your own card: they need to add theirs |
| The other person | **{owner} offers you {siteName}.** · what happens, from their side (S-70) · **Say yes** · Say no · yes?: "Become the owner of {siteName}? You answer for it from now on." · **Become the owner** · Not yet · what they take on: You sell everything from then on. · signed in with another email: This offer is for {emailMasked}. |
| Orders from before | on the order: Sold by {seller} before {date}. They answer for it. · the one who left finds them under: Your sales on {site} |
| Ended | This offer ended on {date}. Ask {owner} for a new one. |

### SS-27 · Team and the shop helper (phase 3)

| Role | Line under it |
|---|---|
| Admin | Everything, but not deleting the site or its bank account |
| Shop helper | the line below |
| Editor | Changes and publishes your pages. No orders or buyers |
| Viewer | Looks, changes nothing |

**Shop helper**: sees orders, sends them, answers buyers, and can say yes to a return’s shipping. Can’t see totals, refund, or change what’s on sale. · A helper opens the editor: Only editors and admins can change the site. Removing someone who set up selling: "{name} set up selling. What’s on sale stays on sale. Until the owner agrees to the Seller terms again, nobody can change what you sell."

### SS-28 · Dashboard for someone with no site (phase 2)

**This is where people make their sites.** Cards, as 11:

| Card | Words |
|---|---|
| 1 | Looking for something you bought? · **See your purchases** · the buyer site is off: Open the link in your receipt. |
| 2, only for a fan | Pages you share · **See your earnings** |
| 3 | Want a site of your own? · **Make a site** · no email yet: Add your email first. · **Save my page** |

### SS-29 · Staff

Staff screens may name BuildBase and Stripe. The parts, what each press asks and when it ships are 11’s.

| Part | Words |
|---|---|
| **Send a test alert** (phase 0) | It writes one made-up error, so an alert email should come. · done: Test alert sent. The email can take a few minutes. · failed: That didn’t send. **Try again** |
| Find (C39) | Site’s address · Order number (8 characters) · The receipt’s link · The buyer’s whole email · **Find** · nothing filled in: Fill in one of these. · unknown address: We don’t know that address. · none: Nothing found on {site}. |
| Before anything shows | Why are you looking? (needed) · Buyer wrote · Seller wrote · Bank dispute · Test · Other · Note · "This is written down: who, when, why." (`staff.viewed_order`, M43) · the note can’t be written: This can’t be written down right now, so nothing is shown. · **Try again** · after 30 minutes: Say again why you’re looking. |
| One order | What the buyer sees · {emailMasked} · **Show** · **Copy facts** · **Open in BuildBase** · The paid amount doesn’t match this order. Nothing was given out. · The card network warned about this payment. · Give a reason (every press asks one) |
| **Send the receipt again** | Same address, {emailMasked}. It isn’t changed. |
| **Make a new order link** | The old link stops at once. The buyer gets the new one by email. |
| **Correct the buyer’s email** (phase 3) | New email · Type it again · How do we know it’s theirs? · Skip the 72 hours (the reason is written down) · **Move it** |
| **Pause selling** | Why (the seller reads this) · What they should do (the seller reads this) · **Pause and email them** |
| **Let them sell again** | Buyers can pay on {site} again. |
| **Close for good** | Type {handle} to confirm · Calls to come: They still go ahead · Cancel them and refund |
| **Allow a new seller** (M92, when first needed) | Why? Moved country · New business · Came back after closing · What did they send us? (needed) · The seller of before keeps its orders. The owner sets up selling again. |
| **Undo the close** | Works for a close we made, and for an owner’s within 30 days. |
| Names waiting for our yes (C24) | {oldName} → {newName} · **Say yes to the name** · **Ask for another name** → A line to the seller |
| Sites that can’t close | {site} · what’s open · since {date} · last email {date} · closed by {who} |
| Sellers to look at | Paused by us · Amount doesn’t match · large sellers, built when asked for (C61, M96): {sales} sales, {gross} in 12 months · What we asked, and when · **We asked them** · **They answered** · none: Nobody to look at. |
| **Raise the checkout limit** (C38) | Checkouts an hour · Checkouts a day · Until |
| **Take the policy text away** (C45, M81) | Buyers then read that the text was removed. This can’t be undone. |
| Requests that reached us (phase 3) | {n} days waiting · {buyer} wrote · The seller said yes and did nothing · The seller has closed · Only we and the seller see this. |
| **Ask the seller** · **Ask the buyer** | The question · Answer by {date} · **Send** |
| **Decide** | The buyer is right · The seller is right · They settled it · What we tell them both (needed) · **Send** · nothing was done yet (C10 `nothing_done`): Refund it in BuildBase first, with this request’s number, or ask the seller. |
| **Hide this message** · **Show it again** | The other side reads: Hidden by Levuche. |

## 5.4 Status words

One table in code (`STATUS_WORDS.seller`, `STATUS_WORDS.person` in `selling-copy.ts`); tones, icons and the keys (`statusKey`, 2.5) are in 20-design. Every key of 20 that shows a chip has its words here, and where 20 quotes others, these win. A row’s key may depend on time or outcome: 20 names those keys, this table their words. SB-09, SB-31, SB-37 and the seller's lists have no words of their own.

| Domain, status | Seller | Person |
|---|---|---|
| every `cancelled` | Canceled | Canceled |
| order `paid`, `claimed` | Paid · Free | no word |
| order `confirming` · `part-paid` · `partly-refunded` · `refunded` | Payment confirming · Deposit paid · Partly refunded · Refunded | the same |
| order `disputed`, money taken | Disputed with their bank | Disputed with your bank |
| the bank only asks (`warning_*`, M68), by days left | The bank has a question · {n} days left · 1 day left · Last day · Too late to answer · after the answer: With the bank · Closed, no money moved | Your bank has a question · closed: no word |
| a refund not settled (`refund_sending`, M70) | Refund being sent | Refund being sent |
| a refund that failed (`refund_failed`) · paid another way (`refund_outside`) | Refund failed · Paid back another way | Refund didn’t go through · Paid back another way |
| bank dispute `needs_response`, by days left | Answer by {date} · {n} days left · 1 day left · Last day · Too late to answer | Disputed with your bank |
| bank dispute after | Sent to the bank · You won · Bank sided with the buyer | Disputed with your bank · no word · Refunded by your bank |
| rest of a deposit refused · not paid in time (`part-over`) | Rest not paid · Not paid in full | Pay the rest · Not paid in full |
| booking `attended` · `no_show` | They came · They didn’t come | Over |
| booking `requested` · `declined` · `expired` (not on Levuche today: calls are booked at once) | Asks for this time · Turned down · Not answered in time | Waiting for {seller} · {seller} said no · Not answered in time |
| service order `new` · `in-progress` · `due-soon` · `late` · `delivered` | New · In progress · Due soon · Late · Delivered | {seller} has your order · In progress · In progress · Late · Delivered |
| booking `confirmed`, to come · over | Booked · Did they come? | Booked · Over |
| booking, missed by the seller (phase 3) | You missed it | {seller} missed it |
| parcel, none yet · past its day · waiting for the buyer's yes (B-08) | To send · Late to send · Waiting for the buyer | Being prepared · Being prepared · Wait or cancel? |
| parcel `label_created` | Not sent yet | Being prepared |
| parcel `in_transit` | On its way | On its way |
| parcel `out_for_delivery` | Out for delivery | Out for delivery |
| parcel `delivered` | Delivered | Delivered |
| parcel `returned` | Came back | On its way back |
| parcel `failure` | Couldn’t be delivered | Couldn’t be delivered |
| request `resolved` with `no_reply` | Closed, no reply | Closed |
| request `open`, by days left | Answer by {date} · {n} days left · Last day · Late by {n} days | Waiting for {seller} (the same three) · You can write to Levuche |
| request `waiting_buyer` · `accepted` · `declined` · `escalated` · `on_hold` · `resolved` · `withdrawn` (M37: the field is `state`) | Waiting for the buyer · You said yes · You said no · With Levuche · On hold: bank dispute · Settled · Taken back | Waiting for you · {seller} said yes · {seller} said no · With Levuche · On hold · Settled · You took this back |
| request, Levuche asks one side | Levuche asks you (the seller is asked) · With Levuche | With Levuche · Levuche asks you (the buyer is asked) |
| request `accepted`, money didn't go · return to send | Refund failed · Waiting for the parcel | Refund didn’t go through · Send it back by {date} |
| return `approved` · `in_transit` · `delivered` · `refunded` · `rejected` | Waiting for the parcel · On its way to you · Check it and refund · Refunded · Turned down | Send it back by {date} · On its way back · {seller} has it · Refunded · {seller} said no |
| payout to the seller’s bank | Being prepared · On its way to your bank · Paid out · Came back · Canceled | |
| site | Live · Changes to publish · Not live yet · Offline · Paused by Levuche · Closing · Closed · Deleted | Closed (buyer site only) |
| product | the list in 2.2 | |
| seller’s stand | Finish setting up · Being checked · Can sell · Stripe needs something by {date} · Can’t sell until you fix it · Paused by Levuche · Payments not connected · Closing · Closed · Agree by {date} · Can’t sell until you agree · Agree to the terms (who set it up left) · Can’t sell (its owner is blocked) · Confirm this email · Name being checked | |
| fan's payee | No PayPal address yet | Add your PayPal email · Open the link we sent · Starts {date} · PayPal couldn’t pay it · Tell us where you live · Tax form needed · We can’t pay this address |
| fan in a program | Waiting for you · Active · Paused · Paused: new terms · Removed · May ask again · Said no | Waiting for {seller} · Active · Paused by {seller} · Agree to the new terms · Ended · Ended · Ended |
| invitation to a program | Invited · Joined · Said no | Join? |
| program | On · Off · Ended | Paused · Ended |
| fan’s share | Held · Ready · Paid · Taken back | the same |
| fan's payment | On its way · Paid · Came back | the same |
| handing a site over (phase 4) | who hands over: Waiting for {email} · Moving · Waiting for {name} to set up selling · Handed over · Said no · Taken back · Ran out | who gets it: Say yes or no · Moving · Finish setting up · Yours · Taken back · Ran out |
| copy of one’s data; second email (phase 4) | | Being made · Ready · Didn’t work; Open the email we sent · Main |
| phase 5: membership | Free trial · Active · Payment failed · Ends {date} · Ended | Free until {date} · no word · Payment failed · Ends {date} · Ended |
| phase 5: ticket; course | Not used yet · Used · Not used · Canceled; Not started · {n}% done · Finished | no word · Used · Over · Canceled; the same |
| unknown value | Being checked | Being checked |

"Unknown" is never shown as a word: the reader can do nothing with it. A name in a chip is cut at 24 letters (`shortName`); the whole name stands in the same row.

## 5.5 Banners over every selling screen

| Stage, reason (11 §0.1) | Words | Button |
|---|---|---|
| stopped, Stripe needs details | **Your site can’t take orders.** Stripe needs more details from you[ by {date}]. Orders you have still need sending, delivering or refunding. | Owner: **Give the details** · Admin: Ask {owner} to do it. |
| stopped, Stripe ended it | **Stripe closed your payments account.** Your site can’t take orders. You can still see and finish the ones you have. We can’t send refunds from here any more: refund in Stripe if you can still sign in there, or pay the buyer another way and say so on the order. | **Write to Levuche** |
| stopped, by Levuche | **We paused selling on your site.** {reason} Orders you have still need sending, delivering or refunding. | **Write to Levuche** |
| stopped, everywhere | **Selling is paused on Levuche right now.** It’s nothing you did. Orders you have are safe, and you can still work on them. | **Service status** |
| stopped, its owner is blocked (`owner_blocked`) | **This site can’t take orders.** Its owner can’t use Levuche any more. Finish the orders you have. | **Write to Levuche** |
| stopped, new terms not agreed (`terms`, M79) | **Your site can’t take orders until the new Seller terms are agreed.** They changed on {startsOn}. Orders you have still need sending, delivering or refunding. | Owner: **Read and agree** · Admin: Ask {owner} to agree. |
| still selling, new terms not agreed (`termsDue`) | **The Seller terms changed on {startsOn}.** What’s on sale stays on sale until {stopsOn}. After that your site can’t take orders until {owner} agrees. | Owner: **Read and agree** · Admin: Ask {owner}. |
| still selling, who set it up left (`needsHolder`) | **You can’t change what you sell yet.** {name} set up selling and has left. What’s on sale stays on sale. | Owner: **Agree again** · Admin: Ask {owner} to agree. |
| Stripe balance below zero | **Your Stripe balance is below zero.** Refunds wait until new sales or money you add cover it. | **See your payouts** |
| stopped, unknown | **Your site can’t take orders right now.** We don’t know why yet. | **Check your payments account** |
| any stage, writes paused (`WRITES_PAUSED`) | **We’re putting something right.** You can read everything here, but nothing can be saved for a few minutes. | **Try again** |
| closing | SS-22 | **See what’s left** |
| closed | SS-22 | |
| payouts off | **You can sell, but your payouts wait.** Stripe needs more details from you[ by {date}]. | Owner: **Give the details** · Admin: Ask {owner} to do it. |

## 5.6 Smaller words the screen files ask for

From 10 section 12.2: every one of them stands under its own screen in 5.0 to 5.2 now, in its final form, and 10 quotes that form. A new one goes to both files in the same change.

From 11: every sentence it quotes stands in 5.0 and 5.3 to 5.5 too, compared by script on Dec 25; what 11 marks "keep" is in today’s code. If the two ever speak differently about one moment, 5.3’s words go on the screen (M87), and 11 keeps the control, its place and its state. On SS-09, a full refund of a call **does** cancel the booking (`os/server/src/services/marketplace/bookings.service.ts:1297-1315`), so the dialog says "{amount} goes back, and the booking is canceled."

**Buttons that hold a name** ("Send to {seller}", "Continue to {seller}", "Visit {seller}", "Send the facts to {owner}") wrap onto a second line and are never cut (`Button wrap`, 20 §4.4).

---

# 6. Error codes

One function each: `buyerErrorWords(code, status, problems)` and `sellerErrorWords(…)`, in `selling-copy/errors.ts`. Rules:

1. A code in this table gives its words. An unknown code gives the status row. An unknown status gives "That didn’t go through. Nothing changed. **Try again**".
2. BuildBase's own `message` is never shown to a buyer or fan. A seller may see it in one place: under "Stripe says:" for a refused refund, never instead of our words.
3. "Nothing was charged" is said only for the codes marked ¢: the code proves it. Otherwise "We couldn’t check whether that worked. Look at your order before you try again."
4. The code goes to the log with the request id. Whole-page errors show the request id as "Code {id}, if you write to us".

## 6.1 By HTTP status

| Status | Buyer, fan | Seller |
|---|---|---|
| 400 | That didn’t come through right. Go back and try again. | the same |
| 401 | You’ve been signed out. Sign in again and you’ll come back here. | the same |
| 403 | This can’t be done from here. | Only the owner and admins can do this. |
| 404 | We can’t find that. It may be gone. | We can’t find that on this site. |
| 409 | This changed while you were looking. Here’s how it stands now. | the same |
| 413 | That’s too big. Your files can be 25 MB together. | the same |
| 422 | Fix what’s marked, then try again. | the same |
| 429 | in a form: Too many tries. Wait a few minutes, then try again. · a whole page: SB-12's words (Wait a minute, then try again. Nothing is lost.) · with `Retry-After` under 60: Try again in a few seconds. | the same |
| 500, 502 | Something went wrong. Nothing is lost. Try again. | the same |
| 503, 504, no answer | We can’t do that right now. Nothing is lost. Try again in a minute. | the same |
| 503, writes paused (`WRITES_PAUSED`) | `common.paused`; a whole page: SB-12 | the same; over every selling screen the banner of 5.5 |

## 6.2 Buying

| Code | Status | Words on SB-01 to SB-04 | Seller hears |
|---|---|---|---|
| `ITEM_NOT_FOUND` ¢ | 404 | Not on sale right now | S-38 |
| `ITEM_TYPE_NOT_SELLABLE`, `ITEM_STATE_CONFLICT` ¢ | 409 | Not on sale right now | S-38 |
| `OUT_OF_STOCK` ¢ | 409 | That one just sold out | |
| `SLOT_UNAVAILABLE`; problems `slot_required`, `slot_invalid`, `slot_too_soon`, `slot_too_far` ¢ | 409, 422 | That time isn’t free any more. Pick another. | |
| `SELLER_CANNOT_SELL`, `SELLING_UNAVAILABLE`, `LIVE_SELLING_NOT_ALLOWED`, `OWN_STORE_NOT_READY`, `GUESTS_NOT_ALLOWED`, `SELLER_WINDING_DOWN` ¢ | 409, 403, 503 | Not taking orders right now | S-33, S-61 or S-38 |
| `BUY_OWN_ITEM` ¢ | 409 | {seller} can’t sell to that email. Use another one. (this page never knows who is signed in, so nothing says "your own site") | |
| `CHECKOUT_UNAVAILABLE` ¢ (blocked, C29) | 403 | Not taking orders right now | |
| `CHECKOUT_REFUSED` ¢, by problem: | 422 | | |
| · `buyer_country_outside`, `buyer_country_unknown` | | Not sold where you are | |
| · `shipping_no_rate`, `shipping_no_common_country`, `shipping_quote_required` | | {seller} doesn’t ship to {country}. Pick another country. | |
| · `shipping_weight_missing`, `tax_not_ready` | | Not taking orders right now | S-38 |
| · `per_buyer_limit`, `per_buyer_limit_reached` | | free: SB-04, word for word as the first time (M62) · paid: You’ve already bought this, and {seller} sells one to each buyer. | |
| · path `email` | | Add an email address, like name@example.com. | |
| · anything else | | This can’t be bought right now | |
| `SHIPPING_RATE_REFUSED` ¢ | 422 | That way of shipping isn’t offered any more. Pick another. | |
| `COUPON_INVALID` ¢ | 422 | That code doesn’t work here. Check it, or go on without it. | |
| problems `coupon_not_started`, ended, used up ¢ | 422 | That code hasn’t started yet. · That code has ended. · That code is used up. | |
| `TOO_MANY_OPEN_CHECKOUTS` ¢ | 429 | You have several payments open. Finish or close them, or try again in 30 minutes. | |
| `GUEST_CHECKOUT_LIMITED` ¢ (C38) | 429 | One quick check (SB-01, with the check; over a seller’s number every start needs one, and nobody is refused) · over the visitor’s own hour after a passed check: Too many tries. A lot of payments were started from your connection. Try again after {time}. Nothing was charged. | |
| too many holds open on one call or stock (C38) ¢ | 429 | You’re holding this in another tab. Finish or close that one, or try again in 30 minutes. | |
| 429 with no code ¢ (tried once more first) | 429 | We can’t start your payment right now | |
| `CHECKOUT_NOT_RESUMABLE` ¢ | 409 | That payment page has ended. Start again: your details are still here. | |
| `IDEMPOTENCY_IN_PROGRESS` | 409 | One moment. Your payment page is opening. (goes on by itself after 2 seconds) | |
| `IDEMPOTENCY_KEY_REUSED` ¢ (can't happen when the key covers every field, C49) | 422 | Your details changed. Check them, then go on. | |
| no answer in 8 seconds ¢ | | We can’t start your payment right now | |

## 6.3 The order, for its buyer

| Code | Status | Words |
|---|---|---|
| `ORDER_NOT_FOUND` | 404 | This link doesn’t open an order (SB-05) |
| `FILE_NOT_FOUND`, `RELEASE_NOT_FOUND`, `GRANT_NOT_FOUND` | 404 | {seller} took this file off. Ask them for it. |
| `GRANT_ALREADY_REVOKED` | 409 | Your files from this order no longer open. |
| `DOWNLOAD_LIMIT_REACHED` | 403 | You’ve used every download of this file. Ask {seller} if you need it again. |
| file `scan: pending` | 409 | {name} is being checked. Look again in a few minutes. |
| `UPLOADS_UNAVAILABLE` | 503 | We can’t open files right now. Try again in a few minutes. |
| `ORDER_LINK_LIMITED` | 429 | You’ve made several new links today. Try again tomorrow. · seller: You’ve made 3 today. Try again tomorrow. |
| receipt sent 3 times today (C13) | 429 | We’ve sent it 3 times today. Look for the newest one. · seller: You’ve sent it 3 times today. Try again tomorrow. |
| `INVOICE_UNAVAILABLE` | 409 | {seller} hasn’t added their invoice details yet. Ask them for one. |
| `INVOICE_BY_EMAIL` (C27, M64) | 403 | **Email me the invoice** (it goes to {emailMasked}) |
| invoice sent 3 times today | 429 | We’ve sent it 3 times today. Look for the newest one. |
| `NOT_READY` (C60) | 409 | seller: You can charge the rest once you deliver. |
| `PART_REFUSED` ¢ | 409 | There’s nothing to pay on this order right now. Nothing was charged. |
| `BOOKING_NOT_FOUND` | 404 | This booking isn’t active any more. |
| `BOOKING_CHANGE_REFUSED` | 422 | by its reason: the lines of SB-06 and SB-07. None: This booking can’t be changed here any more. Ask {seller}. |
| `CALENDAR_NOT_FOUND`, `BOOKING_CALENDAR_MOVING` | 404, 409 | We can’t show the free times right now. Try again in a few minutes. |
| `SUBSCRIPTION_NOT_FOUND` | 404 | We can’t find that membership. |
| `SUBSCRIPTION_CHANGE_REFUSED` | 409 | Your membership changed a moment ago. Here’s how it stands now. |
| `SUBSCRIPTION_CHANGE_NOT_PAID` | 402, 409 | Your card was refused, so nothing changed. Try another card. |
| `RETURN_REFUSED` | 409, 422 | window over: The time to send this back ended on {date}. The law where you live may give you more time. You can still ask {seller}. · in one already: You already asked to send this back. · else: This can’t be sent back here. Ask {seller}. |
| `RETURN_NOT_FOUND` | 404 | We can’t find that return. |

## 6.4 Requests, messages, links (phase 3; late notices and new links phase 1)

| Code | Status | Buyer | Seller |
|---|---|---|---|
| `REQUEST_NOT_FOUND` | 404 | We can’t find that request. | We can’t find that request on this site. |
| `REQUEST_REFUSED`, by `problem`: `not_paid` | 409 | This order wasn’t paid, so there’s nothing to ask back. | |
| · `already_refunded` | 409 | You already got your money back for this order. | |
| · `bank_dispute` (money taken only, M68) | 409 | Your bank is looking into this payment, so {seller} can’t refund it now. | {buyer}’s bank is looking into it. Don’t refund it now. |
| · `free_order` | 409 | Nothing was paid. · **Ask {seller} a question** | |
| · `tip` | 409 | Tips aren’t usually refunded. Tipped by mistake? Tell {seller}. | |
| · `too_late`, `instead: 'message'` | 409 | the line of SB-05a for its window. None fits: The time to ask for this is over. The law where you live may give you more time. You can still ask {seller}. | |
| · `no_returns` | 409 | {seller} doesn’t take returns. If it’s damaged, wrong or not what the page described, choose Something’s wrong. The law where you live may give you more time. | |
| · `not_arrived` | 409 | You can send it back once it has arrived. Want to stop it? Choose I’d like to cancel. | |
| · `already_returning` | 409 | You already asked to send this back. | |
| · `limit` | 409, 429 | You’ve asked several times today. Your last request is still open. | |
| · `nothing_done` (staff's `decide`) | 409 | | staff: Refund it in BuildBase first, with this request’s number, or ask the seller. |
| `SELLER_PAYS_RETURN` (C10) | 422 | | You pay for this return, because it’s damaged, wrong or not what you described. |
| · `too_early` (escalate) | 409 | You can write to Levuche from {date}, if {seller} hasn’t answered. | |
| · else | 409 | This can’t be asked for here. Write to {seller}. | |
| `FILES_TOO_LARGE` (M39) | 422 | {name} is too big. Your files can be 25 MB together. · Add up to 5 files. | the same |
| `LATE_ANSWER_REFUSED`, by `why` (C30) | 409 | the lines of "Late, told by the seller" on SB-05 | |
| `MISSED_ANSWER_REFUSED` (C55), by `why`: `answered` · `over` · `refunded` | 409 | You already answered this. · The time to choose is over. We asked {seller} to refund you. · You already got your money back for this order. · no times left (`slots: false`): No other times are open right now. · **Get my money back** | |
| `REQUEST_STATE_CONFLICT`, by `state` | 409 | {seller} answered a moment ago. Here’s what they wrote. · Your bank is looking into it now. | {teammate} answered this a moment ago. · {buyer} took this back. |
| `THREAD_NOT_FOUND` | 404 | We can’t find that conversation. | the same |
| `MESSAGE_REFUSED`: empty, closed, file | 422 | Write something first. · This conversation is closed. Use Get help with this order. · {name} can’t be sent. Use another file. | the same; closed: This conversation is closed. |
| `INQUIRY_REFUSED` | 422 | You can write to {seller} once you’ve bought something. | |
| `BUYER_EMAIL_LOCKED`, by `problem`: `has_account` | 409 | This order belongs to an account. Change your email there. | {buyer} has an account, so they change the email there. |
| · `staff_only` (M60): a request or a real bank dispute is open, or a file was opened in the last 14 days | 409 | This order’s email can’t be changed here right now. {Write to Levuche} and we’ll help. | Not while a request or a bank dispute is open, or within 14 days of a file being opened. {Write to Levuche} |
| · `recently_changed` | 409 | This order’s email can’t be changed here. Ask {seller}. | This order moved less than 30 days ago. Write to us if it’s wrong again. |
| · `same` | 409 | That’s the email it has now. | That’s the email it has now. |
| confirm code old, used or wrong (C13) | 404, 410, 422 | This link no longer works. Ask {seller} for a new one. | |
| stop pressed after the 30 days (`why: 'too_late'`) | 200 | The time to bring it back is over. {Write to Levuche} and we’ll look. | |
| bad address, or the two differ | 422 | Type an email like name@example.com. · The two emails don’t match. | the same |
| link limit | 429 | You’ve made several new links today. Try again tomorrow. | You’ve made 3 today. Try again tomorrow. |

## 6.5 Selling

| Code | Status | Seller reads |
|---|---|---|
| `REFUND_REFUSED`: too much · refunded · disputed, money taken (never when the bank only asks) · too old | 422 | You can refund up to {left}. · This order is fully refunded. · {buyer}’s bank is looking into this payment. Don’t refund it now. · This payment is too old to refund. Pay {buyer} another way, then choose I paid them another way. (the button stands there although no refund was made, C53) |
| `REFUND_NOT_ALLOWED` | 403 | Only the owner and admins can refund orders. |
| `REFUND_FAILED`: balance · else | 502 | There isn’t enough in your Stripe balance for this refund. · Stripe refused the refund. Nothing went back. Stripe says: {message} |
| answer lost (`outcomeUnknown`) | 202 | Checking with the bank whether it went through. Don’t refund again. |
| `ORDER_STATE_CONFLICT` | 409 | Someone already refunded part of this. {left} is left. · C30, nothing open: This order isn’t waiting for anything any more. |
| `FULFILMENT_REFUSED` | 409, 422 | This order can’t be sent or delivered now. Look at it again. |
| `SELLER_NOT_FOUND` | 404 | Selling isn’t set up for this site. {Start selling} |
| `SELLER_TERMINAL` (never on closing a site: that works in every state, C2) | 409 | This site can’t sell with this Stripe account any more. You can still close it, or write to us at levuche.com/contact. |
| `SELLER_STATE_CONFLICT` | 409 | This changed while you were looking. Here’s how it stands now. · undo, by `why`: `undo_over` The time to undo ended on {date}. Write to us at levuche.com/contact. · `closed` {siteName} is closed, so this can’t undo it. Want to sell here again? Write to us at levuche.com/contact. · `not_closing` {siteName} isn’t closing. · `not_yours` Levuche started this closing. Write to us at levuche.com/contact. · `busy` Give it a minute, then try again. |
| `closeSite` (C43) `why` | | `address` Type {handle}, exactly as shown. · `not_owner` Only the site’s owner can close it. · `never_sold` Nobody has bought from this site, so you can delete it. · `already` This site is closing already. · `busy` That didn’t go through. Your site is as it was. |
| `deleteSite` (C43) `why: sold` | | People got something from this site, so it can be closed but not deleted. |
| `SELLER_HAS_ORDERS` (C1) | 409 | People got something from this site, so it can be closed but not deleted. · **Close {siteName}** |
| `SELLER_WINDING_DOWN` (C2) | 409 | This site is closing, so nothing new can go on sale. · {Undo closing} until {undoUntil} |
| `SELLER_HAS_OPEN_ITEMS` | 409 | There are still things to finish: {lines}. Close the site instead. |
| `CONFIRM_MISMATCH` (closing, handing over), wrong name | 422 | Type {handle}, exactly as shown. |
| `SELLER_EMAIL_REQUIRED` | 422 | Add an email buyers can write to. |
| a contact email’s code: `code_wrong`, `code_expired`, asked too often (C27: 3 codes a day, 5 wrong tries) | 422, 429 | That code isn’t right. Try again, or send a new one. · That code no longer works. **Send a new one** · You’ve had 3 codes today. Try again tomorrow. |
| `SELLER_DETAILS_NEEDED` (C54), by its `fields` | 422 | Add your legal or business name. · Add an address before you sell something you ship. |
| `NAME_NOT_ALLOWED` (C24): the shown name needs our yes | 422 | We look at names like this first. Until we’ve said yes, buyers see your old name. · at Start selling, no old name yet: …buyers see your site’s address. |
| `depositAfterDelivery`: `NOT_READY` (C60) | 409 | You can charge the rest once you deliver. |
| `PARCEL_CHANGE_REFUSED` (C52), by `why`: `too_late` · `scanned` · `label` · `delivered` · `not_back` · `refunded` · `disputed` | 409 | It’s more than 24 hours since you marked it sent. Tell {buyer} instead. · The carrier has it already. · This parcel has a label bought here, so its number stays. · It was delivered already. · This parcel hasn’t come back, so it can’t be sent again. · This order was refunded, so there’s nothing to send. · {buyer}’s bank is looking into this payment. Hold it back for now. |
| a tracking number or link that can’t be right (C52) | 422 | Type the tracking number, or a link that starts with https://. |
| `ORDER_STATE_CONFLICT` on **I paid them another way** or **Leave it** (C53) | 409 | There’s nothing left to settle here. Here’s how it stands now. |
| late notice refused (C30) | 409, 422 | You’ve moved this day 3 times. Write to {buyer}, or refund the order. · Pick a day within 90 days. · This was sent or refunded a moment ago. · too late to ask (less than 48 hours to `answerBy`, `no_time`): There’s no time left to ask {buyer}. Send it now, or refund the order. |
| `SELLER_COUNTRY_NOT_ALLOWED` | 422 | You can’t sell from {country} on Levuche yet. |
| `SELLER_TAX_REFUSED` | 409, 422 | Levuche sets the tax, so there’s nothing to choose. · Turn on Stripe Tax in your Stripe account first. |
| `ITEM_INVALID` | 422 | This product isn’t ready: {problems in our words}. |
| `ITEM_LISTING_LIMIT` | 409 | You have as many products of this kind as you can. Archive one to add another. |
| `ITEM_SLUG_TAKEN` | 409 | You have a product with that address already. Change its name a little. |
| `FILE_IN_USE` | 409 | People who bought this can still download that file, so it can’t be deleted. |
| `RELEASE_REFUSED`, `RELEASE_VERSION_TAKEN` | 409, 422 | This version can’t be published yet. Check its files. · That version number is taken. Use the next one. |
| `FILES_NOT_SET_UP` | 409 | Files can’t be added right now. Try again later. |
| `EXPORT_REFUSED`, `STATS_REFUSED` | 409, 422 | That’s too much for one file. Pick fewer months. · We can’t show your figures right now. |
| `BOOKING_CHANGE_REFUSED` | 422 | This booking can’t be changed any more. |
| `CALENDAR_REFUSED`, `CALENDAR_MOVE_CONFLICTS` | 422, 409 | Those hours can’t be saved. Check them. · Some bookings are at times you’re taking off. Move them first. |
| `DISPUTE_NOT_FOUND` (C3) | 404 | We can’t find that dispute on this site. |
| `CUSTOMER_NOT_FOUND` (C20) | 404 | We can’t find that buyer on this site. |
| `AGENT_NOT_ALLOWED` (an AI helper pressed, M21) | 403 | A person has to do this. Open it in Levuche and press it there: {address}. |
| `DISPUTE_EVIDENCE_REFUSED` | 409 | This dispute can’t be answered any more. · Answer this one in Stripe. |
| `BLOCKLIST_REFUSED`, `BLOCKLIST_ENTRY_NOT_FOUND` | 422, 404 | You can’t block that buyer. · They aren’t blocked. |
| `CONTACT_EMAIL_LATER` (C54), `ITEM_ACCESS_NOT_ALLOWED`, `ITEM_RESOURCE_TAKEN`, `ITEM_TYPE_*`, `CO_SELLER*`, `OWN_STORE_NOT_SUPPORTED`, setup codes | | Not reachable on Levuche's screens. The status row, and a log line |

## 6.6 Fans

| Code | Status | Words |
|---|---|---|
| `PROGRAM_NOT_FOUND` | 404 | This link isn’t open right now. Ask the person who sent it for a new one. |
| `AFFILIATE_NOT_FOUND` | 404 | You’re not in this program any more. |
| `AFFILIATE_REFUSED`: own site · code taken · code wrong · closed · removed before | 409, 422 | the lines of SB-20 · removed: You can’t join this program again. Think that’s unfair? Write to us at levuche.com/contact. |
| `AFFILIATE_INVITE_NOT_ALLOWED` (seller) | 422 | You can’t invite that person. They may be in your program already. |
| `PAYOUT_METHOD_NOT_OPEN` | 409 | {programs} can’t pay by PayPal, so this isn’t used there. |
| emails differ | 422 | The two emails don’t match. |
| `PAYOUT_DESTINATION_SHARED` | 409 | You have one PayPal email for every program. {Change it there} |
| `reauth_required` | 403 | Sign in again to change this. It keeps your money safe. |
| `resend` over 3 a day (C14) | 429 | We’ve sent it a few times. Look for the newest one. |
| old or used confirm link | 404, 410 | This link no longer works. Add your PayPal email again. |
| stop link after the 72 hours (C14) | 200 | The time to stop this is over. Write to us at levuche.com/contact. |
| `COUNTRY_NEEDED` (C56, never on saving a PayPal email) | 422 | Pick your country. · Type your legal name. |
| `problem: 'country_not_paid'` (C56) | 200 | PayPal can’t pay people in {country}, so we can’t pay you yet. Your earnings stay here. |
| the tax form’s page can’t be opened (C56) | 503 | We can’t open the tax form right now. Try again in a few minutes. |
| `AFFILIATE_REFUSED` when a seller starts a link paused for the terms (C57) | 409 | seller: {fan} hasn’t agreed to the new terms yet. Their link starts again when they do. |
| `retry` with nothing wrong · over 3 a day | 409, 429 | There’s nothing to try again. · We’ve tried it a few times today. Try again tomorrow. |
| terms not agreed (C57) | 409 | The terms changed while you were reading. Read them again, then agree. |

## 6.7 Accounts, handover, sending

| Code | Status | Words |
|---|---|---|
| `CLIENT_NOT_ALLOWED` | 403 | buyer site: Something went wrong. Nothing is lost. **Try again** (a bug of ours; one log line) · dashboard: Sign in to your dashboard to do this. **Sign in** |
| `code_wrong` | 422 | That code isn’t right. Look for the newest email. |
| `code_expired` | 422 | That code no longer works. · **Send a new code** |
| `email_unavailable` | 409 | That email has its own Levuche account, so it can’t be added here. Sign in with it to see its orders. |
| `too_many_emails` | 422 | You can have up to 5 emails. Remove one to add another. |
| `email_not_verified` | 409 | Confirm that email first, with the code we sent. |
| `not_for_this_account` | 422 | Save your account with an email first. |
| `too_late` (undo, C16) | 409 | The time to undo this is over. Write to us at levuche.com/contact. |
| `cooldown` | 429 | We just sent one. Wait a minute, then ask again. |
| `email_is_primary` | 422 | You can’t remove your main email. Make another one your main email first. |
| `last_email` | 422 | You need one email to sign in with. Add another first. |
| `owns_workspaces` · `owns_selling_workspaces` | 409 | SB-36: You own {sites} · SS-25: the row "Nothing that blocks", with its box |
| `open_selling_items` (C1), only what a buyer waits for | 409 | SS-25: You own {n} sites with orders. Finish these first, so buyers get what they paid for. {lines} |
| `buyer_open_items` (C21), by `parcels`, `upcomingBookings`, `servicesOpen`, `openRequests` | 409 | SB-36: the line of each, all at once |
| `payout_sending` | 409 | SB-36: We’re sending you a payment right now. Try again tomorrow. · held by PayPal: the line with the day |
| `export_running` · one a day | 409, 429 | SB-35: We’re already making one. · You asked for a copy today already. Look for the email. |
| export gone | 404 | That copy is gone. Ask for a new one. |
| `signed_out`, `busy` from `BuyerNews`, `StoreDoor` (C40) | | You’ve been signed out. Sign in again and you’ll come back here. · We can’t show this right now. Nothing is lost. **Try again**. `nothing_bought`: the seller's site opens, not signed in |
| `pays_for_workspaces` | 409 | SB-36: You pay for {sites} |
| `paid_grants_present` | 409 | Must be off for Levuche. If it comes: That didn’t go through. Write to us at levuche.com/contact. + an alert |
| `affiliate_balance_due`, by `nextPayout.why` | 409 | SB-36: the earnings rows, by `why` |
| `reauth_required` on a copy of the data (C21) | 403 | Sign in again to get your data. It keeps it safe. |
| `OWNERSHIP_REFUSED`, by `problems` | 409 | SS-26, "Can't yet": `dispute_open` Answer the bank dispute first. · `refund_pending` Wait for a refund to go through. · `payout_failing` Fix your payouts first. · `closing` The site is closing. · `offer_open` You already offered it to {email}. Take that back first. · `plan_paid_by_owner` You pay for it with your own card: they need to add theirs. · `not_a_person` They need a Levuche account with an email. · `needs_support` Write to us at levuche.com/contact, and we do this with you. |
| `RECIPIENT_SUPPRESSED` | 422 | seller: Emails to {email} don’t arrive. Ask them for another address. · the person: We can’t email {email}. Try another one, or write to us. |
| `SEND_LIMIT_REACHED` | 429 | seller's news: Emails can’t go out right now. Try again tomorrow. · others: never shown; the message waits, L-02 |

---

# 7. Keys and files

## 7.1 Where each text lives

| Text | File | Format |
|---|---|---|
| Emails sent by BuildBase, and Levuche's by template id | `design/brand/email/html/content/<template>.md`, built by `build.py`, put in Messaging > Templates (dev first, then promoted) | The block of section 4, `{field}` as `{{name in the template}}` (4.0's table), `[if x]` as `{{#if x}}` |
| Which template is which message | new `design/brand/email/html/content/index.json`: `{ id: "B-02", template, sender, event, phase, group, hero, off, fields: {name: {what, max, example}} }` | One row for each id in section 3 |
| Ids of templates Levuche sends | new `app/src/lib/email-templates.ts`: names only. The BuildBase ids come from the Worker setting `LEVUCHE_EMAIL_TEMPLATES`, one JSON object of name to id, for each environment | A missing name logs `email_template_missing` and sends the plain text of the same message |
| Emails with no template: A-02, B-70 | `selling-copy.ts` words, drawn by one new module `app/src/lib/email-shell.ts` (F7) | HTML and text from the same parts |
| Words on buyer screens written by Levuche | new folder `app/src/lib/selling-copy/buyer/<language>.ts`, English first, same keys in each file | Plain strings with `{field}`, no functions |
| Words on buyer screens written by ui | `ui/src/system/words/<language>.ts` | as today |
| Buyer site | `app/src/lib/selling-copy/buyer/<language>.ts`, group `site` (10 calls it `buyer-site/words.ts`: that file re-exports this group) | the same |
| Seller screens | `app/src/lib/selling-copy.ts`, split by phase of work into `selling-copy/{area,products,orders,serviceOrders,closing,disputes,inbox,buyers,notices,handover}.ts`, all exported from `selling-copy.ts` so no import changes | Functions stay until the dashboard is translated |
| Errors | `selling-copy/errors.ts` | section 6 |
| Staff | `STAFF_SELLING_WORDS` | |
| BuildBase's own parts in our screens | `app/src/components/buildbase-provider.tsx`, `ui.messages` | the "Now" column of SS-10, SS-11 |
| Hosted sign-in | the buyer client's `copy` in the console | SB-30 |
| Status words | `STATUS_WORDS.seller`, `STATUS_WORDS.person`, by the keys of 20-design 2.5 | 5.4 |
| Push notices | title = the email's title, body = its preview line, cut at 120 | same template index |

`selling-copy.ts` keeps its job: one import for every word, one test for all. The old exports stay (`BUYER_SELLING_WORDS`, `BUYER_ACCOUNT_WORDS`, `FAN_AFFILIATE_WORDS`, `PROGRAM_PAGE_WORDS`) until each screen has moved.

## 7.2 Names

- `group.part.state.slot`: `order.refunded.title`, `order.refunded.line`, `request.form.box.hint`, `purchases.empty.title`, `earnings.noPaypal.button`.
- Slots: `title`, `line`, `button`, `label`, `hint`, `error`, `toast`, `sr`. A second one: `line2`.
- A sentence is one key. Never glue two keys into one sentence. Two sentences next to each other may be two keys.
- Kinds are keys, not fields: `request.asked.refund`, `.return`, `.cancel`, `.problem`.
- Fields are the names of 4.0 and no others. A new one goes into 4.0's list and `index.json`.
- Emails in translations: `mail.<template>.<part>`.

## 7.3 How an agent adds or changes a text

1. Look for the id or key here. There: copy the words, change nothing.
2. Not here: write it by section 1 and 2, add it to this file's row in the same pull request, say so in the description.
3. Email: add or change `content/<template>.md` and `index.json`, run `build.py`, put it in dev, send all its variants to the test inbox, read HTML and text, then promote with Settings > Changes.
4. Screen: add the key in English, use it, run the tests. Never a string in a component.
5. A word a law asks for (B-01, B-08, B-12, B-45, B-80 to B-83, B-99, S-60, S-61, `common.lawMayGiveMore`, the line on under 18s, tick boxes, terms lines): the pull request names the lawyer's answer.
6. A change to a tick box's words raises its version (`NEWS_WORDING_VERSION` and its like), because the version is kept with the yes.
7. Changed what a help guide says: change `app/docs/help/*.md` in the same pull request.

## 7.4 Tests

| Test | File | Fails when |
|---|---|---|
| Banned words | `selling-copy.test.ts`, extended with 2.3 | any string in `selling-copy*` has one. Buyer and fan groups also run the shorter list |
| Banned words in emails | new `design/brand/email/html/check.py`, run in design's checks | a content file has one; B-, F- and A- files also run the buyers' list |
| Empty fields | same | rendering a template with each optional field missing, one at a time and all, leaves `{{`, "undefined", "null", two spaces, " ." or " ," , an empty list row, a button with no words or address, or a title with no line |
| Required fields | same | a field used in a template isn't in `index.json`, or a required one has no example |
| Every variant | same | a flag in `index.json` is never true in an example; two buttons show at once; no button where section 4 has one |
| One button | same | more than one button in a drawn variant |
| Text part | same | a fact, link or amount in the HTML isn't in the text |
| Length | same | subject over 60 characters with an example product of 40; preview over 100; title over 60 |
| No key leaks | same | an S-, L- or old-address template uses `orderLink`; a subject uses `code`, an address or an email |
| No bait | same, and BuildBase's tests | a typed text with `https://…`, `www.…` or an address comes out of any template but B-70 pressable, or longer than its cut (1.3 rule 10) |
| Said too soon | `selling-copy.test.ts` | a string with "refunded", "went back" is used for a refund that isn't settled (M70); each such key is on a short list with its state |
| The law's line | same | a key about a time that is over, or no returns, isn't followed by `common.lawMayGiveMore` |
| Flows quote us | a script over 12-flows and 60-tests | words in quotes there that this file doesn't have: tests read the words file, never a copy |
| Names in buttons | same as "Banned words" | a key with `{seller}`, `{buyer}` or `{owner}` used in a `Button` without `wrap` |
| Every id | same, reading section 3's list from `index.json` | an id with no template, or a template with no id |
| Every code | `errors.test.ts` | a value of `MARKETPLACE_CODE` or `MESSAGING_CODE` (copied into the test with its path) has no row and isn't on the "not reachable" list |
| Same keys | `selling-copy/buyer/words.test.ts` | a language file misses a key, has one too many, or loses a `{field}` |
| No strings in components | lint rule on `app/sites/src`, `app/buyer/src`, `SEL/`, `CMP/buyer-site`, `CMP/*-view.tsx` | a JSX text node with a letter in it |
| Once | BuildBase tests beside each notifier | a replayed event sends a second email |

---

# 8. Translation

## 8.1 What is ready

| Part | Languages today | Plan |
|---|---|---|
| ui's words on creator pages | en, de, es, fr, hi, pt (`ui/src/system/words/`) | keep. A changed English line changes in all six in one pull request |
| Levuche's own lines on creator pages | the same six (`app/src/lib/visitor-words.ts`) | keep |
| Buy, order, store sign-in, purchases, program, join | English | 8.2 |
| Buyer site | none yet | English at first, keys ready |
| Emails | English | keys and whole sentences ready; needs a template for each language in BuildBase |
| Dashboard | English | not planned |
| BuildBase's seller parts | en, ar, de, es, fr, hi, ja, zh | set to English on Levuche, so one screen has one language |

## 8.2 The fix for D23

Today the buy, order, account, program and join pages say the page's language in `<html lang>`, draw ui's words in English, and Levuche's sentences in English (`app/sites/src/render.tsx:890-1091` passes no `words`).

| Step | Phase | What |
|---|---|---|
| 1 | 0 | Pass `words={await wordsForPage(design)}` to `BuyView`, `OrderView`, `BuyerAccountView`, `ProgramView` and the new views (F19) |
| 2 | 0 | Every block of Levuche's sentences on a page that isn't English gets `lang="en"`. Seller's own words get the page's language |
| 3 | 1 | Buyer words become plain strings with fields in `selling-copy/buyer/en.ts`. `callRules`, `rules` and `rule` functions become whole sentences picked by key |
| 4 | 1 or 2, each its own pull request | de, es, fr, hi, pt. A screen turns to a language only when its whole group is there: `buyerWords(language)` answers that file or English, never a mix. Then `lang="en"` goes |
| 5 | later | Emails: `en` stays the fallback |

A legal sentence (agree lines, refund rights, tick boxes, B-12's window, B-80 to B-83, B-99) is translated by a person and read by the lawyer. Until then that sentence stays English, in its own `lang="en"`.

## 8.3 Rules for later languages

1. Whole sentences, named fields, no gluing (7.2).
2. Counts with ICU plurals: `{count, plural, one {…} other {…}}`. Buyer words that need one: found orders, more files, days left, downloads left.
3. Dates, times and money through one formatter with the reader's language, the zone and the order's currency. "8 December 2026" is the English form.
4. Whose language: a buyer's email uses the language of the page they bought on, kept with the order (`order_origins.locale`). An account's own choice wins once there is one. A seller's: English.
5. What people typed is never translated; it sits in `lang` of its own when known, and `dir="auto"`.
6. Right to left: `dir` on the root (`app/sites/src/render.tsx:205`); names, emails, numbers, prices and links in `<bdi>`; the arrow in "Text →" turns.
7. About a third longer in German and Portuguese: no fixed widths; subjects under 60 in English.
8. German stays with "du", French with "vous", Spanish with "tú", as the ui files do today. Check before writing.

---

# 9. Checks before a phase goes live

- [ ] Every id of the phase in section 3 has a template in `index.json`, dev and production, and its event is switched on.
- [ ] Each email was sent on dev in every variant and read in HTML and plain text, on a phone, in a light and a dark mail app.
- [ ] Reply to a B-01: it lands with the seller. Reply to an S-01: it lands with Levuche's support.
- [ ] Each event sent twice makes one email. Each "Not sent when" cell sends none.
- [ ] One guest and one signed-in buyer go through buy, refund (phase 1), ask, answer, refund (phase 3). The words match on the page, in the email and in the seller's screens.
- [ ] No buyer or fan text names Stripe, a review, or another buyer. No seller email holds a buyer's email.
- [ ] Order links, sign-in links and confirm links arrive untracked.
- [ ] The banned-words, empty-field, every-id and every-code tests are green.
- [ ] `/buy`, `/order`, `/access`, `/account`, `/affiliates` on a Hindi and an Arabic page: read with a screen reader once.
- [ ] Turned off: S-01 for one admin only stops theirs. B-70 stopped by one buyer stays stopped after the address changes.
- [ ] Help guides `selling.md`, `free-downloads.md`, `selling-tax.md`, and a new one for buyers, say the same.
- [ ] **Release 1 changes no terms page** (Seller terms, Buying from a creator, Affiliate terms). They come from BuildBase Docs, and the app shows a text for agreement only when its hash fits the version it knows (app/src/lib/selling/start-agree.ts:60), so one changed line without a new version stops every agreement, and with one every seller has to agree again. What they need waits for the one version of 00-master 6.1. Help and the Privacy policy do change (40-infra I1-19).
- [ ] The published pages are changed first where a screen leans on them, in the phase of that version: Buying from a creator, Fees, Privacy policy, Seller terms, Affiliate terms (PayPal only, no Wise).

**Promises these words make, to test on dev before they show:**

| Words | Must be true |
|---|---|
| Every link to an order in an email | The door at `levuche.com/order` is live and answers 302 with path and query kept, before the second receipt to a stranger (M91) |
| "Your order and files stay here" (closed site) | Files, invoice, move, cancel, pay work at `levuche.page/order` after closing (M3) |
| "however little it is" (F-15, SB-33, SS-21) | The payout run drops the least amount for a program that has ended (M99) |
| **Cancel and get a refund** with no notice from the seller (SB-05) | C30 takes `late/answer` from the day after the promised one |
| **I paid them another way** with no failed refund; "Paid them another way?" in S-08 | C53’s call on the sale is live; until then the sender leaves `canSettle` out |
| **See the facts** in S-20, S-21 | SS-20 is live; until then the sender leaves `hasFacts` out |
| "is canceled, because the order was refunded" in B-34, "Your booking stays as it is" in B-03 | A full refund cancels it, a part doesn't (M40) |
| "cancel it and get all your money back" in B-33, SB-05, SB-06 | C36 is live in that environment (M41) |
| "The order moves on {movesOn}", "bring it back until {undoUntil}" | The hourly pass moves it 72 hours after it was asked, once the new inbox has confirmed, never earlier but for a bounced receipt (M98); the stop link puts it back for 30 days (M60) |
| "Levuche’s fee you get back" | The setting returns it on every refund |
| "Levuche gives you back its fee" (S-24) | C3's setting is on |
| "Your next payment waits until {holdUntil}" | The 72-hour hold runs after every confirmed address, the first too (C14) |
| "Refunded", "went back" | `order.refund_settled` is what sends B-02, B-03, S-07 (M70) |
| "when they deliver your order, not before" (SB-01, SB-05, B-41) | C60 refuses a charge before delivery |
| "Pay it by {graceUntil}. After that …" (B-45, SB-05) | The rest ends on that day; the deposit goes back when nothing was delivered (M58) |
| "If you don’t say yes by {answerBy}, your order is canceled" (B-08) | C30's pass refunds at `answerBy`; "Mark sent" and the cancel at once: one wins |
| "What’s on sale stays on sale until {stopsOn}" (S-60, S-61) | Selling stops on that day and starts again at the press (M79); a page without a sale can be published all the time |
| "All your pages come down now" (SS-21) | 410 from the first press (M30), and the sign-in at the seller's address is on in production before (M59) |
| "Only Levuche reads your answer" (S-19, SS-17) | C10's `answer-levuche` shows nowhere on the buyer's side, in no email and in no copy of data |
| "Agree, and new sales count again at once" (F-05, SB-20) | C57 resumes every paused row in the same press |
| "We send it to {email}" for an invoice | B-24 goes only to the order's own email, whoever pressed (M64) |
| "The link works for 48 hours", "72 hours", "30 days", "24 hours", "30 minutes", "15 minutes", "10 minutes" | The code's numbers |
| "Nobody else gets {siteAddress}" (M31) | The purge guard and the reserved address |
| "Your files no longer open" after deletion | Grants end with the account: `revokeOnErasure` is on, which needs the erasure fixes alone |
| "Your files open again until your money is sent" (B-09, SB-05) | A failed refund gives back the access it had ended (C7) |
| "Banks usually show it within 5 to 10 business days" | Same as the published page |


---

# 10. Small decisions made in this file

| # | Decision | Why |
|---|---|---|
| 1 | Whole variants sit in one template behind flags; BuildBase needs `{{#if}}` and `{{#each}}` (E1) | Today an empty field leaves a gap, and glued sentences can't be translated |
| 2 | S-38 is new: Levuche tells the seller when a live product stops selling | D21. Nobody else can see it |
| 3 | S-22 and S-25 send no email | BuildBase isn't told who pressed what in Stripe |
| 4 | F-07 is one email a day for all programs | One sale each would be noise |
| 5 | The seller's emails show the buyer's name, never the email address | C6. The order has it |
| 6 | A refund by the seller never carries their reason to the buyer unless they tick it | The reason box says "only you and Levuche" today |
| 7 | No email to buyers when closing is undone | They heard nothing in the first 24 hours; after that the order page is right |
| 8 | "Being checked" for an unknown status, not "unknown" | A reader can't act on "unknown" |
| 9 | B-33 offers a full-refund cancel, live together with C36 in phase 1 (M41) | It would be a promise without code |
| 10 | The bank "can take 2 to 3 months", one wording for both sides | 07 had two |
| 11 | Free claims get no S-01, only the optional daily S-01c | C6 |
| 12 | Old and new PayPal addresses are masked in emails, except in the one that asks that address to confirm | An inbox can be read by others |
| 13 | A refund has one email to the buyer; the table is in 4.1. It goes when the money has settled (M70) | Two for one refund read as two refunds, and "refunded" before that can be untrue |
| 14 | A button in an email that changes something opens a page with one button that posts (B-08, B-22, B-35, B-56a, B-56b, B-56d, F-10, F-11a, F-11b, A-06, A-07) | Mail scanners open links |
| 15 | One heading for a wrong and a replaced order link | BuildBase answers both alike (C12) |
| 16 | "Closed" is written only when the close is final; until then "takes no new orders", "is closing" | M32 |
| 17 | A buyer's "I'll wait" sends the seller no email in phase 1; the order says it. Their cancel comes with S-07 | S-15 is phase 3, and there is nothing to do |
| 18 | S-04e has a second form for the day after the last day, and the buyer reads the same on SB-05 | Both must know that the work closed or the money went back |
| 19 | "Goes on sale when you publish", not "On sale once you publish" | The second starts with "On sale", which isn't true yet (D8) |
| 20 | B-55b lists the new links in one email, at most 100 | A hundred emails at once would look like an attack, and land in spam |
| 21 | The receipt email is a step on SS-06 | A seller should read what their buyers get before the first sale; 11 took it over |
| 22 | No email when a product stops because the terms weren't agreed: S-61 says it for the whole site | One reason, one email |
| 23 | A program that ended pays small sums too, and its email says when | M99; else the money could never be reached |
| 24 | S-40 has its own form when Levuche closes a site | "You started closing" would be untrue, and Undo would answer no |

---

# 11. Asks of 30-api

What a message or a screen here needs from 30-api.md. The eight asks of Dec 25, 09:20 UTC were taken by the writer of 30 with round 1 (rows 1 to 8, kept so old references hold). Rows 10 to 14 stand in 30-api since Dec 25, 09:55 UTC: C30, C10, C55, C60, C3 and C10 name them. Of row 9 the events stand in the contracts; only the index in 6.3 lacks the rows. Until each is live, the words stand and the part in the last column is left out.

| # | Needs | For | Contract | Until then |
|---|---|---|---|---|
| 1 | The sender's display name is "{seller} via Levuche" | every B- about an order, A-02 | C27 | |
| 2 | Words written in 30-api that differ from here give way to this file's: "Not taking orders right now" (C29) · "This order’s account was deleted" (C42) · "This is what the site said on {date}." (C45) · "That sign-in didn’t finish. Try again." (C41) | SB-01, SB-05, SB-13, SB-30 | C29, C41, C42, C45 | this file's words |
| 3 | `GET ME/deletion` names what stands in the way: `first: [{ kind, orderId, itemTitle, sellerName, at }]`, 10 of each | SB-36 | C19 | "You still have {n} orders that aren’t finished. See your purchases." |
| 4 | It also answers `disputesOpen: [{ orderId, sellerName }]`, and `user.deletion_scheduled` carries whether there is one | SB-36, A-09 | C19, C21 | the line is left out |
| 5 | `answerBy` beside `text` in staff's `note` with `tellSeller`, and in `/ask-buyer` | S-19, SS-17, B-13 | C10 | the sentence with the day is left out |
| 6 | S-32 at once when Stripe gives no date (`noDueBy`) | S-32 | C6 | only the dated ones go |
| 7 | Whether a fan still has to agree to new terms | SB-33, FL-27 | C57 | |
| 8 | 6.2's row for `return.updated`: the emails are B-25, B-27, B-23 and S-16 | | 6.2 | 6.3 counts |
| 9 | Rows in 6.3 (its index; the triggers themselves are in the contracts) for B-22, B-23, B-24, B-29, B-35b, B-45b, B-55b, B-56d, B-57b, S-39, L-08, L-09, and the settled event for B-02, B-03, S-07, S-36 | section 3 | 6.3, C6 | |
| 10 | `order.late_answered { orderId, do, promisedBy }`, inside BuildBase only | B-23 | C30 | B-23 isn't sent |
| 11 | `order_request.due` with the step `send_back`, 3 days before `sendBy` | B-29 | C10 | the panel's day alone says it |
| 12 | The two reminders: 3 days before `chooseBy`, 2 days before `graceUntil` | B-35b, B-45b | C55, C60, 7 | |
| 13 | The day, the time and the zone of a bank's cut-off, and `inquiry`, in the data of S-20 and S-21 | 4.13 | C3, C6 | |
| 14 | `mailExcerpt` on every typed text in a template | 1.3 rule 10 | C11, C27 | only `{messagePreview}`, cut, goes out |
| 15 | `shipment.sent { order, shipment, first }` once a parcel | B-06 | C52, 6.2 | the second parcel sends no email |
| 16 | `terms.orderPageUrl` = `https://levuche.com/order`, and the paths below it built on it | every link to an order | C42 | links to `levuche.page` |
| 17 | `close_reason`, `reasonText`, the number of calls canceled, in the data of S-40 | `byLevuche` | C43 | |
| 18 | An event, or the same send, when a seller settles a sale with no failed refund | B-09 "Paid another way" | C53 | SB-05 alone says it |
| 19 | `endedBy`, `reversibleUntil` in F-15’s data; no `below_minimum` for an ended program | F-15, SB-33 | C2, C15 | the second line is left out |

