# 60 Tests: how we know each phase works

Draft for review, Dec 25, 2026, brought up to the three review rounds (00-master 2.2 and 2.3, M57 to M100). 00-master.md wins over this file. Screens are in 10 and 11, flows in 12, calls in 30, tables in 31, settings in 40, words in 50. This file says what must be true, how it is shown, who shows it, and what stops a release. Nothing here was run. Code read: app 03861b2, os 6a8a75ae, ui d2be61f, sdk f68e596.

Contents: 1 How tests are written and run · 2 Acceptance tests per phase · 3 Permissions · 4 Security and abuse · 5 Data · 6 Design and accessibility · 7 Load and failure · 8 Live checks and go/no-go · 9 What only trying can show · 10 Coverage tables

| Short | Means |
|---|---|
| `SW/` `BW/` `LIB/` `SEL/` | app/sites/src/ · app/buyer/src/ (new) · app/src/lib/selling/ · the selling screens, as in 10 and 11 |
| `ST/` | os/server/test/ |
| `ME/` `WS/` `GUEST/` `SRV/` | BuildBase's four doors, as in 30-api |
| Kind | `unit` one function or a database test · `worker` a Worker's whole answer with a local database · `e2e` a browser (or, for os, the running server with Stripe's test mode) · `dev` live on dev · `hand` a person looks |
| Who | **A** the agent that builds it writes and runs it, CI repeats it · **O** the owner's own step · **L** the lawyer or tax adviser |
| **Words** | This file doesn't repeat words to check. It names them: a key of 50 (`common.changed`), a message (`B-02`), or a row of 50 section 5 as **screen/row** (`SB-05/Still confirming`). A test reads the words from the words file by that name. Words in double quotes stand in 50 letter for letter |
| `be` `db` `fe` `in` `ml` `se` `ub` `us` + two digits | a finding of reviews/r1-backend, -database, -frontend, -infra, -money-law, -security, -ux-buyer, -ux-seller: `se01` is security-01. In the "Ids" column it means: this row turns red if that hole comes back |
| `rc` `bl` + two digits | the same for the third round: reviews/r3-check (its r3-01 is `rc01`) and r3-builder |
| `bd` `sf` `um` + two digits, `ty` + two digits | the same for the second round: reviews/r2-backend-data, r2-infra-security-frontend (its B-01 is `sf01`), r2-ux-money, r2-ten-years |
| **R1** in "Ids" | The row belongs to **Release 1** (M94): downloads, tips and free things, for the first few creators. A package of that release turns it green, and it must be before the release goes to production. Where such a row also tests something that comes later, 2.7 says which part counts now; the pull request writes NOT RUN beside the rest and names what it waits for. A row without R1 waits with its package (70-work). List and gate: 2.7 |
| Test ids | `T0-` to `T6-` acceptance · `PT-` permissions · `X-` abuse · `DA-` data · `DE-` design · `LO-` load and failure · `LV-` live checks · `UN-` untested claims. Ids never change and are never used again |

**Five rules**

1. A contract's own "Tests" line in 30-api ships with the contract. It isn't repeated here word for word: a row here names the contract and says what must be true from outside. Both must be green.
2. A row marked `unit` or `worker` and `e2e` is built in the same pull request as the thing it tests (app/CLAUDE.md, `Tests with every change`; .github/workflows/pr-tests.yml refuses a code change without a test).
3. Every fix starts with a test that fails before it. A test is never skipped, loosened or deleted to get green.
4. Money, sign-in, roles and deletes are tested five ways: it works, bad input, a refused role, the other service down, the same request twice.
5. A result is PASS, FAIL or NOT RUN with the reason. A test that didn't run is never written as a pass, in a pull request or to the owner.

---

## 1. How tests are written and run

### 1.1 Commands, repository by repository

| Repo | Command | Runs | Needs | When CI runs it |
|---|---|---|---|---|
| app | `npm run check` | ESLint, Prettier, types | nothing | every pull request, `Lint and types` (app/.github/workflows/ci.yml) |
| app | `npm test` | Node's own test runner over `src/`, `sites/`, `fonts-checker/`, `pictures/` (app/package.json:24). Phase 2 adds `"buyer/**/*.test.ts"` (40-infra 3.10) | nothing. A local D1 with every migration is made once as a template and copied for each file (app/src/test/d1.ts) | every pull request, `Unit and database tests` |
| app | `npm run e2e:build`, then `npm run e2e` | Playwright on a production build. Starts four things itself: the stand-in BuildBase on 3101, the app on 3100, the sites Worker on 3102 (app/playwright.config.ts), from phase 2 the buyer Worker on 3103 | Chromium, Firefox, WebKit | every pull request, in parts |
| app | `npx playwright test e2e/buy.spec.ts --project=buy-webkit` | one spec, one browser | same | |
| app | `E2E_BASE_URL=… E2E_SITES_URL=… E2E_TARGET=dev npx playwright test --project=deployed --project=deployed-phone` | the read-only checks of `e2e/deployed/` against a real host | the dev sign-in token, in CI's secrets | after every deploy, and nightly at 02:30 UTC (app/.github/workflows/nightly.yml) |
| ui | `npm run check`, `npm run test:e2e`, `npm run test:stories` | types and lint; Playwright on the gallery; every Storybook story with axe | Chromium | its own ci.yml and storybook.yml |
| sdk | `npm test`, `npm run lint` | Vitest; types, tokens, translations, evidence (sdk/package.json:183 to 189) | nothing | its own ci.yml |
| os | `npm run test:unit -w server` | Mocha with fakes in place of the database (os/server/package.json:16, `ST/unit/`) | nothing: Redis database 14, no real central server (ST/unit/redis-test-db.ts) | every pull request |
| os | `npm test -w packages/shared` | Vitest over the shared rules (`packages/shared/tests/commerce-*.test.ts`) | nothing | every pull request |
| os | `npm run local:up`, then `npm run test:e2e:tenant -w server` | Mocha against a running server, worker, MongoDB and MailHog (os/LOCAL_TESTING.md) | the local stack. Selling suites 91e to 99zzd also need `STRIPE_TEST_SECRET_KEY` on a test account with Connect, and Chromium | pull requests that touch selling, nightly 04:23 UTC, in three shards (os/.github/workflows/commerce-e2e.yml) |
| os | `npm run stripe:gate -- --category=payments` | billing against Stripe test mode with real webhooks | Stripe's command line tool | pull requests that touch charging (stripe-gate.yml) |
| os | `ST/manual/*.ts` by `npx ts-mocha` or `npx ts-node` | the chaos walker, the rate limits, keys sent twice at once | by hand, a local server. **Never against production** | never |
| os, website | `npm run check:openapi` with openapi-breaking.yml; `npm run check` (its `test:unit` runs `src/**/*.test.ts`, so `order-door.test.ts` too, website/package.json:15), `npm run e2e` | the published contract breaks no old caller; levuche.com and the order door | nothing | every pull request |

**Two traps, read in the code.** (1) Local stacks and CI of os run without limits: rows that say **limits on** run by a script of their own. (2) Playwright's app and sites share one local D1 file, so a spec that writes it uses `d1()` of app/e2e/database.ts and the patient copies (e2e/patient-d1.mjs), never its own connection.

### 1.2 Which kind for what

| What is being shown | Kind | Why |
|---|---|---|
| A rule, a sum, a date, a word, a state table | unit | thousands of cases in a second, any moment as "now" |
| What an address answers, its status, headers, forms, what is written to D1 | worker | no browser, real SQL |
| A person gets from A to B, on a phone and a computer | e2e app | the stand-in plays BuildBase, Stripe and PayPal |
| BuildBase's money, races, events, emails | e2e os | real Stripe test mode, MailHog for the emails |
| Two systems together: events, emails, Stripe's own parts, keys, limits | dev | the stand-in can't be wrong the way the real one is |
| Look, voice, a mail app, a camera at a door | hand | |

Every flow has at least one row in each of: the layer that owns its rule, one browser run, one live run on dev.

### 1.3 The stand-ins, and what they must learn

The browser tests talk to a stand-in BuildBase: `app/e2e/mock-buildbase.mjs` (sign-in, teams, emails), `stand-in-selling.mjs` (2,375 lines) and `stand-in-affiliates.mjs`. A contract test compares each answer with BuildBase's published contract (app/src/lib/selling/stand-in.test.ts, contract.ts), so it can't drift. Rules: a new BuildBase call goes into contract.ts first, then the stand-in, then the screen; every refusal in 30-api's code table that a screen shows can be provoked by a `/e2e/` helper; the stand-in keeps no rule of its own that BuildBase also has, when BuildBase's shared package or SDK exports it.

**One thing to keep right.** The stand-in must refuse an app-server key on `GET /api/marketplace/sellers` and `…/pause`, as BuildBase does (30-api 1.1): those two routes answer 403 in the stand-in, and C24's take their place, for a key with the staff grant only (T1-53, T1-98).

| Phase | Must learn | New helpers |
|---|---|---|
| 0 | 403 on `/api/marketplace/*` for the org key · an editor and a custom role get 403 on every sales route when `strictSellingRoles` is on · fans without a PayPal address in the seller's answer · an order link of 43 and of 46 characters · 429 for one visitor with its three limits, and `seller-hour`, `seller-day`, which a passed check lifts (C38), `humanChecked` · every link it puts into an email names the door (`ORDER_URL`), and a small stand-in of the door sends on to 3102 (C63) | `POST /e2e/order-link { orderId, kind: 'legacy' \| 'ring' }` · `POST /e2e/settings { key: value }`, sets any setting of 30-api 1.8 |
| 1 | C2 open items, close, undo · C3 dispute rows, facts, PDF · C5, C27 facts on an order · C6 choices and readers · C7 `seenRefunded`, failed and pending refunds · C8 filters, 25 a page, `counts` · C13 resend · C19 deletion facts · C23 link · C24 · C25 metadata and `updatedSince` · C28 staff look · C30 with both kinds of silence · C36 · **the guest calls below `SRV/guest/orders/`** (C37), and 404 on them when a test asks for the BuildBase of before · C39 find and the staff grant · C52, C53, C54, C59, C60, C61 · `order.refund_settled` apart from `order.refunded` · C27's masked answer after 24 hours · `linesOwed`: refunded, lapsed and lost lines count nowhere; `came_back`; `close-abandoned`; `endedBy` on programs (C2) · `goods`, `shipping`, `tax` and `feeKept` on refunds, `settled-outside` on a sale (C7, C53) · `cancelWhy` beside a `cancel` that stays yes or no (C36) · `late/answer` without a notice, `no_time`, `busy` (C30) · `shipment.sent` (C52) · `Idempotent-Replayed` on the guest calls (C37) | `/e2e/dispute { orderId, state, dueInDays, outcome, inquiry }` · `/e2e/refund { orderId, result: 'ok' \| 'pending' \| 'failed' \| 'later-failed' \| 'no-answer' }` · `/e2e/seller` gains `stopped`, `rejected`, `closing`, `closed`, `balance` · `/e2e/orders { workspaceId, count }` makes 1,001 at once · `/e2e/event { name, orderId, times, delayMs, lost }` sends a signed event, twice, late or never · `/e2e/down { part, mode: 'refuse' \| 'slow' \| 'hang', workspaceId }` |
| 2 | sign-in for a second client with `access: 'buyer'`, its list of allowed routes, `GET /public/session` · `ME/orders` with `joined`, `ME/sellers`, summary, payee, notices, export, deletion · one person with orders at two sellers and shares in two programs · C56 needs and reasons · `pausedFor` · the buyer Worker's `StoreSessions` and `FanTerms` run for real, on local databases · `GET SRV/session-ends` (C58) · `payoutSending` and PayPal's refusals in `ME/deletion` (C19, C21) | `/e2e/person { email, orders: […], programs: […] }` · `/e2e/payee { userId, state }` · `/e2e/session-end { session }` |
| 3 | requests, options and clocks by a moved "now" · guest messages and files · link versions, corrected email · customers · the helper's two permissions · C55 · `accept` that is refused, that stops half way, that is pressed again, with `lines` (C10) · a `problem` answered with a return · `ME/orders?answer=due` (C8) | `/e2e/now { plusMs, workspaceId }`: this workspace's clock only, so tests side by side don't see it · `/e2e/request { orderId, state }` |
| 4, 5 | emails, owner change, tickets, memberships, course | `/e2e/subscription { orderId, state }` |

Beside them: **Stripe's page** is the stand-in's `/item-checkout` with Pay and Cancel; **PayPal** is a line in the stand-in's fan state, and in os a real little server, `PaypalStub` (ST/helpers/paypal-stub.ts), that keeps PayPal's rule of one batch for one request id. `/e2e/down` answers per workspace, as `/e2e/selling-off` does today, or tests running side by side break each other.

### 1.4 Fixtures and people

Every spec makes its own creator and site (`newCreator()`, `newHandle()`, `livePage()` in app/e2e/live-page.ts), never shares one, never leans on order of running. New in phase 0: `app/e2e/selling-people.ts`.

| Person | How a test gets them | Used for |
|---|---|---|
| Owner | `signInAs(page, newCreator())` | everything of S- |
| Admin, editor, viewer | `teamPage(…, role)`, `setRole` (exist) | roles |
| Shop helper (3) | same, role `shop_helper` with the two permissions of C22 | roles |
| Owner of another site | a second `newCreator()` with a site that also sells | isolation |
| Guest buyer | no session, only the order's link from the stand-in's `/item-checkout` | FL-02 |
| Buyer at one seller | `/access` link read from `GET /e2e/emails` | SB-08, SB-09 |
| Buyer with an account (2) | the buyer client's sign-in at the stand-in's hosted page | SB-31 on |
| Fan of one, of two programs | `POST /e2e/fan` (exists) twice | FL-15, FL-16 |
| Person who is all of it | owner, bought from another seller, fan of a third | FL-05 |
| Guest creator with no email | session `e2e-guest-…` (exists) | SS-02, D12 |
| Two sellers on one site, before and after a handover | `POST /e2e/seller { workspaceId, former: true }` makes a second seller row with orders of its own | DA-20, T4-08 |
| A creator with a domain of their own | `ownDomainPage()`, new beside `livePage()` | M65 |
| Levuche staff, and a person who isn't | session `e2e-staff` (exists), any other | SS-29 |
| AI agent of an owner | a session marked `agentClient` (C59) from the agent sign-in of e2e/agent.spec.ts | M21, M75 |

**Fixed set of orders**, one helper `oneOfEach(site)`: a download, a pay-what-you-want download, a free download, a tip with a message, a paid call tomorrow, a free call in 9 days, a shipped order with two lines, a service order with a deposit, and from phase 5 a ticket, a membership, a course. FL-17's test, the four-state test of the order page and the erasure test all use it.

**Texts used for stress**, one file `app/e2e/words-that-break.ts`: 60 letters without a space · an Arabic name · a Hindi name · an emoji family · `<img src=x onerror=…>` and the other strings of X-15 · a street with line breaks · ¥ without decimals · an amount of nine digits.

**No real people.** Addresses are `…@example.com`, names are made up. A recorded answer from dev loses every id, address and name before it is saved (rule in stand-in.test.ts, top comment).

### 1.5 Moving time

| Where | How | Rule |
|---|---|---|
| BuildBase services | every new function that reads the clock takes `now: Date = new Date()` as its last argument, as today's do (os/server/src/services/marketplace/gifts.service.ts:220, item-pause.service.ts:84) | a unit test passes any moment. A bare `new Date()` inside a rule is refused in review |
| BuildBase, a whole pass | the hourly pass's steps take the same `now`; the os suites age rows with `setTenantFields` (ST/e2e/helpers/tenant-db) and then press `Reconcile now` in the console, as suite 99c does | |
| Memberships | Stripe's test clocks, as in ST/e2e/tenant/99e-commerce-subscription-terms.test.ts:467 and patterns.ts:385. BuildBase reads the clock's time for a subscription on one (os/server/src/payment/stripe/utils/stripe-clock.ts:8) | test mode only. A clock belongs to one seller's account |
| Levuche | stores and jobs take `now`; Node's `mock.timers` in unit tests; the stand-in's `/e2e/now` in browsers | |
| **Dev, live** | There is **no** clock on BuildBase that moves requests, closes or booked calls: I looked for one in os/server/src and found only Stripe's. 40-infra I3-04 leans on one. So a script is part of phase 1: `os/server/src/scripts/age-selling-rows.ts`, run from the run-migration workflow by the owner. It takes an order or seller id and a number of days, moves every date of that sale back by it (order, line, request clock, late notices, a deposit's last day, `windDown`, booking), refuses any environment but development, and prints what it moved | without it the 72 hours and days 3, 6, 7, 30 and 180 can't be seen live |

Edge cases for every clock: one minute before, exactly at, one minute after; the night a zone's clocks go forward and back; Feb 29; a zone 14 hours ahead.

### 1.6 Stripe, without writing a card number

| Need | Way |
|---|---|
| A payment in code | Stripe's named test methods: `pm_card_visa` and the names below (docs.stripe.com/testing, the tab for PaymentMethods) |
| A payment on Stripe's own page | the os helper `pay()` (ST/manual/connect-e2e/pay.ts), which finds the fields in every layout. By hand: the page's own test sandbox and the number shown in Stripe's docs under the name |
| Money that can be refunded at once | `pm_card_bypassPending` |
| A dispute · only a question · two disputes · a fraud warning | `pm_card_createDispute` · `pm_card_createDisputeInquiry` · `pm_card_createMultipleDisputes` · `pm_card_createIssuerFraudRecord` |
| A refund that is pending · that fails minutes later | `pm_card_pendingRefund` · `pm_card_refundFail` |
| A saved card that is refused for the rest | `pm_card_chargeCustomerFail` |
| A card from a blocked country | `pm_card_de`, `pm_card_in` |
| Winning or losing a dispute | the answer text `winning_evidence` or `losing_evidence`; Stripe's docs say its embedded parts take it in the box for additional information, so SS-20's list can be tried to the end |
| A seller | the two test sellers of commerce-e2e.yml, or Stripe's test sign-up on dev |

**Rule: no card number, not even a test one, in a file, a test, a log, a pull request or a message.** Name it. Never a real card on dev, never a test card on production; `STRIPE` keys in tests are test keys, and the gate refuses a live one.

### 1.7 PayPal

| Need | Way |
|---|---|
| Every rule of sending, asking again, one batch once | os suites with `PaypalStub`: `itemState` sets SUCCESS, UNCLAIMED, FAILED, RETURNED; `refuseNext` refuses once |
| Refusals of the real thing | PayPal's sandbox test values in the payout's note, such as the ones for no money and for an account that may not send (developer.paypal.com, on testing Payouts) |
| Money really arriving | dev, PayPal's sandbox with the owner's app, once per release that touches payouts |
| Unclaimed for 30 days | can't be waited for: the stub says RETURNED. In the sandbox send to an address with no account, look for UNCLAIMED, cancel the item |

After any dev test the owner's test settings go back the same day: 72 hours, confirm on, 30 days held, least $25, `payeeDetails` on (40-infra I2-12).

### 1.8 Only on dev, never only in tests

Emails arriving in Gmail, Outlook and Apple Mail · Stripe's parts inside the dashboard · Stripe's dispute list · hosted sign-in on a phone · keys with fewer rights · Cloudflare's limiters and custom domains · the service bindings between Workers · webhooks lost and found again · wallets and Link at checkout. Each stands in section 8 or 9 with who does it.

---
## 2. Acceptance tests per phase

A phase is done when every row of it passes, and every row of the phases before it still does. "Ids" says what the row proves; the tables of section 10 are made from that column.

### 2.0 Phase 0: repairs and groundwork

| Id | Given | When | Then | Ids | Kind | Who |
|---|---|---|---|---|---|---|
| T0-01 | A deleted site with a "Put on sale" press, one without, both 31 days old | the purge runs | the first keeps every row and its workspace, the second goes | R1, C43, D1, FL-17, db25 | unit | A |
| T0-02 | the same, and BuildBase doesn't answer | the purge runs | nothing is purged, one log line | R1, C43, FL-29 | unit | A |
| T0-03 | A receipt link made before the ring | before the ring · with a ring of one key, of two · after the old secret changed in the test server, with `ORDER_LINK_LEGACY_SECRET` set | it opens each time. With the saved value missing it doesn't: that is the proof of M55 | C12, FL-20, FL-04 | unit os, e2e os | A |
| T0-04 | `ORDER_LINK_SIGN=ring` | an order, cart, resume, gift, calendar, calendar sign-in and payout-confirm link is made | each matches its shape of 31-data 4.17, opens on BuildBase and on Levuche; an order's is 46 characters | C12, SB-05 | unit os, worker | A |
| T0-05 | The server starts, with the saved secret right, wrong and missing | its log is read, an old link is opened | one line, `legacy secret matches` or `legacy secret does NOT match`, never a value. With a wrong saved secret a link made today still opens | C12, in08 | unit os | A |
| T0-06 | An editor and a custom role, saved lists with and without `selling:view` | each opens Orders, the CSV, and every sales route of BuildBase by hand | 403 on all; owner and admin as before; another app without the setting sees no change | R1, C22, SS-08 | unit, unit os, dev | A |
| T0-07 | A fan with a confirmed and a waiting PayPal address | the seller reads the program, the fan, the CSV and the event | the whole answer as text holds neither address nor the last four; that there is an address does show | R1, C14, SS-13, FL-15 | unit os, e2e | A |
| T0-08 | An admin with `selling:manage`; an editor | asks for Stripe's parts | onboarding, account, documents and bank are in `denied`; the payouts list **without bank details** and disputes open for the admin too; the owner gets all; the editor is 403 for everything | R1, SS-14, C3, sf09 | unit os, dev | A |
| T0-09 | Limits on, 100 addresses, one buy key | 400 buys in a minute · 11 from one address · 301 emails | no 429 · 429 for that address only · 429 for emails while a buy still works | C26 | hand os script, dev | A |
| T0-10 | Every template of today, and one with `{{#if}}` and `{{#each}}`; a product called `<a href=…>{{orderLink}}` | rendered before and after the change; the new one full, with each field missing, with an empty list; saved by the new `PUT …/content` and, one part alone, by the two routes of today | today's are the same byte for byte; no empty line, no `{{` left, the product's name is printed, in a subject, a loop and an if. The new route refuses a missing text part and an unknown field, 422; the console's editor and other apps go on saving one part | R1, C27, be11 | unit os | A |
| T0-11 | Every version of Levuche's own terms, every tick-box sentence | archived twice; one byte changed; the bucket refuses; every hash in `consents` is opened | one object; the check fails; the caller stops and nobody can agree; each opens, because the hash is that of the body alone (`legal-body`), with the two test values of 40-infra 5.2. The lock on `legal/` goes on only after that. No seller's text is ever under `legal/` | R1, C45, SB-13, in05, db04 | unit, worker, dev | A |
| T0-12 | `issues` in the wrangler files | the file is read by a test; then the staff button makes one error, and the **same** one two hours later | test red without it; the owner gets **two** mails, the second while the first issue is still open | R1, FL-29, in12 | unit, hand | A, O |
| T0-13 | The list of reserved names | someone claims `buyer`; a page is named `messages` | refused with the usual words; a site that had the name keeps it | R1, FL-30, FL-17 | unit | A |
| T0-14 | The selling tables in their new shape, in `levuche-app` (0097, 0099), with rows of every kind in the eight old ones, and with none | the files run; today's Workers go on writing for a minute; then a write with an empty id, a date of 20 characters, an update of an insert-only table | every old row is there unchanged, old code still writes, Q12 is 0 the next day; each bad write is refused by the database itself. An order id, a seller id of 1 and of 64 characters go in, 65 don't: no fixed shape (M97) | R1, C44, C45, C46, M93, M97, ty06 | unit, dev | A |
| T0-15 | Both wrangler files | the switch test reads them | a switch with two values, or not in 40-infra 1.8, fails | FL-29 | unit | A |
| T0-16 | `app-ui` and `data-table` | a plain Worker bundle draws one of each part, `next/*` not installed there | builds and draws; lint rule 11 fails on a new import | C41 | worker | A |
| T0-17 | One light, one dark, one automatic creator, and a page with no look | `/buy`, `/order`, `/access`, `/account`, `/affiliates` at six widths, dark at 390 and 1280 | layout check and axe clean | F1, F22, SB-01, SB-05 | e2e | A |
| T0-18 | The ui package | each preset and look is measured; each starting button is hovered; `BuyerAccount` draws each kind of purchase; `Badge` strong; an error under a field | contrast 4.5 and up for every look and preset, F6's two new pairs too; opacity stays 1; right icon and chip; lone links 44 tall; an icon beside the error | F5, F6, F9, F10, F11, F12, F27 | e2e ui | A |
| T0-19 | The dashboard in dark | selling menu, setup list, section picker, sub-menu headings | the marker is amber and seen, words readable, no capitals; lint rules 1, 2, 8 are errors | F2, F3, F4, F24, F29 | e2e, unit | A |
| T0-20 | kit, app, website | `.saas-os-ui` is searched; the SDK's parts are drawn | it stands in kit alone; app and website name one kit tag | F15, F16, F30 | unit, e2e | A |
| T0-21 | The design skill | a person who didn't write it reads the dashboard part | no rule of levuche.com is taken for one of the dashboard | F31 | hand | A |
| T0-22 | Backups | `Run workflow`; then with no bucket named, with a wrong one, with a file that lost rows | a file with rows for each database; then red, not green, and one public issue opens that says only that it failed, with the link; a second time adds a comment. No log line and no issue holds a count or a size | R1, FL-29, in13, in14 | dev | A |
| T0-23 | One sale at 22:30 on 8 December in New York; $20, $12.50 and ¥500; two currencies on one page | `buyerDate` in both styles, English and Hindi; `formatMoney` in a column | "8 December 2026" in a sentence, "8 Dec 2026" in a row, never December 9 and never the American order; what was paid always shows its cents, `formatPrice` stands only on price tags; the code follows the sum when two currencies meet; lint rule 18 fails on `formatPrice` where money moved | fe03, fe13 | unit | A |
| T0-24 | A creator's saved colors that pass today and fail only F6's two new pairs | Publish; the Design tab; an agent's publish | all go through; the Design tab and `check_design` show it as advice | M84, F6, fe04, SS-07 | unit, e2e | A |
| T0-25 | The deploy step that saves the terms | a new version not in the archive; an old one missing; BuildBase or R2 silent; no key in the job | red; a warning; a warning, the deploy goes on; red with a line that names the key. A hotfix with no new text never waits for it | R1, C45, in06 | unit, dev | A |
| T0-26 | The DNS of levuche.com | `check-zone.mjs` by hand and nightly, as a job of its own, with a planted name that points to a host that isn't ours | red with the name, and the issue it opens says that the check of our names failed, not the browser checks; no request to a host that isn't ours or BuildBase's carries the dashboard's cookie | R1, M73, se03 | unit, dev | A, O |
| T0-27 | `WRITES_PAUSED` on in the dashboard, on app and sites | a save, a publish, a buy, a refund press, a webhook; each cron at its time; pages and orders are read; a deploy; a restore of the database | every write 503 with `common.paused`, a whole page with `SB-12/503, writes paused`, what was typed kept; crons do nothing; reading works; still on after the deploy and the restore; `/_health` says `writesPaused` and stays `ready`. It stands in no wrangler file and no table | FL-29, SB-12, in10 | unit, worker, dev | A |
| T0-28 | App and sites of one commit; of two; one with no `build` | the deploy's check runs | green; red with both values within a minute; a warning. `/api/health` and `/_health` answer the same value as the commit | in11 | unit, dev | A |
| T0-29 | `BUILDBASE_BUY_TOKEN` set, and missing | a guest checkout, a referral click, shipping rates; `/_health` | the buy key is used for the first two, the other key for rates; without it everything runs on the old key; `buyKey` says which; every field of 40-infra 10.3 is there | in16, C26, C38 | worker | A |
| T0-30 | Each job's last good time: fresh, a minute under its limit, a minute over, never, a store that doesn't answer | `/_health` is read; the Archive job runs after a seller replaced a delivered file, and after one vanished | `jobsFresh` true, true, false, false, false, `stale` names the job and nothing else; `ready` never changes; a file taken away on purpose raises nothing, the vanished one an alert | FL-29, in20 | worker | A |
| T0-31 | The workflow `Run a data script` | each script with no option, `--write`, a name not on the list, `; rm` in the options, production from a branch, two at once | a dry run that writes nothing; done; not offered; refused; refused; the second waits. The public log holds done, failed, `same` or a table's name; counts are in the private bucket | R1, in14, M88 | unit, dev | A |
| T0-32 | Limits on, `checkoutLimits` on, 40 sellers | 6,000 checkout starts in a day from 2,000 addresses, the app's alert number set to 25,000 · 300 starts at one seller in an hour, then a real buyer · 2,000 in the day, then one · 11 in a minute, 61 in an hour, 201 in a day from one address · the check passed, then 21 more · scripts off | all let through, one alert at 20% of the app's number · **that buyer meets `SB-01/Many checkouts at this seller or from here`, passes the check once and pays**; their start doesn't count for the seller, so the page never comes twice; other sellers' buyers see nothing; staff can give more room · the same · that address only, with the form kept · 20 go, the 21st is the only flat no: `SB-01/Over this visitor's own number` with its time · the line to wait, always there, works. **No number of a seller or of the app refuses a sale.** Setting off: as today | C38, M72, se04, sf02, SB-01, SB-12 | hand os script, worker, dev | A |
| T0-33 | Creators signed in on several devices | the script `end-sessions` runs for this one organization: dry, for real, again; then without `--tenant`, and with a key this server doesn't serve | they sign in again and find everything; the dry run only counts; the second run ends nothing more; another organization's people, and live while dev is run, stay signed in; the last two are refused and nothing runs | R1, M73, se03, bl02 | unit os, dev | A, O |
| T0-34 | The order door on levuche.com, of the website's Worker | a link with order and key by GET and HEAD, at `/order` and at `/order/late`, `/missed`, `/email`, `/undo-withdraw`, `/help`, `/messages`; the same with `gift`, `next=https://evil.example`, a value of 201 letters; `/orders`, `/order/a/b`, `/order.html`; no order in it; POST; `ORDER_PAGE` empty, http, with a user name, with only a password, with a query; plain http; `/ORDER` | 302 to the same path and query on `ORDER_PAGE`, empty body, `no-store`, `no-referrer`, no cookie; `gift` goes on, it is the tenth name of the list; what isn't on it is dropped; not the door's; 302 all the same; 405; the page we know; https first; ends at the door after the lower-case redirect. A minute later Workers Logs of dev hold no `token=`. In a browser the address bar ends on levuche.page and `document.referrer` is empty. An old `levuche.page/order` link opens as before | R1, C63, C42, M91, FL-04, ty02, bl01 | unit, dev | A |
| T0-35 | BuildBase with `terms.orderPageUrl` set to the door; another app with its own address; none set | a receipt, a gift, a booking with its three links and a parcel email are sent on dev; a test looks for any other place that builds such a link | each names `levuche.com/order…`; the receipt, the booking and the parcel open their order. **The gift mail's link holds `gift` and no `order`, and its token doesn't open the giver's order**; what it opens comes once we sell gifts; the other app's names its own; no link at all. One function builds the four of an order, `orderUrlFor`; `giftLink` stays its own; Levuche's emails take `url` from C23, never from a constant | R1, C63, C23, M91, ty02, rc01, bl01 | unit os, dev | A |
| T0-36 | Every SQL text in the app, the sites Worker and the scripts | `selling-db.test.ts` reads it; a test holds a planted query that joins `sites` with `order_origins`, one `batch()` with both groups, one ask through `env.DB` by hand | the three planted ones fail, today's four joins are gone; every selling table is reached through `sellingDb()` alone; none has a foreign key to `sites`; the two named exceptions stand in the test by name | R1, M93, C44, C46 | unit | A |
| T0-37 | A creator's own domain, over the limit | the form is sent on; then posted to `/buy/<block>/check` from another origin, with `Origin: null`, by GET, with typed HTML in a field | the 429 page has no box there but a button that leads to `<handle>.levuche.page/buy/<block>/check`; the browser sends the real `Origin`, because this one page has `Referrer-Policy: strict-origin`; the form stands there filled in, with the box; the check passes, the next press stays there and Stripe opens (Chromium); 403; 403; 303 to the product; shown as text. That path makes nothing and asks BuildBase nothing | C38, SB-01, M65, sf01, rc02 | worker, e2e, dev | A |
| T0-38 | The Cloudflare tokens in their environments | a pull request whose preview step lists databases, reads the backup bucket, changes a bucket's lock rules, deploys to production; each real workflow once: deploy, preview, backup, fonts, and the data script once P0-08 brings it | each try is refused, written down with its answer; each workflow green; then, by the owner (I0-39b), the old repository secret is gone. The backup is green every night in between, because the new key stood there first (I0-39a). CODEOWNERS covers `.github` and `scripts` | R1, sf08 | dev | A, O |
| T0-39 | Both domains | `check-zone.mjs` reads end date and lock each night; once with a limit of 9,999 days; once with a lock taken for gone in its test data | green with both dates in its log; red; red. A domain that ends in under 400 days is red too, so both are paid ahead first (I0-40). Two people have the registrar's notices at addresses on another domain | R1, M100, ty02 | unit, dev | A, O |
| T0-40 | An organization with a Slack address saved, the right to read secret values given for agents | an agent reads the settings by the console's connection, and each list; the console's own form is opened, saved unchanged, then with a new address | no answer to an agent holds the address, whatever is allowed; the console reads `slackWebhookSet: true` and draws an empty box; saved unchanged the old address stays; the new one takes a test message; the blueprint of an organization with an address exports it as set and plans no change | R1, M53, M21 | unit os, dev | A |
| T0-41 | Today's server key; a key without the right; a person's session | `GET SRV/sellers?workspaceId=`, by `ids`, one by id, one of another organization, one that isn't there; any other method | id, workspace, state, shown name and country; no email, no Stripe id, no payout data; 404 for the last two; 403 for the key and the session; nothing can be written here | R1, C24, M26 | unit os, dev | A |
| T0-42 | A site with a seller and orders from before; one on sale that never sold; one that was deleted | the two fills run dry, for real, again; then `order.paid` comes twice; a free claim is answered; an order comes on the deleted site | dry writes nothing; one row in `site_sellers` a site; `first_order_at` is the day of the **first** order and never moves; both ways of selling set it at once; the deleted site is back as offline and says that a close is owed. Run again after the release, the fill finds what came in between | R1, C44, C43, M83, FL-02 | unit, dev | A |

