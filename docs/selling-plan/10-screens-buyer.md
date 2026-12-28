# 10 Screens for buyers, fans and visitors (SB-01 to SB-52)

Draft for review, Dec 25, 2026, changed after review rounds 1 and 2. Follows 00-master.md, sections 2.1 to 2.3 (M30 to M100) included. Code read at app `03861b2`, ui 0.32.5. Nothing was run or seen in a browser.

## 0. How to read this file

**Short paths**

| Short | Means |
|---|---|
| `SW/` | `app/sites/src/` (sites Worker: levuche.page, `<handle>.levuche.page`, creators' own domains) |
| `BW/` | `app/buyer/src/` (new Worker `levuche-buyer`, M4) |
| `CMP/` | `app/src/components/` |
| `LIB/` | `app/src/lib/selling/` |
| `COPY` | `app/src/lib/selling-copy.ts` |
| `UI/` | `ui/src/` (package `@levuche/ui`; a change there is a ui release first, then a version bump in `app/package.json`) |

**Words.** 50-messages.md holds every word, screen by screen, under the same ids (its section 5). A quoted text here is a copy of it, so a reader can follow the screen; if one ever differs, 50 is right. Texts marked **(new)** are not in today's code; 12.2 lists them, and each stands in 50 under its screen. `W6.x` is the old section number of the messages work: W6.1 = 50 section 5.0 · W6.2 = SB-30 · W6.3 = SB-09 · W6.4 = SB-31, SB-32 · W6.5 = SB-05 · W6.6 = SB-05a, SB-05b · W6.7 = SB-05c · W6.8 = SB-33, SB-34 · W6.9 = SB-35, SB-40 · W6.10 = SB-36 · W6.15 = SB-11. `COPY.x.y` is a key that exists today. A message id (`B-02`) is an email. In a quoted text `{Words}` in curly brackets with a capital is a link.

**Calls.** `C8` and so on are the contracts in 30-api.md: C1 to C22 from the research, C23 to C36 new in BuildBase, C40 to C51 Levuche's (M56), C37 to C39 and C52 to C62 added after review round 1. Existing BuildBase routes are written without the host: `GET /guest/{orgId}/orders/{id}` means `/api/v1/guest/...`.

**Each screen has:** facts table, layout, parts and controls, states, edge cases, access for people with disabilities ("A11y"), never shown, tests. Rules that hold for every screen are in section 1 (creator's addresses) and section 7 (buyer site) and aren't repeated.

**Phases.** A part marked P1, P2, P3 ships in that phase. No mark means the phase of the screen. Which parts of phases 0 and 1 go first (Release 1, M94), and what every other part waits for, stands in 70-work. **"Built when asked for"** (M96) on a part means: it is written down in full and kept, but nobody builds it before a buyer or the owner asks. Until then nothing on a screen points to it: no link, no menu item, no empty place.

**Two addresses of one site** (M65). They differ only for a site with its own domain:

| Written | Means | Used for |
|---|---|---|
| `<site>` | The address people see: the creator's own domain when it has one, else `<lv>` | Pages, `/buy/*`, `/affiliates*`, a policy's address, every "Back to {seller}" |
| `<lv>` | Always `https://<handle>.levuche.page`; on dev `https://sites-dev.levuche.com/<handle>` | `/order*`, `/access*`, `/account*`: everything that opens with a key or a sign-in |

A link with a key in it never goes to a creator's own domain: whoever runs that domain could read it.

## 1. Rules for every screen on a creator's address (SB-01 to SB-13)

### 1.1 Frame

One column in the creator's look, on every width. The layout doesn't change between phone and computer; only the outer space does.

```
phone 390                       computer 1280
+--------------------------+    +------------------------------------------+
| [Open in browser bar] *  |    | [Open in browser bar] *                  |
| 16 px side, 24 px top    |    | 24 px side, 40 px top                    |
|  +--------------------+  |    |        +------------------------+        |
|  | screen, full width |  |    |        | screen, 576 px wide    |        |
|  +--------------------+  |    |        +------------------------+        |
|  footer                  |    |          footer, same width              |
+--------------------------+    +------------------------------------------+
* only in an app's own browser (SW/render.tsx:215)
```

| Part | Component | Rule |
|---|---|---|
| Page | `CreatorPage` `frame="column"` (CMP/creator-page.tsx), which draws the one `<main>` | No site menu on SB-01 to SB-09: a buyer has one job there. SB-10 and SB-13 keep the menu |
| Look | `designTheme(design)` from the live version, or the last live version when the site isn't live. With none: `LEVUCHE_PAGE_THEME` (new file `app/src/lib/levuche-page-theme.ts`, values in 20-design.md). Never `theme={undefined}` (fixes F1) | |
| Words | `words={await wordsForPage(design)}` on `BuyView`, `OrderView`, `BuyerAccountView`, `ProgramView` and the new views. Today only the page and policies get them (SW/render.tsx:687, :759). Fixes F19 and half of D23 | |
| Levuche's own sentences | English until 50-messages.md's keys are translated. Until then each block of them sits in an element with `lang="en"`, so a screen reader speaks it right. Fixes the other half of D23 | |
| Footer | `SiteFooter` (CMP/site-footer.tsx) on every screen of this section, in every state of the site that has a snapshot. With none: `LevucheFooter` (new, in `CMP/trouble-view.tsx`): **Terms · Privacy · Cookie policy · Buying from a creator · Help · Report this site** (the last one when the handle is known, to SB-14). One list, the same in 20-design 4.3 and 50 section 5.1 | "Your purchases" goes to `<lv>/account` and shows when `BUYER_ACCOUNTS` is on; "Affiliate program" when one is open and the site is live |
| Scripts | None, but for the one check of SB-01's "Many checkouts" state. Every press is a link or a plain form. So no button here copies anything: an address, key or link stands in text that one press selects (`select-all`) | |
| Bar in an app's own browser | On SB-05 after paying its words are "Open your order in your browser to keep it." **(new)**; elsewhere as today | Most visitors come from Instagram, whose browser forgets the page |

### 1.2 Headers

As today: `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow` on SB-01 to SB-09. `Referrer-Policy: same-origin` on every screen that posts a form. **One exception:** the 429 page of `/buy` on a creator's own domain has `strict-origin`, because its form posts to `<lv>` and with `same-origin` a browser would send `Origin: null` (C38); its address holds no key. Today `/order` has `no-referrer`, and a form sent from it carries `Origin: null`, which our own check refuses (SW/serve.ts:845-852); Pay the rest has an exception for it. **Change in phase 1:** `/order` gets `same-origin` too, and the exception goes. Nothing more leaves: with `same-origin` no other host gets an address, and phase 3 puts forms on this page. File answers keep `no-referrer`. The order's token never goes in the title, `og:url`, a log line, an error, or a `Location` to a host outside `levuche.page` (M65).

**Forms that end elsewhere.** A browser holds a form's redirect to the page's `form-action` (app/docs/SITES.md:1026). So: a form posted on `levuche.page` always ends on `levuche.page`, one posted on `<lv>` ends on `<lv>`; `/order` and `/buy` name Stripe's hosts as today (`buyFormAction`, SW/buy.ts:1531); `/buy` on a creator's own domain also names the `<lv>` origin (**Release 1**, together with the next change of addresses), because a free claim or a free call ends on its order page there.

### 1.3 Forms

| Rule | How |
|---|---|
| Who may post | `fromThisSite` (SW/buy.ts:552). Else SB-12 state 403 |
| Pressed twice | Each form that makes something holds a hidden `nonce` (made when drawn: C49 for buying, 16 random bytes for the others), from which the Worker makes the `Idempotency-Key` (30-api 1.5). The browser's own "send again?" gives the same result |
| Wrong fields | Answer 422 with the form as typed. **Error box on top**: new `FormErrors` (UI/molecules/form-errors.tsx, 20-design 4.3): `role="alert"`, `tabindex="-1"` and `autofocus`, so all errors are heard first and it works with scripts off. Heading "Fix {count, plural, one {1 thing} other {# things}} to go on:" **(new)**, then one link per wrong field to its id. No field has `autofocus`. The tab's title starts with "Fix this: " **(new)**. Fixes D35 |
| Each wrong field | `Field` draws a warning icon and the text in `text-site-danger`, falling back to the text color when that isn't 4.5:1 on the card (F12), tied to the field with `aria-describedby`. Every field on such a form gets `id={name}` itself; a group of radios or checkboxes has the id on its `fieldset`, with `tabindex="-1"` |
| While it's sent | Nothing changes on screen without scripts; the browser shows its own progress. The hidden `nonce` makes a second press safe |
| Typed text | Kept in the answer on every failure (422, 429, 502, 503). Never lost |
| After a press that worked | The notice of 3.3 A or the Banner of the buyer site stands first, with `tabindex="-1"` and `autofocus`, and the tab's title starts with its words, so a screen reader hears it. Not on the confirming page, which reloads |

### 1.4 Buttons, links, touch

- One solid button per screen: `SiteButton` or `SiteLinkButton` `variant="solid"`. Others `outline`; quiet ones are text links.
- Every text link that stands alone has `min-h-control inline-flex items-center` (one shared class `siteTextLink` exported from `UI/atoms/link.tsx`). Fixes F11.
- Hover changes a ring, not the color's strength (F5).
- Order of links at the foot of a screen: Your purchases, then Back.

### 1.5 Names, long text, money, dates

- Seller's name: the item's seller as BuildBase has it (`order.seller`, `read.buy.seller`), up to 100 characters, always `break-words`. A name of up to 100 letters in a chip goes through `shortName(name, 24)` (20-design 2.5), the whole name standing in the row; a button that holds a name wraps (`wrap`). Product titles up to 200, `break-words`, never cut on SB-01 and SB-05; cut at two lines with "…" in lists, with the whole name in the link's accessible name.
- Text a creator typed (title, note, policy, answer) is wrapped in `<bdi>` inside our sentences and gets the page's `lang`.
- Money: what was paid, refunded, held, earned or is owed uses `formatMoney` (20-design 4.3): always the currency's digits, "$12.00". `formatPrice` (app/src/lib/billing.ts:136) is only for a product's price tag on SB-01. Two currencies on one page: "$20.00 CAD, $9.00 USD". Money taken off has a minus sign and a word.
- Dates: new `buyerDate(iso, { style: 'sentence' | 'short', zone, locale })` in `UI/system/dates.ts` (phase 0): "8 December 2026" in a sentence, "8 Dec 2026" in a table, a list or a row (`J`, SB-09's and SB-31's rows, SB-33's lists). Not today's `policyDate` alone: it gives "December 8, 2026" in English, has no short form and reads every date in UTC (ui/src/organisms/policy.tsx:27-46); it calls the new one from now on. Times with the zone's name: "Tuesday 8 December 2026, 6:00 pm, India Standard Time". The zone is the booking's `tz`, else the visitor's `cf.timezone`, else UTC, always named. Fixes D42, F18 on these screens.

### 1.6 What someone with only the link may see (M64)

The receipt's link may be passed on, so what it shows shrinks. BuildBase leaves these out of its answer by link itself (C27); hiding them on screen alone would not be enough.

| | For 24 hours after paying | After that |
|---|---|---|
| The buyer's email | whole, so a typo can be seen | "sa•••@example.com" |
| Name | first name | first name |
| Address of a parcel | city and country | city and country |
| Invoice | **Download the invoice** | **Email me the invoice**, to the order's own email |

- One function stays on our side as a second net, new `shownEmail(email, paidAt, now)` in `LIB/order.ts`, used on every order screen. 24 hours count from the first payment (`placedAt`).
- Signed-in screens (`/account` at a seller, the buyer site) show the email whole. A signed-in buyer gets the whole invoice on the buyer site (`/open/<id>/invoice`, 7.3), never through a link's key.
- The wrong-email forms of 3.7 always show it masked, in the first day too.

### 1.7 Things every screen here must never show

The street, postcode, phone or family name of the buyer (1.6) · another buyer · the fee Levuche takes · BuildBase's name or ids · Stripe's reasons · that a buyer is blocked · that an email is known or unknown · the word "beta", "merchant", "chargeback", "vendor", "store", "shop".

### 1.8 Tests that cover all of them

| Test | File | Checks |
|---|---|---|
| "buyer screens hold together at every width" | `app/e2e/layout.spec.ts` (new block, F22) | 320, 390, 768, 1024, 1280, 1440 light; 390 and 1280 with a dark and an auto creator look; `stress` on every name |
| "buyer screens pass the accessibility check" | `app/e2e/a11y.ts` used in each spec | axe, WCAG 2.2 AA |
| "a page in Hindi gives buyer screens its words" | `SW/serve.test.ts` | ui words of buy, order, access and account are in the page's language; Levuche's sentences sit in `lang="en"` |
| "no buyer screen has a script" | `SW/serve.test.ts` | no `<script` but JSON-LD, on each address, and Turnstile's on SB-01 over the limit only |
| "the door sends on and says nothing" | `e2e/receipt.spec.ts` | `levuche.com/order` and `/order/late` answer 302 with path and query kept, `no-referrer`, no body, no key in a log line; a POST is 405; another host in the query changes nothing (M91) |
| "a token never leaves its page" | `SW/serve.test.ts` | not in title, meta, log lines; no `Location` with `token=` to a host outside `levuche.page`, for a site with its own domain too |
| "a date in the buyer’s zone reads right" | `UI/system/dates.test.ts` | an order paid at 22:30 on 8 December in New York says 8 December; both styles; `en` and `hi` |

---

## 2. Before paying

### SB-01 Buy

| | |
|---|---|
| Phase | 0 (look, language, F fixes), 1 (rest) |
| Address | `<site>/buy/<section id>`; `?ref=` an affiliate's code, `?amount=` a tip's amount, `?back=1` back from paying, `?tz&slot` a call |
| Drawn by | sites Worker: `SW/serve.ts:1588` to `SW/buy.ts` `serveBuy`, `SW/render.tsx` `buy`, `CMP/buy-view.tsx`, `UI/organisms/checkout.tsx` `BuySummary` |
| Files to change | `SW/buy.ts`, `SW/serve.ts`, `CMP/buy-view.tsx`, `COPY`, `LIB/buy.ts` (`checkoutRefusal`), `UI/organisms/checkout.tsx`, `UI/system/words/*.ts`; new `CMP/trouble-view.tsx` (SB-12) |
| Who | Anyone, no sign-in, ever |
| Needs | Site live; product on sale and pinned to the live version; `SELLING` on; kill switch open; Terms and Refund policy; for something shipped also Shipping and returns (SW/buy.ts:747-814). Site closing or closed: SB-11. Site offline or paused: SB-11 |
| Title | "{product} \| {seller}"; with wrong fields "Fix this: {product} \| {seller}" |
| Fixes | D9, D19 (with SB-01a), D20, D21 (buyer's side), D22, D23, D35, F1, F5, F12, F19 |

**Stays:** the form, its fields, the kept-form cookie, the honeypot on free claims, limits (10 presses a minute per visitor), the fresh read before paying, the affiliate code.

**Changes, in the order of the screen**

```
+------------------------------------------+
| [picture]  Lightroom presets             |
|            Sold by Maya Rao              |  1 product and seller
|            30 presets for warm light     |
|                                          |
| $12                                      |  2 price or amount box
| Any tax is added before you pay.         |  3 tax line (changed)
| 4 left                                   |  4 stock
|                                          |
| (call: time booked, Change time)         |  5 time
| (service: Pay $50 now and $150 when ...) |  6 deposit
| (Delivered within 5 days of your order.) |  7 delivery or shipping line
|                                          |
| [ Fix 1 thing to go on: Your name ]      |  8 error box, only after a press
| Your name   [____________________]       |
| Your email  [____________________]       |  9 form, fields by type
|  Your receipt and the link go here.      |
| ( ) Email me news from Maya Rao ...      | 10 news box, where on
|                                          |
| By buying, you agree to Maya Rao's       | 11 what they agree to (moved
| Terms and Refund policy.                 |    next to the button)
| Refunds: Full refund within 14 days.     |
| [        Continue to payment        ]    | 12 the one solid button
| You pay on the next page, which is ...   | 13 small line (new)
|                                          |
| Read Maya Rao's Privacy policy.          | 14 seller and Levuche lines
| Questions? Write to Maya Rao at ...      |
| Maya Rao sells this through Levuche ...  |
| <- Back to Maya Rao                      | 15
+------------------------------------------+
```

| # | Part | Component | Rule and change |
|---|---|---|---|
| 1 | Product | `ProductHead` inside `BuySummary` | Stays |
| 2 | Price | price line, or `AmountBox` for pay what you want and tips | Stays |
| 3 | Tax | `BuySummary tax="added"` | Pass it for everything paid, never for free. "Any tax is added before you pay." is true whether or not the seller collects tax, so no new data is needed. Fixes D20 |
| 4 | Stock | `left` | Stays |
| 5 | Time | `BookingTime` with **Change time** | Stays; "Step 2 of 2" above the heading for a call (SB-02) |
| 6, 7 | Deposit, delivery | `BuyDepositLine`, `deliveryLine` | Stays |
| 8 | Errors | `FormErrors` | New (1.3) |
| 9 | Fields | by type, below | Stays |
| 10 | News | unticked box, `newsConsent` | Stays: only where `BUYER_EMAILS` is on, never on a free claim |
| 11 | Agreement, refunds | the terms line and refund block, moved from above the form to right above the button | So what is agreed to is read at the press. `BuySummary` gets a prop `termsAt="button"` |
| 12 | Button | `SiteButton solid lg fullWidth` | "Continue to payment"; free: "Get it free"; free call: "Book it" **(new)** |
| 13 | Where they pay | small text **(new)** "You pay on the next page, which is secure and run by our payment partner." A buyer never reads Stripe's name (50, rule 1.1.9) | Not on a free claim |
| 14 | Lines | Privacy, `CheckoutContact`, hosted line | Stays. The seller's legal name and address do **not** stand here (M76); SB-05, the receipt and the invoice name them |
| 15 | Back | `BackLink` | Stays |

**Fields by type**

| Type | Fields, in order | Checks |
|---|---|---|
| Download, fixed price | name, email | name not empty, up to 200; email shape, up to 254 |
| Pay what you want | amount (above), name, email | between least and most, in the currency's steps |
| Tip | amount, name, email, message (optional, 300) | same; message "Only {seller} sees it, never anyone visiting the site." |
| Service | package (radio), name, email, up to 5 questions. With a deposit the line reads "Pay {now} now and {later} when it’s ready." and under it "{seller} charges the {later} to the same card when they deliver, not before." **(new)** (M58) | package still free; each needed answer given; links start with `https://` |
| Shipped | options (radio groups), how many, name, email, country with **Update** | combination sold, stock, country shipped to |
| Call | the time (hidden `slot`), places for a group, name, email; above the button "Under 18? A parent or guardian has to book this for you." **(new)**, kept with the order as part of `buyer_terms_version` | time still free, room for all |

**Controls**

| Control | Calls | Goes to | Failure |
|---|---|---|---|
| Continue to payment | `POST /buy/<id>`, then `POST /server/commerce/guest/items/{id}/checkout` with an `Idempotency-Key` made from the `nonce` and every field of the form as sent (C49, P1): change a name, an answer or a tick and it's a new checkout with the new words | 303 to Stripe's page (hosts in `CHECKOUT_HOSTS`) | the states below, form kept |
| Update | the same form, `refresh=1` | the form drawn again | as above |
| Change time | link | SB-02 | |
| Terms, Refund policy, Privacy policy, Shipping and returns policy | link | SB-13 or the link the creator pasted, in the same tab | |
| {seller's email} | `mailto:` | mail app | |
| Try again (busy) | link to the same address, form kept | here | |
| Back to {seller} | link, keeps `ref` | the creator's home | |

After paying, Stripe sends the buyer to SB-05 at `<lv>/order`, never at the creator's own domain (M65, **Release 1**; today `successUrl` is made from the address asked, SW/buy.ts:1180, and so is the address after a free claim, :1312). A site without a domain of its own is on `<lv>` already. Stripe's back link comes to `<site>/buy/<id>?back=1` with the form as it was.

**States**

| State | Status | Words | What shows under it |
|---|---|---|---|
| Open | 200 | | the form |
| Wrong fields | 422 | the error box and each field's own words (ui `buySummary`, `buyDetails`) | the form; the error box is focused (1.3) |
| Sold out | 200, 409 | "Sold out" · "{seller} hasn’t added more yet." | Back |
| Not on sale | 200, 409 | "Not on sale right now." | Back |
| Not taking orders | 200, 409 | "Not taking orders right now." | Back. The same words for a missing policy, no shipping rate, seller stopped, kill switch, or a blocked buyer. Also, on a phase 1 site whose owner hasn't agreed to new Seller terms 30 days after they start (M79). **P1:** the first time a live product answers this because of a policy, rate or seller, the Worker writes one row that makes SS-01's "To do" item (D21). The buyer never learns why |
| Not sold here | 200, 409 | "Not sold where you are." | Back |
| Own team | 409 | under Email, whoever is or isn't signed in, since this page never knows: "{seller} can’t sell to that email. Use another one." **(new)** | the form. Set here: neutral words, because the check is by the email typed and anyone can type a team member's. Paid only (M19) |
| No free times | 200 | "No free times right now. Check back soon." | Back |
| Time taken | 409 | "That time isn’t free any more. Pick another." | SB-02 |
| One size sold out | 409 | "That one just sold out" · "Nothing was charged. Pick another, or check back later." | the form |
| Price changed | 409 | "The price changed" · "It’s {price} now. Check it, then go on." | the form |
| Too many tries | 429 | "Too many tries. Wait a few minutes, then try again." | form kept, **Try again** |
| Several payments open (`TOO_MANY_OPEN_CHECKOUTS`, C38) | 429 | "You have several payments open" · "Finish or close them, or try again in 30 minutes." Also when this visitor already holds 2 unpaid orders at this seller, or a call on that day. Counted by email and visitor together | form kept, **Try again** |
| More than one visitor may hold (C38) | 409 | "Only {n} left." with what this visitor may still take, at least 1 | the form |
| BuildBase slow or down | 502, 503 | "We can’t start your payment right now" **(new)** · "Nothing was charged, and your details are still here. Try again in a minute." **(new)** | form kept, **Try again**. Fixes D22: "Lots of people are buying" is no longer used for a failure. A second press of the same form gives the same checkout (C49) |
| Many checkouts at this seller, or from here (C38: a seller's 300 an hour or 2,000 a day; a visitor's 10 a minute, 60 an hour, 200 a day) | 429 | "One quick check" **(new)** · "A lot of people are paying here right now. Your details are kept." **(new)** · "Wait 60 seconds, then try again." **(new)**, always shown under the check, with scripts too | `CMP/order/too-many.tsx`: Cloudflare's check in its own frame, and **Continue to payment** sends the kept form again once our Worker has asked Cloudflare (`humanChecked: true`). Over the **seller's** number nobody is refused: each start there needs a passed check, and a passed start no longer counts towards the seller's number, so the page never comes back in a circle. It is the only page here with a script, and its policy alone allows `https://challenges.cloudflare.com` (40-infra 6.3). Scripts off: the same line and **Try again** |
| The same on a creator's own domain | 429 | the same words, but no check: Cloudflare draws it only on names we listed | The form holds the kept fields and posts to `<lv>/buy/<block>/check`, which the page's `form-action` allows already. This page alone has `Referrer-Policy: strict-origin` (1.2). That path takes only an `Origin` that is this site's own live domain, `null` never, creates nothing, and draws the page above with the check. The next press stays on `<lv>` and goes to Stripe. `<lv>/buy/*/check` is never sent on to the own domain. Button: **Continue** |
| This visitor is over their own number after a passed check (20 more an hour are let through, C38) | 429 | "Too many tries" · "A lot of payments were started from your connection. Try again after {time}. Nothing was charged." **(new)** | form kept, **Try again**. The only flat no here |
| Refused 400, 403, 405 | | SB-12 | SB-12 |
| No such section | 404 | SB-12 "no such page" | |
| Site closing or closed | 410 | SB-11 (M30) | |
| Offline (buyer's connection) | | the browser's own page; the form is filled again from the kept-form cookie on reload | |
| Scripts off | | everything works; it's the only way it works | |

**Edge cases**

- Same form in two tabs, both paid: two orders, both real. We don't warn that an email "already bought this": that would tell a stranger what an email bought. Set here. No line about an earlier purchase in the same browser either: we keep no such cookie, and people do buy twice.
- Buyer pays, then closes the browser: B-01 has the link.
- A very long price such as "₹1,25,00,000" wraps under the product, never beside it.
- A fan's code that's wrong or paused: the sale goes on without it.
- The visitor is signed in at `/account`: name and email are **not** filled in. Set here: shared phones.
- A visitor in Australia: prices there have to show one total with GST when it's known. A seller who collects GST there shows the price with tax for these visitors, or doesn't sell the product there.
- Country on a VPN: refused later by BuildBase; B-05 and SB-05's "not sold where the buyer is".

**A11y:** `h1` is the product. Radio groups are `fieldset` with `legend`. The amount box names its currency. The error box is read out at once and leads to each field. `autocomplete` is `name`, `email`, `transaction-amount`. Prices use `tabular-nums`, not color, to stand out.

**Never shown:** why selling stopped; that the buyer is blocked; the number of other people looking; any product of another seller; an advert.

**Tests:** `e2e/buy.spec.ts`: "the tax line shows on everything paid and never on a free claim" · "wrong fields come back with a list on top, the list focused, scripts off" · "a press while BuildBase is down says nothing was charged and keeps the form" · "after a failed press a corrected name, a changed answer or a new tick starts a new checkout with the new words" · "on a creator’s own domain, paying and a free call both end on the levuche.page order page, in Chromium" · "pressing twice gives one checkout" · "a team member can’t pay on their own site, and can claim a free download" · "over the seller’s number a buyer passes one check and pays, on the site’s address and on a creator’s own domain" · "five addresses starting checkouts all day don’t stop a sixth from paying". `SW/serve.test.ts`: "a live product with no policy leaves one notice for the seller". Existing buy, tips, services and shipped specs stay green.

#### SB-01a The Buy button on the page itself (phase 1, small)

Sections that sell are drawn with the page (`CMP/page-blocks.tsx:380-640`) and kept with its version, so "sold out" shows only after pressing (D19). Change: the hourly stock job (30-api.md) writes `sold_out` per section; when it changes, the page's kept copy is dropped and the card shows ui's `sell.soldOut` ("Sold out") in place of the button, still linking to SB-01. Up to an hour late is accepted. No live count on the card.

### SB-02 Pick a time

| | |
|---|---|
| Phase | 1 |
| Address | `<site>/buy/<section id>` of a call, before a time is picked; `?tz&from&day` |
| Files | `CMP/buy-view.tsx` `PickTime`, `UI/organisms/buy-times.tsx`, `SW/buy.ts` `callPages` |
| Who | anyone; same needs as SB-01 |
| Title | "{product} \| {seller}" |

**Stays**, all of it. **Changes:** (1) "Step 1 of 2" **(new)** in small text above the heading, "Step 2 of 2" on SB-01 for a call; (2) same order of parts as SB-01: picture, name, seller, summary, price; today the picture is missing here; (3) `aria-current="date"` on the open day.

Order of parts: step, product, price and length, "That time isn’t free any more…" when taken (`role="status"`), days with free times as links, times of the open day in the buyer's zone with the seller's beside it, Earlier dates, Later dates, time zone box with **Show times**, rule for canceling and moving, "Under 18? A parent or guardian has to book this for you.", Back.

| Control | Goes to |
|---|---|
| Day | `?tz&from&day` |
| Time | `?tz&slot`: SB-01 with the time |
| Earlier dates, Later dates | `?tz&from` (62 days ahead at most) |
| Show times | `GET` form with `tz`, keeps `from` and `ref` |
| Back to {seller} | home |

| State | Words |
|---|---|
| Free times | |
| None in these days | "No free times on these dates." with Later dates |
| None at all | "No free times right now. Check back soon." and Back |
| Taken meanwhile | "That time isn’t free any more. Pick another." |
| Can't read times | SB-01's 503 words, with "times": "We can’t show the free times right now. Try again in a minute." **(new)** |
| Unknown zone in the address | the visitor's own zone |

**Edge cases:** a day when clocks change shows each time once with its offset; a time in the past is never drawn; seller's and buyer's zone the same: one line only. **Never shown:** who booked other times, how many are booked.
**Tests:** `e2e/calls-buy.spec.ts`: "picking a time says step 1 of 2, then step 2 of 2" · existing "a visitor picks a time in their zone and pays for it", "a free call books with no payment; with no hours left the page says so". `SW/calls.test.ts`: "a clock-change day shows no time twice".

### SB-03 Get a free download

| | |
|---|---|
| Phase | 1 |
| Address | `<site>/buy/<section id>` of a Free download |
| Files | as SB-01, `mode="claim"` |
| Who | anyone, also in India, Brazil and Mexico. Not in the EU, the UK, the Isle of Man or Monaco until phase 6, and never in Cuba, Iran and North Korea: today's code, unchanged (M61, app/src/lib/selling/buyer-countries.ts:70-113). The site's own team may (M19) |
| Title | as SB-01 |

Same screen as SB-01 without price box, tax, refund, news and Stripe lines. Heading, summary, "Free", name, email ("We’ll send it here."), "By getting it, you agree to {seller}’s Terms.", **Get it free**, contact, hosted line, Back.

After the press: 303 to SB-04. A free **call** goes to its order page at once (SW/buy.ts:1300-1312), as today.

| State | Status | Words | Way on |
|---|---|---|---|
| Claimed for the first time | 303 | SB-04 | |
| Claimed before with this email, or pressed again too soon | 303 | SB-04, word for word, with the same status and headers as a first claim (M62). The receipt goes again when C13's limit allows; when it doesn't, nothing tells | **Send it again** on SB-04. Fixes D10 |
| Others | | as SB-01 | |

So a stranger who types someone's email learns nothing. **Tests:** `SW/claim.test.ts`: "a new and a known email get the same status, words and headers" · "send it again never says whether the email has a claim"; `e2e/free-claims.spec.ts`: "a second claim lands on check your email and the receipt comes again".

### SB-04 Check your email

| | |
|---|---|
| Phase | 1 |
| Address | `<site>/buy/<section id>?claimed=1` |
| Files | `SW/buy.ts:733`, `CMP/buy-view.tsx:149`, `UI/organisms/checkout.tsx` `OrderSummary state="check-email"`; new `SW/claim-cookie.ts` |
| Who | anyone; it proves nothing. The email shows only in the browser that asked |
| Title | "Check your email \| {seller}" **(new title)** |

The press on SB-03 sets a cookie `__Host-levuche_claim` (sealed with `BUYER_ACCESS_SECRET`, 30 minutes, Secure, HttpOnly, SameSite=Lax; made by the same function as the sign-in cookie, `setAccessCookie` in `LIB/buyer-access.ts`, which on the dev host keeps it to the site's path): section id, email, seller id, how often it was sent and when it was last pressed. No order id and no token in it. With no secret set (production before step I1-07a) there is no cookie, and **Send it again** isn't drawn.

```
| Check your email                              |
| [envelope] We sent the link to Budget planner |
|            to sam@exmaple.com. It can take a  |
|            minute.                            |
| Nothing yet? Look in your spam folder.        |
| [ Send it again ]        (outline)            |
| That's not my email                           |
| <- Back to Maya Rao                           |
```

| Control | Calls | Success | Failure |
|---|---|---|---|
| Send it again | `POST /buy/<id>/resend` (new path, same-site, needs the cookie), then `SRV/buyers/resend-receipts { email, sellerId, withinHours: 24 }` (C13, phase 1, M46), which answers 202 whether or not there's an order | this screen with "We sent it again to {email}. It can take a few minutes." **(new)**, `role="status"` | "We couldn’t send it. Try again in a few minutes." **(new)**, only when BuildBase didn't answer |
| That’s not my email | link to SB-03 | the form, name kept, email empty: "Type the right email, and we’ll send it there." | |
| Back to {seller} | home | | |

Limits: once a minute, 3 a day per order (BuildBase counts and stays silent about it). The Worker keeps the time of the last press in the cookie: under a minute later it calls nothing, counts nothing and says "We just sent it. Give it a minute, then try again." **(new)**. It counts the other presses: after the third, "We’ve sent it 3 times. Look for the newest one, or try another email." **(new)** and no button.

| State | Shows |
|---|---|
| With the cookie | as drawn |
| Without it (another device, old) | "We sent you a link. It can take a minute." and "Nothing yet? Look in your spam folder.", with **That’s not my email** to SB-03 |
| Bot (honeypot filled) | the version without a cookie |
| The email bounced | not known here; the same screen |
| Levuche's mail is in trouble (switch `EMAIL_TROUBLE`, 12 FL-29) | under the line: "It may take longer than usual today." **(new)** |

**Never shown:** the order, its token, whether an email was really delivered.
**Tests:** `e2e/free-claims.spec.ts`: "check your email shows the address typed, and sends it again" · "a wrong address gets a second try". `SW/claim.test.ts`: "another browser never sees the address" · "resend stops after three a day" · "three quick presses send one email and say so".

---

## 3. SB-05 The order page

The one page for one order (M2). Everything a buyer can do about an order is here. It's drawn once, by the sites Worker, for every type, state and kind of site.

| | |
|---|---|
| Phase | 1; parts marked P3, P5 later |
| Address | `levuche.page/order?order&token` and `<lv>/order?order=<id>&token=<token>`. **Never a creator's own domain** (M65). The link printed in emails is the door, `https://levuche.com/order?order&token` (M91, 3.1), which sends on to the first of these |
| Drawn by | sites Worker: `SW/serve.ts:1186` (levuche.page), `:1404` (site), `SW/order.ts`, `SW/render.tsx` `order`, `CMP/order-view.tsx`, `UI/organisms/checkout.tsx` `OrderSummary` |
| Files to change | those, plus `LIB/order.ts` (fields below), `CMP/seller-contact-lines.tsx`, `COPY` `order`, `UI/molecules/order-details.tsx`, `UI/system/words/*.ts` |
| New files | `CMP/order/paid-panel.tsx`, `CMP/order/help-panel.tsx` (they map the order to props and draw no markup of their own), `SW/order-policy.ts`; `SW/order-paths.ts` (C42); P3: `SW/order-help.ts`, `SW/order-messages.ts`, `UI/organisms/order-help.tsx`; ui part `OrderPaid` in `UI/molecules/order-paid.tsx` |
| Who | whoever holds the link. No sign-in. The order must belong to the site's seller; else "not found" |
| Otherwise | wrong link: "not found" state, 404 |
| Title | "{product} \| {seller}"; without a site "{product} \| Levuche"; not found "Your order \| ..." |
| Fixes | D1, D2 (P3; the mail link until then), D9, D11, D16, D24, D25, D26, D35, D42, D43, F1, F5, F11, F12, F18, F19, F27 |

### 3.1 Which address answers

The order page stands on `levuche.page` or `<lv>`, always in the site's look when it can be found. The link in every email is the door below.

**The order door** (M91, phase 0). `https://levuche.com/order` and everything under `/order/` that an email links to (`/order/late`, `/order/email`, `/order/missed`, `/order/undo-withdraw`, `/order/help`, `/order/messages`): `GET` and `HEAD` answer 302 to the same path and query on the host that draws order pages today, `levuche.page`. No page, no script, no cookie, no log line with the query, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`. Only those paths, only that one target from a setting, never an address taken from the query. Any other method: 405. Strangers publish pages on `levuche.page`, so a browser may one day call the whole domain dangerous; then the door's target changes and every receipt goes on working. Links sent before it, to `levuche.page` or `<lv>`, stay valid. `gift` and `token` of a gift's link pass too; until Levuche sells gifts such a link shows "Open the newest email about your order". Inside the order page nothing changes: its own links and forms stay on the host that drew it. How it's built: 40-infra.

| Site is | `levuche.page/order` | `<lv>/order` | The creator's own domain, `/order*` |
|---|---|---|---|
| Live, no own domain | GET: 303 to `<lv>/order` with the link. With `done=` or `sent=` in the address: **drawn here**, with "Open your order" **(new)** to `<lv>/order` at the foot | draws it | |
| Live, own domain | **draws it itself** in the site's look | **draws it**. Change: the 301 to the own domain (SW/serve.ts:1350) skips `/order*`, `/access*`, `/account*` | GET: 302 to `levuche.page/order` with the same path and query, for old links. A POST: SB-12 403 with **Open it** to that address, because `form-action` would stop a redirect |
| Offline, paused, unpublished | draws it itself, in the site's last look | draws it, as today | as the row above, while the domain points here |
| Closing, closed | draws it itself, last look | draws it (nobody else ever gets the address, M31) | same |
| Deleted, row still there | draws it itself, last look | draws it. **Change:** `SW/serve.ts:1415` no longer answers "removed" for `order*` paths | same |
| The site has a new seller (handed over in P4, or one of the other reasons of M92), order of the old seller | draws it here, in `LEVUCHE_PAGE_THEME`, with the old seller's name | 303 to `levuche.page/order` | same |
| Gone, or never found | draws it in `LEVUCHE_PAGE_THEME` | | |

Finding the site: `order_origins` by order id first, then today's search by item (SW/order.ts:806), now without `s.status != 'deleted'`. The site row gives look, page name, contact and custom work.

**M3, every action on the neutral page.** `SW/serve.ts:1190` today handles only the exact path `/order` there; every other path goes to the intro page. New: a list `ORDER_PATHS` in `SW/order-paths.ts` (C42 holds the same table) handled the same way on `levuche.page` and on `<lv>`. A POST ends on the host it was sent to: no POST on `levuche.page` ends on another host, except Stripe's on `/order/pay`.

| Path | Method | Does | New |
|---|---|---|---|
| `/order` | GET | this page | |
| `/order/file` | GET | 303 to a five-minute file link (`…/orders/{id}/...downloads`). A `HEAD`, a prefetch or `Early-Data: 1` gets an empty answer and uses up no download; the same file of the same order within 10 minutes counts once | on levuche.page |
| `/order/invoice` | GET | the PDF, for 24 hours after paying. Later: 303 to `/order` with `&done=invoice-late` | on levuche.page |
| `/order/invoice-email` | POST | sends the whole invoice to the order's own email (B-24), 3 a day (C27): 303 with `&done=invoice` | new, P1 |
| `/order/work` | GET | the finished file from R2 | on levuche.page |
| `/order/pay` | POST | the rest of a deposit, 303 to Stripe; Stripe comes back to the host it left | on levuche.page |
| `/order/move`, `/order/cancel` | GET, POST | SB-07, SB-06 | on levuche.page |
| `/order/policy` | GET | SB-13b, a policy as it was | new, P1 |
| `/order/receipt` | POST | sends the receipt again to the order's own email, 3 a day (C13, M46): 303 here with `&done=receipt` | new, P1 |
| `/order/late` | GET draws the question, POST `do=wait\|cancel`, `promised` | the buyer's answer to B-08 (C30): 303 here with `&done=late` | new, **P1** (M57) |
| `/order/new-link` | POST | 3.7 | new, **P1** |
| `/order/help` | GET, POST | SB-05a | P3 |
| `/order/request` | GET, POST `do=reply\|withdraw\|escalate\|reopen\|sent` | SB-05b's presses | P3 |
| `/order/undo-withdraw` | GET draws one button, POST | "I didn’t do this" in B-22: opens the request again, within 7 days, not counted as the one reopening | P3 |
| `/order/label` | GET `request` | 303 to a fresh link of the return label; limit as files | P3 |
| `/order/missed` | GET draws the choice, POST `do=move\|refund`, `slot` | the buyer's answer to B-35 (C55) | P3 |
| `/order/messages`, `/order/message-file` | GET, POST | SB-05c | P3 |
| `/order/email` | POST; GET with `order` and `confirm` or `stop` from B-56a, B-56b and B-56d | 3.7 | P3 |
| `/order/ticket`, `/order/membership`, `/order/course` | GET, POST | section 9 | P5 |

**Every call to BuildBase** goes to `SRV/guest/orders/{id}/…` with the org key, the header `x-order-token`, and the visitor's address in `x-buyer-ip` (C37, M71). Where this file writes `GUEST/orders/{id}/…`, that is the route meant.

`serveOrder` takes `siteId: string \| null`. With null it skips the seller check against a site, custom work and the EU consent line are looked up by order id through `sellingDb()` (M93), and links stay on `levuche.page`. `orderPath` comes from the address asked, never from the site.

### 3.2 What the page reads

| Read | From | When it fails |
|---|---|---|
| Order, holdings | `GET SRV/guest/orders/{id}` with `x-order-token` (C37). By link the answer holds no more than 1.6 allows | busy state |
| Booking | `GET SRV/guest/orders/{id}/booking...` | time shown from the order's line, no Move or Cancel, line "We can’t show your changes right now. Try again in a minute." **(new)** |
| Custom work | `service_orders`, `order_answers` through `sellingDb()` | the order still shows; line "We can’t show how the work is going right now." **(new)** "Nothing is lost." |
| Look, contact, page name, policies | the site's last live version | `LEVUCHE_PAGE_THEME`; contact from BuildBase's seller (`contactEmail`, and only an address the seller confirmed, C27) |
| Product's summary | item read, kept a minute | left out |
| Parcels | the order's `shipments` | "We can’t show your parcel right now." **(new)** "Nothing is lost." |
| P3: request, messages | C10, C11 | "We can’t show your messages right now. Nothing is lost." **(new)** |

Fields to add to `OrderView` in `LIB/order.ts` (all already in BuildBase's buyer order view, os/packages/shared/src/utils/commerce/orders.ts:116-400, unless marked):

| Field | From | For |
|---|---|---|
| `lines[] {title, options, quantity, amount, discount, tax, refundedAmount, refundableUntil, refundPolicy}` | `lines` | paid panel, help |
| `discount`, `tax`, `taxCharged` (`taxMode`), `shipping` | order | paid panel |
| `refunds[] {amount, at, status, settledOutside}` | `refunds`; C53 | paid panel, status line. **"Refunded" is said only at `succeeded`** (M70); `pending` reads "is being sent back to you" |
| `dispute {openedAt, closedAt, outcome, amount, inquiry}` | `dispute` | states. `inquiry: true` means the bank only asks (M68) |
| `parts[] {index, amount, status, graceUntil}` | `parts` (os/packages/shared/src/utils/commerce/parts.ts:92) | F, and the states of a deposit |
| `receipt {status, at}` | C27, for the link and `ME` too | B |
| `sellerAtSale {displayName, legalName, address, country, email}` | C54, written when paid. Null on older orders: today's `seller` | D, K |
| `late {oldDate, newDate, answerBy, silenceCancels, answered}` | made in `LIB/order.ts` from the newest of `lateNotices[] { promisedBy, sentAt, answerBy, silence: 'wait' \| 'cancel' }` (`answerBy` is null when silence means waiting) and `lateAnswer { do, at, promisedBy }` (C30, 31-data 4.6). `answered`: `wait`, `cancel`, `silence` (nobody answered and it was canceled) or null | shipped |
| `lines[].shipBy`, `.promisedBy`, `.arriveBy` | C27, C10 | shipped |
| `missed {at, chooseBy, answer, answeredAt}` on the booking | C55, P3 | call |
| `contactChange {sentTo, state, movesAt}` | C13, P3; `sentTo` comes masked | 3.7 |
| `paymentProblem: 'mismatch' \| null` | C7: the amount paid doesn't fit the order (L-05) | states |
| `downloadsLeft` per grant | holding `content.downloadsLeft` | files |
| `placedAt` | first of `paidAt`, first part's | date |
| `paidWith {kind, brand, last4}` | C27, phase 1. Null, or no `last4` (Link, some wallets): the line is left out | paid panel |
| `orderNumber`, `taxLines`, `refundPolicy {days, until}` per line, `seller {displayName, contactEmail, address, closed}` | C27 | J, K, C |
| `refundFailed` | the refund's own state after `order.refund_failed` (C7), also when it was refused at once | states |
| `sellerClosed: 'closing' \| 'closed' \| null` | `sites.closing_at`, `closed_at`; else the seller's `windDown.state` | closed line |

`standingOf` (LIB/order.ts:174) gets more answers: `dispute-lost` (today read as refunded), `paid` with `disputeWon: true`, `refund-pending`, and `ended-unpaid` (a deposit whose rest wasn't paid in time). An inquiry changes no standing.

### 3.3 The parts, in the order they appear

```
phone 390 and computer 1280 (same column, 576 px at most)

+------------------------------------------------+
| [notice line, only when something just happened]|  A
| Thanks, it's yours                    h1        |  B heading
| A receipt is on its way to sam@example.com.     |    status line
| Maya Rao closed their site. Your order ...      |  C closed line
|                                                 |
| Lightroom presets                               |  D product
| Sold by Maya Rao (Maya Rao Studio LLC)          |
| +--------------------------------------------+  |
| | You asked for a refund on 9 December 2026   | |  E request panel, P3
| | Waiting for Maya Rao, 5 days left           | |
| +--------------------------------------------+  |
| [ $150 left to pay   Pay the rest ]             |  F
|                                                 |
| What you bought                       h2        |  G what they get
| [        Download presets.zip         ] solid   |
|   Version 2, updated 3 December 2026            |
| Note from Maya Rao: ...                         |  H note, answers
|                                                 |
| Messages                              h2        |  I P3
|                                                 |
| What you paid                         h2        |  J
| Order 1A2B3C4D · 8 Dec 2026                     |
|   Lightroom presets            $12.00           |
|   Tax                           $0.96           |
|   Total paid                   $12.96           |
| Download the invoice                            |
| Terms · Refund policy, as they were ...         |
|                                                 |
| Questions or a problem?               h2        |  K help
| You can ask for a refund until 22 December ...  |
| [ Get help with this order ] outline (P3)       |
| [ Write to Maya Rao ]        outline (P1)       |
| Email Maya Rao: maya@example.com                |
|                                                 |
| See everything you bought from Maya Rao         |  L links
| <- Back to Maya Rao                             |
+------------------------------------------------+
  footer
```

The rule for the solid button: at most one, the first that fits of: Pay the rest · Answer (a request that waits on the buyer, Levuche's question too) · Write to Levuche (7 days passed) · I’ve sent it (a return to post) · Join online (call within 24 hours) · Download · Track the parcel. All others are outline. Two buttons that answer one question (late parcel, missed call) are both outline, so neither is pushed, and then nothing else is solid. With none of these there's no solid button.

**A. Notice line** (`role="alert"` for a failure, `role="status"` for good news; new `SiteNotice` in `UI/molecules/form-notice.tsx` with an icon):

| After | Words |
|---|---|
| Download not given: used up | "You’ve used every download of this file. Ask {seller} if you need it again." |
| File taken off by the seller | "{seller} took this file off. Ask them for it.", with the link to K |
| File can't be opened now | "We can’t open this file right now. Try again in a few minutes." |
| No invoice | "{seller} hasn’t added their invoice details yet. Ask them for one." |
| Nothing to pay | `COPY.order.file.no-payment` |
| Booking moved | "Your call has a new time." **(new)** "We emailed you." |
| Receipt sent again | "Receipt sent again to {emailMasked}." **(new)** · over 3 a day: "We’ve sent it 3 times today. Look for the newest one." **(new)** |
| Invoice asked by email | "We sent the invoice to {emailMasked}." **(new)** · over 3 a day: the words above · an old download link says nothing: the page opens at J, where **Email me the invoice** stands now |
| Said they'll wait, posted a return, took a request back | "You said you’ll wait." · "{seller} knows it’s on its way." **(new)** · "Taken back." Each goes by email too (B-22, B-23) |
| A press whose answer got lost | "We couldn’t check whether that worked. Look at your order before you try again." **(new)** |
| Booking canceled | none: the heading says it |
| Change refused | `COPY.order.call.note.*` |
| Request sent, answer sent, message sent | P3, in 4 |
| Return label can't be opened (P3) | "We can’t open the label right now. Try again in a few minutes." **(new)** |

**B. Heading and status line** by type (first match in 3.4 wins over this):

| Type (`typeKey`) | Heading | Status line |
|---|---|---|
| Download | "Thanks, it’s yours" | receipt line |
| Free download | "Here’s your download" (as B-01) | none |
| Tip | "Thanks for your support" | receipt line |
| Call, paid or free | "You’re booked" | "The details are on their way to {email}." for a free one |
| Shipped, nothing sent yet | "Thanks for your order" | receipt line |
| Shipped, a parcel on its way | "Your order is on its way" | the parcel's line of 3.5 |
| Shipped, all of it there | "Your order was delivered" | "Delivered on {date}." |
| Service, paid in full or deposit | by how the work stands (3.5) | |
| Several products | "Thanks for your order" | receipt line |

**From the second day** (24 hours after paying) the heading is "Your order from {seller}" **(new)** only for a download, a free download, a tip, several products, and a shipped order of which nothing was sent yet. A call keeps "You’re booked" until it's over, a service its work's heading, a parcel its own two.

**Receipt line**, the first that fits:

| When | Words |
|---|---|
| `receipt.status` is `bounced`, from the moment it's known | "Your receipt couldn’t reach {email}. Save this page’s address: it opens your order. Then write to {seller}." **(new)** From P3 the last sentence is "Then {change your email}." **(new)** to 3.7 |
| The first 24 hours | "A receipt is on its way to {email}." and under it, small: "Not your email, or nothing came? Save this page’s address: it opens your order. Then write to {seller}." **(new)** From P3 its last sentence changes the same way. Where the seller gave no contact: "Then write to us at levuche.com/contact." |
| After that | "Your receipt went to {email} on {date}." **(new)**, the email masked (1.6). Never for one that bounced. Fixes D24 |

The order's number moves to J.

**C. Closed line** (M32). While the seller is closing: "{seller} is closing their site. Your order stays here.", and with something still to deliver "{seller} still has to finish your order." **(new)**. Once closed: "{seller} closed their site. Your order and files stay here. Need something? Write to {seller} at {email}."; without files: "Your order stays here." Site offline or paused: "{seller}’s site isn’t available right now. Your order still works here."

**D. Product.** Title, then "Sold by {seller}", or "Sold by {seller} ({legalName})" when `sellerAtSale` holds another legal or business name (M76). Price as text only when J isn't drawn (confirming). No picture in any phase (M85): the order holds none. `summary` stays under it, folded after 6 lines in a `<details>` "More about it" **(new)**.

**E. Request panel**, P3: SB-05b.

**F. The rest of a deposit** (M58, C60). The rest is charged only once the work is delivered, or together with Deliver, so a buyer never pays for work they haven't got. `OrderBalanceForm` shows only when the card was refused.

| Case | Heading | Words |
|---|---|---|
| Paid the deposit, not delivered yet | by work (3.5) | "You paid {paid} of {total}. {left} is left. {seller} charges it to the card you used when they deliver your order, not before." **(new)** |
| Being charged | by work | "{left} is being charged to the card you used now." **(new)** |
| Refused, the work is delivered | "Pay the rest" | "Your card was refused for the last {left}. Pay it by {graceUntil}, here, with any card. After that your files from this order no longer open, and {seller} may keep the {paid} you paid." **(new)** |
| Refused, nothing delivered (charged together with Deliver) | "Pay the rest" | "Your card was refused for the last {left}. Pay it by {graceUntil}, here, with any card. After that your order is canceled, and you get the {paid} you paid back." **(new)** |
| Not paid in time, delivered | "This order wasn’t paid in full" **(new)** | "You paid {paid} of {total}. The rest wasn’t paid by {graceUntil}, so nothing more is charged and its files no longer open. Ask {seller} about your {paid}." **(new)** No Pay the rest |
| Not paid in time, nothing delivered | "This order was canceled" **(new)** | "The rest wasn’t paid by {graceUntil}, and nothing was delivered. Your {paid} is being sent back to you." **(new)**, once settled "Your {paid} went back to how you paid on {date}." |

`{graceUntil}` is `parts[].graceUntil`, 7 days after the refusal, a whole date with its zone; two days before it the buyer gets B-45b.

| Control | Calls | Success | Failure |
|---|---|---|---|
| Pay the rest | `POST /order/pay`, then the guest part-pay route | 303 to Stripe; back here, confirming | `PART_REFUSED`: notice "There’s nothing to pay on this order right now. Nothing was charged."; busy: SB-12 |

**G. What they get** by type: 3.5.

**H. Note and answers.** `OrderNote` "Note from {seller}", `OrderAnswers` "What you asked for". Plain text, line breaks kept, links in it aren't made pressable.

**I. Messages**, P3: SB-05c.

**J. What you paid** (`OrderPaid`, a `dl`, one row a line; new)

| Row | When |
|---|---|
| "Order {orderNumber} · {orderDate}" | always. Number: last 8 of the id, capitals. Date in the short form, "8 Dec 2026"; `<time>` |
| "{firstName} · {email}" | who bought it, as 1.6 allows: the email whole for a day, then masked; for something shipped the parcel's city and country stand in G |
| "{product}, {options} × {quantity}" · amount | each line; a free one says "Free" |
| "Discount" · −amount | discount > 0; with the code when known |
| "Shipping, {shippingWay}" · amount or "free" | shipped |
| "Tax" · amount | tax charged; "Tax" · "$0.00" when tax was worked out and is nothing |
| "Total paid" · amount, bold | paid. A deposit: "Paid so far" **(new)** and "Left to pay" **(new)** |
| "Refunded on {date}" · −amount | each refund that has settled (`succeeded`). Pending: "Refund being sent" **(new)** · −amount. A failed one doesn't show here |
| "Paid with card ending {last4}" | once the field exists |
| **Download the invoice** (link), for 24 hours after paying; then **Email me the invoice** **(new)** (a form with one text button, `POST /order/invoice-email`) | not free; paid, partly or fully refunded, disputed. Today hidden when refunded in full (`hasInvoice`, LIB/order.ts:428): add `refunded` and `dispute-lost`, buyers need the paper. By email later: M64. If BuildBase answers `INVOICE_UNAVAILABLE` once, the notice in A says so |
| **Send the receipt again** **(new)** (a form with one text button) | paid or later, from 10 minutes after paying; `POST /order/receipt`. To the order's own email only, never another |
| "Sold by {seller} ({legalName}), {legalAddress}" **(new)** | `sellerAtSale` has them (M76). For a private person only the country |
| "As they were when you bought: {Terms} · {Refund policy}", and Privacy, Shipping and returns when kept | `order_origins.policies` has them: SB-13b. Older orders: today's policies, and the words "Terms · Refund policy" |
| EU consent line | as today |

Not drawn while confirming and for an order not completed. A tip draws it too. A free download draws number and date only.

**K. Help** (`OrderHelp`)

| Row | P1 | P3 |
|---|---|---|
| Heading | "Questions or a problem?" and "Write to {seller}. They sold you this and answer you." | the same heading, and "{seller} sold you this and answers you." |
| Refund rule | "You can ask for a refund until {date}." **(new)** when `refundableUntil` is ahead; over: "{seller}’s time for refunds ended on {date}. The law where you live may give you more time." **(new)** (`common.lawMayGiveMore`); no date known: the seller's refund summary; none on free things | same |
| Button | **Write to {seller}** (outline), `mailto:` with "Order {number}" as subject | **Get help with this order** (outline) to SB-05a; under it the text link **Write a message** **(new)** to SB-05c |
| Under it | {email} as text that can be selected, address when given | the same |
| No answer | "No answer? {Tell Levuche}" **(new)** to SB-14 with the reason chosen and the order's number filled in (`?reason=order&order={number}`), when the site's handle is known; else levuche.com/contact | gone: "Write to Levuche" stands on the request (SB-05b) |
| No contact anywhere | "{seller} hasn’t given an email here. Write to us at levuche.com/contact." **(new)** | button only |

**L. Links**

| Link | To | When |
|---|---|---|
| "See everything you bought from {seller}" | `<lv>/account` (SB-09) | `BUYER_ACCOUNTS` on (in production from phase 1, before closing: M59), site has a row, not confirming |
| "See all your orders from every seller" **(new)** | `https://buyer.levuche.com/purchases` | P2. No email in the address. It signs in first if needed |
| "Back to {seller}" | `<site>` | only when the site is live. Never to a page that says "not available" (D16) |
| "Report this site" | in the footer (1.1), SB-14 | every state where the handle is known |

### 3.4 Every state

The state in the first column decides heading and line; "Shows" lists the parts drawn. A row called "line only" changes no heading: its words stand under the heading that applies without it.

| State | Status | Heading | Line | Shows |
|---|---|---|---|---|
| Confirming, first two looks | 200 | "Confirming your payment" | "This takes a few seconds. The page looks again by itself twice." **(new)** | B, D with price, L Back |
| Still confirming | 200 | "Still confirming your payment" | "It’s taking longer than usual. Don’t pay again. You can close this page: we’ll email {email} when it’s done." | same, no more reloading, and **Check again** (outline link) **(new)** |
| The amount paid doesn't fit (`paymentProblem`) | 200 | "We’re checking your payment" **(new)** | "Don’t pay again. We’ll write to {email}." **(new)** | D with price, L Back |
| Paid | 200 | by type | receipt line | all |
| Part paid, rest refused, rest not paid in time | 200 | part F | part F | all; refused: F first; not paid in time, delivered: D, H, J, K, L |
| Refund being sent (`pending`) | 200 | as before the refund | "{amount} is being sent back to you. We email you when it’s through." **(new)** | all. Never "refunded" yet (M70) |
| Partly refunded, settled | 200 | "Part of this order was refunded" | "{refund} of {total} went back to how you paid on {date}. Banks usually show it within 5 to 10 business days. You keep what you bought." + a call: "Your booking stays as it is." **(new)** (M40) | all |
| Refunded, settled | 200 | "This order was refunded" | "{refund} went back to how you paid on {date}. Banks usually show it within 5 to 10 business days." + download "Your files no longer open." · call "Your booking is canceled." (M40) · parcel already sent "If the parcel still arrives, ask {seller} what to do with it." | D, H, J, K, L. No files, no join link |
| A refund didn't go through (C7; Stripe says `failed` or `canceled`), at once or days later | 200 | "Your refund didn’t go through" | "You’re still owed {refund}. {seller} has been told." + a download whose files had closed: "Your files open again until your money is sent." **(new)** (C7 gives the access back). A call that was canceled stays canceled, with the row "Booking canceled, refund failed" | as the order stands without that refund |
| The seller settled it another way (`settledOutside`, C53: after a refund that failed, or with none at all when Stripe can't send one any more), line only | 200 | | "{seller} says they paid you {refund} another way on {date}. Not true? {Write to {seller}}" **(new)** | as refunded |
| The bank only asks (`dispute.inquiry`, M68), line only | 200 | | "Your bank asked {seller} about this payment. They can still refund you." **(new)** | all, refund rule and requests as always |
| Bank dispute open | 200 | "Your bank is looking into this payment" | "Your bank decides. It can take 2 to 3 months." + "Your files stay here until then." when there are files and BuildBase still gives them | all; K has no refund rule. P3: a live request: "Your request to {seller} is on hold." |
| Bank gave the money back | 200 | "Your bank gave your money back" | "{amount} went back to you, so this order is closed." + download "Your files no longer open." | as Refunded |
| Bank kept the payment | 200 | "Your bank closed the dispute" | "It decided the payment stands. What you bought is still yours.", for 60 days after it closed, then heading by type and the receipt line | all |
| Address outside where it ships | 200 | "{seller} doesn’t ship to that address" | "Nothing is sent. {total} went back to how you paid."; until the refund has settled: "Nothing is sent. {total} is being sent back to you." | D, J, K |
| Not sold where the buyer is | 200 | "This isn’t sold where you are" (as B-05) | "{total} went back to how you paid.", until it settled "{total} is being sent back to you.", or "Nothing was charged." | D, J, K |
| Not paid (left, or ran out) | 200 | "This order wasn’t paid" | "Nothing was charged." | D and **Go back to {product}** (outline) to `<site>/buy/<section>` from `order_origins`; without it, Back. Fixes D25. Button only when the site is live |
| Booking canceled, money back | 200 | "This booking is canceled" | "{refund} is being sent back to you.", once settled "{refund} went back to how you paid on {date}." | D, J, K |
| Booking canceled by the buyer, no money back | 200 | "This booking is canceled" | "You don’t get money back: {seller}’s rule, shown when you booked, was to cancel without a refund." from B-34 | D, J, K |
| Booking canceled, refund failed | 200 | "This booking is canceled" | "Your money didn’t go back by itself. You’re still owed {refund}, and {seller} has been told." from B-34 | J, K |
| Parcel canceled because it was late | 200 | "This order was canceled" | 3.5, "Late" | D, J, K |
| Wrong link, or a link replaced: BuildBase answers both alike (C12) | 404 | "This link doesn’t open an order" **(new)** | sign-in on: "It may be an old one. Look for our newest email about your order, or sign in with the email you bought with." **(new)** · off: "It may be an old one. Look for our newest email about your order, or write to {seller}." **(new)**, on `levuche.page` with no seller known "or write to us at levuche.com/contact." | on: **Sign in** (solid) to `<lv>/access`; on `levuche.page` with no site found: to the buyer site (P2), before P2 the "off" words. Never "sign in" without a link |
| Orders are being put back after a restore (switch `ORDERS_RESTORING`, 12 FL-29) and this one isn't found | 503 | "We’re putting some orders back" **(new)** | "Yours is safe, and so is your money. Look again in an hour." **(new)** | **Check again** |
| Buyer erased (C21, C42) | 200 | "This order’s account was deleted" | "Its files no longer open. The seller keeps a record of the sale." | order number, date, amounts, invoice number. No name, address, file or button |
| BuildBase down or slow | 503 | SB-12's words for `/order` | | **Try again** |
| Too many tries | 429 | SB-12 "too many" | | |
| Wrong method, another site posted | 405, 403 | SB-12 | | |

**Confirming, how it reloads** (fixes D11, D43): a timed reload throws a screen reader back to the top, so there are two at most. The Worker counts in the address, `&n=`: no `n` sends `Refresh: 3` to `n=1`; `n=1` sends `Refresh: 10` to `n=2`; from `n=2` on, no `Refresh`, the "Still confirming" words and **Check again**, a link to the same address with `n=2`. `n` is read as a whole number from 0 to 99, anything else is 0. No `n` on any other link. Nothing is `autofocus`ed on this page. BuildBase's hourly catch-up settles what stays open, and B-01 tells the buyer.

**More than one thing at once:** the first true one in this list decides the heading: dispute open (not an inquiry), dispute lost, refunded, address or country refused, not paid in time, canceled, partly refunded, the rest refused, the seller missed the call, part paid, paid. For a service, work and money are both said: heading from the work, money line under it (today's `aside`). "Still confirming" never says how long.

### 3.5 Part G by type

**Download and free download**

| Part | Component | Detail |
|---|---|---|
| Files | `OrderSummary` `deliveries` (kind file), grouped by version, newest first; today the app passes plain `downloads` | Button "Download {name}", under it type and size "ZIP · 24 MB" (`COPY.order.paid.file`) |
| New version | "{seller} added version {version} on {date}. You have both." | the older version in a `<details>` "Earlier versions" **(new)** when more than one |
| Downloads left | "{n} downloads left" only when there's a limit and n is 5 or less; at 0 "You’ve used every download of this file. Ask {seller} if you need it again." and no button for that file | |
| File being checked | "{name} is being checked. Look again in a few minutes." **(new)** no button | |
| Links, messages, keys | `Delivery` in ui: link shown whole, message as text, key with "Your key" and `select-all` | |
| Nothing to hand over | "There’s nothing to download here. {seller} will be in touch, or ask them." **(new)** when a paid download has no files, links or notes | |
| Many files | up to 20 shown, the rest in `<details>` "Show {n} more" **(new)** | |

Press **Download**: `GET /order/file?order&token&grant&file`, 20 a minute per visitor, 303 to storage. On failure the notice in A.

**Tip**

Heading, amount in J, the creator's thank-you message headed "From {seller}". The fan's own message is shown back under "Your message" **(new)** so they see what was sent. No files. K's P3 button stays; the refund choice there says "Tips aren’t usually refunded. Tipped by mistake? Tell {seller}.".

**Call**

| Part | Detail |
|---|---|
| Your booking | `OrderPlan`: buyer's time first, the seller's under it, length, places |
| Join online | solid from 24 hours before until the end; before that outline. No link given: "{seller} sends the way to join before the call." **(new)** |
| Add to calendar | ui `AddToCalendar`. Not after it's over or canceled |
| Rule | `COPY.order.call.rule`, the rule the order was sold with |
| Move booking, Cancel booking | SB-07, SB-06, only while BuildBase says `canMove`, `canCancel` |
| Too late | "Can’t make it? Ask {seller}." with K under it; P3 links straight to SB-05a with "I’d like to cancel" chosen |
| Over | "This call has already happened" P3: "Nobody came? {Tell {seller}}." **(new)** link to SB-05a with `reason=seller_no_show`, for 14 days after the call's end (M13) |
| The seller missed it (P3, C55: they pressed "I missed it") | Heading "{seller} missed your call" **(new)**. "You choose: a new time, or all {total} back. Choose by {chooseBy}. If you don’t, we ask {seller} to refund you." **(new)** `{chooseBy}` is 14 days after the seller's press (C55). Two outline buttons to `/order/missed`: **Pick a new time** (SB-07 with `why=missed`, no limit on moves, no answer of the seller needed) and **Get my money back** (a page of its own: "Get your money back?" **(new)** "You get all {total} back to how you paid." **(new)** **Get my money back**, Pick a new time instead). After: "Your call has a new time.", or "{total} is being sent back to you." After `chooseBy`: "The time to choose is over. We asked {seller} to refund you." **(new)** 409 `MISSED_ANSWER_REFUSED`: 50’s line for its `why` (6.4), as the notice in A; no times left: only the money button is drawn. At `chooseBy` without an answer BuildBase opens a refund request by itself; the panel E says so. A free call: "You choose: a new time, or cancel it." **(new)** |
| Moved by the seller (C36, M41, P1) | "Moved to a new time on {date}." and "If the new time doesn’t suit you, cancel it from your order and get all your money back." (free: "… you can cancel it.") from B-33. **Cancel booking** stands here until the call starts, whatever the rule says, while `GET …/booking` answers `cancel: true`, `refund: 'full'`, `cancelWhy: 'seller_moved'` (C36; the three old fields keep their types). The words and C36 go live together. Once the buyer moves it themselves, the rule is back |
| Group call | "{n} places" |

**Service** (paid custom work; never the word "request", master section 3). `COPY.service.order` texts change "request" to "order", as the word list of 50-messages.md asks.

| Work stands | Heading (ui `orderDetails`) | Line |
|---|---|---|
| Paid, not started | "{seller} has your order" **(new for the page, as B-41)** | "It’s due by {dueDate}. We’ll email you when it’s ready." |
| Started | "{seller} is working on it" | "It’s due by {dueDate}. We’ll email you when it’s ready." |
| Late | "This is taking longer than planned" | "It was due by {dueDate}. Write to {seller} to ask when it’ll be ready, or for a refund." P3: K's button above the fold of this part |
| Ready | "Your order is ready" | "{seller} finished it on {date}.", the seller's note; **Download {file}** solid; the link headed "Finished work", shown whole |
| File replaced once | "Your order is ready" | "{seller} sent a new file on {date}." **(new)** |
| Couldn't take it | "{seller} couldn’t take your order" | until the refund settled "All {paid} is being sent back to you." **(new)**, then "You got all {paid} back. Banks usually show it within 5 to 10 business days."; and the seller's note |

Money: in J, as "Paid so far" and "Left to pay". States of the rest: part F; once paid only "Total paid". Answers are always shown, so the buyer sees what they asked for. A finished file is streamed from R2 by `/order/work`; on failure the notice in A.

**Shipped** (`OrderShipping`)

| Part | Detail |
|---|---|
| Lines | in J, not twice. G keeps parcels only. Change: `OrderShipping` gets `showItems={false}` |
| Ships to | "Ships to {city}, {country}" |
| Each parcel | "Parcel {n}", status word, what's in it when several, "Sent on {date}" **(new)**, **Track it** or "Tracking number: {number}" as text |
| Nothing sent yet | "Being prepared". With a ship-by date (the newer of `shipBy` and `promisedBy`, C27): "{seller} plans to send it by {date}." **(new)** That day passed, nothing is sent and no late notice waits for an answer (**P1**): "{seller} planned to send it by {date}." **(new)** and at once, from the day after, **Cancel and get a refund** (outline), the page of "The two buttons" below, `do=cancel`: it works without a notice (C30), so a buyer whose seller says nothing isn't stuck. K under it. |
| Carrier couldn't deliver | "The carrier couldn’t deliver it yet. Check the tracking." **(new)**; today it reads "On its way" (LIB/order.ts:205). ui `ShipmentStatus` gets `failed` |
| Delivered | "Delivered on {date}" **(new)**. P3: "Not there, or something wrong with it? Tell {seller}." from B-07 |
| Sent, not there | from `arriveBy` on (the day it should have come, written when it was sent), P3: "Not there, or something wrong with it? Tell {seller}.", to SB-05a with `reason=not_received` |
| Late, first notice (C30, **P1**, `silenceCancels: false`: a new day at most 30 days after the first) | "{seller} will send it by {newDate} instead of {oldDate}." **(new)** "If you don’t answer, we take it that you’ll wait. You can still cancel until it’s sent." **(new)** Two outline buttons: **I’ll wait** and **Cancel and get a refund** |
| Late again, or a day further off (`silenceCancels: true`) | The same first sentence, then "Do you want to wait? Tell us by {answerBy}. If you don’t say yes by then, your order is canceled and you get {amount} back." **(new)** Same two buttons. `answerBy` always lies at least 48 hours ahead: with less left BuildBase refuses the notice (C30, `no_time`) |
| The two buttons | go to `/order/late?…&do=wait` or `do=cancel`, a page that asks and changes nothing by itself. Wait: the sentences above and **I’ll wait**, Back to your order. Cancel: "Cancel what hasn’t been sent? You get {amount} back to how you paid, shipping included." **(new)** **Cancel it**, Keep it. B-08's links open the same page without `do`, with both buttons |
| After it | "You said you’ll wait." **(new)** with **Cancel and get a refund** still there until it's sent · "Canceled. {amount} is being sent back to you." **(new)** · no answer in time where that cancels: "We didn’t hear from you by {answerBy}, so this was canceled. {amount} is being sent back to you." **(new)** Either press is told by email to the order's address (B-02 or B-03 for a cancel, B-23 for "I’ll wait") |
| 409 `LATE_ANSWER_REFUSED` | 50's line for its `why` (`sent`, `refunded`, `answered`, `changed`, `busy`), as the notice in A. `busy`: the seller is making the parcel ready at this moment; the page asks to look again |
| Some lines sent | each parcel's own status, and "Still being prepared: {lines}" **(new)** |
| Returned parcel | hidden as today; SB-05b shows returns |
| Several products in one order | one list of parcels; a download in the same order keeps its own files above them |

Statuses are bold words, no color (03 section 1.3). Parcel box 1 px line, `p-4` (F27).

### 3.6 Edge cases

- **Two people with the link** press the same thing: BuildBase answers the second with the new state; the page draws it with "This changed while you were looking. Here’s how it stands now."
- **Order of another seller on this site's address:** not found, 404, the same words as a wrong link.
- **Site moved to a new handle:** 301 with order and token kept, as today.
- **Creator's domain ended, or belongs to someone else now:** nothing changes, since no order link ever stood there. An old link to it from before this rule: 302 to `levuche.page` while the domain still points here; after that only the receipt's own link helps, which never was on that domain.
- **An order with 30 lines:** all in J; more than 10 fold after the tenth in `<details>`.
- **A title of 200 letters without a space:** breaks anywhere, nothing scrolls sideways.
- **Right to left page:** arrows flip, amounts sit at the end side, `<bdi>` around names and numbers.
- **Printed:** `@media print` in `SW/site.css` hides footer, help and buttons; J and G print.
- **App's own browser:** the "Open in browser" bar keeps the whole address. The download button works there on Android; on iPhone the bar's words stand.
- **Seller changed their name, address or was handed over:** the order shows the shown name BuildBase has now, and beside it the legal name, address and country as they were at the sale (`sellerAtSale`, M76); the invoice keeps those too.
- **Levuche's kill switch is off:** the page works; only buying stops.
- **The product was taken off sale or deleted:** the order page still shows its title from the order.
- **Buyer's account deleted (M23, C21):** from the first write of the erasure the link opens the bare order of 3.4, "This order’s account was deleted"; before that day it works as always.

### 3.7 Lost link, leaked link, wrong email

In K, small, always: "You opened this with your order’s link, so anyone with the link can see it. {Make a new link}" **(new)**. Under it a `<details>` "Something wrong with this link or email?" **(new)**. The new link is **P1**; correcting the email is **P3**. The email shown is masked, whatever 1.6 says: whoever holds the link reads it.

| Form | Phase | Calls | Success | Failure |
|---|---|---|---|---|
| **Make a new link** "The link you have now stops working. We email the new one to {emailMasked}." **(new)** | 1 | `POST /order/new-link`, then `GUEST/orders/{id}/link/replace` (C12) | a page of its own, no order on it: "Check {emailMasked} for the new link. This page closes now." **(new)** B-55. A gift's link stays as it is: it belongs to someone else | "We couldn’t do that right now. The old link still works." **(new)**; after 3 a day (429 `ORDER_LINK_LIMITED`) "You’ve made several new links today. Try again tomorrow." **(new)** |
| **Change it** "Is {emailMasked} not your email?" fields "New email", "Type it again" "We ask the new email to confirm, and tell the old one. The order moves 72 hours from now, so its owner can stop it." **(new)** (The new email has 24 hours of those to say yes, M98.) Receipt bounced: "We ask the new email to confirm. Then the order moves at once." **(new)** | 3 | `POST /order/email`, then `GUEST/orders/{id}/buyer-email { email, emailConfirm }` (C13, M60) | "Check {newEmail}, and open the link there within 24 hours." **(new)** B-56a to the new one, B-56b to the old one | 409 `BUYER_EMAIL_LOCKED`, `problem: 'staff_only'` (a request or bank dispute is open, or a file was opened in the last 14 days): "This order’s email can’t be changed here right now. {Write to Levuche} and we’ll help." **(new)**; another reason: "This order’s email can’t be changed here. Ask {seller}." **(new)**, 50 section 6.4 |

**When it moves** (M60, M98): 72 hours after it was asked, at `contactChange.movesAt`, once the new inbox has confirmed (it has 24 hours for that; without it the ask ends and nothing moves), unless the old address stops it. At once only when the order's receipt `bounced`. Until then the order, its link and its emails stay with the old address; the page says, over K, once the code was entered (`state: 'ready'`): "This order moves to {newEmailMasked} on {movesOn}. {Stop it}" **(new)** "Stop it" takes one press and tells both emails. For 30 days after the move the old address can put it back.

Two pages of their own, reached from emails. A GET changes nothing; each has one button that posts, so a mail scanner does nothing. Both links hold the order's id beside the token:

| Address | Shows | Press | After |
|---|---|---|---|
| `/order/email?order=<id>&confirm=<code>` (B-56a) | "Is this your email?" and "An order from {seller} moves to it, with its receipt." **(new)** | **Yes, this is my email**: `GUEST/buyer-email/confirm { orderId, code }` | "Confirmed. The order moves here on {movesOn}, with its receipt." **(new)** At once, when the receipt had bounced: "Done. We sent the receipt to {newEmail}." **(new)** B-56c. Old, used or wrong code: "This link no longer works. Ask {seller} for a new one." **(new)** |
| `/order/email?order=<id>&stop=<token>` (B-56b, and B-56d after the move) | "Keep this order with {emailMasked}?" **(new)**; after the move "Bring this order back to {emailMasked}?" **(new)** "The other email can’t open it any more, and you get a new link." **(new)** | **This is my order, keep it here**, after the move **Bring it back** **(new)**: `GUEST/buyer-email/stop { orderId, token }` | Before the move: "Nothing was moved. Your order stays with {emailMasked}." Up to 30 days after it: "Your order is back with {emailMasked}. We sent you a new link." **(new)** B-57, B-57b, S-17. Later than that (`why: 'too_late'`): "The time to bring it back is over. {Write to Levuche} and we’ll look." **(new)** L-06 |

### 3.8 A11y

One `h1`. Parts are `section` with `h2`. J is a `dl`; amounts aligned at the end. Every file button's name holds the file's name. The parcel's link says the carrier. State isn't told by color. The page reloads at most twice, then waits for a press. After a press the notice in A is focused (1.3). Tables of money read as "Tax, $0.96". By hand, before phase 1 is live: VoiceOver on an iPhone, from paying to Download.

### 3.9 Never shown

Buyer's street, postcode, phone, full name, and the invoice after a day (1.6); the fee; the fan who brought the sale; Stripe's dispute reason; internal ids; "BuildBase"; another order; an advert or other products; a "rate this" ask; BuildBase's own person id.

### 3.10 Tests

| Test | File |
|---|---|
| "each type of order shows its parts in order, scripts off" (download, free, tip, call, service with deposit, shipped) | `app/e2e/order.spec.ts` (new) |
| "each state of an order says what happened and what’s left to do" (every row of 3.4) | `app/e2e/order-states.spec.ts` (new), stand-in `e2e/stand-in-selling.mjs` |
| "every button on levuche.page/order works for a live, offline, paused, closing, closed and deleted site" | `app/e2e/closed-site.spec.ts` (new) and `SW/serve.test.ts` |
| "an order still opens after its site is deleted" | `app/e2e/closed-site.spec.ts` |
| "confirming looks again after 3 and 10 seconds, then waits for a press" | `SW/serve.test.ts` |
| "a call the seller moved can be canceled for all the money back until it starts; one the buyer moved after that follows the rule" | `LIB/order.test.ts`, `e2e/calls-buy.spec.ts` |
| "a full refund of a call shows the booking as canceled, a part refund doesn’t" | `LIB/order.test.ts` |
| "the receipt can be sent again 3 times a day, never to another address" | `SW/serve.test.ts` |
| "after erasure the order is bare" | `SW/serve.test.ts` |
| "what you paid adds up: lines, discount, shipping, tax, refunds" | `LIB/order.test.ts` |
| "a refunded order gives no file, link or join address" | `LIB/order.test.ts`, `e2e/order-states.spec.ts` |
| "a lost dispute isn’t called a refund" | `LIB/order.test.ts` |
| "by link the answer itself holds no street, no family name and, after a day, no whole email" (C27) · "after a day the invoice only goes by email" | `LIB/order.test.ts`, `SW/serve.test.ts` |
| "a press on levuche.page/order/late, cancel, receipt and new-link for a live site ends on a drawn page, in Chromium" · "an own domain never gets a link with a token" | `app/e2e/order.spec.ts` |
| "a pending refund never says refunded" · "a refund that failed days later opens the files again and says it’s owed" | `LIB/order.test.ts` |
| "a late parcel: silence waits the first time, cancels the second time; both buttons work scripts off" | `app/e2e/order.spec.ts` |
| "a refused rest names the last day and what happens then, with and without delivered work" | `LIB/order.test.ts`, `e2e/order-states.spec.ts` |
| "a bounced receipt never says it went" | `LIB/order.test.ts` |
| "a corrected email moves after 72 hours, the old one can stop it and take it back for 30 days" (P3) | `e2e/requests.spec.ts` |
| "the page never holds the street, name, fee or another order" | `SW/serve.test.ts` |
| "an invoice can be had after a full refund" | `SW/serve.test.ts` |

---

## 4. SB-05a, SB-05b, SB-05c: help, requests, messages (phase 3)

All three belong to the order page and use its link. Without scripts each step is an address of its own; each draws the order's product line (part D) on top and "Back to your order" **(new)** at the foot.

### SB-05a Get help: the request form

| | |
|---|---|
| Address | `/order/help?order&token` (choices), `&for=problem\|refund\|return\|cancel` (form) |
| Files | `SW/order-help.ts`, `CMP/order-view.tsx` (new `HelpView`), `UI/organisms/order-help.tsx` (`RequestChoices`, `RequestForm`), `COPY` new group `order.help` |
| Who | holder of the order's link, order paid |
| Title | "Get help \| {seller}" **(new title)** |
| Limits | 5 new requests a day per order (C10), 10 presses a minute per visitor |
| Reads first | `GET …/orders/{id}/requests/options` (C10): which kinds, lines, reasons and last days fit, and in `closed` the kinds that only time or a rule has ended: `[{ kind, reason, endedOn, why: 'too_late' \| 'no_returns' \| 'not_arrived' }]`. The page draws from it and works out no date itself |

**Step 1, what do you need?** Heading "What do you need?", lead "{seller} sold you this and answers you. Levuche hosts the site." A list of links styled as rows (44 px, chevron), only those that fit:

| Choice | Goes to |
|---|---|
| Something’s wrong | form, kind `problem` |
| I’d like my money back | form, kind `refund` |
| I’d like to send it back | form, kind `return` |
| I’d like to cancel | a call the buyer can still cancel: SB-06. Else form, kind `cancel` |
| Just a question | SB-05c, always there. No clock |

A choice is a link when `options.kinds` has it. A kind in `options.closed` stays in the list as plain text, so nobody looks for it in vain:

| `closed` | Words in its place |
|---|---|
| `refund`, `too_late` | "Asking for your money back ended on {date}. The law where you live may give you more time. You can still ask {seller}, and they decide. {Ask a question}" **(new)** |
| `cancel`, `too_late` | "It’s too late to cancel this here. {Ask a question}" **(new)** |
| `return`, `too_late` | "The time to send this back ended on {date}. The law where you live may give you more time. You can still ask {seller}." |
| `return`, `no_returns` | "{seller} doesn’t take returns. If it’s damaged, wrong or not what the page described, choose Something’s wrong. The law where you live may give you more time." |
| `return`, `not_arrived` | "You can send it back once it has arrived. Want to stop it? Choose I’d like to cancel." |

A kind that never fits this order (a return of a download) isn't listed at all. While the bank only asks (`inquiry`) every choice stays; during a real dispute the row "dispute open" below stands in place of the money choices.

With a live request the page shows that request (SB-05b) and "You asked for this on {date}." **Add to your request** instead of the choices about the same line.

**Step 2, the form**

```
| <- What do you need?                         |
| I'd like my money back                h1     |
| Lightroom presets · Order 1A2B3C4D           |
| Which one?  (only with several lines)        |
|   [ ] Presets  [ ] T-shirt, M                |
| Why?                                         |
|   ( ) It isn't what the page described       |
|   ( ) I bought it by mistake                 |
|   ( ) I changed my mind                      |
|   ( ) Something else                         |
| How much?  (•) All of it, $12.00             |
|            ( ) Part of it: [ $      ]        |
| Maya Rao's rule: Full refund within 14 days. |
| Tell Maya Rao what happened                  |
|   [ box, 2,000 characters ]                  |
|   Say what you'd like them to do.            |
| Add a picture or file (optional)             |
| Maya Rao has 7 days to answer, until 16 ...  |
| Your money doesn't move until they say yes.  |
| [            Send to Maya Rao            ]   |
| Not now                                      |
```

| Field | Name | Rule |
|---|---|---|
| Which one | `line` (checkboxes) | only with several lines; all ticked by default for refund and cancel |
| Why | `reason` (radio) | needed. Kinds and codes below |
| How much | `howMuch=all\|part`, `amount`, sent as `asked.amount` in the currency's smallest unit | refund only. "All of it, {total}" is ticked; "Part of it" with a box, more than 0 and at most `refundMax` |
| How many | `quantity.<line>`, sent as `quantities` | return only. Under the reasons, for damaged, wrong or not as described: "{seller} pays for sending it back." **(new)**; for the others: "What you paid for shipping isn’t part of the refund." **(new)** Each line is hidden by CSS until a reason it belongs to is ticked (`form:has(:checked)`); a browser without `:has` shows neither, and the panel says it after the yes |
| When did it arrive? **(new)** | `arrivedOn` | drawn for `problem` and `return` when no arrival is known. Hidden by CSS unless `damaged` or `wrong_item` is ticked (`form:has(:checked)`); a browser without `:has` shows it. Needed only for those two; the server checks |
| What happened | `text` | needed, 1 to 2,000 characters |
| Files | `files`, up to 5, **25 MB together** (M39) | "Up to 5 files, 25 MB together." JPG, PNG, WebP, HEIC, PDF. How the Worker takes them stands below |
| `nonce` | hidden | `order`, `token` and `for` stand in the form's own address, never in the body |

**Taking files** (C42 "Uploads"; one Worker serves every creator's page, so a few big forms may never fill its memory): 1 no `Content-Length`, or over 26 MB: 400 before anything is read · 2 order and token are read from the address and `options` is asked first; a refusal ends it there · 3 the body is read part by part, never with `formData()`; **one file at a time is gathered in memory**, up to what is left of the 25 MB, then its upload is opened with its real size (BuildBase asks for the size first), sent and ended, and the memory let go before the next part is read · 4 one upload at a time per order, and at most two in one instance; a form not finished in 60 seconds is ended, and its place is given back whatever happens. A third gets 503 with its text kept: "We can’t take files right now. Your text is still here." **(new)** **Try again**, "Send it without files" **(new)**. SB-05b's answers and SB-05c's messages take files the same way.

The reasons are the one list of M38, and no other word is sent:

| Words on screen | `kind` | `reason` |
|---|---|---|
| The files are missing or won’t open | problem | `not_working` |
| It isn’t what the page described | problem, refund, return | `not_as_described` |
| It didn’t arrive; for a service: It wasn’t delivered in time **(new)** | problem | `not_received` |
| It arrived damaged | problem, return | `damaged` |
| I got the wrong thing **(new)** | problem, return | `wrong_item` |
| {seller} missed our call | problem | `seller_no_show` |
| I was charged the wrong amount **(new)** | problem | `charged_wrong` |
| I bought it by mistake | refund, return | `by_mistake` |
| I changed my mind | refund, return, cancel | `changed_mind` |
| I can’t make it **(new)** | cancel, for a call | `cannot_attend` |
| Something else | all | `other` |

**Windows (M13), for reading only; the numbers come from `options`, never from this page:** damage or wrong item 14 days after it arrived · a parcel that never came from `arriveBy` (the day it should have come) until 30 days after it · not as described: a download 14 days from paid, goods from arrival, work from delivery, a call from its end · missed call 14 days after its end · a refund as long as the seller's policy at the sale, 14 days at least · sending back as many days as were sold with the line (`lines[].returnPolicy`, C10), whatever the seller has set since. After that only "Just a question", with 50's line for the window: "It’s more than 14 days since it arrived. The law where you live may give you more time. You can still ask {seller}." · "It’s more than 30 days since it should have arrived. …" · "It’s more than 14 days ago. …" · "It’s more than 14 days since the call. …" And before a parcel is due: "It should arrive by {arriveBy}. If it hasn’t by then, tell us here. Worried already? {Ask {seller}}" **(new)**

**Send to {seller}:** `POST /order/help`, then `POST /guest/{orgId}/orders/{id}/requests` (C10). Success: 303 to `/order?order&token&sent=1#request`, notice "{seller} has your request. They have until {deadline}. We’ll email {email}." and B-10.

| State | Words | |
|---|---|---|
| Empty box, no reason | "Tell {seller} what happened." · "Pick what fits best." **(new)** | 422, 1.3 |
| Too long | "Keep it to 2,000 characters." | text kept |
| File too big, wrong kind, too many | "{name} is too big. Your files can be 25 MB together." **(new)** · "{name} can’t be sent. Use a picture or a PDF." · "Add up to 5 files." **(new)** | text kept; files must be picked again, and it says so: "Pick your files again." **(new)** |
| Open already, same reason | C10 answers 200 with the live one | 303 to it, notice "You already asked for this on {date}. We added what you wrote." **(new)** After a no for the same reason it leads to that request, with **Ask again** and **Write to Levuche** |
| A no stands, but the reason is another one now (it came damaged) | C10 makes a new request, the old one ends | as Sent |
| Refunded in full · dispute open · tip · free | the rows of 50, SB-05a, from `REQUEST_REFUSED`'s `problem` | shown on step 1 or 2 in place of the form, with the way on they name |
| Site closing | "{seller} is closing their site but still answers for your order." **(new)** above the form | form works |
| Site closed for good | "{seller} closed their site, so your request comes to Levuche." **(new)** and the button **Send to Levuche** | the request is `escalated` at once (C10, `seller_closed`) |
| Didn't send (502, 503) | "That didn’t go through. Your text is still here." **Try again** | form kept |
| Too many | "You’ve asked several times today. Your last request is still open." **(new)** | link to it |

**Never shown:** a promise of a refund; the seller's phone; legal advice. **A11y:** choices are a `ul` of links; reason is a `fieldset`; the count of characters is a hint, not live.
**Tests:** `e2e/requests.spec.ts` (new): "a guest asks for a refund with scripts off" · "each choice shows only when it fits the order" · "a second ask joins the first" · "a request that fails to send keeps the text". "a refund asked too late stays in the list and says when it ended" · "part of the money can be asked for". `SW/order-help.test.ts`: "files over 25 MB together are refused before anything is sent" · "ten big forms at once: two run, eight get 503 with their text, and a creator’s page still answers" · "a wrong token is refused before the body is read" · "the size told to BuildBase is the file’s own" · "a sender of 1 KB a second is ended after 60 seconds and gives its place back" · "a request never moves money".

### SB-05b A request's status

Panel E on the order page, `id="request"`, card with a 1 px line; its presses go to `/order/request` (POST, with `do`).

| Files | `UI/organisms/order-help.tsx` (`RequestPanel`), `SW/order-help.ts` |
|---|---|

Layout: `{askedOnLine}` of 50 section 4.2, such as "You asked {seller} for a refund for {product} on {askedDate}." (bold) · state line · the last answer quoted · buttons · `<details>` "What was said" **(new)** with the whole history, oldest first, each with who and when.

Buttons are drawn from C10's `can`; the table says which words they carry. `why` and `openedVia` come with the request.

| `state` (C10, M37) | Line | Buttons |
|---|---|---|
| `open` | "Waiting for {seller}. They have until {deadline}, {n} days left." | Add to your request, Take it back (text links) |
| `open`, made by the system because a refund failed or a missed call wasn't answered (`openedVia: 'system'`) | bold line in place of "You asked …": "Your refund for {product} didn’t go through, so {seller} has to settle it. They have until {deadline}." **(new)** (50 section 4.2, "Opened by the system") · missed call: "{seller} missed your call, and you didn’t choose, so we asked them to refund you. They have until {deadline}." **(new)** | Add to your request. No Take it back: it would drop the claim to the buyer's own money |
| `open`, past 7 days | "{seller} hasn’t answered in 7 days." | **Write to Levuche** solid, Take it back (not when the system made it) |
| `waiting_buyer` | "{seller} asked you something. Answer by {closesOn}." and the message | **Answer** solid (box in place), Take it back |
| `accepted`, refund on its way | "{seller} said yes. {amount} is being sent back to you." **(new)** "Refunded" only once it has settled (M70) | none |
| `accepted`, a cancel with part of the money | "{seller} said yes. {product} is canceled, and {amount} of {total} is being sent back to you." **(new)** With nothing back: "… and no money comes back." | none |
| `accepted`, return, not sent yet | "{seller} said yes. Send it back by {returnBy}, or this request ends." **(new)** with the address, **Print the label** (outline, `/order/label`, never the 5-minute link itself), who pays, and "I’ve sent it" **(new)** with a tracking box (`do=sent`, C10 `/sent`; S-16a, B-23). For something damaged, wrong or not as described the seller always pays: with no label "Tell {seller} what it cost to send, and they pay you back." **(new)** Else, when the reason is the buyer's own, "What you paid for shipping isn’t part of the refund." **(new)** B-29 reminds 3 days before | **I’ve sent it** solid, Take it back |
| `accepted`, return, on its way or there | "It’s on its way back since {date}." **(new)**, then "{seller} has it since {date}, and has until {refundBy} to refund you." | none |
| `accepted`, `trouble: 'refund_failed'` | "{seller} said yes, but the refund didn’t go through yet. They’ve been told." **(new)** | none |
| `accepted`, new file, new parcel or new time, also with `trouble: 'not_done'` | "{seller} said yes. They’ll add it here." **(new)** | none |
| `declined` | "{seller} said no: “{answer}”" + "The law where you live may give you more time." | **Write to Levuche** outline · **Ask again** (once, for 30 days, `/reopen`) · text link "Send {seller} a message" **(new)** to SB-05c |
| `declined`, a return that came back and was turned down | "{seller} has your parcel and said no to the refund: “{answer}”" **(new)** | **Write to Levuche** solid, at once, no 7 days |
| `escalated`, `why: 'buyer'` | "You wrote to Levuche on {date}. We answer {email}. {seller} can still answer too." **(new)** No number of days is promised (O8) | Add something **(new)** (text link, `/reply`) |
| `escalated`, `why: 'not_done'` | "{seller} said yes but hasn’t done it, so Levuche is looking at it. We answer {email}." **(new)** | Add something |
| `escalated`, `why: 'seller_closed'` | "{seller} closed their site, so this came to Levuche on {date}. We answer {email}." **(new)** | Add something |
| `escalated`, with a question from Levuche | "Levuche asked you: “{note}” {seller} doesn’t see this or your answer." **(new)** | **Answer Levuche** **(new)** solid |
| `on_hold` (a real dispute, never an inquiry) | "On hold while your bank decides." | none |
| `resolved`, `refunded`, `returned` or `cancelled`, money settled | "{seller} said yes. {refund} went back on {date}."; by the bank’s or another refund, without the first sentence. Less than was asked: "Not what you asked for? {Get help with this order}" **(new)**, a new request for the same line (SB-05a) | none; the panel folds to one line after 30 days |
| `resolved`, `moved` · `redelivered` · `sent_again` · `settled` | "Settled on {date}." **(new)** and what was done: "You have a new time." · "The new file is above." · "A new parcel is on its way." **(new)** | none |
| `resolved` by Levuche (`agreed_buyer`, `agreed_seller`) | "Levuche looked at it: “{note}”", and once money has settled "{refund} went back on {date}." | none |
| `resolved`, `return_not_sent` | "Closed on {date}, because it wasn’t sent back by {returnBy}." **(new)** | **Get help with this order**, to a new request |
| `resolved`, `no_reply` | "Closed on {date}, because we didn’t hear from you." **(new)** | **Open it again** (30 days, once) |
| `resolved`, `declined` (30 days after a no) | "{seller} said no: “{answer}”" | none |
| `resolved`, `dispute_lost` | "Closed on {date}, because your bank gave your money back." **(new)** | none |
| `withdrawn` | "You took this back on {date}." | none. **Get help with this order** in K starts a new one |
| Unknown state | "Updated on {date}." **(new)** (31-data 4.0 rule 4) | none |

| Press | Step | Calls | After |
|---|---|---|---|
| Answer | box on the page, up to 2,000 characters, files as SB-05a | `.../requests/{id}/reply` | notice "Sent to {seller}." **(new)** |
| Add something, Add to your request | as Answer | `/reply` | notice "Sent to {seller}.", or once it stands with Levuche "Sent to Levuche." **(new)** |
| Take it back | own page: "Take back your request?" "{seller} stops working on it. You can ask again later." **Take it back** (solid), Keep it | `/withdraw` ("We email you that it’s taken back." **(new)** stands under the question) | the panel's `withdrawn`, and B-22 to the order's email with "I didn’t do this" |
| I didn’t do this (B-22) | `/order/undo-withdraw?order&token&request`, a page of its own: "Open your request again?" **(new)** "{seller} goes on with it, with at least 2 days to answer." **(new)** **Open my request again** **(new)** | `/undo-withdraw` (C10), not counted, for 7 days | "Your request is open again." **(new)** with **Make a new link** (3.7) beside it. Later: "The time for this is over. You can ask {seller} again from your order." **(new)** |
| Write to Levuche | own page: "Tell us what happened. We see your order, and what you and {seller} wrote to each other. We don’t see your card." box, **Send to Levuche** | `/escalate` | "We have your message. We’ll read what you both wrote and email {email}." No number of days (O8) |
| Open it again, Ask again | as Answer | `/reopen` | `open`, a new 7 days |

A 409 (`REQUEST_STATE_CONFLICT`): the page drawn afresh with "This changed while you were looking. Here’s how it stands now."
Several requests on one order: newest live one open, the others one line each.
**Every press made through the link that can hurt the buyer is told to the order's email:** take it back (B-22), "I’ll wait" and "I’ve sent it" (B-23), cancel and move (B-34, B-32), a new link (B-55), a new email (B-56b).
**Tests:** `e2e/requests.spec.ts`: "each state of a request says what’s next" · "take it back asks first" · "Write to Levuche comes after 7 days or a no" · "a request the system made says so and can’t be taken back" · "someone else’s take it back can be undone from the email" · "the label opens after an hour on the page" · "an answer to a request that just closed is refused and explained".

### SB-05c Messages on an order

| | |
|---|---|
| Address | part I on the order page (last 3); all of them at `/order/messages?order&token&before=` |
| Files | `UI/organisms/order-help.tsx` (`OrderThread`), `SW/order-help.ts`. The box is `SiteTextarea`, `OrderFilePicker` and `SiteButton`. Not ui's `MessageComposer`: that makes a WhatsApp, SMS or mail link, has no form and needs scripts (ui/src/molecules/message-composer.tsx:27-103) |
| Calls | C11 guest routes: thread, messages, read, attachments |
| Files | up to 5, 25 MB together with one message (M39), taken as SB-05a says. On a free claim none in its first 24 hours: "You can add files from tomorrow." **(new)** |
| Limits | 20 messages an hour per order, 10 a minute per visitor |

The part shows once a message exists or "Just a question" was chosen. Each message: name ("You" or {seller}, or "Levuche"), time, text, files. The buyer's are at the end side with `surface-2`, the seller's at the start side with a line; the name says who, not the side.

Above the box: "Only you, {seller}’s team and, if you ask for help, Levuche can read this. Don’t send card details or passwords." Through the link: "You’re writing as {emailMasked}. Your receipt’s link brings you back here."

| Control | Calls | After |
|---|---|---|
| Send | `POST /order/messages`, 4,000 characters at most (C11) | back to the thread, last message in view (`#last`), "Sent" |
| Attach a file | same form, limits of SB-05a | |
| Show older | `?before=` | 20 at a time |
| File in a message | `GET /order/message-file` to a five-minute link | "being checked" while its scan runs |

| State | Words |
|---|---|
| None yet | the box only, heading "Ask {seller} a question" **(new)**, "Nothing here yet. Ask {seller} anything about your order." |
| Not sent | "Not sent. Your text is still here." **Try again** |
| Read | "Read" under the buyer's last message once the seller read it |
| Can't be written to (blocked, closed thread) | "This conversation is closed. Need help?" **Get help with this order** (SB-05a). A blocked buyer reads the same (C29) |
| Can't load | "We can’t show your messages right now. Nothing is lost." **Try again** |
| Hidden by staff (C10) | "Hidden by Levuche" **(new)** in the message's place |
| Contact details hidden by BuildBase (`masked`) | "Part of this was hidden, because it held contact or card details." **(new)** |

Marked as read when a person opens the page (not a HEAD, prefetch or mail scanner: `isPerson`, SW/visitor.ts). No live updates: the page says nothing about being live; reload shows new ones.
**Never shown:** when the seller was last online, the team member's email. **Tests:** `e2e/requests.spec.ts`: "a guest and a seller write back and forth" · "a message that can’t be sent stays in the box" · "a mail scanner doesn’t mark messages as read".

---

## 5. Changing a booking, signing in, one seller's list

### SB-06 Cancel a booking

| | |
|---|---|
| Phase | 1 |
| Address | `/order/cancel?order&token&tz` on `<lv>` and on `levuche.page` |
| Files | `SW/order.ts:529`, `CMP/order-view.tsx` `ChangeView`, `UI/organisms/checkout.tsx` `OrderCancel` |
| Who | holder of the link, while BuildBase says `canCancel` |
| Title | "Cancel this booking? \| {seller}" **(new title)** |

**Stays:** "Cancel this booking?", product, when in both zones, what comes back in money, **Cancel booking** (outline in `text-site-danger`, never a solid red, creator's look has none), "Keep my booking".

| Press | Calls | Success | Failure |
|---|---|---|---|
| Cancel booking | `POST /order/cancel`, then the guest booking cancel | 303 to SB-05 in state "booking canceled", the money "being sent back" until it has settled (M70); B-34 to the buyer, S-03c to the seller | reasons on SB-05 as today (`COPY.order.call.note`): too late, started, not active, changed; busy SB-12 |
| Keep my booking | link to SB-05 | | |

| State | What it says |
|---|---|
| Full refund | "You get {amount} back to how you paid." |
| {seller} moved it (C36, M41): `cancelWhy: 'seller_moved'` | "{seller} moved this call, so you get all {amount} back." **(new)**, until the call starts, whatever the rule says |
| None | "You don’t get money back if you cancel. That was {seller}’s rule when you booked." **(new)** and, P3, "Ask {seller} for it instead" **(new)** linking to SB-05a `for=cancel` |
| Free call | no money line |
| Paid with a deposit | "{paid} comes back. The rest isn’t charged." **(new)** |
| The bank only asks (`inquiry`, M68) | as without it: canceling and its refund stay allowed |
| Opened when it can't be canceled | 303 to SB-05 with the note |
| Refund failed | SB-05's "canceled, refund failed" state; the seller gets S-08 |

**Changes:** works on levuche.page (D1); 429, 503, 403 drawn (D9); the address works for closed sites. **Never shown:** a question why. The reason is optional and lives in SB-05a. **Tests:** existing "a buyer moves a booking, cancels in time for the money back, and not after"; new `e2e/closed-site.spec.ts`: "a booking is cancelled from levuche.page/order after the site closed".

### SB-07 Move a booking

| | |
|---|---|
| Phase | 1 |
| Address | `/order/move?order&token&tz&from&day&slot`, on `<lv>` and on `levuche.page`; P3 `&why=missed` |
| Files | `SW/order.ts:601`, `CMP/order-view.tsx:220-278`, `UI/organisms/checkout.tsx` `OrderMove` |
| Title | "Move this booking \| {seller}" **(new title)** |

**Stays**, all of it: step 1 free times with "Booked now" on top; step 2 the new time beside the old one, **Move booking** (solid), Pick another time, "Keep my booking". Controls: day, time, zone, Earlier, Later as SB-02.

| State | Words |
|---|---|
| No other times | "No other times are open right now." and, P3, "Ask {seller} for another time" **(new)** to SB-05c |
| Taken | "That time isn’t free any more. Pick another." |
| Too soon | "That time is too soon to move to. Pick a later one." |
| Moved | SB-05 with notice "Your call has a new time." "We emailed you."; B-32, S-03b |
| Not allowed any more, moved too often | SB-05 with the note: "This booking can’t be moved here any more. Ask {seller}." · "You’ve moved this booking as often as you can. Ask {seller}." |
| Seller closing | moving stays allowed into free times until the last booked day; new times end with `closesAfter` |
| `why=missed` (P3, C55) | heading "Pick a new time" **(new)**, "{seller} missed your call on {date}." **(new)** in place of "Booked now"; the press posts `/order/missed` `do=move`; no limit on moves, no notice period. No free times: "No other times are open right now." and **Get my money back** |

**Tests:** existing in `e2e/calls-buy.spec.ts`; new "moving works on levuche.page/order"; `SW/calls.test.ts` "a move to a time just taken shows the times again".

### SB-08 Sign in at one seller

| | |
|---|---|
| Phase | 1 (drawn errors, words). `BUYER_ACCOUNTS` goes on in production in phase 1, **before** closing is switched on (M59): a buyer who lost the receipt of a closed site has no other way back |
| Address | `<lv>/access`, `<lv>/access/<link>`. On a creator's own domain GET: 302 to the same path at `<lv>`; a sign-in link never points to that domain (M65) |
| Files | `SW/account.ts`, `SW/serve.ts:943-1046`, `CMP/page-account-view.tsx`, `UI/organisms/buyer-area.tsx` `AccessRequest`, `LIB/buyer-access.ts`, `LIB/buyer-access-email.ts` (F7 look, A-02 words) |
| Who | anyone. Works for live, offline, paused, closing, closed and deleted-with-orders sites. Change: `SW/serve.ts:1454` no longer answers "removed" for these paths when the site ever sold (`first_order_at`) |
| Title | "Sign in \| {seller}" |

| State | Heading and words | Controls |
|---|---|---|
| Form | "See what you bought from {seller}"; intro; Your email | **Email me a link** `POST /access`; Back to {seller} (only when live) |
| Wrong email | "Type an email like name@example.com." | the same, 422, 1.3 |
| Sent | "Check your email" · "If you bought here, a link is on its way to {email}. It can take a minute. Look in your spam folder too." | Use another email |
| Sent, sixth ask in an hour | "We’ve sent the last few links already. Look for the newest one. It works for 15 minutes." **(new)**, said to anyone who asked that often, buyer or not. Fixes D27. `mayEmailLink` counts, by the hour: 5 asks from one visitor; for one address at one seller 10 emails, each with a new link, then none until the next hour; for one address over all sellers 20 (a `sent` row without the site). Links aren't kept, only their hash, so none can be sent a second time; every link sent works until it is used or 15 minutes old. So a stranger can neither keep someone out nor fill their inbox without end | Use another email |
| Nothing came (small text under Sent) | "Nothing came? You may have used another email. Or look for your receipt: its button opens your order." **(new)** | |
| Landing | "Sign in" · "Go on to see what you bought as {email}." | **Continue** `POST /access/<link>`, uses the link once, signs in 30 days, to SB-09 |
| Expired or used | "This link doesn’t work any more" · "It was used already, or it’s older than 15 minutes. Get a new one below." and the form | |
| Already signed in, opening `/access` | 303 to `/account` **(new)** | |
| Too many | SB-12 429 | |
| BuildBase or email down | the form's "sent" page is answered before asking (by design). If the mail fails, an alert goes to Levuche's team | |

Phase 2 adds under the form: "Bought from several sellers? {See all your purchases}" **(new)**, to buyer.levuche.com.
**Edge cases:** two links asked, both work until used or 15 minutes old; the link opened in another browser signs in there; cookie refused by the browser: after Continue the buyer is back at the form, with "Your browser didn’t keep you signed in. Allow cookies for this site, or open your receipt’s link." **(new)** (told by `?c=1` in the 303 to `/account` and no cookie there).
**Never shown:** whether the email is known. **Tests:** existing `SW/account.test.ts`; new "a sixth ask says so without telling who bought" · "signing in works on a closed site" · "a browser without cookies is told" · "30 asks for one address from 30 places send 10 emails, and the last one opens" · "the sign-in link of a site with its own domain points to levuche.page".

### SB-09 Your purchases at one seller

| | |
|---|---|
| Phase | 1, 2 |
| Address | `<lv>/account`, `?page=`. On a creator's own domain: 302 there |
| Files | `SW/account.ts:274`, `CMP/page-account-view.tsx`, `LIB/buyer-account.ts`, `CMP/fan-earnings.tsx`, `UI/organisms/buyer-area.tsx` |
| Who | signed in on this site (cookie `__Host-levuche_buyer`, this site only). Else 303 to SB-08 |
| Title | "Your purchases \| {seller}" |

```
| Your purchases from Maya Rao          h1 |
| Signed in as sam@example.com             |
| Not you? Use another email               |
| +--------------------------------------+ |
| | (icon) Download                      | |
| | Lightroom presets          [chip]    | |
| | $12.00 · Bought on 8 Dec 2026        | |
| | [        Get your files        ]     | |
| +--------------------------------------+ |
| Newer purchases      Older purchases     |
| Pages you share                      h2  |
| Bought from other sellers too? See ...   |
| Sign out                                 |
| <- Back to Maya Rao                      |
```

**Changes**

| # | What | Fixes |
|---|---|---|
| 1 | One drawing: extend ui's `BuyerAccount` with kinds `service`, `shipped`, `tip`, `other`, a money line, `state` "part-paid, partly-refunded, disputed, canceled, waiting", pager and a slot under the list. `CMP/page-account-view.tsx` keeps only the mapping and "Pages you share" | F9, F10 |
| 2 | Word for a paid service: "Service order", not "Custom work" | master 3 |
| 3 | Empty: "Nothing here yet. What you buy from {seller} with {email} shows here. Used another email? {Sign in with it}" (link: signs out, to SB-08). On `surface-2` with `text-site-text` | D28, F6 |
| 4 | P1: PayPal link "Set how you’re paid" goes to SB-20. P2: "See all your earnings" **(new)** to `https://buyer.levuche.com/earnings`. The fan's link is text to press and hold; no Copy button here (1.1) | D7 |
| 5 | P2: last line "Bought from other sellers too? {See everything in one place}". Never says that they have | |
| 6 | Chip: `mainStatus(order, 'person')` (20-design 2.5), the same function as SB-31, drawn as ui's `Badge`. P3: "Waiting for you" **(new)** when a seller wrote back; the button opens the order at `#request` | |
| 7 | Privacy: line "Delete or get a copy of your data" **(new)** to the buyer site's `/account` (P2), before that `levuche.com/contact` | D28 |

| State | Shows |
|---|---|
| Many | 20 a page, Newer and Older |
| BuildBase down | "We can’t show your purchases right now. Nothing is lost, and the links in your receipts still work." and **Try again**, 503 |
| Earnings can't load | the purchases, and `WORDS.share.busy` in its place |
| Signed out meanwhile, cookie old | 303 to SB-08 |
| Site closed | heading stays; line C of SB-05; no Back |
| Order wiped by a legal ask | not listed |

Order rows, buttons and their words by kind: `COPY` `BUYER_ACCOUNT_WORDS.open`. **Sign out**: `POST /account/sign-out`, 303 to SB-08; ends this site only.
**A11y:** each button's name adds the product. The fan's link is `select-all` text: no script to copy (D41): add "Open your earnings to copy it" **(new)** in P2, where a copy button exists.
**Never shown:** orders from other sellers, or that there are any.
**Tests:** existing; new `SW/account.test.ts`: "the list says service order, tip and shipped with their own button" · "an empty list offers another email" · "the last line never says there are other orders" · `e2e/free-claims.spec.ts` "21 purchases make two pages".

---

## 6. Programs, closed sites, errors, policies, reports, stop emails, joining

### SB-10 A seller's affiliate program, and its terms

| | |
|---|---|
| Phase | 1 (words) |
| Address | `<site>/affiliates`, `<site>/affiliates/terms` |
| Files | `SW/serve.ts:1951`, `SW/affiliate-page.ts`, `CMP/program-view.tsx`, `SW/render.tsx` `program`, `COPY` `PROGRAM_PAGE_WORDS` |
| Who | anyone while `OWNER_AFFILIATES` is on, the site is live and a program is open. Else SB-12 "no such page"; for a closed site SB-11 |
| Title | "Affiliate program \| {seller}"; terms "Terms for sharing this site \| {seller}" |

**Stays:** Back to {seller}; "Share {seller} and earn"; lead; a card per program (what you earn, rises, held days, approval or open, the rule to say so, **Join the program** to SB-20); who may join; **Read the terms**.
**Changes:** (6) What you earn says on what: "You earn {percent}% of each sale, after discounts, before tax and shipping." **(new)**, and when they're set "Paid once you have {minimum}." **(new)** and "A new PayPal email waits {hold} before we pay to it." **(new)** (1) "You’re paid through PayPal." always, whatever BuildBase lists; delete `ways.transfer`, `wise_export`, `manual` (D29). A program that offers no PayPal isn't shown. (2) The terms page passes `account` to the footer (SW/render.tsx:812). (3) With several programs each card's button is named "Join {program}" for screen readers. (4) `words` (F19). (5) Add "{seller} runs this program and pays for it from their own sales. Levuche sends you the money." **(new)**, so it's clear who owes it.

States: one, several, "This can’t be shown right now. Nothing is lost." (503, with **Try again**), terms unread (503 with Try again), none open.
**Never shown:** how many fans there are, or what they earn. **Tests:** `SW/owner-affiliates.test.ts`: "only PayPal is named as a way to be paid" · "the terms page keeps Your purchases in its footer"; `e2e/affiliates.spec.ts` stays.

### SB-11 Offline, paused, closing, closed, removed

| | |
|---|---|
| Phase | 1 |
| Address | any address of a site that isn't live, but those in the list below |
| Files | `SW/render.tsx:247-360` (`MISSING`, `Missing`), `SW/serve.ts:707, 1385, 1474-1530`; new `CMP/site-closed-view.tsx`; `COPY` new group `siteState` |
| Who | anyone |

**What keeps working at a site that isn't live** (fixes D1, D3, D16):

| Address | Offline, paused | Closing, closed | Deleted, ever sold | Deleted, never sold |
|---|---|---|---|---|
| `/order*` | yes | yes | yes | not found |
| `/access`, `/account` | yes | yes | yes | SB-11 |
| a policy's address | yes, with a line on top | yes | yes | SB-11 |
| `/buy/*`, `/affiliates`, pages, files | SB-11 | SB-11 | SB-11 | SB-11 |
| All of it on the creator's own domain | the same, but `/order*`, `/access*`, `/account*` go to `levuche.page` or `<lv>` (M65) | same | same | same |
| Report (SB-14) | yes | yes | yes | yes |

A site that ever sold can't be deleted any more (M8): "Deleted, ever sold" is only for old rows, and reads as closed. If someone pays a page of Stripe that was open while the owner deleted a site that hadn't sold, the site comes back as closing (31-data 4.2), and reads so here. The page goes by `closing_at` and `closed_at`, not by `status`: a site Levuche paused and its owner then closes reads "takes no new orders".

| State | Status | Title and heading | Words |
|---|---|---|---|
| Offline (owner) | 404 | "This site isn’t available right now" | "{seller} took it offline." + ever sold: "Bought something here? Open the link in your receipt, or {see your purchases}." |
| Paused by Levuche | 404 | the same | the same, without "{seller} took it offline." |
| Closing, from the first press of Close (M30, M32) | 410 | "This site takes no new orders" **(new)** | "{seller} is closing it. Bought something here? Your orders and files stay. Open the link in your receipt, or {see your purchases}." |
| Closed, once final | 410 | "This site is closed" **(new)** | "{seller} closed it. Bought something here? Your orders and files stay. Open the link in your receipt, or {see your purchases}." |
| Deleted, never sold | 410 | "This page was removed" | "Its owner removed it." |
| Handed over (P4), or open again with a new seller after a close (M92) | live | | nothing special; orders of the seller before keep that seller's name (3.1) |

**The same drawn page for closing and closed** (M30): same layout, same 410, from the first press; only the heading and its first sentence change when it is final, because "closed" is said only then (M32). Never "closes today" or "right away". The site's own pages aren't shown while it closes: half a site that can’t sell confuses, and orders are safe either way. The address stays the site's and is never given to anyone else (M31).

Layout (all): Levuche's look (`Missing`): logo, heading, words, **See your purchases** (solid; `<lv>/access`; P2: `https://buyer.levuche.com/`), "Questions about an order? Write to {seller} at {email}." when the site ever sold and has a contact, "Report a problem with this site" (new here), "Made with Levuche". For closing and closed sites the site's name shows above the heading in small text, never its pictures or links.

| Case | Behaviour |
|---|---|
| `BUYER_ACCOUNTS` off (dev, or production before step I1-07a) | no button; the words end at "Open the link in your receipt. If it doesn’t work, look for our newest email about your order, or write to {seller}." **(new)** With no contact: "or write to us at levuche.com/contact." Never the words "sign in" or "see your purchases" without a link |
| Owner undoes the closing within 30 days | the site is live again at once; nothing to change here |
| Search engines | 410 and `noindex` so it drops out. `/order*`, `/access`, `/account` and a policy's address keep answering 200 (M30) |
| Buy link of a closed site | the same page |
| Site on its own domain, closed | the domain keeps answering while it points here; else levuche.page |
| Database out of reach | today's last copy (SW/serve.ts:1245). A closed site clears its copies when it closes, so it never comes back to life |

**Never shown:** why Levuche paused it; that a bank or Stripe is involved; the owner's name if it isn't the page's name.
**Tests:** `e2e/closed-site.spec.ts`: "a closing and a closed site answer 410, say so on every address and lead to purchases" · "offline and paused sites tell buyers where their order is, with sign-in on and off" · "a site that never sold has no word about purchases" · "policies open on an offline and a closed site". `SW/serve.test.ts`: "closing clears the page’s kept copies".

### SB-12 Error pages

| | |
|---|---|
| Phase | 1 |
| Files | new `CMP/trouble-view.tsx` (`TroubleView`), `SW/serve.ts:871-893, 1009-1021, 1628-1632`, `SW/render.tsx` new `trouble`, `COPY` new group `trouble` |
| Fixes | D9, D34's buyer part |

`refused`, `slow` and `busy` answers from `serveOrder`, `serveApexOrder`, `serveAccount`, `serveBuy` and forms all go to `render.trouble`. In the site's look when the snapshot could be read; else `LEVUCHE_PAGE_THEME`. Same status codes and `Retry-After` as today. A `HEAD` and any address that isn't a page (`/order/file`, `/order/invoice` asked by a program without `Accept: text/html`) keeps an empty body.

Layout: heading, one line, one solid button, quiet links, footer. Title "{heading} | {seller}".

| Status | When | Heading | Line | Solid button | Quiet |
|---|---|---|---|---|---|
| 400 | a form that can't be read, too big | "That didn’t come through right" **(new)** | "Go back and send it again. If you added files, make them smaller." **(new)** | **Go back** to the form's own address | |
| 403 | posted from another site, or the browser hides where it came from | "This can’t be done from here" **(new)** | "Open the page again, then try once more. Nothing was changed or charged." **(new)** | **Open it**: the form's own address as a link, or SB-05 when the address holds an order's link | "Using a privacy tool? Turn it off for this site, or try another browser." **(new)** |
| 404 | no such page on a live site | "Page not found" | "There’s no page at this address." | **Go to {seller}** | "Looking for something you bought? {See your purchases}" **(new)** where on |
| 404 | order link | SB-05 "This link doesn’t open an order" | | | |
| 405 | an address opened the wrong way (typed in, or reloaded after a press) | never a page of its own: a GET on any POST-only path of 3.1 goes 303 to SB-05 with its link, `/buy/<id>/resend` to SB-04, `/account/sign-out` to SB-09. Any other method (PUT, DELETE): 405 with an empty body | | | |
| 410 | closing, closed or removed site | SB-11 | | | |
| 429 | too many tries | "Too many tries" **(new)** | "Wait a minute, then try again. Nothing is lost." **(new)** | **Try again** (GET address) | on a form: what was typed is in the form again (SB-01, SB-05a) |
| 500 | our fault | "Something went wrong" | "This page didn’t load. Nothing is lost." | **Try again** | |
| 502, 503 | BuildBase or the database is out of reach | "We can’t show this right now"; on `/order`: "We can’t show your order right now" **(new)**; `/account`: SB-09's; `/buy`: SB-01's | "Nothing is lost. Try again in a minute." and on `/order` "The link in your receipt still works." **(new)** | **Try again** | "Still not working? Write to {seller}" when known |
| 503 | a press while writes are paused by hand (`WRITES_PAUSED`, 40-infra 1.8: a restore or a move). Reading, downloads and every GET go on | "We’re putting something right" **(new)** | "You can still read your orders and open your files. What you pressed didn’t go through: nothing was changed or charged. Try again in a few minutes." **(new)** | **Go back** to the form’s own address; what was typed is kept where the form keeps it (SB-01, SB-05a) | |

**Rules:** Try again never repeats a payment: it's a link, never a form. `Retry-After` is a header only; the page doesn't reload itself. A POST that got 503 after BuildBase may have acted says "We couldn’t check whether that worked. Look at your order before you try again." **(new)** with **See your order**.
**Never shown:** codes (but the request id as "Code {id}, if you write to us", 50 section 6), stack traces, "BuildBase", "server", "database".
**Tests:** `e2e/trouble.spec.ts` (new): "each error on buy, order and sign-in is a drawn page with a way on" · "trying again after an error never pays twice". `SW/serve.test.ts`: "a program asking for a file gets no page".

### SB-13 Policies, and as they were when bought

| | SB-13a A policy now | SB-13b A policy as it was |
|---|---|---|
| Phase | 1 | 1 |
| Address | `<site>/<slug>` (such as `/refunds`). There's no `/policies/` folder in the code: `policies` is a reserved word (`app/src/lib/policies.ts:192`). Nothing moves | `/order/policy?order&token&kind=terms\|refund\|privacy\|shipping\|buying`, both places |
| Files | `SW/render.tsx` `policy`, `CMP/policy-view.tsx`, `SW/serve.ts` | new `SW/order-policy.ts`, `CMP/policy-view.tsx` |
| Who | anyone, in every state but "deleted, never sold" | holder of the order's link |
| Title | "{policy} \| {seller}" | "{policy} on {date} \| {seller}" |

**SB-13a changes:** opens on offline, paused, closing and closed sites (D16), from the last live version, with a line on top: "This site isn’t open. This is the policy as it last was." **(new)** and "{seller}’s site isn’t open, but their policies still apply to your order." No Back to {seller} then; "Your order" isn't linked, as we don't know which.
**SB-13b:** reads `order_origins.policies` for the hash, then the text by `readArchived(hash)` (C45): Levuche's own texts from `legal/<hash>.json`, sellers' policies from `policies/<hash>.json` (M81: kept only when an order was made under them), in `FILES`, then in the bucket `levuche-archive`, which no timer empties (M52). Shows "{Terms}, as it was when you bought" **(new)**, "You bought {product} on {orderDate}.", title, text, "{See today’s version}" (when it's another version and the site is live), "Back to your order". `kind=buying` is Levuche's "Buying from a creator" of that day.

| State | Words |
|---|---|
| Not kept (an order from before phase 1): the version that was live on the day of the order is known | that version, with "This is what the site said on {date}." **(new)** (C45) |
| Not even that | today's policy, with "We don’t have a copy from the day you bought. This is today’s version." **(new)** |
| Policy was only a pasted link | "{seller} linked to a page of their own for this, so we don’t have a copy." **(new)** and the link, if it's `https` |
| Our staff removed that text on a proven request (it held someone's address, M81) | "This text was removed. Ask {seller} for a copy, or write to us at levuche.com/contact." **(new)** with {See today’s version} when there is one |
| Archive out of reach, or the text's hash is wrong | SB-12 503 with "We can’t show this text right now" **(new)**; never a newer text in its place |

**Never shown:** another seller's text; draft versions. **Tests:** `SW/order-policy.test.ts` (new): "an order shows the policy of its own day after the seller changed it" · "a wrong token shows none"; `e2e/closed-site.spec.ts` as SB-11.

### SB-14 Report a site

| | |
|---|---|
| Phase | 1 |
| Address | `https://app.levuche.com/report/<handle>?page=&reason=order&order=&done=`. `reason=order` ticks the reason below and `order` (8 letters or numbers) fills the field: SB-05 K sends people here with both |
| Files | `app/src/app/report/[handle]/page.tsx`, its `actions.ts`, `app/src/lib/` `reportableSite`, `REPORT_REASONS` |
| Who | anyone, no sign-in. Look: `PageShell` |
| Title | "Report a site \| Levuche" |

**Stays:** address, reasons (radio), details (optional), **Send report**. The limit is once a day per site, visitor **and order number**, so a second order's report isn't swallowed.
**Changes (D3):** (1) `reportableSite` accepts offline, paused, closing, closed and deleted sites; only a handle never used says "There’s no site at {address}, so there’s nothing to report." **(new)**. (2) New reason "I bought something and there’s a problem" **(new)**. Choosing it (or always, as there are no scripts to react) shows a line above the button: "Your order’s own page is the fastest way: open the link in your receipt. Site gone, or no answer? Tell us here, with your order number." **(new)**. (3) Optional field "Order number (optional)" **(new)**, 8 letters or numbers, kept with the report for SS-29. (3a) With that reason, an optional field "Your email, if you want an answer (optional)" **(new)**, kept as `contact_email` for as long as the report (31-data 4.2). Without scripts both fields stand on the page always, under the line of (2). (3b) New reason "A product looks suspicious" **(new)**. (4) Fields use `app-ui` `Radio`, `TextArea`, `TextField` (M27), `h1` without `font-semibold` (F33). (5) "← Back to {seller}" only when it's live; else one line on top: "This site isn’t open right now. You can still report it." **(new)**

| State | Words |
|---|---|
| Sent | today's `DONE` words. With the order reason and an email: "We’ll read it and answer {email}." **(new)**; without an email: "We’ll look at it, but we can’t answer you without an email." **(new)** |
| Again today, too many, no reason | today's `DONE` words |
| Email typed wrong | "Type an email like name@example.com." |
| Didn't save | "That didn’t go through. Your text is still here." **Try again** |

**Never shown:** who reported, how many reports there are. **Tests:** `e2e/report.spec.ts`: existing three; new "an offline and a closed site can be reported" · "a report about an order keeps its number and email" · "two orders at one site can both be reported on one day" · "the order page fills the reason and number in".

### SB-15 Stop emails

| | |
|---|---|
| Phase | 1 (small), 2 (link) |
| Address | `https://app.levuche.com/stop-emails/<code>` |
| Files | `app/src/app/stop-emails/[code]/page.tsx`, `actions.ts`, `COPY` `newsEmail.page` |
| Who | whoever has the email's link |
| Title | "Stop emails \| Levuche" |

**Stays:** "Stop emails from {seller}?", "You’ll still get receipts and anything about your orders.", **Stop these emails** (POST, so a mail scanner stops nothing), done, already stopped, test link, unknown link.
**Changes:** the stop is written by seller (`seller_email_stops`, M25); works for closed sites; `h1` weight (F33); failure state "That didn’t save. Try again." **(new)**; accepts the mail app's own one-press unsubscribe (`POST` with `List-Unsubscribe=One-Click`) and answers 200 with no page; P2: "See everyone who emails you" **(new)** to `https://buyer.levuche.com/account?at=news` (a part after `#` would be lost at sign-in). A second stop after a new yes counts again: the newest date wins. A link in an old email still stops it, also after the stops were rewritten by seller (31-data 4.3, `legacy_email_stops`).
**Never shown:** the buyer's address; other sellers' names. **Tests:** `e2e/buyer-emails.spec.ts`: existing; new "a stop holds after the seller changes the site’s address" · "one press in the mail app stops them".

### SB-20 Join a program

| | |
|---|---|
| Phase | 1 (repairs), 2 (earnings leave) |
| Address | `https://app.levuche.com/affiliates/join/<program>?said=`. F-16 leads a fan of one program here, a fan of several to SB-33c |
| Files | `app/src/app/affiliates/join/[programId]/page.tsx`, `actions.ts`, `fan-controls.tsx`, `how-paid.tsx`; `COPY` `FAN_AFFILIATE_WORDS`; `CMP/site-footer.tsx` |
| Who | anyone reads. Joining needs BuildBase sign-in with an email. The site's own team can't join. Buyers and fans never see the dashboard from here |
| Title | "Share {seller} and earn \| Levuche" |
| Fixes | D7 (P2), D12, D13 (with F-03), D14, D29, D30, F1, F13, F14 |

Order of parts, all states: ← Back to {seller} (only when live), heading, the state's part, program card, who may join, signed in as and Use another email, footer.

| State | Shows | Controls | Change |
|---|---|---|---|
| Signed out | lead, card with every fact SB-10 shows of the program: percent, on what, the hold, the least amount, the wait of a new PayPal email | **Join with your email** to BuildBase sign-in and back | |
| Signed in, not joined | terms folded, 18+ box, own code (optional) | **Agree and join** (`joinProgram`), "Joining…" | `SiteInput` for the code (F13), box `size-5.5 accent-site-button` in a 44 px row (F14) |
| Guest creator (no email) | "Your page isn’t saved with an email yet. Add your email first, then come back to join." | **Add your email** **(new)** to the app's Save my page, back here after | D12 |
| Invited | "{seller} invited you to share their site and earn." | Agree and join | |
| Asked, waiting | "You asked to share {seller}" + "{seller} says yes to each person. We’ll email {email} when they answer." | none | the email F-03 now carries the link (D13) |
| In | link, **Copy your link**, rule on saying so; P1: earned and "How you’re paid"; **P2: those two go; in their place **See your earnings** (outline) to `https://buyer.levuche.com/earnings`**, and "One PayPal email for every program. {Set it on your earnings page}" to `/earnings/paypal` | | D7 |
| **In, terms changed** (P2; a newer version than the one in `fan_agreements`, not paused yet) | first in the page: "The terms for sharing {seller} changed on {date}" **(new)** "Read them and agree by {agreeBy}, or your link stops counting." **(new)** "What’s different: {changes}" **(new)**; the terms open, not folded; the box "I’m 18 or older and I agree to the terms for sharing these sites." **(new)**, unticked, the same sentence as on SB-33c because it is what is stored; then the parts of "In". Several programs under the same terms: "This is for {n} sellers you share: {list}. One press agrees for all." **(new)** | **Agree and go on** **(new)** (`agreeFanTerms`, below) | M80 |
| **Paused until they agree** (P2, `pausedFor: 'terms'`) | "Your link is paused, because you haven’t agreed to the new terms. Agree, and new sales count again." **(new)**; terms, box, as above | **Agree and go on** | |
| Agreed just now | "Thanks. Your link goes on." **(new)**, with several "Thanks. Your links go on." **(new)**; then the parts of "In" | | |
| Paused by the seller (`pausedFor: 'seller'`) | reason, earned, P1 PayPal box | | |
| Removed | "You’re no longer in this program, so new sales don’t count." + when a share is unpaid: "You have {amount} that isn’t paid yet. Keep your PayPal email up to date." | P1: the PayPal box **stays** while anything is held or ready (`how-paid.tsx:33`); P2: link to the buyer site | D14 |
| Said no **(new state)** | "{seller} said no this time." from F-04 | none | |
| Let back by the seller (`ended`, `mayJoin: true`, C35) | "You can ask to join again. What you lost before stays lost." **(new)**, terms, box | **Ask to join** **(new)** | |
| Program closed, site offline or closed | "This program isn’t open, so new sales don’t count. What you earned so far is still paid." (without the least amount once it has ended for good, M99) | earnings as above | |
| Not live, not in | "This link isn’t open right now. Ask the person who sent it for a new one." | none | in `LEVUCHE_PAGE_THEME` (F1) |
| BuildBase down | "This can’t be shown right now. Nothing is lost." | **Try again** **(new)** | D34 |
| Refusals after a press | own page, bad code, code taken, closed, failed | form again, `role="alert"` | |
| Signed in as a member of the site's team | "You help run this site, so you can’t join its program." shown **before** the form **(change)** | | |

**Agreeing to new terms** (M80, C57). The press `agreeFanTerms` needs the app's own sign-in and the ticked box. It writes one `fan_agreements` row for **every** program of this person whose program runs under the same terms version, then asks BuildBase to resume each row paused for `terms`; one paused by its seller stays paused. If a newer text was published between reading and pressing, nothing is written and the page shows the new one: "The terms changed while you were reading. Read them again, then agree." If resuming fails, the agreement stands, the page says "Thanks. Your link starts again within an hour." **(new)** and C51 does it. The same press exists on the buyer site at `/earnings/terms` (SB-33c), with the same words and effect; whichever comes first counts for both.

**Footer (D30):** `SiteFooter` with the site's policies, Report, Levuche's Terms and Privacy; for a site not live `LevucheFooter`.
**Way paid:** "You’re paid through PayPal." only (D29).
**Set here:** joining stays in the app in phase 2, with the app's sign-in, as the master says. BuildBase's hosted page usually carries the sign-in over to the buyer site, INFERRED; if it doesn't, the fan signs in once more there.
**Never shown:** the buyer behind a sale, other fans, the dashboard's menu.
**Tests:** `e2e/affiliates.spec.ts`: existing four; new "a guest creator gets a way to add their email" · "a removed fan with an unpaid share can still give a PayPal address" · P2 "a fan of three sellers agrees once, and all three links count again" · P2 "a link its seller paused stays paused after agreeing" · P2 "a fan let back can ask to join" · "the join page has Privacy and Report" · P2 "a fan who joined is sent to their earnings on the buyer site".

---

## 7. The buyer site: frame, routes, rules (phase 2)

`https://buyer.levuche.com` (dev `https://buyer-dev.levuche.com`), a new Worker `levuche-buyer` (M4). It **lists and links**. It never sells, searches products, shows adverts or draws an order (M2, M22).

### 7.1 Files to create

| File | Holds |
|---|---|
| `app/buyer/wrangler.jsonc`, `app/buyer/tsconfig.json` | 40-infra.md |
| `BW/worker.ts` | routing, headers, limits, `/_health`, nothing else |
| `BW/routes.ts` | the table 7.3 as data; a test reads it |
| `BW/session.ts` | seal and open `__Host-levuche_account` (AES-GCM), sign-in cookie, clear |
| `BW/buildbase.ts` | one `call(path)` with a **fixed list** of allowed paths; any other throws |
| `BW/stores.ts` | service binding `STORES` (`StoreDirectory`, C40): name, picture, address, state. `NEWS` (`BuyerNews`, C40, M50): the news list and Stop (SB-35). `FAN_TERMS` (`FanTerms`, C57): terms that wait and agreeing (SB-33c). `STORE_SESSIONS` (`StoreSessions`, C58): ends sign-ins at the sellers' addresses (SB-35). P4, built when asked for (M96): `STORE_DOOR` (`StoreDoor`): one tap into a store |
| `BW/render.tsx` | the HTML document, theme attribute, title |
| `BW/buyer.css` | Tailwind with the `--lv-*` tokens, built like `SW/site.css` |
| `BW/buyer.js` | the one script, under 3 KB, served as a file of our own at `/buyer.js` (`script-src 'self'`, M33): Copy, "Working…" on a pressed button, offline line. It sets `data-js` on the page, and buttons that need it stay `hidden` until then. It only adds comfort: everything works without it. `build-css.mjs` copies it to `generated/buyer.js.txt`, because a `.js` import would run in the Worker |
| `BW/assets.ts` | `/buyer.js`, `/site.webmanifest`, icons, `robots.txt`, `share.png`: exports `asset(url, build)`, imported as text or bytes, sent with their type (40-infra 3.1 to 3.3) |
| `CMP/buyer-site/*.tsx` | `frame`, `front`, `purchases`, `sellers`, `earnings`, `earnings-history`, `fan-terms`, `paypal`, `account`, `delete-account`, `delete-files`, `requests`, `signed-out`, `trouble` |
| `app/src/lib/buyer-site/words.ts`, `status.ts`, `money.ts` | the buyer site's words (50 section 7.1 says where they live); `status.ts` only calls `mainStatus` and `statusLook` of `LIB/statuses.ts`; totals by currency |

**From `app-ui`, drawn on the server:** `Button`, `ButtonLink`, `TextField`, `TextArea`, `Checkbox`, `Radio`, `Card`, `CardHeader`, `Metric`, `ListRow`, `Avatar`, `StatusChip`, `CountBadge`, `Banner`, `EmptyState`, `SubMenu`, and the new shared parts of 20-design 4.3: `PurchaseRow` (`app-ui/purchase-row.tsx`), `EarningsTotals`, `PlainAddress`, `OpenItemsList`, `FormErrors`, `DeadlineLine`. No second drawing of any of them here. Before phase 2 `button.tsx`, `list-row.tsx` and `sub-menu.tsx` lose `next/link` (M27, phase 0): they take the link component from a small context whose default is a plain `<a>`; the app gives it Next's.
**Not used here**, because they need scripts: `Dialog`, `Menu`, `Toast`, `Tip`, `Tabs`, `Switch`, `SegmentedControl`. In their place: a page of its own that asks first, a plain link, a `Banner` on the next page (`?done=<word from a fixed list>`), radio buttons with **Save**.

### 7.2 Frame

```
phone 390                                 computer 1280
+------------------------------+  +----------------------------------------------------------+
| (icon) Levuche          (SA) |  | (icon) Levuche                    sam@example.com  (SA)  |  52 px (48)
+------------------------------+  +----------------------------------------------------------+
| [Banner, at most one]        |  | Purchases   |  [Banner, at most one]                      |
| Your purchases          h1   |  | Sellers     |  Your purchases                       h1   |
| Signed in as sam@...         |  | Requests  2 |  ...                                        |
| ...                          |  | Earnings    |                                             |
|                              |  | Account     |   content, up to 1200 wide;                 |
| footer                       |  |  232 px     |   forms up to 560                           |
+------------------------------+  |             |  footer                                     |
| Purch. Sellers Req. Earn. Acc|  +----------------------------------------------------------+
+------------------------------+
 60 px + safe area, fixed
```

| Part | Component | Rule |
|---|---|---|
| Skip link | "Skip to the page" **(new)** | first in tab order |
| Header | new `BuyerFrame` | logo links to `/purchases` (signed out `/`). Right: email (from 768) and `Avatar`, one link to `/account`, named "Your account, {email}" |
| Menu | `SubMenu` 232 px from 1024 (its group title becomes optional; there's one group here); a row of links under the header from 768 to 1023; bottom bar under 768 with 20 px icons and words | **Purchases · Sellers** (only once SB-32 is built, M96) **· Requests** (P3) **· Earnings** (only if they ever joined a program) **· Account**. `aria-current="page"`, marker in `lv-primary`. `CountBadge` on Requests: requests that wait on the buyer (`waiting_buyer`, a question from Levuche, a return to post, a late parcel or missed call to answer) plus unread messages, at most "9+" |
| Content | `<main id="main">` | lists `max-w-app-content`, forms `max-w-app-form` |
| Title | `font-app-display text-app-display`, one `h1` | tab: "{screen} \| Levuche" |
| Banner | `Banner`, the most urgent of: result of the last press, account goes on a date, new terms to agree to, payment came back, add or confirm your PayPal email, offline | |
| Footer | Privacy · Terms · Buying from a creator · Help · "© {year} Jagodana LLC. Levuche is a product managed by Jagodana LLC." | `text-app-small text-lv-text-3`, links 44 px on touch |

**Look:** Levuche app look, light and dark, no creator colors but the seller's picture. The choice is the cookie `__Host-levuche_theme`, `light` or `dark` (M33, 20-design 1.4, one year); missing means the device's: the CSS has a `prefers-color-scheme` copy of the dark block.
**Pictures:** a seller's picture at 40 px square, `?w=400`, `loading="lazy"`, `width` and `height` set; `Avatar square` with initials when there's none or it fails. Never a product's picture (M85).
**Manifest:** `<link rel="manifest" href="/site.webmanifest" crossorigin="use-credentials">`, else Cloudflare Access answers it with a redirect on dev.
**Language:** English at first, `lang="en"`; names and titles in `<bdi>`.

### 7.3 Routes

"In" means a valid session. Signed out on such an address: 303 to `/?next=<address>`. `next` is accepted only from a fixed list of paths (`/purchases`, `/sellers`, `/earnings`, `/earnings/paypal`, `/earnings/history`, `/earnings/terms`, `/account`, `/account/data`, `/account/delete`, `/account/delete/files`, `/account/sign-out-everywhere`, `/requests`, `/open/<order id>`, 1 to 64 letters, digits, `-` or `_`, M97), so no one can send people elsewhere. Of a query only these pairs are kept, each with its path: `/purchases?kind=download`, `/open/<id>?to=request`, `?to=messages`, `/account?at=news`. Nothing after a `#` survives a sign-in, so no link in an email has one.

| Address | Method | In | Screen or act | BuildBase call | Limit |
|---|---|---|---|---|---|
| `/` | GET | no | SB-30; signed in: 303 `/purchases` | none | page |
| `/sign-in` | GET | no | sets `__Host-levuche_signin` (state, `next`; 10 minutes, sealed), 303 to the hosted page. PKCE only once BuildBase takes it together with a client secret (M35); until then `state` and the secret are enough | `POST /api/v1/auth/request` | sign-in |
| `/api/auth/callback` | GET | no | checks state, asks that the session's `access` is `buyer`, seals it, 303 to `next` | `POST /api/v1/auth/token`, `GET /public/session` | sign-in |
| `/sign-out` | POST | in | clears the cookie, then 303 `/signed-out`; with `again=1` to `/sign-in` | `POST /public/logout` | change |
| `/signed-out` | GET | no | SB-38 | none | page |
| `/purchases` | GET | in | SB-31 | `GET /public/me/orders?status=held` (C8) | page |
| `/open/<order id>` | GET | in | 303 to the order's own page (SB-05). `?to=request\|messages` adds the part (P3). The address BuildBase gives must be the door `levuche.com/order`, or stand on `levuche.page` or below it (M65, M91), else SB-39 404 | `GET /public/me/orders/{id}` for `orderUrl` (C8) | file |
| `/open/<order id>/file/<grant>/<file>` | GET | in | 303 to the file for five minutes, from SB-36's files page | `POST /public/me/holdings/{grant}/downloads` | file |
| `/open/<order id>/work` | GET | in | 303 to `/order/work` with the order's link: the finished file of a service | `GET /public/me/orders/{id}` | file |
| `/open/<order id>/invoice` | GET | in | the whole invoice, for its signed-in buyer (M64) | `GET /public/me/orders/{id}/invoice.pdf` | file |
| `/go/<workspace id>` | POST | in | Built when asked for (M96). P4, FL-23: one tap into a store. Answers a page of ours, never a redirect of the form (M49), drawn in SB-31 | `STORE_DOOR.open({ session, workspaceId, place })` (C40) | change |
| `/sellers` | GET | in | SB-32, built when asked for (M96); until then 303 to `/purchases` | `GET /public/me/sellers` (C8) | page |
| `/earnings` | GET | in | SB-33 | `GET /public/me/affiliates/summary` (C15) | page |
| `/earnings/history` | GET | in | SB-33b | `GET /public/me/affiliates/commissions`, `/payouts` | page |
| `/earnings/paypal` | GET, POST | in | SB-34; POST with `do=save\|resend\|keep\|retry\|details` | C14, C56 | page, change |
| `/earnings/paypal/confirm?p=<payee id>&token=` | GET, POST | no | SB-34, the link in F-10: GET draws one button, POST confirms | `POST /guest/{orgId}/payout-destination/confirm { payeeId, token }` (C14) | page, change |
| `/earnings/paypal/stop?p=<payee id>&token=` | GET, POST | no | SB-34, "This wasn’t me" in F-11a and F-11b: GET draws one button, POST stops | `POST /guest/{orgId}/payout-destination/stop { payeeId, token }` (C14) | page, change |
| `/earnings/terms` | GET, POST | in | SB-33c: new terms, one press for all programs under them (M80) | `FAN_TERMS.due`, `.agree` (C57) | page, change |
| `/earnings/news` | POST | in | F-07 on or off, all programs in one form (`on=<affiliate id>` once for each ticked box) | `PUT /public/me/affiliates/notices`, one call for all (C35) | change |
| `/account` | GET, POST | in | SB-35; POST saves the name | `GET`, `PATCH /public/profile`, `GET /public/sessions`, `NEWS.list` | page, change |
| `/account/appearance` | POST | no | sets `__Host-levuche_theme` | none | change |
| `/account/news/stop` | GET, POST | in | asks, then stops one seller's news | `NEWS.stop` (C40) | change |
| `/account/sessions/<id>/end` | POST | in | ends one device; built when asked for (M96) | `DELETE /public/sessions/{id}` | change |
| `/account/sign-out-everywhere` | GET, POST | in | asks, then does. A-03 leads here | `STORE_SESSIONS.endAll` first, then `POST /public/logout {all:true}` (C58): once signed out, nobody could prove which stores to end | change |
| `/account/links/replace` | GET, POST | in | P3: new links to all orders (C58) | `POST /public/me/orders/links/replace-all` | change |
| `/account/data` | GET, POST | in, and signed in recently | POST asks for a copy; GET shows how it stands and opens the file (A-12 leads to `/account`) | `GET`, `POST /public/me/export`, `GET …/{id}/link` (C21); 403 `reauth_required`: as SB-34 | 1 a day |
| `/account/delete`, `/account/delete/cancel` | GET, POST | in | SB-36 | C19, C21 | change |
| `/account/delete/files` | GET | in | SB-36's files page | `GET /public/me/orders?hasFiles=true` (C8), `GET /public/me/holdings` | page |
| `/account/emails/add`, `/confirm`, `/<id>/main`, `/<id>/remove` | GET, POST | in | SB-40, P4, built when asked for (M96) | C16 | change |
| `/account/emails/undo?u=<row id>&token=` | GET, POST | no | SB-40, the link in A-06 and A-07, P4, with SB-40 | `POST /guest/{orgId}/account-email/undo { id, token }` (C16) | change |
| `/requests` | GET | in | SB-37, P3 | `GET /public/me/requests`, `/threads` | page |
| `/_health` | GET | no | yes or no per setting, never values | none | page |
| `/api/csp-report` | POST | no | one log line, with the blocked address's host and the rule's name only; body 8 KB at most | none | change |
| `/robots.txt`, `/buyer.js`, `/share.png`, icons, `/site.webmanifest` | GET | no | files. No `/assets/…` address: nothing would answer it | | |
| anything else | | | SB-39 "Page not found" | | page |

**Redirects:** `/orders`, `/library`, `/order` to `/purchases`; `/stores` to `/sellers`; `/affiliates` to `/earnings`; `/login`, `/signin` to `/sign-in`; `/settings` to `/account`. All 302. An old `/order?order&token` typed on this host goes to the door `levuche.com/order` (3.1) with the same query, so a copied link still opens.
**Methods:** a GET on a POST-only address goes 303 to its screen. A POST from another origin: 403 drawn (Origin must be exactly this site; `same-site` isn't enough, app.levuche.com is the same site).
**HEAD** as GET with no body, by one line in `answer()`.

### 7.4 Rules

| Rule | How |
|---|---|
| The order's token never stands in this site's HTML | rows link to `/open/<id>`; the token appears only in the redirect. So a saved page, a screenshot or an extension that reads links gets no key. Set here |
| Session ended (401 from BuildBase) | clear the cookie, 303 `/?next=…&why=ended`: "You’ve been signed out. Sign in again and you’ll come back here." |
| Creator's cookie `bb-session-id` arrives with each request | never read, logged or passed on. A visitor with only that is signed out |
| 403 `CLIENT_NOT_ALLOWED` | a bug: SB-39 500 words, one log line |
| Money | `formatMoney` everywhere (1.5); each order in its own currency; sums never mix currencies |
| Dates | `buyerDate` (1.5): "8 Dec 2026" in rows, lists and tables, "8 December 2026" in sentences; times in the visitor's zone (`cf.timezone`), named |
| Lists | Purchases and history: 20 (25) a page, `?page=`, Newer and Older links; the number is 1 to 9999, else 1. Sellers, requests and messages are new lists: they answer `{ docs, next }` and take `?after=` (M86), with **Show older** alone. No total above 1,000 is ever shown |
| Forms | 1.3 holds here too, with `Banner tone="err"` as the error box and `TextField error` |
| After a press that worked | 303 to a GET with `?done=`, drawn as `Banner tone="ok"`, focused (1.3) |
| Offline | `buyer.js` shows "You’re offline. What’s here may be old."; without scripts the browser's own page |
| Headers | `no-store`, `noindex`, `Referrer-Policy: same-origin`, CSP of 40-infra 3.6, with `script-src 'self'` and `manifest-src 'self'` (M33) |
| `<title>` and addresses | never hold an email, a product or an amount |

### 7.5 One failure, one set of words

| What fails | Shows |
|---|---|
| Orders | "We can’t show your purchases right now. Nothing is lost, and the links in your receipts still work." **Try again** (link), 503. Never an empty list, never an old one (M34) |
| `STORES` | the list, with BuildBase's own name for the seller and initials for the picture; no "Visit {seller}" links |
| Earnings | "We can’t show this right now. Nothing is lost." **Try again** |
| One part of Account | `Banner tone="err"` in that card only |

C8 is one call for all sellers, so "one seller's list can't load" can't happen and isn't built.

### 7.6 Tests for the whole site

| Test | File |
|---|---|
| "every address in the table answers as it says, signed in and out" | `app/buyer/src/routes.test.ts` |
| "only allowed BuildBase paths can be called" | `app/buyer/src/buildbase.test.ts` |
| "a creator’s session is signed out here" · "a buyer’s session is refused on creator routes" (C9) | `app/buyer/src/session.test.ts`, `e2e/buyer.spec.ts` |
| "next never leaves this site" | `app/buyer/src/routes.test.ts` |
| "no token, email or amount in titles, logs or links" | `app/buyer/src/render.test.ts` |
| "every screen works with scripts off", "holds together at every width, light and dark", "passes the accessibility check" | `app/e2e/buyer.spec.ts` (new), `layout.spec.ts` |
| "after deploy the front page loads with no CSP error" | `app/e2e/deployed/buyer.spec.ts` (new) |

---

## 8. The buyer site's screens

### SB-30 Front, and signing in

| | |
|---|---|
| Phase | 2 |
| Address | `/`, then BuildBase's hosted page at its own address |
| Files | `CMP/buyer-site/front.tsx`, `BW/session.ts`; hosted page: settings only (40-infra.md, 20-design.md 7) |
| Who | signed out. Signed in: 303 to `/purchases` |
| Title | "See what you bought \| Levuche" |

```
| (icon) Levuche                                   |
|                                                  |
|   See what you bought                       h1   |
|   Your orders and files from every seller on     |
|   Levuche, in one place. If you share sites to   |
|   earn, your earnings are here too.              |
|   [            Sign in             ]  primary    |
|   Use the email you bought with. We send you a   |
|   code, so there's no password.                  |
|   By signing in you agree to Levuche's Terms ... |
|                                                  |
|   No sign-in needed for one order: open the      |
|   link in its receipt.                           |
|   Have a site of your own? Open your dashboard   |
| footer                                           |
```

**Set here:** no email box on this page. BuildBase's hosted page asks for it and the code; a second box would ask twice, and an address with an email in it isn't wanted. 50's words for the email and code steps (SB-30) go into the buyer client's own words in the BuildBase console.

| Control | To | |
|---|---|---|
| Sign in | `/sign-in?next=` | "Working…" **(new)** with the script |
| Open your dashboard | `https://app.levuche.com` | |

| State | Where | Words |
|---|---|---|
| Signed out while using it | `?why=ended` banner info | "You’ve been signed out. Sign in again and you’ll come back here." |
| Email is in trouble (switch `EMAIL_TROUBLE`) | under the button | "Our emails are slow right now, so your code may take longer. The links in your receipts still work." **(new)** |
| Came for one order | `?next=/open/..` | "Sign in with the email that order came to." **(new)** |
| Came to be paid, or from any F- email | `?next=/earnings…` | "Sign in with the email you joined with." **(new)** |
| Bad email, code step, wrong, old, too many, not sent, blocked | hosted page | 50, SB-30 |
| Someone is still signed in on the hosted page (a shared computer, a creator) | hosted page, before anything opens | "Continue as {email}?" with **Continue** and "Not you? {Use another email}" (50, SB-30). Needed before phase 2 is live (60's UN-09): without it a shared computer opens someone else's purchases |
| Came back with an error or a wrong state | banner err | "That sign-in didn’t finish. Try again." **(new)**; nothing else is said |
| Pressed Back after signing in | | 303 to `/purchases` |
| Browser refuses cookies | after the callback, no cookie on the next page | "Your browser didn’t keep you signed in. Allow cookies for this site, then try again." **(new)** |
| Guest or agent account of BuildBase | callback | not allowed for this client; the "didn't finish" banner |

First sign-in: BuildBase joins older guest orders with that email by itself. SB-31 says once "We found {count, plural, one {1 order} other {# orders}} made with {email}.", from `joined` in C8's first answer; 0 or missing: no line.
**Never shown:** whether an email is known; a product; an advert for making a page beyond the one small line.
**Tests:** `e2e/buyer.spec.ts`: "a buyer signs in with a code and sees two sellers’ orders" · "a sign-in with a wrong state signs nobody in" · "the front page never says an email is unknown".

### SB-31 Your purchases, all sellers

| | |
|---|---|
| Phase | 2; request chips 3 |
| Address | `/purchases?page=&q=&seller=&kind=download&at=` |
| Files | `CMP/buyer-site/purchases.tsx`, `app-ui/purchase-row.tsx` (20-design 4.3), `lib/buyer-site/status.ts` |
| Calls | `GET /public/me/orders?status=held&sellerId&kind&q&sort=-paidAt&page&limit=20` (C8), STORES |
| Title | "Your purchases \| Levuche" |

```
phone                                   computer
| Your purchases                  h1 |  | Your purchases                                   h1 |
| Signed in as sam@example.com       |  | Signed in as sam@example.com                        |
| [Search your purchases      ] (Go) |  | [Search your purchases          ] (Search)          |
|                                    |  |                                                     |
| (pic) Lightroom presets            |  | (pic) Lightroom presets          (Refunded)         |
|       Maya Rao                     |  |       Maya Rao · 8 Dec 2026 · $12.00   Get your files >
|       8 Dec 2026 · $12.00          |  |-----------------------------------------------------|
|       (Refunded)  Get your files > |  | (pic) ...                                           |
| Newer purchases   Older purchases  |  | Newer purchases                    Older purchases  |
```

**One list, newest first, not grouped by seller.** Set here: with pages of 20 a group per seller would split across pages. The seller's name is on every row, and once someone bought from two sellers it is a link of its own to `/purchases?seller=<id>`, above the row's stretched link, 44 px high. SB-32, when it's built, is the view by seller.

| Part | Component | Detail |
|---|---|---|
| Search | `TextField` in a GET form, **Search** | shown when there are over 20 orders or `q` is set. Hint "Product, seller or order number" |
| Filter line | text and a link | with `seller`: "From {seller}. {Show all}" **(new)**; with `kind=download`: "Orders with files. {Show all}" **(new)** |
| Row | `PurchaseRow` (20-design 4.3): all rows in **one** `Card`, a `<ul>` with hairlines between, never a card in a card | leading square 40 px: the seller's picture from STORES, else the icon of the kind; never a product's picture (M85). Title is the link, stretched over the row (2 lines at most), seller, date, `formatMoney` ("Free" for nothing), one chip, the words for what opens |
| Pager | links | |

The whole row opens `/open/<id>`. Words at the end of the row by kind: Get your files, See the booking, See how it’s going, Track it, See your order; P5 See your ticket, Manage membership, Go to the course.

**Chip: at most one.** `mainStatus(order, 'person')` of `app/src/lib/selling/statuses.ts` (20-design 2.5) picks it, its tone and its word (50 section 5.4); this screen keeps no list of its own, so SB-09, SB-31, SS-08 and SS-18 can never say two things of one order. What it weighs, most pressing first: a request the buyer may take to Levuche · one that waits on the buyer: a question, a return to post ("Send it back by {date}"), a late parcel or missed call to answer · a request with Levuche, or said yes to · one that waits on the seller · Pay the rest · bank dispute · refund · canceled · deposit · parcel. Simply paid: no chip. A state nobody knows: "Being checked". A refund that hasn't settled never reads "Refunded" (M70). In a chip a seller's name is cut at 24 letters; the row has it whole.

| State | Words |
|---|---|
| Loading | the server answers whole; the browser shows its own progress |
| None | `EmptyState first-use`: "**Nothing here yet.** What you buy with {email} shows here, from any seller on Levuche. Used another email? **Sign in with it**" (POST `/sign-out?again=1`). P4: **Add that email** |
| None, but earns | the same, and "Looking for what you’ve earned? {Earnings}" **(new)** |
| Search finds nothing | `EmptyState no-results`: "No purchases like that. Try other words." **Clear** |
| One, many | rows, 20 a page |
| Can't load | 7.5 |
| Order of a closed seller | as others; small text "Closed" after the seller's name |
| Order wiped by a legal ask | not listed |

**Press on a row** (`/open/<id>`): 303 to the order's page on `levuche.page`: `orderUrl` holds the door's address (M91), and this Worker puts `levuche.page` in its place to save a hop; the site's look follows. Never a creator's own domain (M65). Failure: not theirs or gone: SB-39 404 with "We can’t find that order. It may have been made with another email."; BuildBase down: 503 with Try again to the same `/open/<id>`. 

**One tap into a store (P4, FL-23, M49; built when asked for, M96: until then the order's own page opens the course or members area).** "Go to the course", "Go to the members area" and SB-32's **Visit {seller}** are then a form to `/go/<workspace id>`. The answer is a small page of this site: heading "Opening {seller}" **(new)**, one solid link **Continue to {seller}** **(new)** to the address `StoreDoor` gave, and `Refresh: 0` to the same address, so it moves on by itself. The form is never redirected to another domain: the site's own CSP (`form-action`) would stop it. The link works once, for 60 seconds. `why: 'nothing_bought'` or `'busy'`: the link goes to the store's plain address. `'signed_out'`: SB-30. The page is `no-store`, has no other link and names no email.

**Edge cases:** same product bought twice: two rows, dates tell them apart. An order in progress of paying isn't listed. Product name of 200 letters: 2 lines, whole name in the link's accessible name. `q` 2 to 80 letters (C8), never logged. A page past the end: "No more purchases." **(new)** with Newer.
**A11y:** a `ul`; each row's link reads "{product}, from {seller}, {date}, {price}, {chip}. {action}".
**Never shown:** products to buy, reviews to write, tokens, other people's orders, totals of money spent.
**Tests:** `e2e/buyer.spec.ts`: "purchases from two sellers, newest first" · "search finds by product, seller and number" · "a row opens the order at its seller" · "no address in the list holds a token" · "a buyer with nothing is offered another email"; `LIB/statuses.test.ts`: "one chip, the most pressing" · `layout.spec.ts`: "a seller of 60 letters without a space on SB-31, SB-32, SB-37 and Opening".

### SB-32 Sellers

| | |
|---|---|
| Phase | 2, **built when asked for** (M96). Until then a purchase row's seller name leads to that seller's orders (SB-31), and "Write to {seller}" stands on the order page |
| Address | `/sellers?after=` |
| Files | `CMP/buyer-site/sellers.tsx` |
| Calls | `GET /public/me/sellers` (C8), STORES |
| Title | "Sellers \| Levuche" |

Heading "Sellers", lead "Everyone you’ve bought from." **(new)**. One `Card tight` a seller, latest order first; two columns from 1024.

| Part | Detail |
|---|---|
| Picture, name, "Closed" when closed | `Avatar square large` or picture |
| "{n} orders, the last on {date}" **(new)** | short date; "1 order, on {date}" |
| **See your orders** (secondary) | `/purchases?seller=<id>` |
| **Visit {seller}** (ghost, wraps, "opens in a new tab" read out) | the site's address from STORES (`<site>`: no key in it, so the own domain is right here); not when offline or closed |
| "Write to {seller}" **(new)** (text link) | P2: `mailto:` with the contact BuildBase has; none, no link. P3: `/open/<their last order>?to=messages` |

| State | Words |
|---|---|
| None | "**No sellers yet.** They show here when you buy something." **(new)** and Your purchases |
| Offline, closing | "Not open right now" |
| Closed | "Closed. Your orders and files stay." |
| Many | 50, then **Show older** |
| Can't load | 7.5 |
| Same person sells from two sites | two entries, each its own seller (M1); the address under the name tells them apart **(set here: always show it in small text)** |
| Seller changed name or address | the new one |

**Never shown:** sellers they haven't bought from; follow buttons; how much they spent.
**Tests:** `e2e/buyer.spec.ts`: "sellers lists both sites of one person apart" · "a closed seller has no link to visit".

### SB-33 Earnings

| | |
|---|---|
| Phase | 2 |
| Address | `/earnings`; SB-33b `/earnings/history?kind=shares\|payments&program=&page=`; SB-33c `/earnings/terms` |
| Files | `CMP/buyer-site/earnings.tsx`, `earnings-history.tsx`, `fan-terms.tsx`, `lib/buyer-site/money.ts` |
| Calls | C15 summary; `GET /public/me/affiliates/commissions`, `/payouts` with `programId`; `FAN_TERMS.due` (C57) |
| Who | signed in. The menu item shows only for someone with at least one program row, in any state |
| Title | "Earnings \| Levuche" |

```
| [Banner: Add your PayPal email to get paid. ... Add it ]     |
| Earnings                                                h1   |
| What you've earned from the pages you share.                 |
| +-- USD (only with several currencies) ------------------+  |
| | Held  $18.00     Ready to pay  $42.00     Paid  $120.00 |  |
| | In case the      Goes out in the next                   |  |
| | buyer gets a     payment, usually                       |  |
| | refund.          within a day.                          |  |
| +---------------------------------------------------------+  |
| How you're paid                                         h2   |
|   PayPal: sam@example.com                    Change          |
|   One PayPal email for every page you share.                 |
| Pages you share                                         h2   |
| +---------------------------------------------------------+  |
| | (pic) Maya Rao                              (Active)    |  |
| | 20% of each sale, before tax and shipping · held 30 days|  |
| | maya.levuche.page/?ref=SAM20                  [Copy]    |  |
| | Held $18.00 · Ready $0.00 · Paid $80.00                 |  |
| | See its sales · Read the terms                          |  |
| +---------------------------------------------------------+  |
| Latest                                                  h2   |
|   8 Dec 2026  Maya Rao  +$3.60  Held                         |
|   See everything                                             |
```

| Part | Component | Detail |
|---|---|---|
| Totals | `EarningsTotals` (20-design 4.3) | Held, Ready to pay, Paid, for each currency one row, headed by its name only with several. All time, not this year: the three equal the sums of the cards. A share taken back lowers Held or Ready |
| Hint under Held | | "In case the buyer gets a refund." |
| Hint under Ready to pay | by C15 `nextPayout`, per currency | an amount: "{amount} goes out in the next payment, usually within a day." **(new)** · part of the rest waits, or `below_minimum`: "Each seller pays once you reach their least amount. See below." **(new)** · `no_address`, `hold`, `review`, `country`, `tax_form`, `problem`: the words of the state below, no promise of a day |
| How you're paid | `Card`, **Change** (secondary) to SB-34 | |
| Program card | `Card`: picture, page's name, chip, "{percent}% of each sale, after discounts, before tax and shipping · held {days} days", link, three figures, **See its sales** to `/earnings/history?program=`, "Read the terms" **(new)** to the terms they agreed to (SB-10's address) | newest joined first; active before ended |
| Levuche's own program (`owner: 'org'`, no site) | the same card: Levuche's icon, "Levuche", link `https://levuche.com/?ref=<code>`, "Paused by Levuche" **(new)**; never hidden for "not live", never asked of STORES | |
| Link | `PlainAddress` (20-design 4.3): the address in `select-all`, its **Copy** button hidden until `/buyer.js` sets `data-js`; "Copied" | hidden when paused, ended, or the site isn't live |
| Rule | "When you share a site you earn from, say so next to your link." | under the first card |
| Emails | **one form under all cards**, heading "Email me when a sale counts, once a day at most" **(new)**: a checkbox for each program, "None of them" **(new)** and one **Save**: F-07, C35 | |
| Latest | last 5 shares, link **See everything** | short dates; never who bought or what (F-07) |

| Program state | Chip | Tone | Line |
|---|---|---|---|
| Waiting for the seller (`pending`) | Waiting for {seller} to say yes | `info` | "We’ll email you their answer." |
| Active | Active | `ok` | |
| Paused by the seller (`pausedFor: 'seller'`) | Paused by {seller} | `plain` | "Sales through your link don’t count now. What you earned before is still paid." |
| Paused until they agree (`pausedFor: 'terms'`) | Paused | `draft` | "Paused until you agree to the new terms. Agree, and new sales count again." **(new)**, **Read and agree** to SB-33c |
| Let back (`ended`, `mayJoin`) | Ended | `plain` | "You can ask to join again." **(new)** to SB-20 |
| Removed, nothing owed | Ended | `plain` | |
| Removed, share unpaid (`review: true`, C15) | Ended | `draft` | "You no longer share {seller}. Levuche is looking at the {amount} that wasn’t paid yet. We’ll email you." |
| Program or site closed | Ended | `plain` | "What you’ve earned is still paid after its hold, however little it is." **(new)** (M99, C15 never says `below_minimum` for it). Its closing can still be undone and the sum is under the least amount: "A small amount like this is paid after {date}, once {seller} can’t open again." **(new)** `{date}` = `reversibleUntil` |
| Said no (`refused`, C15) | not listed after 30 days | `plain` | "{seller} said no this time." |
| The terms changed, not agreed yet (`FAN_TERMS.due`) | Active | `draft` | "New terms for the sites you share. Agree by {agreeBy}, or your links stop counting." **(new)**, **Read and agree** to SB-33c |

| State of the screen | Words |
|---|---|
| Joined, nothing yet | "Nothing yet. Your first sale shows here. Share your link to start." |
| No PayPal email | banner warn "Add your PayPal email to get paid. Your earnings wait here until you do." **Add it** |
| Country or legal name missing (`why: 'country'`, C56) | banner warn "Tell us your country and legal name to get paid. We need them for our tax records." **(new)** **Add them** to SB-34 |
| A tax form is asked for (`why: 'tax_form'`, C56) | banner warn "We need a tax form from you before we can pay you." **(new)** **Fill it in** **(new)**, to the form provider's own page; never a tax number on a page of ours |
| New terms to agree to | banner warn, the card's words above, **Read and agree** |
| Waiting for the PayPal link | banner info "We sent a link to {paypalEmailMasked}. Open it within 48 hours." **Send it again** |
| Held after a new PayPal email (`hold`), the first one too | "Your next payment waits until {date}. It keeps your money safe." **(new)** |
| Payment came back | banner err "Your last payment came back. No PayPal account with that email yet? Open one, then try it again, or give us another email." **(new)** **Check it** to SB-34 |
| PayPal can't pay there | "PayPal can’t pay people in {country}, so we can’t pay you yet. Your earnings stay here." `{country}` is the one given on SB-34 |
| Under a program's least amount | on its card (M15): "{seller} pays once you have {minimum}. You’re {left} away." Never for a program that has ended (M99) |
| Less than nothing | "You’re {amount} below zero, because sales you were paid for were refunded. It comes off what you earn next." |
| Old separate PayPal emails | banner warn "You gave different PayPal emails before. **Pick one for all of them**" to SB-34 |
| Never joined | typed address: `EmptyState`: first "Nothing here for {email}. Joined with another email? **Sign in with it**" **(new)** (POST `/sign-out?again=1`), then "You don’t share any sites yet. You can join from the foot of a site you like, where it says Affiliate program." **(new)** F-12 and F-13 bring people here who signed in with the wrong email |
| Can't load | 7.5 |

**SB-33b History.** Two links as headings: "Sales" and "Payments". Sales: date, page, your share, state (Held until {date}, Ready to pay, Paid on {date}, Taken back: "−{share}, a sale was refunded" **(new)**). Payments: date, amount, PayPal email masked, pages it was for, state (On its way, Paid, Came back). Table on a computer, cards on a phone, 25 a page. Total by year at the top of Payments: "{year}: {amount} paid" **(new)**, for taxes (C15 `paidThisYear`). No tax advice.

**SB-33c New terms** (`/earnings/terms`, M80, C57). For a fan of several programs; F-16 for one program opens SB-20, whose words and effect are the same. Heading "New terms for sharing" **(new)**, "They start on {date}. This covers every site you share: {sellers}." **(new)**, "What’s changing" **(new)** in a few lines, the whole text open, the box "I’m 18 or older and I agree to the terms for sharing these sites." **(new)** and **Agree and go on**, which posts the `version` it showed. Links paused for it start again at once: 303 to `/earnings?done=terms`, "Thanks. Your links go on." Two versions at once (rare): one block and one press for each. Nothing waits: 303 to `/earnings`. Failure: "That didn’t go through. Nothing changed." **Try again**; the text changed meanwhile: "The terms changed while you were reading. Read them again, then agree."

**Never shown:** the buyer, the product, the order; other fans; Stripe or Wise; the owner's money.
**Tests:** `e2e/buyer.spec.ts`: "earnings from two programs, one PayPal email" · "two currencies are never added" · "a refunded sale shows as taken back" · "a removed fan still sees what’s unpaid" · "nothing says who bought" · "the totals equal the sum of the cards" · "five programs of $8 with a least amount of $25 promise no payment" · "$8 in a closed program is paid once the close can’t be undone" · "one press agrees for three sellers and starts their links again" · "Levuche’s own program has its link" · "signed in with another email, the way out is the first thing".

### SB-34 PayPal address

| | |
|---|---|
| Phase | 2 |
| Address | `/earnings/paypal` |
| Files | `CMP/buyer-site/paypal.tsx` |
| Calls | C14 `GET`, `PUT /public/me/affiliates/payout-destination { method: 'paypal', paypalEmail, paypalEmailConfirm }`, `…/resend`, `…/keep`, `…/retry`; C56 `GET`, `PUT /public/me/affiliates/tax-details { country, legalName, isBusiness }`; `POST /public/session/reverify` |
| Who | signed in, and signed in recently: opening it with an old sign-in sends them to prove it's them first, then back, so nobody types twice |
| Title | "How you’re paid \| Levuche" |

Heading "How you’re paid". Lead "We pay you through PayPal, for every program you’re in." Two parts, each a form with its own Save, in this order:

**1. About you** **(new)** (M77, before the first live payout). "We keep this for tax records. Sellers never see it." **(new)** Fields: **Country** (`<select>`, needed), **Legal name** **(new)** "As on your tax papers." **(new)** (needed, up to 200), checkbox "I’m paid as a business" **(new)**. **Save** (`do=details`). Under it, where a form is needed: how the form stands ("Tax form on file since {date}." **(new)**, or **Fill in the tax form** **(new)** to the provider's page). We never ask for, show or keep the tax number itself.

**2. PayPal.** Now: "PayPal: {paypalEmailMasked}" or "Not set yet." **(new)**. Fields **PayPal email**, **Type it again**, `TextField type="email"`. Hint: "No PayPal account yet? Use an email you can open one with within 30 days." **(new)**, from F-09. Then what happens:

| Who | Words |
|---|---|
| Changes an address | "We send a link to the new email. Until you open it, we keep paying the old one. After that your next payment waits {hold}." **(new)** (72 hours) |
| Gives the first address | "We send a link there to check it’s yours. After that your first payment waits {hold}, so nobody else can take it." **(new)** |

The wait runs after **every** confirm, the first address ever too (C14): a fan with money waiting and no address is the one a thief looks for. **Save** the first time, **Change it** after, **Not now** to `/earnings`. Used by: list of sellers (`usedBy`).

| State | Words |
|---|---|
| Emails differ | "The two emails don’t match." |
| Not an email | "Type the email you use for PayPal." |
| Old separate emails (`different`) | "Which one should we use from now on?": radio list of the addresses they gave, shown whole (it's their own account), and "Another one" **(new)** with the two fields. One of the old ones that was confirmed before is used at once (C14) |
| Sent (`pending`) | "**Check {paypalEmailMasked}.** Open the link there within 48 hours." **Send it again** (3 a day, C14), **Keep my old one** (`…/keep`, F-17) |
| Sent too often | "We’ve sent it a few times. Look for the newest one." |
| Change stopped | "We still pay you at {oldPaypalEmailMasked}." |
| Same as now, nothing wrong | "That’s the one we use now." **(new)** |
| PayPal couldn't pay it (`problem` is set) | on top: "PayPal couldn’t pay {paypalEmailMasked}. Opened a PayPal account with it? **Try this email again**. Or type another one below." **(new)** The press (`do=retry`) clears `problem`, needs no new link, and the next daily run sends: "We’ll try {paypalEmailMasked} again tomorrow." **(new)** Typing the same address again does the same |
| Country or legal name missing | "Pick your country." **(new)** · "Type your legal name." **(new)**; a PayPal email alone is saved, and payments wait for the rest (`why: 'country'`) |
| PayPal can't pay there | under Country: "PayPal can’t pay people in {country}, so we can’t pay you yet. Your earnings stay here." |
| The wait after a confirm | SB-33's line: "Your next payment waits until {date}. It keeps your money safe." |
| The link in F-10 | `/earnings/paypal/confirm?p=<payee id>&token=`, a page of this site that also works signed out: "Is this your PayPal email?" **(new)** and one button **Yes, pay me here**, which posts, so a mail scanner confirms nothing. Then "**Done.** We pay you at {paypalEmailMasked} now. Your next payment waits until {holdUntil}." **(new)** The next visit here says so |
| "This wasn’t me" in F-11a and F-11b, until the 72 hours are over | `/earnings/paypal/stop?p=<payee id>&token=`, works signed out: "Stop payments to this PayPal email?" **(new)** "We go back to the one before, or to none." **(new)** **Stop it**. Every session of the person ends with it (C14), at the sellers' addresses too: nobody is signed in at that moment, so the sites Worker reads it from BuildBase within five minutes (C58). Done: "Stopped. Nothing is paid to it, and every device is signed out within a few minutes. Change the password of your email account, then sign in again." **(new)** with **Sign in**. Over (`too_late`): "The time to stop this is over. Write to us at levuche.com/contact." **(new)** |
| Link too old | "This link no longer works. Add your PayPal email again." |
| Sign-in too old | "Sign in again to change this. It keeps your money safe." **(new)**, the hosted page, back here. When it ran out between opening and Save, the form comes back empty: "You’re signed in again. Type your PayPal email once more." **(new)** (C41) |
| Program that can't pay by PayPal (409 `PAYOUT_METHOD_NOT_OPEN`) | not possible for sellers' programs; "{programs} can’t pay by PayPal, so this isn’t used there." **(new)** |
| Didn't save | "That didn’t go through. Nothing changed." **Try again** |
| Never joined a program | 303 to `/earnings`, whose first line asks for the other email |

F-11 always goes to the account's email. **Never shown:** the PayPal address in the page's address, title or a log; anyone else paid at it. **A11y:** second box has its own label, paste is allowed.
**Tests:** `e2e/buyer.spec.ts`: "a new PayPal email needs a fresh sign-in and the link" · "two different emails are refused with the text kept" · "the old one is paid until the new one is confirmed" · "a first address waits 72 hours too" · "the stop link in the email works signed out" · "try again after opening a PayPal account sends without a new link" · "no payment without a country and a name, and no tax number anywhere in our pages".

### SB-35 Account

| | |
|---|---|
| Phase | 2; emails 4 |
| Address | `/account` |
| Files | `CMP/buyer-site/account.tsx`, `BW/stores.ts`, in the sites Worker the named entry `BuyerNews`, `SW/buyer-news.ts` (C40, M50) |
| Title | "Your account \| Levuche"; the menu says Account |

Cards, one topic each, in order; two columns never, 560 wide:

| Card | Shows | Controls | Calls |
|---|---|---|---|
| Email you sign in with | {email} | P2 and P3: nothing to press. "To use another email, sign out and sign in with it. Orders stay with the email they were made with." **(new)** Changing the main email is P4, SB-40, never before | |
| Name | "Sellers see it on your orders." | **Save** | `PATCH /public/profile` |
| Emails from sellers `#news` | a row per seller they said yes to: name, "You said yes on {date}" **(new)**, short date; none: "No seller sends you news."; under it "You always get receipts and anything about your orders." | **Stop** to a page: "Stop emails from {seller}?" "You’ll still get receipts and anything about your orders." **Stop these emails**, Not now. `?at=news` in the address puts this card first and focuses its heading | `BuyerNews` below |
| Appearance | radio Match device, Light, Dark | **Save** | cookie |
| Where you’re signed in | The list of devices is **built when asked for** (M96): this device ("This device"), others: device, place, last used, **Sign out** each. Until then the card has the line "Something you don’t know? …" and one button | **Sign out everywhere** to a page: "Sign out everywhere?" "You’ll need a new code on every device, this one too, and a new link at each seller’s site. If you have a site, you’re signed out of its dashboard as well. A seller’s site may take a minute more." **(new)** (C9, C58: the sign-ins at sellers' addresses end too, for every proven email). Under the list: "Something you don’t know? Sign out everywhere, then change the password of your email account." | `GET /public/sessions` |
| Links to your orders (P3) | "Someone read your emails? Every receipt’s link opens its order." **(new)** | here and on the page after Sign out everywhere: **Also make new links to all your orders** **(new)**, which asks first: "Every link in your older emails stops working. We send you one email with the new ones." **(new)** **Make new links** **(new)**, Not now. Needs a recent sign-in. B-55b | `/account/links/replace` (C58) |
| Your data | **Get a copy of your data** "We put your orders, invoices, requests, messages and earnings in one file and email you when it’s ready. The files you bought aren’t in it, and it holds no links that open an order." **(new)** Needs a **recent sign-in**, for asking and for opening: the file holds everything about a person. It names orders by number and holds no order link. Ready: **Get your copy**, for 24 hours | **Make the file** | `POST /public/me/export`, then `GET …/{id}/link`, a 5-minute link (C21) |
| Sign out | "Not you, or a shared computer?" **(new)** | **Sign out** | |
| Delete your account | one line | **Delete my account** (ghost, `danger`) to SB-36 | |

**`BuyerNews`** (C40, M50): this Worker has no database and may not be believed about who someone is. So it passes the BuildBase session to the sites Worker over the binding `NEWS`, which asks BuildBase itself whose it is (`GET /public/profile`), then reads that person's orders (`GET /public/me/orders`) and finds their yes by order id, and writes the stop by seller, the newest date winning (`seller_email_stops`, M25). Methods `list(session)` and `stop(session, sellerId)`; no method takes an email. `why: 'signed_out'`: SB-30. `why: 'busy'`: "We can’t show this right now. Nothing is lost." in that card alone.

| State | Words |
|---|---|
| Saved, stopped, signed out there, copy asked | `Banner ok`: "Saved" · "You won’t get news from {seller} any more." · "Signed out there." **(new)** · "We’re making it. We’ll email {email}." **(new)** (within an hour, C21) |
| Name too long, empty | "Keep it to 100 characters." **(new)**; empty is allowed |
| Sign-in too old for the copy (403 `reauth_required`) | "Sign in again to get your data. It keeps it safe." **(new)**, the hosted page, back here |
| Signed out everywhere, but a seller's sign-in couldn't be ended | the words of SB-38 unchanged; an alert to us, and the hour's job tries again |
| Copy asked twice in a day (429) | "You asked for a copy today already. Look for the email." **(new)** |
| One is still being made (`export_running`) | "We’re already making one." |
| The copy couldn't be made (`failed`) | "We couldn’t make your copy. Try again." **(new)** |
| Also runs a site | small line "You also have a site. {Open your dashboard}" **(new)**, only when `hasWorkspaces` (C9) says so; else left out |
| Account set to go | banner warn on every screen: "Your account goes on {date}. Changed your mind?" **Keep my account** |

**Never shown:** IP addresses, session ids, BuildBase ids, password fields. **Tests:** `e2e/buyer.spec.ts`: "stopping a seller’s news holds for all their sites’ addresses" · "sign out everywhere ends the other device, and the sign-in at a seller" · "a copy of the data asks for a fresh sign-in and holds no order link" · "the look chosen stays after a reload, scripts off". `SW/buyer-news.test.ts`: "the news list trusts only the session, never an address".

### SB-36 Delete account

| | |
|---|---|
| Phase | 2 |
| Address | `/account/delete`; the files page `/account/delete/files?page=` |
| Files | `CMP/buyer-site/delete-account.tsx`, `delete-files.tsx` |
| Calls | `GET /public/me/deletion` (with C19's fields), `POST /public/account/delete`, `/delete/cancel`, `POST /public/me/export` |
| Who | signed in recently, as SB-34 |
| Title | "Delete your account \| Levuche" |

Order: heading; **What happens** (list); **Before you go**; blockers, if any, in place of the form; **Type your email to confirm** and **Delete my account** (`danger-fill`), **Keep my account** (secondary).

Lead: "This ends your access to what you bought." What happens (M23): "Your files no longer open, not even from your receipts." **(new)** · "Your purchases, requests and messages no longer show." · "Sellers have to keep records of their sales: they keep each one without your name and address." **(new)** · "Receipts already in your inbox stay there." · with a site: "This is your whole Levuche account. It also signs you in to your site’s dashboard." **(new)** · with a membership (P5): "You pay for {list}. They stop when you delete your account, and you keep them until the time you’ve paid for ends." (C19) · with an open bank dispute: "Your bank is looking into a payment to {seller}. That order keeps your details until it decides." **(new)** (C21) · "You have {days} days to change your mind. After that it can’t be undone." (`waitDays`, 7)
Before you go: **Save your files** to `/account/delete/files`; **Get a copy of your data** (it has your invoices); **Get paid what you’ve earned** when anything is held or ready.

**The files page** (`/account/delete/files`; M23 promises that everything can be saved first). Heading "Save your files" **(new)**, "Everything you can still open. After your account is deleted none of it opens." **(new)** One row a file, orders newest first, 20 orders a page, Newer and Older:

| Row | Shows | Link |
|---|---|---|
| A file of a download, free or paid | file's name, type, size · product, seller | **Download**: `/open/<order>/file/<grant>/<file>` |
| The finished file of a service | "Finished work" · product, seller | **Download**: `/open/<order>/work` |
| A link, key or note | what it is · product, seller | **Open the order**: `/open/<order>` |
| Downloads used up, or a file the seller took off | "You’ve used every download of this file." or "{seller} took this file off." | Open the order |

It reads `GET /public/me/orders?hasFiles=true` (C8: every order with a file, link, note or finished work that still opens, whatever its kind) and `GET /public/me/holdings`. No files: "You have no files to save." **(new)** Can't load: 7.5, never an empty list. At the foot "Back to deleting your account" **(new)**. A-09's **Save your files** leads here too, for the 7 days.

**One deletion, of the whole account** (M48): no "delete only my purchases". Someone with a site must close it (or, P4, hand it over) first.

| Can’t yet (`OpenItemsList`, all shown at once, each with its way on), from C19's fields and the 409s of C21 | Words | Way |
|---|---|---|
| Call or service to come | "You still have {product} from {seller} on {date}. Cancel it, or wait until it’s done." | **See the order**: `/open/<id>` |
| Parcel to come | "{product} is still to arrive. {seller} needs your address to send it." | **See the order**: `/open/<id>` |
| Open request (P3) | "You have an open request with {seller}. Take it back, or wait for the answer." | **See the request**: `/open/<id>?to=request` |
| A payment to their PayPal is being sent (`payout_sending`) | "We’re sending you a payment right now. Try again tomorrow." **(new)** · PayPal has it and waits for the person to take it (`payoutSending.until` is set): "PayPal holds {amount} for you until {date}. Open an account with {paypalEmailMasked}, or wait until it comes back." **(new)** | |
| Earnings ready, a PayPal email is there | none: it doesn't stand in the way. Under "What happens": "We pay you the {amount} that’s ready first, whatever the least amount." **(new)** (M89) | |
| Earnings ready, no PayPal email (`no_address`), or no country and name | "You have {amount} that isn’t paid yet." **Add your PayPal email** | SB-34; or the checkbox "Give up {amount}" **(new)**, sent as `forfeit: true` |
| Earnings ready that PayPal can't deliver (`problem`, `country`, `tax_form` in C19's `why`) | "PayPal can’t pay you the {amount} that’s ready. {Check how you’re paid}, or give it up." **(new)**. For `tax_form`: "We need a tax form from you before we can pay the {amount} that’s ready. {Fill it in}, or give it up." **(new)** | SB-34; or the checkbox "Give up {amount}", sent as `forfeit: true` (C21) |
| Earnings held (`hold`, or a share still in its days) | "You have {amount} that’s held until {date}. Wait for it, or give it up." **(new)** | the checkbox "Give up {amount}", or come back on that day |
| Earnings under review (`review`) | "Levuche is looking at {amount} of yours. Wait for our answer, or give it up." **(new)** | the same checkbox |
| Owns a site (`owns_workspaces`, `owns_selling_workspaces`, `open_selling_items`) | "You own {sites}. Close {them} first, or hand {them} to someone else." (hand over: P4) | `https://app.levuche.com` SS-21, SS-25 |
| Pays for a site (`pays_for_workspaces`) | "You pay for {sites}. Stop that first in your dashboard." | the dashboard |

| State | Words |
|---|---|
| Email typed wrong | "That isn’t the email of this account." **(new)** |
| Asked | "Your account goes on {date}. Changed your mind? **Keep my account**"; A-09; every other device is signed out, at the sellers' addresses too (`STORE_SESSIONS.endAll` at the press, while the session is there, and once more on the day, C58) |
| Kept | "Good. Your account stays, and nothing was deleted." **(new)**; A-13. Memberships that were set to end still end; each has Keep my membership |
| Something changed since (409) | the blockers, drawn afresh |
| On the day itself something is open again (a new order, a payment being sent) | the deletion waits and tries every hour; `scheduledFor` moves, and the banner says why: "Your account goes once {what} is done." **(new)**, `{what}` a whole phrase such as "your order from {seller}", with the blocker's link |
| After the date | signing in with that email makes a new, empty account. A receipt's link opens the bare order (SB-05, 3.4) |
| Also bought with another email | "Bought with another email? Sign in with it and delete that too." **(new)** (M47) |

A-09 says the same as this screen (50 section 4.20).
**Never shown:** reasons to stay, a survey, a discount. **Tests:** `e2e/buyer.spec.ts`: "deleting says files end and lists what stands in the way" · "every file of a download, a free thing and a service can be saved from one page" · "ready money under the least amount is paid, held money may be given up" · "money PayPal can’t deliver may be given up, so the account can go" · "a payment PayPal holds says until when" · "keep my account undoes it" · "a person with a site can’t delete from here".

### SB-37 Requests and messages, all sellers (phase 3)

| | |
|---|---|
| Address | `/requests?after=&messages=` (each list has its own place, M86) |
| Files | `CMP/buyer-site/requests.tsx` |
| Calls | `GET /public/me/requests`, `GET /public/me/threads` |
| Title | "Requests and messages \| Levuche" |

Two lists on one page: **Requests** and **Messages**. Requests in this order: those that wait on the buyer (an answer, Levuche's question, a return to post, and two that are no request but wait the same way: a late parcel or a missed call to answer), then the other live ones, then settled; newest first inside each. Set here: the talk itself stays on the order page (M2); a row opens `/open/<id>?to=request` or `?to=messages`.

| Row | Shows |
|---|---|
| Request | `ListRow` with `wrap` and `chip` (20-design 4.4): the seller's picture, "{product} from {seller}", the ask and its short date, one line of what was said last. Chip: `statusLook('request', statusKey(…), 'person')`, words in 50 section 5.4, tones in 20-design 2.5; none is written here. It has a word for every state a buyer can be in, "Send it back by {date}" and "With Levuche" too |
| Late parcel, missed call | the same row: "{product} from {seller}", chip "Wait or cancel?" or "{seller} missed it" (50 section 5.4), "Answer by {answerBy}" or "Choose by {chooseBy}"; opens `/open/<id>`. From `GET /public/me/orders?status=held&answer=due` (C8), at most 20. So the page behind the badge always shows what the badge counts |
| Message | `ListRow unread` with `unreadWord="New"` and `quote`: "{seller} · {product}", last words cut at one line, date |

| State | Words |
|---|---|
| No requests | "No requests. Need help with an order? Open it and choose **Get help with this order**." with **Your purchases** |
| No messages | "No messages yet. To write to a seller, open an order." |
| Can't load one of the two | "We can’t show these right now. Nothing is lost." **Try again** in that list; the other stays |
| Many | 20 each, **Show older** |

Counts: the menu badge is what waits on the buyer (7.2) plus unread threads, at most "9+". **Never shown:** the seller's inner notes, which team member answered (only a first name if given). **Tests:** `e2e/requests.spec.ts`: "a signed-in buyer sees requests to two sellers and opens one" · "the count goes when it’s read" · "a return to post by a day is first in the list and counts" · "the badge’s number is the number of rows that wait on the buyer plus unread talks".

### SB-38 Signed out, "Not you?"

| | |
|---|---|
| Phase | 2 |
| Address | `/signed-out` |
| Files | `CMP/buyer-site/signed-out.tsx` |
| Title | "Signed out \| Levuche" |

Heading "You’re signed out" **(new)**. "The links in your receipts still open each order." **(new)**. **Sign in** (primary), "Use another email" (link, same address). P4, only once one tap into a store is built (M96): "Still signed in at a seller’s site? Sign out there too." **(new)**
"Not you? Use another email" stands on SB-31's empty state and SB-35. It ends this session first, then opens the hosted page. That page may still know the last person on this device: the hosted page's own "Use another email" covers it (INFERRED; to check on dev).
States: everywhere: "You’re signed out on every device." **(new)**, and P3 **Also make new links to all your orders** (SB-35), which asks for a sign-in first; a session that ended by itself never comes here but to `/?why=ended` (7.4); BuildBase didn't answer: our cookie is cleared all the same, words unchanged, one log line and one more try.
Opening it signed in: 303 `/purchases`. **Tests:** `app/buyer/src/session.test.ts`: "signing out clears the cookie even when BuildBase is down" · "Back after signing out shows no purchases" (`no-store`).

### SB-39 Down, busy, off, not found

| | |
|---|---|
| Phase | 2 |
| Files | `CMP/buyer-site/trouble.tsx`, `BW/worker.ts` |

Frame without the menu when signed out. `EmptyState kind="error" headingLevel={1}`.

| Case | Status | Heading and words | Controls |
|---|---|---|---|
| Switched off (`BUYER_SITE=off`) | 503 | "This is closed for a short while" **(new)** · "Your orders still open from the links in your receipts." **(new)** | none; links in the footer |
| BuildBase down or over 6 seconds | 503 | 7.5's words by screen | Try again |
| Too many tries (limit) | 429 | "Too many tries" · "Wait a minute, then try again. Nothing is lost." (SB-12's words) | Try again |
| Not found | 404 | "Page not found" | **Your purchases** |
| Order not theirs | 404 | "We can’t find that order. It may have been made with another email." **(new)** | Your purchases, Use another email |
| Posted from elsewhere | 403 | SB-12's 403 words, drawn | Open it |
| A GET on an address that only takes a press | 303 | | to its screen (7.3) |
| Our fault | 500 | "Something went wrong" · "This page didn’t load. Nothing is lost." | Try again, reference (ray id) |

No old copy of a list is kept while BuildBase is down (M34): the Worker has no store, and an old list with dead links is worse than the true words.
**Tests:** `app/buyer/src/routes.test.ts`: "off, every address says so and none calls BuildBase" · `e2e/buyer.spec.ts`: "BuildBase down never shows an empty list".

### SB-40 Second email (phase 4, built when asked for, M96)

On SB-35's first card. Files as SB-35. Calls C16. Every press needs a recent sign-in. For someone who also runs a site (`hasWorkspaces`), **Make it your main email** and **Remove** need a full new sign-in each time, because that address opens the dashboard too (C16 answers 403 `reauth_required` to a buyer session).

| Step | Address | Shows |
|---|---|---|
| List | `/account` | each email: Main, or **Make it your main email**, **Remove**; at most 5; **Add an email** |
| Add | `/account/emails/add` | field Email, **Send me a code** **(new)** |
| Code | `/account/emails/confirm` | "We sent a code to {newEmail}. Type it here." **Add it**; six digits, `inputmode="numeric"`, `autocomplete="one-time-code"`; Send a new code; Use another email |
| Added | `/purchases?done=joined` | "{newEmail} is added. We found {count} orders made with it." (`ordersJoined`, C16) |
| Remove | page that asks | "**Remove {email}?** You can’t sign in with it any more. Orders made with it stay in your account. New orders made with it won’t show here." **Remove**, Keep it |
| "This wasn’t me" (A-06, A-07) | `/account/emails/undo?u=<row id>&token=`, no sign-in, 72 hours, once | "Undo this change?" **(new)** · "The email that was added goes, or your old main one comes back. Every device is signed out within a few minutes." **(new)** **Undo it** (posts to `GUEST/account-email/undo`, C16). Done: "Undone. Sign in again with your own email." **(new)** Too late: "The time to undo this is over. Write to us at levuche.com/contact." **(new)** |

| State | Words |
|---|---|
| The email has an account of its own (also when that account runs a site; said only after the code; that inbox gets A-05b instead of one) | two accounts are never joined (M47): "That email has its own Levuche account, so it can’t be added here. Sign in with it to see its orders." **(new)** **Sign in with it** |
| Wrong or old code (`code_wrong`, `code_expired`) | "That code isn’t right. Look for the newest email." · "That code no longer works." **Send a new code** |
| Removing the only or main one | "You need one email to sign in with. Add another first." · "You can’t remove your main email. Make another one your main email first." **(new)** |
| Five already | "You can have up to 5 emails. Remove one to add another." **(new)** |
| Asked too often (`cooldown`) | "We just sent one. Wait a minute, then ask again." |

The answer to Add is the same whether or not the email is taken. **Tests:** `e2e/buyer.spec.ts`: "orders of a second email join after its code" · "adding someone else’s email tells nothing before the code".

---

## 9. New types on the order page (phase 5)

Each keeps every part of SB-05 (paid, help, requests, links) and changes B and G. Each opens only from the order's link or `/open/<id>`; no page for them on the buyer site.

### SB-50 Ticket

| | |
|---|---|
| Address | SB-05; `/order/ticket?order&token&n=` for one ticket alone, to show at the door |
| Files | ui `OrderPlan`, `TicketCode` (UI/organisms/checkout.tsx, built); new `SW/order-ticket.ts`; data `marketplace_tickets` |

Part G: "Your ticket" or "Your tickets", event's time in its own zone (and the buyer's when online), place with **Open the map** **(new)**, tier, how many, **Show my ticket** **(new)** solid on the day, Add to calendar. One code per ticket, never one for all.
`/order/ticket`: white background in every look, QR 224 px or more, the code in text, name of event, "Ticket {n} of {total}" **(new)**, Next, Previous; prints one a page.

| State | Shows |
|---|---|
| Used | "Checked in at {time}." **(new)** no code |
| Changed | B-92's words on top, "If it doesn’t suit you, ask for all your money back by {askBy}." to SB-05a |
| Canceled | "{event} is canceled" and the refund |
| Refunded, disputed and lost | no code: "This ticket no longer works." **(new)** |
| Over | "This has already happened." |
| No connection at the door | "Open this before you go, or print it." **(new)** under the button; the page is `no-store`, so it can't be promised offline |

**Never shown:** a code before payment is confirmed; other guests. **Tests:** `e2e/tickets.spec.ts`: "three tickets, three codes" · "a refunded ticket has no code" · "a ticket prints on one page".

### SB-51 Membership

| | |
|---|---|
| Address | SB-05; `/order/membership?order&token` to manage; members' area `<site>/members` |
| Files | ui `SubscriptionManage`, `MembersArea` (UI/organisms/buyer-area.tsx:674, :935, built); new `SW/order-membership.ts`; guest and `me` item-subscription routes |

Part G: tier, price, "Next payment: {amount} on {date}", **Go to the members area** solid, **Manage membership** outline.
Manage: status, next charge, **Pay now** when a card was refused, **Stop my membership** (always here, two presses at most: it, then a page "Stop {membership}?" "You keep it until {date}, and you won’t be charged again." **Stop it**, Keep it), **Keep my membership**, change plan with the preview of what's charged today, change card (Stripe page), invoices (12, older). `/order/membership` names Stripe's hosts and the billing portal's in its `form-action`, or the browser stops **Pay now** and the card change.

| State | Shows |
|---|---|
| Trial | "Free trial until {date}. Then {price} every {period}." **(new)** |
| Payment refused | "Your last payment didn’t go through. Pay now to keep it." **Pay now** |
| Ending | "It ends on {date}." **Keep my membership** |
| Ended | "This membership has ended." Join again, when the site is open |
| Seller closing | "{seller} is closing their site." "Your membership ends on {periodEnd}, and you won’t be charged again." from B-50. **Keep my membership** isn't drawn: `can.resume` is false while the seller closes (it comes back if they undo it) |
| Seller ended it now | "{seller} ended this membership on {date}." **(new)** "You get back {amount} for the time that was left." **(new)** |
| Bank dispute | manage stays; no plan change |

No offer to stay is put in front of Cancel. **Never shown:** a phone number to call to cancel; the word "subscription". **Tests:** `e2e/memberships.spec.ts`: "cancelling takes two presses and says until when" · "a refused card can be paid from the order, in Chromium" · "a member of a closing site can’t switch renewal on again".

### SB-52 Course

| | |
|---|---|
| Address | SB-05; `/order/course?order&token`, `/order/course/<lesson id>?order&token` |
| Files | ui `CourseOutline`, `LessonPage` (UI/organisms/course-area.tsx:238, :469, built); new `SW/order-course.ts`; data `course_progress` through `sellingDb()`, by grant |

Part G: "{done} of {total} done", **Start the course** **(new)** or **Go on with {lesson}** **(new)** solid, See all lessons.
Outline: modules, lessons, done, locked ("Opens on {date}"), free previews. Lesson: title, video (in `PLAYER_ORIGINS` only), text, files, **Mark as done**, or **Mark as not done** (POST, idempotent), Previous, Next, Back to the course. Under the outline a box "Email me when {seller} adds a lesson" (B-96), off.

| State | Shows |
|---|---|
| Not opened yet | "This lesson isn’t open yet. It opens on {date}." |
| No lesson published yet | "No lessons yet." |
| All done | "You’ve finished {course}." **(new)** |
| Lesson removed or moved | the outline with "That lesson has moved." **(new)** |
| Refunded | "This course isn’t part of your order any more." **(new)** progress kept |
| Bought twice | the furthest progress |
| Video refuses to play in the page | the link to open it |

**Never shown:** other learners, a video's address outside its player. **Tests:** `e2e/courses.spec.ts`: "progress stays after signing in and on another device" · "a locked lesson can’t be opened by its address".

---

## 10. Which problem is fixed where

| Problem | Screen | Phase | | Problem | Screen | Phase |
|---|---|---|---|---|---|---|
| D1 deleting a site cuts buyers off | SB-05 3.1, SB-11 | 1 | | D24 "on its way" for ever | SB-05 B | 1 |
| D2 only a mail link for help | SB-05 K, SB-14; SB-05a, SB-05b | 1; 3 | | D25 unpaid order goes home | SB-05 3.4 | 1 |
| D3 offline says nothing, no report | SB-11, SB-14 | 1 | | D26 no date, tax, method, window | SB-05 J, K | 1 |
| D7 two sign-ins, list in dashboard | SB-20, SB-33 | 2 | | D27 "sent" when it wasn't | SB-08 | 1 |
| D9 blank and bare pages | SB-12 | 1 | | D28 empty list, no data ask | SB-09, SB-35 | 1, 2 |
| D10 no "send again" | SB-03, SB-04 | 1 | | D29 Stripe, Wise as ways paid | SB-10, SB-20 | 1 |
| D11 confirming for ever | SB-05 3.4 | 1 | | D30 join page has no footer | SB-20 | 1 |
| D12 guest can't add email | SB-20 | 1 | | D35 errors not listed | 1.3 | 1 |
| D13 approval without a link | SB-20, F-03 | 1 | | D41 copy by press and hold | SB-09, SB-33 | 2 |
| D14 removed fan has no PayPal box | SB-20, SB-34 | 1, 2 | | D42 date styles | 1.5 | 1 |
| D16 policies gone, Back to nowhere | SB-13, SB-05 L | 1 | | D43 reload moves the reader | SB-05 3.4 | 1 |
| D19 sold out only after Buy | SB-01a | 1 | | F1, F5, F6, F11, F12 | 1.1 to 1.4, SB-09 | 0 |
| D20 tax not said | SB-01 | 1 | | F9, F10 | SB-09 | 1 |
| D21 stops selling silently | SB-01, SS-01 | 1 | | F13, F14 | SB-20 | 1 |
| D22 "lots of people" when down | SB-01 | 1 | | F18, F19 | 1.1, 1.5 | 0 |
| D23 mixed languages | 1.1 | 0, words with 50 | | F22, F27, F33 | 1.8, SB-05, SB-14, SB-15 | 0, 1 |

## 11. Small decisions made in this file

| # | Decision | Reason in short |
|---|---|---|
| 1 | "Any tax is added before you pay." on everything paid | True in every case, needs no new data |
| 2 | No warning that an email bought something before | It would tell a stranger |
| 3 | A team member's refusal stands under the email box, in neutral words | The check is by the email typed |
| 4 | Buyer's email shown whole for 24 hours, then masked, on order screens; the invoice the same way, then by email (M64) | Links get passed on |
| 5 | Emails print the door `levuche.com/order` (M91); `levuche.page/order` sends on to `<lv>` only while the site is live, has no own domain and nothing was just pressed; otherwise it draws the order itself (M65) | An address that ended, or belongs to someone else, can't break or read it |
| 6 | While confirming the page looks again twice, after 3 and 10 seconds, then waits for **Check again** | A timed reload throws a screen reader to the top |
| 7 | Invoice also after a full refund and a lost dispute | Buyers need the paper |
| 8 | Closing and closed sites answer the same drawn page and 410 from the first press (M30); only the heading and first sentence tell them apart (M32) | One page to build; "closed" said only when true |
| 9 | Request steps have addresses of their own under `/order/` | Works with scripts off |
| 10 | Files with a request or message: 5, 25 MB together (M39), one file in memory at a time, two uploads at once | A few big forms in memory would stop every creator's page |
| 11 | No number of days promised by Levuche | O8 |
| 12 | Buyer site rows link to `/open/<id>`, never to the order's own link | No key in the page |
| 13 | One list by date, not grouped by seller | Pages of 20 |
| 14 | No email box on the buyer site's front, so no `loginHint` is sent | The hosted page asks |
| 15 | No download button in the purchases list; "Save your files" is a page of its own before a deletion | M2, M23 |
| 16 | No old copy of the list when BuildBase is down (M34) | No store in the Worker |
| 17 | No "delete only my purchases" (M48), no joining of two accounts (M47) | One person, one deletion |
| 18 | Menu words: Purchases, Sellers, Requests, Earnings, Account | Master's words, five items fit a phone |
| 19 | Sign-in's return address is `/api/auth/callback` (M35) | The rate rule on `/api/auth/*` already covers it |
| 20 | A link in an email that changes something opens a page with one button; the GET changes nothing (`/order/email`, `/order/late`, `/order/missed`, `/order/undo-withdraw`, `/earnings/paypal/confirm` and `/stop`, `/account/emails/undo`). It holds the row's id beside the token | Mail scanners open links; nothing is searched by a token |
| 21 | "Send the receipt again" stands on SB-05 from 10 minutes after paying | On the second day the page is closed, and nobody finds it again |
| 22 | An open bank dispute doesn't stop a buyer's deletion; the screen says that order keeps its details | C21 |
| 23 | Two buttons that answer one question (wait or cancel, new time or money) look the same | We don't push a buyer to the answer that costs the seller less |
| 24 | New terms are agreed to on SB-20 and on SB-33c, in one press for all programs | M80; the first link a fan opens must do |
| 25 | A repeat claim of a free thing looks like the first | M62 |
| 26 | A refund is "being sent" until it has settled | M70 |
| 27 | The new-link form is phase 1, correcting an email phase 3 | The link comes first; the email needs both inboxes |
| 28 | The refused address of a page that stood on an own domain gets a drawn page with a link, not a redirect of a form | `form-action` |

## 12. What this file asks of the others

### 12.1 Calls, data, settings

Asked before 30-api.md was written, and answered there since:

| Need | Answer | Phase |
|---|---|---|
| Send a receipt again with the org key, for SB-04 | C13 `SRV/buyers/resend-receipts { email, sellerId, withinHours }` (M46) | 1 |
| `paidWith` on the buyer's order view | C27 | 1 |
| Cancel with all the money back after the seller moved a call | C36 (M41) | 1 |
| `orderUrl` on one order read | C8, C23 | 2 |
| Count of older orders joined at the first sign-in | C8 `joined` | 2 |
| `BuyerNews` on the sites Worker | C40 (M50) | 2 |
| Fan's own switch for F-07 | C35 | 2 |
| Devices signed in | `GET /public/sessions`, on C9's list | 2 |
| Reasons `damaged`, `seller_no_show`, `by_mistake`, `charged_wrong` | M38: one list for C10 | 3 |

30-api section 12.1 lists the rest it took from here (`/order/email` with `confirm` and `stop`, `/go/<workspace id>`, `/account/emails/undo`, no `/api/auth/start`, "said no" for 30 days, `hasWorkspaces`). M48 closed `ME/purchases/forget`.

After review round 1 this file leans on these new contracts, by the names of reviews/f1-names.md: C37 (guest calls with the visitor's address), C38 (room for buyers), C53 (`settledOutside`), C54 (`sellerAtSale`), C55 (missed call), C56 (`tax-details`), C57 (`FanTerms`), C58 (`StoreSessions`, all links at once), C60 (the rest of a deposit), C61.

After round 2 it also leans on: the order door (M91) and `terms.orderPageUrl` · C30's `late/answer` without a notice, and `why: 'busy'` · C36 `cancelWhy` · C38's check on `<lv>/buy/<block>/check` · C19 `payoutSending: { since, until }` · C15 without `below_minimum` for an ended program (M99) · C58's list of ended sign-ins for presses made signed out · `GET ME/orders?answer=due` (C8), new, for SB-37's late parcels and missed calls; 20-design 2.5's counter needs the same two.

Answered in round 1 too: `ME/deletion` names what is in the way and what is owed, with `why` and `heldUntil` (C19) · `receipt`, `parts[].graceUntil`, `lateNotices`, `lateAnswer`, `missed`, `contactChange` on the order view (C27, C30, C55) · `POST ME/holdings/{id}/downloads` behind the files page (C41) · `reports.contact_email` and the daily limit by order number (31-data, 0096) · `script-src` and `manifest-src` of the buyer site (40-infra 3.6) · every part this file names (20-design 4) and the buyer's chips for a return to post, a late parcel, a missed call, Levuche's question and a deposit whose rest wasn't paid (20-design 2.5).

Answered after round 1: `dispute.inquiry` and `paymentProblem` on the buyer's order view (C27), `DELETE GUEST/orders/{id}/buyer-email` for "Stop it" (C13), `/open/<order>/work` and `/open/<order>/invoice` (C41).

Still needed:

| For | Needs | Phase |
|---|---|---|
| 40-infra.md | Two variables set by hand, off as a rule: `EMAIL_TROUBLE` (sites and buyer Worker: one line on SB-04 and SB-30) and `ORDERS_RESTORING` (sites: SB-05's words while BuildBase is put back from a copy, 12.6). `WRITES_PAUSED` stands there already (1.8); its words are in SB-12 | 1 |

### 12.2 New words (392)

Each is here in its final form, as 50-messages.md section 5 has it under the same screen, the changes of rounds 1 and 2 included (sentences that review findings ask for, 50's wording of them). A script made the list from the texts marked **(new)** above and can compare the two files: every text in quotes here stands in 50 under that screen, or in 5.0. Compared again on Dec 25: none is missing.

| Where | Words |
|---|---|
| all forms | "Fix {count, plural, one {1 thing} other {# things}} to go on:" · "Fix this: " · "Open your order in your browser to keep it." |
| SB-01 | "Book it" · "You pay on the next page, which is secure and run by our payment partner." · "{seller} can’t sell to that email. Use another one." · "We can’t start your payment right now" · "Nothing was charged, and your details are still here. Try again in a minute." · "{seller} charges the {later} to the same card when they deliver, not before." · "Under 18? A parent or guardian has to book this for you." · "One quick check" · "A lot of people are paying here right now. Your details are kept." · "Wait 60 seconds, then try again." · "A lot of payments were started from your connection. Try again after {time}. Nothing was charged." |
| SB-02 | "Step 1 of 2" · "We can’t show the free times right now. Try again in a minute." |
| SB-03 |  |
| SB-04 | "Check your email \| {seller}" · "We sent it again to {email}. It can take a few minutes." · "We couldn’t send it. Try again in a few minutes." · "We’ve sent it 3 times. Look for the newest one, or try another email." · "We just sent it. Give it a minute, then try again." · "It may take longer than usual today." |
| SB-05 | "We can’t show your changes right now. Try again in a minute." · "We can’t show how the work is going right now." · "We can’t show your parcel right now." · "We can’t show your messages right now. Nothing is lost." · "Your call has a new time." · "Receipt sent again to {emailMasked}." · "We’ve sent it 3 times today. Look for the newest one." · "We couldn’t check whether that worked. Look at your order before you try again." · "Your order from {seller}" · "Your receipt went to {email} on {date}." · "{seller} still has to finish your order." · "More about it" · "Paid so far" · "Left to pay" · "Refund being sent" · "Send the receipt again" · "You can ask for a refund until {date}." · "{seller} hasn’t given an email here. Write to us at levuche.com/contact." · "See all your orders from every seller" · "Check again" · "{amount} is being sent back to you. We email you when it’s through." · "Your booking stays as it is." · "This link doesn’t open an order" · "It may be an old one. Look for our newest email about your order, or sign in with the email you bought with." · "Earlier versions" · "{name} is being checked. Look again in a few minutes." · "There’s nothing to download here. {seller} will be in touch, or ask them." · "Show {n} more" · "Your message" · "{seller} sends the way to join before the call." · "Nobody came? {Tell {seller}}." · "{seller} has your order" · "{seller} sent a new file on {date}." · "Sent on {date}" · "{seller} plans to send it by {date}." · "The carrier couldn’t deliver it yet. Check the tracking." · "Delivered on {date}" · "{seller} will send it by {newDate} instead of {oldDate}." · "Cancel what hasn’t been sent? You get {amount} back to how you paid, shipping included." · "You said you’ll wait." · "Canceled. {amount} is being sent back to you." · "Still being prepared: {lines}" · "Something wrong with this link or email?" · "The link you have now stops working. We email the new one to {emailMasked}." · "Check {emailMasked} for the new link. This page closes now." · "We couldn’t do that right now. The old link still works." · "You’ve made several new links today. Try again tomorrow." · "This order’s email can’t be changed here. Ask {seller}." · "An order from {seller} moves to it, with its receipt." · "Done. We sent the receipt to {newEmail}." · "This link no longer works. Ask {seller} for a new one." · "Keep this order with {emailMasked}?" · "Back to your order" · "Open your order" · "We sent the invoice to {emailMasked}." · "{seller} knows it’s on its way." · "We can’t open the label right now. Try again in a few minutes." · "Your receipt couldn’t reach {email}. Save this page’s address: it opens your order. Then write to {seller}." · "Then {change your email}." · "Not your email, or nothing came? Save this page’s address: it opens your order. Then write to {seller}." · "You paid {paid} of {total}. {left} is left. {seller} charges it to the card you used when they deliver your order, not before." · "{left} is being charged to the card you used now." · "Your card was refused for the last {left}. Pay it by {graceUntil}, here, with any card. After that your files from this order no longer open, and {seller} may keep the {paid} you paid." · "Your card was refused for the last {left}. Pay it by {graceUntil}, here, with any card. After that your order is canceled, and you get the {paid} you paid back." · "This order wasn’t paid in full" · "You paid {paid} of {total}. The rest wasn’t paid by {graceUntil}, so nothing more is charged and its files no longer open. Ask {seller} about your {paid}." · "This order was canceled" · "The rest wasn’t paid by {graceUntil}, and nothing was delivered. Your {paid} is being sent back to you." · "Email me the invoice" · "Sold by {seller} ({legalName}), {legalAddress}" · "{seller}’s time for refunds ended on {date}. The law where you live may give you more time." · "Write a message" · "No answer? {Tell Levuche}" · "This takes a few seconds. The page looks again by itself twice." · "We’re checking your payment" · "Don’t pay again. We’ll write to {email}." · "Your files open again until your money is sent." · "{seller} says they paid you {refund} another way on {date}. Not true? {Write to {seller}}" · "Your bank asked {seller} about this payment. They can still refund you." · "It may be an old one. Look for our newest email about your order, or write to {seller}." · "We’re putting some orders back" · "Yours is safe, and so is your money. Look again in an hour." · "{seller} missed your call" · "You choose: a new time, or all {total} back. Choose by {chooseBy}. If you don’t, we ask {seller} to refund you." · "Get your money back?" · "You get all {total} back to how you paid." · "The time to choose is over. We asked {seller} to refund you." · "You choose: a new time, or cancel it." · "All {paid} is being sent back to you." · "{seller} planned to send it by {date}." · "If you don’t answer, we take it that you’ll wait. You can still cancel until it’s sent." · "Do you want to wait? Tell us by {answerBy}. If you don’t say yes by then, your order is canceled and you get {amount} back." · "We didn’t hear from you by {answerBy}, so this was canceled. {amount} is being sent back to you." · "You opened this with your order’s link, so anyone with the link can see it. {Make a new link}" · "We ask the new email to confirm, and tell the old one. The order moves 72 hours from now, so its owner can stop it." · "We ask the new email to confirm. Then the order moves at once." · "Check {newEmail}, and open the link there within 24 hours." · "This order’s email can’t be changed here right now. {Write to Levuche} and we’ll help." · "This order moves to {newEmailMasked} on {movesOn}. {Stop it}" · "Confirmed. The order moves here on {movesOn}, with its receipt." · "Bring this order back to {emailMasked}?" · "The other email can’t open it any more, and you get a new link." · "Your order is back with {emailMasked}. We sent you a new link." · "The time to bring it back is over. {Write to Levuche} and we’ll look." · "Bring it back" |
| SB-05a | "Get help \| {seller}" · "When did it arrive?" · "It wasn’t delivered in time" · "I got the wrong thing" · "I was charged the wrong amount" · "I can’t make it" · "Pick what fits best." · "{name} is too big. Your files can be 25 MB together." · "Add up to 5 files." · "Pick your files again." · "You already asked for this on {date}. We added what you wrote." · "{seller} is closing their site but still answers for your order." · "{seller} closed their site, so your request comes to Levuche." · "You’ve asked several times today. Your last request is still open." · "Asking for your money back ended on {date}. The law where you live may give you more time. You can still ask {seller}, and they decide. {Ask a question}" · "It’s too late to cancel this here. {Ask a question}" · "{seller} pays for sending it back." · "What you paid for shipping isn’t part of the refund." · "We can’t take files right now. Your text is still here." · "Send it without files" · "It should arrive by {arriveBy}. If it hasn’t by then, tell us here. Worried already? {Ask {seller}}" |
| SB-05b | "What was said" · "{seller} said yes. {amount} is being sent back to you." · "I’ve sent it" · "{seller} said yes, but the refund didn’t go through yet. They’ve been told." · "{seller} said yes. They’ll add it here." · "You wrote to Levuche on {date}. We answer {email}." · "Settled on {date}." · "Closed on {date}, because we didn’t hear from you." · "Updated on {date}." · "Sent to {seller}." · "Your refund for {product} didn’t go through, so {seller} has to settle it. They have until {deadline}." · "{seller} missed your call, and you didn’t choose, so we asked them to refund you. They have until {deadline}." · "{seller} said yes. {product} is canceled, and {amount} of {total} is being sent back to you." · "{seller} said yes. Send it back by {returnBy}, or this request ends." · "Tell {seller} what it cost to send, and they pay you back." · "What you paid for shipping isn’t part of the refund." · "It’s on its way back since {date}." · "Send {seller} a message" · "{seller} has your parcel and said no to the refund: “{answer}”" · "You wrote to Levuche on {date}. We answer {email}. {seller} can still answer too." · "{seller} said yes but hasn’t done it, so Levuche is looking at it. We answer {email}." · "{seller} closed their site, so this came to Levuche on {date}. We answer {email}." · "Levuche asked you: “{note}” {seller} doesn’t see this or your answer." · "Answer Levuche" · "Not what you asked for? {Get help with this order}" · "A new parcel is on its way." · "Closed on {date}, because it wasn’t sent back by {returnBy}." · "Closed on {date}, because your bank gave your money back." · "Sent to Levuche." · "We email you that it’s taken back." · "Open your request again?" · "{seller} goes on with it, with at least 2 days to answer." · "Your request is open again." · "The time for this is over. You can ask {seller} again from your order." · "Open my request again" |
| SB-05c | "Ask {seller} a question" · "Hidden by Levuche" · "Part of this was hidden, because it held contact or card details." · "You can add files from tomorrow." |
| SB-06 | "Cancel this booking? \| {seller}" · "{seller} moved this call, so you get all {amount} back." · "Ask {seller} for it instead" · "{paid} comes back. The rest isn’t charged." · "You don’t get money back if you cancel. That was {seller}’s rule when you booked." |
| SB-07 | "Move this booking \| {seller}" · "Ask {seller} for another time" · "Pick a new time" · "{seller} missed your call on {date}." |
| SB-08 | "We’ve sent the last few links already. Look for the newest one. It works for 15 minutes." · "Nothing came? You may have used another email. Or look for your receipt: its button opens your order." · "Bought from several sellers? {See all your purchases}" · "Your browser didn’t keep you signed in. Allow cookies for this site, or open your receipt’s link." |
| SB-09 | "See all your earnings" · "Waiting for you" · "Delete or get a copy of your data" · "Open your earnings to copy it" |
| SB-10 | "{seller} runs this program and pays for it from their own sales. Levuche sends you the money." · "You earn {percent}% of each sale, after discounts, before tax and shipping." · "Paid once you have {minimum}." · "A new PayPal email waits {hold} before we pay to it." |
| SB-11 | "This site takes no new orders" · "This site is closed" · "Open the link in your receipt. If it doesn’t work, look for our newest email about your order, or write to {seller}." |
| SB-12 | "That didn’t come through right" · "Go back and send it again. If you added files, make them smaller." · "This can’t be done from here" · "Open the page again, then try once more. Nothing was changed or charged." · "Using a privacy tool? Turn it off for this site, or try another browser." · "Looking for something you bought? {See your purchases}" · "Too many tries" · "Wait a minute, then try again. Nothing is lost." · "We can’t show your order right now" · "The link in your receipt still works." · "We couldn’t check whether that worked. Look at your order before you try again." · "We’re putting something right" · "You can still read your orders and open your files. What you pressed didn’t go through: nothing was changed or charged. Try again in a few minutes." |
| SB-13 | "This site isn’t open. This is the policy as it last was." · "{Terms}, as it was when you bought" · "This is what the site said on {date}." · "We don’t have a copy from the day you bought. This is today’s version." · "{seller} linked to a page of their own for this, so we don’t have a copy." · "We can’t show this text right now" · "This text was removed. Ask {seller} for a copy, or write to us at levuche.com/contact." |
| SB-14 | "There’s no site at {address}, so there’s nothing to report." · "I bought something and there’s a problem" · "Your order’s own page is the fastest way: open the link in your receipt. Site gone, or no answer? Tell us here, with your order number." · "Order number (optional)" · "Your email, if you want an answer (optional)" · "A product looks suspicious" · "This site isn’t open right now. You can still report it." · "We’ll read it and answer {email}." · "We’ll look at it, but we can’t answer you without an email." |
| SB-15 | "That didn’t save. Try again." · "See everyone who emails you" |
| SB-20 | "Add your email" · "Try again" · "The terms for sharing {seller} changed on {date}" · "Read them and agree by {agreeBy}, or your link stops counting." · "What’s different: {changes}" · "I’m 18 or older and I agree to the terms for sharing these sites." · "This is for {n} sellers you share: {list}. One press agrees for all." · "Agree and go on" · "Your link is paused, because you haven’t agreed to the new terms. Agree, and new sales count again." · "Thanks. Your link goes on." · "Thanks. Your links go on." · "You can ask to join again. What you lost before stays lost." · "Ask to join" · "Thanks. Your link starts again within an hour." |
| buyer site | "Skip to the page" |
| SB-30 | "Working…" · "Sign in with the email that order came to." · "Sign in with the email you joined with." · "That sign-in didn’t finish. Try again." · "Your browser didn’t keep you signed in. Allow cookies for this site, then try again." · "Our emails are slow right now, so your code may take longer. The links in your receipts still work." |
| SB-31 | "From {seller}. {Show all}" · "Orders with files. {Show all}" · "Waiting for you" · "Looking for what you’ve earned? {Earnings}" · "Opening {seller}" · "Continue to {seller}" · "No more purchases." |
| SB-32 | "Everyone you’ve bought from." · "{n} orders, the last on {date}" · "No sellers yet." · "They show here when you buy something." · "Write to {seller}" · "**No sellers yet.** They show here when you buy something." |
| SB-33 | "Email me when a sale counts" · "You don’t share any sites yet. You can join from the foot of a site you like, where it says Affiliate program." · "−{share}, a sale was refunded" · "{year}: {amount} paid" · "{amount} goes out in the next payment, usually within a day." · "Each seller pays once you reach their least amount. See below." · "Read the terms" · "Paused by Levuche" · "Email me when a sale counts, once a day at most" · "None of them" · "Paused until you agree to the new terms. Agree, and new sales count again." · "You can ask to join again." · "New terms for the sites you share. Agree by {agreeBy}, or your links stop counting." · "Tell us your country and legal name to get paid. We need them for our tax records." · "We need a tax form from you before we can pay you." · "Fill it in" · "Your next payment waits until {date}. It keeps your money safe." · "Your last payment came back. No PayPal account with that email yet? Open one, then try it again, or give us another email." · "Nothing here for {email}. Joined with another email? **Sign in with it**" · "New terms for sharing" · "They start on {date}. This covers every site you share: {sellers}." · "What’s changing" · "What you’ve earned is still paid after its hold, however little it is." · "A small amount like this is paid after {date}, once {seller} can’t open again." · "I’m 18 or older and I agree to the terms for sharing these sites." |
| SB-34 | "Not set yet." · "No PayPal account yet? Use an email you can open one with within 30 days." · "We send a link to the new email. Until you open it, we keep paying the old one. After that your next payment waits {hold}." · "We send a link there to check it’s yours." · "Another one" · "That’s the one we use now." · "Is this your PayPal email?" · "Sign in again to change this. It keeps your money safe." · "You’re signed in again. Type your PayPal email once more." · "{programs} can’t pay by PayPal, so this isn’t used there." · "We keep this for tax records. Sellers never see it." · "As on your tax papers." · "I’m paid as a business" · "Tax form on file since {date}." · "Legal name" · "Fill in the tax form" · "We send a link there to check it’s yours. After that your first payment waits {hold}, so nobody else can take it." · "PayPal couldn’t pay {paypalEmailMasked}. Opened a PayPal account with it? **Try this email again**. Or type another one below." · "We’ll try {paypalEmailMasked} again tomorrow." · "Pick your country." · "Type your legal name." · "**Done.** We pay you at {paypalEmailMasked} now. Your next payment waits until {holdUntil}." · "Stop payments to this PayPal email?" · "We go back to the one before, or to none." · "Stopped. Nothing is paid to it, and every device is signed out within a few minutes. Change the password of your email account, then sign in again." · "The time to stop this is over. Write to us at levuche.com/contact." |
| SB-35 | "To use another email, sign out and sign in with it. Orders stay with the email they were made with." · "You said yes on {date}" · "Not you, or a shared computer?" · "Signed out there." · "We’re making it. We’ll email {email}." · "Keep it to 100 characters." · "You asked for a copy today already. Look for the email." · "We couldn’t make your copy. Try again." · "You also have a site. {Open your dashboard}" · "You’ll need a new code on every device, this one too, and a new link at each seller’s site. If you have a site, you’re signed out of its dashboard as well. A seller’s site may take a minute more." · "Someone read your emails? Every receipt’s link opens its order." · "Every link in your older emails stops working. We send you one email with the new ones." · "Also make new links to all your orders" · "Make new links" · "We put your orders, invoices, requests, messages and earnings in one file and email you when it’s ready. The files you bought aren’t in it, and it holds no links that open an order." · "Sign in again to get your data. It keeps it safe." |
| SB-36 | "Your files no longer open, not even from your receipts." · "This is your whole Levuche account. It also signs you in to your site’s dashboard." · "Your bank is looking into a payment to {seller}. That order keeps your details until it decides." · "We’re sending you a payment right now. Try again tomorrow." · "Give up {amount}" · "That isn’t the email of this account." · "Good. Your account stays, and nothing was deleted." · "Bought with another email? Sign in with it and delete that too." · "Sellers have to keep records of their sales: they keep each one without your name and address." · "Save your files" · "Everything you can still open. After your account is deleted none of it opens." · "You have no files to save." · "Back to deleting your account" · "We pay you the {amount} that’s ready first, whatever the least amount." · "You have {amount} that’s held until {date}. Wait for it, or give it up." · "Levuche is looking at {amount} of yours. Wait for our answer, or give it up." · "PayPal holds {amount} for you until {date}. Open an account with {paypalEmailMasked}, or wait until it comes back." · "PayPal can’t pay you the {amount} that’s ready. {Check how you’re paid}, or give it up." · "We need a tax form from you before we can pay the {amount} that’s ready. {Fill it in}, or give it up." · "Your account goes once {what} is done." |
| SB-38 | "You’re signed out" · "The links in your receipts still open each order." · "Still signed in at a seller’s site? Sign out there too." · "You’re signed out on every device." |
| SB-39 | "This is closed for a short while" · "Your orders still open from the links in your receipts." · "We can’t find that order. It may have been made with another email." |
| SB-40 | "Send me a code" · "Undo this change?" · "The email that was added goes, or your old main one comes back. Every device is signed out within a few minutes." · "Undone. Sign in again with your own email." · "The time to undo this is over. Write to us at levuche.com/contact." · "That email has its own Levuche account, so it can’t be added here. Sign in with it to see its orders." · "You can’t remove your main email. Make another one your main email first." · "You can have up to 5 emails. Remove one to add another." |
| SB-50 | "Open the map" · "Show my ticket" · "Ticket {n} of {total}" · "Checked in at {time}." · "This ticket no longer works." · "Open this before you go, or print it." |
| SB-51 | "Free trial until {date}. Then {price} every {period}." · "{seller} ended this membership on {date}." · "You get back {amount} for the time that was left." |
| SB-52 | "Start the course" · "Go on with {lesson}" · "You’ve finished {course}." · "That lesson has moved." · "This course isn’t part of your order any more." |