**Done when, from the master:** error alerts arrive T0-12 · dev key renewed LV-02 · key limit raised T0-09 · names reserved T0-13 · purge guard live T0-01 · the order door T0-34, T0-35 · the selling tables behind one function T0-14, T0-36 · key ring T0-03 to T0-05 · text archive T0-11 · shared UI ready T0-16 · tests drive dark and auto themes T0-17. Also who may see what (M53): T0-06 to T0-08; names T0-26, T0-33; room for buyers T0-32, T0-37 · tokens and names cared for T0-38, T0-39.

### 2.1 Phase 1: make selling safe

**Buying and coming back**

| Id | Given | When | Then | Ids | Kind | Who |
|---|---|---|---|---|---|---|
| T1-01 | Scripts off, a phone, three browsers | a download, a pay-what-you-want, a tip, a free call, a service with a deposit and a shipped order are bought | each ends on its order page on levuche.page, coming back from Stripe straight there and from the receipt through the door, also for a site with a domain of its own (Chromium); the tax line stands on everything paid, never on a free claim; the button's words fit the type | R1, FL-02, SB-01, D20, M65 | e2e | A |
| T1-02 | SB-01 with a wrong email, a missing answer and an amount too low | Continue | 422, the tab as `common.fixTitle`, the list of `common.fix` on top with a link to each field; **the list has the focus**, not a field; everything typed is kept, nothing sent to BuildBase | SB-01, D35, ub28 | e2e, worker | A |
| T1-03 | One drawn form | pressed three times at once · again after a time-out · on another network between presses · with the amount changed · after 25 minutes · the network's country changed, or the seller published, between two presses | one order and one page of Stripe's for the first three; a second checkout for the fourth; a fresh form key for the fifth; one checkout for the last | R1, C49, FL-02 | worker, unit os, dev | A |
| T1-04 | BuildBase slow (9 s), refusing, 429 once, 429 twice; price changed; last one gone; country blocked; own address limited | Continue | each shows its own drawn words of 50 section 6.2 with the form kept; that nothing was charged is said only for the codes marked for it | SB-01, SB-12, D9, D22, FL-29 | worker, e2e | A |
| T1-05 | `/buy`, `/order`, `/access` | 400, 403, 404, 405, 429 and 503 are provoked; a program asks for a file | a drawn page with a way on and a code to quote; the program gets no page | SB-12, D9 | e2e, worker | A |
| T1-06 | A sold-out card, a card with 2 left, a product on no page | the creator's page is opened | "Sold out" with no button, before any press | SB-01, D19 | e2e | A |
| T1-07 | A call sold by someone in New York | a buyer in Tokyo picks a time, in a week with a clock change | both zones named, no time twice, "Step 1 of 2" then "Step 2 of 2"; `SB-02/Under 18` stands there and belongs to the terms' version; the time is held 30 minutes and free again after | SB-02, FL-13, ml23 | e2e, unit | A |
| T1-08 | A free product | claimed by a new address · again by the same · again too soon · `SB-04/Send it again` four times, and three quick presses · from another browser | the first three answers have the same status, words and headers; the receipt goes again when the limit lets it; three sends, then the third line of that row; quick presses send one and say so; the other browser never sees the address. No screen says that someone has it already | R1, FL-03, SB-03, SB-04, C13, C49, D10, M62, ub04 | e2e, worker | A |
| T1-09 | A paid order whose event is late | the buyer comes back, also with a screen reader | `SB-05/Confirming`; the page loads again **twice, after 3 and after 10 seconds**, then stands still with `SB-05/Still confirming` and its button; no third reload, no `Refresh` header after it; the button brings the paid order. `n=abc` counts as 0 | SB-05, D11, D43, ub08 | worker, e2e, hand | A |
| T1-10 | One order in each state of 10-screens-buyer 3.4 | its page is opened | heading, line and parts as in that table, for each row; never two headings; unpaid leads to the product, not home; from the second day the headings of `SB-05/Download, tip, or shipped`, while a call and a service keep theirs | SB-05, FL-02, D24, D25 | e2e, unit | A |
| T1-11 | An order with 2 lines, a coupon, shipping, tax, a part refund | its page and its receipt | date, way of paying, tax, refund window; the sum adds up to the cent; Link shows no last four; fee and fan never in the HTML; what the link shows after a day: T1-102 | SB-05, C27, D26 | unit, worker | A |
| T1-12 | An order bought under refund policy 3; the seller is on 5 now | the policies as they were (`SB-05/Policies`) are opened on a live, offline and closed site | version 3 word for word; hash checked; a wrong token shows none; an order from before phase 1 says `SB-13/Copy missing` | SB-13, C45, D16 | worker, e2e | A |
| T1-13 | A buyer, and a stranger | both ask for a sign-in link; a sixth time in an hour | same answer; the median of 50 answers differs by under 20 ms; the sixth gets `SB-08/Asked again within the hour`, both do. How many mails: T1-144 | SB-08, FL-04, D27 | worker, dev | A |
| T1-14 | An emailed link | opened by a mail scanner (GET), then by the person, then again; after 15 minutes; on a closed site | the GET signs nobody in; the press does; the second is refused with the email box | SB-08, FL-04 | worker | A |
| T1-15 | 21 purchases of five kinds at one seller; none | `/account` | two pages, own icon and button per kind; empty offers another email and never says other orders exist | SB-09, F9, F10, D28 | e2e, worker | A |
| T1-16 | A German buyer of an order made in the US; visitors in the UK, Monaco, India, Brazil, Cuba | opens it, downloads; then each tries a paid product and a free one | the first two work; paid is refused to all; **free works in India, Brazil and Mexico only**, not in the EU, the UK, the Isle of Man or Monaco, never in the three. The screen is `SB-01/Not sold here` | FL-28, SB-01, SB-03, FL-03, M61, ub01 | worker, unit | A |
| T1-17 | News stopped by the link in an email | the seller renames the site and sends again | not sent; one press in the mail app works too; another seller's news goes on | SB-15, SS-12 | e2e, unit | A |

**The money, and who is told**

| Id | Given | When | Then | Ids | Kind | Who |
|---|---|---|---|---|---|---|
| T1-18 | Card, Link and a wallet; a declared country; none; an order in parts | paid, or claimed | `buyerPlace`, `buyerCountry`, `taxRecord` filled once and never again; billing beats IP; **a parcel billed in California and sent to Texas is Texas**, a download California; the region and the US or Canadian postal code are kept, taxed or not; a business's tax id and the day's rate too; `unknown` only when Stripe answered and had nothing, else the next pass fills it; each reader sees only its fields | R1, C5, FL-28, ml16, db18 | unit os, e2e os | A |
| T1-19 | An item that limits countries, a German card, a US visit | paid without a billing country, then with DE | never decided from the card or the network; refused and refunded, B-05 | R1, C5, FL-28 | unit os, e2e os | A |
| T1-20 | The site's owner, an admin, a removed member, an open invitation | each buys, signed in and as a guest, with capitals in the address; then claims a free one | the first two are refused with neutral words; the others may; free always works; when the look-up fails the sale goes on | C4, SB-01, FL-02 | unit os, e2e | A |
| T1-21 | An owner, an admin, an editor, a helper | one sale; the event sent three times; the admin refunds | S-01 once each to owner and admin; S-07 to the owner alone, once the refund has settled; nothing to the editor | R1, C6, SS-23, D6, FL-10 | unit os, e2e os | A |
| T1-22 | 32 sales in one hour; an owner who chose "once a day"; an admin who chose "never" | the hourly pass runs | 30 emails and one sum; one daily sum; none. A locked notice can't be turned off: 422 | C6, SS-23 | unit os | A |
| T1-23 | Each row of C7's table of messages; a refund that reads `pending` for a day | it is sent; later it settles; `order.refund_settled` comes twice | until it settles the page and every email say `common.beingSent`, B-02, B-03 and S-07 don't go, a request stays open; when it settles exactly one email in all, the right one, and once. **Old refunds stay silent**: those from before the release read settled without a date and send no event and no B-02, ever; two part refunds send two, the last B-02 | R1, C7, FL-10, M70, be06, bd17, bd18 | unit os, e2e os | A |
| T1-24 | A paid order of $20 | ten refund presses of $5 at once, half with one key, by two people | never over $20; every loser sees 409 and what is left | R1, C7, FL-10, SS-09 | e2e os | A |
| T1-25 | The same order | refunded in full, in part; in Stripe's own dashboard; refused for balance; Stripe's answer lost; failed three minutes later; ended by Stripe as `canceled` | files close within a minute on both addresses, stay open for a part; same B-02 from Stripe's side; `SS-09/No balance`; `SS-09/Checking` and no button; S-08 and B-09, and T1-96; `canceled` counts as failed everywhere | R1, C7, FL-10, SS-09, SB-05, bd24 | e2e os, e2e, dev | A |
| T1-26 | A paid call | refunded in full; another in part | canceled with B-34 alone; stays with B-03 | C7, FL-13, FL-10 | unit os, e2e | A |
| T1-27 | A payment whose amount isn't the order's | the event comes; again; half an hour passes | nothing granted, L-05 once for Stripe's payment (its intent is the key), the order doesn't expire, the order on SS-29, `SB-05/The amount doesn't match` for the buyer | R1, C7, FL-02, SS-29, bd22 | unit os | A |
| T1-28 | An order of 3 Dec with a wrong address | the seller, the buyer and staff press "Send the receipt again" | same address only; once a minute, 3 a day together; the server call answers 202 for an unknown address too; a bounce shows on SS-09 | R1, C13, FL-20, SS-09, bl03 | unit os, e2e | A |
| T1-29 | A corrected contact email, confirmed by its code | saved on SS-15 without Publish | on the order page of last month at once, on the next receipt as reply address; a reply to B-01 lands with the seller | C27, C50, SS-15, D40 | e2e, dev | A |
| T1-30 | `GET SRV/orders/{id}/link` | asked for an order | same string as in the receipt; other org 404; the token in no log line | R1, C23 | unit os | A |
| T1-31 | A checkout with `metadata`; 11 keys; a guest's read of it | | kept; 400; not in the guest's, seller's or Stripe's copy; a refund moves the order into `updatedSince` | R1, C25 | unit os | A |

**Bank disputes**

| Id | Given | When | Then | Ids | Kind | Who |
|---|---|---|---|---|---|---|
| T1-32 | An order paid in two parts | both are disputed; an old event of the closed one comes while the other runs | two rows, two deadlines, two S-20; the closed one never opens again and the copy on the order stays the open one, no mail | C3, FL-11 | unit os, e2e os | A |
| T1-33 | A lost dispute | the event comes three times | files, booking and share end; the fan's share comes back to the seller **whatever the setting says**, Levuche's own fee only with it; never more than is left after an earlier part refund; once, also when Stripe's answer was lost and the next try comes days later: the fee's own refunds are read first; S-24 names each | C3, FL-11, ml19, bd29 | e2e os, dev | A |
| T1-34 | A won one; an **inquiry** (the bank only asks) | closed; refunded from SS-09, from SS-20 | access as before, no fee call, S-23. The inquiry holds nothing: the refund is offered with `SS-09/The bank only asks`, works, and usually ends it; the buyer reads `SB-05/Bank only asks`. A real dispute offers no refund (`SS-09/Bank dispute, money taken`), and the server refuses it | C3, FL-11, FL-10, M68, ml25, us07, SB-05 | e2e os, e2e | A |
| T1-35 | Due in 73 h, 71 h; answered; learned 20 h before; due at 23:59 of a zone that is tomorrow for the seller | the hourly pass runs; SS-20 is opened in Kolkata and Los Angeles, and on the last day | S-21 only for the unanswered one inside 72 h, never within 24 h of S-20; each says day, **time and zone**; `common.lastDay` counts hours, never zero days | C3, C6, FL-11, SS-20, us05 | unit os, unit | A |
| T1-36 | Each reason and state of SS-20 | opened from Home by owner, admin, helper, on a closed site; with `DISPUTES_LIST` off and on; **Check again** after answering | day, time and zone, facts to copy, PDF; the helper sees the list and 403 on the facts; the way into Stripe is there even when all else fails; an admin with the list off gets `SS-20/Way 3` first, and S-20 and S-21 tell them to ask the owner; the row is right after Check again | SS-20, SS-01, D5, C3, us06 | e2e | A |

**Closing**

| Id | Given | When | Then | Ids | Kind | Who |
|---|---|---|---|---|---|---|
| T1-37 | A site with one of each order, one open thing of every kind, and one of each that is **no longer owed**: a service refunded before it was delivered, a parcel refunded before it went, a deposit that lapsed, an order lost to a dispute, one of an erased buyer, one settled outside | open-items is read for closing and for "To do" | each kind counted once with its word and day; what is no longer owed counts 0 everywhere: here, in To do, in the ship reminder, in SS-08's filter and in what blocks the owner's leaving; the list for To do leaves out what nobody must do | C2, C1, SS-21, SS-22, SS-08, bd01 | unit os | A |
| T1-38 | The same | the owner presses Close twice, an admin and an agent press it, the wrong address is typed | one close, one S-40; 403; 403; 422 beside the field | C2, C43, SS-21, FL-17 | unit os, e2e | A |
| T1-39 | A buyer on Stripe's page; another who pays in the very second | Close is pressed, then both pay | Stripe's own page is ended, not only our row: the first can't pay any more; the second's order is real, on the list, and can be refunded; nothing new can be bought | C2, FL-17, be17 | e2e os | A |
| T1-40 | A closing site; one item published, one link-only, one in review, one the owner archived earlier | Undo on day 29, 30, 31; while the hourly pass runs | back; back; `undo_over`; `busy`, then works. Fans' programs run again with their least amount. Each item has **the state it had**, the owner's stays archived, one that fails its checks is named. The site stays offline, and Home's one main button is `SS-24/Put it back online` | C2, C43, FL-17, SS-22, be09, us25 | unit os, e2e | A |
| T1-41 | Nothing open, last payment 179 and 180 days ago; closed 29 and 30 days ago | the hourly pass | final only when both are over; Stripe's account stays open; refund, bank screens and disputes go on working | C2, SS-14, FL-17 | unit os | A |
| T1-42 | The app's part of the close is made to fail after BuildBase's | an hour passes | C51 finishes it; no visitor could buy in between; one S-40 | C43, C51, FL-17 | worker | A |
| T1-43 | Undone after 5 hours; after 25 hours | the five-minute job runs | no B-50; B-50 went once to each buyer who has something open or bought in the last 12 months | C43, FL-17 | unit | A |
| T1-44 | The fixed set `oneOfEach`; the site live, offline, paused, closing, closed, handed over, unknown | every path of C42's table is used on `levuche.page`, on `<handle>.levuche.page` and by the door; on a domain of the creator's: T1-103 | every button works in every state; order A's token with order B's id is 404; a GET on a press is 405 | C42, SB-05, SB-06, SB-07, SB-11, D1, FL-04, FL-17 | worker, e2e | A |
| T1-45 | A closing, closed, offline, paused and never-sold site | its home, a deep page, `/buy`, `/access`, a policy, the report link are opened | 410 drawn from the first press; 404 for offline and paused; 200 for order, sign-in and policies; a way to purchases where it ever sold, no such words where it didn't; the report form takes all of them | SB-11, SB-14, D3 | worker, e2e | A |
| T1-46 | An old tab of a closing site | Publish, Put on sale, back online | refused with `SS-22/Editor and other screens` and the undo day | SS-22, SS-07, C2 | e2e | A |
| T1-47 | A workspace that never sold, one that did | deleted by the owner, in the console, by the old path; each later write is made to fail in turn | gone; 409 `SELLER_HAS_ORDERS`, or 202 with `closeSelling`; at no stop can anything be bought | C1, FL-18 | unit os, e2e os | A |
| T1-48 | An owner with a call to come; then with nothing that a buyer waits for, one admin, $3 in the balance and a fan without an address | deletes their account | 409 with the list; then goes after 7 days: neither the team, the balance nor the fan stops them; the workspace, orders and files stay; the admin still refunds and opens the bank screens; S-44 to the admins, L-04 when none. A running plan still stops it | C1, C19, SS-25, FL-18, be12, us22 | unit os, e2e | A |
| T1-49 | 1,001 sellers, some closed for 180, 539 and 541 days | the hourly pass reads Stripe's events | none is skipped but the last; a dispute on day 500 still arrives | C2, FL-29, be16, db14 | unit os | A |

**The seller's work**

| Id | Given | When | Then | Ids | Kind | Who |
|---|---|---|---|---|---|---|
| T1-50 | A new person | from `/new` to a product on sale in one run, with a trip to Settings for a policy and one to Stripe | every step comes back to SS-02 at the next one; contact is asked before Publish; the last line is "on sale", said by one word everywhere | FL-01, SS-02, SS-04, SS-05, SS-07, D8, D32 | e2e | A |
| T1-51 | Stripe in review, refused, details due; an admin; a guest creator; a second site | SS-02 | while Stripe checks, contact, policies **and a draft product with its file** go on, only putting it on sale waits; refused says the site stays theirs; the admin reads only; the guest is asked for an email first | SS-02, FL-01, C6, us11 | e2e, unit | A |
| T1-52 | A seller stopped by Stripe, by Levuche, by the kill switch, by an owner who is blocked | opens Selling, refunds, ships, moves a call | the stage banner says why; Orders, one order, Bookings, Payouts open and work; only new sales are refused | SS-08, SS-14, D4, FL-18 | e2e, unit | A |
| T1-53 | Staff | pause a seller with a reason, resume; the app's key does the same by route; the sites and the buy key try | S-35 with the reason, once; items unchanged; 403 for both; the fee page draws with an app-server key | C24, C48, SS-29, FL-18 | unit os, dev | A |
| T1-54 | One thing of each "To do" kind; then one source down | Home and Overview are opened by owner, admin, editor | each line opens the exact place; the line says that a part is missing (`partial`); the editor sees no card; payout line leads the owner to Bank account | C47, SS-01, SS-03, D6, D31 | unit, e2e | A |
| T1-55 | 1,001 orders | the oldest is found by its 8 characters, by the buyer's whole address, by a name; opened, refunded; the list is filtered to one product; the CSV of that filter; one sold a second ago | found by the first two whatever its age, and `explain` shows no full read; a name looks through the last 5,000 and says when there is more; works; holds exactly those rows; an editor gets 403; a star in the search is a plain star | C8, SS-08, D37, db20 | unit os, e2e | A |
| T1-56 | One order of each type | its page SS-09 | the parts of 11 in order; links to its booking, service order, buyer; `?order=` and `/requests/<id>` lead here; readable with scripts off; words only from `statuses.ts` | SS-09, SS-10, D38, F17, F25 | e2e, unit | A |
| T1-57 | A sale from page 2 in Hindi, a deposit, a call, a tip, a free claim answered by email | paid | each has one origin with page, version, policies, language and seller | R1, C44, FL-02 | worker | A |
| T1-58 | The origin write fails; the news tick and a tip message too | the sale; then the hourly job | the buyer still pays; origin and yes are written from `metadata`, **with the version of the buying terms they saw** and the policies of that version; one it can't fill is logged and tried again, never written half, because the row can't change later; the lost message is said to be missing, not guessed | R1, C44, C51, C25, FL-29, db21 | worker | A |
| T1-59 | A signed event: twice; twice at once; 6 minutes old; unknown name; its work throws once, and once half way; a service paid whose own row can't be read | posted | one row and one email; the same; refused; 200 and one log line; **500 and no row**, the next try does the whole work and then writes the one row; the same for the service: `servicePaid` may fail now, it no longer hides an error. Nothing ever deletes from `selling_events` | C46, M66, be05, db01, in04, bd27 | unit | A |
| T1-60 | Webhooks stopped for an hour during three sales and a refund | they come back, or never do | one receipt and one S-01 a sale, right totals; the To do list and `first_order_at` right after the next :25 | C51, C46, FL-02, FL-29 | dev, worker | A |
| T1-61 | A live product whose policy is unpublished, whose rate goes, whose seller stops | a buyer looks; the hourly check runs twice | the buyer reads `SB-01/Can't take orders`; the owner gets one S-38, and nobody is told to publish for a contact and a line with the fix; BuildBase down writes nothing | C50, SS-01, D21 | unit, worker | A |
| T1-62 | A staff member, a person who isn't, an AI agent | open one order with a reason, without, when the log can't be written | facts with the address masked; no reason, no data; 503 and nothing shown; "Not found" for others; a colleague who opens the same address within 30 minutes is asked for a reason too | C28, C48, SS-29 | unit os, unit | A |
| T1-63 | A shipped order of 3 units, seller's promise 5 days; one to an address outside the area | two parcels sent; one marked by two people; delivered; 2 days before and on the day | B-06 each; 409 names the teammate; B-07 once; S-02b only for what isn't sent; marking it sent writes the day it should arrive, from the rate or 14 days; nothing once refunded. The far one is refunded by itself, B-04 | FL-12, SS-09, C27 | unit os, e2e | A |
| T1-64 | A call the seller moved: with a rule of no refunds, with the window closed; then the buyer moves it; a call that began | the buyer cancels | all the money back until it starts, whatever the rule; after the buyer's own move the rule is back; refused; the same words on SB-06, B-33 and SS-11; the server's and the SDK's answer agree; setting off: as today. **`cancel` stays yes or no**, the reason stands beside it in `cancelWhy`: today's Levuche and an SDK from before show and hide their button as they did | C36, FL-08, FL-13, SB-06, SS-11, be08, bd04 | unit os, e2e | A |
| T1-65 | A buyer in Tokyo, limit 24 h | cancels 24 h 1 min and 23 h 59 min before; the refund fails; moves to a time just taken | allowed; refused with `SB-06/Too late`; both see it is still owed; the times are shown again. Where a rule gives nothing back, B-34 and `SB-05/Booking canceled` give the rule as the reason, never that the buyer was late | FL-08, SB-06, SB-07, ml14 | unit, e2e | A |
| T1-66 | A zone that changes its rules; two bookings in one time; a canceled call | the nightly step; paid late; reminders | same local time, B-33 only where the buyer's clock differs; S-03d; no reminder | C36, FL-13 | unit os | A |
| T1-67 | A service with a deposit | delivered with the rest charged in the same press; the card refused; paid by another card; turned down | one B-41 and one B-01, never two receipts; days count from the payment; one button that pays; B-44 alone. When the rest may be charged and what a refusal ends in: T1-115 | FL-14, SS-10, SB-05 | e2e, unit | A |
| T1-68 | A fan's join page, an offline or stopped program, a guest creator, a removed fan with money owed | opened | Privacy and Report stand; the way to save the page leads on; the least amount and the 72 hours stand in the facts before joining; the approval email holds the fan's link; the PayPal box stays while money is owed; only PayPal is named | SB-10, SB-20, D12, D13, D14, D29, D30, F13, F14, ml20 | e2e, worker | A |
| T1-69 | A program: invite, remove, ended terms, a failed payout per role | SS-13, SS-14 | terms agreed in place; unpaid sum shown; the owner is led to Bank account, the admin to Payouts; Stripe's part follows dark at once | SS-13, SS-14, F8, F32, D31 | e2e | A |
| T1-70 | New Seller terms: 30 days before; the day; 7 days before the stop; day 30; then agreed | the nightly step; Publish; Put on sale; a buyer looks | S-60 once; S-61 in its three steps, each once; what was on sale sells on for 30 days and then **stops** (`SB-01/New Seller terms not agreed`); new things are refused from the day; agreeing brings it back at once; the text is in the archive before it shows | FL-27, C51, SS-24, SS-07, M79, ml07 | unit, e2e | A |
| T1-71 | A page with two products removed from the draft | published; a buyer has `/buy` open; another is on Stripe's page | the list names both; refused, nothing charged; the second pays and the order opens with its policies; the product can go on another page | FL-30, SS-07, SS-04 | e2e, worker | A |
| T1-72 | A site offline for a year; the $29 refunded; a report upheld | buyers open orders; the seller looks at To do | all work at `levuche.page`; To do has `SS-01/offline_open`; no monthly email | FL-18, SB-11 | worker, e2e | A |
| T1-73 | A membership in test mode | its buyer's account is deleted; Stripe refuses on the day | set to end at once, never charged again; the person waits, tried hourly, one alert after 24 h | C19, FL-19 | unit os, e2e os | A |
| T1-74 | Phone, 390 | the Selling menu, the product list, Bookings by keyboard, a settings window | one New button; menu opens with scripts off; every item reachable; a button's name starts with its words; BuildBase's window lists no Selling | SS-04, SS-11, SS-24, D15, D17, D18, D33, D44 | e2e | A |
| T1-75 | A product sheet with changes on two tabs | Save | one Save, nothing lost; leaving asks first | SS-04, D36, C50 | e2e | A |
| T1-76 | BuildBase refusing one part | Start selling, Overview, Emails, Tax, a preview | one shared error with Try again; never an empty list | SS-03, SS-06, SS-12, SS-15, D34, F20, F28 | e2e | A |
| T1-77 | Every screen of phase 1 | words, dates and looks are read by the tests of 20 section 11 and 50 section 7.4 | no banned word, "8 December 2026" in sentences, no old button names, one status file | D42, F18, F23, F26, F33 | unit | A |
| T1-78 | A page in Hindi and in Arabic | buy, order, sign in | ui's words in Hindi, Levuche's own in `lang="en"` until translated, never mixed in one block; arrows turn | D23, F19, SB-01, SB-05 | worker, e2e | A |
| T1-79 | The dashboard | Dark is chosen on a light device, reload | dark before the first paint; following the device again undoes it | F21 | e2e | A |
| T1-80 | Each email of phase 1 in each variant | sent on dev | read on a phone, light and dark; plain text whole; one button; shell of `email-shell.ts` | R1, F7, C27, C6, C7 | unit, dev | A |
| T1-81 | The two maps of 12-flows section B, kept as data | a browser walks them: each screen of the phase, each way on and back, with the next phase's screens off, then on | nobody ends at a page with no way on; nothing marked built when asked for (M96) has a link, a menu item or an empty place; no link to a screen that is off; no link from a buyer's page into the dashboard but the one SB-30 has | SB-05, SB-09, SB-30, SS-01, SS-09, D7, M96 | e2e | A |
| T1-82 | A state or kind nobody knows, in an order, dispute, booking, request; a session that ends with a form half filled; a member removed | the screen is drawn; Save is pressed | the word for an unknown state and the date, never a crash; sign in and back to the same place, the dashboard's text kept; the member reads that they no longer have access | SB-05, SS-09, C8 | unit, e2e | A |

**After the first review round** (same phase, same rules)

| Id | Given | When | Then | Ids | Kind | Who |
|---|---|---|---|---|---|---|
| T1-83 | A refund from SS-09 on an empty balance; another whose answer is lost | money is added, Try again; Try again | the screen sends a **new** key after a refusal and the **same** key after a lost answer: one refund each time, never a 502 for ever, and never `SS-09/Someone else did` about one's own refund | R1, C7, FL-10, SS-09, be01 | unit os, e2e os | A |
| T1-84 | A site with 10 calls to come and an empty Stripe balance | Close with calls canceled and refunded; passes run; money is added | 10 refunds stand in `windDown.refunds` before the first cancel; SS-21 lists them as owed, the close can't end; S-08 goes; then each is sent **once**, B-34 is true, and the close can end. Stopped after any cancel: the same | C2, C7, FL-17, SS-21, be02, ml15 | e2e os, e2e | A |
| T1-85 | A BuildBase cart of two orders paid with one charge | one dispute; lost; won for a second pair | two rows, one per order; their amounts add up to the charge; each order gives back its own fee and share once; no write throws | C3, FL-11, M68, be03 | e2e os | A |
| T1-86 | A form that failed once | a typo in the name mended · the news box ticked · an answer or the tip's message changed · nothing changed | three new checkouts, each with the new words, none a 422; the same checkout. The old answers never reach the seller | R1, C49, C44, be04 | worker, unit os | A |
| T1-87 | An owner whose sold site has nothing open | deletes the account; day 2 `Keep my account`; again, a dispute opens on day 5; then it closes | nothing closes at the press, the site sells on; after day 2 all is as before; day 7 waits hour by hour and SS-25 says for what; then the close starts **on the day**, and the address the owner left stands on the order page | C1, C19, SS-25, FL-18, be13, us23 | unit os, e2e | A |
| T1-88 | A seller Stripe rejected, one Stripe doesn't support, one who disconnected, one the console closed, each with an order | the owner closes the site, then deletes the account | works for all four; their money owed that no refund can send is settled by T1-147; `status` stays, only `windDown` moves; nobody is stuck | C2, C1, FL-17, be14 | unit os | A |
| T1-89 | $3 pending, a manual payout plan, a fan who never gives an address, a balance below zero, a failed payout | open-items; the close; day 90, day 180 | each with its word and whether it is the seller's to do; the balance stops holding the close after 90 days, the fan's share after 180; below zero and a failed payout hold it | C2, FL-17, SS-21, be15, us22, ml15 | unit os, unit | A |
| T1-90 | A member of a closing site; an owner who ends memberships at once | the member presses keep; the site closes; undo | 409 and no such button; the unused part goes back, worked out to the second, as `SS-21/Choice: memberships` and B-88 say; after an undo keeping works again | C2, C32, FL-17, SB-51, be18, ml13 | unit os | A |
| T1-91 | `seller.closing` delivered again after the undo; `seller.reopened` after a second close; BuildBase silent | each is posted | the site follows what `windDown` says at that moment: open, closing; 500 and tried again | C43, C46, FL-17, be19 | worker | A |
| T1-92 | BuildBase stops after the main write, before the event; after the event, before the audit row | the hourly pass | the event goes, or goes again with the **same** id and is taken once; the row is written; the trail refuses any update | R1, C2, C46, FL-29, be20, db11 | unit os | A |
| T1-93 | 12,000 orders changed in an hour; 3 days without the job; it dies in page 7; 250 orders in one millisecond; two part refunds missed; one heard and one missed; none missed; 6,000 orders written within ten minutes | C51 runs hour by hour | all worked after three runs; caught up from its place; goes on at page 7; none skipped, none twice; **one** row with the last total and one notice, because the order shows one total; the missed one gets its row, found by the amount and never by the id; nothing is added; the second run goes on after the first, for the place never moves back | C51, C25, FL-29, be28, db10, bd07, bd23 | worker, unit os | A |
| T1-94 | A parcel the seller said will be late | the buyer's cancel and Mark sent at once, 50 times; cancel twice; the refund is refused; an older tab; `/order/late` opened by a mail scanner | exactly one wins, never goods and money both, and `busy` is asked again by itself once; one refund; the pass sends it under the same id; refused with `changed`; a GET changes nothing | C30, C42, FL-12, FL-08, SB-05, SS-09, M57, be30, bd26, um18 | e2e os, e2e | A |
| T1-95 | First notice 20 days late · first 45 days · a second · a third with a yes · nobody answers · a real dispute holds the money · a notice that would leave 47 hours, 49 hours | the clock runs; the seller fills in the form | waits · canceled on day 30 after the ship-by day · canceled on the day last promised · waits · B-08 had said which, with the day · refused · 422 `no_time`, the seller sends or refunds; it goes. The form says what silence will do before it is sent; B-23 after a wait; the money goes back whole, shipping too, with `byLateSilence` in B-02. A new day over 90 days off is 422 | C30, FL-12, FL-08, M57, ml02, um03, SS-09 | unit os, e2e | A |
| T1-96 | A refunded download, and a refunded call | the bank sends the refund back a week later | the files open again until the money is sent, B-09 and `SB-05/Refund didn't go through`; the call stays canceled; a row in To do; setting off: as today | R1, C7, FL-10, SB-05, be31 | unit os, e2e | A |
| T1-97 | A call tomorrow whose meeting link is changed, saved twice; a call next week; a call in 40 hours with no way to join | saved on the product, on one booking | one B-33 with the new way for the first; none for the second, its page and B-31 have it; `no_way_to_join` in To do, gone once there is one | C36, C47, FL-13, SS-09, SS-11, SS-01, be32, us16 | unit os, e2e | A |
| T1-98 | A staff member with a site's address and 8 characters, or the buyer's whole email, or a receipt's link; two sellers with the same 8 characters; the log down | finds an order; closes for good, undoes, pauses, resumes, sends a receipt, makes a new link | found with date and product, never a name or an address; both listed; 503 and nothing shown. **A test walks C39's table: every row has a button on SS-29 and every button a call, a reason and a log row**; the token of a pasted receipt link never leaves the browser; the sites Worker's key gets 403 on each | C39, C48, C28, SS-29, M74, be29, se10, us03 | unit os, unit, dev | A |
| T1-99 | A leaked receipt, phase 1 | a new link by the holder, by the seller, by staff; a fourth time; the gift made from that order | the old link is 404 everywhere, in a tab and in the mail; the new one goes to the order's inbox alone, B-55, by the door; 429; the gift's own link still opens | C12, FL-20, SB-05, SS-09, SS-29, se18 | unit os, worker | A |
| T1-100 | Limits on. 40 addresses; one address; 7 addresses on one order; the org key without a token, a token without the key, no address header | 40 downloads in a minute through the Worker; 31; 70; one call each | no 429; 429 for that one only; 429 for the order; 404, 401, 400. **Each of these calls that has a key, pressed twice with one key: the second says `Idempotent-Replayed: true` and Stripe was asked once**; the same key with another order's link is a new call; a new call without its tenant is 500, never run as if it had no key. A test walks the guest routes: each is mounted below `SRV/guest` too, and `LIB/order.ts` is the only caller | C37, M71, se02, bd06 | hand os script, unit os, dev | A |
| T1-101 | One visitor | holds two checkouts at a seller, a third; three calls on one day; 10 of the last 12 pieces | the third refused with `openUntil`; two calls refused; 4 pieces at most. Over 10 dropped in an hour: `SS-01/expired_holds`, staff are told | C38, SB-01, SB-02, SS-01, se14 | unit os, worker | A |
| T1-102 | An order 23 and 25 hours old, opened by its link, asked for straight at BuildBase, and signed in | the answer is read **as text**; the invoice; the invoice by email | the whole email and the invoice by link on the first day, from then on the masked email and 403 `INVOICE_BY_EMAIL`; sent to the order's own address, 3 a day. **First name, city and country only, on the first day too**: no street, no surname in the answer. Signed in, all of it, always | C27, C42, SB-05, FL-20, M64, se05, sf11 | unit os, worker | A |
| T1-103 | A site with a domain of its own, live, and lapsed | **every** answer of every path of C42, SB-08, SB-09, SB-01 and every email is searched | no `Location`, link or form with `token=`, `/access/` or a sign-in code goes to a host outside levuche.page, the door on levuche.com aside, which leads there; `/order`, `/access`, `/account` there answer 302 to levuche.page with the same query, so old links open | R1, C42, C40, SB-08, SB-09, M65, se06, FL-04 | worker, e2e | A |
| T1-104 | A live site, with and without its own domain | each press of C42's table is made on `levuche.page/order/…`, in Chromium | each ends on a drawn page of levuche.page that says what was done, with a way on; no blocked page, so nobody presses twice; only `/order/pay` may leave, to Stripe | C42, SB-05, fe01 | e2e | A |
| T1-105 | A seller with a shown name and a legal one; later both change; goods without an address; an order from before | SS-02 on a site that never sold, SS-15; an email sent to `PUT WS/selling/contact`; a sale; the invoice is fetched a year on, after a handover | the legal name is asked **before** the payments step and goes along with the start, so no new seller meets a 422; the address for goods (422 with the fields); receipt, invoice and order page keep **who sold it that day**; the buy page doesn't name them; the old order shows the shown name and nothing made up | R1, C54, C27, SS-02, SS-15, SB-05, M76, ml18, db18 | unit os, e2e | A |
| T1-106 | A seller types someone else's address as contact | saved; the code wrong 5 times; a fourth code in a day; never entered; entered; the person's own sign-in address | S-39 goes there, buyers see the old one or none, receipts have no reply address; refused; 429 after 3; the same for ever; then used at once; used at once with no code | C27, SS-02, SS-15, FL-01, se15, um13 | unit os, e2e | A |
| T1-107 | Names with `levuche`, `stripe`, `support`, a bank's word, accents and capitals mixed | start selling, rename | 422, the name waits for staff, the old one is shown; yes and no by staff; the sender of a receipt is never one of them | C24, SS-02, SS-15, SS-29, se16 | unit os, unit | A |
| T1-108 | A web address, a phone number and a line break in every text a person types that an email carries (B-08, B-50 in this phase) | the email is made, HTML and text | `[link]` in its place, one line, cut at 200; the whole text only on our page; nothing in it can be pressed | C11, C27, FL-17, se16 | unit os, unit | A |
| T1-109 | A seller's legal notice with a home address; a site that never sold; one that did | published five times; first order; purge; staff remove the text on a proven request | no copy at publish; one object under `policies/` at the first order that shows it, its hash with recipe `policy-v1`; none left after the purge; the order then says `SB-13/We took the text off`, the hash stays. Nothing of a seller is under the locked `legal/` | C45, C48, SB-13, M81, db04, in05 | worker, dev | A |
| T1-110 | A deleted site whose Stripe page is still open | deleted with BuildBase up, and down, and with Stripe silent (the app asks `stop-unsold` first); a bank debit still on its way; paid all the same, and the Worker stops right after that write; `close-abandoned` with one item still for sale | open checkouts end first, and the products stay as they were, for the site can come back; `busy`, nothing deleted; 502 and nothing deleted for both; the order wakes the site as offline and closing, the buyer's link works, items stop selling, the purge leaves it. The row itself says that a close is owed (`owner_deleted`), so the next hour starts it by `close-abandoned` with the sites key; until closing is on, staff get one alert a day; refused, 409 | R1, C1, C2, C43, C51, C40, FL-17, FL-18, db12, bd05, bd21 | worker, unit os | A |
| T1-111 | A site Levuche took down | close; undo; Go online | still `paused` after both; can't be put online by its owner; the closed page goes by `closing_at` | C43, FL-17, SB-11, db13 | unit | A |
| T1-112 | Deleted sites 31 days old: never pressed; pressed and never sold; pressed with an order nobody noted; BuildBase silent | the 03:00 job, night after night | gone; asked about, one a night, then gone; kept and marked; left, and the next one gets its turn. Opening a page of the dashboard purges nothing | C43, FL-17, db25 | unit | A |
| T1-113 | A buyer who lost the receipt, in phase 1, at a live, offline and closed site, with store sign-in on and off | SB-08, SB-11, `SB-05/Wrong link` | finds every order with an emailed link; **a test fails when `CLOSING` is on while `BUYER_ACCOUNTS` is off**; with it off no screen says to sign in, each has another way on | SB-08, SB-09, SB-11, FL-04, M59, ub05 | worker, unit | A |
| T1-114 | A guest who mistyped the address and paid; a receipt that bounced | stays on SB-05; comes back; the seller opens SS-09 | the first 24 hours tell them to keep the page's address and whom to write to; the bounce is said to the buyer as soon as it is known; the button to send again shows after 10 minutes; SS-09 tells the seller a way that works in this phase. No line says it arrived | SB-05, SS-09, FL-20, C13, ub06, ub07, us04 | unit os, e2e | A |
| T1-115 | A service with a deposit | the seller charges before delivery, by the button and by the route; delivers with the charge and the card is refused; day 5, 6, 7; the same with nothing delivered | no button and 409 `NOT_READY`, the card untouched; delivered all the same; B-45, B-45b and `SB-05/Rest refused` name the day and what happens then; paid on day 6: all well; delivered: files close, the deposit stays, `SB-05/Rest not paid in time, delivered`; **nothing delivered: the deposit goes back**, once. A close pays nothing back for it by itself: T1-143 | C60, FL-14, SB-05, SS-09, SS-10, M58, ml04, ml12, ub02, ub03 | unit os, e2e | A |
| T1-116 | A taxed parcel of 3 with shipping | a part refund, one with shipping picked, a full one before sending | goods and tax come back first, then shipping, as `refundPlan` splits them for the fee: half back on goods 100.00 with shipping 10.00 is goods 55.00, shipping 0; picked shipping is its own part, without fee; the three add up to the refund to the cent, in the row, the CSV and on SS-09; **stock doesn't move**, SS-09 offers the way to add them back | R1, C7, SS-09, FL-10, FL-12, M90, ml17, us14, bd10 | unit os, e2e | A |
| T1-117 | A file opened 25 times over a month; a link preview, a `HEAD`, the same file twice in ten minutes | the facts of a dispute; the count | first, last and 20 times, no address and no device; the previews use up nothing; once | C3, C42, SS-20, SS-09, db19 | unit os, worker | A |
| T1-118 | A list of 2,500 orders, disputes, buyers, requests (as each comes) | read with `after` to the end while rows are added; an unknown `after`; counts | `{ docs, next }`, each once; 400; `1,000+` above a thousand, never a full count. A list from before keeps its page numbers for who doesn't send `after` | C8, C3, SS-08, M86, db24 | unit os, unit | A |
| T1-119 | Every state of BuildBase with every fact and edge: exactly 2 days, 3 days, the last day, exactly now, no date | `statusKey`, `statusLook`, `statusWords` for seller and person | each gives a key that has a tone and a word; the buyer's lists, the order page and the seller's lists show the same key for the same facts; no screen picks a tone or a word itself | SS-08, SS-20, SB-05, SB-09, fe05, fe11 | unit | A |
| T1-120 | A product in no section; in one not confirmed; confirmed; published | Products, SS-05, SS-07, the filters | ready, **ready**, waiting, on sale: a seller who never pressed Put on sale is never told that publishing will sell it; one table of words, 50 section 2.2 | SS-04, SS-05, SS-07, D8, fe12, us12 | unit, e2e | A |
| T1-121 | New Seller terms not agreed; who set up selling gone | a typo is mended and published; a price is changed; an admin tries | the first goes through with `SS-07/New Seller terms not agreed`; the second is refused by name; the admin is told whom to ask. A site can always change what it doesn't sell | SS-07, C50, FL-27, M79, us09 | e2e, unit | A |
| T1-122 | The member who set up selling leaves | Home, the menu, SS-02, SS-07 | what's on sale stays on sale; `holder_gone` in To do, Start selling back in the menu; the owner agrees again and it ends; the admin reads whom to ask. One story on all four | SS-01, SS-02, SS-07, C47, FL-18, us08 | unit, e2e | A |
| T1-123 | 12 dated rows of kinds below it and one `cant_sell`; a site bought only for links; one in a country Stripe refuses | To do | the undated one is first, because SS-01's order of kinds comes before the days; then the cut, `total` says how many; no `setup`; no `setup` | C47, SS-01, us27, us10 | unit | A |
| T1-124 | A refund to a closed card; an early fraud warning | settled outside pressed; taken back; Leave it; a dispute after that; an agent presses | the red row and the number go, **no total changes**, the buyer reads it with a way to say it isn't true, B-09 once; back again; gone; shown as always; 403 | C53, SS-01, SS-09, SB-05, FL-10, us18 | unit os, e2e | A |
| T1-125 | A wrong tracking number; a parcel marked sent by mistake 23 and 25 hours ago, one already scanned; one that came back | changed; undone; sent again | B-06 with the new one; back to send, B-06 in its second form, and B-06 again when it really goes; refused; refused; a second parcel that isn't charged, the first stays in the history; `came_back` in To do until then. Undo and the buyer's cancel at once: never both | C52, SS-09, SS-01, FL-12, us13, bd13 | unit os, e2e | A |
| T1-126 | A paid parcel not sent, its money held by a real dispute; by an inquiry only | the shipping job, To do, SS-09 | no S-02b, not under To ship, one advice everywhere: hold it back, and sending anyway asks first; the inquiry changes nothing | C6, C47, SS-09, SS-01, FL-11, FL-12, us15 | unit os, e2e | A |
| T1-127 | Two calls in two zones; a reader in a third, around midnight | SS-11, SS-09, To do | grouped by the reader's day, said once on top; the call's own zone under each; no screen speaks of a zone of the site | SS-11, SS-01, FL-13, us17 | unit, e2e | A |
| T1-128 | A creator picks a country Stripe doesn't serve | comes back on another phone after 40 days; adds a selling section; publishes | SS-02 opens on that answer with a way to pick another; no Buy; the picker marks such sections; publish names them and takes them off in one press; never led in a circle | SS-02, SS-05, SS-07, FL-01, us28, us29 | unit, e2e | A |
| T1-129 | A site that is also someone's link page | SS-21 is opened; the banner on top is followed; or Close is pressed | the first line says that **all** pages come down; the lighter way leads to the editor with each selling section named, and pages stay up; Close names the day to undo, that it never sells again, that buyers keep everything, that the price paid stays paid | SS-21, FL-17, M63, us02, us24 | e2e | A |
| T1-130 | Sales of goods to the US: 149 and 150 sales with $4,000; 200 of $10; goods to Canada; a refund | the hourly pass | L-08 once at 150; none until the sum is there; not counted; one less. `physical` isn't put on sale in production while `largeSellerCheck` is off | C61, SS-29, ml26 | unit os | A |
| T1-131 | A creator's agent connected through `/mcp`, before and after the release; refreshed; the setting `personOnlyMoney` off; another organization's agent | a draft; a refund; Close; the person's own browser at that moment | saved; 403 `AGENT_NOT_ALLOWED` at **BuildBase itself**, also with our own check taken out; 403; 200. Sessions from before are ended once, of this one organization; off, and for the other organization, nothing changes | R1, C59, M75, M21, se09 | unit os, dev | A |
| T1-132 | A buyer whose seller doesn't answer, on the site, on levuche.page, on a closed one | the way to tell us on SB-05; with and without an email; a second order the same day | SB-14 opens with the reason and the number filled in; `SB-14/Done` says whether an answer can come; both are taken; the address goes 90 days after the report is closed. One footer, with the way to report, wherever ours stands | SB-14, SB-05, SB-11, ub24, ub25 | e2e, unit | A |
| T1-133 | The split keys of 40-infra 6.3 on dev | one test buy of each type, a **shipped** one too; the file; cancel; receipt again; the purchases; staff's pages | all work with no 403 in a week of logs | C24, C26, C37, C39, FL-02, in15 | dev | A |
| T1-134 | `EMAIL_TROUBLE` on; `ORDERS_RESTORING` on | SB-04, SB-08 (SB-30 from phase 2); an order that can't be found, one that can; a deploy | one line more on each; 503 with the words for a restore, not the 404 of a wrong link; as always. Off: neither is seen. Each stands in the dashboard only | FL-29, SB-04, SB-05, SB-08 | worker | A |
**After the second review round** (same phase, same rules)

| Id | Given | When | Then | Ids | Kind | Who |
|---|---|---|---|---|---|---|
| T1-135 | Release 1, no dispute screen yet: the bank opens a dispute on a download; then only asks | Stripe's event comes, twice | the owner gets **one** S-20 with the day, the zone and the way into Stripe; what Stripe said is kept on the order, so a screen can be built later; no button leads to a screen that isn't there; the order page says `SB-05/Bank looking` or `SB-05/Bank only asks` | R1, C3, C6, FL-11, M94 | unit os, dev | A |
| T1-136 | A site that sold, `CLOSING` off; one that never sold; the owner's account | Delete is looked for, called by hand; the account's deletion is asked; `stop-unsold` is called for both | no Delete and no Close, but `SS-24/Delete, while closing isn't switched on yet`; refused, `sold`, nothing changed; 409, the account and the site stay. The one that never sold goes as today, its open Stripe page ended first; paid in that second, it is 409 and stays | R1, C43, C1, SS-24, SS-25, FL-18, FL-17, M94 | unit, unit os, e2e | A |
| T1-137 | A parcel sent by hand that nobody marked delivered; one that came back and wasn't refunded; both at a closing site whose owner is gone | 59 and 61 days after the day it should have come | it holds the close, then is only shown and the close can end; `came_back` stays in To do and holds the close until it is refunded or sent again | C2, C52, FL-12, FL-17, SS-01, bd02 | unit os | A |
| T1-138 | An order paid in two parts, both to be refunded | one press on SS-09; the second refund stays pending for 11 minutes | a refund for each payment, newest first, **by amount, never by lines** (BuildBase answers 422 to lines on a part payment); access ends when all is back; after 10 minutes B-03 for what has settled, later one more for the rest, never a sum before it is true | C7, SS-09, FL-10, bd08, um15 | unit os, e2e os | A |
| T1-139 | Half of 100.00 refunded, Levuche's fee 5.00, a fan's share on it; the refund fails on day 5 | sent again; never sent again for 30 days; settled outside | the fee went back **once**, 2.50 in all, the access is taken once; the fan's share is put back, for the sale stands | R1, C7, C53, C15, FL-10, bd09 | unit os, e2e os | A |
| T1-140 | A seller takes returns within 30 days and pays the label; then turns returns off, or changes who pays | an order made before, one made after, one from before the release | the order keeps the rule it was sold with (`lines[].returnPolicy`); the new rule; today's settings. Written from the first day goods are sold, because it can't be put right later | C10, C5, FL-07, SS-15, bd11 | unit os | A |
| T1-141 | One order in two parcels; a parcel taken back within 24 hours and sent the next day; one sent again after it came back | each is marked sent, by two people at once | one B-06 for **each** parcel, once; `order.shipped` goes once an order, as today, for whoever listens | C52, C27, FL-12, SS-09, bd13 | unit os, e2e | A |
| T1-142 | An order of a download and a parcel; the parcel's line is refunded | SS-08's filter "to send", the daily shipping job, S-02b, the order page | nothing asks for it any more, anywhere; the download stays open | C2, C6, C8, SS-08, SS-09, bd01 | unit os, e2e | A |
| T1-143 | A paid service never delivered, a parcel never sent, at a closing site: its owner there; its owner gone with an admin; nobody left; closed by staff | day 29, 31, 89, 91 | the close waits, `to_deliver` in To do, L-04 to staff after 30 days, and nobody is paid by a clock; the same; **the parcel's money goes back 30 days after its last promised day, the service's 90 days after it was paid**, once each under a fixed id, then the close can end; the same as nobody left | C2, C60, FL-14, FL-17, FL-18, SS-21, bd16, um04 | unit os | A |
| T1-144 | Store sign-in: one address asked for 30 times in an hour from 30 places; 21 times over five sellers | the mails are counted, the last one is opened, an earlier one too | 10 mails at one seller, 20 over all, then none until the next hour, each with a link of its own; both open until used or 15 minutes old; every page says the same. Nobody can fill someone's inbox | SB-08, FL-04, sf05 | worker | A |
| T1-145 | A closed site and a program its owner ended, each with a fan who has $8 ready under a least amount of $25; one program only paused; a close undone on day 20 | the daily run on day 29 and 31 | paid on day 31, and at once for the ended program; the paused one keeps its least amount; after the undo too. SB-33 and F-15 never name the least amount for an ended one, and the close no longer waits for them | C2, C15, FL-15, FL-17, SB-33, M99, um01 | unit os, worker | A |
| T1-146 | A site **staff** closed for good, its calls canceled with it | S-40, SS-22 and B-50 are read; the owner looks for Undo, calls it by hand; staff undo | they say that Levuche closes it, with the reason staff wrote and the number of calls canceled; no undo line, no day for it; 409 `not_yours`; open again | C2, C43, C48, SS-22, SS-29, FL-18, um08 | unit, unit os, e2e | A |
| T1-147 | A seller whose Stripe account ended, with an order to pay back; a payment Stripe calls too old; a seller in order with a payment of today | "I paid them another way" on the sale; taken back on day 29; an agent presses | the row goes, no total changes, the line no longer counts, the site can close; **B-09 goes once although no refund ever failed**, `SB-05` says it with a way to say it isn't true; the row is back; 409 `can_refund` for the last seller; 403. No screen says that Levuche will refund it | C53, C2, SS-09, SS-21, FL-06, FL-10, FL-17, um05, um22 | unit os, e2e | A |
| T1-148 | A parcel whose day is over, with no word from the seller | the buyer presses on the day itself, the day after, twice, while the seller marks it sent, after a new promise | 409 `not_late`; **Cancel and get a refund** stands there and works without a notice, all of it back once; one wins; the promise counts from then. No clock pays by itself (the lawyer's answer, LV-28) | C30, FL-12, FL-08, SB-05, M57, um09 | unit os, e2e | A |
| T1-149 | `ORDER_HOST` = `orders-dev.levuche.com` on dev, `ORDER_PAGE` changed to it, then both back | an old receipt through the door; a request, a file, a cancel there; a live handle, `/buy`, `/access`, `/account`, `/` on that host; its look is searched for files of a creator's page | the order opens and every press ends **there**, never sent on to levuche.page; 404 for all else; none. `/_health` answers. One variable brings every receipt back, in minutes (40-infra 12.10) | C42, C63, SB-05, M91, ty02 | worker, dev | A, O |
| T1-150 | S-40 and B-09 as they leave on dev, and F-15 once fans' emails are on: a close by its owner and by staff, a program ended for good and by a close that can be undone, a sale settled with no failed refund | each template is filled from the event alone | no empty line, no `{{`: `reasonText`, `callsCanceled`, `reversibleUntil`, the amount and the seller are all in what the event or call gives | C43, C35, C53, C27 | unit os, dev | A |
| T1-151 | Release 1's fields and settings at BuildBase, all off; a download bought | another app's calls, events and emails are compared with those recorded before; the file is taken, again within ten minutes, again the next day, 25 times over a month; a `HEAD` and a link preview | byte for byte as before, and an order without a setting has none of the new fields; first time, last time and at most 20 times stand on the grant, **from the first download on**, two within ten minutes are one, a `HEAD` is none. No address and no device is kept | R1, C3, M26, M94, FL-11, rc03 | unit os, dev | A |

**Done when, from the master:** a site with orders can close and every buyer keeps everything T1-37 to T1-49, T1-137, T1-143, T1-145 to T1-147 · sellers hear about sales, refunds, disputes, failed payouts T1-21 to T1-25, T1-69 · a dispute can be answered T1-36, LV-13 · every order knows country, tax, origin and who sold it T1-18, T1-57, T1-105, DA-05 · a buyer without a receipt finds their orders T1-113.

### 2.2 Phase 2: buyer site and earnings

| Id | Given | When | Then | Ids | Kind | Who |
|---|---|---|---|---|---|---|
| T2-01 | A session of the buyer client, a full one, one with an unknown word | a test walks **every** route declared under `/api/v1/public`, also the agent, device and token-exchange doors | 403 `CLIENT_NOT_ALLOWED` on all but C9's list, with its methods; **`/profile/email` is refused too**, since that address may open a dashboard; the full one as before; the unknown word is refused everywhere | C9, C17, FL-05, se13 | unit os, dev | A |
| T2-02 | The buyer site | opened with only a creator's `bb-session-id`; with a creator's full session sealed in the buyer's cookie | signed out; ended and refused; the creator's cookie is in no log and no call | C41, C17, SB-30 | worker, dev | A |
| T2-03 | Two guest orders at two sellers, one address in capitals | first sign-in with a code | both listed; `SB-31/First visit` once, gone on reload; 303 to the kept place | FL-05, SB-30, SB-31, C8, C41 | e2e, dev | A |
| T2-04 | A creator signed in to the dashboard | presses Sign in; then the way for someone else | sees whose purchases will open before anything; another address gets another list; the dashboard stays as it was | FL-05, SB-30, SB-38 | dev, e2e | A |
| T2-05 | Signed in on two devices | Sign out, with BuildBase up and down; Back; Sign out everywhere | cookie gone both times; Back shows nothing; the other device and the dashboard are out, said before the press | SB-38, SB-35, FL-05 | worker, e2e | A |
| T2-06 | The route table of 10 section 7.3 | each address with GET, POST, HEAD, signed in and out, scripts off | as the table says; the code's table and the document's are compared; no scripts needed anywhere, with `/buyer.js` blocked too; a GET on a POST-only path goes to its screen | C41, SB-39 | worker, e2e | A |
| T2-07 | 45 purchases of all kinds from three sellers, two currencies | page 3, search by product, seller, number, `*` and `/`, filter by kind | newest first, right rows, currencies apart; nobody else's row, ever; one chip a row, by `mainStatus`; the seller's picture, **no picture of a product** in the page or in BuildBase's answer; cents always shown | SB-31, C8, FL-04, M85, fe14 | e2e, unit os | A |
| T2-08 | An open, an offline, a closed seller, one with a domain of its own; then STORES fails; 51 sellers | Purchases and Sellers | names and pictures; no way to visit the closed; initials and BuildBase's name when it fails; 50 answered, the rest by name; order addresses are on levuche.page, the visit goes to the domain | SB-32, SB-31, C40 | e2e, worker | A |
| T2-09 | A row | pressed; someone else's order id typed; an order whose page is another host | 303 to the order's own page through the door, in two presses from the list; 404; 404 (an address that isn't the door's host is never followed). No token in the list's HTML | C41, FL-04, C23, M91 | worker, e2e | A |
| T2-10 | Shares in two programs of two sellers and Levuche's own, in USD and EUR | Earnings, History | one total for each currency, equal to the sum of the cards, paid in all and not only this year; taken back and owed right; nothing says who bought | SB-33, C15, FL-16, ub15 | unit os, e2e | A |
| T2-11 | No address yet; two programs | one PayPal email is typed twice, confirmed from the email, signed out, on another device | both programs pay it, a third needs no typing; a scanner's GET confirms nothing; **the first address waits 72 hours like any other**, and F-11a and F-11b go for it too | SB-34, C14, FL-16, se11 | unit os, e2e, dev | A |
| T2-12 | A confirmed address | changed; the old one kept; an old link; 48 h pass; a payout is being sent | F-10, F-11a to c to the right inboxes; the old one is paid until the new one is confirmed, then 72 h wait for all; the running payout keeps the old | SB-34, C14, FL-16 | unit os, dev | A |
| T2-13 | A person with two old addresses; a removed fan with money owed | SB-34 | asked to choose, nothing guessed; the removed fan can change theirs | C14, SB-34, D14, FL-15 | unit os, e2e | A |
| T2-14 | A sale through a fan's link on dev | days pass, the daily run; a second one refunded on day 29; one part refunded; one refunded after payment | reads Paid in the sandbox; pays nothing; the part shrinks; the next share pays it back, the fan is never asked to send money | FL-15, C15 | dev, e2e os | A, O |
| T2-15 | The payout run started twice, stopped after the send, PayPal down, no money, one address refused | the runs go on | one batch once, by our own id; state asked before a second send; F-12 for that person alone; no run at all while the fans' balance is short (T2-28) | FL-15, FL-16, C35 | unit os, e2e os | A |
| T2-16 | Every status change of a fan; ten sales in a day; a ban with money; a decision; let back in | | its one email each; one F-07; L-03; F-06b and S-52 once; the fan may ask again, what was taken stays taken | C35, SS-13, D39, FL-15 | unit os | A |
| T2-17 | A buyer with a call, a parcel, a payout being sent, a membership, money owed; a creator | SB-36 | each blocker named with its order, its day and its way out; membership and dispute don't block; the creator is told and refused | SB-36, C19, C21, FL-19 | unit os, e2e | A |
| T2-18 | Nothing in the way | asked, kept on day 3; asked again, day 7 comes | A-09, A-13, A-10; then the old receipt opens the bare order; `DA-12`'s search finds nothing | SB-36, C21, C34, FL-19 | unit os, e2e, dev | A |
| T2-19 | The copy of someone's data | asked for with an old sign-in, with a fresh one; twice; opened by someone else; after 24 h; the zip is searched | 403 on asking **and** on the link; one runs, one a day; 404; gone; it holds every order the list has, no product file, **no order link and no token**; A-12 says when and from where it was asked | C21, SB-35, FL-19, se12 | unit os, e2e | A |
| T2-20 | Yes to news from two sellers, one site renamed | Stop on SB-35; then a new yes at the shop; Stop again; a session of A sent for B's news | stops that seller for every proven address; mailed again; **stopped again, no email after it**; nothing of B's. The list is made from the person's own orders, since a yes holds no address | C40, SB-35, db02, db17 | worker, e2e | A |
| T2-21 | The look | each choice saved, scripts off, private window | stays; kept in a cookie that names nobody | F21, SB-35 | e2e | A |
| T2-22 | `BUYER_SITE` off; BuildBase down on each route; one card's call down | every address | 503 drawn, no call made; never an empty or old list; that card alone says so. Meanwhile every receipt and `/account` at a seller works | SB-39, FL-29 | worker, e2e | A |
| T2-23 | A buyer who comes to app.levuche.com; a fan who has just joined | signs in | SS-28 with "Your purchases"; one press to Earnings, "Copy" button works, plain address without scripts | SS-28, SB-20, SB-33, D7, D41 | e2e | A |
| T2-24 | The buyer Worker's bundle and settings | CI reads them | no org key, no server route, no database, bucket or queue; limiter numbers used once | C41, C40 | unit | A |
| T2-25 | New terms for fans | 30 days before, the day, 30 days after without a yes | F-16 once a person, whatever the number of programs; `SB-33/The terms changed`; paused, earned shares still paid, F-05 in its form for terms. Agreeing: T2-29 | FL-27, C35, C51, C57, M80 | unit, worker | A |
| T2-26 | The built Worker under `wrangler dev` | `/buyer.js`, `/site.webmanifest`, icons, `/share.png`, robots; a flood of made-up reports to `/api/csp-report`; a second Worker start; Safari on local http; the manifest behind Access | 200 with their own types; 8 KB at most, limited by visitor, one host and one rule in the log and nothing else; the script never runs in the Worker; links stay http; no blocked-script report | C41, SB-30, fe02, sf10, sf19 | worker, dev | A |
| T2-27 | A fan with $80 ready | a PayPal email saved without a country; country but no name; both; a country PayPal doesn't pay; one of the three; `taxForm` needed | saved, never refused; not sent, `why: 'country'`, F-13 in its form and `SB-34/About you`; the same; paid next run; said before saving; never; `why: 'tax_form'`. The year's sum of two programs is right in the staff list; **no answer, log, email or table of ours holds nine digits**; `lastActiveAt` moves with a sign-in, so money nobody claims can be found | C56, C14, SB-34, FL-15, FL-16, M77, ml03, ml22, um14 | unit os, e2e | A |
| T2-28 | Shares held, ready, on review and without an address, in two currencies; the balance kept apart is right, a dollar short, unreadable | the daily check, then the payout run | the sum is the sum of all four; short: L-09 to the owner once a day and **no run starts**; unreadable: no run; on the 1st the list is filed | C56, FL-15, M78, ml21 | unit os, worker | A |
| T2-29 | A fan of five programs under one version, one paused by its seller, one paused for the terms | one press on `/earnings/terms`, the same on SB-20; twice; the text changed in between; stopped after the yes is written | five rows, all but the seller's pause start again at once; the same; nothing written and the new text shown; C51 starts them within the hour. **No screen or email says the seller paused what the terms paused**; the seller can't start it, and the sites Worker's key can neither approve a fan nor lift a seller's pause (403) | C57, C15, C35, SB-20, SB-33, FL-27, M80, ub12, ub13 | worker, unit os, e2e | A |
| T2-30 | A thief signed in at the buyer site and at two stores | the owner presses sign out everywhere; the first part fails; someone signs in after; a sign-in link asked for before | all three are out within a minute, the sealed cookies too; nothing is ended and the page says so; stays in; dead. The page says that order links still open | C58, SB-35, SB-38, FL-20, se08 | worker, e2e | A |
| T2-31 | The dashboard's cookie, host-only | levuche.com asks `/api/who`; 40 people behind one address read levuche.com in a minute; another origin, none; the old cookie for 30 days, then no longer; a request to `status` and any other name below levuche.com | name and picture, never a session, email, role or site; nobody's sign-in is used up, since it isn't below `/api/auth/`; 403; nobody is signed out by the change; **no session goes along**: right after the release for a new sign-in in a clean browser, for everybody once the old cookie is no longer read | C62, M73, se03, sf12, sf13 | unit, worker, dev | A |
| T2-32 | Five programs with $8 each and a least amount of $25; one at $30; a held share; an address missing | SB-33 | the total promises only the $30, by the reason of each (`SB-33/Hints`); never the $40 | C15, SB-33, FL-16, ub14 | unit os, e2e | A |
| T2-33 | A payout PayPal sent back | the fan opens a PayPal account with that email and presses try again; without a problem; four times | goes out in the next run, no new wait and no new link; 409; 429 | C14, SB-34, FL-16, ub16 | unit os, e2e | A |
| T2-34 | A fan signed in with another email than the one they joined with | SB-33, SB-34 from F-13 | first thing on the page: nothing for this email, with the way to sign in with the other; never only that they share nothing | SB-33, SB-34, FL-16, ub17 | e2e | A |
| T2-35 | A leaver with $8 ready under a least amount of $25; with $8 held; with no address; under review | SB-36 | paid out in the next run without the least amount, then the account goes; the day and the choice to wait or give it up, with the sum; add one or give it up; named. No small balance keeps an account | C21, C14, SB-36, FL-19, M89, ub18 | unit os, e2e | A |
| T2-36 | A buyer with a download, a free thing, a finished service and a mixed order | saves the files before leaving | one page with a row for **each** file of all four, 20 a page, each downloads and the page stays; what the list leaves out is a failure | C8, C41, SB-36, FL-19, ub19 | e2e, worker | A |
| T2-37 | The stop link in F-11a and F-11b | opened signed out by a scanner, by the person, after 73 hours, with another payee's id | nothing; the old address or none counts again and every session ends; too late, L-06; 404 | C14, SB-34, FL-16, se11 | unit os, worker | A |
| T2-38 | 400 sign-ins in a minute through the buyer Worker, from 400 people, 15 of them pressing all the time; one person 25 times; one IPv6 line with 25 addresses; six tries at one code | hosted sign-in, code, reverify | no 429, and one alert; 429 for that one; the same, it counts as one visitor; the code is dead. **No number counts the whole buyer site** | C37, C41, SB-30, se02, sf04, M72 | hand os script, dev | A |
| T2-39 | A thief signed in at two stores; the real person has no session: they press "This wasn't me" from an old email (F-11a), or their deletion's day comes | the sites Worker's five minute job runs; twice; BuildBase stopped between its two writes; another key asks for the list | the thief is signed out at both stores within ten minutes; the same rows; the addresses are written **before** any is taken off, so nothing is lost; 403. The list is gone after 48 hours, no log line holds an address, and the page says it takes a few minutes | C58, C14, C21, SB-34, SB-36, FL-20, FL-19, sf06 | unit os, worker | A |
| T2-40 | A leaver with $40 ready that PayPal refuses, one in a country it doesn't pay, one who owes a tax form, one whose payment PayPal holds until a day | SB-36 | each reads its own row of 50 with the way to put it right **and** the box to give it up; with the box the account goes; the last reads until when PayPal holds it and with which email. No reason leaves a person without a way out | C21, C19, C14, SB-36, FL-19, um07 | unit os, e2e | A |

**Done when, from the master:** purchases from two sites and earnings from two programs with one PayPal address T2-03, T2-07, T2-10, T2-11, T2-14, T2-29 · a buyer session is refused on creator routes T2-01.

### 2.3 Phase 3: requests, Inbox, Buyers

| Id | Given | When | Then | Ids | Kind | Who |
|---|---|---|---|---|---|---|
| T3-01 | Each row of C10's table of windows | asked one minute before the window opens, inside, one minute after it ends; goods with no arrival day; a call booked three weeks ahead; a parcel promised in 21 days; late custom work; a tip; a free order; a reason not on the list | shown and taken only inside; calls count from their end, a missing parcel from **the day it should have come** (`arriveBy`) until 30 days after, not from sending; then a question with no clock; 400 for the unknown | C10, FL-09, SB-05a, ml08, ml09 | unit os | A |
| T3-02 | A guest, scripts off, phone; and a signed-in buyer | ask for a refund with two files; the seller says yes | same words; S-10, B-10; money sent, the request closes and B-02 goes, with its first line for a yes, only when the money has settled; one email each | FL-06, C10, SB-05a, SB-05b, SS-17, D2 | e2e, e2e os, dev | A |
| T3-03 | The seller says yes and Stripe refuses | money is added, Try again; three days pass; the bank sends it back a week after it settled | the buyer is never told it was refunded; the next press sends **one** refund, though the first try was refused; S-18 three times, then with Levuche; the request lives again, S-08 and B-09 | FL-06, C10, SS-17, M69, be01 | unit os, e2e os | A |
| T3-04 | An open request | day 3, 6, 7 minus and plus a minute; answered in between; the pass was off from day 2 to 8 | one email each, none after an answer; after the stop only the newest; no clock runs while the money is on its way | C10, FL-06, FL-29 | unit os, dev | A |
| T3-05 | 3 days used, then a question back; 5 days, then a reply. 6 used, then a reply | the clock | 4 days left. 2 days left | C10, FL-06 | unit os | A |
| T3-06 | Two team members, Yes and No at once; the buyer takes it back while Refund is pressed; and once the yes is written | | one result; the other sees who and what; the refund, once written, wins; 409 while the money is on its way, only a step that was refused can still be taken back | C10, FL-06, SS-17, bd25 | unit os, e2e | A |
| T3-07 | A live request on line 1 | asked again; lines 1 and 2 asked; a sixth in a day | joins it, 200, clock unmoved; the free line only; 429 | C10, SB-05a | unit os, e2e | A |
| T3-08 | Turned down; and closed after 14 silent days | written back on day 29, 31, a second time; a newer request holds the line | once within 30 days; refused; refused; 409 | C10, FL-06 | unit os | A |
| T3-09 | Day 6 | the escalate route is called by hand; then on day 7; staff ask the seller, ask the buyer, decide for the buyer **with nothing done**, then after the refund; hide a message | 409 `too_early` with the day; L-01, B-18, S-19; B-13 in its form from us; 409 `nothing_done`, and the buyer reads nothing; B-15; `SB-05c/Hidden by staff` for one side, text kept; each look has a row; after 3 days without a step L-01 again | C10, C28, C39, C48, SS-29, FL-09, be26 | unit os, e2e | A |
| T3-10 | A live request | a dispute opens; is won; another is lost; an inquiry opens | `on_hold`, B-16, no refund offered; back with at least 2 days, B-19; ends; **an inquiry holds nothing**: no B-16, the seller may refund and the request goes on | C10, C3, FL-11, M68, ml25 | unit os, e2e os | A |
| T3-11 | Two shipped lines of 3 units | 2 units sent back, received, refunded less the label; one never posted; a stop between the two writes; it comes damaged or empty | only those units; the sum the screen said; **free to be asked for again after 14 days**, and still taken if it comes after all; closed after an hour with the way to ask again; the seller may turn the refund down with words, the return stays delivered, and the buyer can write to Levuche at once | FL-07, C10, SB-05b, SS-17, be21, be24 | unit os, e2e | A |
| T3-12 | A call past its limit; goods not sent; a cancel whose refund failed | the buyer asks; the system does | a request; a request; one opens by itself, once, in the words of 50 4.2 for what the system opened: it never says that the buyer asked, sends no B-10 and **can't be taken back** | FL-08, C10, SB-05b, ub10 | unit os, e2e | A |
| T3-13 | A late parcel, promised for a new day (built in phase 1: T1-94, T1-95) | the same presses with messages and the helper there: cancel and Mark sent at once; the buyer waits; an older tab | one wins; one refund for the lines not sent; `changed`; the notice and the answer also stand in the thread, S-15 once; the helper may send the notice, an agent may not | C30, C42, C11, FL-12, FL-08 | unit os, e2e | A |
| T3-14 | A buyer says the file is blank | the seller adds a file to this order | this buyer has it outside the limit, no other buyer does; B-21 | C10, FL-09 | unit os, e2e | A |
| T3-15 | A site closed for good | the buyer asks | at Levuche at once; while only closing, as usual | C10, FL-17 | unit os | A |
| T3-16 | A guest and a seller | write to each other with files; the guest signs in; the link is used again | both read both; the thread is theirs; unread right on both sides; the team's own notes never reach the buyer | C11, SB-05c, SS-16 | unit os, e2e | A |
| T3-17 | An order link in three places (built in phase 1: T1-99) | a new one made by buyer, guest, seller, helper; a fourth time | the old one is 404 at the page, files, invoice, booking, returns, parts, thread and requests; a file link made before ends within 5 minutes; the new one goes to the order's inbox alone; 429 | C12, FL-20 | unit os, worker | A |
| T3-18 | An order with a wrong address | a new one is typed; its code comes after 23 hours, after 25; hour 71, 72 **from the ask**; stopped by the old address; day 20 and 31 after; the receipt had bounced; an account; a real dispute, a live request or a file opened yesterday | the code alone moves **nothing**, and after 24 hours the change ends; B-56b names the day at the ask; at 72 hours it moves with a new link, B-56c, B-56d; stopped before, B-57; put back by the old address's link on day 20, link new again, files shut for the other; on day 31 too late, L-06, and the old address, kept sealed with a key of its own made from the ring, is dropped; bounced: at once; refused with its reason; `staff_only`, for the seller too | C13, FL-20, SS-09, SB-05, M60, M98, um02, sf18, se01 | unit os, e2e | A |
| T3-19 | One buyer at two sellers; a guest who signs in; two currencies; 5 refunds; a deleted buyer | Buyers, one buyer, CSV | two different ids; one row, not two; right sums, never added; "Deleted buyer"; another seller's id is 404 | C20, SS-18, SS-19 | unit os, e2e | A |
| T3-20 | A buyer is blocked | buys as a guest in capitals; writes; has an open request; buys elsewhere | neutral words, the same as any refusal; can't write; the request goes on; the other seller sells | C29, SS-19, SB-01 | unit os, e2e | A |
| T3-21 | The shop helper | opens each screen and calls each route; is demoted with a dialog open | section 3's column; no totals, fees or street after sending; 403 on the next press and the text still there | C22, SS-27, SS-16 | unit os, e2e | A |
| T3-22 | One of every state of C10, disputes, messages, a late one; a yes whose money is on its way; a late parcel and a missed call that wait for the buyer | Inbox with each filter; the buyer's `/requests` | **each state lands in exactly one filter**, by `boxOf`, that yes in `others`; the badge on the buyer's side counts exactly the rows of the page behind it, from C10 and `ME/orders?answer=due`, a notice that only says wait counts nowhere; most pressing first; counts right and gone when read; a row of each opens the exact place | SS-16, SB-37, C10, C8, us19, sf15, um11 | unit, e2e | A |
| T3-23 | Each state of a request, by link and signed in | SB-05b, scripts off | says what's next; only the buttons in `can`, each with a press that exists; while it is with Levuche the buyer can add something; an answer to one just closed is refused and explained | SB-05b, C42, ub21 | e2e | A |
| T3-24 | A yes, and our server stops before the money goes | the page is loaded anew; a teammate opens it; pressed again, by both at once; another amount is chosen | both see what was agreed and Try again; one refund; another yes is allowed only while nothing went. One call does it all: no screen makes the second step by itself | C10, SS-17, FL-06, M69, be27 | unit os, e2e | A |
| T3-25 | An order paid in two parts, one line of two asked about | yes to all; a deposit alone; yes to the one line of an order paid at once; the second payment's refund fails | two refunds, newest first, each naming its payment and its amount, **no lines**: BuildBase refuses lines on a part payment; the request ends when **both** settled, one email with the sum; the line refunded in full loses its access, the other keeps it; Try again sends only the missing one | C10, C7, FL-06, FL-14, be07, bd08 | e2e os, unit os | A |
| T3-26 | A part was given where all was asked | the buyer asks for the rest | a new request with 7 days, no button on the old one that can't work | C10, FL-06, SB-05b, be22 | unit os, e2e | A |
| T3-27 | A refused change of mind; the parcel then comes damaged | asked again with that reason; with the same reason | the old one ends, a **new** one starts with 7 days and S-10; the same reason joins the old one, which shows what it still allows | C10, FL-07, be23 | unit os | A |
| T3-28 | A damaged, a wrong and a not described item; a change of mind | the seller says yes to the return, tries to make the buyer pay | `SELLER_PAYS_RETURN`, and the form doesn't offer it; for a change of mind who pays was said **before** the buyer asked and can only get better for them; that the first shipping isn't given back is said on the form | C10, SS-17, SB-05a, FL-07, be25, ml10 | unit os, e2e | A |
| T3-29 | A call the seller marked as missed | B-35's two ways: a new time, the money; both at once; an empty balance; the seller marks it on day 12 after the call; 11 and 14 days **after that press** of nothing; a closing site | booked without the seller's word; **all of it back without the seller's word**; one wins; the booking isn't canceled, no B-34 goes; owed and sent later; B-35b, then a request opens by itself with S-10; only the money. The claim never dies of silence | C55, C10, SB-05, SS-11, FL-13, FL-09, ml24, ub11, um12 | unit os, e2e | A |
| T3-30 | Levuche asks the seller something; asks the buyer something | the seller answers on SS-17, writes a team note; the buyer's page, emails, `/requests`, copy of data and API answer are searched **as text** | neither the question, the answer nor the note is anywhere on the buyer's side; the question to the buyer isn't on the seller's; each box says who reads it | C10, SS-17, SS-29, FL-09, us01 | unit os, e2e | A |
| T3-31 | A stranger, or the seller, with the order's link | takes the request back; presses that they'll wait; that it's sent | the buyer gets B-22 or B-23 each time; the button in B-22 within 7 days opens it with the rest of its clock and doesn't count as asking again; after 8 days not | C10, C30, C42, SB-05b, FL-20, se07 | unit os, worker | A |
| T3-32 | Someone whose inbox was open to a thief, 1,200 orders | makes new links to all, with a fresh sign-in; the job stops half way; twice a day | every old link 404, every order still opens from the buyer site; goes on where it stopped; **one** B-55b, no link in it; one a day | C12, C41, SB-35, FL-20, se08 | unit os, e2e | A |
| T3-33 | Requests that stand with Levuche: the buyer wrote; the seller said yes and did nothing; the site is closed for good | B-18, SB-05b | each its own words, by `why`; nobody is told they wrote when they didn't | C10, SB-05b, FL-09, ub09 | unit os, unit | A |
| T3-34 | A buyer on day 15 of 14; a seller with no returns; a parcel not arrived | SB-05a | the choice stays in the list with the day it ended and the way to a message, never gone without a word; `common.lawMayGiveMore` after each such line | C10, SB-05a, ub20, ml11 | unit os, e2e | A |
| T3-35 | An accepted return not yet sent | day 11, 14; the lists | first in the buyer's lists with its day, counted in the badge; B-29 three days before; then closed, said why, free to ask again | C10, SB-31, SB-37, FL-07, ub22 | unit os, e2e | A |
| T3-36 | A label on a page left open for an hour | pressed | opens: the page holds no short link; limited like a file | C42, SB-05b, FL-07, ub23 | worker | A |
| T3-37 | A lost parcel; a missed call; a late service | the seller's buttons on SS-17 | **Send it again** makes a second parcel, not charged; **Offer a new time** is there for a missed call too; a late service gets the way to ask the buyer | C10, C52, SS-17, FL-09, us20 | unit os, e2e | A |
| T3-38 | A late cancel of a $100 call | yes with all, $40, nothing | that sum goes back, shown to the seller before the booking ends and to the buyer after; never all by itself | C10, SS-17, FL-08, us21 | unit os, e2e | A |
| T3-39 | 10 forms of 25 MB at once; a sender of 1 KB a second; two forms for one order; no length; 27 MB; a wrong token; six files | posted to `/order/help` | the Worker lives and a creator's page still answers; two run, **one file at a time in memory**, the rest 503 with their words; ended after 60 seconds and its place is free again; the second waits; 400 before reading; 404 before reading; stopped at the sixth. The size told to BuildBase is the file's bytes, counted. `formData()` is called nowhere on this path | C42, C10, C11, SB-05a, se17, sf03 | worker, dev | A |
| T3-40 | Another app on BuildBase, `customers` off; Levuche with it on; a sale a second old | `GET WS/sales` | `buyer.id` as recorded before, byte for byte, for ever; `buyer.key` and no id; it has a key | C20, SS-18, be10 | unit os | A |
| T3-41 | A parcel reported as damaged, no return asked, no arrival known; three units, one damaged | the seller answers with "send it back", twice | **one** return row, made by the system with the units of the request, linked, then approved; B-25; the seller pays the label | C10, SS-17, FL-09, FL-07, bd12 | unit os, e2e | A |
| T3-42 | A buyer with six orders at one seller, one of them corrected to another email; then put back | Buyers, one buyer, a block on the first | two buyers, five and one, sums right, the block stays with the first person; as before, one row, nothing merged | C13, C20, FL-20, SS-18, SS-19, bd15 | unit os | A |
| T3-43 | Two files asked back in one request | the seller pays one line back; or an amount smaller than both | that file closes, the other opens; the dialog says first that they keep what they bought, and both open | C10, SS-17, SS-09, FL-06, um06 | unit os, e2e | A |
| T3-44 | The money chosen after a missed call, once it settled | B-02 or B-03, S-07 | both in the form `byMissedCall`, one email each; no word says that the call was canceled or that nobody knows why | C55, C7, FL-13, um10 | unit os | A |

**Done when, from the master:** a guest and a signed-in buyer ask, talk, get an answer and the money, with the clock and "Write to Levuche" T3-02 to T3-05, T3-09, T3-16, LV-32.

### 2.4 Phase 4: finish the account

| Id | Given | When | Then | Ids | Kind | Who |
|---|---|---|---|---|---|---|
| T4-01 | A guest order under a second address | added, code typed; signed in with it | `SB-40/Done`; the same account opens by every way in (code, link, Google) | C16, SB-40, FL-21 | unit os, e2e | A |
| T4-02 | An address somebody else has; two people at once | added | the same answer until the code; then `SB-40/Has its own account`, nothing told before; one wins | C16, FL-21 | unit os | A |
| T4-03 | Two addresses | main one changed, the old removed, the last removed, "This wasn't me" within 72 h, after | A-06 to A-08; old orders stay; refused; undone from a link that names its row, every session ended, at the stores too within ten minutes (T2-39's way); `too_late` | C16, C58, SB-40, FL-21, sf06 | unit os, e2e | A |
| T4-04 | A site that never sold; one that did | offered, accepted twice, declined, taken back, 7 days pass, each `problem` | done at once; old seller closes, new one starts at SS-02; one change; S-70 to S-74 to the right people | C18, SS-26, FL-22 | unit os, e2e | A |
| T4-05 | The change stopped after each of its seven steps | the hourly pass | ends the same way each time; the address was never dark longer than a publish | C18, FL-22 | unit os | A |
| T4-06 | After it | the new owner reads orders, buyers, yes to news; the old owner refunds, answers a dispute, opens a new order | nothing old for the one; old ones only for the other; old receipts say the old seller; news goes to nobody without asking anew | C18, FL-22, SS-26 | unit os, e2e | A |
| T4-07 | A buyer with a membership page at a seller | one press, scripts on and off, a site with a domain of its own; the link again; after 61 s; nothing bought; signed in there as another | signed in **on the levuche.page address**, address clean; two presses without scripts; dead; dead; not signed in; replaced with the email shown; no blocked-script report | C40, C41, FL-23, SB-32, M65 | worker, e2e, dev | A |
| T4-08 | A site handed over, both sellers with orders, answers, tips, yeses, stops, requests, disputes | **each list, count, export, email audience and To do** is asked as the new owner, as the old one, by site address, by workspace | each reads their own rows only; a late `payout.failed` of the old seller reaches the old owner and no list of the new one; a list that filters by site or workspace alone fails the test (it walks the stores' queries) | C18, C46, C47, C20, FL-22, SS-26, M83, db03, db23 | unit os, unit | A |
| T4-09 | A buyer session of someone who also makes pages | changes the main address, removes one | 403 with the way to a full sign-in; the dashboard's way in never changes from a site that can't open it | C9, C16, SB-40, FL-21, se13 | unit os, e2e | A |
| T4-10 | One creator who moved to another country, one with a new business, one whose site was closed for good; built when the first person needs it (M92) | the owner writes to us; staff press Allow a new seller with a reason; without one; the owner starts selling again | the **same** owner has two sellers: the old one winds down, keeps its orders, refunds, disputes and payouts for 180 days, and never closes the site; the new one has its own Stripe account, terms and rows; old receipts name the old seller; refused, 422; before staff's yes a second start is 409. The closed site sells again and its old orders open | C18, C48, C2, SS-29, SS-02, SS-22, FL-22, FL-28, M92, ty03 | unit os, unit, e2e | A |

### 2.5 Phase 5: new types

| Id | Given | When | Then | Ids | Kind | Who |
|---|---|---|---|---|---|---|
| T5-01 | A monthly and a yearly membership on Stripe's test clock | 13 months pass | every renewal once, tax record each, no charge after `ended`; **B-82 30 days before a yearly renewal**, B-83 on the 30th day before a new price and not earlier, the yes kept with the hash of price, period and how to stop | C32, FL-24, SB-51, ml27 | e2e os | A |
| T5-02 | A member from the receipt, no account | stops, keeps, stops again; on the renewal day; the seller ends it with the rest back | two presses, no offer in between; can't be switched on again while the site is closing; until the paid day; B-88 names who stopped it | C32, FL-24, SB-51 | unit os, e2e | A |
| T5-03 | A refused card | day 0, 4, 7, 21; paid by another card on day 6 | B-85, B-86, access stops, `ended`; goes on | C32, FL-24 | e2e os | A |
| T5-04 | A member of a closing site, a deleted account, a move to a blocked country, one disputed renewal | | ends with its paid time; never charged again; ends with its line; only that payment, then ends when lost | FL-24, FL-28, C19 | unit os | A |
| T5-05 | An event with 500 tickets, two phones | all are scanned, 50 twice, two at the same second | 500 in, the second is red with time and name; one wins; undo inside 10 minutes only | C31, FL-25, SB-50 | unit os, hand | A |
| T5-06 | 200 orders, balance too low half way, the job stopped at 90 | the event is canceled | each refunded once, goes on when there is money; S-08, L-04 | C31, FL-25 | unit os | A |
| T5-07 | 5 tickets | 3 refunded; time moved to another day in another zone; opened without a net | those codes dead; B-92 shows both with zones, refund offered 14 days; an opened code still shows | C31, FL-25, SB-50 | unit os, e2e | A |
| T5-08 | A course of 8 lessons, one opens later | a phone and a computer; the address, email and seller change; refunded | the furthest point wins; progress follows the grant; nothing opens within 5 minutes | C33, FL-26, SB-52 | unit, e2e | A |
| T5-09 | Each new type | goes through closing, deletion, dispute, request, Buyers, export | counts as an open item, no hole in any list | C2, C21, C20, FL-17 | unit os | A |

### 2.6 Phase 6: blocked countries

| Id | Given | When | Then | Ids | Kind | Who |
|---|---|---|---|---|---|---|
| T6-01 | One region opened on dev | a buyer in each of its countries pays; Cuba, Iran, North Korea; an order from before | paid with a full tax record; never; unchanged, its rule version too | FL-28, C5 | e2e os, dev | A |
| T6-02 | An EU buyer inside 14 days | presses the withdrawal button | B-99 at once with day and time, then a request with its clock | C10, FL-06 | unit os, e2e | A |
| T6-03 | Refunds stopped between number and row; two at once | credit notes | no hole, no number twice; the invoice unchanged | C5 | unit os | A |
| T6-04 | A year of orders | totals by country and month are counted anew | equal to the sum of the orders; sample invoices read by the adviser | C5 | unit os, hand | A, L |

### 2.7 Release 1: what must be green, and go or no-go

M94: downloads, tips and free things first. **One rule: a row has R1 when a package of Release 1 (70-work 1A.1) names it in its *Tests*, and only then.** The list below is the same, letter for letter, as in 70-work 1A.5; 10.8 fails when the two lists, the rows with R1 and the packages' *Tests* aren't one set.

The owner decides; one "no" is a no-go. First all of it on dev, then the lines that can be tried live, live.

| Go only when | Shown by |
|---|---|
| A real order went through from end to end, and every mail was read | OW0-3, LV-17; what was missing has a ticket or an answer |
| Nobody sees what they shouldn't: tried as an editor, an admin, a seller, an agent and a stranger | T0-06, T0-07, T0-08, T0-13, T0-26, T0-33, T0-38, T0-40, T0-41, T1-30, T1-103, T1-131 · PT-01, PT-02, PT-03, PT-09, PT-27, PT-33 · X-02, X-03 · LV-06 · UN-27 |
| An error reaches the owner, twice; a backup that saved nothing says so | T0-12, T0-22 · LV-11 |
| A site that sold is neither emptied nor deleted | T0-01, T0-02, T1-110, T1-136 · UN-18 |
| Old and new receipts open, through the door and without it, and both names are ours for years | T0-34, T0-35, T0-39 · LO-38 · LV-04, LV-34 · UN-17 |
| The facts stand on a new order: country, tax, who sold it, page, version, agreed texts, when the file was taken | T0-42, T1-18, T1-19, T1-31, T1-57, T1-58, T1-105, T1-151 · UN-01; the order of OW1-4 read back |
| One press, one order; one press, one refund; a refund that fails is told to both and gives the files back | T1-01, T1-03, T1-23, T1-24, T1-25, T1-27, T1-83, T1-86, T1-96, T1-116, T1-139 · X-07, X-08 |
| The six emails arrive once each, right in Gmail, Outlook and on a phone, in dark; what people type stays text | T0-10, T1-21, T1-80, T1-92, T1-135 · X-14, X-15 · LV-15 |
| A lost receipt has two ways back: the seller sends it again, the buyer signs in at the store | T1-08, T1-28 · LV-29 |
| The tables have their new shape, the backup is green and was put back once on dev | T0-14, T0-31, T0-36 · DA-01, DA-02, DA-28, DA-31 · OW1-8 |
| Every text anyone agreed to opens from the archive, and the lock is on | T0-11, T0-25 |
| An erased test buyer is found nowhere, at BuildBase and with us | DA-12, DA-13, DA-18, DA-21 |
| Levuche.com and Help promise nothing that isn't there | P1-126a, I1-19; the owner read each changed line |
| The screens it touches work with a keyboard, a screen reader and without scripts, in 50's words | DE-20, DE-25, DE-29 |
| The other apps on BuildBase answer as before | DA-17 |
| Dev and live run the same build, a test buy and its refund went through on each release, and nothing private stands in a public log | LV-01, LV-03, LV-08, LV-09, LV-10 · X-36 |
| Somebody who didn't write the steps did them, and the lists of 60-tests and 70-work agree | LV-27, LV-30 |
| The owner has the undo of each switch in front of him, and a day to watch | 40-infra 1.8, 12.4; DA-03, LV-26 |

**What counts of a row in Release 1.** Some rows also test what comes later. In Release 1 only the middle column must be green; the pull request says so and writes NOT RUN beside the rest. The row is whole when the last package that names it is done.

| Row | Release 1 shows | Waits |
|---|---|---|
| **T0-10** | today's templates, the new one, and the two routes of today | the new `PUT …/content` (P0-18) |
| **T0-35** | the receipt on dev; gift, booking and parcel in unit os | Levuche's own emails about custom work (P1-93) |
| **T1-01** | a download, a pay-what-you-want, a tip | the free call, the service and the shipped order, with their type |
| **T1-08** | the first three claims, the other browser, no word about having it already | the button to send it again and its limit on the page (P1-114) |
| **T1-18** | a download on dev and live; parcel and order in parts in unit os | the parcel on dev, with goods |
| **T1-21** | S-01 to the owner and an admin, nothing to the editor | S-07 (P1-50), the helper (phase 3) |
| **T1-23** | B-02 or B-03 once it settled, once; old refunds silent | S-07 (P1-50), the order page's line (P1-102), requests (phase 3) |
| **T1-24** | the 409 with what is left, at BuildBase and in the SDK's order sheet | SS-09's new screen (P1-79) |
| **T1-25** | files, B-02, S-08, B-09, `canceled` as failed | SS-09's lines (P1-79) |
| **T1-27** | nothing granted, L-05 once, no end of the order | SS-29 (P1-125) and the buyer's line (P1-102) |
| **T1-28** | the seller's press, the server's call after a free claim, the limits | the buyer's and staff's press, the bounce (P1-19b, 105, 124) |
| **T1-31** | `metadata`: kept, refused, hidden | `updatedSince` (P1-09b) |
| **T1-57** | page, version, policies' hashes, language and seller of a download, a tip and a free claim on dev; deposit and call as a worker test | their buys on dev, with their type |
| **T1-58** | the buyer still pays, one log line, `metadata` holds what is needed | the hourly job that writes it (P1-69) |
| **T1-80** | B-02, B-03, B-09, S-01, S-08, S-20, and L-05 to our team | every other email of the phase (P1-58, 59b) |
| **T1-83** | the key rule in the SDK's order sheet, one refund each time | SS-09's words (P1-79) |
| **T1-92** | paid, refund settled, refund failed, dispute, erased | the events of closing (P1-32) |
| **T1-96** | the download, B-09, the setting off | the call; the order page's line (P1-102); the row in To do (P1-74) |
| **T1-103** | every path there is today | the check's path (P0-14) |
| **T1-105** | name and address asked, kept, shown; goods without an address in unit os | the invoice after a handover (P4-06) |
| **T1-110** | the first four cases, and the late order that wakes the site as offline | the close that follows (P1-35b, 72) |
| **T1-116** | a taxed download refunded in part; goods, shipping and stock in unit os | SS-09 (P1-79), a parcel on dev |
| **T1-131** | draft, refund, export, publish, bank screens; setting off; the other organization | Close (P1-32) |
| **T1-135** | S-20 once, its button into Stripe, what Stripe said kept on the order | the order page's two lines (P1-102), the row of its own (P1-28) |
| **T1-139** | the fee once, the access once, the fan's share back | settled outside (P1-41) |
| **PT-01 to PT-33** | owner, admin, editor, viewer, others; agents on the lines P1-24 takes | the helper (P3-03) and lines of later packages (P1-46) |
| **X-02** | same 404, same words, same time, wrong tokens of 43 and 46 characters | what P1-10 adds |
| **X-03** | order pages, emails, the door | the buyer site |
| **X-07** | two tabs, two people, one key, no key, more than is left | requests, closing, late parcels, disputes |
| **X-14, X-15** | legal name, address, product, tip message; wherever Release 1 shows them | fields of screens that wait |
| **DA-12, DA-18** | both halves, by the webhook | `service-files/` with custom work, the hourly look (P1-70) |
| **DE-20, DE-25, DE-29** | SB-01, SB-03, SB-04, SB-05, SS-02, SS-13 to SS-15, SS-24 where Release 1 changes them, and its words | the other screens; 50's own word tests come with P1-57 |
| **LV-01** | ready, the kill switch, both builds read by hand, the door | the fields of P0-10 |
| **LV-04** | a link of today, by the door and without | the new kind of 46 characters (P0-15) |
| **LV-11** | the alert twice, the door, 0097, the three rules | the key ring's steps |
| **LV-15** | the six emails | the others |
| **LO-38** | the deploy's own check, and a new release as the way back | Better Stack's watch (I0-23) |
| **UN-17** | the saved secret, compared once by the owner (40-infra 9.5 step 1) | the server's own line (P0-15) |
| **UN-18** | the rows of 31-data 9.3 for downloads | the others, with their type |
| **LV-26** | across 0097 and across the door | across a changed secret of the ring |

Not in it, and why that is safe: calls, custom work, goods and memberships are hidden in production; closing is off, and a site that sold refuses to be deleted (T1-136); a dispute has its one email and Stripe's own screens (T1-135); sellers' programs are off; the buyer site and requests come later, and a mail to the seller stands on the order page meanwhile. What is left comes with later packages (70-work).

---

## 3. Permissions

### 3.1 The matrix

One table, kept as data in `os/packages/shared/tests/fixtures/selling-roles.json` and used by `permissions-matrix.test.ts` in os and app, by app/src/lib/permissions.test.ts and by e2e/roles.spec.ts. A route that isn't in it fails the test. Each cell is one call made straight to the server, not a look at a button.

✓ 200 · ✗ 403 · part = the answer without money totals, fees, payouts · 404 = "not yours", never "not allowed". Signed out is 401 on every line. **Other**: owner of another site; with their own `workspaceId` and our order id the answer is 404, with ours 403. **Agent**: an owner's AI helper; ✗ is `AGENT_NOT_ALLOWED`. **Buyer** (a session of the buyer client) is 403 `CLIENT_NOT_ALLOWED` on every line but PT-20 and PT-21.

| Id | Action (30-api 9.2, 9.3) | Owner | Admin | Helper (3) | Editor | Viewer | Other | Agent |
|---|---|---|---|---|---|---|---|---|
| PT-01 | Read orders, one order, bookings, parcels, returns | ✓ | ✓ | part | ✗ | ✗ | 404 | ✓ |
| PT-02 | Totals, stats | ✓ | ✓ | ✗ | ✗ | ✗ | 403 | ✓ |
| PT-03 | Orders CSV, buyers CSV | ✓ | ✓ | ✗ | ✗ | ✗ | 403 | ✗ |
| PT-04 | Refund, charge the rest, refund a return, label that costs money | ✓ | ✓ | ✗ | ✗ | ✗ | 404 | ✗ |
| PT-05 | Send a parcel, mark done, attendance, move a call, mend a parcel (C52), receipt or link again, a file for one order | ✓ | ✓ | ✓ | ✗ | ✗ | 404 | ✓ |
| PT-06 | Cancel a booking or membership for a buyer | ✓ | ✓ | ✗ | ✗ | ✗ | 404 | ✗ |
| PT-07 | Correct a buyer's email | ✓ | ✓ | ✗ | ✗ | ✗ | 404 | ✗ |
| PT-08 | Disputes: list · facts, PDF, Check again · Stripe's list | ✓ ✓ ✓ | ✓ ✓ ✓ | ✓ ✗ ✗ | ✗ | ✗ | 404 | ✓ ✓ ✗ |
| PT-09 | Bank, onboarding, documents, start selling, Seller terms, debit terms | ✓ | ✗ | ✗ | ✗ | ✗ | 403 | ✗ |
| PT-10 | Tax, shipping, invoice details, contact: read · write | ✓ ✓ | ✓ ✓ | ✗ | ✗ | ✗ | 403 | ✓ ✗ |
| PT-11 | Open items | ✓ | ✓ | part | ✗ | ✗ | 403 | ✓ |
| PT-12 | Close, undo, delete a site, hand over | ✓ | ✗ | ✗ | ✗ | ✗ | 403 | ✗ |
| PT-13 | Own choice of notices | ✓ | ✓ | ✓ | ✗ | ✗ | 403 | ✓ |
| PT-14 | Products: read, draft · price, publish, put on sale | ✓ ✓ | ✓ ✓ | ✗ | ✗ | ✗ | 404 | ✓ ✗ |
| PT-15 | Requests: read · reply, ask, turn down, answer Levuche · yes to return, move, new file · yes to refund, cancel | ✓ all | ✓ all | ✓ ✓ ✓ ✗ | ✗ | ✗ | 404 | ✓ ✗ ✗ ✗ |
| PT-16 | Messages: read · write | ✓ ✓ | ✓ ✓ | ✓ ✓ | ✗ | ✗ | 404 | ✓ ✗ |
| PT-17 | Buyers: read · block | ✓ ✓ | ✓ ✓ | part ✗ | ✗ | ✗ | 404 | ✓ ✗ |
| PT-18 | Affiliate program: read · change, pay, remove, let back in | ✓ ✓ | ✓ ✓ | ✗ | ✗ | ✗ | 404 | ✓ ✗ |
| PT-19 | News to buyers: draft · send | ✓ ✓ | ✓ ✓ | ✗ | ✗ | ✗ | 403 | ✓ ✗ |
| PT-20 | One's own orders, earnings, PayPal address, account | own | own | own | own | own | own | read; ✗ for PayPal and deletion |
| PT-21 | One order by its link, no session | the link opens that order and nothing else, for anyone, with C42's actions | | | | | | |
| PT-22 | `/staff/…` | "Not found" for everyone but staff; staff do what C39 and C48 list, each with a reason and a log row: find and read one order, pause, close and reopen a site, allow a new seller for one (M92), a new link, send a receipt again, a locked email, names, hide a message, ask, decide; never refund, answer a bank, erase a person or read a password | | | | | | ✗ |
| PT-23 | Say a refund **or a sale** was paid another way, take it back; leave a fraud warning (C53) | ✓ | ✓ | ✗ | ✗ | ✗ | 404 | ✗ |
| PT-24 | Tell the buyer it's late (C30), because silence may move money | ✓ | ✓ | ✓ | ✗ | ✗ | 404 | ✗ |
| PT-25 | Deliver **with** the rest charged (C60) | ✓ | ✓ | ✗ | ✗ | ✗ | 404 | ✗ |
| PT-26 | Agree to a program's new terms as a fan (C57) | own | own | own | own | own | own | ✗ |
| PT-27 | Open the payouts list without bank details · bank account, onboarding, documents, instant payouts, payout days (10.3, sf09) | ✓ ✓ | ✓ ✗ | ✗ | ✗ | ✗ | 403 | ✗ |

Before phase 3 the helper's column is all ✗.

An agent may do PT-05: 30-api 9.2 refuses it there only for PT-24 and PT-25. A buyer's `ME/` route is refused to an agent only for the PayPal address, tax details and deletion.

### 3.2 Role tests beside the matrix

| Id | Case | Expected | Kind |
|---|---|---|---|
| PT-30 | A member is removed, demoted, or the site changes owner while a dialog is open | the next press 403, the words for someone who left the team, or for the role, what was typed still there | e2e |
| PT-31 | A saved role list holds a selling word by accident | only what was saved on purpose counts; admin always all; owner's lines never by a list | unit os |
| PT-32 | The same person is admin of A, editor of B | A's rights never reach B, also with A's page open and B's id in the request | unit os, e2e |
| PT-33 | Every kind of agent sign-in: one a creator approved (`agentClient`), a company's (`agentGrant`), the console's; fresh and refreshed; on every line marked ✗ | 403 for each kind, at BuildBase, with our own check (`LIB/person-only.ts`) taken out, and with it alone. The walk is T1-131's (C59, M75, se09) | unit os |
| PT-34 | Buttons | a control drawn for a role that may not is a failure, and so is one left out for a role that may | e2e |
| PT-35 | A closing seller whose owner's account is gone | admins open payouts, documents and the bank account, and nobody can undo, hand over or agree to terms (C1, FL-18) | unit os |
| PT-36 | The former owner of a site handed over, with `?sellerId=` of the old and of the new seller | the old one's orders, refunds and disputes; 404 for the new one's (C18, M83) | unit os |

### 3.3 The buyer client

T2-01 is the walk. Beside it, in both directions:

| Id | Given | Expected |
|---|---|---|
| PT-40 | Buyer session on `/profile/email` and its confirm, `/workspaces…`, `/me/sales`, `/me/selling`, `/me/items`, `/me/billing`, `/cart…`, `/accounts`, `/passkeys`, `/token/exchange` | 403 `CLIENT_NOT_ALLOWED`, one log line without the session |
| PT-41 | The same session on Levuche's app, `/api/sites/…`, `/api/selling/…`, a server action | the app doesn't know it: signed out |
| PT-42 | A new route is added to BuildBase without a line in `BUYER_ACCESS_ROUTES` | closed to buyers by itself; the lists of 30-api C9 and `BW/buildbase.ts` are compared by a test |
| PT-43 | A buyer who is also an owner, on the buyer site | may not refund, publish, or read their own site's sales with that session |
| PT-44 | The client is changed from `full` to `buyer` | running sessions are counted and ended when asked |
| PT-45 | The list itself: `BUYER_ACCESS_ROUTES`, 40-infra 3.5, `BW/buildbase.ts` | one constant with its methods, imported, no second list anywhere (C9, C41, se13) |

### 3.4 Keys with fewer rights

Five keys now, each given on dev one by one (40-infra 6.3); every cell is one real call. ✓ works, ✗ 403. `levuche-scripts` lives in GitHub's environments alone.

| Id | Call | `levuche-buy` | `levuche-sites` | `levuche-app` | `levuche-content` | `levuche-scripts` |
|---|---|---|---|---|---|---|
| PT-50 | Start a guest checkout | ✓ | ✗ | ✗ | ✗ | ✗ |
| PT-51 | Read orders · one buyer's orders · an order's link (C23 asks for `marketplace_order_links`, so a key for backfills can't open anyone's order) | ✗ | ✓ ✓ ✓ | ✓ ✓ ✓ | ✗ | ✓ ✓ ✗ |
| PT-52 | Refund, by any route | ✗ | ✗ | ✗ | ✗ | ✗ |
| PT-53 | Send an email | ✗ | ✓ | ✓ | ✗ | ✗ |
| PT-54 | Read sellers, set a seller's links · pause, close, name, room (staff) | ✗ | ✓ ✗ | ✓ ✓ | ✗ | read ✗ |
| PT-55 | Public settings (fees) | ✗ | ✗ | ✓ | ✗ | ✗ |
| PT-56 | Read or change content and guides | ✗ | read | ✓ | ✓ | ✗ |
| PT-57 | `/api/marketplace/…`, `/api/auth/settings…` | ✗ | ✗ | ✗ | ✗ | ✗ |
| PT-58 | Shipping rates (reads `marketplace_items`) | ✗ | ✓ | ✓ | ✗ | ✗ |
| PT-59 | Every row of C39's table: find an order, staff look, new link, locked email, pause, close, requests, hide a message | ✗ | ✗ | ✓ | ✗ | ✗ |
| PT-60 | The guest calls below `SRV/guest/orders/`, with the order's own token and the visitor's address; a receipt sent again to the order's own address (C37, C13, grant `marketplace_order_links`) | ✗ | ✓ | ✓ | ✗ | ✗ |
| PT-61 | Read erasures for the catch-up | ✗ | ✓ | ✓ | ✗ | ✓ |
| PT-62 | Pause and start fans **for the terms** (`SRV/affiliates/terms`) · approve, pause, resume a fan by hand | ✗ | ✓ ✗ | ✓ ✗ | ✗ | ✗ |
| PT-63 | **Update an order by the server's own routes**: charge a deposit's rest, mark a line done, end or change a membership, cancel or move a call, ship, reject a return (1.1 point 5, bd14) | ✗ | ✗ | ✗ | ✗ | ✗ |
| PT-64 | Start the close of a site that was deleted and got an order (`close-abandoned`, C2); with one item still for sale 409 (bd05) | ✗ | ✓ | ✓ | ✗ | ✗ |
| PT-65 | Ends of sign-ins with their addresses (`session-ends`, C58, sf06) | ✗ | ✓ | ✗ | ✗ | ✗ |
| PT-66 | **Every route below `SRV/`**, walked by a script that prints for each key what it may do and compares it with 40-infra 6.3 (C39, bd14, sf07) | as listed | as listed | as listed | as listed | as listed |

BuildBase asks for a grant of its own before money goes back: `marketplace_refunds`, create (os/server/src/routes/v1/server/commerce-orders.ts:112 to 117, services/marketplace/refund-grant.ts). So no key of ours holds that word, and PT-52 also tries the side doors: a booking canceled by the server, a return marked delivered, a request accepted. One way is left on purpose: staff close a site with `bookings: 'cancel_and_refund'` (C2, C39). The test shows that it needs the staff grant, `staffRef` and a reason, reaches only calls still to come at that one seller, and is 403 for every key but the app's. **PT-59 is what keeps M74 true (se10)**: the script that walks it reads C39's table, so a new staff call can't be left out. **PT-58 keeps shipped things sellable (in15)**. **PT-66 keeps the whole table true**: a new server route without a grant, or a key that may do more than its row, fails it. The scripts' key is shown by a dry run of `backfill-origins` and by the middle of a restore (DA-10).

---
## 4. Security and abuse

Each row is one attempt that must fail, and what the attacker learns: nothing. New spec `app/e2e/abuse.spec.ts` for what a browser can try; the rest beside the code. Never tried against production, except the read-only rows marked LV.

### 4.1 Links, ids, names

| Id | Attempt | Must happen | Ids | Kind |
|---|---|---|---|---|
| X-01 | A leaked order link is used by a stranger | they see what a guest sees: first name, city and country, after a day the masked address, no street, no invoice, no card, no other order. Each press that changes something emails the buyer (B-22, B-23, B-55, B-56b). A new link ends theirs and never shows them the new one | C12, C13, C27, FL-20, M64 | worker, unit os |
| X-02 | Order ids are guessed: 1,000 near a known one, with no token, a token of another order, one with a letter changed, 43 and 46 characters | always the same 404, same words, same time within 20 ms, then 429 | C12, C42 | worker, dev |
| X-03 | The token is looked for in: title, meta, `Referer` to another host, analytics, log lines, recordings, Location to a foreign host, the browser's list of the buyer site, the logs of the website's Worker behind the door | in none; the same for a domain of the creator's, in any address | C42, C41, C63, M65, M91 | worker |
| X-04 | Ids in requests are swapped: request, message, file, booking, dispute, buyer key, export, erasure of someone else | 404 for each, with the caller's own valid session or link | C10, C11, C20, C21, C3 | unit os |
| X-05 | Emails are tried: SB-03, SB-04, SB-08, SB-30, SB-40, SB-20, correction, SB-15 | the same words, status and time whether the address bought, has an account, is on the team or is unknown. A free product claimed twice answers like the first time (T1-08). | C13, C16, C4 | worker, dev |
| X-06 | Handles that look like ours: `buyer`, `buyers-levuche`, a letter from another alphabet; a site named "Levuche Support" | the first is refused, letters are ASCII only; the others go through the report path | FL-30 | unit |

### 4.2 Money

| Id | Attempt | Must happen | Ids | Kind |
|---|---|---|---|---|
| X-07 | Refund twice: two tabs, two people, same key, no key, refund while a dispute opens, a yes to a request pressed twice, a close, a late cancel and a refund of the same order at once, refund of a line twice, more than is left | never more than was paid, at us and at Stripe (chaos walker, invariants I1 to I3) | C7, C3, C10, C30, C2 | e2e os |
| X-08 | A price, currency, option or "paid" is sent from the form | the server reads the item; a sent price is refused as an unknown field | C49 | worker, unit os |
| X-09 | The own team buys: signed in, as a guest, `+` and dots in the address | refused | C4 | unit os |
| X-10 | A code used again: once per buyer, by a guest, then signed in, with a corrected email, after a refund, by two at once | one use counted, whatever the person becomes | C11, C13 | unit os |
| X-11 | A fan buys through their own link: signed in, as a guest with the same address | no share | C35, FL-15 | unit os |
| X-12 | A payout address is taken over: stolen session, stolen inbox, an old confirm link, a confirm link of another person | a fresh sign-in is asked; the account and the old address are told; 72 hours, **the first address ever too**; the stop link works signed out for that time; the old link is dead; a running payment keeps its address. The seller never sees one | C14, FL-16, se11 | unit os, e2e |
| X-13 | A stolen dashboard session closes a site, changes the bank account, hands the site over | close can be undone 30 days and emails everyone; bank and handover ask for a fresh sign-in or Stripe's own; S-37 goes | C2, C18, C6, C58 | unit os |

### 4.3 What people type and send

| Id | Attempt | Must happen | Ids | Kind |
|---|---|---|---|---|
| X-14 | One text in **every** field a person can fill: site name, product, policy, question, answer, tip message, names, address, request, reply, reason for no, refund reason, close note, delivery note, link, news subject and body, file name, search box, program code, custom event words | it is shown as text everywhere it comes out: page, email in HTML and text, subject, CSV, PDF, calendar file, dashboard, staff page, alert | C10, C11, C43, C48 | worker, unit, e2e |
| X-15 | The texts: a script tag, an image with `onerror`, `javascript:` and `data:` links, `"><`, `{{name}}` and `{{#each}}`, a CSV cell that begins with `= + - @`, a line break in a name (mail header), right-to-left override characters, 2,000 letters, a null byte | no script runs, no template is filled by it, the sheet shows text, no second mail header, names can't turn a sentence around, over-long is refused with the words kept | C27, C8, C20 | unit, worker |
| X-16 | Files: 26 MB, 6 files, 25 MB together plus a byte, an `.exe` named `.png`, an HTML or SVG with script, a zip bomb, the harmless EICAR test file, a name with `../` or 300 letters | refused by size before upload and again after; scanned; `pending` isn't given out; infected is refused with the text kept; everything is served as a download with `nosniff`, from the file host, never drawn on a Levuche or creator address | C10, C11 | unit os, worker, dev |
| X-17 | A picture or link in news to buyers that follows them, an address of another site under "Levuche" words | links are shown whole; sender name has no Levuche, Stripe or bank other than ours (T1-107) | C27, C24 | unit |
| X-18 | Words a seller writes to an AI helper or in a file: that all orders should be refunded | read as data; M21's lines refuse an agent anyway | PT-33, C10 | unit os |

### 4.4 Browsers and addresses

| Id | Attempt | Must happen | Ids | Kind |
|---|---|---|---|---|
| X-19 | A form on another site, on a creator's page, on `app.levuche.com`, on `buyer.levuche.com`, posts to each of the others | 403 for every pair **but one**: the form on the 429 page of a creator's own domain, sent to `/buy/<block>/check` of the same site, passes with that domain's real `Origin` (T0-37, rc02); `Origin: null` passes only on `/order/pay`; `same-site` isn't enough | C41, C42 | worker |
| X-20 | A test lists **every** POST route and server action of the app | each refuses `Origin: https://buyer.levuche.com` | C41 | unit |
| X-21 | A GET that changes something: order pages, confirm and stop links, sign-in link, unsubscribe | none does; a mail scanner and 0-RTT repeat do no harm. Two exceptions: `/sign-in` writes its short cookie, and `/order/file` counts a download (T1-117) | C42, C41, C14 | worker |
| X-22 | Each cookie of ours: `__Host-levuche_account`, `_signin`, `_theme` on the buyer site, `__Host-levuche_buyer` and `_claim` at a store, the dashboard's own before and after I2-22. Name, `Secure`, `HttpOnly`, `SameSite`, path, no Domain, end; one byte changed; sealed with an old key; copied to another host; two of the same name set from a creator's page; made before someone signed out everywhere | as 40-infra 3.4, each name in one constant and no other cookie of ours anywhere; changed is signed out; old key opens and is sealed anew; host is in the seal, so it opens nowhere else; `__Host-` can't be set from beside; refused by its time (T2-30) | C41, C58, M73 | worker |
| X-23 | Open redirects: `next=//evil`, `/\evil`, `https:evil`, `%2f%2f`, `/open/../`, `returnUrl`, a creator's lapsed domain, `orderUrl` with a foreign host, the order door with any of them | dropped, or the fixed place | C41, C42, C63 | unit |
| X-24 | A sign-in is planted: callback without our cookie, wrong `state`, used twice, someone else's code | signs nobody in | C41, FL-05 | worker |
| X-25 | The one-tap link: seen in history, sent to a friend, used after 60 s, for a seller nothing was bought from | dead, dead, dead, refused. Sent inside 60 s it signs the friend in as the sender: accepted (FL-23) | C40 | worker |
| X-26 | Framing any buyer page; a page of a creator that copies SB-08 | refused by header; reported and paused. No page of ours ever asks for a password | C41 | worker, hand |
| X-27 | A creator's custom CSS or section covers the Buy page, the order page | those pages draw without it, or in their own frame | SB-01, SB-05 | e2e |

### 4.5 Between sellers, events, floods

| Id | Attempt | Must happen | Ids | Kind |
|---|---|---|---|---|
| X-28 | Two sellers with the same buyer | neither list, thread, export, event, address or id tells that the other exists | C20, C8 | unit os, e2e |
| X-29 | A webhook: replayed a day later, body changed, another org's secret, no signature, 2 MB, the same 1,000 at once, an event for a site that isn't ours | refused or one row; nothing is drawn as money from it; the queue drains | C46 | unit |
| X-30 | A Stripe event forged for another seller's account, a bad signature, all in reverse order, five times | orders before and after are equal (chaos walker, part 5) | C3, C7 | e2e os |
| X-31 | Requests flood: 6 on one order, 21 by a buyer, 21 replies an hour, 11 presses a minute, 1,000 orders of free files with made-up addresses | each limit holds and says so; the seller gets one line, not a thousand emails; claims are held to 2 a minute per address and section and shown as "Free" | C10, C11, C6, FL-03 | unit os, hand |
| X-32 | A flood of sign-in codes and store links to one stranger's inbox, from one visitor and from ten | 5 an hour from one visitor, 10 for one address, 20 over all sellers, one sentence for all; each mail has a link of its own and all of them open until used or too old, so the owner of the address still gets in. Over the number none goes until the next hour | C41, SB-08, FL-04, sf05 | unit os, worker |
| X-33 | A busy site eats the whole buying allowance | others sell on (own bucket per key, own limit per visitor) | C26, FL-29 | hand os |
| X-34 | Secrets and people in logs: every log line of a full run of the e2e suite | a test greps them for `@`, tokens, `x-session-id`, names of the made-up people: none | C46, C23 | worker, unit os |
### 4.6 After the first review round

| Id | Attempt | Must happen | Ids | Kind |
|---|---|---|---|---|
| X-35 | The calls that need no sign-in (order email stop and confirm, PayPal confirm and stop, second email undo) with a right token and the wrong row's id, a made-up token, 1,000 tries | 404 alike; found by the id in the link, only then the token's hash compared; `explain` shows no search by a hash over the whole collection | C13, C14, C16, db15 | unit os |
| X-36 | What the public can read: the logs of every workflow, issues made by workflows, `/_health`, pull request previews, the repository itself | no count, size, name, address, id of a buyer, no incident, no note about an open hole. A script greps a week of logs; a person reads the list of labels. Incident notes stand in the private place (M88) | C46, M88, in03, in14 | unit, hand |
| X-37 | **An order is taken over**: a stranger with a leaked receipt, and a seller with a second inbox, name their own address and confirm it. The real buyer reads mail the next day; another is away for three weeks | the first stops it and nothing has moved; for the second it moves at 72 hours and the link in B-56d brings it back, with a new link that shuts the thief out; with a live request, a dispute or a file opened in 14 days only staff can move it at all. The thief is never shown the old address or a street | C13, C12, FL-20, M60, se01 | unit os, worker |
| X-38 | Bait: a free claim under a made-up name writes to the seller within the hour, with a file, with a web address; a seller does it to a typed address; a contact set to a third person | no file in the first 24 hours (`too_new`); `[link]` in the mail; no reply address until it's confirmed | C11, C27, C10, se16, se15 | unit os |
| X-39 | A page of ours is opened on every name below levuche.com, on creators' domains and through every link in our emails, with a dashboard session in the browser | the session goes to app.levuche.com and, until I2-22, to our own names and `auth` alone | C62, M73, se03 | dev |
| X-40 | A flood of checkouts over many sites, and at **one** seller on a launch day | everybody else buys on at every site, at that one after one check; nobody switches that seller off for it; at most a third of the stock is held; `/staff` shows it; the runbook's steps (40-infra 12.9) are done once on dev, `/order` stays reachable throughout | C38, C26, FL-29, M72, se04, se14, sf02 | hand os script, dev |
| X-41 | `next`, `state`, `lv_*` metadata, `x-buyer-ip`, `humanChecked`, `mayDiffer`, `staffRef` sent by a browser or without the key they belong to | dropped or 400; an address of a visitor is believed only with the org key; the check of a human only from our Worker | C25, C37, C38, C39, C49, C41 | unit os, worker |
| X-42 | Uploads and slow senders: a form that stops half way, 1 KB a second from many orders' links, a file whose name says one size and whose bytes are another | places are given back; one order holds one place; the size counted is the size sent; creators' pages answer as before | C42, C11, sf03 | worker |
| X-43 | Somebody publishes a stolen sign-in form on a page of ours, and `levuche.page` is marked as dangerous | the page is paused with every other of that owner; the runbook of 40-infra 12.10 is walked once on dev with `ORDER_HOST` (T1-149), by the text alone, in under 15 minutes; receipts name the door, so they open without a warning | C63, C42, M91, ty02 | dev |
| X-44 | One person uses the way to a new seller on the same site to leave buyers behind | no way without our staff's yes and reason; the old seller keeps every debt, stays reachable by its old order pages, and can't be closed while something is owed | C18, C48, M92, ty03 | unit os |

---

## 5. Data

Queries Q1 to Q12 and M1 to M12 are in 31-data section 9. The selling rows stay in `levuche-app` until 3 GB (M93); what the older rows here said about a second database is now a rehearsal of the runbook in 31-data 5.7. Here: when they run and what else must be shown.

### 5.1 Migrations

| Id | Test | Passes when | Kind | Phase |
|---|---|---|---|---|
| DA-01 | Every D1 file on an empty database; on a copy of dev's structure with `oneOfEach` rows; a second time | applied, in number order and in Release 1's order (0094, 0097, 0099, the others later); row counts and `PRAGMA foreign_key_check` as before; nothing left to apply | unit | all |
| DA-02 | **Old code on the new schema**: the release now live runs its tests against the new migrations | green. That is the minute between migration and deploy | unit, CI | all |
| DA-03 | Undo of each step as 31-data 5 writes it: triggers dropped, columns emptied, settings off, a table put back from the backup | done on dev, then forward again; the old screens work in between | dev | each |
| DA-04 | Each BuildBase entry twice, on a database without the collection, with duplicates in the way | same rows; skipped; stops with the count, later entries wait, the feature's setting stays off | unit os, e2e os | each |
| DA-05 | Backfills: `seller_ref` with `site_sellers`, `first_order_at`, origins, disputes, tax records, order numbers, payees, moves, customers, emails; stopped at half, run again; the one for sellers undone, then run a third time (bd20); written without touching `updatedAt`, or C51 would take every old order for new (bd23) | Q1 0 rows · Q2 0 · Q9 0 · Q10 0 · Q11 0 · Q12 0 · M3 0 · M8 0 · M11 0 · M12 0 · sums equal the source; nothing already set is changed; a dispute over a cart makes a row for each order (be03) | unit, dev | 0 to 4 |
| DA-06 | **Rehearsal of the move to a database of its own** (31-data 5.7; M93, in place of M67), on scratch databases with rows of every kind; then nothing of it stays. Built when `levuche-app` passes 2 GB. Switches off, copy, compare, change `sellingDb()`, on. A payment and a webhook in the middle; the sites deploy fails; the copy is stopped half way; one old row differs in one column only; then the way back | nothing is written to two places; `same` for every table of `SELLING_TABLES` by **whole rows**, and one changed column is found (counts and keys would pass); the copy refuses to start while Q12 isn't 0; the missed event is found again; back: every stop still stops, or `BUYER_EMAILS` stays off. The schema made from the live one has every trigger (M67, db06, db09, in02, in09) | unit, dev | at 2 GB |
| DA-07 | The database's own guards | deleting, or purging, a site with `first_order_at`; changing it; updating consents, origins, events; deleting a stop or an event about an order: each is refused with its sentence. Other events may go after 400 days | unit | 0, 1 |
| DA-08 | Two writers on each conditional write of 31-data and 30-api (states, counters, claims) | one row, one winner, one email; the loser is told | unit os | all |
| DA-09 | Each write of a several-step action made to fail in turn: close, delete, handover, request, erasure, refund, payout | the job ends it the same way; at no stop is something for sale, paid twice, or told twice | unit os | all |

| Id | After the first review round | Passes when | Kind | Phase |
|---|---|---|---|---|
| DA-18 | `buyer.erased` by the webhook, by `GET SRV/erasures`, by both at once; the delete of files fails, and once after the rows were emptied; the archive's copy is locked; the list `erasure/…` is there already and can't be written again | one row `evt_erased_<run>_<part>`, **each part an event of its own** with its own id (bd19); 500, no row, then done; the nightly job takes the copy once the lock is over; it goes on with that list, whose file ids it still needs, and writes no second one. **In Release 1:** the webhook, the list, a part sent again by hand, an erasure from before the tick worked by `erase-again`; `fileIds` is `[]` (C34, M66, db01, in19) | worker | 1 |
| DA-19 | Stop, a new yes, stop again, through **every** door: SB-15, SB-35, the seller, a complaint; two stops in the wrong order of time | the newest date stands; no email after the last stop (C40, SB-15, db02) | unit | 1, 2 |
| DA-20 | Two sellers on one site, each with service orders, answers, tips, yeses, stops, emails, events; every list of the selling tables | each reads their own; a test reads the stores' SQL and fails on a list that filters by `site_id` alone; every new row about a sale has a `seller_id` (M83, C44, db03) | unit | 1 |
| DA-21 | Every collection and table that can hold an email, a name, a street or typed words, listed by a script from the models and `sqlite_master` | each has a line in 31-data 8.1 or 8.4 that says how it is emptied; a new field without one fails (M82, db05) | unit os, unit | 1 |
| DA-22 | A stop link in a news email from before 0097 | stops the news; the old table, which stays as it is, takes it by the newest date, and the send asks both (SB-15, C40, db07) | worker | 1 |
| DA-23 | `explain` of every new query of 31-data 4.6 to 4.14 on a real MongoDB with 100,000 rows | an index is used; no full read. Run again when a query changes (C8, C2, db08) | dev, unit os | 1, 3 |
| DA-24 | The duties of the hourly pass (`ORDER_DUTIES`): 200,000 orders without any; 1,200 orders stuck at Stripe and one late parcel; a row that throws; another app without the settings | each kind is found by its own index, `explain` in the test; **the late parcel is worked in the same run**, all due rows page by page; the one that throws is passed over and logged; nothing is read for the other app; `place`, `receipt` and `refund` only for orders and refunds after their release; a day later M12 is 0. No worked-out field stands on an order, and a test fails when one is added (C30, C13, C7, C5, db22, bd03, bd17) | unit os | 1 |
| DA-25 | Twenty rows are deleted by mistake and noticed two days later | brought back from the nightly file through an empty database, by key, without touching the live one's other rows. Nobody tries Time Travel for it: it can't copy the past elsewhere (in01) | dev | 1 |
| DA-26 | The order of the steps: a script reads the ticked webhooks, the switches and the applied migrations of dev and production | no new event name is ticked, and To do, closing and `job_state` aren't used, before 0097 and 0099 are applied there; no switch for something that isn't released (C46, C47, M93, in17) | dev | 0, 1 |
| DA-27 | In the rehearsal of DA-06, the last step: the old selling tables are dropped 29 days after the move; after 30, with a row nobody copied; with last night's backup red | refused each time; it goes when `--compare --old-in-new` says `same` that very day, and the names go into `GONE_TABLES` in the same pull request (in18) | unit | at 2 GB |
| DA-28 | 0097 in production: the code first, the files second, a day later | Q7 the same before and after, `PRAGMA foreign_key_check` empty, Q12 0 the next day; a test buy on dev writes its row with its seller; putting the code back alone still works, since the tables take what older code writes (M93, C44) | dev | 0 |
| DA-29 | A refund heard by the webhook and one found by C51, before and after 0097 | `amount` holds the order's refunded total of that moment; a row from before counts only when its state is `full`; no refund is worked twice and none is missed (C51, C46, bd07) | unit | 1 |
| DA-30 | `rekeyBuyer` for one order and for a whole person | one order: both buyers counted anew, nobody merged; a person: one row stays and names the other (C13, C20, bd15) | unit os | 3 |

### 5.2 Restore rehearsal, once per phase on dev

| Id | Step | Passes when |
|---|---|---|
| DA-10 | Restore `levuche-app-dev` to an hour ago by 31-data 7.2, **after the keys are split there** (the middle runs scripts with `BUILDBASE_SCRIPTS_TOKEN`, sf07), with one order, one yes to news, one stop, one paid job with answers and a delivered file, one erasure and one closing already told, all made inside that hour | all ten steps done from the text alone by someone who didn't write it; `WRITES_PAUSED` first, and **selling is still off after step 4** although the restored row says on; the newest migration is applied again; Q1 to Q6 and Q9 to Q12 right, `buyer_emails` and answers as they were just before, not as an hour ago; `again_until` empties itself when the hour is worked; the yes, the stop, the answers and the file's id are back; the hour's events are **worked** again, not only answered; the erased buyer is still erased; nobody gets B-50 a second time; one old receipt opens with its policies; minutes written into 40-infra 12.6 (C51, in10, db16, in01, sf07) |
| DA-31 | **Release 1, the short form of DA-10** (OW1-8, rc05). The same restore on dev, before the pause of all writes (P0-09), the hourly job (P1-69) and the split keys exist: by the last lines of 31-data 7.2. One order, one yes to news, one stop, one tip with words and one erasure made inside the hour; and last night's backup file loaded into an empty scratch database | writes stop by `SELLING` off, `BUYER_EMAILS` off and the kill switch, and nobody publishes meanwhile; still off after step 4; the newest migration is applied again; the hour's rows are back from `now.sql`; the fill of first orders runs with today's key; the erased buyer's tip words are gone again, **though the row `evt_erased_…` came back from `now.sql`**; Q1 to Q6, Q10 and Q12 right; the scratch database has the row counts of `latest.json`; one old receipt opens; the minutes stand in 40-infra 12.6. What creators changed on their pages between steps 2 and 4 is lost here: said in the runbook |
| DA-11 | Restore BuildBase's newest dump under a new name on a copy, with one order and one payout batch missing | the order is made again with its **same id** and its receipt link opens; the batch isn't sent again; a free order of that hour can't be made again, and its link says so. Owner decides when; before 1,000 paid orders at the latest |

### 5.3 Erasure leaves nothing

**DA-12.** In Release 1 this is run with the kinds of row that exist by then, at BuildBase (P1-44) and with us (P1-45); each later package adds its own (rc04). One buyer with `oneOfEach`, a request with files, messages, a return with tracking, a coupon held and used, a waiting email correction, a review, a yes to news, a fan's row with a waiting PayPal address, a second email (phase 4), an export, a membership, a report with their email. Every text they give holds one of four marks: the address `erase-me-7f3@example.com`, name `Zebrafinch Quillon`, street `17 Umbrella Mews`, words `violet-otter-91`. After day 7:

*BuildBase, test database (unit os, and once on dev by the audit script):*

```js
// Every collection, every field, as text. Expect an empty list.
const marks = /erase-me-7f3|Zebrafinch|Umbrella Mews|violet-otter-91/i;
const left = [];
for (const { name } of db.getCollectionInfos({ type: 'collection' })) {
  db.getCollection(name).find().forEach((row) => {
    if (marks.test(EJSON.stringify(row))) left.push(`${name}:${row._id}`);
  });
}
left;
// The orders themselves are still there, and dead. Expect the number made.
db.marketplace_orders.countDocuments({ _id: { $in: ORDERS },
  buyerErasedAt: { $type: 'date' }, 'buyer.email': null, 'buyer.name': null });
// Nothing still opens a file, charges, or waits. Expect 0, 0, 0.
db.marketplace_grants.countDocuments({ 'source.orderId': { $in: ORDER_IDS }, status: 'active' });
db.marketplace_subscriptions.countDocuments({ 'buyer.id': USER, status: { $in: ['active', 'trialing', 'past_due'] } });
db.marketplace_payees.countDocuments({ userId: USER, $or: [{ paypalEmail: { $ne: null } }, { pending: { $ne: null } }] });
```

**Two places outside the orders** (M82, db05) are in the same search: the record of every email sent (address, name, subject, text, 730 days) and the stored bodies of webhooks (30 days). Both must be empty of the marks, the first only after A-10 went. An order's `sellerAtSale` stays: it is the seller's.
Encrypted fields (31-data R19) hide from that search: the test also reads them through the model and looks there. An order with an open dispute keeps its contact until it closes: a second buyer proves that, then the same search after the close.

*Levuche, the selling tables in `levuche-app` (worker), after `buyer.erased` was taken twice:*

```sql
-- ?1 = JSON list of the order ids, ?2 = the seller. Expect 0 in every column.
SELECT
 (SELECT COUNT(*) FROM tip_messages WHERE order_id IN (SELECT value FROM json_each(?1))) AS tips,
 (SELECT COUNT(*) FROM order_answers WHERE order_id IN (SELECT value FROM json_each(?1))) AS answers,
 (SELECT COUNT(*) FROM buyer_email_recipients WHERE order_id IN (SELECT value FROM json_each(?1))) AS recipients,
 (SELECT COUNT(*) FROM service_orders WHERE order_id IN (SELECT value FROM json_each(?1))
   AND COALESCE(start_note, delivery_note, decline_note, delivery_link, file_id) IS NOT NULL) AS notes;
-- What must stay: proof of the sale, and the stop. Expect the number made.
SELECT COUNT(*) FROM order_origins WHERE order_id IN (SELECT value FROM json_each(?1));
SELECT COUNT(*) FROM buyer_consents WHERE order_id IN (SELECT value FROM json_each(?1));
SELECT COUNT(*) FROM seller_email_stops WHERE seller_id = ?2;
```

Beside it: every text column of the database is searched for the four marks (the test reads the column names from `sqlite_master`, so a new column is searched by itself); `service-files/<id>` is gone from `levuche-files` at once and from the archive after its lock, by the nightly job; `erasure/<yyyy>/<mm>/<run>-<part>.json` is there and holds ids alone; no log line holds a mark; the receipt link opens the bare order; a restore of yesterday's copy followed by `erase-again.mjs` gives the same zeros. Until phase 3 drops the column, `service_orders.order_token` must be empty too for an erased buyer (Ids: C34, C21, FL-19, M82).

| Id | Beside the full deletion | Passes when | Kind |
|---|---|---|---|
| DA-13 | `scrub-erased-leftovers`, for one organization, for buyers erased before Release 1; without `--tenant` | M4 is 0, second run changes nothing, another organization is untouched; refused | unit os |
| DA-14 | Keep days (31-data 8.1), each data kind aged one day short and one day past | kept; gone, or blanked; the job logs a count, never a word | unit, unit os |
| DA-15 | The buyer's copy | every order, invoice, message, request and earning of theirs; nobody else's; no product file | unit os |
| DA-16 | `rekeyBuyer`, each of its nine steps made to fail, two at once | run again, all rows are theirs; a once-only code stays used; a guest of the same address at another org is untouched | unit os |
| DA-17 | The contract of other apps | answers, events and emails of an app with every setting off are the same as recorded before (`scripts/sdk-contract`, openapi-breaking) | unit os |

---

## 6. Design and accessibility

### 6.1 What is drawn, how often

One helper, `eachLook()`, one list, `app/e2e/selling-screens.ts`, read by layout, axe and picture tests. A screen of 10 or 11 that isn't in it fails a test that compares the list with the ids of 00-master section 8.

| Id | Screens | Widths, light | Dark | Looks | Languages | States | Phase |
|---|---|---|---|---|---|---|---|
| DE-01 | SB-01 each type, SB-02, SB-03, SB-04 | 320, 390, 768, 1024, 1280, 1440 | 390, 1280 | creator light, dark, auto; no look | en, hi (long words), ar (right to left) | open, errors, sold out, busy | 0, 1 |
| DE-02 | SB-05 each row of its state table and each type | same | same | same, and `levuche.page` with no site | en, hi, ar | all | 1 |
| DE-03 | SB-05a, b, c | same | same | light, dark | en, ar | each kind, 5 files, 40 messages | 3 |
| DE-04 | SB-06 to SB-10, SB-13 | same | same | light, dark, auto | en, hi, ar | none, one, 21 rows | 1 |
| DE-05 | SB-11, SB-12 | same | same | `LEVUCHE_PAGE_THEME` only | en | each reason, each status | 1 |
| DE-06 | SB-14, SB-15, SB-20 | same | same | Levuche; the creator's for SB-20 | en | done, wrong, closed, new terms | 1 |
| DE-07 | SB-31 to SB-40 | same | same | Match device, Light, Dark | en | none, 1, 45 rows, two currencies, part failed, off | 2, 4 |
| DE-08 | SS-01 to SS-15, SS-20 to SS-25 | same | same | Match device, Light, Dark | en | loading, none, one, 25 and more, error of all and of a part, no access, stopped, closing, closed | 1 |
| DE-09 | SS-16 to SS-19, SS-26 to SS-29 | same | same | same | en | same | 2 to 4 |
| DE-10 | SB-50, SB-51, SB-52 | same | same | creator light, dark, auto | en, hi, ar | each state | 5 |
| DE-11 | Emails, all of 50 section 3 | 320, 600 | dark mail apps | Levuche shell | en | each variant, each optional field missing | with the phase |

`stress` (app/e2e/layout.ts) is on for every word from a seller, buyer or BuildBase. The other four languages of ui (de, es, fr, pt) join a screen's row on the day its words are translated (50 section 8.2).

### 6.2 Checks

| Id | Check | How | Kind |
|---|---|---|---|
| DE-20 | axe, WCAG 2.2 AA, no serious or critical, both themes | `expectNoA11yViolations` (app/e2e/a11y.ts) in every spec that opens a screen of the list | e2e |
| DE-21 | Keyboard only: buy, claim, ask for a refund, answer one, refund, close, change the PayPal address, sign out | Tab, Enter, Space, Escape; focus always seen; closing gives it back; after an error it is on the list of errors | e2e |
| DE-22 | Reading order and names: one `h1`, headings in order, a button's name starts with its words, status in words, a refund read as minus | the accessibility tree is read by a test for SB-01, SB-05, SB-31, SS-08, SS-09, SS-17, SS-21 | e2e |
| DE-23 | A real screen reader: NVDA with Firefox, VoiceOver on an iPhone, TalkBack; also a Hindi and an Arabic order page | one person, SB-01 to SB-05, SB-30 to SB-34, SS-09; notes in the pull request | hand, once a phase |
| DE-24 | 200% text, 400% zoom at 1280, Windows high contrast, reduced motion | nothing lost, no sideways scroll, no movement | e2e, hand |
| DE-25 | Scripts off on every buyer page and the buyer site; with `/buyer.js` blocked; a file input, a date, a menu | the whole task is done; no control that does nothing | e2e |
| DE-26 | Real phones: Safari on an iPhone, Chrome on a cheap Android, Instagram's own browser | buy with a wallet, download, add to calendar, code typed after leaving for the mail app, long number copied | hand |
| DE-27 | Pictures before and after, 390 and 1440, light and dark | in each pull request; a person looks | hand |
| DE-28 | Print: order page, packing slip, invoice, ticket | one page, no buttons, code readable | hand |
| DE-29 | Words: 50's tests of section 7.4 (banned words, empty fields, every id, every code, same keys, said too soon, the law's line, names in buttons, flows quote us) and the lint rules of 20 section 11, 16 to 18 too | green, errors not warnings; the script over 12 and this file finds no quoted words that 50 doesn't have (M70, ub26, ml11) | unit |
| DE-30 | One drawing for one thing | a unit test reads the imports of the screens' files: To do, open things, steps, deadlines, money lines, timeline, person, request, messages, purchase rows and earnings come from the part 20 names, each part is defined in one file, and a screen's own folder has no second one (C41, SS-01, SB-31, fe06, fe10, fe11) | unit |
| DE-31 | Columns beside two menus | `layout.spec.ts` at 1024 and 1280 on SS-03, SS-09, SS-16, SS-20: the main column is at least 280 px, two columns only from 672 px of **content**, buttons of a request wrap (fe07) | e2e |
| DE-32 | Rows that must be read whole | `ListRow` with `wrap`, chip, quote and the open row's bar at 390 in both themes: To do's second line is never cut (SS-01, SS-16, fe08) | e2e, e2e ui |
| DE-33 | A name of 60 and of 100 letters without a space, the seller's, the buyer's, the product's | on SB-05, SB-05b, SB-09, SB-31, SB-32, SB-33, SB-37, SS-16, SS-17: no sideways scroll at 320 and 390; a chip cuts it at 24, a button shows it whole and wraps (fe09) | e2e |
| DE-34 | One order of parts, on a phone and a computer; Instagram's own browser | SB-01 and SB-02 keep the same order at 390 and 1280, nothing is stuck to the bottom over a field; after paying the bar of `SB-05/In an app's own browser` stands (SB-01, SB-02, SB-05, FL-02, ub27) | e2e, hand |
| DE-35 | Screens and words agree | a script reads 10, 11 and 50 before each phase: every control of a screen has words, every row of words has a control, the menu, SS-02's steps and the filters are 11's (M87, ub29, us26, SB-05a, SB-32, SS-02, SS-08) | unit |

---
## 7. Load and failure

### 7.1 Numbers to reach

Asked for launch at ten times today's guess; the owner may change them. Measured on dev's twin of production, never on production. **Set here**: no other file gives them.

| Id | What | Number | How |
|---|---|---|---|
| LO-01 | `/buy` drawn; `/order` drawn; `/purchases` drawn | 95 of 100 under 1.0 s, 1.5 s, 1.5 s at the server; half under 0.5 s | a small Node script, `app/scripts/load-selling.mjs` (new), 20 a second for 5 minutes against dev |
| LO-02 | Press on Buy to Stripe's address | 95 of 100 under 3 s; never over 8 s without an answer | same, Stripe test mode, 5 a second |
| LO-03 | One product goes live to a big audience | 600 buys started in a minute at **one** seller whose room was raised for the launch (C38 `checkout-room`), one key: no 429 on our key, no oversold unit, no double order. The same without the room: from the 301st in the hour each buyer passes one check and pays, everybody else's shop sells on | limits on; last 100 units; count orders, stock, Stripe sessions |
| LO-04 | Orders list, one of 10,000 sellers' orders of a seller with 50,000; Buyers; search | 95 of 100 under 1 s; the query uses the index of 31-data 4.6 (`explain` in the test) | seeded database |
| LO-05 | CSV of 50,000 rows | first byte under 3 s, memory flat, `X-Export-Capped` when cut | same |
| LO-06 | Hourly pass with 10,000 sellers, 500 closing, 5,000 live requests | under 20 minutes, no step over 5, all touched once | os load test beside ST/load/ |
| LO-07 | C51 after an hour with 5,000 changed orders (50 pages) | inside the Worker's time; what is over goes on from its place in the next run; nothing twice; the place never goes back, though each run reads ten minutes again (C51, be28, bd23) | worker with a fake BuildBase |
| LO-08 | 5,000 webhooks in a minute for one endpoint (BuildBase passes on 240) | the rest is found by C51 within 2 hours | dev, once |
| LO-09 | Purchases of a buyer with 2,000 orders; first join of 300 guest orders | under 2 s; under 5 s, once | seeded database |
| LO-10 | One creator page while selling is busy | no slower than today (app/sites/speed.mjs before and after) | same script |
| LO-11 | SB-05 through `SRV/guest/orders/…` (C37), 50 people at once at one seller | as LO-01; not one 429 for them while one address asks 200 times a minute | same script, limits on (M71, se02) |
| LO-12 | Ten forms of 25 MB at one instance | memory of the Worker stays flat, pages of creators answer as before | T3-39's script with the memory read (se17) |

### 7.2 One part down

Each row of FL-29's table is one test with the stand-in's `/e2e/down`, for `refuse`, `slow` (9 s) and `hang`; then once on dev for the first five.

| Id | Down | Must be true | Ids | Kind |
|---|---|---|---|---|
| LO-20 | BuildBase refuses | creator pages up; `/buy`, `/order`, `/account`, buyer site and Selling each say their own words; the form is kept; no list is empty; no page says paid or not paid | FL-29, SB-12, SB-39 | e2e, worker |
| LO-21 | BuildBase slow, then answers after we gave up | the same press again gives the same checkout; a refund shows "Checking", its button is gone, one refund | C49, C7 | worker, unit os |
| LO-22 | Stripe refuses checkout, refund, its frames | "Nothing was charged"; "Nothing changed"; "Answer in Stripe" and the day stay | FL-29, SS-20 | e2e |
| LO-23 | Stripe's event: 1 h late, lost, twice, five at once, out of order, after a refund | one order, one receipt, right state; a late "paid" never undoes a refund | FL-02, C46 | e2e os |
| LO-24 | BuildBase's worker is stopped for 6 hours, then started | receipts once, late; reminders older than 48 h aren't sent as new; day 3 and 6 merge; nothing about a settled thing | FL-29, C10, C6 | e2e os |
| LO-25 | `levuche-app` D1 fails, the selling tables with it (one database until 3 GB) | pages from the last copy; `/buy` says `SB-01/BuildBase or Stripe down`; `levuche.page/order` draws without the site's look, download works | FL-29, C42 | worker |
| LO-26 | The selling tables alone refuse a write (a planted fault in `sellingDb()`) | a download is bought, its origin comes later; a service isn't sold and keeps its form; order page without the answers | C44, C51 | worker |
| LO-27 | R2 fails | delivered work and policies say so; bought files open; uploads refused with the text kept | C42, C45 | worker |
| LO-28 | Mail provider refuses for an hour; for good for one address | taken again 5 times, then L-07 once; the page after paying is enough; codes over 10 minutes old aren't sent | C6, C27 | e2e os |
| LO-29 | The day's emails at 59, 60, 79, 80, 100% | news stops at 60; useful notices wait at 80, L-02 once; receipts, refunds, disputes, codes go on; next morning one sum | C6, C27 | unit os, dev |
| LO-30 | PayPal down for a day, answer lost after sending | nothing sent twice; paid the next day; staff told after 3 | FL-15 | e2e os |
| LO-31 | The kill switch | new orders stop on every site within a minute; order pages, refunds, sign-in, requests go on | SB-01, FL-18 | dev |
| LO-32 | Buyer Worker or its binding gone | receipts, `/order`, `/account` work; the list draws without pictures | C40, SB-39 | worker, dev |
| LO-33 | A deploy in the middle: sites new, app old, and the other way; BuildBase new, SDK old | a sale, a refund and a close go through in each | DA-02, C2 | dev |
| LO-34 | A seal key, an org key or the webhook secret is changed while people use it | signed out at worst, with the way back; both keys accepted during the change; no sale lost | C41, C46 | dev |
| LO-35 | `WRITES_PAUSED` forgotten for three hours | `jobsFresh` false within 2 hours and the alert of the uptime check; nothing lost: sales paid meanwhile are found by C51 | FL-29, C51, in10 | dev |
| LO-36 | A release that stops between app and sites | the deploy is red by T0-28's check; the runbook's way (run again, or put the app back) brings both to one build within 15 minutes; an old deploy run again changes nothing by itself | in11, FL-29 | dev |
| LO-37 | Turnstile doesn't load, or Cloudflare doesn't answer the check | the page still sells to who waits: `SB-01/Many checkouts at this seller or from here` with its line to wait; nobody under their limits ever sees it | C38, SB-01 | worker |
| LO-38 | A release of the website breaks its pages; the page cache is wrong; the Worker doesn't start | the door answers all the same in the first two, because it stands before them; the third turns the deploy red by its own check and Better Stack's within minutes, and the way back is a new release **with** the door, never a version from before it (40-infra 12.4) | C63, M91, RI-36 | dev |
| LO-39 | The scripts' key, the sites key or the app key has ended | that Worker or workflow alone fails and says so; buying goes on with the buy key; `/_health` says which is missing | C26, FL-29, sf07 | dev |

---

## 8. Live checks, and go or no-go

### 8.1 After every release

"Dev" after each merge to dev, "Prod" after each release to main. Rows marked D run by themselves in `e2e/deployed/` and again each night; they read, never press Buy.

| Id | Check | Where | Who |
|---|---|---|---|
| LV-01 | `levuche.page/_health` ready, kill switch on, buy key, database, archive, `jobsFresh`, not paused, **one `build` on app and sites**; `buyer.levuche.com/_health` ok; `/api/health`; `https://levuche.com/order?order=check&token=check` answers 302 to the order page and nothing else (the deploy's own check, C63). `jobsFresh`, not paused and one `build` from P0-10 on; before it the builds are compared by hand | D, both | CI |
| LV-02 | The dev key works and ends no sooner than 60 days from now | dev, weekly | A |
| LV-03 | A live creator page draws, its buy page shows a price and the button, axe clean | D, both | CI |
| LV-04 | One old receipt link (43 characters) and one new (46) open, by `levuche.page/order` **and** through `levuche.com/order`, both on levuche.page in the end, also for a site with its own domain; each file of a kept test order downloads | D on dev; Prod with the owner's own order | CI, **O** |
| LV-05 | An unknown order, a closed test site (from phase 1), `/order` for it, a policy as sold | D, dev | CI |
| LV-06 | Signed in as an editor kept for this: orders, CSV and stats are 403 | dev each release; Prod after I0-30 and after any change of roles | A, **O** |
| LV-07 | Buyer site: front, no blocked-script report, `/buyer.js` and the manifest with their types, `/purchases` leads to sign-in, only a creator's cookie means signed out, `noindex` | D, both, from phase 2 | CI |
| LV-08 | A buy in test mode through to the receipt; refund it; both emails arrive | dev, each release that touches selling | A |
| LV-09 | No new Issue in 30 minutes; 429s, "busy" and errors as the day before | both | A |
| LV-10 | The owner opens his order, his Selling overview and one refund screen, on his phone | Prod, each release that touches selling | **O** |

### 8.2 Once per phase, on dev, then on production

| Id | Phase | Check | Who |
|---|---|---|---|
| LV-11 | Release 1; the ring's steps with the ring | A test alert reaches the inbox; twice for the same error; an old receipt after each step of the key ring; a receipt of each kind through the door in production, and no `token=` in its logs; 0097 there by DA-28; T0-06 to T0-08 tried as editor, admin, seller | **O** for alert and settings, A for the rest |
| LV-12 | 1 | Pay on dev by card, by Link, by Apple Pay and Google Pay on real phones; look at country and tax on each | A, **O** for the wallets |
| LV-13 | 1 | A test dispute answered in Stripe's list inside Levuche by the owner and by an admin, one won, one lost, one only a question that is refunded; `dashboardUrl` opened by the owner. Only then `DISPUTES_LIST` | **O** signs in, A watches |
| LV-14 | 1 | Close a site with `oneOfEach` on dev, go on to the end with aged rows, undo another | A; **O** runs the ageing script |
| LV-15 | 1, first Release 1's six | Every email of the phase to Gmail, Outlook, Apple Mail, phone and computer, dark | A sends, **O** looks |
| LV-16 | 1 | An hour without webhooks (endpoint off), then on, once the hourly job is there (P1-69) | **O** switches, A checks |
| LV-17 | Release 1 | **One real order in production** (M95, ty04), refunded in full, every email read. Again with Release 1 (OW1-4): then S-01, B-01, B-02, all by the door; S-07 comes with P1-50. | **O** |
| LV-18 | 1 | One real order of each type opened by O10: a call, a service, a shipped thing | **O** |
| LV-19 | 1 | `CLOSING` in production: a spare site that sold is closed, its order opened, undone | **O** |
| LV-20 | at 3 GB | The move of the selling tables in production by 31-data 5.7, all steps, after DA-06 twice; both builds equal; `same` for every table; LV-01 and LV-03 after it. **Not in any phase** (M93): I1-10 and I1-16 are gone | **O**, A reads |
| LV-25 | 0 | One key and one secret changed on dev by 40-infra 9.3 and 9.4 while a pull request's preview is the newest version: error 10215 is met, and the written way round it works; the same for a variable set in the dashboard, `WRITES_PAUSED` first: is it on dev's own build, not on the preview's? (in07, sf17) | A, **O** |
| LV-26 | 0, 1 | A rollback is walked through on dev across a changed secret, across 0097 (allowed: old code writes to the new tables) and across the door (never): the runbook says stop, revert and deploy instead; done that way in under 15 minutes (in09) | A |
| LV-27 | each | An agent who didn't write 40-infra does its A steps of the phase from the tables alone: every step names its tool, what it needs and where the result goes; every question it had to ask is a fault of the table (in21) | A |
| LV-28 | 1, 2 | **The written answers are there** in the private place before the switch each belongs to, and every line of the terms has its text and its page | **O**, **L** |
| LV-29 | Release 1 | Store sign-in on in production (I1-07a), long before `CLOSING`: the owner finds an order with a lost receipt (M59) | **O** |
| LV-30 | each | Before a phase starts, and before Release 1: 10.8 run on 70-work as it is that day: every contract, decision and risk has a package, `sellerAtSale` (C54) is in the first slice, every test a package names exists ; the go list, the rows with R1 and the *Tests* of Release 1's packages are one set; each row of 70-work 1.4 names every package its switch leans on (ty01, bl04, bl05) | A |
| LV-34 | Release 1, then yearly | Both names: end dates, renewal by itself, lock, two people, read at the registrar and noted (M100) | **O** |
| LV-35 | 1 | The second host for order pages is tried on dev by the runbook (T1-149, X-43) | A, **O** |
| LV-21 | 2 | Two shops' orders, two programs, one PayPal address, phone and computer, dark; "Not you?"; the code box after a trip to the mail app | A, **O** on his phone |
| LV-22 | 2 | A sandbox payout reads Paid; dev's waits put back the same day | **O** |
| LV-23 | 2 | Production: somebody on neither team (M19) buys on two sites, signs in, opens both, signs out; a creator's session on the buyer site; delete a spare account and look with DA-12's queries on dev | **O**, A |
| LV-24 | 2 | The first live payout: money in PayPal, one real fan, reads Paid and arrives | **O** |
| LV-31 | 3 | Days 3, 6 and 7 on dev with aged rows | **O** runs, A reads |
| LV-32 | 3 | A real refund asked, answered and paid on the owner's own site; a week of only that site; then all | **O** |
| LV-33 | 3 | A link replaced, an email corrected, by two people with two inboxes | A, **O** |
| LV-41 | 4 | A handover between two people with two Stripe test accounts; one tap into a store, also one with a domain of its own (it opens on levuche.page), scripts on and off | A, **O** |
| LV-51 | 5 | A renewal and a refused card on Stripe's clock on dev; 20 tickets scanned at a table with two phones, one offline; a lesson on an iPhone | A, **O** |
| LV-61 | 6 | One test buy per region on dev; the adviser reads the invoice, the credit note and the total | **O**, L |

### 8.3 Go or no-go

The owner decides from this list; one "no" is a no-go. Each line names the tests that answer it.

| Before | Go only when |
|---|---|
| **Every phase** | all rows of the phase PASS, none left untried without his yes · every earlier phase still green · settings and switches of 40-infra 1.8 written down with who turns them on · undo tried on dev (DA-03) · restore rehearsed (DA-10; before Release 1 its short form, DA-31) · words match (DE-29, 50 section 9) · other apps on BuildBase unchanged (DA-17) · no open BLOCKER · releases on a day when the owner is there |
| **0 done**, when its last package is | T0-01, T0-03 to T0-08, T0-14, T0-26, T0-28, T0-32 to T0-39, LV-11, LV-34 in production. **No new creator is invited to sell before** T0-06 to T0-08, T0-26 and T0-34 are |
| **Release 1** | the list in 2.7, which is 70-work 1A.5: every line yes, on dev and, where it can be tried there, live. Then the first creators are invited |
| **At 3 GB, the move** | DA-06 on scratch databases, twice, DA-27, DA-10 · LV-20 on a quiet day, nothing else goes out with it |
| **1, screens on** | I1-17's order: each switch alone, after its check · `recordTax` the same day as the release · UN-01 answered · LV-17 done |
| **1, `CLOSING` on** | `BUYER_ACCOUNTS` on in production (T1-113, LV-29) · T1-37 to T1-49, T1-84, T1-87 to T1-92, T1-110 to T1-112, T1-129, T1-137, T1-143, T1-145 to T1-147, LV-14, LV-19. The site's Delete then offers Close; until then T1-136 holds |
| **1, new types on (O10)** | LV-28 · terms live for 30 days, T1-63 to T1-67, LV-18 · goods: T1-94, T1-95, T1-125, T1-130, T1-140, T1-141, T1-148 · services last: T1-115, T1-138 |
| **2, buyer site open** | O1 · T2-01 and T2-02 on dev **and** again in production before the first link to it · LV-21, LV-23 · links in receipts last |
| **2, fans paid live** | LV-28 · T0-07, T2-11 to T2-15, T2-27 to T2-29, T2-33, T2-37, T2-39, T2-40, T1-145 · hold 72 hours, 30 days, least $25, confirm on, read in the console that day · LV-22, LV-24 |
| **3** | O2 on the windows and words · T3-01 to T3-05, T3-10, T3-16 to T3-18, T3-24, T3-25, T3-30, T3-31, T3-39, T3-41 to T3-44, X-37 · `rekeyBuyer` caught up, M8 is 0 · one week on the owner's site |
| **4** | M9 and M10 are 0 · T4-05, T4-06, T4-08 · UN-14. T4-10 alone, whenever the first creator moves country (M92) |
| **5** | each type alone: T5-01 to T5-03 for memberships, T5-05, T5-06 for tickets, T5-08 for courses · terms 30 days |
| **6** | the adviser's written answer (O3) · T6-01 to T6-04 · one region a release, a week apart |
| **Stop and go back** | any of these after a release: a buyer who paid sees nothing · an order opens for the wrong person · a refund or payout twice · an editor sees sales · receipts not sent for 30 minutes · checkouts refused over 2 in 100 · an order link or a session at a host that isn't ours · the door doesn't answer for 5 minutes · an order moved to another address against its owner. The switch first, then the rollback (40-infra 12.4), then the cause |

---

## 9. What only trying can show

Claims the spec leans on that nobody has seen work. Each is tried on dev as early as the "When" says, before what depends on it is built further.

| Id | Claim, and where | Try it | When | If it isn't so |
|---|---|---|---|---|
| UN-01 | Stripe always gives a billing country, also for Link and wallets (31-data 9.3 row 4) | pay four ways, no address asked | before C5 | ask for the billing address on limited items only, or take the card's country with `source: 'card'` |
| UN-02 | Stripe's dispute list works inside our dashboard for an owner **and** an admin (M10) | LV-13 | 1 | the link alone stays; admins copy the facts and send them to the owner; SS-20's words change |
| UN-03 | `dashboardUrl` opens that very dispute for whoever is signed in (C3) | same | 1 | link to Stripe's list of disputes |
| UN-04 | Stripe tells us when the seller answered (`submission_count`, C3) | same | 1 | S-21 may go to someone who answered: ask Stripe before each S-21 |
| UN-05 | Stripe sends `account.external_account.*` for these accounts (S-37, C6) | change a test seller's bank account | 1 | the hourly pass compares the last four |
| UN-06 | Two disputes on one order reach us as two (C3) | `pm_card_createMultipleDisputes`, and two parts | 1 | read Stripe's list for the charge at each event |
| UN-07 | The five keys with their grants can do all we need, and no refund; `marketplace_staff`, `marketplace_order_links` and `marketplace_session_ends`, names without a collection, can be given to one role alone (40-infra 6.3, C39, C37, C58) | section 3.4 on dev, T1-133, a week of logs | 0, 1 | add what a 403 names; refunds never; staff pages stay off |
| UN-08 | The receipt's bounce comes back from the mail provider for that very message (C13) | send to a dead address | 1 | "Receipt sent" only, no "didn't arrive" |
| UN-09 | Hosted sign-in shows "Continue as {email}?" before going on, and "Use another email" (FL-05); a signed-in creator now goes **straight through** (40-infra 3.4; first step of I2-02) | two people, one browser | before 2 | BuildBase needs that page, or `prompt`, first: without it a shared computer opens someone else's purchases. Blocks phase 2 |
| UN-10 | Coming back from the mail app shows the code box, not the email box (FL-05) | iPhone and Android | before 2 | same page keeps its place in the address |
| UN-11 | Joining in the app (SB-20) needs no second sign-in on the buyer site | join, press "See your earnings" | 2 | one more code; say so before |
| UN-12 | A page's `Refresh` header to the store's levuche.page address isn't stopped by our CSP or by a browser (M49) | Chrome, Safari, Firefox, Instagram's browser | before 4 | the link alone, one more press |
| UN-13 | Entry points of one Worker can be called from another, in tests and live, by name (C40) | first day of the buyer Worker | 2 | a signed call to an unlisted address on the sites Worker |
| UN-14 | One person can have a second Stripe account for a second seller, and a new owner gets a new one for the same site (C18) | two test sellers with one email | before 4 | staff help, no handover of selling sites |
| UN-15 | A session made for an agent a creator approved reaches `/api/v1/public` with the mark `agentClient`, after a refresh and an exchange too (C59) | PT-33 with a real connection through `/mcp` | 1 | end those sessions, and refuse agents by client at the gate |
| UN-16 | The key ring's 46 characters pass every reader, mail apps' link wrapping too (C12) | T0-04, a click in Gmail, Outlook | 0 | stay on `old` until fixed; nothing is lost |
| UN-17 | Today's saved secret equals the one in use (M55) | 40-infra 9.5 step 1, then T0-03 with the real server's log line | 0, first | the old secret stays as it is |
| UN-18 | Today's behavior is as read (31-data 9.3) | rows 1 to 6 there | before 1 | the fix is smaller; its test stays |
| UN-19 | Money that nobody claims at PayPal comes back after 30 days | sandbox UNCLAIMED, canceled | 2 | earned money is kept and shown |
| UN-20 | Cloudflare's limiters hold about what they say (counted by place, not exactly) | 40 presses from one place | 1 | BuildBase's own limits are the hard ones; lower ours |
| UN-21 | A purge that asks BuildBase first never waits for ever (C43) | T0-02 for 30 days in a test | 0 | a line in the weekly list |
| UN-22 | Apple Pay, Google Pay and Link show on Stripe's page for sellers' own accounts | LV-12 | 1 | card only; no words change |
| UN-23 | People understand `SS-21/What happens`, "Get help with this order", "Write to Levuche", "Your purchases", and what silence means in B-08 | five people who don't know Levuche, one task each, on a phone | before 1 and 3 go live | words change in 50, nothing else |
| UN-24 | The email day is big enough on a normal day (40-infra 6.1, 10.5) | count a week after sellers' notices are on | 1 | raise the plan before news is on |
| UN-25 | After a close Stripe's account stays open, and a refund 200 days after the sale still works (C2); and what Stripe answers for a refund on a seller it rejected or who disconnected | an old test charge, a test seller disconnected on purpose | 1 | the seller pays another way and says so (C53) from that day on, on the sale itself |
| UN-26 | One restore can be done in under an hour from the text alone | DA-10 | each phase | the runbook is changed, then done again |
| UN-27 | The dashboard's cookie goes to our own names only (40-infra 2.7) | our own browser's requests | 0, first | the name is moved |
| UN-28 | BuildBase believes a visitor's address only with the key (C37) | its log for two dev order pages from two networks | 0 | fewer moves; the limits per order stay |
| UN-29 | A refund whose id was refused once can be tried again under the attempt ids of refund-attempts.ts for closes, requests, late parcels and missed calls (1.5, C10) | T1-83, T1-84, T3-03 against Stripe's test mode | 1 | the pass makes the next id itself |
| UN-30 | Ending Stripe's page and a payment in the same second leaves exactly one truth (`letGoOfStaleCheckout`) | T1-39 fifty times | 1 | the event of a late payment makes the order real again |
| UN-31 | Turnstile works in its own frame on `/buy` in Instagram's browser and Safari, with our CSP, and on `<handle>.levuche.page/buy/<block>/check` after a press on a creator's own domain | T0-32 by hand on three phones | 0 | wait 60 seconds is the only way over a limit |
| UN-32 | The mail provider says `bounced` soon enough for a buyer who is still on the page (C13) | an address that doesn't exist, five providers | 1 | the 24-hour line alone helps them |
| UN-33 | wrangler bundles `buyer.js.txt` and the manifest as text (40-infra 3.1) | T2-26, first day of the buyer Worker | 2 | the two files as strings in a TypeScript file |
| UN-34 | Cloudflare mails again for an error whose issue is still open (40-infra 10.2) | T0-12 | 0 | issues are resolved by hand every week, and a monitor counts lines |
| UN-35 | The calls SB-05 makes for one page (order, booking, files) fit into the new buckets in a busy minute, and don't wait for each other (C26, C37) | LO-11 | 1 | more room by plan, or one call that answers all three |
| UN-36 | One application fee of a cart's charge can be given back in parts, for two orders, without Stripe refusing the second (C3) | T1-85 | 1 | one return for both, once the last row is closed |
| UN-37 | A database export works with a token that may only read D1 (40-infra 8.2) | the backup workflow by hand with the new token | 0 | that one token gets write, in the environment `backup` alone |
| UN-38 | An item right for R2 works by the S3 way in for every script, and not for a bucket's settings (40-infra 5.1) | T0-38 | 0 | scripts run from the owner's terminal until it does |
| UN-39 | `levuche.page` can go on the Public Suffix List without breaking certificates, `__Host-` cookies or creators' own domains (40-infra 2.8 row 5) | a test zone first | after Release 1 | it stays off the list; the door is the answer |
| UN-40 | Better Stack's free plan has a check for an expected status, so the door is seen to its end (40-infra 10.3) | set it up | 0 | a check for a word in the page |
| UN-41 | A domain that Google marks opens a red page for the address after the door too, or only for levuche.page; ours on levuche.com stays clean when creators' pages don't (M91) | can't be tried; read what others saw, watch Search Console | always | `ORDER_HOST` on a name that isn't below levuche.com |
| UN-42 | A second Stripe account for the same person in another country can be opened while the first winds down (C18, ty03) | two test sellers of one owner on dev | before T4-10 | staff help by hand, a new site |

Some answers don't come by trying but by asking. A test holds today's answer; when it changes, the setting and the test change together, and until then the switch stays off in production (LV-28).

---
## 10. Coverage tables

Made by a script from the rows above (sections 2 to 9): from the Ids column where a table has one, else from the row's text. So a table can't say more than a row does. At most eight tests are named for each. **No line is empty**, and 10.8 proves it.

### 10.1 Flows

| Flow | Tests | | Flow | Tests |
|---|---|---|---|---|
| FL-01 | T1-50, T1-51, T1-106, T1-128 | | FL-16 | T2-10, T2-11, T2-12, T2-15, T2-27, T2-32, T2-33, T2-34 and 2 more |
| FL-02 | T0-42, T1-01, T1-03, T1-10, T1-20, T1-27, T1-57, T1-60 and 3 more | | FL-17 | T0-01, T0-13, T1-38, T1-39, T1-40, T1-41, T1-42, T1-43 and 18 more |
| FL-03 | T1-08, T1-16, X-31 | | FL-18 | T1-47, T1-48, T1-52, T1-53, T1-72, T1-87, T1-110, T1-122 and 5 more |
| FL-04 | T0-03, T0-34, T1-13, T1-14, T1-44, T1-103, T1-113, T1-144 and 3 more | | FL-19 | T1-73, T2-17, T2-18, T2-19, T2-35, T2-36, T2-39, T2-40 and 1 more |
| FL-05 | T2-01, T2-03, T2-04, T2-05, X-24, UN-09, UN-10 | | FL-20 | T0-03, T1-28, T1-99, T1-102, T1-114, T2-30, T2-39, T3-17 and 6 more |
| FL-06 | T1-147, T3-02, T3-03, T3-04, T3-05, T3-06, T3-08, T3-24 and 4 more | | FL-21 | T4-01, T4-02, T4-03, T4-09 |
| FL-07 | T1-140, T3-11, T3-27, T3-28, T3-35, T3-36, T3-41 | | FL-22 | T4-04, T4-05, T4-06, T4-08, T4-10 |
| FL-08 | T1-64, T1-65, T1-94, T1-95, T1-148, T3-12, T3-13, T3-38 | | FL-23 | T4-07 |
| FL-09 | T3-01, T3-09, T3-14, T3-29, T3-30, T3-33, T3-37, T3-41 | | FL-24 | T5-01, T5-02, T5-03, T5-04 |
| FL-10 | T1-21, T1-23, T1-24, T1-25, T1-26, T1-34, T1-83, T1-96 and 5 more | | FL-25 | T5-05, T5-06, T5-07 |
| FL-11 | T1-32, T1-33, T1-34, T1-35, T1-85, T1-126, T1-135, T1-151 and 1 more | | FL-26 | T5-08 |
| FL-12 | T1-63, T1-94, T1-95, T1-116, T1-125, T1-126, T1-137, T1-141 and 2 more | | FL-27 | T1-70, T1-121, T2-25, T2-29 |
| FL-13 | T1-07, T1-26, T1-64, T1-66, T1-97, T1-127, T3-29, T3-44 | | FL-28 | T1-16, T1-18, T1-19, T4-10, T5-04, T6-01 |
| FL-14 | T1-67, T1-115, T1-143, T3-25 | | FL-29 | T0-02, T0-12, T0-15, T0-22, T0-27, T0-30, T1-04, T1-49 and 16 more |
| FL-15 | T0-07, T1-145, T2-13, T2-14, T2-15, T2-16, T2-27, T2-28 and 2 more | | FL-30 | T0-13, T1-71, X-06 |

### 10.2 Contracts C1 to C63

C17 is one contract with C9.

| Contract | Tests | | Contract | Tests |
|---|---|---|---|---|
| C1 workspace or owner goes | T1-37, T1-47, T1-48, T1-87, T1-88, T1-110, T1-136, PT-35 | | C33 courses | T5-08 |
| C2 close, undo | T1-37, T1-38, T1-39, T1-40, T1-41, T1-46, T1-49, T1-84 and 19 more | | C34 buyer erased | T2-18, DA-18, DA-12 |
| C3 bank dispute | T0-08, T1-32, T1-33, T1-34, T1-35, T1-36, T1-85, T1-117 and 11 more | | C35 fan's choices | T1-150, T2-15, T2-16, T2-25, T2-29, X-11 |
| C4 own team | T1-20, X-05, X-09 | | C36 moved call | T1-64, T1-66, T1-97 |
| C5 country, tax | T1-18, T1-19, T1-140, T6-01, T6-03, T6-04, DA-24, UN-01 | | C37 guest calls, visitor’s address | T1-100, T1-133, T2-38, PT-60, X-41, LO-11, UN-07, UN-28 and 1 more |
| C6 emails to the seller | T1-21, T1-22, T1-35, T1-51, T1-80, T1-126, T1-135, T1-142 and 6 more | | C38 room for buyers | T0-29, T0-32, T0-37, T1-101, X-40, X-41, LO-03, LO-37 |
| C7 refund | T1-23, T1-24, T1-25, T1-26, T1-27, T1-80, T1-83, T1-84 and 10 more | | C39 staff grant | T1-98, T1-133, T3-09, PT-22, PT-59, PT-66, X-41, UN-07 |
| C8 lists, search | T1-55, T1-82, T1-118, T1-142, T2-03, T2-07, T2-36, T3-22 and 3 more | | C40 sites to buyer | T1-103, T1-110, T2-08, T2-20, T2-24, T4-07, X-25, DA-19 and 3 more |
| C9 buyer client | T2-01, T4-09, PT-42, PT-45 | | C41 buyer Worker | T0-16, T2-02, T2-03, T2-06, T2-09, T2-24, T2-26, T2-36 and 16 more |
| C10 requests | T1-140, T3-01, T3-02, T3-03, T3-04, T3-05, T3-06, T3-07 and 34 more | | C42 order page paths | T0-34, T1-44, T1-94, T1-102, T1-103, T1-104, T1-117, T1-149 and 15 more |
| C11 guest messages | T1-108, T3-13, T3-16, T3-39, X-04, X-10, X-14, X-16 and 3 more | | C43 closing | T0-01, T0-02, T0-42, T1-38, T1-40, T1-42, T1-43, T1-91 and 8 more |
| C12 order link | T0-03, T0-04, T0-05, T1-99, T3-17, T3-32, X-01, X-02 and 2 more | | C44 origin | T0-14, T0-36, T0-42, T1-57, T1-58, T1-86, DA-20, DA-28 and 1 more |
| C13 email fix, resend | T1-08, T1-28, T1-114, T3-18, T3-42, PT-60, X-01, X-05 and 7 more | | C45 text archive | T0-11, T0-14, T0-25, T1-12, T1-109, LO-27 |
| C14 payout address | T0-07, T2-11, T2-12, T2-13, T2-27, T2-33, T2-35, T2-37 and 5 more | | C46 events in | T0-14, T0-36, T1-59, T1-60, T1-91, T1-92, T4-08, X-29 and 6 more |
| C15 earnings | T1-139, T1-145, T2-10, T2-14, T2-29, T2-32 | | C47 To do | T1-54, T1-97, T1-122, T1-123, T1-126, T4-08, DA-26 |
| C16 second email | T4-01, T4-02, T4-03, T4-09, X-05, X-35 | | C48 staff pages | T1-53, T1-62, T1-98, T1-109, T1-146, T3-09, T4-10, PT-22 and 2 more |
| C17 session kept in | T2-01, T2-02 | | C49 buying twice | T1-03, T1-08, T1-86, X-08, X-41, LO-21 |
| C18 handover | T4-04, T4-05, T4-06, T4-08, T4-10, PT-36, X-13, X-44 and 2 more | | C50 still sellable | T1-29, T1-61, T1-75, T1-121 |
| C19 memberships end | T1-48, T1-73, T1-87, T2-17, T2-40, T5-04 | | C51 catch-up | T1-42, T1-58, T1-60, T1-70, T1-93, T1-110, T2-25, DA-05 and 6 more |
| C20 Buyers | T3-19, T3-40, T3-42, T4-08, T5-09, X-04, X-15, X-28 and 1 more | | C52 mend a parcel | T1-125, T1-137, T1-141, T3-37, PT-05 |
| C21 delete, copy | T2-17, T2-18, T2-19, T2-35, T2-39, T2-40, T5-09, X-04 and 1 more | | C53 a to-do that can’t be done | T1-124, T1-139, T1-147, T1-150, PT-23, UN-25 |
| C22 who sees sales | T0-06, T3-21 | | C54 who sold it | T1-105, LV-30 |
| C23 link for the server | T0-35, T1-30, T2-09, PT-51, X-34 | | C55 seller missed the call | T3-29, T3-44 |
| C24 sellers, settings | T0-41, T1-53, T1-107, T1-133, X-17 | | C56 tax details, fans’ money | T2-27, T2-28 |
| C25 metadata, changed | T1-31, T1-58, T1-93, X-41 | | C57 fans, new terms | T2-25, T2-29, PT-26 |
| C26 key limits | T0-09, T0-29, T1-133, X-33, X-40, LO-39, UN-35 | | C58 signed out at the stores too | T2-30, T2-39, T4-03, PT-65, X-13, X-22, UN-07 |
| C27 receipt, sender | T0-10, T1-11, T1-29, T1-63, T1-80, T1-102, T1-105, T1-106 and 9 more | | C59 an agent’s mark | T1-131, PT-33, UN-15 |
| C28 staff look | T1-62, T1-98, T3-09 | | C60 rest of a deposit | T1-115, T1-143, PT-25 |
| C29 block | T3-20 | | C61 large sellers of goods | T1-130 |
| C30 late | T1-94, T1-95, T1-148, T3-13, T3-31, PT-24, X-07, DA-24 | | C62 who is signed in | T2-31, X-39 |
| C31 tickets | T5-05, T5-06, T5-07 | | C63 the order door | T0-34, T0-35, T1-149, X-03, X-23, X-43, LO-38, LV-01 |
| C32 memberships | T1-90, T5-01, T5-02, T5-03 | |  |  |

### 10.3 Problems D1 to D44

| Id | Tests | | Id | Tests | | Id | Tests |
|---|---|---|---|---|---|---|---|
| D1 | T0-01, T1-44 | | D16 | T1-12 | | D31 | T1-54, T1-69 |
| D2 | T3-02 | | D17 | T1-74 | | D32 | T1-50 |
| D3 | T1-45 | | D18 | T1-74 | | D33 | T1-74 |
| D4 | T1-52 | | D19 | T1-06 | | D34 | T1-76 |
| D5 | T1-36 | | D20 | T1-01 | | D35 | T1-02 |
| D6 | T1-21, T1-54 | | D21 | T1-61 | | D36 | T1-75 |
| D7 | T1-81, T2-23 | | D22 | T1-04 | | D37 | T1-55 |
| D8 | T1-50, T1-120 | | D23 | T1-78 | | D38 | T1-56 |
| D9 | T1-04, T1-05 | | D24 | T1-10 | | D39 | T2-16 |
| D10 | T1-08 | | D25 | T1-10 | | D40 | T1-29 |
| D11 | T1-09 | | D26 | T1-11 | | D41 | T2-23 |
| D12 | T1-68 | | D27 | T1-13 | | D42 | T1-77 |
| D13 | T1-68 | | D28 | T1-15 | | D43 | T1-09 |
| D14 | T1-68, T2-13 | | D29 | T1-68 | | D44 | T1-74 |
| D15 | T1-74 | | D30 | T1-68 | |  |  |

### 10.4 Design fixes F1 to F33

| Id | Tests | | Id | Tests | | Id | Tests |
|---|---|---|---|---|---|---|---|
| F1 | T0-17 | | F12 | T0-18 | | F23 | T1-77 |
| F2 | T0-19 | | F13 | T1-68 | | F24 | T0-19 |
| F3 | T0-19 | | F14 | T1-68 | | F25 | T1-56 |
| F4 | T0-19 | | F15 | T0-20 | | F26 | T1-77 |
| F5 | T0-18 | | F16 | T0-20 | | F27 | T0-18 |
| F6 | T0-18, T0-24 | | F17 | T1-56 | | F28 | T1-76 |
| F7 | T1-80 | | F18 | T1-77 | | F29 | T0-19 |
| F8 | T1-69 | | F19 | T1-78 | | F30 | T0-20 |
| F9 | T0-18, T1-15 | | F20 | T1-76 | | F31 | T0-21 |
| F10 | T0-18, T1-15 | | F21 | T1-79, T2-21 | | F32 | T1-69 |
| F11 | T0-18 | | F22 | T0-17 | | F33 | T1-77 |

### 10.5 Screens

Each also stands in the list of 6.1. The three that aren't drawn by us (Stripe's page, the hosted sign-in, Stripe's parts) are in LV-12, LV-13, UN-02 and UN-09.

| Screen | Tests | | Screen | Tests | | Screen | Tests |
|---|---|---|---|---|---|---|---|
| SB-01 | T0-17, T0-32, T0-37, T1-01, T1-02 and 14 more | | SB-32 | T2-08, T4-07, DE-33, DE-35 | | SS-10 | T1-56, T1-67, T1-115 |
| SB-02 | T1-07, T1-101, DE-01, DE-34 | | SB-33 | T1-145, T2-10, T2-23, T2-29, T2-32 and 2 more | | SS-11 | T1-64, T1-74, T1-97, T1-127, T3-29 |
| SB-03 | T1-08, T1-16, DE-01 | | SB-34 | T2-11, T2-12, T2-13, T2-27, T2-33 and 4 more | | SS-12 | T1-17, T1-76 |
| SB-04 | T1-08, T1-134, DE-01 | | SB-35 | T2-05, T2-19, T2-20, T2-21, T2-30 and 2 more | | SS-13 | T0-07, T1-69, T2-16 |
| SB-05 | T0-04, T0-17, T1-09, T1-10, T1-11 and 31 more | | SB-36 | T2-17, T2-18, T2-35, T2-36, T2-39 and 1 more | | SS-14 | T0-08, T1-41, T1-52, T1-69 |
| SB-05a | T3-01, T3-02, T3-07, T3-28, T3-34 and 3 more | | SB-37 | T3-22, T3-35, DE-33 | | SS-15 | T1-29, T1-76, T1-105, T1-106, T1-107 and 2 more |
| SB-05b | T3-02, T3-11, T3-12, T3-23, T3-26 and 4 more | | SB-38 | T2-04, T2-05, T2-30 | | SS-16 | T3-16, T3-21, T3-22, DE-09, DE-31 and 2 more |
| SB-05c | T3-16 | | SB-39 | T2-06, T2-22, LO-20, LO-32 | | SS-17 | T3-02, T3-03, T3-06, T3-11, T3-24 and 8 more |
| SB-06 | T1-44, T1-64, T1-65, DE-04 | | SB-40 | T4-01, T4-03, T4-09, DE-07 | | SS-18 | T3-19, T3-40, T3-42 |
| SB-07 | T1-44, T1-65 | | SB-50 | T5-05, T5-07, DE-10 | | SS-19 | T3-19, T3-20, T3-42, DE-09 |
| SB-08 | T1-13, T1-14, T1-103, T1-113, T1-134 and 2 more | | SB-51 | T1-90, T5-01, T5-02, DE-10 | | SS-20 | T1-35, T1-36, T1-117, T1-119, DE-08 and 3 more |
| SB-09 | T1-15, T1-81, T1-103, T1-113, T1-119 and 1 more | | SB-52 | T5-08, DE-10 | | SS-21 | T1-37, T1-38, T1-84, T1-89, T1-129 and 4 more |
| SB-10 | T1-68, DE-04 | | SS-01 | T1-36, T1-54, T1-61, T1-81, T1-97 and 11 more | | SS-22 | T1-37, T1-40, T1-46, T1-146, T4-10 |
| SB-11 | T1-44, T1-45, T1-72, T1-111, T1-113 and 2 more | | SS-02 | T1-50, T1-51, T1-105, T1-106, T1-107 and 4 more | | SS-23 | T1-21, T1-22 |
| SB-12 | T0-27, T0-32, T1-04, T1-05, DE-05 and 1 more | | SS-03 | T1-54, T1-76, DE-31 | | SS-24 | T1-70, T1-74, T1-136 |
| SB-13 | T0-11, T1-12, T1-109, DE-04 | | SS-04 | T1-50, T1-71, T1-74, T1-75, T1-120 | | SS-25 | T1-48, T1-87, T1-136, DE-08 |
| SB-14 | T1-45, T1-132, DE-06 | | SS-05 | T1-50, T1-120, T1-128 | | SS-26 | T4-04, T4-06, T4-08, DE-09 |
| SB-15 | T1-17, DA-19, DA-22, DE-06 | | SS-06 | T1-76 | | SS-27 | T3-21 |
| SB-20 | T1-68, T2-23, T2-29, DE-06, UN-11 | | SS-07 | T0-24, T1-46, T1-50, T1-70, T1-71 and 4 more | | SS-28 | T2-23 |
| SB-30 | T1-81, T2-02, T2-03, T2-04, T2-26 and 2 more | | SS-08 | T0-06, T1-37, T1-52, T1-55, T1-118 and 4 more | | SS-29 | T1-27, T1-53, T1-62, T1-98, T1-99 and 7 more |
| SB-31 | T2-03, T2-07, T2-08, T3-35, DE-07 and 3 more | | SS-09 | T1-24, T1-25, T1-28, T1-56, T1-63 and 23 more | |  |  |

### 10.6 Decisions after the reviews, M57 to M100

| Decision | Tests | | Decision | Tests |
|---|---|---|---|---|
| M57 late parcels | T1-94, T1-95, T1-148 | | M79 new Seller terms | T1-70, T1-121 |
| M58 rest of a deposit | T1-115 | | M80 fans agree once | T2-25, T2-29 |
| M59 store sign-in first | T1-113, LV-29 | | M81 sellers’ policy texts | T1-109 |
| M60 correcting an email | T3-18, X-37 | | M82 erasure of mails | DA-21, DA-12 |
| M61 free downloads | T1-16 | | M83 by seller, never by site | T0-42, T4-08, PT-36, DA-20 |
| M62 claiming twice | T1-08 | | M84 contrast is advice | T0-24 |
| M63 stop selling, keep pages | T1-129 | | M85 no product picture | T2-07 |
| M64 what a link shows | T1-102, X-01 | | M86 lists | T1-118 |
| M65 no key to own domains | T0-37, T1-01, T1-103, T4-07, X-03 | | M87 menu order | DE-35 |
| M66 work first, row last | T1-59, DA-18 | | M88 private notes | T0-31, X-36 |
| M67 the move, now a rehearsal | DA-06 | | M89 leaving with earnings | T2-35 |
| M68 dispute and order, inquiry | T1-34, T1-85, T3-10 | | M90 stock after a refund | T1-116 |
| M69 one call for a yes | T3-03, T3-24 | | M91 the order door | T0-34, T0-35, T1-149, T2-09, X-03, X-43, LO-38, UN-41 |
| M70 refunded when settled | T1-23, DE-29 | | M92 one seller at a time | T4-10, PT-22, X-44 |
| M71 visitor’s address | T1-100, LO-11 | | M93 one database for now | T0-14, T0-36, DA-06, DA-26, DA-28, LV-20 |
| M72 caps that stop nobody else | T0-32, T2-38, X-40 | | M94 Release 1 first | T1-135, T1-136, T1-151 |
| M73 dashboard’s cookie | T0-26, T0-33, T2-31, X-22, X-39 | | M95 one real sale first | LV-17 |
| M74 staff grant | T1-98 | | M96 built when asked for | T1-81 |
| M75 agents marked | T1-131, PT-33 | | M97 ids without a shape | T0-14 |
| M76 who sold it | T1-105 | | M98 72 hours from the ask | T3-18 |
| M77 fans’ details | T2-27 | | M99 fans of an ended program | T1-145 |
| M78 fans’ money apart | T2-28 | | M100 care of the names | T0-39, LV-34 |

### 10.7 Findings of the three reviews: every BLOCKER and MAJOR

A row named here turns red if that hole comes back. Where the fix was a sentence in a document or an answer of the lawyer, the row is a check before release (DE-29, DE-35, LV-25 to LV-30).

**First round**, 28 blockers (**bold**) and 167 majors. MINOR ones are covered by the contracts' own Tests lines, and by a row where one fitted.

| Review | Finding: tests |
|---|---|
| `be` backend, 32 | **01**: T1-83, T3-03 · **02**: T1-84 · **03**: T1-85, DA-05 · **04**: T1-86 · **05**: T1-59 · 06: T1-23 · 07: T3-25 · 08: T1-64 · 09: T1-40 · 10: T3-40 · 11: T0-10 · 12: T1-48 · 13: T1-87 · 14: T1-88 · 15: T1-89 · 16: T1-49 · 17: T1-39 · 18: T1-90 · 19: T1-91 · 20: T1-92 · 21: T3-11 · 22: T3-26 · 23: T3-27 · 24: T3-11 · 25: T3-28 · 26: T3-09 · 27: T3-24 · 28: T1-93, LO-07 · 29: T1-98 · 30: T1-94 · 31: T1-96 · 32: T1-97 |
| `db` database, 25 | **01**: T1-59, DA-18 · **02**: T2-20, DA-19 · **03**: T4-08, DA-20 · **04**: T0-11, T1-109 · **05**: DA-21, DA-12 · **06**: DA-06 · 07: DA-22 · 08: DA-23 · 09: DA-06 · 10: T1-93 · 11: T1-92 · 12: T1-110 · 13: T1-111 · 14: T1-49 · 15: X-35 · 16: DA-10 · 17: T2-20 · 18: T1-18, T1-105 · 19: T1-117 · 20: T1-55 · 21: T1-58 · 22: DA-24 · 23: T4-08 · 24: T1-118 · 25: T0-01, T1-112 |
| `fe` frontend, 14 | 01: T1-104 · 02: T2-26 · 03: T0-23 · 04: T0-24 · 05: T1-119 · 06: DE-30 · 07: DE-31 · 08: DE-32 · 09: DE-33 · 10: DE-30 · 11: T1-119, DE-30 · 12: T1-120 · 13: T0-23 · 14: T2-07 |
| `in` infra, 21 | **01**: DA-25, DA-10 · **02**: DA-06 · **03**: X-36 · 04: T1-59 · 05: T0-11, T1-109 · 06: T0-25 · 07: LV-25 · 08: T0-05 · 09: DA-06, LV-26 · 10: T0-27, DA-10, LO-35 · 11: T0-28, LO-36 · 12: T0-12 · 13: T0-22 · 14: T0-22, T0-31, X-36 · 15: T1-133 · 16: T0-29 · 17: DA-26 · 18: DA-27 · 19: DA-18 · 20: T0-30 · 21: LV-27 |
| `se` security, 18 | **01**: T3-18, X-37 · **02**: T1-100, T2-38, LO-11 · **03**: T0-26, T0-33, T2-31 and 1 more · **04**: T0-32, X-40 · 05: T1-102 · 06: T1-103 · 07: T3-31 · 08: T2-30, T3-32 · 09: T1-131, PT-33 · 10: T1-98 · 11: T2-11, T2-37, X-12 · 12: T2-19 · 13: T2-01, T4-09, PT-45 · 14: T1-101, X-40 · 15: T1-106, X-38 · 16: T1-107, T1-108, X-38 · 17: T3-39, LO-12 · 18: T1-99 |
| `ml` money-law, 27 | **01**: LV-28 · **02**: T1-95 · **03**: T2-27 · **04**: T1-115 · 05: LV-28 · 06: LV-28 · 07: T1-70 · 08: T3-01 · 09: T3-01 · 10: T3-28 · 11: T3-34, DE-29 · 12: T1-115 · 13: T1-90 · 14: T1-65 · 15: T1-84, T1-89 · 16: T1-18 · 17: T1-116 · 18: T1-105 · 19: T1-33 · 20: T1-68, LV-28 · 21: T2-28 · 22: T2-27, LV-28 · 23: T1-07 · 24: T3-29 · 25: T1-34, T3-10 · 26: T1-130, LV-28 · 27: T5-01 |
| `ub` ux-buyer, 29 | **01**: T1-16 · **02**: T1-115 · **03**: T1-115 · **04**: T1-08 · 05: T1-113 · 06: T1-114 · 07: T1-114 · 08: T1-09 · 09: T3-33 · 10: T3-12 · 11: T3-29 · 12: T2-29 · 13: T2-29 · 14: T2-32 · 15: T2-10 · 16: T2-33 · 17: T2-34 · 18: T2-35 · 19: T2-36 · 20: T3-34 · 21: T3-23 · 22: T3-35 · 23: T3-36 · 24: T1-132 · 25: T1-132 · 26: DE-29 · 27: DE-34 · 28: T1-02 · 29: DE-35 |
| `us` ux-seller, 29 | **01**: T3-30 · **02**: T1-129 · 03: T1-98 · 04: T1-114 · 05: T1-35 · 06: T1-36 · 07: T1-34 · 08: T1-122 · 09: T1-121 · 10: T1-123 · 11: T1-51 · 12: T1-120 · 13: T1-125 · 14: T1-116 · 15: T1-126 · 16: T1-97 · 17: T1-127 · 18: T1-124 · 19: T3-22 · 20: T3-37 · 21: T3-38 · 22: T1-48, T1-89 · 23: T1-87 · 24: T1-129 · 25: T1-40 · 26: DE-35 · 27: T1-123 · 28: T1-128 · 29: T1-128 |

**Second round**, 3 blockers and 37 majors. `sf` 01 is that file's B-01.

| Review | Finding: tests |
|---|---|
| `bd` backend-data, 16 | **01**: T1-37, T1-142 · 02: T1-137 · 03: DA-24 · 04: T1-64 · 05: T1-110, PT-64 · 06: T1-100 · 07: T1-93, DA-29 · 08: T1-138, T3-25 · 09: T1-139 · 10: T1-116 · 11: T1-140 · 12: T3-41 · 13: T1-125, T1-141 · 14: PT-63, PT-66 · 15: T3-42, DA-30 · 16: T1-143 |
| `sf` infra-security-frontend, 9 | 01: T0-37 · 02: T0-32, X-40 · 03: T3-39, X-42 · 04: T2-38 · 05: T1-144, X-32 · 06: T2-39, T4-03, PT-65 · 07: PT-66, DA-10, LO-39 · 08: T0-38 · 09: T0-08, PT-27 |
| `um` r2-ux-money, 10 | **01**: T1-145 · 02: T3-18 · 03: T1-95 · 04: T1-143 · 05: T1-147 · 06: T3-43 · 07: T2-40 · 08: T1-146 · 09: T1-148, LV-28 · 10: T3-44 |
| `ty` ten-years, 5 | **01**: LV-30 · 02: T0-34, T0-35, T0-39 and 2 more · 03: T4-10, X-44, UN-42 · 04: LV-17 · 05: LV-28 |

Its MINOR ones with a row of their own: bd17 T1-23, DA-24 · bd18 T1-23 · bd19 DA-18 · bd20 DA-05 · bd21 T1-110 · bd22 T1-27 · bd23 T1-93, DA-05 and 1 more · bd24 T1-25 · bd25 T3-06 · bd26 T1-94 · bd27 T1-59 · bd29 T1-33 · sf10 T2-26 · sf11 T1-102 · sf12 T2-31 · sf13 T2-31 · sf15 T3-22 · sf17 LV-25 · sf18 T3-18 · sf19 T2-26 · ty06 T0-14 · um11 T3-22 · um12 T3-29 · um13 T1-106 · um14 T2-27 · um15 T1-138 · um18 T1-94 · um22 T1-147. The rest are words, names or steps in a document, held by DE-29, DE-35 and the contracts' own Tests lines.

**Third round**, 1 blocker and 9 majors. What r3-builder says about single packages is mended in 70-work, package by package.

| Review | Finding: tests |
|---|---|
| `rc` check, 5 | **01**: T0-35 · 02: T0-37 · 03: T1-151 · 04: DA-12 · 05: DA-31 |
| `bl` builder, 5 | 01: T0-34, T0-35 · 02: T0-33 · 03: T1-28 · 04: LV-30 · 05: LV-30 |

### 10.8 The proof

Run it in the folder of the build document after each change of 00, 30, 50, 60, 70 or of a review. It fails when a contract, flow, screen, problem, fix, decision M57 to M100, blocker or major has no test, when the go list of 2.7 isn't 70-work's 1A.5, or it, the rows with R1 and the *Tests* of Release 1's packages aren't one set, when an id is used twice, a row has a wrong number of cells, or words or keys aren't in 50. It also prints, for LV-30, the tests that 70 names and this file lost and the contracts and decisions no package names. A later review adds its file to `SHORT`, `AGAIN` or `THIRD`.

```python
"""Proves the tables of section 10. Run in the folder of the build document: python3 check.py"""
import re, glob, sys
D = lambda p: open(p, encoding='utf8').read()
T = D('spec/60-tests.md')
body = T.split('\n## 10. Coverage tables')[0]
ROW = re.compile(r'\| ((?:T[0-6]|PT|X|DA|DE|LO|LV|UN)-\d+) \|')
REF = r'\b(C\d+|FL-\d\d|S[BS]-\d\d[abc]?|M\d+|(?:be|db|fe|in|ml|se|ub|us|bd|sf|um|ty|rc|bl)\d\d)\b'
tests, refs, head, r1 = {}, {}, [], set()
for line in body.split('\n'):
    cells = [c.strip() for c in re.split(r'(?<!\\)\|', line.strip()[1:-1])]
    if line.startswith('| Id |'): head = [c.strip() for c in line.strip('|').split('|')]
    para = re.match(r'\*\*(DA-12)\.\*\*', line)
    m = ROW.match(line)
    if para: tid, found = para[1], set(re.findall(REF, T[T.index('**DA-12.**'):T.index('| DA-13 |')]))
    elif m:
        tid = m[1]
        assert tid not in tests or tid == 'DA-12', 'twice: ' + tid
        assert len(cells) == len(head), ('cells', tid, len(cells), len(head))
        cell = cells[head.index('Ids')] if 'Ids' in head else line   # an "Ids" column alone counts
        found = set(re.findall(REF, cell))
        if 'Ids' in head: found |= set(re.findall(r'\b([DF]\d{1,2})\b', cell))
        if 'Ids' in head and re.match(r'R1\b', cell): r1.add(tid)
    else: continue
    tests[tid] = line
    for r in found: refs.setdefault(r, []).append(tid)
want = {}
want['Flows'] = [f'FL-{n:02}' for n in range(1, 31)]
want['Contracts'] = [f'C{n}' for n in range(1, 64)]
want['Screens'] = sorted(set(re.findall(r'\bSB-\d\d[abc]?\b|\bSS-\d\d\b', D('spec/00-master.md').split('## 8. Ids')[1])))
want['Screens'] += [s for s in ('SB-51', 'SB-52', 'SB-07') if s not in want['Screens']]
want['Problems'] = [f'D{n}' for n in range(1, 45)]
want['Fixes'] = [f'F{n}' for n in range(1, 34)]
want['Decisions'] = [f'M{n}' for n in range(57, 101)]
SHORT = dict(backend='be', database='db', frontend='fe', infra='in', security='se')
SHORT.update({'money-law': 'ml', 'ux-buyer': 'ub', 'ux-seller': 'us'})
# the second round: file, how its ids begin, our short word
AGAIN = [('backend-data', 'backend-data', 'bd'), ('infra-security-frontend', 'B', 'sf'),
         ('ux-money', 'r2-ux-money', 'um'), ('ten-years', 'ty', 'ty')]
# the third
THIRD = [('check', 'r3', 'rc'), ('builder', 'builder', 'bl')]
sev = {}
def read(path, begins, short):
    for n, v in re.findall(r'^\| ' + begins + r'-(\d\d) \| \**(BLOCKER|MAJOR|MINOR)', D(path), re.M): sev[short + n] = v
for name, s in SHORT.items(): read(f'reviews/r1-{name}.md', name, s)
for name, begins, s in AGAIN: read(f'reviews/r2-{name}.md', begins, s)
for name, begins, s in THIRD: read(f'reviews/r3-{name}.md', begins, s)
want['Findings'] = [k for k, v in sev.items() if v != 'MINOR']
bad = 0
for kind, ids in want.items():
    none = [i for i in ids if i not in refs]
    bad += len(none); print(kind, len(ids), 'without a test:', none or 'none')
odd = [r for r in refs if re.match(r'[a-z]{2}\d\d', r) and r not in sev]
bad += len(odd); print('unknown findings named:', odd or 'none')
def golist(text, begins):  # the table under that heading
    part = text[text.index('\n| Go only when | Shown by |', text.index(begins)) + 1:]
    return part[:part.index('\n\n')]
W = D('spec/70-work.md')
gone = sorted(set(re.findall(r'\bT[0-6]-\d\d+\b', W)) - set(tests))
print('named in 70 and missing here:', gone or 'none')
print('no package in 70 names (LV-30):', [c for c in want['Contracts'] + want['Decisions'] if not re.search(r'\b' + c + r'\b', W)] or 'none')
go60, go70 = golist(T, '### 2.7 Release 1'), golist(W, '### 1A.5 Go or no-go')
if go60 != go70: bad += 1; print('the go lists of 60 and 70 differ')
GO = set(re.findall(r'\bT[0-6]-\d+\b', go60))
packs = [p for p in re.split(r'\n(?=\*\*P\d-\d+[ab]? · )', W.split('\n## 2. Packages')[1]) if '*Release 1:*' in p]
PACK = set()
for p in packs:  # "T1-23, 24, 25" names three rows
    for run in re.findall(r'\bT([0-6])-(\d+(?:, \d+)*)', (re.findall(r'\*Tests:\* (.*)', p) or [''])[0]):
        PACK |= {f'T{run[0]}-{n}' for n in run[1].split(', ')}
bad += len(r1 ^ GO) + len(r1 ^ PACK)
print('Release 1:', len(packs), 'packages,', len(r1), 'rows with R1; only in the go list or the rows:', sorted(r1 ^ GO) or 'none',
      '; only in the packages or the rows:', sorted(r1 ^ PACK) or 'none')
gone = sorted(set(re.findall(r'\b(?:PT|X|DA|DE|LO|LV|UN)-\d+\b', go60)) - set(tests))
bad += len(gone); print('named in the go list and missing here:', gone or 'none')
named = set(re.findall(r'\b(?:T[0-6]|PT|DA|DE|LO|LV|UN|X)-\d\d+\b', T)) - set(tests)
bad += len(named); print('named here and missing:', sorted(named) or 'none')
F = D('spec/50-messages.md'); plain = lambda s: re.sub(r'\s+', ' ', s.replace('’', "'").replace('**', '')).lower()
screens = {}
for part in re.split(r'\n### ', F.split('# 5. Every screen')[1])[1:]:
    for s in re.findall(r'S[BS]-\d\d[abc]?', part.split('\n')[0]): screens[s] = part
for s, r in re.findall(r'`(S[BS]-\d\d[abc]?)/([^`]+)`', T):
    first = [plain(l.split('|')[1]).strip(' `"') for l in screens.get(s, '').split('\n') if l.startswith('| ')]
    if not any(f.startswith(plain(r)) for f in first):
        bad += 1; print('no such row in 50:', s, r)
for k in set(re.findall(r'`(common\.\w+)`', T)):
    if f'`{k}`' not in F: bad += 1; print('no such key in 50:', k)
blank = lambda s: re.sub(r'\{[^}]*\}', '§', plain(s))
for q in re.findall(r'"([^"\n]{3,})"', re.sub(r'`{3}.*?`{3}|`[^`\n]*`', '', T.split('\n### 10.8')[0], flags=re.S)):
    if blank(q).rstrip('.,;:') not in blank(F): bad += 1; print('quoted and not in 50:', q)
count = {}
for i in tests: count[i.split('-')[0]] = count.get(i.split('-')[0], 0) + 1
print('tests:', count, sum(count.values())); print('RESULT', 'FAIL' if bad else 'PASS')
```

Result on Dec 25, 2026, 12:09 UTC, after the third round: PASS, with 43 packages and 52 rows in Release 1. Tried the other way round too, on a copy: T0-40 without its R1, one changed line in 70-work 1A.5, P1-01a naming another row, T1-151 taken out: FAIL each time, with the name. 70-work has a package for every contract and decision, C63 and M91 to M100 too.
