# 70 Work: every package, in order, and what each one closes

Everything in files 10 to 60, cut into 284 packages an agent can build one at a time. **43 of them are Release 1 and come first (section 1A); each of the others names the one thing it waits for** (M94). 00-master.md wins over this file, its 2.3 (M91 to M100) over everything; a contract, screen or word is only named here by its id and described in its own file. Brought up to the third review round on Dec 25, 2026. Numbers stay as they were; where only a part of a package is needed first it became two, `P1-09a` in Release 1 and `P1-09b` for what stays. P1-63 is gone, its script is part of P1-65. Live state of the tickets in section 5 read on GitHub the same day, 11:00 UTC. Nothing was created or changed there.

Contents: 1 How to use it · 1A Release 1 · 2 Packages · 3 Owner steps · 4 Map and lanes · 5 Existing tickets · 6 Trace · 7 Ticket plan

## 1. How to use it

### 1.1 Picking and finishing

1. Take the first package of **Release 1**, by the list in 1A.1, whose *After* list is done and which nobody has claimed. Claim it on its ticket. A package that says *Waits for* is not started, and has no ticket, before the owner says that this thing has happened; then its trigger's row in 1A.6 is the list to work from.
2. "Done" for a blocker means: Levuche packages are merged to `dev` and work there. BuildBase packages are **live** (the owner merged their slice) and, if they have a switch, on for Levuche dev (one whose *Switch* says that it waits for our side goes on with our side); for another BuildBase package it is enough that they are merged into the same parent branch. An owner step is done when its check in 40-infra 11 passed.
3. Read, in this order: 00-master, the package, each id it names in its own file, 20-design 12 and 31-data 10 (what a reviewer looks at), the repository's CLAUDE.md, then the code. Line numbers are from Dec 25: find the function, not the line.
4. **One package is one pull request in each repository it names**, for a person to read in one sitting: S up to 200 changed lines, M up to 500, L up to 800, tests and words not counted. Bigger: split it and write both halves on the ticket. An L that touches a busy file of section 4 is split first.
5. Write the tests first: the package's *Tests* (rows `T<phase>-nn` of 60-tests.md) and the contract's own "Tests" line in 30-api. The pull request lists the rows it turns green. A row that several packages name is finished by the last of them. The rows of 60-tests 3 to 7 (permissions, abuse, data, looks, load) belong to the package that builds the contract or screen they name; section 9's (what only trying can show) stand in 6 here. In Release 1 a row counts as far as the table in 60-tests 2.7 says; the rest waits for the last package that names it.
6. While a BuildBase part isn't live, build against the stand-in in `app/e2e/` and keep the pull request a draft.
7. Two files disagree, or the code isn't as written: 00-master wins. If that doesn't settle it, stop, write the question on the ticket, take another package. Never invent a word, a state or a field.
8. After the merge look at it on dev, on a phone and a computer, and write on the ticket what you saw. "Tests pass" isn't "done".

**Sizes and labels.** P0: money, data or safety, or everything waits for it. P1: the phase isn't done without it. P2: may follow within the phase. S, M, L as above; in saas-os/os the labels are `size:S` to `size:L`.

### 1.2 Repositories

| Repository | Branch, from | Into | Merge | Checks |
|---|---|---|---|---|
| Levuche/app (public) | `feature/`, `fix/`, `hotfix/`, `chore/`, `docs/`, `ci/` + short name, from `dev` | `dev` | squash, one approval, CI green. No admin override without the owner's yes for that pull request | `npm run check`, `npm test`, `npm run e2e:build && npm run e2e`; the roles table in the text is read by CI |
| Levuche/website and ui (both public), design | the same | `dev` | the same | theirs |
| Levuche/kit (colours of BuildBase's parts, the session cookie both sites use). It couldn't be read for this document: look at it first, and treat it as public | the same | `dev`, or its default branch | the same | its own; then app and website take the same tag |
| Levuche/ui, kit: release | version tag after `main` | | owner | then the version bump in app and website, same tag in both |
| saas-os/os (private) | short branch from the release's parent | `commerce/selling-release-1`, later `commerce/selling-<trigger>`, never `main` | squash into the parent | CI runs only when the parent goes to `main`, so run `npm run verify:fast` and the contract's tests by hand and paste the result |
| saas-os/sdk (private) | short branch from `main` | `main` | owner, then a version | after its BuildBase part is live |

### 1.3 What an agent never does

Merge to `main` anywhere, or push a BuildBase branch into `main` · change anything in production: a switch, a setting, a secret, a record, a DNS line, unless 40-infra 11 gives the step to an agent with the owner's yes · do a step marked O in section 3, or press Agree, Publish, Refund, Close or "Send to the bank" for a person · create a buyer client in production before `access` is live there · run a manual migration or a data script with `--write` in production · put a secret, an id, an email, a hole, an incident or an unpublished price in Levuche/app, website, ui or kit: they are public (M88) · loosen a test to make it green.

### 1.4 The order that can't break selling

1. BuildBase live with its setting off → SDK release → database change → Levuche code → setting on for dev → checked on dev → live code with the switch off → switch on, one at a time. BuildBase refuses fields it doesn't know, so a new field is **never** sent before the BuildBase part is live in that environment.
2. Every merge to BuildBase's `main` is a release for live sellers.
3. A database change only adds. What is dropped goes one release and 30 days later.
4. After every release to live: the live selling check (40-infra 11). It fails: roll back first, look for the cause after.

**The first days**, before anything else, by different agents and the owner. Where to press: 1A.4.

| Order | What | Who |
|---|---|---|
| 1 | The first real order (OW0-3). The owner's steps before the first package (I0-29, I0-32, I0-33, I0-40) | owner |
| 2 | The status page's new address and the check of our names (P0-01); the test alert (P0-02), released and pressed twice (I0-04) | agent, owner |
| 3 | Rules on who sees what: our side (P0-03), then BuildBase's slice 1 (P0-04, 05, 07, 19, P1-07a), turned on (I0-30) | agents, owner |
| 4 | The guard on the nightly clean-up, released alone (P0-06, I0-01) | agent, owner |
| 5 | The order door, live early (P0-41, I0-38) | agent, owner |
| 6 | The owner's steps I0-35, I0-39a and I0-39b, with P0-42 between them | owner, agent |

**BuildBase's slices.** Release 1 goes to its `main` three times:

| Slice | Holds |
|---|---|
| 1, who sees what | P0-04, 05, 07, 19, P1-07a |
| 2, facts and refusals | P0-17, P1-01a, 04, 09a, 12, 13, 24, 35a, 44 |
| 3, refunds and emails | P1-05, 19a, 25, 26, 27, 45, 47a |

The SDK goes out **once**, after slice 3 is live (OW1-9): the roles' copy of P0-04, the seller's details of P1-13, receipt and refund of P1-19a. P1-131 takes it into the app. Slices 2 and 3 may go live before our side and before the words are saved: everything in them that somebody could notice is off.

After Release 1 a slice is what one trigger takes along (1A.6), in the order of the numbers. In phase 4 the two that build a unique index (P4-03, 04) go alone.

**One database** (M93). The selling tables stay in `levuche-app`, in their new shape since P0-40, and are reached through `sellingDb()` alone. Nothing rests for it and no release has to wait. The move to a database of their own is one runbook, P1-65, for the day the size check says 3 GB; it is on nobody's list before.

**What must be live before a setting or switch goes on, live.** BuildBase refuses or answers differently from that moment, so our half stands first. Order and place: 40-infra 1.8 and 6.6.

| Goes on | First live |
|---|---|
| **In Release 1** | |
| `strictSellingRoles` · `payoutDetailsOwnerOnly`, `hideAffiliateDestination` | P0-03, 04 · P0-05, 20 |
| `terms.orderPageUrl` = `https://levuche.com/order` | P0-41 |
| `recordTax` · `sellerAtSale`, or no new creator can start | P1-12 · P1-13, 131, 82a |
| `windDown`. Until closing exists it refuses a delete and does nothing else | P0-23, P1-35a, 66 |
| `personOnlyMoney`, once our agents' old sign-ins are ended (OW1-3) | P1-24 |
| `revokeOnErasure` · the tick `buyer.erased` | P1-44 · P0-40, P1-45 |
| `buyerRefundEmails`, `restoreAccessOnFailedRefund`, `terms.supportEmail` | P1-26, 27, 59a |
| `sellerNotices` with `sellerNoticeSkipTypes: ["service"]`, `terms.sellerScreens` | P1-47a, 59a |
| `BUYER_ACCOUNTS` | P1-100 |
| **With their trigger** | |
| `checkoutLimits` · its `holds` | P0-13, 14 · P1-11, 111b |
| `ORDER_LINK_SIGN=ring` | P0-15, 16 I0-29 |
| `refuseTeamPurchases` · `reservedSellerNames` | P1-21, 111b · P1-08, 82b, 125 |
| `maskOrderLinks` · `replaceableOrderLinks` | P1-17, 101, 102 · P1-20, 107, 124 |
| `returnAppFeeOnLostDispute` | P1-30 |
| the other events of `sellerNotices`, each its own | P1-48, 49, 50, 51, 59b, 68, 88, 93 |
| `CLOSING`. The calls of P1-31 to 34 come live earlier behind `windDown`, which is on: only an owner's own sign-in reaches them, and no screen does | P1-31, 32, 33, 34, 35b, 36, 72, 84, 85, 115, 117, 118 |
| `endMembershipsWithBuyer` | P1-37 |
| `cancelAfterSellerMove` · `depositAfterDelivery` | P1-52, 58, 94, 110 · P1-42, 104 |
| `largeSellerCheck`, before `physical` | P1-43, 125, and for the type itself P1-38, 39, 78, 106 |
| `DISPUTES_LIST` with `disputesInApp` · `STAFF_ORDERS` | P1-30, 51, 86 · P1-23, 124, 125 and I1-11 |
| `fanNotices` · `sharedPayee`, `payeeDetails` | P2-11, 17 · P2-08, 09, 32 |
| `BUYER_SITE` on the buyer Worker, then on app and sites | P2-40, dev half · P2-36 |
| `requests` and `ORDER_REQUESTS` together · `guestMessages` | P3-11, 24, 31, 32, 35, 37 · P3-25 |
| `buyerEmailCorrection` · `customers` | P3-14, 26, 35 · P3-16, 33 |
| `multipleEmails` · `ownerChange` | P4-02, 10 · P4-06, 11, 12 |

**Closing comes last.** Store sign-in is live (I1-07a) before `CLOSING` is on (I1-17), or a buyer who lost the receipt has no way back (M59). Late parcels (P1-38, 39, 78, 106) are live before shipped products open in production (M57).

### 1.5 What a ticket says

Levuche/app, website, ui and kit are public, so are their tickets and pull requests. Work on BuildBase has its ticket there, and the phase's parent in Levuche/app links it by title. Some tickets hold only a title and what is better afterwards; their details are with the team.

## 1A. Release 1: downloads, tips and free things, for the first few creators

M94, M95. The first release is only what must be right first: nobody sees what they shouldn't, nothing is lost, the facts that can't be written down later are written down, and buyer and seller are safe. It is 43 packages: 16 small, 24 of a middle size, 3 large ones that are split into two or three pull requests. Calls, custom work, shipped products, memberships and closing stay switched off or hidden, as they are today. Nothing is dropped: every other package stands in section 2 with what it waits for.

**In order: 1 the owner's steps before (1A.4) · 2 the packages from the top (1A.1), several at once where the lanes allow (1A.3) · 3 dev · 4 live, one switch at a time · 5 a real sale · 6 go or no-go (1A.5) · 7 creators · 8 the next slice is chosen by what happens (1A.6).**

### 1A.1 The packages, in order

"Waits for" names packages and owner steps of this release only; a script checks it. No. 1 can start today after its step; the ones that say "nothing" can all run at once.

| No. | Package | In one plain line | Where | Waits for |
|---|---|---|---|---|
| 1 | P0-01 | The status page keeps an address of its own, and every night we check which names answer below levuche.com and how long both domains are paid | app+website | I0-32 I0-40 |
| 2 | P0-02 | A button proves that an error reaches your inbox | app | nothing |
| 3 | P0-03 | In Levuche only the owner and admins open sales and buyers | app | nothing |
| 4 | P0-06 | A deleted site that sold is never emptied by the nightly clean-up | app | nothing |
| 5 | P0-04 | The same rule in BuildBase itself, not only on our screens | os+sdk | nothing |
| 6 | P0-05 | Each person's payout details are shown only to who needs them | os | nothing |
| 7 | P0-07 | A script that signs people of one organization out once | os | nothing |
| 8 | P0-20 | Our screens say it in words when somebody may not see the bank or an address | app | nothing |
| 9 | P0-41 | Every receipt names levuche.com/order, a door we can point anywhere for ever | website | nothing |
| 10 | P0-42 | Each automatic job gets a Cloudflare key of its own, so a changed script can't reach the live data | app+website+ui | I0-39a |
| 11 | P0-19 | The Slack setting only says whether an address is saved | os | nothing |
| 12 | P1-07a | Our server may ask who sells on a site, and nothing more about them | os | nothing |
| 13 | P0-08 | Scripts that touch data run from one place, and only look unless told to write | app | P0-42 |
| 14 | P0-21 | Names like `buyer` can't be taken by a stranger | app | nothing |
| 15 | P1-100 | A buyer's order link and sign-in never go to a creator's own domain | app | nothing |
| 16 | P0-25 | The nightly backup turns red when it saved nothing | app | P0-42 |
| 17 | P0-23 | Each site remembers who sells on it, and the day of its first order | app | P0-06, 08, P1-07a |
| 18 | P0-24 | All code reads orders' rows through one function, so they can move house later | app | nothing |
| 19 | P0-40 | Those rows name their seller, not only their site | app | P0-23, 24, 25 |
| 20 | P0-26 | Every text somebody agrees to is saved, word for word | app | P0-08 I0-14 |
| 21 | P0-17 | Emails can leave a line out when there is nothing to say | os | nothing |
| 22 | P1-01a | Room in BuildBase for the new facts, switched off; when a file was taken is written from now on | os | nothing |
| 23 | P1-04 | A list of what happened to money and orders that nobody can change and that never ends | os | P1-01a |
| 24 | P1-12 | Every order keeps the buyer's country and who owes the tax | os | P0-07, P1-01a |
| 25 | P1-13 | Every order keeps who sold it, with the legal name of that day | os+sdk | P1-12 |
| 26 | P1-09a | Every order keeps which page and version sold it | os | P1-01a |
| 27 | P1-24 | Money, exports and the bank ask for a person, not an agent | os | P0-07, P1-01a |
| 28 | P1-35a | A site that sold can't be deleted, nor can its owner's account; it says why and to write to us | os+app | P0-23, P1-01a |
| 29 | P1-44 | A buyer who asks to be erased is gone everywhere at BuildBase | os | P0-07, P1-04 |
| 30 | P1-05 | A notice goes once, and a lost one goes again | os | P1-04 |
| 31 | P1-45 | Levuche hears of it and forgets that buyer too | os+app | P0-26, 40, P1-05, 44 |
| 32 | P1-25 | A refund can't be sent twice, and "refunded" is said when the money really went | os | P1-04 |
| 33 | P1-26 | A refund that fails is noticed, and the buyer keeps the files until it works | os | P1-25 |
| 34 | P1-59a | The words of six new emails | design | P0-17 |
| 35 | P1-27 | The buyer gets one email about a refund, and one when it fails | os | P1-05, 26, 59a |
| 36 | P1-47a | The seller gets an email for a sale, a refund that failed and a bank dispute with its last day | os | P0-17, P1-05, 26 |
| 37 | P1-19a | A seller can send the receipt again | os+sdk | P1-09a, 25 |
| 38 | P1-66 | Our side keeps page, version and agreed texts with each order | app | P0-40, P1-09a |
| 39 | P1-131 | The dashboard gets the new refund and "Send the receipt again" | app | P0-04, P1-13, 19a OW1-9 |
| 40 | P1-82a | Start selling asks for the legal name, and the order page shows who sold it | app | P1-131 |
| 41 | P1-111a | Pressing Buy twice makes one order; claiming a free thing twice makes one, too | app | P1-19a, 66 |
| 42 | P1-126a | Help and Privacy say what is true after all this | website+app | P1-27, 35a, 45, 47a, 82a |
| 43 | P1-128 | Someone walks the whole list, on dev and live | app | P0-01, 02, 03, 05, 19, 20, 21, 41, P1-24, 100, 111a, 126a |

By repository, a package in two counted at the first: os 21, app 19, design 1, website 2. In two or three repositories at once: P0-01, P0-04, P0-42, P1-13, P1-35a, P1-45, P1-19a, P1-126a.

### 1A.2 What was cut in two, and what stays

| In Release 1 | What it does now | Stays, and waits for |
|---|---|---|
| P1-01a | The fields and settings Release 1 needs, all switched off | P1-01b: The rest of the fields and settings of phase 1, switched off. First closing |
| P1-07a | The server can read who sells on a site | P1-07b: The server can pause and resume a seller, and read the fee rule. First closing |
| P1-09a | An order carries where it was bought, and gives its link to the server | P1-09b: The server can ask what changed on orders since a moment. 100 sellers or 1,000 orders of one |
| P1-19a | A receipt can be sent again to the same address, and the SDK knows it | P1-19b: A buyer can ask for the receipt by its link, and everyone sees whether it arrived. 100 sellers or 1,000 orders of one |
| P1-35a | A site or workspace that sold can't be deleted, and says why | P1-35b: Deleting a workspace that sold closes it instead. First closing |
| P1-47a | A seller hears of a sale, a refund that failed and a bank dispute, once each | P1-47b: Each person chooses their selling emails, and our own side asks who reads them. 100 sellers or 1,000 orders of one |
| P1-59a | The words of Release 1's six emails | P1-59b: The words of phase 1's other emails to sellers and to our team. 100 sellers or 1,000 orders of one |
| P1-82a | Who sells is asked once, before the first sale, and stands on the order | P1-82b: The address buyers write to is confirmed, and a corrected one shows on old orders. 100 sellers or 1,000 orders of one |
| P1-111a | One press on Buy makes one order, and a free thing is claimed once | P1-111b: At the till: held places, the team's own purchase, and a country for free things. 100 sellers or 1,000 orders of one |
| P1-126a | What Release 1 changed is true on levuche.com and in Help | P1-126b: Fees, Buying from a creator, Privacy and the help guides say what is true now. Shipped products going live |

**Blockers cut anew.** P1-66 waited for the second database: that is gone (M93), it waits for the new shape of the tables. P1-35a waited for closing: refusing needs none of it. P1-24 takes the routes of today, so P1-46 no longer waits in front. P1-100 waited for the whole new order page: skipping a creator's own domain is a rule of its own. P1-19a, 25 and 27 no longer wait for the masked order page. P1-126a waits for what changed, not for the screens of disputes and closing. Since round 3: the read of a seller (P1-07a) comes before the fill that asks it, P1-45 came in so that an erased buyer is forgotten on our side too, and P1-131 brings the new SDK into the app.

**Left out on purpose, and why that is safe**

| Left out | Until then |
|---|---|
| The ring of order link keys (P0-15, 16) | Today's keys stay as they are |
| The job that finds missed events (P1-69) | BuildBase keeps page and version on the order itself (P1-09a) and the list of erased orders for 400 days (P1-45), so ours can be written any day later. A delivery that failed is sent again by hand; the weekly ten minutes compare (OW1-6) |
| The pause of all writes (P0-09) | A restore stops selling by today's switches, and creators are told not to publish for that hour (OW1-8). What they save meanwhile would be lost |
| A key of its own for each Worker (I1-11, 40-infra 6.3) | One key with an admin's role stays in every Worker, the public sites' Worker too. So a fault there could reach more than it should. **The owner says yes to that knowingly**; it comes at once when a fault in a Worker is found |
| New terms | No terms page changes: each change asks every seller again. They all wait for the lawyer's one version (O2) |
| Copies of sellers' policies in the archive (P1-67) | The texts stay in our database; no site that sold is emptied (P0-06, P1-35a) |
| Dispute screens, closing screens, staff pages | S-20 gives the day and leads into Stripe; a delete is refused with a way to write to us; staff use BuildBase's console |
| The order page's new look, dark mode, one word for each state | Comfort, not safety |

### 1A.3 Who can work side by side

One agent for each lane, from left to right. Busy files as in section 4.

| Lane | In this order | Its files |
|---|---|---|
| Roles, names, the clean-up | P0-03, 20, 21, 06, 02 | `permissions.ts`, `handle.ts`, `delete-site.ts`, the staff page |
| DNS, keys, workflows, the website | P0-01, 41, 42, 08, 25, P1-126a | `.github/workflows/`, `scripts/`, website |
| App data | P0-24, 23, 40, 26, P1-66, 131, 82a, 111a | migrations, stores, `buy.ts`, `SEL/setup` |
| Order addresses | P1-100 | `serve.ts`, `order.ts` |
| BuildBase, who sees what | P0-04, 05, 07, 19, P1-07a, 24, 35a, 44, 45 | roles, sessions, sellers, deletion, erasure; our webhook for P1-45 |
| BuildBase, facts of a sale | P1-01a, 12, 13, 09a | `orders.service.ts`, `order-schemas.ts`, `sellers.service.ts` |
| BuildBase, refunds and emails | P0-17, P1-04, 05, 25, 26, 27, 47a, 19a | `refunds.service.ts`, `notification.service.ts`, `system-events.ts`, sdk |
| Words | P1-59a | `design/brand/email` |
| Gate | P1-128 |  |

Longest chain: P1-01a → P1-04 → P1-25 → P1-19a → P1-131 → P1-82a → P1-126a → P1-128.

<details><summary>Map</summary>

```mermaid
flowchart LR
  subgraph os
   n004[P0-04]; n005[P0-05]; n007[P0-07]; n019[P0-19]; n107a[P1-07a]; n017[P0-17]; n101a[P1-01a]; n104[P1-04]; n112[P1-12]; n113[P1-13]; n109a[P1-09a]; n124[P1-24]; n135a[P1-35a]; n144[P1-44]; n105[P1-05]; n145[P1-45]; n125[P1-25]; n126[P1-26]; n127[P1-27]; n147a[P1-47a]; n119a[P1-19a]
  end
  subgraph app
   n001[P0-01]; n002[P0-02]; n003[P0-03]; n006[P0-06]; n020[P0-20]; n042[P0-42]; n008[P0-08]; n021[P0-21]; n1100[P1-100]; n025[P0-25]; n023[P0-23]; n024[P0-24]; n040[P0-40]; n026[P0-26]; n166[P1-66]; n1131[P1-131]; n182a[P1-82a]; n1111a[P1-111a]
  end
  subgraph design
   n159a[P1-59a]
  end
  subgraph website
   n041[P0-41]; n1126a[P1-126a]
  end
  I0_14(["I0-14"]); I0_32(["I0-32"]); I0_39a(["I0-39a"]); I0_40(["I0-40"]); OW1_9(["OW1-9"])
  I0_14 --> n026
  I0_32 --> n001
  I0_39a --> n042
  I0_40 --> n001
  OW1_9 --> n1131
  n006 --> n023
  n004 --> n1131
  n007 --> n112 & n124 & n144
  n042 --> n008 & n025
  n107a --> n023
  n008 --> n023 & n026
  n025 --> n040
  n023 --> n040 & n135a
  n024 --> n040
  n040 --> n145 & n166
  n026 --> n145
  n017 --> n159a & n147a
  n101a --> n104 & n112 & n109a & n124 & n135a
  n104 --> n144 & n105 & n125
  n112 --> n113
  n113 --> n1131
  n109a --> n119a & n166
  n135a --> n1126a
  n144 --> n145
  n105 --> n145 & n127 & n147a
  n145 --> n1126a
  n125 --> n126 & n119a
  n126 --> n127 & n147a
  n159a --> n127
  n127 --> n1126a
  n147a --> n1126a
  n119a --> n1131 & n1111a
  n166 --> n1111a
  n1131 --> n182a
  n182a --> n1126a
```

</details>

### 1A.4 The owner's steps

Where to press, the check and the undo stand in 40-infra 11 under the same id; OW.. are ours. O is the owner; "with his yes" means an agent may do it after his yes for that step.

**Before anything is built**

| Step | Who | Do | After |
|---|---|---|---|
| OW0-3 | O | **The first real sale (M95, app#195).** A $1 download on your own live site. Somebody who isn't on your team buys it, opens the file, and you refund it in full. Read every mail both of you got, and write down what was missing, odd or late. Until then nobody is invited |  |
| I0-29 | O | Save what 40-infra 11 names in the password manager |  |
| I0-32 | O | Tidy two DNS names, by 40-infra 2.7 rows 1 to 4 |  |
| I0-40 | O | Pay both domains years ahead, renewal by itself, transfer lock on, two people get the notices at an address elsewhere |  |
| I0-33 | O | Say where the tickets that name a weak spot may live (O11): the new private repository `Levuche/ops`, or BuildBase's private one (7.2). Make it |  |
| I0-39a | O | **Make one Cloudflare key for each environment, the environment `backup` and the storage pairs, and save each there**, by the table of 40-infra 8.2. Write your GitHub name on P0-42's ticket. Nothing changes yet: the old key goes on |  |
| OW0-1 | O | Say yes to the 43 tickets of 7.4, their labels and milestones. An agent makes them (I0-12) | I0-33 |
| I0-24 | O | Stripe's public details, team and mails. PayPal's Payouts |  |

**While it is built**, in this order

| Step | Who | Do | After |
|---|---|---|---|
| I0-04 | O | Release to live, press "Send a test alert", press it again two hours later. Two emails must come | P0-02 |
| I0-01 | O | Release the change that keeps the nightly clean-up away from sites that sold | P0-06 |
| I0-27 | O | Merge BuildBase's slice 1 | P0-04, 05, 07, 19, P1-07a |
| I0-30 | O | Turn slice 1's settings on, first dev, then live | P0-03, 20 I0-27 |
| I0-35 | O | Start P0-07's script, once for dev and once for live | P0-07 I0-32 I0-27 |
| OW0-2 | O | Tidy up sign-ins and addresses, by 40-infra 11 | P0-19 |
| I0-39b | O | Look that each job ran green with its new key, the nightly backup too. Then delete the old keys in GitHub, then the old key itself | P0-42 |
| I0-14 | O, or A with his yes | Create the two archive buckets, with their locks, but not yet the lock on `legal/` | I0-39b |
| I0-38 | A, then O | The order door: the website's release, then BuildBase's one address, dev, then live. Read the next receipt's link | P0-41 |
| I0-16 | O | Live, in the order of 40-infra 4.5: the release with 0094, the scripts and the stores; then the two fills (who sells on each site, its first order); a backup by hand; a day later the two migrations. Then an agent adds the two new tables to production's part of the backup's list, never before: the nightly backup would turn red | P0-23, 24, 25, 40 |
| OW1-8 | A, O | **The restore, walked through once on dev with a watch**, in the short form at the end of 31-data 7.2, and last night's backup file loaded into an empty scratch database (60-tests DA-31). You type the two `time-travel` lines, an agent does the rest | P1-45 I0-16 |
| I0-36 | O | Put the lock on the archive of our own terms, once every text opens from it. | P0-26 |
| I1-02 | O | Merge BuildBase's slices 2 and 3 (1.4), each when its packages are ready. Wait each time until its indexes say `succeeded` | P0-17, P1-01a, 04, 05, 09a, 12, 13, 19a, 24, 25, 26, 27, 35a, 44, 45, 47a |
| OW1-9 | O | Release the SDK once, one version with three changes: the roles' copy, the seller's details, receipt and refund. After slice 3 is live | P0-04, P1-13, 19a I1-02 |
| OW1-3 | O | Start BuildBase's three scripts, each once for dev and once for live by its `tenant`, dry list first: `fill-tax-records` (data 1.16), `scrub-erased-leftovers` (data 1.6), `end-agent-sessions` (C59). `fill-order-numbers` (data 1.19) comes with P1-02 | P1-12, 24, 44 I1-02 |
| I1-03 | O | Dev: the settings of Release 1 (1.4), `personOnlyMoney` after OW1-3 there, the six templates, our mailbox, where the emails' buttons lead. `sellerAtSale` there only once P1-82a is on dev, or no new seller can start. Tick the event `buyer.erased` once P1-45's app half is on dev, then `erase-again` once, for erasures from before the tick | P1-59a I1-02 OW1-3 |
| I1-07 | O | Release our side to live, an ordinary release. `CLOSING`, `DISPUTES_LIST`, `STAFF_ORDERS` stay off. Then the fill of first orders once more: it finds what came in between | P0-20, 26, P1-35a, 45, 66, 82a, 100, 111a, 131 I0-16 |
| I1-19 | O | Read each changed line of Help and Privacy, then press Publish on Privacy's new version, the day of I1-08 and before it: it says what is kept from then on. **No terms page changes in Release 1** | P1-126a |
| I1-08 | O | Live, the same day: `recordTax`, `sellerAtSale`. Then `windDown` (until closing exists it only refuses a delete), `personOnlyMoney` after OW1-3 there, the tick `buyer.erased`, `erase-again` once for what came before it, and right after that `revokeOnErasure`. Then the templates and one group a day: refunds, disputes, sales | I1-03 I1-07 I1-19 OW1-3 |
| I1-07a | O | **Buyers can sign in at a store, live**: the secret, then `BUYER_ACCOUNTS`. Then a lost receipt is no lost purchase | P1-100 I1-07 |
| I1-15 | O | The backup setting of BuildBase's database |  |

**After it**

| Step | Who | Do | After |
|---|---|---|---|
| OW1-4 | O | A real sale, with everything on: buy, sign in at the store, refund. Both of you get each of the mails, once (LV-17, LV-29) | I1-08 I1-07a |
| OW1-5 | O | Read 1A.5 aloud and say go or no-go. Then invite creators | P1-128 OW1-4 OW1-8 I0-30 I0-32 I0-36 I0-38 I1-19 |
| OW1-6 | O | Every week, ten minutes: 40-infra 10.4, the list of erased orders against our rows (P1-45), and the list of 1A.6: has one of the twelve things happened? | OW1-5 |
| OW1-7 | O | Before the first payout of Levuche's own affiliate program: its details, by hand | I0-24 |

**No new creator is invited to sell before I0-30, I0-32 and I0-38 are done and the go of OW1-5 is given.** Two-step sign-in, BuildBase's plan numbers and the rest of the address book (I0-05, 06, 09) are free hours of the same weeks; they stand in section 3.

### 1A.5 Go or no-go

The owner decides; one "no" is a no-go. First all of it on dev, then the lines that can be tried live, live. The same list stands in 60-tests 2.7, which also says **how much of each row counts in Release 1** and what waits; a script fails when the two differ.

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

**Stop and go back** for the same reasons as in 60-tests 8.3: a buyer who paid sees nothing, an order opens for the wrong person, a refund twice, an editor sees sales, receipts not sent for 30 minutes. The switch first, then the rollback, then the cause.

**Nothing else is in the way.** 52 rows of 60-tests 2 carry R1: exactly those the packages of Release 1 name in their *Tests*. Everything else in 60-tests turns green with its own package. If somebody tries such a row by hand meanwhile and it reads badly, that is a note for 1A.6 and not a no.

### 1A.6 After it: what each other package waits for

One thing for each package, in its own text as *Waits for*. When the thing happens, the owner says so in one line, an agent makes the tickets of that row, and the two columns on the right are one slice, blockers first. A package that another trigger needs comes along with it and is then done for both. Two things at once: the one with a buyer's money in it goes first.

| It happens | How we notice | Its packages | Comes along, if not done yet |
|---|---|---|---|
| **Shipped products going live** | You decide to open shipped products (O10), after the lawyer and the tax adviser | 11: P1-16, 38, 39, 40, 43, 49, 57, 58, 78, 106, 126b | 34: P0-18, 31, 32, 35, P1-01b, 02, 03, 06, 07b, 09b, 10, 14, 28, 29, 31, 32, 35b, 47b, 48, 54, 55, 62, 68, 69, 70, 71, 72, 74, 75, 76, 84, 86, 98, 99 |
| **Calls going live** | the same for calls | 9: P1-11, 50, 52, 53, 94, 110, 113, P3-17, 27 | 52: P0-12, 13, 15, 29, 30, 31, 32, 35, P1-01b, 02, 03, 06, 07b, 10, 14, 16, 19b, 20, 22, 28, 31, 32, 41, 46, 47b, 48, 54, 55, 60, 62, 74, 75, 76, 77, 98, 99, 102, 105, 112, P3-01, 02, 03, 04, 05, 06, 07, 08, 09, 10, 20, 23, 24 |
| **Custom work going live** | the same for custom work | 6: P0-27, P1-42, 77, 93, 104, P3-36 | 26: P0-09, 10, 18, 29, 30, 31, 32, 35, P1-01b, 10, 14, 16, 47b, 54, 55, 57, 59b, 60, 62, 68, 74, 75, 76, 98, 99, 102 |
| **Memberships going live** | the same for memberships | 3: P1-37, P5-03, 04 | 33: P0-29, 30, 31, 32, 35, P1-01b, 02, 03, 06, 07b, 10, 14, 16, 31, 32, 35b, 36, 47b, 54, 55, 60, 62, 74, 75, 76, 98, 99, 102, P3-18, 22, 33, P5-01, 02 |
| **First closing** | A seller who sold wants to stop, or an owner who sells wants to delete the account | 24: P0-30, P1-01b, 07b, 31, 32, 33, 34, 35b, 36, 46, 54, 67, 70, 71, 72, 73, 84, 85, 99, 115, 116, 117, 118, 125 | 34: P0-12, 13, 15, 18, 29, 31, 32, 35, P1-02, 03, 06, 08, 09b, 10, 11, 14, 16, 19b, 20, 21, 23, 43, 47b, 56, 57, 59b, 60, 61, 62, 68, 69, 98, 111b, 124 |
| **First dispute** | A bank takes a payment back, or asks about one | 7: P1-28, 29, 30, 41, 51, 86, 103 | 22: P0-29, 30, 31, 32, 35, P1-01b, 10, 14, 16, 47b, 48, 54, 55, 60, 62, 74, 75, 76, 79, 98, 99, 102 |
| **100 sellers or 1,000 orders of one** | Two queries in the weekly ten minutes (40-infra 10.4). | 50: P0-09, 10, 11, 12, 13, 14, 15, 16, 18, 22, P1-02, 06, 08, 09b, 10, 14, 15, 17, 18, 19b, 21, 22, 23, 47b, 48, 55, 59b, 62, 68, 69, 74, 75, 76, 80, 81, 82b, 83, 88, 98, 101, 105, 108, 111b, 119, 124, 127, P2-18, 19, 20, 35 | 19: P0-29, 30, 31, 32, 35, P1-01b, 03, 07b, 11, 16, 20, 54, 57, 60, 61, 67, 71, 99, 102 |
| **50 buyers with two sellers** | One query, monthly: people who bought from two or more sellers | 22: P0-32, P2-01, 02, 03, 04, 05, 13, 15, 16, 17, 21, 22, 24, 25, 26, 27, 28, 33, 34, 36, 39, 40 | 45: P0-09, 10, 12, 13, 22, 28, 29, 30, 31, 33, 35, P1-01b, 02, 03, 06, 07b, 10, 11, 14, 16, 21, 22, 31, 32, 35b, 36, 37, 47b, 57, 60, 61, 62, 64, 98, 99, 111b, 116, 118, P2-06, 07, 08, 11, 12, 14, 30 |
| **Fans' programs live** | You decide to switch sellers' programs on in production | 15: P1-120, P2-06, 07, 08, 09, 10, 11, 12, 14, 23, 30, 31, 32, 37, 38 | 43: P0-09, 10, 22, 28, 29, 30, 31, 32, 33, 35, P1-01b, 02, 03, 06, 07b, 09b, 14, 16, 18, 31, 32, 35b, 36, 37, 47b, 54, 60, 64, 68, 69, 74, 82b, 95, 121, P2-01, 02, 04, 13, 16, 21, 24, 25, 26 |
| **Ten refund emails** | Ten people wrote to a seller or to us to get their money back | 26: P1-79, P3-01, 02, 04, 05, 06, 07, 08, 09, 10, 11, 18, 19, 20, 21, 22, 23, 24, 25, 28, 30, 31, 32, 35, 37, 38 | 62: P0-09, 10, 12, 13, 15, 22, 28, 29, 30, 31, 32, 33, 35, P1-01b, 02, 03, 06, 07b, 09b, 10, 11, 14, 16, 19b, 20, 22, 23, 28, 31, 32, 41, 46, 47b, 54, 55, 57, 60, 62, 64, 67, 68, 69, 74, 75, 76, 81, 83, 98, 99, 102, 105, 124, P2-01, 02, 04, 05, 21, 24, 25, 26, 28, P3-03 |
| **Asked for** | A seller, a buyer or you ask for it, or the first sales show that its absence hurts | 67: P0-28, 29, 31, 33, 34, 35, 36, 37, 38, 39, P1-03, 20, 56, 60, 61, 64, 87, 89, 90, 91, 92, 95, 96, 97, 102, 107, 109, 112, 114, 121, 122, 123, 129, 130, P2-29, P3-03, 12, 13, 14, 15, 16, 26, 29, 33, 34, P4-01, 02, 03, 04, 05, 06, 07, 08, 09, 10, 11, 12, 13, P5-01, 02, 05, 06, 07, P6-01, 02, 03, 04 | each what its own *After* names |
| **3 GB of data** | The size check of P0-25 says so | 1: P1-65 | 1: P0-09 |

- **SDK releases (P1-54, 55, 56, P2-16, P3-18, P4-07) and words (P1-57, 58, 59b, 116) go out in parts.** Each trigger takes only the part its screens call. The right column therefore doesn't follow an SDK release to everything it could ever hold: the contract (C..) a package names must be live, whatever the number says.
- **Asked for** is not "later". It is what nobody may build on a guess: the second look of the dashboard, the list of sellers and of devices, a second email, one tap into a store, handing a site over, a new seller for the same site, tickets, memberships, courses, the blocked countries (M96, M92).
- **A phase's last package** (P0-39, P1-127, P2-40, P3-38, P4-13) checks what was built of its phase and is no blocker any more; before each trigger's switch goes on, the rows of its packages and the line of 60-tests 8.3 are checked the same way.
- Nothing here waits for a date.

## 2. Packages

A file that is not in the repository yet is a new one. Line 1: id, title of the ticket, repository, label, size; then the ticket if one is reused (none named: a new one). Tickets of ui, kit, design and website stand in Levuche/app. Every package is done by an agent; what a person must do is 1A.4 and section 3. *Release 1* gives its number in 1A.1; *Waits for* the one thing of 1A.6 that must happen first. `P1-09a` and `P1-09b` are two packages: two tickets, two pull requests. *Covers* adds the ids that *Builds* doesn't name; R7.n is risk 7.n of research/06, "data 1.5" a step of 31-data 5. *After* leaves out what follows from another blocker. Safe to deploy alone: yes, unless said; without a *Switch* it is live when released. A gate (P1-128 for Release 1, and P0-39, P1-127, P2-40, P3-38, P4-13) has two halves: on dev before the release, on live after it; its ticket closes after the second. "Outline" packages are split again before their phase starts.

Short paths: `S/` os/server/src · `SM/` S/services/marketplace · `P/` os/packages/shared/src · `src/` app/src · `LIB/` app/src/lib/selling · `CMP/` app/src/components · `UIK/` CMP/app-ui · `DT/` CMP/data-table · `SW/` app/sites/src · `SITE/` app/src/app/(app)/sites/[workspaceId] · `SEL/` SITE/selling · `MAIN/` app/src/app/(app)/(main).

### Phase 0. Repairs and groundwork (42: os 9, app 26, ui 3, kit 1, design 1, website 2; 19 in Release 1)

**P0-01 · The status page keeps its own address, and a nightly check reads our DNS and the end dates of our names** · app+website · P0 · S  
Links to the status page open its own address, and a nightly check compares our DNS records and the end dates of our names with a list. *Builds:* 40-infra 2.7 steps 5 and 7: `STATUS_URL`, `scripts/check-zone.mjs` in a job of its own of the nightly run, with an issue of its own (8.3); 2.8 row 4  
*Files:* app src/lib/site.ts:37, scripts/check-zone.mjs, .github/workflows/nightly.yml, docs/DEPLOY.md; website src/lib/site.ts:34  
*Covers:* M73 I0-32 I0-37 FL-29 RI-27 M100 RI-35 · *Release 1:* 1 of 43 · *After:* I0-32 I0-40 · *Alone:* yes, the same day  
*Done when:* the account menu, Help and the website's footer open the status page at its own address; a planted name that points to an outside host turns the check red, and the issue names this check; one run with a limit of 9,999 days turns red; the first night is green · *Tests:* T0-26, 39

**P0-02 · A button that sends a test alert** · app · P0 · S · New. The setting itself is merged (app#1511, Dec 25)  
The three Workers now keep their error alerts on through a deploy (app#1511, on dev; live with the next release). What is left is a way to prove that an alert arrives, twice. *Builds:* 40-infra 10.1 and 10.2, what is left: "Send a test alert" on `/staff` with its two answers (50, SS-29), the lines in the docs  
*Files:* src/app/(app)/(main)/staff/, docs/DEPLOY.md  
*Covers:* R7.1 RI-01 I0-03 FL-29 · *Release 1:* 2 of 43 · *After:* none  
*Done when:* after a release Issues reads "on" for all three; one press brings one email, the same press two hours later a second one · *Tests:* T0-12

**P0-03 · Every money screen asks for the owner or an admin** · app · P0 · S · Change app#438 (its last open box)  
The team rule of Dec 6 says orders, buyers and money belong to the owner and admins. One rule in one file, with one test, holds it everywhere at once. *Builds:* 30-api 10.1 step 1: `allowed()` answers no to `seeSales` and `sell` unless owner or `admin`. The one screen that asks past it asks `allows('sell')` too  
*Files:* src/lib/permissions.ts, permissions.test.ts, SITE/edit/page.tsx:237, docs/ROLES.md  
*Covers:* M53 C22 SS-27 RI-25 I0-26 · *Release 1:* 3 of 43 · *After:* none · *Alone:* yes: merged and released the same hour. The names of its tests say who may, never who could  
*Done when:* an editor, a viewer and a custom role get "no access" on Orders, one order and the CSV, by screen and by address; owner and admin see what they saw · *Tests:* T0-06

**P0-04 · Selling permissions of a workspace role come only from what was saved for it** · os+sdk · P0 · M  
One rule for who reads sales, the same in BuildBase as on our screens. *Builds:* the setting `strictSellingRoles` (30-api 10.1 step 2, C22 step 1) and the SDK's copy of the rule, in Release 1's one SDK version (OW1-9).  
*Covers:* M53 M26 RI-25 I0-27 data 0.10 · *Release 1:* 5 of 43 · *After:* none · *Switch:* `strictSellingRoles`, off · *Alone:* yes, in slice 1, the day it is ready  
*Done when:* with it on, only the roles somebody saved it for read sales; with it off every answer is as before · *Tests:* T0-06

**P0-05 · Fans' payout addresses and the owner's bank screens are answered only to who needs them** · os · P0 · M  
Payout details are shown only to the person they belong to. *Builds:* two settings (30-api 10.2, 10.3).  
*Covers:* M53 SS-13 SS-14 RI-25 I0-27 data 0.10 · *Release 1:* 6 of 43 · *After:* none · *Switch:* two settings, off · *Alone:* yes, in slice 1  
*Done when:* each person reads their own payout details and no one else's · *Tests:* T0-07, 08

**P0-06 · A deleted site that sold is never erased by the nightly clean-up** · app · P0 · S · New. Its rule is also named in app#559 and app#562  
Thirty days after a delete the night job erases delivered work, answers and email stops, though buyers paid. Until closing exists, a site with a press on Put on sale is left alone. *Builds:* 31-data 5.2 step 0.1, the guarded query of `purgeDeletedSites`; C43 "Purge guard"; `purged()` keeps the row when BuildBase refuses  
*Files:* src/lib/delete-site.ts, src/lib/sites.ts:173, their tests  
*Covers:* M31 FL-17 I0-01 data 0.1 · *Release 1:* 4 of 43 · *After:* none · *Alone:* yes, first of all merges  
*Done when:* a site with a press is there after 31 days with its files, one without is gone; guarded sites never fill the batch · *Tests:* T0-01, 02

**P0-07 · A script that ends every sign-in of one organization once** · os · P0 · S  
A hand-run script for one organization, dry unless told otherwise. *Builds:* 31-data 5.1, the needed input `tenant` of run-migration.yml and its guard, which every later script of this plan uses; 40-infra 2.7 step 6.  
*Covers:* M73 I0-35 · *Release 1:* 7 of 43 · *After:* none · *Alone:* yes, in slice 1. It does nothing until the owner starts it (I0-35)  
*Done when:* it touches the named organization and no other, and a second run does nothing more · *Tests:* T0-33

**P0-08 · Scripts on a database run from one workflow, dry unless told otherwise** · app · P0 · S  
Copies and fills touch live rows. One door with a fixed list, a dry run and a quiet public log keeps that safe. *Builds:* 40-infra 8.3 "Run a data script": dev or production, dry unless told otherwise, counts only to the private bucket under `scripts/`. The list holds only scripts that exist: it starts with `row-counts`, which only reads, and each later package adds its own name. It uses `BUILDBASE_SCRIPTS_TOKEN` where that is saved, today's key until the keys are split (40-infra 6.3, I1-11)  
*Files:* .github/workflows/data-script.yml, scripts/row-counts.mjs, docs/DATABASE.md  
*Covers:* I0-37 M88 RI-30 C24 · *Release 1:* 13 of 43 · *After:* P0-42  
*Done when:* no option means a dry run that writes nothing; a name not on the list and `; rm` are refused; two at once wait; the public log holds no count · *Tests:* T0-31

**P0-09 · A switch that pauses every write and keeps every page readable** · app · P0 · M  
A restore needs some minutes in which nothing is written and buyers still open what they bought. So does the move of P1-65, if it ever comes. *Builds:* 30-api 1.8 and 40-infra 1.8, `WRITES_PAUSED`: app routes and actions, sites Worker, webhook, crons; words `common.paused` and SB-12's page for it  
*Files:* src/lib/writes-paused.ts, the action and route wrappers, src/app/api/webhooks/buildbase/route.ts, SW/{serve,worker}.ts  
*Covers:* I0-31 FL-29 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* none · *Switch:* `WRITES_PAUSED`, only in the dashboard, off  
*Done when:* with it on, a save, a buy and a webhook answer 503 with what was typed kept, pages and orders open, crons do nothing; a deploy doesn't switch it off · *Tests:* T0-27

**P0-10 · The health pages say which build runs, which key is used and which jobs are late** · app · P1 · S  
A release in two halves, or a job that stopped, should be seen by a machine and not by a buyer. *Builds:* 40-infra 10.3 and 8.3: `build`, `buyKey`, `writesPaused`, `jobsFresh`, `stale`; the deploy compares both builds  
*Files:* src/app/api/health/route.ts, SW/serve.ts health, .github/workflows/deploy.yml  
*Covers:* I0-31 I0-23 FL-29 RI-05 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P0-09  
*Done when:* two Workers of two commits turn the deploy red within a minute; a job past its limit is named and nothing else; `ready` never changes by it · *Tests:* T0-28, 30

**P0-11 · Buying uses a key of its own** · app · P1 · S  
A key that can only start a checkout can't read buyers, and other calls can't use up its limit. *Builds:* `BUILDBASE_BUY_TOKEN` for guest checkout and the referral click, today's key for shipping rates and when it is empty (40-infra 6.3); one more try on 429 with a short wait (C26 last part)  
*Files:* SW/buy.ts, env.ts, docs/DEPLOY.md  
*Covers:* R7.3 RI-03 I0-31 C38 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P0-10 · *Switch:* the secret itself  
*Done when:* a test buy works with and without the new secret; health says which is used; the key never appears in a log · *Tests:* T0-29

**P0-12 · Checkout calls have their own limit, apart from the server's other calls** · os · P1 · S  
Buying, order lists and emails each get a limit of their own. *Builds:* C26.  
*Files:* os routes/v1/server/index.ts, middleWares/rateLimit/index.ts:1023-1034  
*Covers:* RI-04 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* none · *Switch:* plan value  
*Done when:* a busy evening on one site changes nothing on another · *Tests:* T0-09

**P0-13 · Checkout starts are counted per seller and per visitor** · os · P0 · M  
Checkout starts get limits per seller and per visitor. *Builds:* C38, starts: the setting `checkoutLimits`.  
*Files:* those named in C38  
*Covers:* M72 M26 RI-04 I0-18 RI-28 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P0-12 · *Switch:* `checkoutLimits`, off  
*Done when:* one busy seller changes nothing for the others · *Tests:* T0-32

**P0-14 · Over the limit a buyer proves they are a person, and their form is kept** · app · P0 · M  
A flat "too many" sends real buyers away on a launch day. A short check lets a person through and holds a script. *Builds:* C38 "Our page on a 429": SB-01's page with everything kept, Cloudflare's widget on this page alone, `siteverify`, the line for no scripts; for a site on its own domain the check stands on `<handle>.levuche.page/buy/<block>/check`  
*Files:* SW/buy.ts, CMP/order/too-many.tsx, SW/render.tsx headers for this page, env.ts  
*Covers:* M72 SB-01 I0-34 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P0-13 · *Switch:* its two keys; without them the page only says wait  
*Done when:* the check shows on dev over the limit and lets a person through; without scripts the page says wait a minute; no other page allows Cloudflare's script · *Tests:* T0-32, 37

**P0-15 · Order links are signed by a ring of keys, and every link ever sent keeps working** · os · P0 · M  
The keys that sign order links can be replaced, and every link ever sent goes on working. *Builds:* C12 phase 0.  
*Files:* those named in C12  
*Covers:* M16 M55 RI-08 I0-18 data 0.8 data 0.9 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* I0-29 · *Switch:* `ORDER_LINK_SIGN`, `old` · *Alone:* yes, only after I0-29. Signing new waits for P0-16 live  
*Done when:* receipt, cart, resume, gift, calendar and payout links made before open before and after the ring; with nothing set, the bytes are as today · *Tests:* T0-03, 04, 05

**P0-16 · Order links of both lengths open** · app · P0 · S  
BuildBase's next order links are three characters longer. Our pages must take both, and for ever. *Builds:* C12 phase 0, app part: the shape check takes 43 and 46 characters, with a test for each  
*Files:* app LIB/order.ts:17, LIB/order.test.ts, SW/order.ts  
*Covers:* M16 M55 SB-05 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* none · *Alone:* yes, live before BuildBase signs with the ring (I0-19)  
*Done when:* a link of each length opens the order page; 44, 45 and 47 characters read as a wrong link · *Tests:* T0-04

**P0-17 · Email templates can leave a line out or repeat one** · os · P1 · M  
An empty field leaves a gap today, so no new order email can be written well. Every email of phases 1 to 5 rests on this. *Builds:* C27 part E1: `{{#if}}` and `{{#each}}` in subject, HTML and text, values escaped once and never read again  
*Files:* os S/utils/emails/index.ts:311, validateTemplate.ts, docs/content  
*Covers:* M51 I0-28 I0-18 · *Release 1:* 21 of 43 · *After:* none · *Switch:* none, unused until a template holds a block  
*Done when:* all of today's templates send the same bytes; a template with both blocks reads right full and empty, HTML and text · *Tests:* T0-10

**P0-18 · An email template is saved whole, or not at all** · os · P1 · S  
Subject, HTML and text are saved by two calls today, so a deploy that stops between them sends half of the old and half of the new. *Builds:* C27 parts E3 and E7: `PUT /api/emails/templates/{id}/content`, 422 with the list of unknown fields  
*Files:* os S/routes/emails/templates/, S/utils/emails/validateTemplate.ts:17  
*Covers:* M51 I0-28 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P0-17 · *Switch:* none: a new address nobody calls yet  
*Done when:* one call saves all three; an unknown field is refused by name; the console's editor and the two old routes work as before · *Tests:* T0-10

**P0-19 · A saved Slack address is never answered back by the console connection** · os · P1 · S  
The Slack setting says whether an address is saved, never which. *Builds:* 40-infra 6.5  
*Files:* os S/middleWares/agentSecrets.ts:14, S/routes/organizations/settings/index.ts (`settingsAsRoleSees`), console-mcp/read-tools.ts, client …/admin/setting/slack/page.tsx:103, P/blueprint/resources/access/integrations.ts:70, and the two tests 40-infra 6.5 names  
*Covers:* R7.11 RI-23 · *Release 1:* 11 of 43 · *After:* none · *Alone:* yes. After it the owner makes a new address (OW0-2)  
*Done when:* no answer to an agent or a list holds the address; saved unchanged it stays, a new one replaces it and gets a test message; a blueprint of an organization with an address exports and plans as before · *Tests:* T0-40

**P0-20 · The bank screens and the fans list say who may see what** · app · P1 · S  
When P0-05 is on, two of our screens must say it in words and not show a broken frame. *Builds:* SS-14's line for admins, SS-13's column in the two words of 50 ("PayPal added", "No PayPal address yet"); both read either shape of the answer  
*Files:* SEL/bank/page.tsx, documents/page.tsx, LIB/owner-program-form.ts, selling-copy.ts, and those named in SS-13  
*Covers:* M53 · *Release 1:* 8 of 43 · *After:* none · *Alone:* yes, before I0-30  
*Done when:* an admin reads who to ask; the fans list has no address in the page's data, with the setting on and off · *Tests:* T0-07, 08

**P0-21 · More names are kept for Levuche's own addresses** · app · P1 · S · New (its reason stays private)  
Someone could take `buyer` as their address today and look official. Creators can also make a page at `/messages` or `/purchases`, which we need. *Builds:* the two lists of 40-infra 2.5  
*Files:* src/lib/handle.ts:86, src/lib/policies.ts:171, tests  
*Covers:* R7.9 FL-30 I0-08 data 0.7 · *Release 1:* 14 of 43 · *After:* none  
*Done when:* every name in both lists is refused with today's words; an existing row with one still opens · *Tests:* T0-13

**P0-22 · Switches stand in the wrangler files, the same in every Worker** · app · P1 · M  
Dev and live switches sit in secrets nobody can read, and one is on in one Worker only. *Builds:* 40-infra 1.8's table as `vars`; `src/test/switches.test.ts`; `CODEOWNERS` lines of 8.4; `docs/BRANCHES.md` and `docs/DEPLOY.md` made true  
*Files:* app/wrangler.jsonc, app/sites/wrangler.jsonc, .github/CODEOWNERS, docs/BRANCHES.md  
*Covers:* R7.14 RI-06 RI-26 I0-13 M26 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* none · *Switch:* the values are copied exactly · *Alone:* yes, alone in its release  
*Done when:* "Check selling is set up" green on dev and after release; the test fails when one switch has two values in one environment, or when one of the three that belong in the dashboard stands in a file · *Tests:* T0-15

**P0-23 · Each site remembers its seller and its first order** · app · P1 · M  
Closing, the purge guard, stops by seller and the gate of every selling screen need two facts no row holds today. *Builds:* `0094_selling_groundwork.sql` with `site_sellers` and `close_reason`, `setSeller`, `keepSellerRef` at Start selling; `noteFirstOrder`, called from this day on by the event `order.paid` and by a free claim's answer; two scripts that can run again, each added to P0-08's list  
*Files:* app/migrations/0094_selling_groundwork.sql, LIB/switches.ts:205, src/lib/selling-events.ts, SW/buy.ts, scripts/backfill-seller-ref.mjs, backfill-first-order.mjs, .github/workflows/data-script.yml  
*Covers:* M25 M83 C44 data 0.2 data 0.3 data 0.4 M97 · *Release 1:* 17 of 43 · *After:* P0-06, 08, P1-07a · *Switch:* nothing reads it yet  
*Done when:* each seller of BuildBase has one row in `site_sellers`; sites with a first order = sellers with an order, on dev and production; a buy and a free claim made after the fill set the day by themselves · *Tests:* T0-31, 42

**P0-24 · Selling rows are read and written through one door** · app · P0 · L  
The rows that grow with orders stay in today's database until it holds 3 GB. One function, and never a join with page tables, keeps that move a matter of minutes. *Builds:* 31-data 4.3, first pull request: `sellingDb()`, `SELLING_TABLES`, today's four joins split in two, `purgeDeletedSites` in two batches, `selling-db.test.ts`; the code reads the tables in today's shape and in that of 0097  
*Files:* LIB/db.ts, selling-db.test.ts, LIB/*-store.ts, records.ts, src/lib/delete-site.ts:71, src/test/d1.ts, e2e/*-patient-d1.*, docs/DATABASE.md, .claude/skills/app-data  
*Covers:* M7 M93 RI-20 I0-15 data 0.5 · *Release 1:* 18 of 43 · *After:* none · *Alone:* yes, before P0-40, in two pull requests: first the tests' stand-ins for the database and the docs, then the function and its callers  
*Done when:* a planted join of `sites` with a selling table, one batch over both and one ask past the function each turn the test red; nothing a person sees changes: lists still filter by site and workspace, asking by seller comes with P1-03 · *Tests:* T0-36

**P0-25 · The backup says when it saved nothing, and somebody watches how the database grows** · app · P1 · S  
A backup that saved nothing must look like one. *Builds:* 40-infra 4.6: today's nine names in `NEEDED_TABLES`, `NEEDED_AFTER_0097` still empty for both databases, `notEmpty`, `GONE_TABLES`, red without a bucket, quiet logs, one public issue that says only that it failed, the size read on Sundays with its lines at 1 and 3 GB  
*Files:* app/scripts/backup-database.mjs, src/lib/backup-check.ts, .github/workflows/backup.yml  
*Covers:* RI-19 RI-20 I0-15 RI-30 M93 · *Release 1:* 16 of 43 · *After:* P0-42  
*Done when:* a run by hand of dev and of production is green the same day, gives its files and no number in the log; without the bucket it is red; a second failure adds a comment, never a count · *Tests:* T0-22

**P0-26 · Every text a person agreed to is saved before anyone can agree to it** · app · P1 · M  
A buyer's and a seller's proof is the text as it was that day. The live terms change; the archive never does. *Builds:* C45 write part for Levuche's own texts: `archiveText` with its recipe, `scripts/archive-terms.ts` in the deploy, one fill of today's texts  
*Files:* src/lib/text-archive.ts, scripts/archive-terms.ts, archive-legal.mjs, app/wrangler.jsonc (`ARCHIVE`), .github/workflows/deploy.yml, data-script.yml  
*Covers:* M52 M81 R7.10 I0-17 data 0.6 · *Release 1:* 20 of 43 · *After:* P0-08 I0-14  
*Done when:* every hash in `consents` opens (31-data 0.6); a build with a new text that isn't saved doesn't deploy, and one where BuildBase is silent only warns; no code deletes under `legal/`; no seller's text is there · *Tests:* T0-11, 25

**P0-27 · Finished work a creator delivered is copied every night** · app · P1 · S  
Custom work exists in one copy. A file lost by mistake is money and trust lost with it. *Builds:* 40-infra 5.3: the 04:00 job, its note `runs/<date>.json`, the count of files that stand only in the copy  
*Files:* SW/worker.ts, SW/archive-night.ts, sites/wrangler.jsonc  
*Covers:* M52 RI-21 I0-17 · *Waits for:* custom work going live · *After:* P0-10, 26 · *Switch:* the cron line  
*Done when:* a file taken out of dev's delivered work is still in the copy, is counted, and comes back with the runbook's command; one replaced on purpose raises nothing · *Tests:* T0-30

**P0-28 · One file of colours for BuildBase's parts, for app and website** · kit · P1 · S  
Two copies hold old values, so BuildBase's windows look off in dark. *Builds:* 20-design 6.1: `buildbase.css` with its test against the tokens; version step  
*Files:* Levuche/kit buildbase.css, its test (repository not in this machine's clones)  
*Covers:* F15 F16 · *Waits for:* asked for · *After:* none  
*Done when:* each value is within 1 of its token in light and dark · *Tests:* T0-20

**P0-29 · Buttons, badges, links and form errors on creators' pages pass contrast and touch size** · ui · P1 · M  
Hover fades words below the readable line, and errors have no sign but colour. *Builds:* 20-design 10: hover, `Badge` strong, `siteTextLink`, `Field` and `FormNotice` errors, `--site-danger`, the two new pairs as notes (10.1), the option frame, icons of 9.1 for ui  
*Files:* ui/src/atoms/button.tsx:78, text.tsx, link.tsx, input.tsx, molecules/field.tsx, order-details.tsx:349, system/contrast.ts, looks.ts:200, theme.tsx:416  
*Covers:* F5 F6 F10 F11 F12 F27 M84 · *Waits for:* asked for · *After:* none  
*Done when:* every look and preset passes the contrast check; hover keeps full strength; lone links are 44 tall · *Tests:* T0-18, 24

**P0-30 · The purchases list and the "can't show this" page know every kind** · ui · P2 · S  
The app draws a second list of its own because ui's lacks four kinds; one shared notice page is needed for errors and closed sites. *Builds:* `BuyerAccount` kinds, money line, older and newer; `PageNotice` (20-design 4.3)  
*Files:* ui/src/organisms/buyer-area.tsx:457, page-notice.tsx  
*Covers:* F9 SB-09 SB-12 · *Waits for:* first closing · *After:* P0-29  
*Done when:* a Storybook story for each kind and state; drawn with no script · *Tests:* T0-18

**P0-31 · One way to write a date for a buyer** · ui · P1 · S  
The same sale reads December 8 on one page and 8.12. on another. One function, no screen formats by itself. *Builds:* 20-design 4.9: `buyerDate`, `whenWords`, exported as `@levuche/ui/dates`; `policyDate` calls it  
*Files:* ui/src/system/dates.ts, dates.test.ts, organisms/policy.tsx:27, package.json  
*Covers:* F18 M85 · *Waits for:* asked for · *After:* none  
*Done when:* a sale at 22:30 in New York is that day, in English and Hindi; the app and a Worker import it without drawing a block · *Tests:* T0-23

**P0-32 · The dashboard's parts draw without Next** · app · P1 · M  
The buyer site must use the same buttons, cards and tables in a Worker. Three plus four files stand in the way. *Builds:* 20-design 4.1: `AppLink`, `LinksProvider`, `useGo`, `NextLinks`; no change anyone sees  
*Files:* UIK/{link,button,list-row,sub-menu}.tsx, icon-button.tsx, data-table/{table-controls,list-controls,table-search-box}.tsx, next-links.tsx, layout.tsx  
*Covers:* M27 I0-21 · *Waits for:* 50 buyers with two sellers · *After:* none  
*Done when:* the import walk finds no `next/` in either set; a press on a row in the dashboard doesn't reload the page · *Tests:* T0-16

**P0-33 · Pages with no creator look use Levuche's own, and dark mode shows every line** · app · P1 · M  
An order without its site falls back to orange, and the current menu item has no visible bar in dark. *Builds:* `levuche-page-theme.ts`, colour fixes, new kit and ui versions  
*Files:* src/lib/levuche-page-theme.ts, SW/render.tsx, affiliates/join/[programId]/page.tsx:218, SEL/selling-menu.tsx:155, app-ui/sub-menu.tsx, SEL/setup/page.tsx:110, globals.css:60-124, three editor files  
*Covers:* F1 F2 F3 F4 F15 F24 F29 SB-05 · *Waits for:* asked for · *After:* P0-28, 29  
*Done when:* the order page with no site holds none of the three orange values; `sdk-theme.spec.ts` green; pictures at 390 in dark · *Tests:* T0-17, 19

**P0-34 · Contrast notes advise in the editor and never stop a publish** · app · P1 · S  
A stricter check that refused a creator's old colors would take their page out of their hands. *Builds:* 20-design 10.1, app part: `accessibilityNotes`, `check_design` with `advice`, nothing in `designProblems`  
*Files:* src/lib/accessibility.ts:99, design-check.ts:361, agent/check-design-tool.ts:88, design.test.ts  
*Covers:* M84 F6 SS-07 · *Waits for:* asked for · *After:* P0-29  
*Done when:* a design that fails only the two new pairs publishes, by a person and by an agent, and shows two notes; one that fails today's pairs is refused as today · *Tests:* T0-24

**P0-35 · One file for every status, one for the parts of an order, and words split by screen** · app · P1 · M  
Ten agents will write selling screens. Without this split they'd all edit one 2,900-line file, and give one status three words. *Builds:* `statuses.ts` with `mainStatus`, `statusKey`, `statusLook` (20-design 2.5), `order-parts.ts`, `formatMoney`, `app-ui.css`, icons; lint rule 18 where money moved; `selling-copy.ts` split into the files of 50-messages 7.1 with no word changed  
*Files:* LIB/statuses.ts, order-parts.ts, selling-copy/*.ts, app-dates.ts, billing.ts, CMP/app-icons.tsx, app-ui/app-ui.css  
*Covers:* M37 F30 · *Waits for:* asked for · *After:* P0-31, 32 · *Alone:* yes. No other selling pull request open that day  
*Done when:* every status of BuildBase's lists has a row and a word; the old exports answer the same text; app and website carry the same kit version · *Tests:* T0-23, T1-119

**P0-36 · Tests look at every buyer and selling page in light, dark and automatic looks** · app · P1 · M  
The faults of the last month were found by eye. The checks should find the next. *Builds:* `themedCreators()`, layout and accessibility for `/buy`, `/order`, `/access`, `/account`, `/affiliates`, errors; lint rules 1, 2, 3, 7, 8, 11, 12 as each count reaches 0  
*Files:* app/e2e/layout.spec.ts, live-page.ts, eslint.config.mjs  
*Covers:* F22 F19 I0-21 · *Waits for:* asked for · *After:* P0-33  
*Done when:* each page at six widths in light and two in dark; a planted low-contrast word turns it red · *Tests:* T0-17, 19

**P0-37 · levuche.com takes the shared colours and the same kit version** · website · P2 · S  
Its copy of BuildBase's colours goes stale each time. *Builds:* import from kit, delete the copy, same tag as the app  
*Files:* website/src/app/globals.css:49-97, website/package.json  
*Covers:* F16 F30 · *Waits for:* asked for · *After:* P0-28  
*Done when:* the block stands only in kit; the sign-in window on levuche.com looks as in the app · *Tests:* T0-20

**P0-38 · The shared skill says which rules are for levuche.com and which for the app** · design · P2 · S  
Agents read an old half that says "never a side menu". *Builds:* heading, pointers to 20-design, the kit check in `levuche-release`  
*Files:* design/.claude/skills/levuche-design-system/SKILL.md, levuche-release skill  
*Covers:* F31 F30 · *Waits for:* asked for · *After:* none  
*Done when:* read by a person; the release step compares both versions · *Tests:* T0-21

**P0-39 · Phase 0 is checked, step by step, on dev and live** · app · P0 · S · New. The gate of the phase  
The ground must hold. One person or agent walks the list and writes what they saw. *Builds:* 60-tests, phase 0 and its go or no-go; 31-data 9.3's tries on dev, their answers written into the spec  
*Files:* no code; the ticket holds the list  
*Covers:* FL-29 RI-05 M88 RI-29 · *Waits for:* asked for · *After:* P0-01, 02, 03, 04, 05, 07, 11, 14, 15, 16, 18, 19, 20, 21, 22, 27, 34, 35, 36, 40, 41 I0-30 I0-36  
*Done when:* 00-master's line for phase 0 and 40-infra 11.0's last line are true in production; old and new receipts open; an alert arrives twice; a restore of last night's copy counts the same

**P0-40 · Selling rows name their seller, in one step and with selling on** · app · P0 · M  
Today a row names a site. A site can change hands, and then nobody could tell whose buyer it was. *Builds:* 31-data 4.3 and 4.4, in two pull requests. First the code: every store writes `seller_id` when the column is there, and `SW/fill-seller-ids.ts` in the 03:00 job fills the rows that have none. Then the files alone, `0097_selling_rows.sql` and `0099_selling_notices.sql`, by 40-infra 4.5, with dev's two names in `NEEDED_AFTER_0097`; ids from outside are text of 1 to 64 characters  
*Files:* LIB/{records,tips,service-orders,buyer-email-store}.ts, SW/fill-seller-ids.ts, SW/worker.ts, app/migrations/0097_selling_rows.sql, 0099_selling_notices.sql, src/lib/backup-check.ts, src/test/, docs/DATABASE.md  
*Covers:* M93 M97 M25 C44 I0-15 I0-16 data 0.5 data 1.15 · *Release 1:* 19 of 43 · *After:* P0-23, 24, 25 · *Alone:* yes, the files alone in their release, a day after the code; the Workers of before go on writing (31-data 4.3). Production's two names go into the backup's list after I0-16, never before  
*Done when:* the counts of Q7 are the same before and after, Q12 is 0 a day later, a test buy on dev writes a row with its seller; no switch went off; that night's backup is green on both · *Tests:* T0-14

**P0-41 · An order's link starts at levuche.com and leads to the order page** · website · P0 · S  
Every receipt names an address for ever. This one is ours, holds no page of a stranger, and can lead somewhere else the day it must. *Builds:* C63, our half: `order-door.ts` with its tests and its ten words, `gift` the tenth, two lines in `worker.ts`, `ORDER_PAGE`, no query strings in the logs, `Disallow: /order`; the deploy's own check (40-infra 8.3) and its uptime check (10.3)  
*Files:* website src/lib/order-door.ts, order-door.test.ts, worker.ts, wrangler.jsonc, src/lib/agent-discovery.ts (`robotsText`), .github/workflows/deploy.yml, docs/DEPLOY.md  
*Covers:* M91 C63 I0-38 RI-34 RI-36 R7.18 FL-04 · *Release 1:* 9 of 43 · *After:* none · *Switch:* BuildBase's setting `terms.orderPageUrl` (I0-38) · *Alone:* yes, before the setting changes  
*Done when:* an old and a new receipt open through it on dev and live; six addresses that aren't the door's go on to the website; no log line holds `token=` · *Tests:* T0-34, LO-38

**P0-42 · Each workflow gets a Cloudflare key of its own, for one environment** · app+website+ui · P0 · M  
Today one key stands where every pull request can reach it, and it may write to the live database. After this a key stands in one environment and does one job. The owner saves the new keys first, or no backup is made from the night of the merge on. *Builds:* 40-infra 8.2 and 8.4, what lies between the owner's two steps: backup.yml with the environment `backup`, fonts.yml, preview.yml, `scripts/r2-items.mjs`, CODEOWNERS for `.github` and `scripts` with the name the owner wrote on the ticket; website and ui the same for their own workflow  
*Files:* app .github/workflows/{deploy,preview,backup,fonts}.yml, scripts/r2-items.mjs, scripts/backup-database.mjs, .github/CODEOWNERS, docs/DEPLOY.md; website deploy.yml; ui storybook.yml  
*Covers:* RI-33 · *Release 1:* 10 of 43 · *After:* I0-39a · *Switch:* the secrets themselves: the old one stays until each workflow ran green, then the owner deletes it (I0-39b)  
*Done when:* each workflow of 40-infra 8.2 ran once and green with its new key, the backup by hand first; a pull request whose preview step lists databases is refused · *Tests:* T0-38

### Phase 1. Make selling safe (140: os 60, sdk 3, app 69, ui 2, design 4, website 2; 24 in Release 1)

**BuildBase: facts, rights, limits**

**P1-01a · The fields and settings Release 1 needs, all switched off** · os · P0 · M  
The facts of a sale need a home that no other app on BuildBase notices. *Builds:* 31-data 5.3 step 1.1a, that list and nothing more. Two kinds: fields and settings that wait, all off (`personOnlyMoney`, `revokeOnErasure` and `sellerNoticeSkipTypes` among them); and `downloadedFirstAt`, `downloadedLastAt`, `downloadTimes` on grants, **written from now on**, because nobody can say later when a file was taken  
*Files:* os model/marketplace/*, P/utils/commerce/owner-policies.ts:266, SM/settings.service.ts:860, SM/releases.service.ts:868, console settings page  
*Covers:* M26 I1-01 data 1.1 · *Release 1:* 22 of 43 · *After:* none · *Switch:* each setting, off; the download times have none, no answer shows them  
*Done when:* another app's answers are unchanged, proved by the contract test; a dev order without a setting has none of the fields; a file taken twice has its first and last time · *Tests:* T1-151

**P1-01b · The rest of the fields and settings of phase 1, switched off** · os · P0 · M  
Everything below needs a home that no other app on BuildBase notices. *Builds:* what is left of 31-data 5.3 step 1.1 and of 30-api 1.8 for phase 1, `lines[].returnPolicy` before goods, `features` in the selling answers  
*Files:* os model/marketplace/*, P/utils/commerce/owner-policies.ts:266, SM/settings.service.ts:860, console settings page  
*Covers:* M26 M41 I1-01 data 1.1 · *Waits for:* first closing · *After:* P1-128 · *Switch:* each setting, off  
*Done when:* another app's answers are unchanged, proved by the contract test; a dev order without a setting has none of the fields; the settings are the same in 30-api 1.8, 31-data 4.18 and the code

**P1-02 · Every order keeps its short number, and the lists have their indexes** · os · P0 · S  
People only ever see the last 8 characters of an order. Staff, sellers and search must find it by them. *Builds:* `orderNumber` written with each order, the six indexes that are left (`order_updated` came with P1-05), the fill  
*Files:* os model/marketplace/orders.model.ts, SM/orders.service.ts, S/migrations/registry.ts  
*Covers:* data 1.2 data 1.19 C8 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P1-128 · *Alone:* yes; the fill is started by the owner (OW1-3)  
*Done when:* no order without a number; each new query reads by its index on a real MongoDB · *Tests:* T1-55

**P1-03 · Every selling call asks for the seller in one place** · os · P1 · S  
From phase 4 a site can have a seller after a seller. If a list asks by site, the new owner reads the old one's buyers. *Builds:* C18's `sellerOfWorkspace()`, and each list, count and export asks by seller (30-api 1.1 point 4)  
*Files:* os SM/sellers.service.ts, SM/orders.service.ts, S/routes/v1/public/workspaces/  
*Covers:* M83 C18 · *Waits for:* asked for · *After:* P1-01b  
*Done when:* a test finds no list below `WS/` that filters orders, bookings or threads by workspace alone; every answer is as before

**P1-04 · A trail of what happened to money and orders that never ends** · os · P0 · M  
The security log ends after two years; a dispute or a tax question can come later. *Builds:* `marketplace_events` with `appendCommerceEvent()`, its indexes, the nightly trail check (30-api 1.10, 7)  
*Files:* os new model, SM/commerce-events.service.ts, migrations/registry.ts, resources.ts  
*Covers:* M43 data 1.4 · *Release 1:* 23 of 43 · *After:* P1-01a · *Switch:* none, no one else can notice  
*Done when:* a repeat adds nothing; a failed trail write never stops a refund; the trail refuses an update; a missing row is found the next night · *Tests:* T1-92

**P1-05 · A notice is claimed once, and an event that got lost goes again under the same id** · os · P0 · M  
A server that stops between a change and its message leaves the seller or our side untold. *Builds:* `marketplace_notices` with its indexes, the claim; 30-api 6.1's repair in the hourly pass, with the one index it reads by, `order_updated` (31-data 5.3 step 1.2a): the pass starts when that entry reads `succeeded`  
*Files:* os new model, SM/notices.service.ts, SM/commerce-events.service.ts, connectReconcile.ts:133, model/marketplace/orders.model.ts, migrations/registry.ts  
*Covers:* C6 data 1.4 FL-29 · *Release 1:* 30 of 43 · *After:* P1-04  
*Done when:* stopped before or after the event, the pass sends it with the same id and it counts once; a claim older than 10 minutes is taken again · *Tests:* T1-92

**P1-06 · What only Levuche's staff may do has a right of its own** · os · P0 · M  
Staff powers would stand behind the key every public page uses. A right of its own keeps them on one server. *Builds:* C39: `marketplace_staff`, `staffRef` and reason on each call, `orders/find`, `orders/mismatches`; `affiliates/owed` and `/paid` come in phase 2  
*Files:* os access control's resource list, new S/routes/v1/server/commerce-staff.ts, commerce-orders.ts; console role page  
*Covers:* M74 RI-03 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P1-02 · *Switch:* a grant nobody has yet  
*Done when:* a script walks each row of C39's table with the sites Worker's key: 403; the log row is written before the answer; 8 characters that two sellers have list both · *Tests:* T1-98, 133

**P1-07a · The server can read who sells on a site** · os · P0 · S  
The fill of P0-23 asks which seller belongs to a site, and no call answers that to a server key today. *Builds:* C24, the two reads and nothing else: `GET SRV/sellers` with `workspaceId`, `ids`, `after`, and `GET SRV/sellers/{id}`  
*Files:* os new routes/v1/server/commerce-sellers.ts, its schema, openapi/public-v1.json  
*Covers:* C24 · *Release 1:* 12 of 43 · *After:* none · *Switch:* a key's grant, `marketplace_sellers` read, which today's key has · *Alone:* yes, in slice 1  
*Done when:* today's key reads a seller by site and by id; no answer holds an email, a Stripe id or a payout; another organization's is 404 · *Tests:* T0-41

**P1-07b · The server can pause and resume a seller, and read the fee rule** · os · P0 · M  
Staff's Pause and levuche.com's fee table read through calls of their own. *Builds:* C24, the rest: open items, pause with its words, resume, `links`, the public settings, the other filters, each by the key's grants  
*Files:* os new routes/v1/server/commerce-sellers.ts, commerce-settings.ts, sellers.service.ts, and those named in C24  
*Covers:* M74 · *Waits for:* first closing · *After:* P1-06 · *Switch:* a key's grants  
*Done when:* with the app's key role all work, with the buy key 403; a pause keeps its words; no answer holds an email or a Stripe id · *Tests:* T1-53, 133

**P1-08 · Some shop names wait for a person** · os · P1 · S  
Shown names are checked. *Builds:* C24 "Names that mislead": `reservedSellerNames`, `nameReview`, `name-ok`  
*Files:* os SM/sellers.service.ts, routes/v1/server/commerce-sellers.ts  
*Covers:* SS-02 SS-15 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P1-07b · *Switch:* `reservedSellerNames`, empty  
*Done when:* a name that is on the list waits for a yes, and the old one shows until then · *Tests:* T1-107

**P1-09a · An order carries where it was bought, and gives its link to the server** · os · P0 · M  
Which page, version and button sold it is lost the moment nobody writes it down. A press repeated from another network must also find its first answer. *Builds:* C25 part 1 (`metadata`), C23 (`/link`) with the narrow right `marketplace_order_links`, `orderUrlFor()`, the one place that builds an order's address (C63), C49's `mayDiffer` on `idempotent()`. A gift's link stays a function of its own: it belongs to another person and never holds the order's key  
*Files:* os order-schemas.ts:482-489, routes/v1/server/commerce-orders.ts, SM/order-token.ts and its **four** callers (C63), S/middleWares/idempotentRequest.ts, commerce-guest.ts  
*Covers:* RI-11 M91 C63 · *Release 1:* 26 of 43 · *After:* P1-01a · *Switch:* optional fields  
*Done when:* 11 keys are refused; a guest's read has no `metadata`; a receipt, a booking and a parcel mail name one address; a gift's link holds `gift` and no `order`, and its token doesn't open the order; the link is in no log line; a press from another network answers the same checkout · *Tests:* T0-35, T1-03, 30, 31

**P1-09b · The server can ask what changed on orders since a moment** · os · P0 · S  
One read that finds every event our side missed. *Builds:* C25 part 2: `updatedSince`, `ids`, paging by place  
*Files:* os routes/v1/server/commerce-orders.ts, orders.service.ts  
*Covers:* RI-11 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P1-02 · *Switch:* optional fields  
*Done when:* a refund moves an order into the list; 250 orders of one millisecond are all read once · *Tests:* T1-93

**P1-10 · Calls a guest makes by order link are counted per person** · os · P0 · M  
Limits on what a buyer does by an order's link count each person. *Builds:* C37, phase 1 part.  
*Files:* os S/routes/v1/guest/index.ts, new S/routes/v1/server/commerce-guest-orders.ts, rateLimit/index.ts  
*Covers:* M71 RI-04 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P1-01b · *Switch:* none: new addresses beside today's  
*Done when:* one person over the limit is refused alone · *Tests:* T1-100

**P1-11 · Held places have a limit** · os · P1 · M  
Holding a place has limits per visitor. *Builds:* C38, holds.  
*Files:* those named in C38  
*Covers:* M72 SB-02 · *Waits for:* calls going live · *After:* P0-13, P1-01b, 06 · *Switch:* `checkoutLimits.holds`, off  
*Done when:* a visitor over the limit reads when their hold ends, and everyone else can buy · *Tests:* T1-101

**P1-12 · Every order keeps the buyer's country and who owes the tax** · os · P0 · M · New. Serves the country part of app#353  
Old orders can't be repaired, and each country's rules ask for it later. *Builds:* C5: `buyerPlace` with what each source said, `taxRecord`, `buyerPlaceFrom()`, new CSV columns, `?buyerCountry=`, one fill for orders before, `fill-tax-records` with `tenant` (31-data 5.1)  
*Files:* os orders.model.ts, orders.service.ts:1595, 2185, and those named in C5  
*Covers:* M11 FL-28 data 1.16 · *Release 1:* 24 of 43 · *After:* P0-07, P1-01a · *Switch:* `recordTax` with `taxRuleVersion`, off, first of phase 1 to be turned on live  
*Done when:* card, Link and wallet each give a country; a parcel counts by where it goes, a download by billing; an untaxed US sale keeps its postal code; the rule that refuses countries still reads only the billing address · *Tests:* T1-18, 19

**P1-13 · An order remembers who sold it, by name and address** · os+sdk · P0 · M  
A shop renames itself, or changes hands. A receipt must go on naming who sold it that day, and that can't be worked out later. *Builds:* C54: `sellerAtSale` in `markPaid` and on the buyer's view; `legalName`, `business`, `address` on start and on `PUT WS/selling/contact`, which takes no email before P1-18 (422 `CONTACT_EMAIL_LATER`); `SELLER_DETAILS_NEEDED`; the invoice and the receipt read it. SDK: the prop `sellerDetails` on `SellerHome` and `StartSelling`, sent with the start  
*Files:* os sellers.model.ts, SM/sellers.service.ts:404, orders.service.ts:2185, invoices.service.ts:134, workspaces/selling/index.ts; sdk components/selling/{SellerHome,StartSelling}.tsx, `SellingApi`  
*Covers:* M76 M29 SB-05 C27 · *Release 1:* 25 of 43 · *After:* P1-12 · *Switch:* `sellerAtSale`, off, and only on once the app sends the details (P1-82a): before that no new seller could start  
*Done when:* name changed after the sale: receipt and invoice say the old one; goods without an address: refused with the fields; setting off: nothing asked, nothing written; the SDK's form with the prop starts a seller, without it as today · *Tests:* T1-105

**P1-14 · The sender knows who a mail is from, where a reply goes and what a stranger typed** · os · P0 · M  
A buyer's reply reaches the seller, and what people type stays plain text. *Builds:* C27 E2, E4, E6, E8, E10; `mailExcerpt()` of C11  
*Files:* os S/routes/v1/server/emails.ts, sendEmails.ts, send-policy.ts, S/utils/emails/  
*Covers:* R7.6 M54 B-01 B-70 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P1-01b  
*Done when:* typed words come out as one plain line; order links arrive untracked; today's mails are the same bytes · *Tests:* T1-80, 108

**P1-15 · Receipts go first when the day's emails run short** · os · P0 · S  
Receipts and codes come before news. *Builds:* C27 E8 `class`, E9: shares of the day, `email.near_limit`, `email.failed`  
*Files:* os services/email/send-quota.service.ts:117, send-policy.ts  
*Covers:* M54 R7.6 RI-10 L-02 L-07 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P1-14 · *Switch:* the plan's number  
*Done when:* news stops at 60%, useful mail waits at 80%, receipts and codes go on; a mail that failed for good says so once, without the address · *Tests:* T1-80

**P1-16 · The receipt and the order page know how it was paid, by when it ships and whom to write to** · os · P0 · M · New, ticks box 1 of os#3258  
The page can't show what BuildBase doesn't say, and a corrected contact never reaches old receipts. *Builds:* C27 part 1: `paidWith`, `shipBy`, `arriveBy`, `shipWithinDays`, `taxLines`, `seller`, `sellerAtSale`, `dispute`, `paymentProblem`; the receipt's fields; B-06 for each parcel; `lines[].returnPolicy` as sold  
*Files:* os orders.service.ts:2185, sellers.service.ts:404, shipments.service.ts, P/utils/commerce/orders.ts:116  
*Covers:* D26 B-01 B-06 B-07 B-30 B-47 FL-12 M85 C10 · *Waits for:* shipped products going live · *After:* P1-14 · *Switch:* optional fields  
*Done when:* a free claim has no `paidWith`, Link no last four; a second parcel is emailed; a corrected address shows on an old order; no answer holds a product picture · *Tests:* T1-11, 63, 126, 140

**P1-17 · A receipt's link shows less after a day, and the invoice goes by email** · os · P0 · M  
An older receipt link shows less, and the invoice goes by email. *Builds:* C27 `linkOrderView`, `INVOICE_BY_EMAIL`, `invoice/send`, B-24  
*Files:* os P/utils/commerce/orders.ts:607, S/routes/v1/guest/index.ts, invoices.service.ts  
*Covers:* M64 FL-20 B-24 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P1-10, 16 · *Switch:* `maskOrderLinks`, off  
*Done when:* the page of an older link shows only what is needed; signed in: all of it · *Tests:* T1-102

**P1-18 · The address buyers write to is confirmed by a code** · os · P0 · M  
The contact address is the seller's own inbox. *Builds:* C27 `PUT WS/selling/contact`, `/confirm`, `/resend`, S-39  
*Files:* os SM/sellers.service.ts:404, workspaces/selling/index.ts  
*Covers:* S-39 SS-15 D40 FL-01 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P1-16  
*Done when:* the person's own sign-in address counts at once; any other waits for its code, five wrong ones end it; receipts keep the old one meanwhile · *Tests:* T1-29, 106

**P1-19a · A receipt can be sent again to the same address, and the SDK knows it** · os+sdk · P0 · M  
A lost receipt is a lost purchase for a guest. The same SDK version carries what a refund needs (P1-25). *Builds:* C13: `WS/sales/{id}/receipt/resend` and `SRV/buyers/resend-receipts` with their limits, by the right of P1-09a; SDK: the button in today's order sheet, `seenRefunded` and a refund's state in `useRefundSale`, a new key after a refusal and the same after a lost answer  
*Files:* os routes/v1/server/commerce-buyers.ts, sales routes, buyer-by-email.service.ts; sdk `SalesApi`, sales components  
*Covers:* M46 D10 FL-20 C7 · *Release 1:* 37 of 43 · *After:* P1-09a, 25  
*Done when:* never another address; an unknown address gets the same answer; the fourth in a day is refused; a refund from an old screen is refused with the total of now · *Tests:* T1-08, 28, 83

**P1-19b · A buyer can ask for the receipt by its link, and everyone sees whether it arrived** · os · P1 · S  
A bounce told at once saves an order with a mistyped address. *Builds:* C13: the resend by order link and by staff; the receipt's state, sent, arrived or bounced, on the sale and on the buyer's own view  
*Files:* os routes/v1/server/commerce-buyers.ts, guest and sales routes, buyer-by-email.service.ts  
*Covers:* M46 D10 FL-20 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P1-10, 16  
*Done when:* a bounce shows within the hour, to the seller and on the order page · *Tests:* T1-28, 114

**P1-20 · An order's link can be replaced** · os · P0 · M  
An order can get a new link. *Builds:* C12 phase 1.  
*Files:* those named in C12  
*Covers:* M16 M55 FL-20 B-55 data 1.20 · *Waits for:* asked for · *After:* P0-15, P1-06, 19b · *Switch:* `replaceableOrderLinks`, off · *Alone:* yes, in two releases: first the code that reads versions, then the calls  
*Done when:* the old link is refused everywhere and the new one goes to the order's inbox alone · *Tests:* T1-99

**P1-21 · A site's own team can't pay on its own site** · os · P2 · S  
A site's team doesn't buy on its own site. *Builds:* C4  
*Files:* os orders.service.ts:1240  
*Covers:* M19 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P1-01b · *Switch:* `refuseTeamPurchases`, off  
*Done when:* a member signed in or as a guest is refused; a removed member and a free claim pass; a failed look-up lets the sale through · *Tests:* T1-20

**P1-22 · A seller finds any order by name, state, product or date, and exports all of them** · os · P1 · M  
Orders past the newest 1,000 can't be opened or refunded. *Builds:* C8, the seller's rows: `q`, filters, `counts` up to 1,000, `{ docs, next }`, export to 50,000, bookings by order and by start  
*Files:* os orders.service.ts:2904, order-schemas.ts:214, workspaces/sales/index.ts, registry.ts  
*Covers:* D37 M86 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P1-02, 03 · *Alone:* yes, after its index reads `succeeded` (P1-02)  
*Done when:* order 1,001 is found by number and by whole address; a star is plain text; a list from before keeps its page numbers; an editor gets 403 · *Tests:* T1-55, 118, 142

**P1-23 · A staff look at an order is logged before it is answered** · os · P1 · S  
The log is only worth something if nothing is shown without it. *Builds:* C28's route  
*Files:* os commerce-staff.ts, commerce-events.service.ts  
*Covers:* M43 M74 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P1-06  
*Done when:* the log made to fail answers 503 and no data; the address is masked until asked · *Tests:* T1-62

**P1-24 · Money and the bank ask for a person, not an agent** · os · P0 · M  
Money, exports and the bank ask for a person. *Builds:* C59 points 1 to 4; `end-agent-sessions` with `tenant`.  
*Files:* os S/routes/v1/auth/oauth2/utils.ts:717, services/auth/session.service.ts, routes/v1/public/index.ts:1736, S/middleWares/workspaceGuard.ts, new S/migrations/end-agent-sessions.ts  
*Covers:* M75 RI-12 M21 C22 · *Release 1:* 27 of 43 · *After:* P0-07, P1-01a · *Switch:* `personOnlyMoney`, off  
*Done when:* an agent reads and drafts, the person's own browser does the rest · *Tests:* T1-131

**BuildBase: refunds, disputes, closing, parcels**

**P1-25 · A refund can't be sent twice, and says when the money really went** · os · P0 · L · New, part of box 1 of os#3241  
Two people press at once, or an answer is lost, and money goes twice. And "refunded" is said days before it is true. *Builds:* C7: `seenRefunded`, `tellBuyer`, `saidBy`, `groupId`, `order.refund_settled`, `full` and `left`, goods, shipping and tax of each refund, no stock moved  
*Files:* os refunds.service.ts:995, 1687, order-schemas.ts:243, P/utils/commerce/orders.ts:219  
*Covers:* M40 M70 M90 FL-10 · *Release 1:* 32 of 43 · *After:* P1-04 · *Switch:* optional fields · *Alone:* two pull requests: `seenRefunded`, `order.refund_settled` and its words first, then goods, shipping and tax of each refund  
*Done when:* two presses with one `seenRefunded`: one refund, one 409; one's own press sent again answers the refund made; settled is told once; goods, shipping and tax add up to the cent · *Tests:* T1-23, 24, 25, 83, 116

**P1-26 · A refund that fails is not forgotten** · os · P0 · M · New, box 1 of os#3164; box 1 of os#3237 for orders  
A bank sends a refund back a week later. The buyer then has neither the file nor the money, and nobody hears. *Builds:* C7: `order.refund_failed`, `restoreAccessOnFailedRefund`, `feeKept`, `order.payment_mismatch` with `paymentProblem`; L-05 to our mailbox (`terms.supportEmail`), its words from 50 4.21 as a template of BuildBase  
*Files:* os refunds.service.ts:1577, orders.service.ts:2440, grants, emailTemplates/defaults.ts  
*Covers:* S-08 L-05 FL-10 C7 · *Release 1:* 33 of 43 · *After:* P1-25 · *Switch:* `restoreAccessOnFailedRefund`, off  
*Done when:* fails after a week: files open again, the seller has a row to act on; a payment that fits no order grants nothing and is told once · *Tests:* T1-25, 27, 96, 139

**P1-27 · The buyer hears about a refund once, from one email** · os · P0 · M · New, part of box 1 and box 2 of os#3241  
`order.refunded` emails nobody today. *Builds:* C7's table of messages: B-02, B-03, B-04, B-05, B-09, each its own switch. B-09's form "paid another way" comes with P1-41  
*Files:* os notifiers, emailTemplates/defaults.ts with the ids of 50 3.1: `order-refunded`, `order-partly-refunded`, `buying-refund-failed`  
*Covers:* B-02 B-03 B-04 B-05 B-09 FL-10 M70 · *Release 1:* 35 of 43 · *After:* P1-05, 26, 59a · *Switch:* `buyerRefundEmails`, off  
*Done when:* each case of the table sends one email in all; nothing says "refunded" before it settled; an order of two payments: one email with the sum · *Tests:* T1-23, 25

**P1-28 · Each bank dispute is a row of its own, for each order it touches** · os · P1 · M · New, ticks box 1 of os#3280  
A second dispute on one order replaces the first, and a seller can read neither. *Builds:* C3 part 1: one row per dispute and order, the copy on the order, inquiries that hold nothing, `dispute.updated`, the fill  
*Files:* os new model, refunds.service.ts:2153, 2189, registry.ts  
*Covers:* M10 M37 M68 FL-11 data 1.5 · *Waits for:* first dispute · *After:* P1-01b  
*Done when:* a cart of two orders makes two rows that add up to the charge; a late event of a closed dispute changes nothing; an inquiry leaves the refund open · *Tests:* T1-32, 34, 85

**P1-29 · A seller reads a dispute: its day, the facts to copy, a PDF** · os · P1 · M  
The answer to a bank is lost for want of a date and a delivery fact that we already hold. *Builds:* C3 part 2: `WS/disputes…`, `refresh`, facts and PDF, `answerBy` on the sale, the times a file was opened on the grant  
*Files:* os new S/routes/v1/public/workspaces/disputes/index.ts, dispute-evidence.service.ts:97, releases.service.ts:870  
*Covers:* M86 FL-11 SS-20 · *Waits for:* first dispute · *After:* P1-28  
*Done when:* soonest day first, read page by page; the facts name first, last and up to 20 openings, no address and no device; "Check again" reads Stripe at most 6 times an hour · *Tests:* T1-36, 117, 118

**P1-30 · A lost dispute gives the fee back, and a closed seller still opens Stripe's screens** · os · P1 · M  
Fair to the seller, and money keeps moving after a site closes. *Builds:* C3 parts 3, 4, 5: `payment_disputes`, `denied`, `feeReturn` with the hourly retry: a fan's share goes back always, Levuche's own fee by the setting  
*Files:* os seller-account.ts:347, sellers.service.ts:524, refunds.service.ts  
*Covers:* M24 SS-14 · *Waits for:* first dispute · *After:* P1-28 · *Switch:* `returnAppFeeOnLostDispute`, off  
*Done when:* lost gives each part back once though the event came twice, never more than is left; won calls nothing; closed opens payments, payouts, documents only · *Tests:* T1-33, 34, 41, 85

**P1-31 · What is still open at a seller, counted in one place** · os · P0 · M · New, covers the closing half of box 3 of os#3263  
Closing, "To do" and deleting an account all ask the same question. One answer keeps them from disagreeing. *Builds:* C2: `openItems` with its words, days and `yours`, `linesOwed` in one place, `sellerAbilities`, routes for owner, server and console  
*Files:* os new SM/seller-wind-down.service.ts, workspaces/selling/index.ts, and those named in C2  
*Covers:* M8 SS-21 SS-22 · *Waits for:* first closing · *After:* P1-03, 07b · *Switch:* `windDown`, off  
*Done when:* one open thing of each kind counts once; a small balance stops counting after 90 days, a fan's share after 180; `for=todo` leaves out what nobody must do · *Tests:* T1-37, 89, 137, 142

**P1-32 · A seller who sold can close, and can undo it for 30 days** · os · P0 · M · New, covers the closing half of box 3 of os#3263  
Deleting is the only way out today and cuts buyers off. *Builds:* C2 "At the press" 1 to 3, 6, 7 and "Undo": `startWindDown`, `undoWindDown`, `archivedFrom`, `letGoOfStaleCheckout`, `restore`  
*Files:* os new SM/seller-wind-down.service.ts, workspaces/selling/index.ts, items  
*Covers:* M8 FL-17 C6 · *Waits for:* first closing · *After:* P1-31 · *Switch:* `windDown`  
*Done when:* buying is refused at once and Stripe's open page ended; pressed twice, one event; an admin gets 403; a seller Stripe refused can close too; undo on day 30 gives each item the state it had, on day 31 not · *Tests:* T1-38, 39, 40, 88

**P1-33 · A close never forgets money it owes** · os · P0 · M  
Ten calls canceled on an empty balance are ten refunds nobody would remember. *Builds:* C2 "Money the close owes", steps 4 and 5, memberships that stay ended, the unused part; a fan of a closed program is paid without the least amount  
*Files:* os SM/seller-wind-down.service.ts, bookings.service.ts:1550, subscriptions.service.ts:2681, 3250  
*Covers:* M69 FL-17 M99 · *Waits for:* first closing · *After:* P1-32 · *Switch:* `windDown`  
*Done when:* ten refunds stand on the row before the first cancel, are sent once each when money comes, and the close can't end before; a member can't renew while it closes · *Tests:* T1-84, 90, 145

**P1-34 · The hourly pass ends closings on their day and reads every seller, closed ones too** · os · P0 · M  
The pass stops at 1,000 sellers and skips closed ones, so a late refund or dispute would be missed. *Builds:* C2 "The end" and "Stripe's missed events"; job rows of 30-api 7  
*Files:* os sellers.controller.ts:76, vendors/bullmq/queue/stripe/connectReconcile.ts:133, registry.ts  
*Covers:* M8 FL-29 data 1.3 data 1.8 M99 · *Waits for:* first closing · *After:* P1-33 · *Switch:* `windDown`  
*Done when:* 1,001 sellers are all read; closed at 180 days, not at 179; a stop half way is finished an hour later · *Tests:* T1-41, 49, 89, 137, 143

**P1-35a · A site or workspace that sold can't be deleted, and says why** · os+app · P0 · M  
A seller who sold can't simply disappear. Until closing exists, deleting is refused and our team helps by hand. *Builds:* C1 "Before closing exists", C43. App: `deleteSite` with `why: "sold"` and the words of SS-24, for agents too  
*Files:* os workspaces.controller.ts:1916, workspaces/selling/index.ts, orders.service.ts:1010, erasure.service.ts:914, account-deletion.service.ts, block.service.ts:115; app SITE/actions.ts:82, delete-site.tsx, settings/page.tsx, src/lib/delete-site.ts, src/lib/agent/manage-actions.ts:370  
*Covers:* FL-18 D1 C43 SS-24 SS-25 M94 · *Release 1:* 28 of 43 · *After:* P0-23, P1-01a · *Switch:* `windDown`, which until P1-31 does this and nothing else. On only when P0-23 and P1-66 are live too: `why: "sold"` reads the day they write · *Alone:* BuildBase first, then the app  
*Done when:* never sold deletes as today, its open Stripe page ended first and its products untouched, for the site can come back for 30 days; Stripe silent: nothing is deleted; sold: no Delete, a call by hand is refused, nothing changed, "write to us" stands there · *Tests:* T1-110, 136

**P1-35b · Deleting a workspace that sold closes it instead** · os · P0 · S · New, ticks half of box 1 of os#3274  
From here on "delete" has a way out for a seller who sold. *Builds:* C1 case 3: `closeSelling`, `closeCommerceForDeletedWorkspace`; C2 `close-abandoned`; the read-only list of orphans  
*Files:* os workspaces.controller.ts:1916, erasure.service.ts:914, commerce-sellers.ts, new script  
*Covers:* FL-18 D1 C2 data 1.7 · *Waits for:* first closing · *After:* P1-32 · *Switch:* `windDown`  
*Done when:* sold answers 409, then closes with `closeSelling`; `close-abandoned` takes only a seller whose items are all archived; each write made to fail leaves nothing for sale · *Tests:* T1-47, 110

**P1-36 · An owner may leave when no buyer waits for anything** · os · P0 · M · New, ticks the rest of box 1 of os#3274  
Nobody can be made to keep an account half a year for a dispute that may never come, and nobody may leave a paid order behind. *Builds:* C1 "What blocks", "When it starts", "An owner with a team", "No living owner"  
*Files:* os account-deletion.service.ts:176, 212, erasure.service.ts:851  
*Covers:* FL-18 SS-25 · *Waits for:* first closing · *After:* P1-35b · *Switch:* `windDown`  
*Done when:* nothing closes at the press; "Keep my account" on day 2 costs nothing; the close starts on the day; admins stay and open the bank screens · *Tests:* T1-48, 87, 88

**P1-37 · A buyer who leaves stops paying, and hears what stands in the way** · os · P1 · M · New, box 2 of os#3263 stays open there  
A buyer who leaves stops paying. *Builds:* C19: `GET ME/deletion` with every count, `sellingWorkspaces`, the end of memberships; a list of today's cases, read only  
*Files:* os account-deletion.service.ts:368, 520, user-deletion.service.ts, and those named in C19  
*Covers:* FL-19 · *Waits for:* memberships going live · *After:* P1-36 · *Switch:* `endMembershipsWithBuyer`, off  
*Done when:* set to end isn't charged again; Stripe down on the day keeps the person until it works · *Tests:* T1-48, 73

**P1-38 · A seller says a parcel will be late, and the buyer chooses** · os · P0 · M  
The law on mail orders gives the buyer a choice. Without it goods can't open in production. *Builds:* C30: `POST …/late` with `see`, the buyer's `answer`, both under the shipping lease, B-08, B-23  
*Files:* os new SM/late.service.ts, shipments.service.ts, sales, guest and me routes  
*Covers:* M57 D24 B-08 B-23 FL-12 FL-08 SB-05 · *Waits for:* shipped products going live · *After:* P1-16 · *Alone:* yes. Before `physical` opens in production  
*Done when:* "Cancel" and "Mark sent" at once, 50 times: never both; an older tab is refused; `see` writes nothing · *Tests:* T1-94, 148

**P1-39 · A second or long delay that nobody answers sends the money back** · os · P0 · S  
The one clock of the plan that moves money, because the law asks for it (M57). *Builds:* C30 "Silence" in the hourly pass, fixed refund id, the form of B-08 that says what silence means  
*Files:* os SM/late.service.ts, connectReconcile.ts:133  
*Covers:* M57 M13 FL-12 · *Waits for:* shipped products going live · *After:* P1-38  
*Done when:* first notice, 20 days: waits; first, 45 days: canceled on day 30 after the ship-by day; "I'll wait" stops it; a refused refund is tried again, one in the end · *Tests:* T1-95

**P1-40 · A parcel can be mended: a wrong number, sent by mistake, come back** · os · P1 · M  
Today a typed number stays wrong for ever and a parcel that came back is the end. *Builds:* C52: change tracking, `undo-sent`, `resend`, all under the lease; `shipment.sent`, so B-06 goes for each parcel  
*Files:* os shipments.service.ts, shipping-schemas.ts, P/utils/commerce/shipping.ts:978  
*Covers:* SS-09 FL-12 B-06 · *Waits for:* shipped products going live · *After:* P1-16  
*Done when:* undo after 23 hours works, after 25 not, after a carrier's scan not; a second parcel isn't charged; undo and the buyer's cancel at once: never both · *Tests:* T1-125, 141

**P1-41 · A to-do nobody can do may be put away, without changing a total** · os · P1 · S  
A refund to a closed card stays red for ever, and a red number nobody can clear teaches people to ignore it. *Builds:* C53: `settled-outside` for a refund and for a sale, its way back, `order.settled_outside` with B-09 in its form "paid another way", `fraud-warning/leave`; sets `canSettle`, which draws the button in S-08  
*Files:* os refunds.service.ts, fraud.service.ts, workspaces/sales/index.ts  
*Covers:* SS-01 B-09 S-08 · *Waits for:* first dispute · *After:* P1-27  
*Done when:* the row goes, no sum changes; pressed on a refund that works: 409; an agent: 403 · *Tests:* T1-124, 147, 150

**P1-42 · The rest of a deposit is charged when the work is there** · os · P0 · M  
The rest of a deposit is charged when the work is there. *Builds:* C60: `NOT_READY`, `chargeRest`, the end of the 7 days with and without delivery  
*Files:* os P/utils/commerce/parts.ts:146, SM/parts.service.ts:806, orders.service.ts  
*Covers:* M58 FL-14 SS-10 B-02 · *Waits for:* custom work going live · *After:* P1-25 · *Switch:* `depositAfterDelivery`, off  
*Done when:* charge before delivery: 409, the card untouched; delivered and refused: 7 days, named; nothing delivered: the deposit goes back once · *Tests:* T1-115

**P1-43 · Sellers near the numbers for large sellers are counted** · os · P1 · S  
US law asks platforms to know them from 200 sales on. Counting can't start late. *Builds:* C61: the hourly count, `inform`, L-08, its staff call  
*Files:* os new SM/large-sellers.service.ts, sellers.model.ts, commerce-staff.ts  
*Covers:* L-08 FL-28 M96 · *Waits for:* shipped products going live · *After:* P1-06 · *Switch:* `largeSellerCheck`, off; on before `physical` in production  
*Done when:* L-08 once at 150 sales and $4,000; $10 sales alone never; Canada doesn't count · *Tests:* T1-130

**P1-44 · An erased buyer is gone everywhere** · os · P0 · L  
What belongs to an erased buyer goes with them. *Builds:* the list of every place that can hold a person (31-data 9.3 row 9), 8.4's fixes, the row in `marketplace_erasures` (4.20), `scrub-erased-leftovers` with `tenant`  
*Files:* os erasure.service.ts:257, 635, grants.service.ts, email history, webhook logs, new model (4.20), new S/migrations/scrub-erased-leftovers.ts  
*Covers:* C21 M23 M82 FL-19 data 1.6 · *Release 1:* 29 of 43 · *After:* P0-07, P1-04 · *Switch:* `revokeOnErasure`, off, for the files part. It needs nothing but this package and is turned on in Release 1 · *Alone:* three pull requests: the list of 31-data 9.3 row 9 with the test that reads the models (DA-21), the fixes with the search test (DA-12, which would be red before them), the run for the past (DA-13)  
*Done when:* one buyer with every kind of row, erased: the whole test database holds no email, name or street; a new field nobody listed turns the test red · *Tests:* DA-12, 13, 21

**P1-45 · Our side is told when a buyer was erased, and forgets them too** · os+app · P0 · M  
Levuche keeps what a buyer wrote with a tip. It must go when the buyer goes, and nobody can work out later whom we missed. *Builds:* C34 as far as Release 1 goes: the event `buyer.erased` for the rows of P1-44, those that waited too, and `GET SRV/erasures`. App: `eraseOrders()` from the webhook in a branch of its own, the work first and our row last; `erase-again` on P0-08's list, for the day of a restore and for erasures from before the tick (31-data 7.2, step 7): it reads our archive and `GET SRV/erasures`, and never stops at a row `evt_erased_…`. `service-files/` comes with custom work, the hourly look with P1-70  
*Files:* os SM/erasure.service.ts, new S/routes/v1/server/commerce-erasures.ts; app LIB/erase-orders.ts, src/app/api/webhooks/buildbase/route.ts, scripts/erase-again.mjs, .github/workflows/data-script.yml  
*Covers:* C34 C46 M66 M82 FL-19 data 1.4 · *Release 1:* 31 of 43 · *After:* P0-26, 40, P1-05, 44 · *Switch:* the event is ticked on dev at I1-03, live at I1-08, after 0097 and this branch are there  
*Done when:* one erasure of 1,200 orders is three events; the list answers what they said, no address in either; a tip's words are gone and the order's proof stays; the write of our list refused: 500, and the next try finishes; an erasure from before the tick, and one whose row stands though its words came back, are both worked by `erase-again` · *Tests:* T1-92, DA-18

**P1-46 · An agent can read and draft, never press what moves money or closes a site** · os · P0 · M  
One test walks every route and every role. *Builds:* `requirePerson()` on every line marked A of 30-api 9.2; the matrix test over all routes and roles  
*Files:* os S/middleWares/workspaceGuard.ts, routeScope.ts:355, new permissions-matrix.test.ts  
*Covers:* M21 M75 C22 C59 · *Waits for:* first closing · *After:* P1-32 · *Switch:* none, listed in the changelog  
*Done when:* each kind of agent sign-in gets 403 on each A line; a route missing from the table fails the test · *Tests:* T1-38, 131

**BuildBase: emails to the seller, calls**

**P1-47a · A seller hears of a sale, a refund that failed and a bank dispute, once each** · os · P0 · M · New, serves app#443 and box 3 of os#3267  
A creator learns of a sale today only by looking, and a bank's deadline passes unseen. Three emails, one sender, one row each. *Builds:* C6: audience, claim, the order read again, `sellerNoticeSkipTypes`; events `selling:sale` (S-01), `selling:refund_failed` (S-08), `selling:dispute` (S-20 with the day Stripe names and Stripe's own address of that dispute as its button); names cut by `mailExcerpt()` (C11)  
*Files:* os services/email/notification.service.ts, constants/system-events.ts:1026, notifiers in system-event-emitter.service.ts, emailTemplates/defaults.ts  
*Covers:* M9 M94 FL-02 FL-11 D6 D5 · *Release 1:* 36 of 43 · *After:* P0-17, P1-05, 26 · *Switch:* `sellerNotices`, off, and a switch for each event  
*Done when:* owner and one admin get one each, an editor none; the event three times, one email; S-20 names day, time and zone; S-01's button opens the list of orders (40-infra 6.6), and no button leads to a screen that isn't there · *Tests:* T1-21, 135

**P1-47b · Each person chooses their selling emails, and our own side asks who reads them** · os · P0 · S · New, serves app#443 and box 3 of os#3267  
The three emails exist. What is left are the choices and the call our own notices need. *Builds:* C6: `GET` and `PUT …/notifications`, `notice-readers` for our side  
*Files:* os services/email/notification.service.ts, constants/system-events.ts:1026, new routes, and those named in C6  
*Covers:* M9 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P1-14 · *Switch:* `sellerNotices`, off  
*Done when:* off is respected, a locked one answers 422; an event the console switched off stops only itself · *Tests:* T1-21

**P1-48 · Busy days bring one sum, and each person has their own choices** · os · P1 · S  
Thirty-two sales in an hour are thirty-two emails nobody reads. *Builds:* C6: the hour's and day's sum, `PUT …/notices`, what can't be turned off  
*Files:* os SM/seller-notices.service.ts, workspaces/selling/index.ts  
*Covers:* M9 S-01b S-01c SS-23 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P1-47b · *Switch:* `sellerNotices`  
*Done when:* 32 sales in an hour: 30 and one sum; one admin's off stops only theirs; a locked notice answers 422 · *Tests:* T1-22

**P1-49 · Emails for a parcel to send, to the seller** · os · P0 · S  
A parcel nobody knows of is sent by nobody. *Builds:* C6 rows `selling:to_do`, `selling:to_do_due`: S-02, S-02b by `shipBy`, not while a real dispute holds the money. S-01 came with P1-47a  
*Files:* os notifiers in system-event-emitter.service.ts, emailTemplates/defaults.ts, shipping job  
*Covers:* FL-12 · *Waits for:* shipped products going live · *After:* P1-16, 48 · *Switch:* `sellerNotices`, and a switch for each event  
*Done when:* each row's "Not sent" cell sends none; a parcel under a real dispute asks nobody to send it; custom work sends no S-01 · *Tests:* T1-21, 63, 126

**P1-50 · Emails for a call and a refund, to the seller** · os · P0 · S  
Who moved a call, and that money went back, is what the other people on the site need to hear. *Builds:* C6 rows `selling:booking` to `selling:refund_by_levuche`: S-03, S-03b, S-03c, S-03d, S-07, S-36. S-08 came with P1-47a  
*Files:* os notifiers in system-event-emitter.service.ts, emailTemplates/defaults.ts  
*Covers:* FL-10 FL-13 D6 S-07 S-36 · *Waits for:* calls going live · *After:* P1-48 · *Switch:* `sellerNotices`, and a switch for each event  
*Done when:* who pressed isn't told; S-07 goes when the money settled; an overlap is told as one · *Tests:* T1-21

**P1-51 · Emails for a dispute, a payout and what Stripe needs, to the seller** · os · P0 · M · New, part of os#3232 and box 3 of os#3267  
A bank's deadline passes unseen, and money is lost for it. *Builds:* C6 rows from `selling:dispute` to `selling:bank_changed` but S-20, which came with P1-47a; new `seller.bank_changed`, `bankLast4`  
*Files:* as P1-49, plus the Stripe account events  
*Covers:* C3 D5 S-20 S-21 S-23 S-24 S-30 S-31 S-32 S-33 S-34 S-37 FL-11 · *Waits for:* first dispute · *After:* P1-29, 48 · *Switch:* as P1-49  
*Done when:* S-21 stays home once answered and names day, time and zone; lost names the fee only when it went back; the bank event is seen on dev or its row is taken out · *Tests:* T1-33, 35

**P1-52 · A buyer gets everything back when the seller moved the call** · os · P1 · M  
The rule a buyer agreed to was for another time. *Builds:* C36: `lastMovedBy`, `bookingChangeProblem`, `refundDue`, `bookingActions` in os and SDK, B-31 to B-34  
*Files:* os bookings.model.ts, bookings.service.ts:1505, 1517, 1770  
*Covers:* M41 M40 B-31 B-32 B-33 B-34 FL-13 FL-08 · *Waits for:* calls going live · *After:* P1-50 · *Switch:* `cancelAfterSellerMove`, off; its words go live with it  
*Done when:* no-refund rule or window closed, seller moved: full refund until it starts; the buyer then moves it: the rule is back; setting off: as today · *Tests:* T1-64, 65

**P1-53 · A changed meeting link reaches whoever has a call soon** · os · P1 · S  
A new link typed an hour before the call is read by nobody. *Builds:* C36 "Another way to join" and "Clock rules change": `joinChanged`, `startLocal` with its nightly step  
*Files:* os items.service.ts, bookings.service.ts, new nightly job  
*Covers:* B-33 FL-13 · *Waits for:* calls going live · *After:* P1-52  
*Done when:* saved twice, one email; a call next week gets none; a country that drops summer time moves the call and counts as nobody's move · *Tests:* T1-66, 97

**SDK, design, ui**

**P1-54 · SDK release: closing, disputes, notices and what a person may do** · sdk · P0 · M  
The dashboard uses the SDK, so each new answer needs its method in the same week. *Builds:* `SellingApi` (open items, close, notices, contact), `DisputesApi`, `sellerAbilities`, `bookingActions`, `agent` in the session, permission names  
*Files:* sdk/src/lib/commerce/*, src/lib/commerce/orders.ts:236, hooks, CHANGELOG.md  
*Covers:* C1 C2 C3 C6 C27 C36 C54 C59 · *Waits for:* first closing · *After:* P1-18, 30, 34, 37, 52  
*Done when:* both copies of `sellerAbilities` answer the same table; an app on the last version sees no change

**P1-55 · SDK release: refunds, parcels, links, deposits and search** · sdk · P0 · M  
Orders are the busiest screen. Its calls come in one release, so the dashboard changes once. *Builds:* `SalesApi` (filters, refund fields, late, parcels, settled outside, receipt, link, `chargeRest`), `OrdersApi` (late, link, invoice)  
*Files:* sdk/src/lib/commerce/*, hooks, CHANGELOG.md  
*Covers:* C7 C8 C12 C13 C27 C30 C52 C53 C60 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P1-17, 20, 22, 39, 40, 41, 42  
*Done when:* types match recorded answers; an app on the last version sees no change · *Tests:* T1-138

**P1-56 · SDK release: product form, Stripe frames in dark, and the delete-account list** · sdk · P1 · M · New, takes the BuildBase boxes of app#1280  
Three parts we show but don't draw. *Builds:* `onDirtyChange` (C50), `paymentId` and `selling.connectAppearance` with `update()` (20-design 6.2), `workspaceHref`, booking buttons' names, tip and free-form fixes  
*Files:* sdk/src/components/selling/*, providers/workspace/ui/DeleteAccountSection.tsx, components/bookings/SellerBookings.tsx:469  
*Covers:* F8 D36 D44 SS-25 · *Waits for:* asked for · *After:* P1-37  
*Done when:* the frame changes with the theme; a typed 1 stays 1; "Move" is named "Move" · *Tests:* T1-69, 75

**P1-57 · One email shell, a list of every template, and the checks that read it** · design · P0 · M  
Forty emails are coming. A script must find an empty line or a leaked key before a buyer does. *Builds:* 50-messages 7.1 and 7.4: `index.json`, `check.py`, `hero: none`, the sold-by line; boards `CloseSiteFlow`, `OrderPageFlow`  
*Files:* design/brand/email/html/build.py, check.py, content/index.json, design/canvas/  
*Covers:* M51 B-01 B-11 B-26 B-28 B-42 B-46 B-51 B-52 S-14 S-22 S-25 A-11 · *Waits for:* shipped products going live · *After:* P0-17  
*Done when:* each check of 7.4 fails on a planted fault; ids marked "no email" have no template

**P1-58 · The words of phase 1's emails to buyers** · design · P0 · M  
Words live in one place and go to BuildBase from there. First the ones a buyer reads. *Builds:* 50-messages 4.1, 4.4 to 4.6, 4.13 (phase 1 rows): B- rows but B-02, B-03, B-09, which came with P1-59a; A-02  
*Files:* design/brand/email/html/content/*.md  
*Covers:* every message of the phase · *Waits for:* shipped products going live · *After:* P0-18, P1-57 · *Switch:* each template's event  
*Done when:* every phase 1 id has HTML, text and an example; each variant was sent on dev and read in light and dark mail apps · *Tests:* T1-80

**P1-59a · The words of Release 1's six emails** · design · P0 · S  
Six emails nobody sends today: three to the buyer about a refund, three to the seller. *Builds:* 50-messages: B-02, B-03, B-09 without its form "paid another way", S-01, S-08, S-20 in HTML and text, each file named by its id in 50 3.1. Two of them hold a block that nobody switches on in Release 1, `canSettle` (S-08) and `hasFacts` (S-20), so that they needn't be saved twice. `build.py` learns the blocks for choices (50 1.11). They are saved as templates in I1-03: before P1-27 and 47a BuildBase knows none of their ids  
*Files:* design/brand/email/html/content/*.md, build.py  
*Covers:* B-02 B-03 B-09 S-01 S-08 S-20 · *Release 1:* 34 of 43 · *After:* P0-17 · *Switch:* each template's event  
*Done when:* each opens right full and with every field missing, on a phone and in dark; no block became a paragraph of its own; no word but 50's · *Tests:* T1-80

**P1-59b · The words of phase 1's other emails to sellers and to our team** · design · P0 · M  
Nineteen notices that say one thing each: what happened, and what to do by when. *Builds:* 50-messages 4.11, 4.14, 4.15, 4.17 (phase 1 rows), L- rows of phase 1  
*Files:* design/brand/email/html/content/*.md  
*Covers:* every message of the phase · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P0-18, P1-57, 59a · *Switch:* each template's event  
*Done when:* as P1-58, for these ids · *Tests:* T1-80

**P1-60 · Order page parts: what was paid, a day to act by, help, one line of news** · ui · P1 · M  
The order page must say what a receipt says, and what the buyer can do until when. *Builds:* `OrderPaid`, `OrderDeadline`, `OrderHelp`, `SiteNotice` (20-design 4.3)  
*Files:* ui/src/molecules/{order-paid,order-deadline,form-notice}.tsx, organisms/order-help.tsx  
*Covers:* D26 SB-05 · *Waits for:* asked for · *After:* P0-30, 31  
*Done when:* a story for each state; drawn without a script; the last day counts hours, never "0 days" · *Tests:* T1-10

**P1-61 · A form's errors are found by everyone, and "sold out" is said before the press** · ui · P1 · M  
An error loads the form at the top with no word, and a sold-out card still has a button. *Builds:* `FormErrors`, the ticks and lines of SB-01, tax and sold-out words in six languages, `wrap` for buttons that hold a name  
*Files:* ui/src/molecules/form-errors.tsx, atoms/button.tsx, organisms/checkout.tsx, system/words/*.ts  
*Covers:* D35 D20 D19 SB-01 F12 · *Waits for:* asked for · *After:* P1-60  
*Done when:* the list has the focus and each line leads to its field; six languages have the same keys; a name of 60 letters breaks inside its button · *Tests:* T1-02, 06

**Levuche/app**

**P1-62 · The dashboard's new parts: timeline, deadline, money lines, open items, steps** · app · P1 · M  
Eight screens need them. Built once, they read as one. *Builds:* 20-design 4.3, `app-ui` column of phase 1, `CursorPager`, `wrap`, `TryAgain`, gallery entries; lint rule 16's test  
*Files:* UIK/{timeline,deadline-line,person-line,money-line,order-number,open-items-list,step-list,form-errors}.tsx, DT/table-controls.tsx, CMP/try-again.tsx, names-in-buttons.test.ts  
*Covers:* F25 D34 M86 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P0-35  
*Done when:* each part in the gallery in both themes with no accessibility finding · *Tests:* T1-118

**P1-64 · An email stop belongs to the seller, whatever the site's address** · app · P0 · S  
A buyer's stop holds for the seller. *Builds:* 31-data 4.3 and step 1.12  
*Files:* LIB/buyer-key.ts, buyer-key.test.ts, env.ts  
*Covers:* M25 RI-09 I1-05 data 1.12 · *Waits for:* asked for · *After:* P0-40 I1-05  
*Done when:* one address gives one key for a seller at every site address; a hash of the old kind still matches; without the secret nothing is sent; stop, yes, stop: no email, by an old and a new link · *Tests:* T1-17

**P1-65 · At 3 GB: the selling tables get a database of their own** · app · P2 · M  
A runbook with its script, not a job of today. What is written once for ever is written the same way in both. *Builds:* 31-data 5.7 and 40-infra 4.7: `scripts/selling-schema.mjs`, `scripts/copy-selling.mjs` with copy, `--compare`, `--old-in-new`, `--back`, the binding `SELLING_DB`, the folder `migrations-selling/`, `sellingDb()` answers the new one; the one short stop, dev first  
*Files:* LIB/db.ts, scripts/{selling-schema,copy-selling}.mjs, migrations-selling/, both wrangler files, deploy.yml, backup.yml  
*Covers:* M7 M67 M93 RI-20 data 1.18 · *Waits for:* 3 GB of data · *After:* P0-09, 40 · *Switch:* none on purpose: the release is the switch. Way back: `copy-selling --back` · *Alone:* no. Only by 31-data 5.7's steps, with selling off for minutes. From its start until the old tables are gone nothing else goes to `main`  
*Done when:* every table `same`; one changed letter is found by table and key; order pages open while selling rests

**P1-66 · Every order knows its page, its version and the texts agreed to** · app · P0 · M  
Nothing says which page sold it, and old orders can't tell later. *Builds:* C44: `order_origins`, `metadata` in the checkout body, `noteFirstOrder`, `seller_id` and `text_hash` on every yes, also on a free claim answered by email. Its repair from `metadata` can come any day later (P1-69): BuildBase keeps it on the order  
*Files:* SW/buy.ts keep(), LIB/order-origins.ts, records.ts, service-orders.ts, tips.ts  
*Covers:* M11 M25 data 1.13 · *Release 1:* 38 of 43 · *After:* P0-40, P1-09a · *Switch:* sends `metadata` only once P1-09a is live there · *Alone:* yes, in that order  
*Done when:* press twice, one row; the database down at that step still lets the buyer pay; deposit, call, tip and free each have one · *Tests:* T1-57, 58

**P1-67 · A seller's policy is kept as it was at the first order that showed it** · app · P1 · S  
The buyer's proof is the seller's text of that day. It can hold a home address, so it is kept only when something was sold under it. *Builds:* C45, a seller's texts: `policies/<hash>.json` with `policy-v1`, the fill for orders made before, `removePolicyText`  
*Files:* LIB/order-origins.ts, src/lib/text-archive.ts, scripts/backfill-origins.mjs, src/lib/delete-site.ts  
*Covers:* M81 M52 data 1.14 SB-13 · *Waits for:* first closing · *After:* P1-66  
*Done when:* published five times: no copy; the first order: one; a site that never sold leaves none after its purge; a removed text leaves its hash · *Tests:* T1-109

**P1-68 · BuildBase's events are kept once, and our own notices have one row each** · app · P0 · M · Change app#443  
A repeat must do nothing and a failure must be tried again. *Builds:* C46: the work first and each step safe to repeat, the row last; our own notices claimed in `notices` (0099); one reader helper over C6's `notice-readers`, `email-templates.ts`  
*Files:* src/app/api/webhooks/buildbase/route.ts, src/lib/selling-events.ts:36, src/lib/notices.ts  
*Covers:* M66 M83 data 1.15 I1-06 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P1-47b · *Alone:* yes, before any screen of closing  
*Done when:* the same id twice, one row; an unknown name answers 200; a handler that throws answers 500 with no row and works the second time; an event of an old seller finds its site by seller; a removed admin gets nothing · *Tests:* T1-59, 91

**P1-69 · An hourly job finds what an event missed** · app · P0 · M  
Without it one lost call means custom work nobody starts. *Builds:* C51: `job_state`, orders by change from its place, origins, yeses, first orders, service work; its line of counts and alert  
*Files:* SW/selling-catch-up.ts, LIB/selling-work.ts, worker.ts, wrangler.jsonc cron :25  
*Covers:* RI-11 FL-29 M66 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P1-09b, 68 · *Switch:* the cron line  
*Done when:* a lost paid event is written within the hour with its notice; 12,000 changes are worked in three runs, each once; it dies in page 7 and goes on at page 7; a second part refund isn't taken for the first · *Tests:* T1-42, 58, 60, 93

**P1-70 · The hourly job also keeps closings, contacts and erasures in step** · app · P1 · S  
What BuildBase knows and we missed, or we know and BuildBase missed, is set right without a person. *Builds:* C51 "Then": closings against `windDown`, `links.storeUrl`, the seller's contact, `GET SRV/erasures`, the policy copies  
*Files:* SW/selling-catch-up.ts, LIB/closing-sync.ts, erasures.ts  
*Covers:* C34 C24 M82 FL-19 FL-29 · *Waits for:* first closing · *After:* P1-07b, 69  
*Done when:* a missed erasure removes our rows the same night; a wrong store address is mended; one part failing leaves the others · *Tests:* T1-42, 60

**P1-71 · A site can carry the day it closed, and the database holds the rule** · app · P0 · M  
An old tab, an agent or a bug must not put a closing site back on sale. So the table itself refuses. *Builds:* `0095_close_site.sql`, `0096_report_reasons.sql`, `noteFirstOrder` in full, every publish and "back online" refuses  
*Files:* migrations/0095_close_site.sql, 0096_report_reasons.sql, src/lib/sites.ts, publish and agent actions  
*Covers:* M30 M31 data 1.10 FL-18 · *Waits for:* first closing · *After:* P1-128  
*Done when:* an old tab can't publish; a site Levuche took down can't be put back by its owner; nobody can claim the address of a site that sold; reports read as before · *Tests:* T1-46, 111

**P1-72 · Closing a site: our side of the press, the undo and the end** · app · P0 · M  
BuildBase stops the sale; the pages, the address and the words are ours. *Builds:* C43: `closeSite`, `undoClose`; `seller.closing`, `.reopened`, `.closed` read what is true now; a late order wakes a deleted site and `close-abandoned` finishes it  
*Files:* LIB/closing.ts, SITE/actions.ts:82, src/lib/{delete-site,handle}.ts, selling-events.ts  
*Covers:* M8 M30 M31 D1 FL-17 FL-18 data 1.11 C46 · *Waits for:* first closing · *After:* P1-54, 70, 71 · *Switch:* `CLOSING`, off live  
*Done when:* our second write made to fail is finished within the hour; an event delivered late never closes a site its owner reopened; a Stripe page left open can't be paid on a site that is gone · *Tests:* T1-38, 40, 42, 91, 110, 111

**P1-73 · The nightly clean-up asks before it removes a deleted site** · app · P1 · S  
A site with a press but no sale would be kept for ever, with its owner's data, or a sale we don't know of would be lost. *Builds:* 31-data 5.2, the two reads of phase 1, moved from the dashboard's page into the 03:00 job  
*Files:* SW/worker.ts, src/lib/delete-site.ts, SITE/page.tsx:126  
*Covers:* M31 FL-17 FL-18 · *Waits for:* first closing · *After:* P1-72 · *Alone:* yes  
*Done when:* never pressed: gone; pressed and never sold: asked, one a night, then gone; an order nobody noted: kept and marked; no answer: nothing goes · *Tests:* T1-112

**P1-74 · Selling screens stay open when a site can't sell, and the menu says its real names** · app · P0 · M  
The day Stripe pauses a seller, their orders and refunds disappear. Nothing else may ship before this. *Builds:* 11 sections 0.1, 0.2, 0.4 and 1: `stage.ts`, gate, banners, menu, redirects for ever  
*Files:* LIB/stage.ts, menu.ts, tabs.ts, SEL/screen.tsx, layout.tsx, load.ts, selling-menu.tsx, shell-places.ts, docs/ROLES.md  
*Covers:* D4 D15 D17 D33 F24 M1 M87 M63 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P0-23, 35 · *Alone:* yes, first screen of phase 1  
*Done when:* for each stage and role the menu and each address answer as 11's tables; a paused seller refunds; old addresses land on the new ones · *Tests:* T1-52, 74

**P1-75 · Selling's screens fit beside two menus** · app · P1 · M  
At 1024 both menus leave 512 pixels, and a screen that asks the window for its width draws two columns there. *Builds:* 20-design 4.7: `@container` in `SellingFrame`, tables that stack by their own room, lint rule 17  
*Files:* SEL/screen.tsx, layout.tsx, UIK/app-ui.css, SEL/page.tsx, eslint.config.mjs, e2e/layout.spec.ts  
*Covers:* F22 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P1-74  
*Done when:* at 1024 and 1280 with both menus open the main column is 280 or more and nothing scrolls sideways; `stack` tables looked at by a person · *Tests:* T1-74

**P1-76 · One order has a page of its own** · app · P0 · L  
A sale, its call and its work are three screens that don't know each other. *Builds:* SS-09 parts 1, 2, 6, 9, 10, `one-order.ts`; redirects from the sheet  
*Files:* SEL/orders/[orderId]/{page,next,bought,buyer,agreed,happened}.tsx, LIB/one-order.ts  
*Covers:* D38 D42 F18 F17 M76 M83 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P1-54, 55, 62, 75  
*Done when:* every type and state of SS-09 is drawn; a part that can't load says so and the rest stays; another site's order is "not found" · *Tests:* T1-56, 82, 114

**P1-77 · An order's call and its custom work stand on its page** · app · P0 · M  
A sale, its call and its work are three screens that don't know each other. *Builds:* SS-09 parts 3 and 4, redirect from `/requests/<id>`  
*Files:* SEL/orders/[orderId]/{work,booking}.tsx, today's parts moved in  
*Covers:* D38 FL-13 FL-14 B-46 SS-09 · *Waits for:* custom work going live · *After:* P1-76  
*Done when:* a call and a service order do everything there that they did before; old addresses land on the right part · *Tests:* T1-56, 127

**P1-78 · Parcels on the order page: send, mend, send again, say it's late** · app · P0 · M  
A wrong number, a parcel that came back and a delay each need one clear press. *Builds:* SS-09 part 5 with C30's form that says what silence means, C52, the way to add stock back  
*Files:* SEL/orders/[orderId]/{shipping,late,mend-parcel}.tsx, selling-copy/orders.ts  
*Covers:* C30 C52 M57 M90 FL-12 D24 SS-09 · *Waits for:* shipped products going live · *After:* P1-76 · *Switch:* `physical` type, dev only  
*Done when:* the form names the day silence would cancel; "sent by mistake" is offered for a day; "canceled by the buyer" beats an old tab · *Tests:* T1-63, 94, 95, 125

**P1-79 · Refunding from the order page says what happens before and after** · app · P0 · M · Change app#187 (its refund lines move here)  
Money sent twice or without a word is the worst mistake a screen can allow. *Builds:* SS-09 part 7: whole or part, shipping picked, tax of it, consequence line, tell the buyer, 409 with who, "is being sent" until it settled, a new key after a refusal  
*Files:* SEL/orders/[orderId]/money.tsx, refund.tsx, SEL/actions.ts, selling-copy/orders.ts  
*Covers:* C7 FL-10 M21 M70 M90 · *Waits for:* ten refund emails · *After:* P1-76  
*Done when:* two people at once: one refund, the other reads who; after a refusal Try again really tries; an inquiry of the bank still offers the refund; an agent's session is refused · *Tests:* T1-23, 24, 25, 34, 83, 116, 138

**P1-80 · Orders can be searched, filtered and exported past the first thousand** · app · P1 · M  
The table holds only the newest 1,000 in the browser. *Builds:* SS-08, server list, counts, CSV with the same filters  
*Files:* SEL/orders/page.tsx, orders-table.tsx, and those named in SS-08  
*Covers:* D37 F17 C8 M86 F25 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P1-76  
*Done when:* order 1,001 opens from a search; the file holds what the filter shows; a cut file says so · *Tests:* T1-55, 118, 119

**P1-81 · A live product that stops selling is noticed and told** · app · P0 · M  
Only buyers see "Not taking orders right now". *Builds:* C50: `liveSellingProblems`, `live_checks`, S-38  
*Files:* LIB/live-checks.ts, gates.ts, SW/selling-catch-up.ts  
*Covers:* D21 S-38 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P1-69, 74 · *Switch:* part of the hourly job  
*Done when:* a removed policy brings one S-38, none again for 7 days; BuildBase down writes nothing; nobody is told to publish for a contact · *Tests:* T1-61

**P1-82a · Who sells is asked once, before the first sale, and stands on the order** · app · P0 · M  
The legal name is asked before the first sale, because an old order can never be given one. *Builds:* SS-02 step 4: name, person or business, and address are asked **before** the payments step, kept in `sites.legal.contact` and handed to `SellerHome` as `sellerDetails`; SS-15 "Seller details" for who sells already, by `PUT WS/selling/contact` without an email; who reads each; "Sold by {name} ({legal name})" on SB-05  
*Files:* SEL/setup/, SEL/seller-screens.tsx:55, SEL/details/page.tsx, LIB/seller-contact.ts, start-agree.ts, SW/order.ts, CMP/order-view.tsx  
*Covers:* C54 M76 SS-15 SS-02 SB-05 · *Release 1:* 40 of 43 · *After:* P1-131  
*Done when:* a new creator comes from nothing to "on sale" on dev with `sellerAtSale` on and meets no refusal; no start without a name, one who already sells is only asked; the order page names who sold it, and an order from before shows the shown name alone · *Tests:* T1-105

**P1-82b · The address buyers write to is confirmed, and a corrected one shows on old orders** · app · P0 · M  
A corrected contact shows on old orders without a publish, once its own inbox said yes. *Builds:* SS-15 and SS-02 step 5: C27's code, `LIB/seller-name.ts`, contact read from the site row  
*Files:* SEL/details/page.tsx, LIB/{seller-contact,seller-name}.ts, SW/{buy,order}.ts  
*Covers:* C27 C24 D40 SS-15 SS-02 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P1-54, 74  
*Done when:* an address waits for its code while the old one stays; a name with `levuche` in it is told at once; a new contact shows on last month's order · *Tests:* T1-29, 106, 107

**P1-83 · "To do" on the site's home and in Selling** · app · P0 · M  
A seller should see what waits for them, soonest first, in one look. *Builds:* C47 with every kind of SS-01 in its order, SS-01, SS-03, counts in the menu  
*Files:* src/app/api/sites/[workspaceId]/selling/to-do/route.ts, LIB/to-do.ts, and those named in SS-01  
*Covers:* D6 D31 D5 F17 F20 M86 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P1-11, 54, 81  
*Done when:* each kind comes from its source; "can't sell" stands above twelve dated rows; one source down shows the rest and says so; a site bought for links is never told to finish selling · *Tests:* T1-54, 123, 126

**P1-84 · The screens to close a site, and a closing site in the dashboard** · app · P0 · M · New. app#562 is changed to point here  
The owner must read what stays open before pressing, and find it again after. *Builds:* SS-21 with "Stop selling, keep my pages" first, SS-22, SS-24 with its delete and take-down words, the settings window without a second Selling  
*Files:* SITE/close/page.tsx, close-form.tsx, and those named in SS-21, SS-24  
*Covers:* D18 D1 M32 M63 FL-17 FL-30 · *Waits for:* first closing · *After:* P1-62, 72 · *Switch:* `CLOSING`  
*Done when:* the first line says that all pages come down; the lighter way leads to the editor with each product named; owner only; can't check means can't close; every open thing has a link; a site that never sold is deleted as before · *Tests:* T1-38, 40, 46, 71, 72, 84, 129, 146

**P1-85 · Deleting an account that sells shows what is in the way** · app · P1 · S  
An owner who leaves must not leave buyers behind. *Builds:* SS-25 with our words and links  
*Files:* CMP/buildbase-provider.tsx, selling-copy/closing.ts  
*Covers:* FL-18 D1 · *Waits for:* first closing · *After:* P1-56, 84 · *Switch:* `windDown`  
*Done when:* each row of SS-25 shows with its way on; after the day a buyer still downloads · *Tests:* T1-48, 87

**P1-86 · A bank dispute has a screen: the date, the facts, and where to answer** · app · P0 · M  
Our notice says "there" and links to all orders. *Builds:* SS-20, part 8 of SS-09; Stripe's own list only behind its switch; `hasFacts` is set from then on, which draws the button in S-20 and S-21  
*Files:* SEL/disputes/*, LIB/disputes.ts, SEL/orders/[orderId]/dispute.tsx  
*Covers:* D5 M10 M68 S-22 S-25 FL-11 · *Waits for:* first dispute · *After:* P1-29, 76 · *Switch:* `DISPUTES_LIST` for Stripe's list  
*Done when:* two disputes, two dates, each with time and zone; the link opens the right one in Stripe; "the bank only asks" offers the refund; answered, won and lost read as they are · *Tests:* T1-35, 36, 117

**P1-87 · Payouts, bank account and documents say what Stripe needs, in both themes** · app · P1 · M  
What Stripe still needs is shown only during set-up. *Builds:* SS-14, `connect-appearance.ts`, our own status chip  
*Files:* SEL/{payouts,bank,documents}/page.tsx, seller-screens.tsx, stripe-needs.tsx, src/lib/connect-appearance.ts  
*Covers:* F8 F32 D31 D5 · *Waits for:* asked for · *After:* P1-56, 74  
*Done when:* a failed payout per role; a blocked frame offers Stripe's own page; the frame is right in dark on dev · *Tests:* T1-69

**P1-88 · Each person chooses which selling emails they get** · app · P1 · S  
Sale emails are on from the start, so there must be an off. *Builds:* SS-23  
*Files:* SEL/emails-you-get/page.tsx, notices-form.tsx, LIB/notices.ts  
*Covers:* C6 M9 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P1-54, 74 · *Switch:* shown once `sellerNotices` is on  
*Done when:* one admin's off stops only theirs; what can't be turned off says why · *Tests:* T1-22

**P1-89 · Start selling: country first, and steps that never lose their place** · app · P1 · M · Change app#187  
The country rule comes last today, and two steps lead away for good. *Builds:* SS-02's frame, steps 1 to 4, `StepList`, `sites.seller_country_asked`, coming back after 40 days  
*Files:* SEL/setup/*, LIB/start-selling.ts, and those named in SS-02  
*Covers:* D8 D32 D34 R7.17 F4 FL-01 · *Waits for:* asked for · *After:* P1-62, 74  
*Done when:* a creator in India reads it before paying; leaving and coming back lands on the same step; while Stripe checks, the other steps go on · *Tests:* T1-51, 128

**P1-90 · Products say one state in one word, and one Save saves** · app · P1 · M · Change app#1039 and app#1280 (app boxes)  
"On sale" means three things, and the second Save drops the first's changes. *Builds:* SS-04, `product-rows.ts`, one sheet, the list states  
*Files:* SEL/products-table.tsx, product-sheet.tsx, and those named in SS-04  
*Covers:* D8 D19 D36 D33 F20 · *Waits for:* asked for · *After:* P1-56, 74  
*Done when:* each product shows the chain to live; closing with unsaved words asks; one press opens a row · *Tests:* T1-74, 75, 120

**P1-91 · Start selling, the second half: who sells, policies, first product, on the site** · app · P1 · M · Change app#187. The contact step came with app#1517  
Two steps lead away for good today, and "on sale" isn't said at the end. *Builds:* SS-02 steps 5 to 8, way back from policies, "add a page or make another site"  
*Files:* SEL/setup/{details,policies,first-product,place}.tsx, LIB/start-selling.ts  
*Covers:* D8 D32 FL-01 M29 M76 SS-02 D40 · *Waits for:* asked for · *After:* P1-81, 89, 90  
*Done when:* from `/new` to a product on sale in one run, with a trip to Settings and one to Stripe; the last line is "on sale" · *Tests:* T1-50, 105

**P1-92 · The editor's sale card, "what buyers see" and Publish use the same words** · app · P1 · M · Change app#189 and app#192 (last boxes)  
A product goes live after three presses that don't say so. *Builds:* SS-05, SS-06, SS-07  
*Files:* SITE/edit/{selling-panel,product-picker,sale-card}.tsx, buyer-preview.tsx, SITE/publish/*, selling-copy/products.ts  
*Covers:* D8 D32 F28 F29 M84 · *Waits for:* asked for · *After:* P1-90  
*Done when:* a card with no product leads to Products and back; the preview matches the live page; the summary lists what goes on sale · *Tests:* T1-06, 71, 120

**P1-93 · Service orders: a list of its own, and its emails from templates** · app · P1 · M · Change app#395 (what is left)  
"Requests" will mean something else in phase 3. *Builds:* SS-10, B-41 to B-45, S-04 family through template ids, links to the order's page, B-44 with `saidBy`  
*Files:* SEL/service-orders/page.tsx, LIB/service-mails.ts, service-orders.ts, SW/service-night.ts  
*Covers:* D15 B-43 B-42 S-04b S-04c S-04d S-04e FL-14 C23 · *Waits for:* custom work going live · *After:* P1-59b, 68, 77 · *Switch:* `service` type, dev only  
*Done when:* each step sends its one email with a link asked for at the send; old addresses redirect; turned down sends B-44 and no B-02 · *Tests:* T1-67

**P1-94 · Bookings drawn with our own parts, with move, cancel and who came** · app · P1 · M  
BuildBase's list has other looks and names its buttons wrongly. *Builds:* SS-11, calendar address  
*Files:* SEL/bookings/*, LIB/calls.ts, seller-screens.tsx (SellerCalls goes)  
*Covers:* D44 F26 D38 FL-13 M40 · *Waits for:* calls going live · *After:* P1-53, 77 · *Switch:* `call` type, dev only  
*Done when:* two at one time stand on top; a move says what the buyer may now do; cancel says what goes back · *Tests:* T1-64, 74, 97, 127

**P1-95 · Small repairs in tax, shipping, emails to buyers and affiliates** · app · P2 · M · Change app#352 (last boxes)  
Four screens with one or two faults each. *Builds:* SS-12, SS-15, SS-13's phase 1 rows  
*Files:* SEL/{tax,shipping,emails,affiliates}/*, program-form.tsx  
*Covers:* D32 D34 D40 F20 · *Waits for:* asked for · *After:* P1-82b · *Switch:* as each screen today  
*Done when:* a shipping rate a live product needs asks first; each "can't load" has Try again; the terms link leads to the terms · *Tests:* T1-76

**P1-96 · The dashboard in light, dark, or as the device says** · app · P1 · S  
People choose dark on a light phone. Today the dashboard only follows the device. *Builds:* 20-design 1.3: the choice on Account, before the first paint  
*Files:* src/app/(app)/(main)/account/, src/app/layout.tsx, src/lib/theme-choice.ts  
*Covers:* F21 · *Waits for:* asked for · *After:* P0-33 · *Alone:* yes  
*Done when:* dark chosen on a light device stays after a reload, with no light flash; following the device again undoes it · *Tests:* T1-79

**P1-97 · One button family, one date style, one way to say an error** · app · P1 · M  
What is left of the design list, in one sweep, with the lint rules that keep it. *Builds:* 20-design 10: F18, F20, F23, F25, F26, F28, F33; lint rules 4, 5, 6, 7, 9, 10, 15  
*Files:* about 60 files under src/app and components, eslint.config.mjs  
*Covers:* F18 F20 F23 F25 F26 F28 F33 D42 · *Waits for:* asked for · *After:* P1-80, 83, 87, 90, 94, 95 · *Alone:* yes, last of the screens; a day on which no other selling pull request is open  
*Done when:* each rule is an error with a count of 0; before and after pictures at 390 and 1440, both themes · *Tests:* T1-76, 77

**P1-98 · One caller for everything a buyer does by link** · app · P0 · M  
Every press of a buyer goes through one function that passes on who is pressing, so limits are counted per person. *Builds:* C37, our side: `callOrder()`, the address of the visitor, 429 with its wait in words, the old address until BuildBase has the new one  
*Files:* LIB/order.ts, SW/order.ts  
*Covers:* C37 M71 FL-04 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P1-10  
*Done when:* no other file calls BuildBase for an order; one person over the limit reads how long to wait and nobody else notices · *Tests:* T1-100

**P1-99 · The order link works for ever: every action at levuche.page, for sites open or gone** · app · P0 · L  
The heart of phase 1. Today a deleted site takes its buyers' files with it. *Builds:* C42 phase 1 rows but files and policies, `order-paths.ts`, `serveOrder` without a site, closing codes, a press that ends where it began; `Referrer-Policy: same-origin`; `ORDER_HOST`, the order page on a host without creators' pages (40-infra 12.10)  
*Files:* SW/serve.ts:1190, 1404, order.ts:389, 806, new order-paths.ts  
*Covers:* M2 M3 M30 D1 SB-05 FL-04 FL-17 R7.18 RI-22 B-51 M91 RI-34 · *Waits for:* first closing · *After:* P1-98  
*Done when:* the path table passes on a live, a closed and no site; order A's token with B's number is 404; a GET never changes anything; each press ends on a drawn page of levuche.page, in Chromium · *Tests:* T1-44, 45, 72, 104, 149

**P1-100 · Order pages, sign-in and Your purchases stand on Levuche's own addresses** · app · P0 · M  
The creator runs their own domain and may lose it one day; a link that opens a buyer's order must not go there. *Builds:* C42 "On the creator's own domain": the own-domain step skips `/order`, `/access`, `/account`, old links answer 302, sign-in links too. **After paying as well:** `successUrl` and the free answer's address stand on `<handle>.levuche.page`; `buyFormAction` names that host, or the browser stops the free form (10, "Forms that end elsewhere"); a POST on the own domain gets the 403 page with **Open it** (SB-05). The paths work on `<handle>.levuche.page` as today  
*Files:* SW/serve.ts:1347, order.ts:824, buy.ts:1180, 1312, 1531, account.ts, LIB/buyer-access-email.ts  
*Covers:* M65 SB-01 SB-05 SB-08 SB-09 FL-04 I1-07a · *Release 1:* 15 of 43 · *After:* none  
*Done when:* no answer or email holds a key for a host outside levuche.page, tried on every path for a site with its own domain; links in old receipts still open · *Tests:* T1-103

**P1-101 · Files, invoices and finished work open by link and count once** · app · P0 · M  
A link preview uses up a download today, and the invoice has no way when the link is a day old. *Builds:* C42 `/order/file`, `/order/invoice`, `/order/invoice-email`, `/order/work`: previews, `HEAD`, the same file within ten minutes  
*Files:* SW/order-files.ts, order-paths.ts  
*Covers:* C27 B-24 M64 SB-05 FL-04 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P1-17, 99  
*Done when:* a preview uses up nothing; the same file twice in ten minutes counts once; "Email me the invoice" says where it went · *Tests:* T1-102, 117

**P1-102 · The order page shows what was bought, how it was paid and who sold it** · app · P0 · M · Change app#191 (last box)  
No date, no method, no tax, no refund window, and a "confirming" that never ends. *Builds:* SB-05 facts and states of phase 1: dates, method, tax, refund window, "Sold by", what a link shows after a day, a refund that is on its way  
*Files:* CMP/order-view.tsx, CMP/order/paid-panel.tsx, LIB/order.ts:174, SW/serve.ts:924  
*Covers:* D11 D16 D24 D25 D26 D42 D43 F18 F11 F12 M29 M76 M64 M70 M68 M85 C27 FL-02 FL-04 · *Waits for:* asked for · *After:* P1-16, 60, 99 · *Switch:* each new field is left out while missing  
*Done when:* each state of SB-05 3.4 is drawn; confirming loads again twice, then waits for "Check again"; never two headings; no picture of a product · *Tests:* T1-09, 10, 11, 82, 105, 119

**P1-103 · A failed refund and an early warning can be put away** · app · P1 · S  
Both rows would stay red though nobody can do anything. *Builds:* C53 on SS-09 parts 1 and 7, the buyer's line on SB-05  
*Files:* SEL/orders/[orderId]/refund.tsx, next.tsx, CMP/order/help-panel.tsx  
*Covers:* C53 SS-09 SS-01 FL-10 · *Waits for:* first dispute · *After:* P1-79, 102  
*Done when:* the row and the number go, no sum changes; the buyer reads it with a way to say it isn't true; a dispute that comes later shows as always · *Tests:* T1-124

**P1-104 · The rest of a deposit: charge at delivery, and a day named to both** · app · P0 · M  
The rest is charged at delivery, and the buyer reads what the last day means. *Builds:* C60 on SS-09, SS-10 and SB-05, "Deliver and charge", B-45b by the night job  
*Files:* LIB/service-work.ts:166, SEL/orders/[orderId]/work.tsx, SW/service-night.ts, CMP/order/paid-panel.tsx  
*Covers:* C60 M58 B-45b B-45 S-04e FL-14 SB-05 · *Waits for:* custom work going live · *After:* P1-93, 102 · *Switch:* `service` type, dev only  
*Done when:* no charge button before delivery; a refused card names the day and what ends then, on day 5 again; undelivered: the deposit is said to go back · *Tests:* T1-115

**P1-105 · Get help on the order page, the receipt again, and what to do when none came** · app · P0 · M  
The page is the only thing a buyer with a mistyped address will ever see. *Builds:* SB-05 parts J and K of phase 1: receipt again, the first day's "keep this address", a bounce said at once, mail link until phase 3  
*Files:* CMP/order/help-panel.tsx, SW/order.ts  
*Covers:* B-52 C13 D2 D10 FL-20 SB-05 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P1-19b, 102  
*Done when:* three sends, then the line that says so; a bounce is told to the buyer; no line claims it arrived · *Tests:* T1-28, 114

**P1-106 · "It will be late": the buyer waits, or cancels and is paid back** · app · P0 · S  
The choice the law gives stands on the order page, one press each. *Builds:* C42 `/order/late` with a GET that draws the choice, C30's refusals in words  
*Files:* SW/order-late.ts, order-paths.ts, CMP/order/late.tsx  
*Covers:* C30 M57 D24 SB-05 FL-12 FL-08 B-08 · *Waits for:* shipped products going live · *After:* P1-38, 99 · *Switch:* `physical` type, dev only  
*Done when:* a mail scanner's visit changes nothing; an older tab reads the newer day; sent already is said with the parcel · *Tests:* T1-94, 95

**P1-107 · Get a new order link** · app · P1 · S  
Somebody forwarded the receipt. One press, and a new link goes to the order's own inbox. *Builds:* C12 on SB-05 and SS-09: `/order/new-link`, words for a link that was replaced  
*Files:* SW/order-link.ts, CMP/order/help-panel.tsx, SEL/orders/[orderId]/link-tools.tsx  
*Covers:* C12 M16 FL-20 SB-05 SS-09 · *Waits for:* asked for · *After:* P1-76, 105 · *Switch:* shown while `replaceableOrderLinks` is on  
*Done when:* the page never shows the new link; a replaced link says "open the newest email"; the fourth press says when · *Tests:* T1-99

**P1-108 · Two lines for bad days: emails are slow, orders are being put back** · app · P2 · S  
When mail is late or orders are being restored, silence makes people buy again or call their bank. *Builds:* 30-api 1.8: `EMAIL_TROUBLE` on SB-04 and SB-08, `ORDERS_RESTORING` on SB-05  
*Files:* SW/{buy,account,order}.ts, selling-copy/buyer/  
*Covers:* FL-29 I1-04 SB-04 SB-05 SB-08 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P1-99 · *Switch:* both only in the dashboard, off  
*Done when:* each on for a minute on dev shows its line; an order that can't be found then answers 503 in words, not 404; off, neither is seen · *Tests:* T1-134

**P1-109 · A buyer reads the policy as it was the day they bought** · app · P1 · M  
Today the page shows the newest one, or none when the site is offline. *Builds:* SB-13, C45 read part, `/order/policy`  
*Files:* SW/order-policy.ts, CMP/policy-view.tsx, SW/serve.ts:1474  
*Covers:* D16 M52 M81 FL-27 · *Waits for:* asked for · *After:* P1-67, 99  
*Done when:* a policy changed since shows the old text; a missing text says so and alerts, never a newer one · *Tests:* T1-12, 109

**P1-110 · Canceling or moving a call says what comes back** · app · P1 · S  
After the seller moved it, the buyer has another right. *Builds:* SB-06, SB-07 with C36's answer  
*Files:* SW/order.ts:529, 601, CMP/order-view.tsx:220  
*Covers:* M41 FL-08 FL-13 · *Waits for:* calls going live · *After:* P1-52, 99 · *Switch:* `call` type  
*Done when:* moved by the seller: the full amount is named and comes back; two tabs, one change · *Tests:* T1-26, 64, 65

**P1-111a · One press on Buy makes one order, and a free thing is claimed once** · app · P0 · M · Change app#190, app#1279  
A slow phone makes two orders today, and a second claim makes a second order. *Builds:* C49: the signed `nonce` with a key made from the Worker's own token (`buy-form-v1`), no new secret; the key over every field, 25 minutes, `mayDiffer`; a free claim that repeats looks like the first and sends the receipt again  
*Files:* SW/buy.ts, LIB/buy.ts, kept-form.ts  
*Covers:* FL-02 FL-03 M62 SB-03 SB-04 C13 · *Release 1:* 41 of 43 · *After:* P1-19a, 66  
*Done when:* two presses at once: one order; Wi-Fi to mobile between presses: one order; a typo mended: a new checkout with the new words, never "try again"; a free claim twice: one order, the same words · *Tests:* T1-01, 03, 08, 86

**P1-111b · At the till: held places, the team's own purchase, and a country for free things** · app · P0 · S  
What is left of buying safely once more people sell. *Builds:* C4's refusal in words, C38's holds in words, the choice of a country for free things (M61)  
*Files:* SW/buy.ts, LIB/buy.ts, kept-form.ts  
*Covers:* C4 M61 M72 FL-03 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P1-11, 21, 61  
*Done when:* our own team reads why; a third held checkout says when it ends; India claims, the UK is told no · *Tests:* T1-16, 20, 101

**P1-112 · Every refusal at the till says why and keeps what was typed** · app · P0 · M · Change app#1280 (buyer boxes)  
An error loads the form at the top with no word, and "busy" looks like "broken". *Builds:* SB-01, SB-01a: form errors, tax line, sold out before the press, "busy" told from "down", an open checkout elsewhere  
*Files:* CMP/buy-view.tsx, SW/buy.ts, ui version  
*Covers:* D9 D19 D20 D22 D35 F11 FL-02 SB-01 · *Waits for:* asked for · *After:* P1-111a  
*Done when:* the list of errors has the focus; the form keeps its words in each of the eight cases; that nothing was charged is said only where it is sure · *Tests:* T1-02, 04, 06

**P1-113 · Picking a time, and getting something free, in two honest steps** · app · P1 · M  
A buyer in Tokyo reads a New York time, and a second claim looks like a fault. *Builds:* SB-02 with both zones and the line for under 18, SB-03 with the first-claim answer for every claim  
*Files:* CMP/buy-view.tsx, SW/buy.ts:733, LIB/calls.ts  
*Covers:* M62 FL-13 FL-03 SB-02 SB-03 · *Waits for:* calls going live · *After:* P1-112  
*Done when:* both zones are named, no time twice in a week with a clock change; a repeat claim looks exactly like the first · *Tests:* T1-07, 08

**P1-114 · "Check your email" can send it again, and a second claim finds the first** · app · P1 · M  
A typed mistake or a lost mail ends a free download today. *Builds:* SB-04 whole: sealed claim cookie, `/buy/<block>/resend`, the words for one mistyped letter  
*Files:* SW/buy.ts:733, new claim-cookie.ts, CMP/buy-view.tsx:149  
*Covers:* SB-03 D10 C13 C42 FL-03 FL-20 M62 · *Waits for:* asked for · *After:* P1-113  
*Done when:* a repeat claim sends the receipt again and makes no second order; the fourth press says so; the words never tell whether the address bought · *Tests:* T1-08

**P1-115 · Drawn pages for errors and for sites that are offline, closing or closed** · app · P1 · M  
Blank and bare pages in the middle of buying, and no way to an order. *Builds:* SB-11, SB-12: `TroubleView`, `SiteClosedView`  
*Files:* CMP/{trouble,site-closed}-view.tsx, SW/render.tsx:247, serve.ts:871, 1009, 1385, 1628  
*Covers:* D9 D3 D16 M30 M32 FL-29 S-33 B-51 · *Waits for:* first closing · *After:* P0-30, P1-72, 99  
*Done when:* all twelve kinds draw with BuildBase and the database down; an offline site that sold leads to purchases and to Report · *Tests:* T1-05, 45, 113

**P1-116 · Emails Levuche writes in code share one shell** · app · P1 · M  
The sign-in link and a seller's news have looks of their own. *Builds:* `email-shell.ts` (20-design 8.4), A-02, B-70 with its class, `unsubscribeUrl`  
*Files:* src/lib/email-shell.ts, LIB/buyer-access-email.ts:37, buyer-emails.ts:195, public/email/  
*Covers:* F7 M54 C27 C11 SS-12 · *Waits for:* first closing · *After:* P1-14 · *Switch:* `BUYER_EMAILS`, `BUYER_ACCOUNTS`  
*Done when:* every value is escaped; the text part holds every link; the seller's news has no Levuche header · *Tests:* T1-80, 108

**P1-117 · Everyone who must know that a site closes is told once** · app · P0 · M  
Buyers with something open read it from us, not from a dead page. *Builds:* C43's emails: the B-50 runner from `site_closings`, S-40 to S-44, L-04, the owner's own line cut by `mailExcerpt`  
*Files:* SW/buyer-email-run.ts, LIB/closing-mails.ts, email-templates.ts  
*Covers:* M32 B-50 S-40 S-41 S-42 S-43 S-44 L-04 FL-17 · *Waits for:* first closing · *After:* P1-59b, 72, 116 · *Switch:* `CLOSING`  
*Done when:* undone after five hours sends no B-50; B-50 once to each buyer with something open or bought in 12 months; reminders on their days · *Tests:* T1-43, 108, 150

**P1-118 · Sign-in at one seller, "Your purchases" there, and the program page, with honest words** · app · P1 · M · Change app#381 (its last box) then close  
The page says "sent" when it wasn't, and an empty list gives no hint. *Builds:* SB-08, SB-09, SB-10 with ui's own list  
*Files:* SW/account.ts:184, 274, CMP/page-account-view.tsx, program-view.tsx, LIB/buyer-access-email.ts  
*Covers:* D27 D28 D29 F9 F10 F11 FL-04 M59 I1-07a RI-31 · *Waits for:* first closing · *After:* P1-99, 111b, 116 · *Switch:* `BUYER_ACCOUNTS`: on live before `CLOSING` (I1-07a)  
*Done when:* after five links it says to look for the newest; the empty list names the other-email case; both lists draw one way; a test fails when `CLOSING` is on and `BUYER_ACCOUNTS` off · *Tests:* T1-13, 14, 15, 113, 144

**P1-119 · Reports take "I paid and didn't get it", and stopping emails holds for the seller** · app · P1 · S  
A buyer whose site is offline is told there's nothing to report. *Builds:* SB-14, SB-15, stops by seller  
*Files:* src/app/report/[handle]/*, src/lib/moderation.ts, src/app/stop-emails/[code]/*  
*Covers:* D3 M25 M88 FL-29 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P1-71  
*Done when:* a report with an order number arrives; a stop made at one address holds after the address changes · *Tests:* T1-17, 45, 132

**P1-120 · Joining a program: a way on without an email, a footer, and the PayPal box while money is owed** · app · P1 · S · Change app#1023 (what is left)  
Four dead ends on one page. *Builds:* SB-20, phase 1 rows  
*Files:* src/app/affiliates/join/[programId]/{page,how-paid,fan-controls}.tsx, site-footer.tsx  
*Covers:* D12 D13 D14 D29 D30 F13 F14 F18 M36 · *Waits for:* fans' programs live · *After:* P0-33, P1-60 · *Switch:* `OWNER_AFFILIATES`  
*Done when:* a creator without an email gets "Save my page"; a removed fan with money owed can fix the address; no word names Stripe or Wise · *Tests:* T1-68, 69

**P1-121 · A change of terms is told in time and asked for** · app · P1 · M  
The Seller terms promise 30 days and a new yes. *Builds:* C51's nightly terms steps: S-60, S-61 in its three steps, S-62; the yes names the archived text  
*Files:* SW/terms-steps.ts, LIB/decisions.ts:190  
*Covers:* S-60 S-61 S-62 FL-27 C45 M79 · *Waits for:* asked for · *After:* P1-69 · *Switch:* a new version in `SELLER_TERMS_VERSIONS`  
*Done when:* one email 30 days before, one on the day, one 7 days before the stop, none to who agreed; the text is in the archive before it shows · *Tests:* T1-70

**P1-122 · With new terms open, everything that doesn't sell can still be published** · app · P1 · M  
A typo on a creator's page can't wait for a contract, and what is on sale sells on for 30 days. *Builds:* SS-07 and SS-02 ask again, the stop on day 30 and its words on SB-01, one story when who set up selling has left  
*Files:* LIB/gates.ts:532, SITE/{terms-change,leave-page}.tsx, SITE/publish/actions.ts  
*Covers:* M79 FL-27 FL-18 SS-07 SS-02 C50 S-62 · *Waits for:* asked for · *After:* P1-83, 91, 92, 121 · *Switch:* a new version in `SELLER_TERMS_VERSIONS`  
*Done when:* a typo is published, a price change refused by name; day 31 stops the sale and a yes brings it back at once; the admin reads whom to ask · *Tests:* T1-70, 121, 122

**P1-123 · Buy, order and purchases pages speak the page's language where the words exist** · app · P1 · S · Change app#1343 (first two boxes)  
The page says it's Hindi and reads English to a screen reader. *Builds:* 50-messages 8.2 steps 1 and 2: `words` to the four views; Levuche's own sentences in `lang="en"`  
*Files:* SW/render.tsx:890-1091, src/CMP/{buy,order,page-account,program}-view.tsx  
*Covers:* F19 D23 SB-01 SB-05 · *Waits for:* asked for · *After:* P1-102, 112  
*Done when:* a Hindi page's order shows ui's Hindi words and marks ours as English · *Tests:* T1-78

**P1-124 · Levuche's team can find and open one order, with a reason that is written down first** · app · P1 · M  
Help means looking. Looking must leave a trace. *Builds:* C28 and C39 `find` on our side, SS-29 orders: search, one order, receipt again, a new link, a policy text removed on request  
*Files:* MAIN/staff/orders/*, staff/actions.ts, LIB/staff-orders.ts  
*Covers:* C12 C13 C28 C39 C45 M43 M74 FL-20 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P1-07b, 20, 23, 67, 69 · *Switch:* `STAFF_ORDERS`  
*Done when:* no reason, no data; no log row, no data; the token of a pasted link never leaves the browser; the buyer's email is not in the page until Show; others get "Not found" · *Tests:* T1-27, 53, 62, 98, 99

**P1-125 · Levuche's team: closings that wait, shop names, paused sellers, payments that fit nothing** · app · P1 · M  
Each staff right of BuildBase needs a button, or somebody reaches for the database. *Builds:* C48: `/staff/closing`, `/staff/sellers`, pause and resume with their words, a name's yes or no, room for a launch, large sellers  
*Files:* MAIN/staff/{closing,sellers}/*, LIB/pause-seller.ts  
*Covers:* C2 C24 C38 C61 C48 S-35 L-04 FL-18 FL-28 · *Waits for:* first closing · *After:* P1-08, 11, 43, 72, 124 · *Switch:* `STAFF_ORDERS`  
*Done when:* a test walks C39's table: each row has a button, each button a call; a pause without words can't be sent · *Tests:* T1-53, 98, 107, 130, 146

**P1-126a · What Release 1 changed is true on levuche.com and in Help** · website+app · P0 · S · New, label `legal`  
A page that promises something else is worse than none. *Builds:* from 50-messages 9's list only: Help on deleting a site that sold, refunds and their emails, "Sold by", a bank dispute in Stripe. Privacy: the buyer's country and who sold it are kept, what goes with an erased buyer; its new version and hash in `content/legal-versions.json`, the text ready in BuildBase Docs for the owner's Publish (I1-19). **No terms page**: a changed line stops every agreement or asks every seller again, so it waits for the lawyer's one version (O2, P1-126b)  
*Files:* website content/legal-versions.json; app docs/help/{selling,free-downloads}.md; the Privacy page in BuildBase Docs  
*Covers:* M29 D2 I1-19 · *Release 1:* 42 of 43 · *After:* P1-27, 35a, 45, 47a, 82a  
*Done when:* a script finds no page that promises what Release 1 doesn't do; the owner read each changed line; Seller terms, Buying from a creator and Affiliate terms have today's hash

**P1-126b · Fees, Buying from a creator, Privacy and the help guides say what is true now** · website · P1 · M · New, label `legal`. app#1519 (Dec 25) brought the guides on disputes, payouts and how to stop selling  
Closing and disputes get a guide, and every page says the same on refunds. *Builds:* 50-messages 9's list of pages; guides for closing a site, late parcels and buyers; app#1519's guides read against the new screens  
*Files:* website terms pages, app/docs/help/{selling,free-downloads,selling-tax}.md and two new  
*Covers:* M29 M32 D2 R7.17 · *Waits for:* shipped products going live · *After:* P1-78, 84, 86 O2 · *Switch:* pages go live before the screens that lean on them  
*Done when:* the lawyer read the marked lines; a script finds no page that names Wise or promises a refund by Levuche

**P1-127 · Phase 1 is checked end to end on dev and live** · app · P0 · M · Change app#356 and app#355; app#195 stays the owner's  
Money moves here. Each promise in 50-messages 9 is tried before a buyer reads it. *Builds:* 60-tests, phase 1 and its go or no-go; the runbook for base, downloads, tips, free claims, calls, goods, service; restore test (I1-14)  
*Files:* app/e2e/ specs named by the packages; evidence in the ticket  
*Covers:* FL-02 FL-17 RI-19 I1-04 I1-14 I1-15 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P1-15, 46, 51, 58, 73, 85, 88, 96, 97, 101, 103, 104, 106, 107, 109, 110, 114, 115, 117, 118, 119, 120, 122, 123, 125, 126b  
*Done when:* 00-master's line for phase 1 is true in production; all tests of the phase green with no retry · *Tests:* T1-81, 133

**P1-128 · Release 1 is checked on dev and live** · app · P0 · S  
Downloads, tips and free things, for the first few creators. One person or agent walks 1A.5 and writes what they saw. *Builds:* the go or no-go of 1A.5: the rows of 60-tests it names, first what no package tests by itself (PT, X, DE, DA-01 to 03, DA-17, DA-28, the live checks), both halves, dev before the release and live after it  
*Files:* no code; the ticket holds the list  
*Covers:* M94 M95 FL-02 FL-03 FL-10 · *Release 1:* 43 of 43 · *After:* P0-01, 02, 03, 05, 19, 20, 21, 41, P1-24, 100, 111a, 126a  
*Done when:* every line of 1A.5 reads yes in production, with the owner's own yes under it · *Tests:* every line of 1A.5; none of its own

**P1-129 · The same site gets a new seller: a new country, a new business, or back after closing** · os · P2 · M  
A creator moves, starts a company or comes back. The old seller keeps its orders, a new one starts. *Builds:* C18 "a new seller, without another person": `POST SRV/sellers/{id}/succeed` with its three reasons, the old seller winds down, `POST WS/selling` takes a second one  
*Files:* os sellers.service.ts, commerce-staff.ts, model/marketplace/sellers.model.ts:212  
*Covers:* M92 C18 FL-18 · *Waits for:* asked for · *After:* P1-33, P4-04 · *Switch:* staff's call; nobody has a second seller before  
*Done when:* old receipts name the old seller and its refund works, new sales the new one; without staff's yes a second start is refused · *Tests:* T4-10

**P1-130 · Staff's yes to a new seller, and Start selling once more** · app · P2 · S  
"I moved to another country" is a line in Seller details today. After this it leads somewhere. *Builds:* C48 `allowNewSeller` on `/staff/sellers`, SS-15's two lines, `sites.seller_ref` emptied and the closing days cleared (31-data 4.5), SS-02 again  
*Files:* src/app/(app)/(main)/staff/sellers/, SEL/details/page.tsx, LIB/switches.ts  
*Covers:* M92 C48 SS-15 SS-29 FL-28 · *Waits for:* asked for · *After:* P1-91, 125, 129 · *Switch:* `STAFF_ORDERS`  
*Done when:* "To do", lists and counts show only the new seller's rows; the old orders open · *Tests:* T4-10

**P1-131 · The dashboard takes the SDK version of Release 1** · app · P0 · S  
A better refund and "Send the receipt again" are in the SDK, and a creator sees neither until the app names its new version. *Builds:* the version of `@buildbase/sdk` in package.json, one step for all three changes (P0-04, P1-13, 19a), what its changelog asks of us, the words of the new button in ours  
*Files:* package.json, package-lock.json, SEL/seller-screens.tsx, SEL/orders/, e2e/  
*Covers:* C7 C13 C54 M46 · *Release 1:* 39 of 43 · *After:* P0-04, P1-13, 19a OW1-9 · *Switch:* none: with the settings off it reads as today · *Alone:* yes, alone in its pull request  
*Done when:* on dev the owner sends a receipt again and the fourth in a day is refused in words; a refund from an old tab is refused with the total of now; every selling test is green on the new version · *Tests:* T1-28, 83

### Phase 2. Buyer site and earnings (40: os 15, sdk 1, app 20, kit 1, design 1, website 2)

**P2-01 · A sign-in can carry how far it reaches** · os · P0 · M  
One person may be a buyer and a creator. BuildBase must know which door a session came through before it can hold a line. *Builds:* C17: `access` on the client and on every session made for it, `access`, `clientId`, `hasWorkspaces` in the session answer  
*Files:* os model/auth/settings.model.ts, services/auth/session.service.ts:793, 932, token exchange  
*Covers:* C9 M6 RI-12 data 2.1 · *Waits for:* 50 buyers with two sellers · *After:* P1-01b · *Switch:* absent means full · *Alone:* yes, live before any buyer client is made  
*Done when:* a refreshed session keeps it; no word means full, as today; an unknown word is kept and read as refused · *Tests:* T2-01

**P2-02 · A buyer's sign-in can't open anything of a creator** · os · P0 · M  
A hole in the buyer site must never reach a site that sells. *Builds:* C9: `clientAccessGate`, `BUYER_ACCESS_ROUTES` with methods, A-04 never for this client, `/profile/email` refused  
*Files:* os S/middleWares/clientAccess.ts, routes/v1/public/index.ts, and those named in C9  
*Covers:* M6 RI-12 A-01 A-03 A-04 data 2.1 · *Waits for:* 50 buyers with two sellers · *After:* P2-01 · *Switch:* absent means full  
*Done when:* a test walks every declared route with a buyer session: 403 for each one not in the list; the agent, device and exchange doors too · *Tests:* T2-01, T4-09

**P2-03 · Many buyers behind one address aren't taken for one** · os · P1 · S  
The buyer site calls for everybody, so BuildBase would count one visitor. *Builds:* C37, phase 2 part: sign-in, token and reverify counted by client and session for `access: buyer`; the three signed-out presses by the id in their body  
*Files:* os middleWares/rateLimit/index.ts, auth routes  
*Covers:* RI-15 M71 I2-02 · *Waits for:* 50 buyers with two sellers · *After:* P2-02 · *Switch:* by client  
*Done when:* 400 sign-ins a minute from 400 people pass; one person's 25 don't · *Tests:* T2-38

**P2-04 · The hosted sign-in asks whose account this is** · os · P0 · S  
Someone signed in as a creator must see which purchases will open before they do. First looked at on dev (60-tests UN-09): if the page asks already, only its test is written. *Builds:* 10 SB-30 and FL-05: "Continue as {email}" with the way for someone else  
*Files:* os hosted sign-in pages  
*Covers:* SB-30 FL-05 A-02 · *Waits for:* 50 buyers with two sellers · *After:* P2-02  
*Done when:* a creator signed in to the dashboard sees whose account it is; "someone else" leads to the email box and leaves the dashboard signed in · *Tests:* T2-04

**P2-05 · A person lists what they bought from every seller, with search and filters** · os · P0 · M  
The list exists for one seller only. *Builds:* C8, the buyer's rows: `status=held`, `q`, `kind`, `joined`, `hasFiles`, `GET ME/sellers`, `ME/holdings?orderIds=`, `orderUrl` on one order with its trail row  
*Files:* os routes/v1/public/me/orders.ts:39, new me/sellers.ts, registry.ts, and those named in C8  
*Covers:* FL-05 data 2.2 M86 M85 · *Waits for:* 50 buyers with two sellers · *After:* P1-16, 22, P2-02 · *Alone:* yes, after its index  
*Done when:* a guest order under a proven email shows, nobody else's ever; a list never holds a link; `joined` counts once · *Tests:* T2-03, 07, 36

**P2-06 · All earnings of a fan in one answer** · os · P1 · M · New, part of os#2532  
Money is per program today, and nobody can add it up for them. *Builds:* C15: `summary`, `nextPayout` with `why` per program, `paidThisYear`, `programName`, dates and masked address on payments  
*Files:* os affiliates.service.ts, affiliate-routes.ts, me/affiliates.ts:128  
*Covers:* M14 M15 FL-16 · *Waits for:* fans' programs live · *After:* P2-02  
*Done when:* two currencies stay apart; taken back after paid shows; Levuche's own program stands beside a seller's · *Tests:* T2-10, 32

**P2-07 · One PayPal address per person, confirmed by its own inbox** · os · P0 · M · New, part of os#2532  
Typing it per program makes mistakes, and a stranger's change must be stopped. *Builds:* C14: `marketplace_payees`, `GET`, `PUT`, resend, keep, confirm, stop, the 72 hours after every confirm; F-10, F-11a to F-11c, F-17  
*Files:* os new model, new SM/payees.service.ts, affiliate-destinations.service.ts, S/routes/v1/public/me/affiliates.ts, guest  
*Covers:* M14 D14 FL-16 F-11b data 2.3 · *Waits for:* fans' programs live · *After:* P1-14, P2-06 · *Switch:* `sharedPayee`, off  
*Done when:* a first address waits 72 hours like any other; the stop link works signed out and only for its own row; a link of an older change is refused · *Tests:* T2-11, 12, 13, 37

**P2-08 · Payouts go to the person's one address** · os · P0 · M  
Two programs must pay the new address after one change, and a payment on its way keeps the old one. *Builds:* C14: the payout job reads the payee, `retry`, F-12, the fill, the copy on the rows for one release  
*Files:* os affiliatePayouts.ts:115, SM/payees.service.ts, registry.ts  
*Covers:* M14 M15 FL-16 data 2.4 data 2.6 M99 · *Waits for:* fans' programs live · *After:* P2-07 · *Switch:* `sharedPayee`  
*Done when:* the fill makes a payee only where all rows agree; a refused address stops only that person; try again needs no new wait · *Tests:* T2-15, 33

**P2-09 · A fan gives a country and a legal name before the first payment** · os · P0 · M  
After the money went out it can't be asked. And "PayPal can't pay people in {country}" needs the country. *Builds:* C56, details: `tax-details`, `needs`, `taxForm` with its states, `why` words in the payout job, `COUNTRY_NEEDED`  
*Files:* os SM/payees.service.ts, me/affiliates.ts, payout queue  
*Covers:* C56 M77 M61 FL-15 F-13 data 2.3 · *Waits for:* fans' programs live · *After:* P2-08 · *Switch:* `payeeDetails`, off; on before the first live payout  
*Done when:* no country: money ready, not sent, and says why; saved: paid next run; the answers as text hold no tax number · *Tests:* T2-27

**P2-10 · Fans' money is counted against its own balance every day** · os · P0 · M  
Money of fans isn't ours. If the balance is short, no payment starts. *Builds:* C56, books: the 05:47 check, `fansMoney`, `SRV/affiliates/owed` and `/paid`, L-09  
*Files:* os new commerce-affiliate-books.ts, new daily job, payout queue  
*Covers:* M78 M74 L-09 I2-21 RI-16 RI-32 · *Waits for:* fans' programs live · *After:* P1-06, P2-09  
*Done when:* short by a dollar: no run, one L-09 a day; unreadable: no run; the sum is held, ready, on review and without an address together · *Tests:* T2-28

**P2-11 · A fan hears about joining, earning, being paid and being stopped** · os · P1 · M · New, rest of box 1 of os#3241 for fans  
A removed fan is told nothing today, and ten sales are ten emails. *Builds:* C35: `fanNotices`, notices for many programs at once, day sums, F-15 24 hours after a close; every F- email but C14's  
*Files:* os affiliates.service.ts:2085, 2096, notifiers, payout queue  
*Covers:* D13 FL-15 F-01 F-02 F-02b F-03 F-04 F-05 F-05b F-06 F-07 F-08 F-09 F-13 F-14 F-15 L-03 S-50 S-51 · *Waits for:* fans' programs live · *After:* P1-47b, P2-08 · *Switch:* `fanNotices`, off  
*Done when:* each change of state sends its one email; ten sales in a day, one F-07; no email or answer to a seller holds a PayPal address · *Tests:* T2-14, 16, T1-150

**P2-12 · A seller can let a fan back, a decision is told, and a pause says why** · os · P1 · M  
A removed fan can never come back, and a fan paused for new terms is told that the seller did it. *Builds:* C35 `unban`, `share_decided` with its note; C57 `SRV/affiliates/terms` with `pausedFor`  
*Files:* os affiliates.service.ts:1930, 2085, 2096, routes/v1/server/commerce-affiliates.ts  
*Covers:* C57 M80 D39 F-06b S-52 F-05 FL-15 · *Waits for:* fans' programs live · *After:* P2-11  
*Done when:* the sites Worker's key can pause and resume for terms and nothing else; a seller's pause stays; what was taken stays taken · *Tests:* T2-16, 29

**P2-13 · A buyer can delete their account, and every order in the way is named** · os · P0 · M  
Files end with the account, so nobody may do it by mistake or be held for ever. *Builds:* C21 delete part, BuildBase's own list of erasures outside its dump (`erasures/…`, 31-data 7.1 and 8.2 step 2; the server gets a key that may only add there), C19 with names of orders and open disputes (50 section 11); A-07, A-09, A-10, A-13; an open bank dispute doesn't block  
*Files:* os account-deletion.service.ts, routes/v1/public/account.ts:82, erasure.service.ts:635  
*Covers:* M23 M48 M82 FL-19 A-11 · *Waits for:* 50 buyers with two sellers · *After:* P1-37, P2-02 · *Switch:* a wait of 7 days, exists  
*Done when:* a call tomorrow blocks it and is named; a creator with a site that sold keeps both; a bank dispute doesn't block · *Tests:* T2-17, 18

**P2-14 · A small balance never keeps an account** · os · P1 · S  
Eight dollars under a least amount of 25 would hold someone here for ever. *Builds:* C21 "Earnings when the account goes": ready money without the least amount, held money waited for or given up  
*Files:* os account-deletion.service.ts, payout queue  
*Covers:* M89 FL-19 FL-16 M99 · *Waits for:* fans' programs live · *After:* P2-08, 13  
*Done when:* ready goes out in the next run and then the account goes; held is waited for, or given up with a tick that names the sum · *Tests:* T2-35, 40

**P2-15 · A copy of everything a buyer has, ready within the hour** · os · P1 · M  
"Download everything first" needs something to download. *Builds:* C21 export part, `users_exports`, the maker and its clean-up, A-12  
*Files:* os new routes/v1/public/me/export.ts, new job, model  
*Covers:* M23 FL-19 data 2.3 · *Waits for:* 50 buyers with two sellers · *After:* P2-13  
*Done when:* two asked at once, one runs; another person's id is 404; gone after 24 hours; the email leads to the account, never to the file · *Tests:* T2-19

**P2-16 · SDK release for the buyer side** · sdk · P1 · S  
Types for the new answers, for us and for other apps. *Builds:* orders, sellers, earnings, payout address and details, notices, deletion, export, session; the data-only entry `@buildbase/sdk/buyer-access`  
*Files:* sdk/src/lib/*, CHANGELOG.md  
*Covers:* C8 C9 C14 C15 C21 C35 C56 · *Waits for:* 50 buyers with two sellers · *After:* P2-05, 09, 12, 14, 15  
*Done when:* types match recorded answers; an app on the last version sees no change

**P2-17 · Words of the fan and account emails, and the buyer site's pictures** · design · P1 · M  
Twenty-six emails and the look of the sign-in page. *Builds:* 50-messages 4.19, 4.20 (phase 2), hosted page's words, share picture; boards `BuyerSiteFlow`, `EarningsFlow`  
*Files:* design/brand/email/html/content/*.md, brand/social/, canvas/  
*Covers:* SB-30 every message of the phase · *Waits for:* 50 buyers with two sellers · *After:* P1-57 · *Switch:* each template's event  
*Done when:* as P1-58, for these ids

**P2-18 · A cookie for the dashboard alone, first half: the kit and a question the website may ask** · kit+app · P0 · M  
The dashboard's cookie should go to one address. First levuche.com needs another way to know who is there. *Builds:* C62 step 1, 40-infra 2.7: kit writes and reads both names; `GET /api/who`  
*Files:* Levuche/kit cookie helpers; app src/app/api/who/route.ts, src/lib/session-cookie.ts  
*Covers:* C62 M73 I2-22 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P1-128 · *Alone:* yes: kit first, then the app  
*Done when:* the answer holds a name and a picture, never a session, email or role; another origin gets 403; nothing changes for who is signed in · *Tests:* T2-31

**P2-19 · levuche.com asks the app who is signed in** · website+app · P1 · M  
The website reads a creator's cookie today. Then it needs none, and buying an add-on moves to a page of the app. *Builds:* C62 step 1, website: `/api/who` when the old cookie is missing, signing out and the add-on as links to the app  
*Files:* website src/components/{auth-buttons,buy-add-on}.tsx, src/lib/{buildbase,crisp}.ts; app a page for the add-on  
*Covers:* C62 M73 I2-22 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P2-18 · *Alone:* yes, live before P2-20  
*Done when:* signed in and out read right on levuche.com; the add-on can be bought and comes back; the website keeps no session · *Tests:* T2-31

**P2-20 · A cookie for the dashboard alone, second half** · app · P0 · S  
The switch itself: the new cookie counts, the old one runs out. *Builds:* C62 steps 2 and 3: both set for 30 days, the new read first, then the old cleared  
*Files:* src/lib/session-cookie.ts, docs/AUTH.md  
*Covers:* C62 M73 I2-22 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P2-19 · *Alone:* yes, alone in its release. Undo: read the old one  
*Done when:* nobody is signed out by it; a request to any other name below levuche.com carries no session · *Tests:* T2-31

**P2-21 · The sites Worker tells the buyer site about sellers, and stops their news** · app · P0 · M  
The buyer site has no database, so it asks for a name, a picture and an address. *Builds:* C40: `StoreDirectory`, `BuyerNews`  
*Files:* SW/{store-directory,buyer-news}.ts, worker.ts, e2e/sites-patient-d1.ts  
*Covers:* M50 M25 M4 M65 I2-07 · *Waits for:* 50 buyers with two sellers · *After:* P1-64, P2-02 · *Switch:* nothing calls it yet · *Alone:* yes, live before P2-24  
*Done when:* 51 asked, 50 answered; a removed site that sold gives a working order address; one person's session never lists another's news · *Tests:* T2-08, 20

**P2-22 · Signing out everywhere covers every store** · app · P0 · M  
Someone who had an hour in the inbox keeps reading "Your purchases" at each seller for 30 days. *Builds:* C58: `StoreSessions`, `0098_buyer_access_all.sql`, `iat` in the store's cookie  
*Files:* SW/store-sessions.ts, account.ts, LIB/buyer-access.ts:19, migrations/0098_buyer_access_all.sql  
*Covers:* C58 C40 FL-20 data 2.7 I2-07 · *Waits for:* 50 buyers with two sellers · *After:* P2-21  
*Done when:* two browsers at two stores are out within a minute; signing in afterwards holds; another person stays; the database down ends nothing and says so · *Tests:* T2-30, 39

**P2-23 · A fan agrees once for every program under the same terms** · app · P0 · M  
A fan who joined before can't agree to changed terms anywhere, and is paused for it. *Builds:* C57: `FanTerms`, `LIB/fan-terms.ts` shared with the join page  
*Files:* SW/fan-terms.ts, LIB/fan-terms.ts, affiliates/join/[programId]/actions.ts  
*Covers:* C57 C40 M80 FL-27 I2-07 · *Waits for:* fans' programs live · *After:* P2-12, 21  
*Done when:* five programs, one press, five rows; one paused by its seller stays paused; the text changed in between: nothing written · *Tests:* T2-29

**P2-24 · A new Worker for buyers, deployed and shut** · app · P0 · M  
The ground of the buyer site: address, headers, limits, health and an off switch, before any screen. *Builds:* 40-infra 3 and 8.3: settings, health, headers, limits, the closed page, CSS build, checks in CI, deploy, `docs/BUYER.md`  
*Files:* app/buyer/*, package.json, .github/workflows/{ci,deploy,nightly}.yml, playwright.config.ts, eslint.config.mjs  
*Covers:* C41 M4 M22 M27 RI-14 RI-22 SB-39 I2-07 I2-08 · *Waits for:* 50 buyers with two sellers · *After:* P0-10, 22, 32, 33, P2-21 · *Switch:* `BUYER_SITE`, off  
*Done when:* health answers and says "off"; every page is the closed page; the build fails when the bundle names an org key, a server route, a database or a bucket · *Tests:* T2-24

**P2-25 · The buyer site's one route table and its one caller** · app · P0 · M  
Every request takes the same eight steps, and no path to BuildBase exists that isn't on the list. *Builds:* C41: `routes.ts`, `call()`, origin check, limiter, `next`, the frame, `buyer.js`, SB-39; lint rules 13 and 14  
*Files:* buyer/src/{routes,buildbase,headers,buyer}.ts, CMP/buyer-site/{frame,trouble}.tsx  
*Covers:* C41 M33 M34 R7.18 SB-39 F21 FL-29 · *Waits for:* 50 buyers with two sellers · *After:* P2-24 · *Switch:* `BUYER_SITE`  
*Done when:* the code's table and 10 section 7.3 are the same; everything works with `/buyer.js` blocked; a path off the list throws before it leaves; its script has its own type · *Tests:* T2-06, 22, 26

**P2-26 · Signing in on the buyer site** · app · P0 · M  
One sealed cookie, no session table, and always "whose account is this?". *Builds:* SB-30, sign-in, callback, the sealed cookie with two keys  
*Files:* buyer/src/{session,signin}.ts, CMP/buyer-site/front.tsx  
*Covers:* C41 C17 M5 M35 FL-05 RI-14 · *Waits for:* 50 buyers with two sellers · *After:* P2-04, 25 I2-05 I2-09 · *Switch:* `BUYER_SITE`  
*Done when:* a creator's cookie or session is never taken; `next` outside the list is dropped; two seal keys open an old cookie; the address is clean after the callback · *Tests:* T2-02, 03, 04

**P2-27 · Signing out of the buyer site, here or everywhere** · app · P0 · S  
"Whose account is this?" has an answer on every page and a way out on every page. *Builds:* SB-38, `/sign-out`, `/account/sign-out-everywhere` with C58 first, theme cookie  
*Files:* buyer/src/signout.ts, CMP/buyer-site/signed-out.tsx  
*Covers:* C41 C58 SB-38 SB-35 F21 M34 · *Waits for:* 50 buyers with two sellers · *After:* P2-22, 26 · *Switch:* `BUYER_SITE`  
*Done when:* the cookie is gone also with BuildBase down; Back shows nothing; the first step fails: nothing is ended and the page says so · *Tests:* T2-05, 21, 30

**P2-28 · "Your purchases" from every seller in one list** · app · P0 · M · New. app#278 closes with it  
The reason the site exists. *Builds:* SB-31, `/open/<id>`, `PurchaseRow`, states, search and filters  
*Files:* CMP/buyer-site/{purchases,purchase-row}.tsx, src/lib/buyer-site/{status,money}.ts, buyer/src/stores.ts  
*Covers:* C41 M2 M47 M65 M85 D7 FL-04 FL-05 · *Waits for:* 50 buyers with two sellers · *After:* P0-30, P1-62, P2-05, 26 · *Switch:* `BUYER_SITE`  
*Done when:* orders of two sites show; no page holds an order's link and none leads to a creator's own domain; someone else's number is 404; no picture of a product · *Tests:* T2-07, 08, 09

**P2-29 · The sellers a person bought from** · app · P2 · S  
The way back to a store without looking for a receipt. *Builds:* SB-32  
*Files:* CMP/buyer-site/sellers.tsx  
*Covers:* FL-04 M96 · *Waits for:* asked for · *After:* P2-28 · *Switch:* `BUYER_SITE`  
*Done when:* closed and removed sellers are named as such and still open orders · *Tests:* T2-08

**P2-30 · Earnings from every program, and their history** · app · P0 · M  
The owner's wish: one place for all of it. *Builds:* SB-33, history, "why it waits" in words from `why`, the switch for F-07, the line for an email that isn't the one they joined with  
*Files:* CMP/buyer-site/{earnings,earnings-history,earnings-totals,plain-address}.tsx  
*Covers:* D41 D7 C15 C35 C41 M15 M36 FL-15 FL-16 · *Waits for:* fans' programs live · *After:* P2-12, 26 · *Switch:* `BUYER_SITE`  
*Done when:* held, ready and paid add up per currency; each wait has its reason and date; the link can be copied with and without a script · *Tests:* T2-10, 23, 32, 34

**P2-31 · New terms for fans are read and agreed on the buyer site** · app · P1 · S  
One page, one box, one press for all programs. *Builds:* `/earnings/terms`, the line on SB-33  
*Files:* CMP/buyer-site/terms.tsx, buyer/src/routes.ts  
*Covers:* C57 M80 SB-33 FL-27 · *Waits for:* fans' programs live · *After:* P2-23, 30 · *Switch:* `BUYER_SITE`  
*Done when:* agreeing starts paused links at once; pressed twice, the same; changed in between, the new text shows · *Tests:* T2-25, 29

**P2-32 · One PayPal address for all programs, and who is paid** · app · P0 · M  
Given once, confirmed once, changed safely. *Builds:* SB-34 with "About you", confirm, stop and try again, fresh sign-in, "which one?" when old ones differ  
*Files:* CMP/buyer-site/paypal.tsx, buyer/src/routes.ts  
*Covers:* C14 C41 C56 M14 M77 D14 FL-16 F-11a · *Waits for:* fans' programs live · *After:* P2-09, 30 · *Switch:* `BUYER_SITE`, `sharedPayee`  
*Done when:* opening an emailed link changes nothing, its button does; a country PayPal can't pay is said before saving; a stale sign-in asks again and comes back empty; two old addresses ask which · *Tests:* T2-11, 12, 13, 27, 33, 34, 37

**P2-33 · Account: name, devices, news from sellers, light or dark** · app · P1 · M  
A buyer had no settings at all. *Builds:* SB-35 and its presses. The list of devices waits until somebody asks (M96); "Sign out everywhere" is there  
*Files:* CMP/buyer-site/account.tsx, buyer/src/stores.ts  
*Covers:* D28 C41 M50 F21 A-03 M96 · *Waits for:* 50 buyers with two sellers · *After:* P2-27 · *Switch:* `BUYER_SITE`  
*Done when:* stopping news at one seller holds there only; ending a device signs it out; one part failing leaves the rest · *Tests:* T2-20, 21

**P2-34 · Deleting the account, or getting a copy of everything** · app · P0 · M  
The screen must say what ends before it ends. *Builds:* SB-36, `/account/data`, `/account/delete/files`, the choice about held earnings  
*Files:* CMP/buyer-site/delete-account.tsx, buyer/src/routes.ts  
*Covers:* C21 C41 M23 M48 M89 D28 FL-19 A-11 · *Waits for:* 50 buyers with two sellers · *After:* P2-05, 14, 15, 33 · *Switch:* `BUYER_SITE`  
*Done when:* each thing in the way has a link; every file of every kind stands on one list first; the address is typed; changing one's mind works for 7 days · *Tests:* T2-17, 18, 19, 35, 36, 40

**P2-35 · Every form of the dashboard checks where it was sent from** · app · P0 · S  
The buyer site shares a parent address with the dashboard. *Builds:* 30-api 9.3's last rule, a test over every route and action  
*Files:* src/lib/same-origin.ts, route handlers, its test over every route and action  
*Covers:* RI-14 I2-11 · *Waits for:* 100 sellers or 1,000 orders of one · *After:* P1-128 · *Alone:* yes, before P2-26 is on  
*Done when:* a POST with the buyer site's `Origin` is 403 on each; a new route without the check fails the test

**P2-36 · A buyer who lands in the dashboard is shown the way, and every page links to the buyer site** · app · P1 · M  
They are sent to "Make your page" today. *Builds:* SS-28; links on SB-05, SB-09, SB-11 and the join page; "Pages you share" becomes a link  
*Files:* MAIN/page.tsx:86, invitations-waiting.tsx, MAIN/affiliates/pages-you-share.tsx, and those named in SB-05, SB-09  
*Covers:* D7 FL-04 · *Waits for:* 50 buyers with two sellers · *After:* P1-118, P2-28, 30 · *Switch:* `BUYER_SITE` of app and sites  
*Done when:* a new creator still lands on "new"; with the switch off no link leads to a shut site · *Tests:* T2-23

**P2-37 · Sellers see their fans, let someone back and invite** · app · P1 · M · Change app#1025; app#1022 closes with it  
A removed fan is gone for good, and invite-only can't invite. *Builds:* SS-13's rest, S-50 and S-51 with their choice, the share on an order  
*Files:* SEL/affiliates/{fans-table,fan-sheet,invite}.tsx, LIB/fan-waiting.ts:21  
*Covers:* D39 C35 C46 FL-15 I2-13 · *Waits for:* fans' programs live · *After:* P1-95, P2-16 · *Switch:* `OWNER_AFFILIATES`  
*Done when:* a waiting fan brings one email; let back means "ended, may ask again"; no address in the page's data · *Tests:* T2-16

**P2-38 · A fan is told of new terms, and paused only 30 days after them** · app · P1 · S · Change app#1023  
Who agreed is ours to know, so the notice is ours. *Builds:* F-16 in the nightly terms steps, pause and resume by C57, SB-20's phase 2 rows, PayPal box leads to SB-34  
*Files:* SW/terms-steps.ts, affiliates/join/[programId]/*, LIB/affiliate-terms.ts:32  
*Covers:* F-05 M36 M80 C51 C57 FL-27 · *Waits for:* fans' programs live · *After:* P1-120, 121, P2-23, 32 · *Switch:* a version in `FAN_TERMS_VERSIONS`  
*Done when:* one email a person 30 days before; not agreed 30 days after pauses with its reason; agreeing starts it again · *Tests:* T2-23, 25

**P2-39 · Help for buyers and fans, and the privacy page for one account over many sites** · website · P1 · S · Change app#1027 (help half)  
Links on the new pages must lead somewhere true. *Builds:* guides "Find what you bought", "Earn by sharing a page", privacy lines  
*Files:* app/docs/help/*, website privacy page  
*Covers:* SB-30 SB-35 FL-19 · *Waits for:* 50 buyers with two sellers · *After:* P2-28, 30 O2 · *Switch:* goes live with I2-18  
*Done when:* each help link of the buyer site opens its guide; the privacy page names what is kept

**P2-40 · Phase 2 is checked on dev and live, buyer site and first payments** · app · P0 · M · Change app#1028  
Two sites, two programs, one address, one payment that arrives. *Builds:* `e2e/buyer.spec.ts`, `e2e/deployed/buyer.spec.ts`, 60-tests phase 2 and its go or no-go, restore test  
*Files:* app/e2e/buyer.spec.ts, e2e/deployed/buyer.spec.ts  
*Covers:* FL-05 FL-16 RI-17 I2-10 · *Waits for:* 50 buyers with two sellers · *After:* P2-03, 10, 17, 20, 31, 34, 35, 36, 37, 38, 39  
*Done when:* 00-master's line for phase 2 is true; a buyer session is refused on every creator route; a sandbox share reads Paid · *Tests:* T2-14

### Phase 3. Requests, Inbox, Buyers (38: os 17, sdk 1, app 16, ui 2, design 1, website 1)

**P3-01 · A guest's orders, messages and returns move together when they get an account** · os · P0 · M  
Threads stay behind today, so a buyer who signs in can't read their own talk. Must be live before guests can write. *Builds:* `rekeyBuyer`, `marketplace_buyer_moves`, one catch-up run (31-data 4.13)  
*Files:* os orders.service.ts:3034, messaging.service.ts:328, new service, registry.ts  
*Covers:* C11 FL-05 data 3.1 data 3.2 · *Waits for:* ten refund emails · *After:* P1-20 · *Switch:* the old calls stay behind a setting for one release  
*Done when:* each later write made to fail is finished on the next try; the check for left-behind rows is 0 · *Tests:* T3-16

**P3-02 · A guest can write on their order by its link** · os · P0 · M · New. os#2724 stays apart (M20)  
A seller can write to a guest who can't answer. *Builds:* C11: thread routes, files 25 MB together, once until read, one message hidden and shown by staff, `mailExcerpt` in every mail that quotes  
*Files:* os routes/v1/guest/index.ts, order-threads.service.ts, messaging controllers  
*Covers:* M39 M74 B-20 S-15 FL-09 · *Waits for:* ten refund emails · *After:* P3-01 · *Switch:* `guestMessages`, off  
*Done when:* one order's link never reads another thread; after signing in the thread is theirs and the link still opens it · *Tests:* T3-16

**P3-03 · A shop helper sees orders without totals and answers buyers without touching money** · os · P1 · M · New, serves app#442  
The person who packs parcels shouldn't be an admin. *Builds:* C22 step 2: two permissions, `impliedPermissions`, `saleViewFor`, role `shop_helper`  
*Files:* os workspace-permissions.ts, workspaceGuard.ts, orders.service.ts  
*Covers:* M44 M21 · *Waits for:* asked for · *After:* P1-46 · *Switch:* a role nobody has yet  
*Done when:* each route of 30-api 9.2 walked as each role; a helper's answer holds no fee, sum or payout · *Tests:* T3-21

**P3-04 · A buyer can ask for a refund, a return, a cancel or help, in one place** · os · P0 · L  
The only way today is a mail link. *Builds:* C10: rows, options with dates and `closed`, create, reply, one live request a line, a new reason after a no  
*Files:* os new model, SM/requests.service.ts, request-schemas.ts, registry.ts  
*Covers:* M12 M13 M37 M38 M39 FL-06 FL-07 FL-08 FL-09 data 3.3 · *Waits for:* ten refund emails · *After:* P1-22, 41, P3-02, 03 · *Switch:* `requests`, off  
*Done when:* every row of the table of windows, a minute before and after; a reason outside the list is refused; another buyer's number is 404; what ended is named with its day · *Tests:* T3-01, 07, 12, 15, 27, 34

**P3-05 · Changing one's mind about a request, and being told** · os · P1 · S  
Whoever holds a leaked link could take a request back. The buyer must hear and be able to undo it. *Builds:* C10: withdraw, `undo-withdraw`, reopen, B-22, B-23 for "sent"  
*Files:* os SM/requests.service.ts, guest and me routes  
*Covers:* C10 B-22 B-23 FL-20 FL-06 S-14 · *Waits for:* ten refund emails · *After:* P3-04 · *Switch:* `requests`  
*Done when:* undone within 7 days it runs on with the rest of its clock; after 8 not; a newer request holds the line · *Tests:* T3-08, 31

**P3-06 · A seller's yes is one call that does it, and can be tried again** · os · P0 · L  
Yes without the money is worse than no. *Builds:* C10 `accept` with `act`: refund over several payments, cancel, move, new file, sent again; `retry`; the end only when the money settled  
*Files:* os SM/requests.service.ts, refunds.service.ts:483, 846, grants for extraFiles, and those named in C10  
*Covers:* C7 C52 M69 M70 M44 FL-06 FL-08 FL-10 · *Waits for:* ten refund emails · *After:* P3-04 · *Switch:* `requests`  
*Done when:* our server stops before the money goes: the next press sends one refund; two members at once, one wins; a helper can't accept money; the bank sends it back: the request lives again · *Tests:* T3-02, 03, 06, 14, 24, 25, 26, 37, 38, 43

**P3-07 · Sending something back, with who pays said before** · os · P0 · M  
Who pays the return must be known before the buyer asks, and a parcel never posted must not block the line. *Builds:* C10, returns: accept, `SELLER_PAYS_RETURN`, label, `sendBy`, `lapsedAt`, arrived damaged or empty; the fill from today's returns  
*Files:* os SM/returns.service.ts:245, P/utils/commerce/shipping-returns.ts:191, 210, registry.ts  
*Covers:* C10 FL-07 B-29 data 3.3 · *Waits for:* ten refund emails · *After:* P3-06 · *Switch:* `requests`  
*Done when:* only the units sent come back; not sent by its day: closed and free to ask again, still taken if it comes after all; the label is a fresh link each time · *Tests:* T3-11, 28, 35, 41

**P3-08 · A seller asks back, says no in words, and notes for the team stay with the team** · os · P0 · S  
The three answers that move no money, which a helper may give. *Builds:* C10 `ask`, `decline`, team note; "Whose eyes": what each side reads  
*Files:* os SM/requests.service.ts  
*Covers:* C10 C11 M44 FL-06 · *Waits for:* ten refund emails · *After:* P3-04  
*Done when:* neither a note nor Levuche's question to the seller is anywhere in the buyer's answers, searched as text · *Tests:* T3-05, 30

**P3-09 · The seven days run, stop and end as promised** · os · P0 · M  
A clock never moves money, but it must never be wrong. *Builds:* C10 clocks in the hourly pass, hold by a real bank dispute, `why`, L-01 again after 3 days  
*Files:* os request-clocks.service.ts, connectReconcile.ts:133, refunds.service.ts:2189  
*Covers:* M13 M68 FL-09 FL-11 FL-29 I3-04 · *Waits for:* ten refund emails · *After:* P1-28, P3-07, 08 · *Switch:* `requests`  
*Done when:* 3 days used, 5 silent, reply: 4 left; an inquiry holds nothing, a dispute gives back at least 2; no clock runs while money is on its way; a day without the job sends only the newest reminder · *Tests:* T3-04, 05, 10, 33

**P3-10 · Levuche can ask both sides and decide** · os · P0 · M  
The last door for a buyer whose seller is silent, by words that each side reads for itself. *Builds:* C10 `escalate`, `ask-buyer`, note with `tellSeller`, `decide` with `nothing_done`  
*Files:* os SM/requests.service.ts, commerce-staff.ts  
*Covers:* C10 C39 M74 L-01 B-15 B-18 S-19 FL-09 · *Waits for:* ten refund emails · *After:* P3-09 · *Switch:* `requests`  
*Done when:* day 6 is too early, day 7 not; a decision for the buyer with nothing done is refused; a closed site's request comes at once · *Tests:* T3-09, 15, 33

**P3-11 · Each step of a request sends its one email** · os · P1 · M · New, rest of box 1 and box 2 of os#3241  
Both sides must know whose turn it is. *Builds:* C6 and C10 rows of phase 3  
*Files:* os notifiers, template defaults  
*Covers:* C11 B-10 B-11 B-12 B-13 B-14 B-15 B-16 B-17 B-18 B-19 B-20 B-21 B-25 B-26 B-27 B-28 B-29 S-10 S-11 S-12 S-13 S-14 S-15 S-16a S-16b S-18 S-19 L-01 · *Waits for:* ten refund emails · *After:* P1-47b, P3-05, 10 · *Switch:* each event  
*Done when:* each event twice, one email; each "Not sent when" cell sends none; no seller's email holds the buyer's address

**P3-12 · New links to all orders at once** · os · P1 · S  
Someone whose inbox was open to a thief needs one press, not a hundred. *Builds:* C12 `replace-all`: the job, B-55b  
*Files:* os SM/order-links.service.ts, new queue job, me routes  
*Covers:* M16 FL-20 B-55b data 3.5 · *Waits for:* asked for · *After:* P3-01 · *Switch:* `replaceableOrderLinks` · *Alone:* yes  
*Done when:* 1,200 orders: every old link 404, every order opens from the buyer site; it stops half way and goes on; one email with no link in it · *Tests:* T3-17, 32

**P3-13 · A wrongly typed address is corrected after both inboxes had their say** · os · P1 · M  
A correction hands over files, so the old inbox has 72 hours to stop it. *Builds:* C13 correcting: ask, code, `movesAt`, the refusals with `problem`; B-56a to B-56c, S-17  
*Files:* os new SM/buyer-email.service.ts, guest, sales and server routes  
*Covers:* M45 M60 B-56b FL-20 M98 · *Waits for:* asked for · *After:* P3-01 · *Switch:* `buyerEmailCorrection`, off  
*Done when:* the code alone moves nothing; at 72 hours it moves with a new link; a live request, a real dispute or a file opened yesterday: only our staff; a bounced receipt moves at once · *Tests:* T3-18, 42

**P3-14 · An address that was moved can be put back for 30 days** · os · P0 · S  
A stranger with a leaked link and a second inbox could else keep an order for good. *Builds:* C13 stop and put back: `fromSealed`, B-56d, B-57, B-57b, L-06  
*Files:* os SM/buyer-email.service.ts  
*Covers:* M60 B-57 B-57b L-06 FL-20 S-17 · *Waits for:* asked for · *After:* P3-13 · *Switch:* `buyerEmailCorrection`  
*Done when:* stopped before: nothing moved; day 20: back, with files closed for the other; day 31: too late, and our team hears · *Tests:* T3-18

**P3-15 · A seller has a list of their buyers** · os · P1 · M  
Orders alone don't say who comes back. *Builds:* C20 with `buyer.key`, list, one buyer, the fill and nightly recount  
*Files:* os new model, SM/customers.service.ts, new routes, sale views, registry.ts  
*Covers:* M18 data 3.4 · *Waits for:* asked for · *After:* P3-01, 03 · *Switch:* `customers`, off  
*Done when:* two sellers, one buyer, two keys; a guest who signs in is one row; setting off: another app's answer is byte for byte as before · *Tests:* T3-19, 40

**P3-16 · A seller can block a buyer, and an export of buyers is told** · os · P1 · S  
Two rights that need care: one shuts a person out, the other takes a list away. *Builds:* C29; C20 export with S-55  
*Files:* os SM/customers.service.ts, guest-checkout, exports.service.ts  
*Covers:* C29 S-55 M18 · *Waits for:* asked for · *After:* P3-15 · *Switch:* `customers`  
*Done when:* blocked as a guest in capitals; the words are those of any refusal; an open request goes on; the owner hears of an export · *Tests:* T3-19, 20

**P3-17 · A seller missed the call, and the buyer chooses** · os · P1 · M  
Silence is what makes people call their bank. The seller said themselves that they missed it. *Builds:* C55: `seller_missed`, the buyer's answer, the request that opens by itself; B-35, B-35b  
*Files:* os bookings.model.ts, bookings.service.ts:1788, guest and me routes, requests.service.ts  
*Covers:* FL-13 FL-09 M40 · *Waits for:* calls going live · *After:* P3-06  
*Done when:* a new time or all the money, without the seller's word; both at once, one wins; 14 days of nothing opens a request; a closing site offers only the money · *Tests:* T3-29, 44

**P3-18 · SDK release for requests, messages, buyers and the helper** · sdk · P0 · S  
The dashboard's new screens stand on it. *Builds:* `RequestsApi`, `CustomersApi`, thread by link, link and address calls, permission names  
*Files:* sdk/src/lib/*, hooks, CHANGELOG.md  
*Covers:* C10 C11 C12 C13 C20 C22 C29 C55 · *Waits for:* ten refund emails · *After:* P3-11, 12, 14, 16, 17  
*Done when:* types match recorded answers; no change for an app on the last version

**P3-19 · Words of phase 3's emails and two boards** · design · P1 · M  
Thirty emails about someone's money, read when they're upset. *Builds:* 50-messages 4.2, 4.3, 4.12, phase 3 rows of 4.4, 4.5, 4.6, 4.17, 4.21; boards `SellingInboxFlow`, `BuyersFlow`  
*Files:* design/brand/email/html/content/*.md, canvas/  
*Covers:* every message of the phase · *Waits for:* ten refund emails · *After:* P1-57 · *Switch:* each template's event  
*Done when:* as P1-58, for these ids; the lawyer's lines are marked

**P3-20 · Creator-page parts to ask and answer, with no script** · ui · P0 · M  
The order page belongs to the creator's look. *Builds:* `RequestChoices`, `RequestForm`, `RequestPanel`, `OrderTimeline`, words in six languages  
*Files:* ui/src/organisms/order-help.tsx, molecules/order-timeline.tsx, system/words/*.ts  
*Covers:* SB-05a SB-05b F19 · *Waits for:* ten refund emails · *After:* P1-60  
*Done when:* a story per state; each form is sent with scripts off; no part shows a member's name but the seller's · *Tests:* T3-23

**P3-21 · Creator-page parts to write and send files, with no script** · ui · P1 · S  
A talk under an order, in the creator's look. *Builds:* `OrderThread`, `OrderFilePicker`  
*Files:* ui/src/organisms/order-help.tsx, molecules/order-file-picker.tsx  
*Covers:* SB-05c M39 F19 · *Waits for:* ten refund emails · *After:* P3-20  
*Done when:* a story per state; up to five files with their sizes, sent with scripts off · *Tests:* T3-23

**P3-22 · The dashboard's parts for a request, a talk and files** · app · P0 · M  
Three screens share them. *Builds:* `RequestCard`, `LevucheAsks`, `MessageThread`, `FileDrop`  
*Files:* UIK/{request-card,levuche-asks,message-thread,file-drop}.tsx, gallery  
*Covers:* SS-17 SS-09 M39 · *Waits for:* ten refund emails · *After:* P1-62  
*Done when:* every state in the gallery, both themes; "changed meanwhile" redraws the buttons

**P3-23 · Buyers' files are passed on piece by piece** · app · P0 · M  
The Worker that takes a buyer's files also serves every creator's page. Ten big forms at once must not end it. *Builds:* C42 "Uploads": size read first, the right to ask before the body, the form as a stream, two at a time  
*Files:* SW/upload-stream.ts, sites/wrangler.jsonc  
*Covers:* C42 C11 M39 I3-02 · *Waits for:* ten refund emails · *After:* P1-98  
*Done when:* ten forms of 25 MB at once: a creator's page still answers; a wrong link is refused before a byte is read; `formData()` is called nowhere on this path · *Tests:* T3-39

**P3-24 · Get help on the order page: ask, and see where it stands** · app · P0 · L · Change app#403 (it becomes the buyer's half of returns)  
The one request path, for guests and signed-in buyers. *Builds:* SB-05a, SB-05b, C42 `/order/help`, `/order/request`, `/order/undo-withdraw`, `/order/label`, two new limiters  
*Files:* SW/order-help.ts, order-paths.ts, CMP/order-view.tsx, sites/wrangler.jsonc, selling-copy/buyer/  
*Covers:* C10 D2 M38 M39 FL-06 FL-07 FL-08 FL-09 FL-17 I3-02 · *Waits for:* ten refund emails · *After:* P1-105, P3-05, 10, 20, 23 · *Switch:* `ORDER_REQUESTS`, off live  
*Done when:* a date is always BuildBase's; a too-big file keeps the words; twice pressed adds to one request; a closed site's request reaches Levuche · *Tests:* T3-02, 07, 23, 31, 34, 36

**P3-25 · Messages on the order page, with files, by link** · app · P1 · M  
A question isn't always a request. *Builds:* SB-05c, uploads through the Worker  
*Files:* SW/order-messages.ts, order-paths.ts  
*Covers:* C11 C42 M20 M39 FL-09 · *Waits for:* ten refund emails · *After:* P3-21, 24 · *Switch:* `ORDER_REQUESTS`  
*Done when:* works without a script; a file being checked says so; a blocked buyer reads why · *Tests:* T3-16

**P3-26 · Correct a mistyped address on the order page** · app · P1 · S  
The buyer's half: ask, enter the code, stop it, put it back. *Builds:* C42 `/order/email` with its two emailed links, the line that a change waits  
*Files:* SW/order-email.ts, order-paths.ts, CMP/order/email-change.tsx  
*Covers:* SB-05 C13 C42 M45 M60 FL-20 · *Waits for:* asked for · *After:* P3-14, 24 · *Switch:* `ORDER_REQUESTS`  
*Done when:* opening an emailed link changes nothing; the page names the day it moves; it works without an order link, by the code alone · *Tests:* T3-18

**P3-27 · You missed the call: a new time or the money, on the order page** · app · P1 · S  
Two buttons, no waiting for the seller. *Builds:* C42 `/order/missed`, SS-11's "I missed it"  
*Files:* SW/order-missed.ts, order-paths.ts, SEL/bookings/  
*Covers:* C55 C42 SS-11 SB-05 FL-13 B-35 · *Waits for:* calls going live · *After:* P1-94, 110, P3-17, 24 · *Switch:* `ORDER_REQUESTS`  
*Done when:* a GET changes nothing; no free time left: only the money; a second answer says what was chosen · *Tests:* T3-29

**P3-28 · Requests and messages of every seller on the buyer site** · app · P1 · S  
One look at what is open. *Builds:* SB-37, count in the menu  
*Files:* CMP/buyer-site/requests.tsx, buyer/src/routes.ts  
*Covers:* C41 FL-09 · *Waits for:* ten refund emails · *After:* P2-28, P3-24 · *Switch:* `BUYER_SITE`, `ORDER_REQUESTS`  
*Done when:* each row opens at the right place on its order; nothing is answered here · *Tests:* T3-22, 35

**P3-29 · New links to all your orders, from the buyer site** · app · P1 · S  
The page for signing out everywhere offers the second half of the repair. *Builds:* `/account/links/replace`, SB-35's line  
*Files:* buyer/src/routes.ts, CMP/buyer-site/account.tsx  
*Covers:* C12 C41 C58 SB-35 FL-20 · *Waits for:* asked for · *After:* P2-33, P3-12 · *Switch:* `BUYER_SITE`  
*Done when:* asks for a fresh sign-in, once a day, and says what will stop working · *Tests:* T3-32

**P3-30 · An Inbox in Selling, soonest first** · app · P0 · M · New. app#29 keeps its own screen, Answers  
Requests, messages and bank disputes in one list, so nothing waits unseen. app#866 was about form answers; this isn't. *Builds:* SS-16 with `boxOf`, phase 3 kinds of C47, events of phase 3  
*Files:* SEL/inbox/*, LIB/inbox.ts, to-do.ts, selling-events.ts  
*Covers:* C46 C3 S-14 FL-09 M68 I3-03 · *Waits for:* ten refund emails · *After:* P1-75, 83, P3-18, 22 · *Switch:* `ORDER_REQUESTS`  
*Done when:* late ones first; counts and list agree; an event lost changes nothing on the screen · *Tests:* T3-22

**P3-31 · Answering a request: yes, a question, or no with words** · app · P0 · M · New, takes the seller's half of app#403  
The press that gives money back. *Builds:* SS-17 and phase 3 parts of SS-09: each answer one call, "Try again" the same call, what was agreed for everyone to see  
*Files:* SEL/inbox/[requestId]/page.tsx, SEL/orders/[orderId]/{request,messages,link-tools,answer-*}.tsx  
*Covers:* C10 C7 C52 M44 M69 D2 FL-06 FL-07 FL-08 S-18 · *Waits for:* ten refund emails · *After:* P1-79, P3-30 · *Switch:* `ORDER_REQUESTS`  
*Done when:* each answer of SS-17's table; a reload or a teammate sees what was agreed and can try again; no screen makes a second step by itself; a late cancel shows the sum before the booking ends · *Tests:* T3-02, 03, 06, 24, 25, 26, 28, 37, 38, 43

**P3-32 · The seller's half of returns, and Levuche's question** · app · P1 · M  
A parcel comes back, sometimes empty. And what our team asks must not look like the buyer's words. *Builds:* SS-17: return accepted, on its way, arrived, "it's not right"; `LevucheAsks` with its day  
*Files:* SEL/inbox/[requestId]/{return,levuche-asks}.tsx  
*Covers:* C10 FL-07 FL-09 SS-17 S-16a S-16b S-19 · *Waits for:* ten refund emails · *After:* P3-31 · *Switch:* `ORDER_REQUESTS`  
*Done when:* who pays shows before the yes; "damaged or empty" needs words; an answer to our team is nowhere on the buyer's side · *Tests:* T3-11, 28, 30

**P3-33 · Buyers: a list, one person, their orders, and an export that is told** · app · P1 · M  
The menu item sellers ask for first. *Builds:* SS-18, SS-19, CSV with the yes to news from our side  
*Files:* SEL/buyers/*, LIB/buyers.ts, src/app/api/sites/[workspaceId]/buyers/route.ts  
*Covers:* C20 C29 M18 M25 M83 M86 · *Waits for:* asked for · *After:* P3-18, 22 · *Switch:* `customers`  
*Done when:* a helper sees no sums; "Deleted buyer" has no address; the file's yes to news is the seller's own · *Tests:* T3-19, 20

**P3-34 · Shop helper in the team, with a dashboard that fits** · app · P1 · M · Change app#442  
The role is worth nothing if its screens show refusals. *Builds:* SS-27, `seeOrders` and `respond`, menu and To do for a helper  
*Files:* src/lib/permissions.ts, docs/ROLES.md, and those named in SS-27  
*Covers:* C22 M44 S-62 · *Waits for:* asked for · *After:* P3-30 · *Switch:* offered once the role is made in the console  
*Done when:* each refused call is made directly and refused; a helper made viewer while a window is open loses the press · *Tests:* T3-21

**P3-35 · Levuche's team sees a request that reached it, asks and decides** · app · P0 · M  
The last door for a buyer whose seller is silent. *Builds:* SS-29 requests, C48 phase 3 actions: ask the seller, ask the buyer, decide, hide and show a message, a locked address  
*Files:* MAIN/staff/requests/*, staff/actions.ts, src/lib/staff-orders.ts  
*Covers:* C10 C13 C39 M74 L-01 B-15 FL-09 FL-20 · *Waits for:* ten refund emails · *After:* P1-124, P3-18 · *Switch:* `STAFF_ORDERS`, `ORDER_REQUESTS`  
*Done when:* each look is logged; both sides get the words; no refund button here · *Tests:* T3-09, 18, 30

**P3-36 · An order's link is asked for when it is needed** · app · P1 · S  
A stored link is a key lying in a drawer, and wrong after a replace. *Builds:* `0100_no_stored_link.sql`, after one release without a reader  
*Files:* migrations/0100_no_stored_link.sql, LIB/service-orders.ts  
*Covers:* C23 C12 data 3.6 · *Waits for:* custom work going live · *After:* P1-93 · *Alone:* yes, one release after its last reader  
*Done when:* no code names the column; service emails still carry a working link

**P3-37 · Help and terms for asking, answering and blocking** · website · P1 · S · New, label `legal`  
The clock is a promise, so it stands in the terms first. *Builds:* guides for buyers and sellers; the lawyer's windows  
*Files:* app/docs/help/*, terms pages  
*Covers:* M13 M38 FL-06 · *Waits for:* ten refund emails · *After:* P3-24, 32 O2 · *Switch:* live before `ORDER_REQUESTS` is on  
*Done when:* windows in the setting, on the screen and in the terms are the same numbers

**P3-38 · Phase 3 is checked on dev and live** · app · P0 · M  
A guest and a signed-in buyer both get an answer and their money. *Builds:* 60-tests phase 3 and its go or no-go, clock test, restore test  
*Files:* app/e2e/requests.spec.ts  
*Covers:* FL-06 FL-07 FL-08 FL-09 FL-20 I3-04 · *Waits for:* ten refund emails · *After:* P3-19, 25, 26, 27, 28, 29, 33, 34, 35, 36, 37  
*Done when:* 00-master's line for phase 3 is true on the owner's own site for a week · *Tests:* T3-13

### Phase 4. Finish the account (13: os 6, sdk 1, app 5, design 1)

**P4-01 · A person can have a second email** · os · P0 · M  
People buy with one address and sign up with another. *Builds:* C16: `users_emails`, add, code, main, remove; every write of the main address writes its row; the fill  
*Files:* os new model, services/auth/email-change.service.ts:92, 183, registry.ts  
*Covers:* M17 M47 FL-21 A-05 A-05b A-06 A-08 data 4.1 data 4.2 M96 · *Waits for:* asked for · *After:* P2-02 · *Switch:* `multipleEmails`, off · *Alone:* yes: nothing reads it yet  
*Done when:* two people confirm one address, one wins; a taken address answers like a free one until the code; the main one can't be removed; people = main rows · *Tests:* T4-01, 02

**P4-02 · Signing in works with either address, and old orders come home** · os · P0 · M  
The door reads the new rows only after they were right for a week. *Builds:* C16: `findUserByVerifiedEmail` for every way in, the undo link, join of orders; refused for a buyer session that is also a creator's  
*Files:* os code, link and Google sign-in, orders.service.ts:3034  
*Covers:* C16 C9 M17 M47 FL-21 data 4.3 · *Waits for:* asked for · *After:* P4-01 · *Switch:* `multipleEmails` · *Alone:* yes, a week after the fill is clean  
*Done when:* code, link and Google open the same account; "This wasn't me" within 72 hours ends every session, at the stores too; a buyer session can't change the dashboard's way in · *Tests:* T4-01, 03, 09

**P4-03 · One membership a person in a workspace** · os · P0 · S · New  
Doubles must go before ownership can move. *Builds:* 31-data 5.6 step 4.4: the clean-up, then the unique index  
*Files:* os migrations/registry.ts, audit-workspace-memberships  
*Covers:* C18 data 4.4 · *Waits for:* asked for · *After:* P1-128 · *Switch:* none · *Alone:* yes, alone in its release  
*Done when:* the audit reads 0 before the index is built; the higher role is kept, both are logged

**P4-04 · A workspace can have a seller after a seller** · os · P0 · M  
A handover starts a new seller while the old one winds down. The only step of the plan that swaps a unique index. *Builds:* 31-data 5.6 steps 4.5, 4.6: new indexes first, checked, the old one last; `sellerOfWorkspace()` reads `current`  
*Files:* os sellers.model.ts:212, SM/sellers.service.ts, migrations/registry.ts  
*Covers:* C18 M83 data 4.5 data 4.6 · *Waits for:* asked for · *After:* P1-03, P4-03 · *Switch:* none, no second seller exists yet · *Alone:* yes, alone in its release  
*Done when:* rows before = live sellers after; both new indexes read `succeeded` before the old one goes; every list still answers the same · *Tests:* T4-08

**P4-05 · An owner offers a site, and the other person says yes** · os · P0 · M · Change app#578 (what BuildBase does), new in os  
Sites get sold and shared; today it takes a new site. *Builds:* C18 calls: offer, take back, accept, decline, `problems`, 7 days; S-70, S-72a, S-72b, S-73  
*Files:* os new services/workspace/ownership.service.ts, workspaces.model, routes  
*Covers:* M42 FL-22 S-70 S-73 S-72a S-72b data 4.7 · *Waits for:* asked for · *After:* P4-04 · *Switch:* `ownerChange`, off  
*Done when:* each `problem` stops the offer and again the yes; accepted twice is one change; a site that never sold changes at once · *Tests:* T4-04

**P4-06 · Handing over runs in seven steps that can stop anywhere** · os · P0 · M  
If a server stops half way, the hourly pass finishes, and nobody owns half a site. *Builds:* C18 and 31-data 4.15: the seven steps, `formerOwnerId`, `originalCreatedBy`, `workspace.owner_changed`; S-71a, S-71b, S-74  
*Files:* os services/workspace/ownership.service.ts, connectReconcile.ts:133  
*Covers:* M42 M83 M76 FL-22 S-71a S-71b S-74 data 4.7 · *Waits for:* asked for · *After:* P1-34, P4-05 · *Switch:* `ownerChange`  
*Done when:* stopped after each step it ends the same way; old receipts name the old seller; the old owner refunds an old order and is refused on a new one · *Tests:* T4-05, 06, 08

**P4-07 · SDK release for emails and handover** · sdk · P1 · S  
Types and hooks for two new screens. *Builds:* `AccountApi.emails`, `WorkspacesApi.ownership`  
*Files:* sdk/src/lib/*  
*Covers:* C16 C18 · *Waits for:* asked for · *After:* P4-02, 06  
*Done when:* as P2-16

**P4-08 · Words of the second email and handover emails** · design · P1 · S  
Two of them say "this wasn't me". *Builds:* 50-messages 4.18, 4.20 (phase 4)  
*Files:* design/brand/email/html/content/*.md  
*Covers:* every message of the phase · *Waits for:* asked for · *After:* P1-57 · *Switch:* each template's event  
*Done when:* as P1-58, for these ids

**P4-09 · One tap from the buyer site into a seller's own address** · app · P1 · M  
No second sign-in at a store the person bought from. *Builds:* C40 `StoreDoor`, then `/go/<workspace id>` with its "Continue" page, in two releases  
*Files:* SW/store-door.ts, worker.ts, buyer/src/routes.ts, buyer/wrangler.jsonc  
*Covers:* C41 C40 M49 M65 SB-31 SB-32 FL-23 I4-02 M96 · *Waits for:* asked for · *After:* P2-28 · *Switch:* its binding · *Alone:* yes, sites before buyer  
*Done when:* the link works once and for 60 seconds; nothing bought there is refused; the store opens signed in on its levuche.page address, with scripts off too · *Tests:* T4-07

**P4-10 · Add, confirm and remove an email on the buyer site** · app · P1 · M  
Older orders come home by themselves. *Builds:* SB-40, undo page that works signed out  
*Files:* CMP/buyer-site/account.tsx, buyer/src/routes.ts  
*Covers:* C16 C41 C58 M47 FL-21 M96 · *Waits for:* asked for · *After:* P2-33, P4-07 · *Switch:* `multipleEmails`  
*Done when:* found orders are counted on the screen; the emailed undo changes nothing until its button is pressed · *Tests:* T4-01, 03, 09

**P4-11 · The screens of a handover, for both sides** · app · P0 · M · Change app#578 (the screens)  
What moves and what stays must be read by both. *Builds:* SS-26: offer, what moves and what stays, the yes, the new owner lands on Start selling  
*Files:* SITE/hand-over/*, MAIN/handover/[offerId]/page.tsx  
*Covers:* C18 M42 M76 FL-22 SS-02 · *Waits for:* asked for · *After:* P1-91, P4-07, 08 · *Switch:* `ownerChange`  
*Done when:* both read the same list before the yes; terms and seller details are asked again; an offer can be taken back until it is accepted · *Tests:* T4-04

**P4-12 · After a handover each seller sees their own, and buyers find their orders** · app · P0 · M  
The new owner must not read a buyer who never bought from them. *Builds:* C46's step for `workspace.owner_changed`, `site_sellers` with its end, B-50 with handover words, old orders on the neutral page, fans told  
*Files:* src/lib/selling-events.ts, LIB/{closing,seller-of-site}.ts, SW/order.ts, SW/buyer-email-run.ts  
*Covers:* C43 C46 M83 M25 M31 FL-22 B-50 F-15 I4-04 · *Waits for:* asked for · *After:* P1-117, P4-07, 08 · *Switch:* `ownerChange`  
*Done when:* each list, count, export, To do and email audience asked as the new and the old owner: own rows only; a late payout notice of the old seller reaches the old owner · *Tests:* T4-06, 08

**P4-13 · Phase 4 is checked on dev and live** · app · P0 · S  
Three journeys between accounts. *Builds:* 60-tests phase 4 and its go or no-go, restore test  
*Files:* app/e2e/  
*Covers:* FL-21 FL-22 FL-23 · *Waits for:* asked for · *After:* P4-09, 10, 11, 12  
*Done when:* 00-master's line for phase 4 is true in production

### Phase 5. New types (outline) (7: os 3, app 4)

**P5-01 · Tickets: a code for each guest, checked in once** · os · P1 · L · Change app#376, app#377; parent app#345  
Outline, split when phase 4 is live. Storage 31-data 4.16. *Builds:* C31: tickets, check-in, change and cancel an event, B-90 to B-93  
*Covers:* B-91 B-92 data 5.1 · *Waits for:* asked for · *After:* P1-16, 47b · *Switch:* the item type, off  
*Done when:* one code opens once; a refund ends it; a new date gives 14 days to give it back · *Tests:* T5-05, 06, 07

**P5-02 · Sell a ticket, show it, check people in** · app · P1 · L · Change app#377, app#378; app#273 for numbers left; parent app#345  
Outline: product sheet, sale card, order page part, door screen for owner, admin and helper. *Builds:* SB-50, attendees on SS-09  
*Covers:* FL-25 C42 · *Waits for:* asked for · *After:* P1-76, 102, P5-01 · *Switch:* the item type  
*Done when:* the code can be read on a small phone; the door says used, wrong event or not valid · *Tests:* T5-05, 07

**P5-03 · Memberships: guests manage their own, sellers end one, renewals are told** · os · P1 · L · Change app#386 (BuildBase half), parent app#346; part of os#2516, os#3262, os#3263 box 2  
Outline. BuildBase sells and renews them today. *Builds:* C32, C19 and C2's membership rows seen again, B-80 to B-88, 7 days of grace  
*Covers:* B-81 B-82 B-83 B-84 B-85 B-86 B-87 · *Waits for:* memberships going live · *After:* P1-37, 47b · *Switch:* the item type  
*Done when:* a year on the test clock sends each notice once; a card refused, then paid, never loses access inside the grace · *Tests:* T5-01, 03, 04

**P5-04 · Join, change and leave a membership; pages for members only** · app · P1 · L · Change app#382, app#383, app#384, app#385; parent app#346; app#271 and app#277 stay later  
Outline. Pages live under `/order/` and `/account/`, never at `/members` (40-infra 2.5). *Builds:* SB-51, members on SS-18, access asked at each open  
*Covers:* FL-24 C42 · *Waits for:* memberships going live · *After:* P3-33, P5-02, 03 · *Switch:* the item type  
*Done when:* leaving is as easy as joining; what ends when is a date on the screen · *Tests:* T5-02

**P5-05 · Courses: lessons that open in order, video by a short link** · os · P2 · L · Change app#389 (BuildBase half)  
Outline. The owner first decides where video lives (I5-03). *Builds:* C33, B-95, B-96  
*Waits for:* asked for · *After:* P1-16 I5-03 · *Switch:* the item type  
*Done when:* a locked lesson's address is never sent; a new lesson is one email a day at most

**P5-06 · Make, sell and follow a course** · app · P2 · L · Change app#389, app#390, app#391  
Outline. Progress is kept by grant, never by page or a hash of an email. *Builds:* SB-52, `0101_course_progress.sql`, lesson editor, students  
*Covers:* FL-26 C42 data 5.2 I5-04 · *Waits for:* asked for · *After:* P5-04, 05 · *Switch:* the item type  
*Done when:* progress follows the buyer to a new address; every lesson works without a script · *Tests:* T5-08

**P5-07 · Each new type is checked on dev and live, one at a time** · app · P1 · M · Change app#379, app#380, app#387, app#388, app#392, app#393  
Outline. Same order page, request path and Buyers list, or it isn't done. *Builds:* 60-tests phase 5 per type; requests, refund, dispute, close, handover, erasure tried with each  
*Covers:* FL-24 FL-25 FL-26 · *Waits for:* asked for · *After:* P5-06  
*Done when:* 00-master's line for phase 5 is true for the type before its production type is published · *Tests:* T5-09

### Phase 6. Blocked countries (outline) (4: os 2, app 2)

**P6-01 · Invoices, credit notes and tax totals a tax office accepts** · os · P1 · L · New, box 2 of os#3246  
Outline, after the adviser's written answer (O3). *Builds:* 31-data 4.16 `marketplace_documents`, `marketplace_tax_totals`; numbering, credit notes, euro amounts  
*Covers:* M28 C5 data 6.1 I6-02 · *Waits for:* asked for · *After:* P1-12, 27 I6-01 · *Switch:* a setting, off  
*Done when:* totals are the sum of the orders; a document is never changed, only followed by another · *Tests:* T6-03, 04

**P6-02 · The right to withdraw, as its own kind of request** · os · P1 · M  
Outline. EU and UK buyers have 14 days, and a button of its own. *Builds:* kind `withdrawal` in C10, B-99, the waiver line for downloads  
*Covers:* M28 FL-06 · *Waits for:* asked for · *After:* P6-01 · *Switch:* a setting, off  
*Done when:* it can't be declined inside its days; the receipt of it is never held back · *Tests:* T6-02

**P6-03 · Open one region: prices with tax, currency, button, country list** · app · P1 · L · Change app#199, app#352, app#353; app#1457 closes when its country opens  
Outline. EU and UK first, then India, Brazil, Mexico. Cuba, Iran and North Korea never. *Builds:* `buyer-countries.ts:70`, `/buy` and `/order` lines, seller's tax set-up  
*Covers:* M28 FL-28 SB-01 SB-05 R7.17 RI-22 I6-04 · *Waits for:* asked for · *After:* P6-02 · *Switch:* the country list, one region a release  
*Done when:* a buyer in the region pays, reads the tax and can withdraw; the three countries stay refused · *Tests:* T6-01

**P6-04 · Each region is checked with the adviser before the next** · app · P1 · M  
Outline. *Builds:* 60-tests phase 6  
*Covers:* FL-28 · *Waits for:* asked for · *After:* P6-03  
*Done when:* the adviser read a real invoice, a credit note and a month's totals · *Tests:* T6-04

## 3. Owner steps

**Release 1's steps stand in 1A.4, in their order, and not again here.** Ids I.. are the steps of 40-infra 11: where to press, the check and the undo stand there. OW.. are ours. O is the owner; "with his yes" means an agent may do it after his yes for that step. The agents' own I-steps are inside the packages that cover them. A step whose *After* names a package comes with that package's trigger. **Bold** ones can't wait.

**Phase 0**

| Step | Who | Do | After |
|---|---|---|---|
| I0-02 | O | Ask for a store sign-in link on dev and see that the email comes (os#3352 is merged) |  |
| I0-05 | O | Look at who has access, by 40-infra 11 |  |
| I0-06 | O | Read BuildBase's plan limits and two settings, `AFFILIATES_PAYPAL` and `LIVE_SELLING_PILOT`, and write the numbers down |  |
| I0-07 | O | A new key for dev, with an end date a year on and a line in the calendar |  |
| I0-09 | O, or A with his yes | The rest of the address book, by 40-infra 2.7 | I0-32 |
| I0-10 | O | The encryption setting of both domains |  |
| I0-11 | O | GitHub's rules as the docs say |  |
| I0-19 | O | Merge BuildBase's key ring with its trigger. Then the new order links: both kinds open, the new kind is signed, a week later the old name stays saved | P0-15, 16 I0-29 |
| I0-34 | O | Make two "are you a person" boxes in Cloudflare (Turnstile) and save their keys; then `checkoutLimits` on, dev first | P0-14 P0-13 |
| I0-20 | O | The key that may only start a checkout: role, key, secret, dev then live | P0-11 |
| I0-22 | O | Where alerts about reports go; dev's link to the buyer terms; one event unticked on dev |  |
| I0-23 | O | Three more uptime checks | P0-10 |
| I0-25 | O | Signed DNS for levuche.page, last, on a quiet day |  |

**Phase 1**

| Step | Who | Do | After |
|---|---|---|---|
| OW1-1 | O | Yes to two clean-ups, from two read-only lists (data 1.7) | P1-35a, 35b, 37 |
| I1-05 | O | Save `BUYER_KEY_SECRETS` on app and sites, dev and live. Never remove it | P1-64 |
| I1-06 | O, or A with his yes | Tick phase 1's events on dev and make each happen once | P1-68 I0-16 |
| I1-14 | A, O | The restore in its long form on dev, with the pause of all writes, the hourly job and the split keys (31-data 7.2, DA-10) | P0-09, 40, P1-69, 70 I1-11 |
| I1-09 | O | Tick the events live | I1-07 P1-68 |
| I1-11 | O | Split the server keys: `levuche-sites`, `levuche-app`, `levuche-content` and `levuche-scripts`, with the buy key five. Dev for a week, then live. The staff right on the app's key alone, the scripts' key only in GitHub | P1-06, 07a, 07b |
| I1-17 | O | Phase 1's screens on, one release each: disputes, then staff, then closing as the last | I1-09 I1-11 P1-127, dev half |
| I1-12 | O | News from sellers on, with its daily cap, when he wants it | P1-64, 116 |
| O2 | O | The terms are read once, all at the same time |  |
| O3 | O | The tax rules are read once |  |
| I1-13 | O | After O2, O3 and O10: the terms go out, 30 days pass, then calls, shipped products and services open live, one a week. `largeSellerCheck` is on before shipped products | O2 P1-127, live half |

**Phase 2**

| Step | Who | Do | After |
|---|---|---|---|
| I2-01 | O | Confirm the address buyer.levuche.com (O1) |  |
| I2-02 | O | Merge BuildBase's phase 2: first the reach of a sign-in and the counting, then the rest | P2-02, 03 |
| I2-03 | O | Our team's sign-in in front of buyer-dev | P2-24 |
| I2-04 | O | Dev: a code in place of a link in sign-in emails |  |
| I2-05 | O | Dev: the buyer site's sign-in client, with `access: buyer` before anyone signs in | I2-02 |
| I2-06 | O | GitHub, development: the client's id, and the address of the sign-in page for the file | I2-05 |
| I2-09 | O | Two secrets on the dev Worker | P2-24 |
| I2-12 | O | PayPal's test account; one payment that arrives; then **dev back to 72 hours, confirm, hold 30, least $25, joining by approval, the same day** (app#1029, os#2533) | P2-08 |
| I2-14 | O | Links to terms, privacy and help, and our words, on the sign-in page | P2-17 |
| I2-15 | O | Live: the client and its id. The two secrets wait for I2-16 | P2-02 |
| I2-16 | O | Release with `BUYER_SITE` off, then the two secrets, other values than dev | P2-40, dev half |
| I2-18 | O | Second release: the buyer site is open. Somebody on neither team buys on two sites and finds both | I2-16 |
| I2-17 | O | Alert, two uptime checks, a line on the status page | I2-18 |
| I2-13 | O | Tick `affiliate.joined` live | P2-37 |
| OW2-1 | O | Write each seller's site address once with the script (data 2.5) | P1-70 |
| I2-20 | O | Links to the buyer site everywhere, the one in receipts last | I2-18 P2-36 |
| I2-21 | O | Fans are paid live: PayPal (O9) with fans' money in its own balance, country and name asked first, fans' terms out, sellers' programs on | I2-18 O2 O3 P2-10 |
| I2-22 | O | The dashboard's own cookie: release the kit and the app, then the website, then the switch, dev first | P2-18, 19, 20 |
| I2-19 | O | Only a look: store sign-in is still on (I1-07a, in Release 1) |  |

**Phase 3**

| Step | Who | Do | After |
|---|---|---|---|
| I3-01 | O | Merge BuildBase's phase 3 | each slice |
| OW3-1 | O | Make the role "Shop helper" in both consoles | P3-03 |
| OW3-2 | O | Start two BuildBase scripts after their dry lists: rows left behind by past sign-ins (data 3.2), returns turned into requests (data 3.3) | P3-01, 07 |
| I3-03 | O | Events and notices of phase 3, dev, then live after the release | P3-11 |
| I3-05 | O, lawyer | Clocks and windows as the lawyer left them. Not in I1-13's terms: 30 days more | O2 |
| I3-06 | O | Release; asking for refunds on for his own site for a week, then for all | P3-38, dev half I3-05 |
| I3-07 | O | The firm mail rule on `mail.levuche.com` |  |
| I3-08 | O | Look at the email day; raise the plan at 60% |  |

**Phase 4**

| Step | Who | Do | After |
|---|---|---|---|
| I4-01 | O | Merge BuildBase's phase 4 in the order P4-01, 03, 04, then the rest; the count of doubles is read before each unique index | each slice |
| I4-03 | O | Events and notices of phase 4 | P4-08 |
| I4-05 | O | A date for BuildBase's next database upgrade |  |

**Phase 5**

| Step | Who | Do | After |
|---|---|---|---|
| I5-01 | O | One parent branch per type, merged one at a time | P5-01 |
| I5-02 | O | Types on dev, failed-payment mails, 7 days of grace | P5-01 |
| I5-03 | O | Decide where course videos live, from a table of costs |  |
| I5-05 | O | Terms, 30 days, one type at a time live (tickets app#345, memberships app#346) | P5-07 |

**Phase 6**

| Step | Who | Do | After |
|---|---|---|---|
| I6-01 | O, adviser | The written answer (O3) |  |
| I6-02 | O | Merge the invoice work after the adviser read samples | P6-01 |
| I6-03 | O | Stripe Tax, registrations, EUR and GBP | I6-01 |
| I6-05 | O | One region a release, a week apart | P6-04 |

Gone since round 2 (M93): I1-10 and I1-16, the move of dev and of live to a second database, and OW1-2, the drop of the old tables. Whatever waited for them waits for I0-16.

## 4. What blocks what, and what can run side by side

An arrow means "must be done first"; an arrow that follows from others is left out. Numbers are the packages of the phase, boxes are repositories, round ones are owner steps. Packages of Release 1 have their own map (1A.3) and are taken as done here. An arrow from another phase isn't drawn: the *After* line has it. The gates of the phases aren't drawn either, since they block nothing (1A.6).

**Lanes.** One agent for each lane; apart from the busy files, lanes don't share files. Inside a lane, one after the other. More agents than lanes only wait for each other. **Busy files, one open pull request at a time:** `SW/serve.ts`, `SW/order.ts`, `SW/buy.ts`, `SW/worker.ts`, `CMP/order-view.tsx`, `app/docs/ROLES.md`, `docs/SITES.md`, `selling-events.ts`, both wrangler files; in os `orders.service.ts`, `refunds.service.ts`, `system-event-emitter.service.ts`, `notification.service.ts`, `system-events.ts`, `migrations/registry.ts` (a new entry is always the last line). Whoever adds a line to a list rebases last.

**Phase 0**, without what Release 1 took

```mermaid
flowchart LR
  subgraph os
   n012[12]; n013[13]; n015[15]; n018[18]
  end
  subgraph app
   n009[09]; n010[10]; n011[11]; n014[14]; n016[16]; n022[22]; n027[27]; n032[32]; n033[33]; n034[34]; n035[35]; n036[36]
  end
  subgraph ui
   n029[29]; n030[30]; n031[31]
  end
  subgraph kit
   n028[28]
  end
  subgraph design
   n038[38]
  end
  subgraph website
   n037[37]
  end
  I0_29(["I0-29"])
  I0_29 --> n015
  n009 --> n010
  n010 --> n011 & n027
  n012 --> n013
  n013 --> n014
  n028 --> n033 & n037
  n029 --> n030 & n033 & n034
  n031 --> n035
  n032 --> n035
  n033 --> n036
```

Longest chain: P0-09, 10, 11, 39.

| Lane | In this order | Its files |
|---|---|---|
| BuildBase, limits and links | P0-12, 13, 15 | rate limits, `guest-checkout-limits.ts`, `order-token.ts` |
| BuildBase, email engine | P0-18 | template engine |
| App, data and Workers' set-up | P0-27 | migrations, `deploy.yml`, `backup.yml`, archive |
| App, switches, health, buying | P0-09, 10, 11, 14, 16, 22 | wrangler files, `serve.ts` health, `buy.ts` |
| Looks of creators' pages | P0-29, 30, 31, 34 | ui, `accessibility.ts` |
| Looks of the dashboard | P0-28, 32, 33, 35, 36 | kit, `app-ui`, `render.tsx`, `selling-copy` |
| Website, skills | P0-37, 38 | their own repositories |
| Gate | P0-39 |  |

**Phase 1**, without what Release 1 took

BuildBase and SDK:

```mermaid
flowchart LR
  subgraph os
   n101b[01b]; n102[02]; n103[03]; n106[06]; n107b[07b]; n108[08]; n109b[09b]; n110[10]; n111[11]; n114[14]; n115[15]; n116[16]; n117[17]; n118[18]; n119b[19b]; n120[20]; n121[21]; n122[22]; n123[23]; n128[28]; n129[29]; n130[30]; n131[31]; n132[32]; n133[33]; n134[34]; n135b[35b]; n136[36]; n137[37]; n138[38]; n139[39]; n140[40]; n141[41]; n142[42]; n143[43]; n146[46]; n147b[47b]; n148[48]; n149[49]; n150[50]; n151[51]; n152[52]; n153[53]; n1129[129]
  end
  subgraph sdk
   n154[54]; n155[55]; n156[56]
  end
  n101b --> n103 & n110 & n111 & n114 & n121 & n128
  n102 --> n106 & n109b & n122
  n103 --> n122 & n131
  n106 --> n107b & n111 & n120 & n123 & n143
  n107b --> n108 & n131
  n110 --> n117 & n119b
  n114 --> n115 & n116 & n147b
  n116 --> n117 & n118 & n119b & n138 & n140 & n149
  n117 --> n155
  n118 --> n154
  n119b --> n120
  n120 --> n155
  n122 --> n155
  n128 --> n129 & n130
  n129 --> n151
  n130 --> n154
  n131 --> n132
  n132 --> n133 & n135b & n146
  n133 --> n134 & n1129
  n134 --> n154
  n135b --> n136
  n136 --> n137
  n137 --> n154 & n156
  n138 --> n139
  n139 --> n155
  n140 --> n155
  n141 --> n155
  n142 --> n155
  n147b --> n148
  n148 --> n149 & n150 & n151
  n150 --> n152
  n152 --> n153 & n154
```

Levuche:

```mermaid
flowchart LR
  subgraph app
   n162[62]; n164[64]; n165[65]; n167[67]; n168[68]; n169[69]; n170[70]; n171[71]; n172[72]; n173[73]; n174[74]; n175[75]; n176[76]; n177[77]; n178[78]; n179[79]; n180[80]; n181[81]; n182b[82b]; n183[83]; n184[84]; n185[85]; n186[86]; n187[87]; n188[88]; n189[89]; n190[90]; n191[91]; n192[92]; n193[93]; n194[94]; n195[95]; n196[96]; n197[97]; n198[98]; n199[99]; n1101[101]; n1102[102]; n1103[103]; n1104[104]; n1105[105]; n1106[106]; n1107[107]; n1108[108]; n1109[109]; n1110[110]; n1111b[111b]; n1112[112]; n1113[113]; n1114[114]; n1115[115]; n1116[116]; n1117[117]; n1118[118]; n1119[119]; n1120[120]; n1121[121]; n1122[122]; n1123[123]; n1124[124]; n1125[125]; n1130[130]
  end
  subgraph ui
   n160[60]; n161[61]
  end
  subgraph design
   n157[57]; n158[58]; n159b[59b]
  end
  subgraph website
   n1126b[126b]
  end
  I1_05(["I1-05"]); O2(["O2"])
  I1_05 --> n164
  O2 --> n1126b
  n157 --> n158 & n159b
  n159b --> n193 & n1117
  n160 --> n161 & n1102 & n1120
  n161 --> n1111b
  n162 --> n176 & n184 & n189
  n167 --> n1109 & n1124
  n168 --> n169 & n193
  n169 --> n170 & n181 & n1121 & n1124
  n170 --> n172
  n171 --> n172 & n1119
  n172 --> n173 & n184 & n1115 & n1117 & n1125
  n174 --> n175 & n181 & n182b & n187 & n188 & n189 & n190
  n175 --> n176
  n176 --> n177 & n178 & n179 & n180 & n186 & n1107
  n177 --> n193 & n194
  n178 --> n1126b
  n179 --> n1103
  n180 --> n197
  n181 --> n183 & n191
  n182b --> n195
  n183 --> n197 & n1122
  n184 --> n185 & n1126b
  n186 --> n1126b
  n187 --> n197
  n189 --> n191
  n190 --> n191 & n192 & n197
  n191 --> n1122 & n1130
  n192 --> n1122
  n193 --> n1104
  n194 --> n197
  n195 --> n197
  n198 --> n199
  n199 --> n1101 & n1102 & n1106 & n1108 & n1109 & n1110 & n1115 & n1118
  n1102 --> n1103 & n1104 & n1105 & n1123
  n1105 --> n1107
  n1111b --> n1118
  n1112 --> n1113 & n1123
  n1113 --> n1114
  n1116 --> n1117 & n1118
  n1121 --> n1122
  n1124 --> n1125
  n1125 --> n1130
```

Longest chain: P1-02, 06, 07b, 31, 32, 35b, 36, 37, 54, 76, 77, 94, 97, 127.

| Lane | In this order | Its files |
|---|---|---|
| BuildBase A, orders and facts | P1-01b, 02, 09b, 16, 17, 19b, 21, 22 | `orders.service.ts`, `order-schemas.ts`, invoices |
| BuildBase B, trail, staff, sellers | P1-03, 06, 07b, 08, 18, 23, 43, 129 | `commerce-events.service.ts`, `commerce-staff.ts`, `sellers.service.ts` |
| BuildBase C, guests and links | P1-10, 11, 20 | guest routes, `order-token.ts` |
| BuildBase D, refunds and disputes | P1-28, 29, 30, 41 | `refunds.service.ts`, disputes |
| BuildBase E, closing and accounts | P1-31, 32, 33, 34, 35b, 36, 37 | wind-down, `erasure.service.ts`, `account-deletion.service.ts` |
| BuildBase F, parcels, deposits, calls | P1-38, 39, 40, 42, 52, 53 | `shipments.service.ts`, `parts.service.ts`, `bookings.service.ts` |
| BuildBase G, emails | P1-14, 15, 47b, 48, 49, 50, 51 | `notification.service.ts`, `system-event-emitter.service.ts`, `system-events.ts` |
| BuildBase H, agents | P1-46 | sessions, guards |
| SDK | P1-54, 55, 56 | sdk |
| Words, website | P1-57, 58, 59b, 126b | `design/brand/email`, help guides |
| App data | P1-64, 65, 67 | migrations, stores, `buy.ts` `keep()` |
| App jobs and closing | P1-68, 69, 70, 71, 72, 73, 81, 117, 121 | `worker.ts`, `selling-events.ts`, `delete-site.ts` |
| Order page | P1-60, 98, 99, 101, 102, 105, 106, 108, 109, 110, 115, 123 | `serve.ts`, `order.ts`, `order-view.tsx` |
| Buying and signing in | P1-61, 111b, 112, 113, 114, 116, 118, 119, 120 | `buy.ts`, `buy-view.tsx`, `account.ts`, join page |
| Seller's orders | P1-62, 74, 75, 76, 77, 78, 79, 80, 86, 93, 94, 103, 104, 107 | `SEL/orders`, menu, `SEL/service-orders`, `SEL/bookings` |
| Seller's set-up and money screens | P1-82b, 87, 88, 89, 90, 91, 92, 95, 122 | `SEL/setup`, `SEL/details`, products, editor |
| Home, closing screens, staff, looks | P1-83, 84, 85, 96, 97, 124, 125, 130 | To do, `SITE/close`, staff, theme |
| Gate | P1-127 |  |

**Phase 2**

```mermaid
flowchart LR
  subgraph os
   n201[01]; n202[02]; n203[03]; n204[04]; n205[05]; n206[06]; n207[07]; n208[08]; n209[09]; n210[10]; n211[11]; n212[12]; n213[13]; n214[14]; n215[15]
  end
  subgraph sdk
   n216[16]
  end
  subgraph app
   n220[20]; n221[21]; n222[22]; n223[23]; n224[24]; n225[25]; n226[26]; n227[27]; n228[28]; n229[29]; n230[30]; n231[31]; n232[32]; n233[33]; n234[34]; n235[35]; n236[36]; n237[37]; n238[38]
  end
  subgraph kit
   n218[18]
  end
  subgraph design
   n217[17]
  end
  subgraph website
   n219[19]; n239[39]
  end
  I2_05(["I2-05"]); I2_09(["I2-09"]); O2(["O2"])
  I2_05 --> n226
  I2_09 --> n226
  O2 --> n239
  n201 --> n202
  n202 --> n203 & n204 & n205 & n206 & n213 & n221
  n204 --> n226
  n205 --> n216 & n228 & n234
  n206 --> n207
  n207 --> n208
  n208 --> n209 & n211 & n214
  n209 --> n210 & n216 & n232
  n211 --> n212
  n212 --> n216 & n223 & n230
  n213 --> n214 & n215
  n214 --> n216 & n234
  n215 --> n216 & n234
  n216 --> n237
  n218 --> n219
  n219 --> n220
  n221 --> n222 & n223 & n224
  n222 --> n227
  n223 --> n231 & n238
  n224 --> n225
  n225 --> n226
  n226 --> n227 & n228 & n230
  n227 --> n233
  n228 --> n229 & n236 & n239
  n230 --> n231 & n232 & n236 & n239
  n232 --> n238
  n233 --> n234
```

Longest chain: P2-01, 02, 06, 07, 08, 11, 12, 30, 32, 38, 40.

| Lane | In this order | Its files |
|---|---|---|
| BuildBase, sign-in and accounts | P2-01, 02, 03, 04, 13, 14, 15 | auth, session, deletion |
| BuildBase, lists and money of fans | P2-05, 06, 07, 08, 09, 10, 11, 12 | `me/orders`, `affiliates.service.ts`, payees |
| SDK, design, website | P2-16, 17, 39 |  |
| The dashboard's cookie | P2-18, 19, 20, 35 | kit, `session-cookie.ts`, website |
| Buyer Worker | P2-24, 25, 26, 27 | `app/buyer/src` |
| What sites tell the buyer site | P2-21, 22, 23 | entry points in `app/sites`, `buyer-access.ts` |
| Buyer screens A | P2-28, 29, 36 | purchases, sellers, links from the app |
| Buyer screens B | P2-30, 31, 32 | earnings, terms, PayPal |
| Buyer screens C | P2-33, 34 | account, delete |
| App, fans | P2-37, 38 | `SEL/affiliates`, join page |
| Gate | P2-40 |  |

**Phase 3**

```mermaid
flowchart LR
  subgraph os
   n301[01]; n302[02]; n303[03]; n304[04]; n305[05]; n306[06]; n307[07]; n308[08]; n309[09]; n310[10]; n311[11]; n312[12]; n313[13]; n314[14]; n315[15]; n316[16]; n317[17]
  end
  subgraph sdk
   n318[18]
  end
  subgraph app
   n322[22]; n323[23]; n324[24]; n325[25]; n326[26]; n327[27]; n328[28]; n329[29]; n330[30]; n331[31]; n332[32]; n333[33]; n334[34]; n335[35]; n336[36]
  end
  subgraph ui
   n320[20]; n321[21]
  end
  subgraph design
   n319[19]
  end
  subgraph website
   n337[37]
  end
  O2(["O2"])
  O2 --> n337
  n301 --> n302 & n312 & n313 & n315
  n302 --> n304
  n303 --> n304 & n315
  n304 --> n305 & n306 & n308
  n305 --> n311 & n324
  n306 --> n307 & n317
  n307 --> n309
  n308 --> n309
  n309 --> n310
  n310 --> n311 & n324
  n311 --> n318
  n312 --> n318 & n329
  n313 --> n314
  n314 --> n318 & n326
  n315 --> n316
  n316 --> n318
  n317 --> n318 & n327
  n318 --> n330 & n333 & n335
  n320 --> n321 & n324
  n321 --> n325
  n322 --> n330 & n333
  n323 --> n324
  n324 --> n325 & n326 & n327 & n328 & n337
  n330 --> n331 & n334
  n331 --> n332
  n332 --> n337
```

Longest chain: P3-01, 02, 04, 06, 07, 09, 10, 11, 18, 30, 31, 32, 37, 38.

| Lane | In this order | Its files |
|---|---|---|
| BuildBase A, requests | P3-04, 05, 06, 07, 08, 09, 10, 11, 17 | `requests.service.ts`, `refunds`, `returns`, `bookings` |
| BuildBase B, who and what link | P3-01, 02, 12, 13, 14 | `rekeyBuyer`, threads, `buyer-email.service.ts` |
| BuildBase C, helper and Buyers | P3-03, 15, 16 | permissions, customers |
| SDK, design, website | P3-18, 19, 37 |  |
| Parts | P3-20, 21, 22 | ui, `app-ui` |
| Order page and buyer site | P3-23, 24, 25, 26, 27, 28, 29, 36 | `order-paths.ts`, `order-help.ts` |
| Dashboard | P3-30, 31, 32, 33, 34, 35 | `SEL/inbox`, `SEL/buyers`, team, staff |
| Gate | P3-38 |  |

**Phase 4**

```mermaid
flowchart LR
  subgraph os
   n401[01]; n402[02]; n403[03]; n404[04]; n405[05]; n406[06]
  end
  subgraph sdk
   n407[07]
  end
  subgraph app
   n409[09]; n410[10]; n411[11]; n412[12]
  end
  subgraph design
   n408[08]
  end
  n401 --> n402
  n402 --> n407
  n403 --> n404
  n404 --> n405
  n405 --> n406
  n406 --> n407
  n407 --> n410 & n411 & n412
  n408 --> n411 & n412
```

Longest chain: P4-03, 04, 05, 06, 07, 10, 13.

| Lane | In this order | Its files |
|---|---|---|
| BuildBase, emails of a person | P4-01, 02 | auth |
| BuildBase, owners | P4-03, 04, 05, 06 | workspaces, sellers |
| SDK, design | P4-07, 08 |  |
| Buyer site | P4-09, 10 | `app/buyer`, `store-door.ts` |
| Dashboard and events | P4-11, 12 | `SITE/hand-over`, `selling-events.ts` |
| Gate | P4-13 |  |

**Phases 5 and 6**: P5-01 after P1-16, 47b · P5-02 after P1-76, 102, P5-01 · P5-03 after P1-37, 47b · P5-04 after P3-33, P5-02, 03 · P5-05 after P1-16 I5-03 · P5-06 after P5-04, 05 · P5-07 after P5-06 · P6-01 after P1-12, 27 I6-01 · P6-02 after P6-01 · P6-03 after P6-02 · P6-04 after P6-03

## 5. Existing tickets

All were open on Dec 25, 11:00 UTC, unless said. Nothing is closed or changed before the owner's yes. Closed already: app#361, app#365, app#866, app#1454, app#1499, os#3352. Lists of tickets in one row share its text.

**Close as done**, each after one look and the owner's yes

| Tickets | Why, and where the rest goes |
|---|---|
| #184 | Done: selling is live, the three base types are published. Its last lines moved to I1-13 |
| #250 | Done: the route exists (`app/src/app/api/selling/fee-schedule`). P1-07a, 07b repairs its read on live |
| #350 | Done: one limit a buyer is built. Its load test moves to P0-39 |
| #357, #358, #362, #366 | Done: download, tip and free download are published live |
| #373, #394, #399, #400, #401 | Done: built, on dev. What's left is in 374, 397, 404 |
| #1019 | Done: write the answers in it first (PayPal only, 1 to 50%, hold 30 days, up to 90 days, joining by approval) |
| #1020, #1021, #1024 | Done on dev. Turning on live is I2-21 |
| #1033, #1040, #1065 | Done (1040 by app#1520, merged Dec 25), look at each box once before closing |
| #6, #22 | Done: sites have up to 10 pages, a menu and states |

**Close as duplicate**

| Tickets | Duplicate |
|---|---|
| #266 | of 384 |
| #267 | of 347 |
| #270 | of 1018 |
| #275 | of 349 |
| #276 | of 348 |
| #278 | of 381, and of P2-28 for all sellers |
| #28 | of 183 |

**Keep**

| Tickets | Note |
|---|---|
| #183, #341, #342, #343, #347, #348, #1018 | Parents. Add one line: "Order pages, requests, Buyers and closing are built once for all types, under the phase parents. Nothing here builds its own." |
| #29 | Form answers stay in Answers. Add: "Selling's Inbox is another screen" |
| #263, #264, #268, #269, #271, #273, #274, #277, #279, #291, #354 | After phase 4, or the owner's own agents (263). 264 and 279 must read the yes by seller (M25) |
| #265 | Left in it: busy times from the creator's own calendar |
| #272, #571, #572, #573, #574, #576 | Levuche's own program and partners, not this plan |
| #788, #789, #792, #793 | Agents. Every rule of M21 holds |
| #431, #440, #441, #1026, #1500, #1457, #32, #197, #253 | Their own work |
| #1108, #1118, #1120, #1121, #1123, #1125, #1127, #1263, #1273, #1276 | "Guest" there is a creator without an email. Add that line, nothing else |

**Change.** The new text goes on top of the old, which stays below under "Before"

| Tickets | New text (package) |
|---|---|
| #195 | "The owner's $1 sale on live, bought by somebody who isn't on his team, refunded in full, every email read: **before Release 1 is built** (OW0-3), and once more after it (OW1-4). Proof is a list without ids." |
| #187 | "Start selling: country first, eight steps, each keeps its place. Refunds moved to the order's own page. The person who set up selling can't be removed without a warning." (P1-89, 91) |
| #189, #192 | "One word for each state on the sale card and in Publish. A summary says what goes on sale." (P1-92) |
| #190 | "A press on Buy makes one order, however often it's pressed." (P1-111a). "Every refusal says why and keeps what was typed" is P1-112, which waits |
| #191 | "The order page shows date, method, tax, refund window and what was agreed." (P1-102, 109) |
| #199 | "Prices with tax, the consent line and the right to withdraw, for the first region." Milestone 6, `needs lawyer` (P6-03) |
| #340 | Strike S1 "guest only, no buyer session" and "nothing is built until": "Buyers sign in at a store or on the buyer site; buying never needs it." |
| #352 | "Tax: the note shows only when tax is on; every order says who owes it." Region part to milestone 6 (P1-95, P6-03) |
| #353 | "Every order keeps the buyer's country and where it came from. No street address, no country in logs." Currencies to milestone 6 (P1-12, P6-03) |
| #349 | Parent of shipped products: add "Late parcels with the buyer's choice, mending a parcel, who sold it and the count of large sellers are done before it opens on live" (P1-13, 38, 39, 40, 43, 78) |
| #355, #359, #363, #367, #374, #397, #404 | "One row of phase 1's live check: {type}. Bought, opened, refunded, closed." Sub-issues of P1-127 |
| #356, #360, #364, #368, #375, #398, #405 | "One row of phase 1's run on dev: {type}. The steps are the phase's test list." Sub-issues of P1-127 |
| #381 | "Left: the order page and the empty list lead to sign-in, and after five links the page says so." Then close (P1-118) |
| #395 | "Service orders: the list, the emails from templates, links to the order's page. The rest of a deposit is charged when the work is there." (P1-93, 104) |
| #396, #402 | "Publish the type live after the terms' 30 days. One real order by the owner." `needs owner` (I1-13) |
| #403 | "A buyer asks for a return in Get help, like every other request; the seller answers in the Inbox. No return form of its own." Milestone 3 (P3-07, 24, 32) |
| #438 | "Tests for each money action by role, from one rule in `permissions.ts`." (P0-03, P1-46) |
| #432 | "The role lists, on dev, then live." `needs owner` (I0-30) |
| #442 | "Shop helper: sees orders, buyers, bookings and messages without totals. Sends, moves, answers, says no. Never moves money." Permission names from the role table in `docs/ROLES.md` (P3-34) |
| #443 | "One helper asks BuildBase who hears about a site, at each send. BuildBase sends the selling emails itself; ours are closing, service orders, terms and fans." (P1-68) |
| #559 | Add: "Never a site that sold or has something open. An address of a site that sold is never freed." |
| #562 | "A site that never sold is deleted for good. A site that sold is closed: orders, files, invoices and the texts agreed to stay for its buyers." (P1-84; P3-33 for the seller's list) |
| #578 | "The owner offers the site, the other person says yes; selling is set up new; old orders stay with the old seller." Unblocked by P4-06 (P4-11, 12) |
| #790 | Take "refund" out: "Agents read sales and draft. A refund, a close, a payout change and an answer to the bank need a person's press."  |
| #1022 | "Fans list, one fan, invite, let back." Closes with P2-37 |
| #1023 | "Join page: a way on without an email, footer, PayPal box while money is owed. Earnings live on the buyer site." (P1-120, P2-38) |
| #1025 | "A sale through a fan says so on the order; the seller hears when a fan asks or joins." (P2-37) |
| #1027 | "Guides: run a program; earn by sharing a page." (P2-39) |
| #1028 | "Two programs, one PayPal address, one sale each, one refund, one payment that arrives." (P2-40) |
| #1029 | "PayPal only, minimum $25. Sandbox first, dev's settings back the same day, then live." `needs owner` (I0-24, I2-12, I2-21) |
| #1039, #1280 | Keep the boxes, each with its package: product list and sheet P1-90, editor and Publish P1-92, buyer pages P1-112, BuildBase's form P1-56 |
| #1056 | Split: limits for the buyer site are P2-03; the rest stays |
| #1279 | "A second claim with the same email makes no second order, looks like the first and sends the receipt again." No limit in the product (P1-111a, 19a; the button to send it once more P1-114) |
| #1343 | "Buy, order and sign-in pages: the words exist in six languages. One language at a time, each its own pull request." (P1-123) |
| #344 | Parent of bookings: add "Move and cancel rules after the seller moved it" and "A missed call" (P1-52, 94, P3-27) |
| #345 | Parent of tickets (30-api C31): milestone 5, `buildbase`. Its children are the row below (P5-01, 02) |
| #346 | Parent of memberships (30-api C32): milestone 5, `buildbase`. Its children are 382 to 388 (P5-03, 04) |
| #376, #377, #378, #379, #380 | Tickets. "The order page, not a page of its own; the door screen under Selling." (P5-01, P5-02, P5-07) |
| #382, #383, #384, #385, #386, #387, #388 | Memberships. "Pages under `/order/` and `/account/`. Emails come from BuildBase. Closing the site ends them at the paid period." (P5-03, P5-04, P5-07) |
| #389, #390, #391, #392, #393 | Courses. "Under `/order/course`, not `/learn`. Progress is kept by purchase." (P5-05, P5-06, P5-07) |

**saas-os/os.** These are bundles of an audit. A package ticks its box there and links back; the bundle closes when all its boxes do.

| Bundle | Package |
|---|---|
| #3241 | Box 1: buyers' refunds P1-25, 26, 27, sellers P1-47a, 50, fans P2-11, 12, requests P3-11. Box 2: country's own switch P1-27, the seller's note P3-11 |
| #3274 | Box 1 only: P1-35a, 35b, 36 |
| #3263 | Box 2: P5-03. Box 3: closing in P1-32, 33, a booking asked of a closed seller in P1-31 |
| #3267 | Box 1: not in this plan. Box 2: P1-28, 29. Box 3: P1-47a, 51 |
| #3280 | Box 1: P1-28. Box 3: tried by hand in P0-39, repaired in P1-26 if it's still so |
| #3164, #3237 | The refund and "paid but doesn't fit" parts: P1-26 |
| #3258 | Box 1: P1-16, 18 |
| #3232 | Disputes and seller details: P1-51 |
| #3246 | Order invoices, tax lines, credit notes: P6-01 |
| #3262, #2516 | P5-03 |
| #2532 | One address per person, minimum: P2-06, 07, 08 |
| #2533 | Owner's step I2-12 |
| #2753 | The way out when Stripe's window is blocked: P1-87 links to Stripe's own page; the route stays open there |
| #2724, #2529, #2535, #2711, #2511, #2746, #3166, #3198, #3208, #3239, #3244, #3275, #3296 | Stay as they are. 2724 and 2529 are **not** used by this plan (M20, buyer site) |

## 6. Trace: nothing without a package

Made by a script from the *Builds*, *Covers*, *Switch* and *Tests* lines above and the owner steps, so it can't say more than the packages do. Several ids: all of them together close it.

**Problems D1 to D44 (research 02)**  
**D1** P1-35a, 35b, 72, 84, 85, 99 I0-01 · **D2** P1-105, 126a, 126b, P3-24, 31 · **D3** P1-115, 119 · **D4** P1-74 · **D5** P1-47a, 51, 83, 86, 87 · **D6** P1-47a, 50, 83 · **D7** P2-28, 30, 36 · **D8** P1-89, 90, 91, 92 · **D9** P1-112, 115 · **D10** P1-19a, 19b, 105, 114 · **D11** P1-102 · **D12** P1-120 · **D13** P1-120, P2-11 · **D14** P1-120, P2-07, 32 · **D15** P1-74, 93 · **D16** P1-102, 109, 115 · **D17** P1-74 · **D18** P1-84 · **D19** P1-61, 90, 112 · **D20** P1-61, 112 · **D21** P1-81 · **D22** P1-112 · **D23** P1-123 · **D24** P1-38, 78, 102, 106 · **D25** P1-102 · **D26** P1-16, 60, 102 · **D27** P1-118 · **D28** P1-118, P2-33, 34 · **D29** P1-118, 120 · **D30** P1-120 · **D31** P1-83, 87 · **D32** P1-89, 91, 92, 95 · **D33** P1-74, 90 · **D34** P1-62, 89, 95 · **D35** P1-61, 112 · **D36** P1-56, 90 · **D37** P1-22, 80 · **D38** P1-76, 77, 94 · **D39** P2-12, 37 · **D40** P1-18, 82b, 91, 95 · **D41** P2-30 · **D42** P1-76, 97, 102 · **D43** P1-102 · **D44** P1-56, 94

**Design fixes F1 to F33 (20-design 10)**  
**F1** P0-33 · **F2** P0-33 · **F3** P0-33 · **F4** P0-33, P1-89 · **F5** P0-29 · **F6** P0-29, 34 · **F7** P1-116 · **F8** P1-56, 87 · **F9** P0-30, P1-118 · **F10** P0-29, P1-118 · **F11** P0-29, P1-102, 112, 118 · **F12** P0-29, P1-61, 102 · **F13** P1-120 · **F14** P1-120 · **F15** P0-28, 33 · **F16** P0-28, 37 · **F17** P1-76, 80, 83 · **F18** P0-31, P1-76, 97, 102, 120 · **F19** P0-36, P1-123, P3-20, 21 · **F20** P1-83, 90, 95, 97 · **F21** P1-96, P2-25, 27, 33 · **F22** P0-36, P1-75 · **F23** P1-97 · **F24** P0-33, P1-74 · **F25** P1-62, 80, 97 · **F26** P1-94, 97 · **F27** P0-29 · **F28** P1-92, 97 · **F29** P0-33, P1-92 · **F30** P0-35, 37, 38 · **F31** P0-38 · **F32** P1-87 · **F33** P1-97

**Lint rules 1 to 18 (20-design 11)**  
**1** P0-36 · **2** P0-36 · **3** P0-36 · **4** P1-97 · **5** P1-97 · **6** P1-97 · **7** P0-36, P1-97 · **8** P0-36 · **9** P1-97 · **10** P1-97 · **11** P0-36 · **12** P0-36 · **13** P2-25 · **14** P2-25 · **15** P1-97 · **16** P1-62 · **17** P1-75 · **18** P0-35

**Risks 7.1 to 7.18 (research 06)**  
**7.1** P0-02 I0-04 · **7.2** I0-07 · **7.3** P0-11 I0-20 I1-11 · **7.4** I0-11 · **7.5** I0-05 · **7.6** P1-14, 15 I0-06 · **7.7** I0-09 · **7.8** I0-09 I0-32 · **7.9** P0-21 · **7.10** P0-26 · **7.11** P0-19 OW0-2 · **7.12** OW0-2 · **7.13** I2-04 I2-12 · **7.14** P0-22 I0-11 · **7.15** I0-09 I0-10 I0-25 · **7.16** I0-09 · **7.17** P1-89, 126b, P6-03 · **7.18** P0-41, P1-99, P2-25

**Risks RI-01 to RI-36 (40-infra 13)**  
**RI-01** P0-02 I0-04 · **RI-02** I0-07 · **RI-03** P0-11, P1-06 I0-20 I1-11 · **RI-04** P0-12, 13, P1-10 · **RI-05** P0-10, 39 I0-11 · **RI-06** P0-22 · **RI-07** I0-25 · **RI-08** P0-15 I0-19 I0-29 · **RI-09** P1-64 · **RI-10** P1-15 I3-08 I1-08 · **RI-11** P1-09a, 09b, 69 · **RI-12** P1-24, P2-01, 02 · **RI-13** I2-05 I2-15 · **RI-14** P2-24, 26, 35 · **RI-15** P2-03 I2-20 · **RI-16** P2-10 I2-21 I0-24 · **RI-17** P2-40 I2-12 · **RI-18** I0-06 I3-08 · **RI-19** P0-25, P1-127 I1-14 OW1-8 I1-15 · **RI-20** P0-24, 25, P1-65 I0-16 · **RI-21** P0-27 I0-14 · **RI-22** P1-99, P2-24, P6-03 · **RI-23** P0-19 OW0-2 · **RI-24** OW0-2 · **RI-25** P0-03, 04, 05 I0-30 · **RI-26** P0-22 OW1-9 I1-07 · **RI-27** P0-01 · **RI-28** P0-13 · **RI-29** P0-39 · **RI-30** P0-08, 25 · **RI-31** P1-118 I1-07a · **RI-32** P2-10 · **RI-33** P0-42 I0-39a I0-39b · **RI-34** P0-41, P1-99 · **RI-35** P0-01 I0-40 · **RI-36** P0-41

**Contracts C1 to C63 (30-api)**  
**C1** P1-35a, 35b, 36, 54 · **C2** P1-31, 32, 33, 34, 35b, 54, 125, P5-03 · **C3** P1-28, 29, 30, 51, 54, P3-30 · **C4** P1-21, 111b · **C5** P1-12, P6-01 · **C6** P1-05, 32, 47a, 47b, 48, 49, 50, 51, 54, 68, 88, P3-11 · **C7** P1-19a, 25, 26, 27, 55, 79, 131, P3-06, 31 · **C8** P1-02, 22, 55, 80, P2-05, 16 · **C9** P2-01, 02, 16, P4-02 · **C10** P1-16, P3-04, 05, 06, 07, 08, 09, 10, 11, 18, 24, 31, 32, 35, P6-02 · **C11** P1-14, 47a, 116, P3-01, 02, 08, 11, 18, 23, 25 · **C12** P0-15, 16, P1-20, 55, 107, 124, P3-12, 18, 29, 36 · **C13** P1-19a, 19b, 55, 105, 111a, 114, 124, 131, P3-13, 14, 18, 26, 35 · **C14** P2-07, 08, 11, 16, 32 · **C15** P2-06, 16, 30 · **C16** P4-01, 02, 07, 10 · **C17** P2-01, 26 · **C18** P1-03, 129, P4-03, 04, 05, 06, 07, 11 · **C19** P1-37, P2-13, P5-03 · **C20** P3-15, 16, 18, 33 · **C21** P1-44, P2-13, 14, 15, 16, 34 · **C22** P0-03, 04, P1-24, 46, P3-03, 18, 34 · **C23** P1-09a, 93, P3-36 · **C24** P0-08, P1-07a, 07b, 08, 70, 82b, 125 · **C25** P1-09a, 09b · **C26** P0-11, 12 · **C27** P0-17, 18, P1-13, 14, 15, 16, 17, 18, 54, 55, 82b, 101, 102, 116 · **C28** P1-23, 124 · **C29** P3-16, 18, 33 · **C30** P1-38, 39, 55, 78, 106 · **C31** P5-01 · **C32** P5-03 · **C33** P5-05 · **C34** P1-45, 70 · **C35** P2-11, 12, 16, 30, 37 · **C36** P1-52, 53, 54, 110 · **C37** P1-10, 98, P2-03 · **C38** P0-11, 13, 14, P1-11, 111b, 125 · **C39** P1-06, 124, P3-10, 35 · **C40** P2-21, 22, 23, P4-09 · **C41** P2-24, 25, 26, 27, 28, 30, 32, 33, 34, P3-28, 29, P4-09, 10 · **C42** P1-99, 100, 101, 106, 114, P3-23, 24, 25, 26, 27, P5-02, 04, 06 · **C43** P0-06, P1-35a, 72, 117, P4-12 · **C44** P0-23, 40, P1-66 · **C45** P0-26, P1-67, 109, 121, 124 · **C46** P1-45, 68, 72, P2-37, P3-30, P4-12 · **C47** P1-83, P3-30 · **C48** P1-125, 130, P3-35 · **C49** P1-09a, 111a · **C50** P1-56, 81, 122 · **C51** P1-69, 70, 121, P2-38 · **C52** P1-40, 55, 78, P3-06, 31 · **C53** P1-41, 55, 103 · **C54** P1-13, 54, 82a, 131 · **C55** P3-17, 18, 27 · **C56** P2-09, 10, 16, 32 · **C57** P2-12, 23, 31, 38 · **C58** P2-22, 27, P3-29, P4-10 · **C59** P1-24, 46, 54 · **C60** P1-42, 55, 104 · **C61** P1-43, 125 · **C62** P2-18, 19, 20 · **C63** P0-41, P1-09a

**Buyer screens**  
**SB-01** P0-14, P1-61, 100, 112, 122, 123, P6-03 · **SB-01a** P1-112 · **SB-02** P1-11, 113 · **SB-03** P1-111a, 113, 114 · **SB-04** P1-108, 111a, 114 · **SB-05** P0-16, 33, P1-13, 38, 60, 82a, 99, 100, 101, 102, 103, 104, 105, 106, 107, 108, 123, P2-36, P3-26, 27, P6-03 · **SB-05a** P3-20, 24 · **SB-05b** P3-20, 24 · **SB-05c** P3-21, 25 · **SB-06** P1-110 · **SB-07** P1-110 · **SB-08** P1-100, 108, 118 I2-19 I1-07a · **SB-09** P0-30, P1-100, 118, P2-36 · **SB-10** P1-118 · **SB-11** P1-115, P2-36 · **SB-12** P0-09, 30, P1-115 · **SB-13** P1-67, 109 · **SB-14** P1-119 · **SB-15** P1-119 · **SB-20** P1-120, P2-38 · **SB-30** P2-04, 17, 26, 39 I2-14 · **SB-31** P2-28, P4-09 · **SB-32** P2-29, P4-09 · **SB-33** P2-30, 31 · **SB-34** P2-32, 38 · **SB-35** P2-27, 33, 39, P3-29 · **SB-36** P2-34 · **SB-37** P3-28 · **SB-38** P2-27 · **SB-39** P2-24, 25 · **SB-40** P4-10 · **SB-50** P5-02 · **SB-51** P5-04 · **SB-52** P5-06 I5-03

**Seller screens**  
**SS-01** P1-41, 83, 103 · **SS-02** P1-08, 82a, 82b, 89, 91, 122, 130, P4-11 · **SS-03** P1-83 · **SS-04** P1-90 · **SS-05** P1-92 · **SS-06** P1-92 · **SS-07** P0-34, P1-92, 122 · **SS-08** P1-80 · **SS-09** P1-40, 76, 77, 78, 79, 86, 103, 104, 107, P3-22, 31, P5-02 · **SS-10** P1-42, 93, 104 · **SS-11** P1-94, P3-27 · **SS-12** P1-95, 116 · **SS-13** P0-05, 20, P1-95, P2-37 · **SS-14** P0-05, 20, P1-30, 87 · **SS-15** P1-08, 18, 82a, 82b, 95, 130 · **SS-16** P3-30 · **SS-17** P3-22, 31, 32 · **SS-18** P3-33, P5-04 · **SS-19** P3-33 · **SS-20** P1-29, 86 · **SS-21** P1-31, 84 · **SS-22** P1-31, 84 · **SS-23** P1-48, 88 · **SS-24** P1-35a, 84 · **SS-25** P1-35a, 36, 56, 85 · **SS-26** P4-11 · **SS-27** P0-03, P3-34 · **SS-28** P2-36 · **SS-29** P0-02, P1-124, 130, P3-35

**Flows**  
**FL-01** P1-18, 89, 91 · **FL-02** P1-47a, 102, 111a, 112, 127, 128 · **FL-03** P1-111a, 111b, 113, 114, 128 · **FL-04** P0-41, P1-98, 99, 100, 101, 102, 118, P2-28, 29, 36 · **FL-05** P2-04, 05, 26, 28, 40, P3-01 · **FL-06** P3-04, 05, 06, 08, 24, 31, 37, 38, P6-02 · **FL-07** P3-04, 07, 24, 31, 32, 38 · **FL-08** P1-38, 52, 106, 110, P3-04, 06, 24, 31, 38 · **FL-09** P3-02, 04, 09, 10, 17, 24, 25, 28, 30, 32, 35, 38 · **FL-10** P1-25, 26, 27, 50, 79, 103, 128, P3-06 · **FL-11** P1-28, 29, 47a, 51, 86, P3-09 · **FL-12** P1-16, 38, 39, 40, 49, 78, 106 I1-13 · **FL-13** P1-50, 52, 53, 77, 94, 110, 113, P3-17, 27 I1-13 · **FL-14** P1-42, 77, 93, 104 I1-13 · **FL-15** P2-09, 11, 12, 30, 37 · **FL-16** P2-06, 07, 08, 14, 30, 32, 40 · **FL-17** P0-06, P1-32, 33, 72, 73, 84, 99, 117, 127, P3-24 · **FL-18** P1-35a, 35b, 36, 71, 72, 73, 85, 122, 125, 129 · **FL-19** P1-37, 44, 45, 70, P2-13, 14, 15, 34, 39 · **FL-20** P1-17, 19a, 19b, 20, 105, 107, 114, 124, P2-22, P3-05, 12, 13, 14, 26, 29, 35, 38 · **FL-21** P4-01, 02, 10, 13 · **FL-22** P4-05, 06, 11, 12, 13 · **FL-23** P4-09, 13 · **FL-24** P5-04, 07 · **FL-25** P5-02, 07 · **FL-26** P5-06, 07 · **FL-27** P1-109, 121, 122, P2-23, 31, 38 · **FL-28** P1-12, 43, 125, 130, P6-03, 04 · **FL-29** P0-01, 02, 09, 10, 39, P1-05, 34, 69, 70, 108, 115, 119, P2-25, P3-09 · **FL-30** P0-21, P1-84

**Decisions of 00-master, M1 to M100**  
**M1** P1-74 · **M2** P1-99, P2-28 · **M3** P1-99 · **M4** P2-21, 24 I2-01 I2-18 · **M5** P2-26 · **M6** P2-01, 02 I2-02 I2-05 · **M7** P0-24, P1-65 · **M8** P1-31, 32, 34, 72 I1-17 · **M9** P1-47a, 47b, 48, 88 · **M10** P1-28, 86 I1-17 · **M11** P1-12, 66 I1-08 · **M12** P3-04 I3-06 · **M13** P1-39, P3-04, 09, 37 O2 I3-05 · **M14** P2-06, 07, 08, 32 I2-12 I2-21 · **M15** P2-06, 08, 30 I2-12 · **M16** P0-15, 16, P1-20, 107, P3-12 · **M17** P4-01, 02 · **M18** P3-15, 16, 33 · **M19** P1-21 · **M20** P3-02, 25 · **M21** P1-24, 46, 79, P3-03 · **M22** P2-24 · **M23** P1-44, P2-13, 15, 34 · **M24** P1-30 · **M25** P0-23, 40, P1-64, 66, 119, P2-21, P3-33, P4-12 I1-05 · **M26** P0-04, 13, 22, P1-01a, 01b · **M27** P0-32, P2-24 · **M28** P6-01, 02, 03 I6-01 I6-03 I6-05 · **M29** P1-13, 91, 102, 126a, 126b O2 I1-19 · **M30** P1-71, 72, 99, 115 · **M31** P0-06, P1-71, 72, 73, P4-12 I0-01 · **M32** P1-84, 115, 117, 126b · **M33** P2-25 · **M34** P2-25, 27 · **M35** P2-26 · **M36** P1-120, P2-30, 38 · **M37** P0-35, P1-28, P3-04 · **M38** P3-04, 24, 37 · **M39** P3-02, 04, 21, 22, 23, 24, 25 · **M40** P1-25, 52, 94, P3-17 · **M41** P1-01b, 52, 110 · **M42** P4-05, 06, 11 · **M43** P1-04, 23, 124 · **M44** P3-03, 06, 08, 31, 34 OW3-1 · **M45** P3-13, 26 · **M46** P1-19a, 19b, 131 · **M47** P2-28, P4-01, 02, 10 · **M48** P2-13, 34 · **M49** P4-09 · **M50** P2-21, 33 · **M51** P0-17, 18, P1-57 · **M52** P0-26, 27, P1-67, 109 I0-14 I0-36 · **M53** P0-03, 04, 05, 20 I0-27 I0-30 · **M54** P1-14, 15, 116 I1-12 · **M55** P0-15, 16, P1-20 I0-19 I0-29 · **M56** a rule on ids, no work · **M57** P1-38, 39, 78, 106 O2 I1-13 · **M58** P1-42, 104 O2 I1-13 · **M59** P1-118 I1-17 I1-07a · **M60** P3-13, 14, 26 · **M61** P1-111b, P2-09 · **M62** P1-111a, 113, 114 · **M63** P1-74, 84 I1-17 · **M64** P1-17, 101, 102 · **M65** P1-100, P2-21, 28, P4-09 · **M66** P1-45, 68, 69 · **M67** P1-65 · **M68** P1-28, 86, 102, P3-09, 30 · **M69** P1-33, P3-06, 31 · **M70** P1-25, 27, 79, 102, P3-06 · **M71** P1-10, 98, P2-03 · **M72** P0-13, 14, P1-11, 111b I0-34 · **M73** P0-01, 07, P2-18, 19, 20 I2-22 I0-32 I0-35 · **M74** P1-06, 07b, 23, 124, P2-10, P3-02, 10, 35 I1-11 · **M75** P1-24, 46 · **M76** P1-13, 76, 82a, 91, 102, P4-06, 11 · **M77** P2-09, 32 I2-21 OW1-7 · **M78** P2-10 I2-21 · **M79** P1-121, 122 · **M80** P2-12, 23, 31, 38 · **M81** P0-26, P1-67, 109 · **M82** P1-44, 45, 70, P2-13 · **M83** P0-23, P1-03, 68, 76, P3-33, P4-04, 06, 12 · **M84** P0-29, 34, P1-92 · **M85** P0-31, P1-16, 102, P2-05, 28 · **M86** P1-22, 29, 62, 80, 83, P2-05, P3-33 · **M87** P1-74 · **M88** P0-08, 39, P1-119 I0-33 OW0-1 · **M89** P2-14, 34 · **M90** P1-25, 78, 79 · **M91** P0-41, P1-09a, 99 I0-38 · **M92** P1-129, 130 · **M93** P0-24, 25, 40, P1-65 I0-16 · **M94** P1-35a, 47a, 128 OW1-5 OW1-6 · **M95** P1-128 OW0-3 OW1-4 · **M96** P1-43, P2-29, 33, P4-01, 09, 10 · **M97** P0-23, 40 · **M98** P3-13 · **M99** P1-33, 34, P2-08, 14 · **M100** P0-01 I0-40

**Messages** (50-messages 3), by who sends or shows them. Words and templates of all of them: P1-58, 59a, 59b, P2-17, P3-19, P4-08 by phase; in phases 5 and 6 inside the package.  
**B-01** P1-14, 16, 57 · **B-02** P1-27, 42, 58, 59a · **B-03** P1-27, 58, 59a · **B-04, B-05** P1-27 · **B-06** P1-16, 40 · **B-07, B-30, B-47** P1-16 · **B-08** P1-38, 39, 106 · **B-09** P1-27, 41, 58, 59a · **B-10, B-12, B-13, B-14, B-16, B-17, B-19, B-21, B-25, B-27, S-10, S-11, S-12, S-13** P3-11 · **B-11, B-26, B-28** P1-57, P3-11 · **B-15** P3-10, 11, 35 · **B-18** P3-10, 11 · **B-20, S-15** P3-02, 11 · **B-22** P3-05 · **B-23** P1-38, P3-05 · **B-24** P1-17, 101 · **B-29** P3-07, 11 · **B-31, B-32, B-34** P1-52 · **B-33** P1-52, 53 · **B-35** P3-17, 27 · **B-35b** P3-17 · **B-41, B-43, B-44, S-04, S-04b, S-04c, S-04d** P1-93 · **B-42** P1-57, 93 · **B-45, S-04e** P1-93, 104 · **B-45b** P1-104 · **B-46** P1-57, 77 · **B-50** P1-117, P4-12 · **B-51** P1-57, 99, 115 · **B-52** P1-57, 105 · **B-55** P1-20 · **B-55b** P3-12 · **B-56a, B-56b, B-56c** P3-13 · **B-56d, B-57, B-57b, L-06** P3-14 · **B-70** P1-14, 116 I1-12 · **B-80, B-88, B-81, B-82, B-83, B-84, B-85, B-86, B-87** P5-03 · **B-90, B-93, B-91, B-92** P5-01 · **B-95, B-96** P5-05 · **B-99** P6-02 · **S-01** P1-47a, 49, 59a · **S-01b, S-01c** P1-48 · **S-02, S-02b** P1-49 · **S-03, S-03b, S-03c, S-03d, S-07, S-36** P1-50 · **S-08** P1-26, 41, 47a, 50, 59a · **S-14** P1-57, P3-05, 11, 30 · **S-16a, S-16b** P3-11, 32 · **S-17** P3-13, 14 · **S-18** P3-11, 31 · **S-19** P3-10, 11, 32 · **S-20** P1-47a, 51, 59a, 86 · **S-21** P1-51, 86 · **S-22, S-25** P1-57, 86 · **S-23, S-24, S-30, S-31, S-32, S-34, S-37** P1-51 · **S-33** P1-51, 115 · **S-35** P1-125 · **S-38** P1-81 · **S-39** P1-18 · **S-40, S-41, S-42, S-43, S-44** P1-117 · **S-50** P2-11, 37 I2-13 · **S-51** P2-11, 37 · **S-52, F-06b** P2-12 · **S-55** P3-16 · **S-60, S-61** P1-121 · **S-62** P1-121, 122, P3-34 · **S-70, S-72a, S-72b, S-73** P4-05 · **S-71a, S-71b, S-74** P4-06 · **F-01, F-02, F-02b, F-03, F-04, F-05b, F-06, F-08, F-09, F-14, L-03** P2-11 · **F-05** P2-11, 12, 38 · **F-07** P2-11, 30 · **F-10, F-11b, F-11c, F-17** P2-07 · **F-11a** P2-07, 32 · **F-12** P2-08 · **F-13** P2-09, 11 · **F-15** P2-11, P4-12 · **F-16** P2-38 · **A-01, A-04** P2-02 · **A-02** P1-58, 116, P2-04 I0-02 · **A-03** P2-02, 33 · **A-05, A-05b, A-06, A-08** P4-01 · **A-07, A-09, A-10, A-13** P2-13 · **A-11** P1-57, P2-13, 34 · **A-12** P2-15 · **L-01** P3-09, 10, 11, 35 · **L-02, L-07** P1-15 · **L-04** P1-117, 125 · **L-05** P1-26 · **L-08** P1-43 · **L-09** P2-10

**Settings and switches (30-api 1.8)**  
**`checkoutLimits`** P0-13, P1-11 · **`windDown`** P1-31, 32, 33, 34, 35a, 35b, 36, 70, 85 · **`refuseTeamPurchases`** P1-21 · **`recordTax`** P1-12 · **`taxRuleVersion`** P1-12 · **`sellerNotices`** P1-47a, 47b, 48, 49, 50, 88 · **`sellerNoticeSkipTypes`** P1-01a, 47a · **`buyerRefundEmails`** P1-27 · **`restoreAccessOnFailedRefund`** P1-26 · **`returnAppFeeOnLostDispute`** P1-30 · **`maskOrderLinks`** P1-17 · **`cancelAfterSellerMove`** P1-52 · **`depositAfterDelivery`** P1-42 · **`sellerAtSale`** P1-13, 16 · **`reservedSellerNames`** P1-08 · **`largeSellerCheck`** P1-43 · **`payoutDetailsOwnerOnly`** P0-05 · **`hideAffiliateDestination`** P0-05 · **`endMembershipsWithBuyer`** P1-37 · **`revokeOnErasure`** P1-01a, 44 · **`personOnlyMoney`** P1-01a, 24 · **`fanNotices`** P2-11 · **`sharedPayee`** P2-07, 08, 32 · **`payeeDetails`** P2-09 · **`replaceableOrderLinks`** P1-20, 107, P3-12 · **`requests`** P3-04, 05, 06, 07, 09, 10 · **`guestMessages`** P3-02 · **`buyerEmailCorrection`** P3-13, 14 · **`customers`** P3-15, 16, 33 · **`ownerChange`** P4-05, 06, 11, 12 · **`WRITES_PAUSED`** P0-09 · **`EMAIL_TROUBLE`** P1-108 · **`ORDERS_RESTORING`** P1-108

**Steps of 40-infra 11**  
**I0-32** P0-01 · **I0-33** 1A.4 · **I0-03** P0-02 · **I0-04** 1A.4 · **I0-26** P0-03 · **I0-27** P0-04, 05 · **I0-30** 1A.4 · **I0-01** P0-06 · **I0-29** 1A.4 · **I0-35** P0-07 · **I0-39a** 1A.4 · **I0-39b** P0-42 · **I0-40** 1A.4 · **I0-38** P0-41 · **I0-02** section 3 · **I0-05** section 3 · **I0-06** section 3 · **I0-07** section 3 · **I0-08** P0-21 · **I0-09** section 3 · **I0-10** section 3 · **I0-11** section 3 · **I0-12** section 3 · **I0-13** P0-22 · **I0-37** P0-01, 08 · **I0-14** 1A.4 · **I0-15** P0-24, 25, 40 · **I0-31** P0-09, 10, 11 · **I0-16** P0-40 · **I0-17** P0-26, 27 · **I0-36** 1A.4 · **I0-18** P0-13, 15, 17 · **I0-28** P0-17, 18 · **I0-19** section 3 · **I0-34** P0-14 · **I0-20** section 3 · **I0-21** P0-32, 36 · **I0-22** section 3 · **I0-23** P0-10 · **I0-24** 1A.4 · **I0-25** section 3 · **I1-01** P1-01a, 01b · **I1-02** 1A.4 · **I1-03** P1-45, 59a · **I1-04** P1-108, 127 · **I1-05** P1-64 · **I1-10** gone (M93) · **I1-06** P1-68 · **I1-19** P1-126a · **I1-14** P1-127 · **I1-15** P1-127 · **I1-07** 1A.4 · **I1-16** gone (M93) · **I1-08** P1-45 · **I1-09** section 3 · **I1-11** P0-08 · **I1-07a** P1-100, 118 · **I1-17** section 3 · **I1-12** section 3 · **I1-13** section 3 · **I2-01** section 3 · **I2-02** P2-03 · **I2-03** section 3 · **I2-04** section 3 · **I2-05** section 3 · **I2-06** section 3 · **I2-07** P2-21, 22, 23, 24 · **I2-08** P2-24 · **I2-09** section 3 · **I2-10** P2-40 · **I2-11** P2-35 · **I2-12** section 3 · **I2-13** P2-37 · **I2-14** section 3 · **I2-15** section 3 · **I2-16** section 3 · **I2-18** P2-39 · **I2-17** section 3 · **I2-19** section 3 · **I2-20** section 3 · **I2-21** P2-10 · **I2-22** P2-18, 19, 20 · **I3-01** section 3 · **I3-02** P3-23, 24 · **I3-03** P3-30 · **I3-04** P3-09, 38 · **I3-05** section 3 · **I3-06** section 3 · **I3-07** section 3 · **I3-08** section 3 · **I4-01** section 3 · **I4-02** P4-09 · **I4-03** section 3 · **I4-04** P4-12 · **I4-05** section 3 · **I5-01** section 3 · **I5-02** section 3 · **I5-03** section 3 · **I5-04** P5-06 · **I5-05** section 3 · **I6-01** section 3 · **I6-02** P6-01 · **I6-03** section 3 · **I6-04** P6-03 · **I6-05** section 3

**Steps of 31-data 5**  
**0.1** P0-06 · **0.2** P0-23 · **0.3** P0-23 · **0.4** P0-23 · **0.5** P0-24, 40 · **0.6** P0-26 · **0.7** P0-21 · **0.8** P0-15 · **0.9** P0-15 · **0.10** P0-04, 05 · **1.1** P1-01a, 01b · **1.2** P1-02 · **1.3** P1-34 · **1.4** P1-04, 05, 45 · **1.5** P1-28 · **1.6** P1-44 OW1-3 · **1.7** P1-35b OW1-1 · **1.8** P1-34 · **1.9** I1-03 · **1.10** P1-71 · **1.11** P1-72 · **1.12** P1-64 · **1.13** P1-66 · **1.14** P1-67 · **1.15** P0-40, P1-68 · **1.16** P1-12 OW1-3 · **1.17** I1-02 · **1.18** P1-65 · **1.19** P1-02 · **1.20** P1-20 · **2.1** P2-01, 02 · **2.2** P2-05 · **2.3** P2-07, 09, 15 · **2.4** P2-08 · **2.5** OW2-1 · **2.6** P2-08 · **2.7** P2-22 · **3.1** P3-01 · **3.2** P3-01 OW3-2 · **3.3** P3-04, 07 OW3-2 · **3.4** P3-15 · **3.5** P3-12 · **3.6** P3-36 · **4.1** P4-01 · **4.2** P4-01 · **4.3** P4-02 · **4.4** P4-03 · **4.5** P4-04 · **4.6** P4-04 · **4.7** P4-05, 06 · **5.1** P5-01 · **5.2** P5-06 · **6.1** P6-01

**Acceptance tests (60-tests 2)**

| Phase | Rows |
|---|---|
| 0 | **01** P0-06 · **02** P0-06 · **03** P0-15 · **04** P0-15, 16 · **05** P0-15 · **06** P0-03, 04 · **07** P0-05, 20 · **08** P0-05, 20 · **09** P0-12 · **10** P0-17, 18 · **11** P0-26 · **12** P0-02 · **13** P0-21 · **14** P0-40 · **15** P0-22 · **16** P0-32 · **17** P0-33, 36 · **18** P0-29, 30 · **19** P0-33, 36 · **20** P0-28, 37 · **21** P0-38 · **22** P0-25 · **23** P0-31, 35 · **24** P0-29, 34 · **25** P0-26 · **26** P0-01 · **27** P0-09 · **28** P0-10 · **29** P0-11 · **30** P0-10, 27 · **31** P0-08, 23 · **32** P0-13, 14 · **33** P0-07 · **34** P0-41 · **35** P1-09a · **36** P0-24 · **37** P0-14 · **38** P0-42 · **39** P0-01 · **40** P0-19 · **41** P1-07a · **42** P0-23 · **10** P0-17, 18 · **35** P1-09a |
| 1 | **01** P1-111a · **02** P1-61, 112 · **03** P1-09a, 111a · **04** P1-112 · **05** P1-115 · **06** P1-61, 92, 112 · **07** P1-113 · **08** P1-19a, 111a, 113, 114 · **09** P1-102 · **10** P1-60, 102 OW0-3 · **11** P1-16, 102 · **12** P1-109 · **13** P1-118 · **14** P1-118 · **15** P1-118 · **16** P1-111b · **17** P1-64, 119 · **18** P1-12 · **19** P1-12 · **20** P1-21, 111b · **21** P1-47a, 47b, 49, 50 · **22** P1-48, 88 · **23** P1-25, 27, 79 · **24** P1-25, 79 · **25** P1-25, 26, 27, 79 · **26** P1-110 · **27** P1-26, 124 · **28** P1-19a, 19b, 105, 131 · **29** P1-18, 82b · **30** P1-09a · **31** P1-09a · **32** P1-28 · **33** P1-30, 51 · **34** P1-28, 30, 79 · **35** P1-51, 86 · **36** P1-29, 86 · **37** P1-31 · **38** P1-32, 46, 72, 84 · **39** P1-32 · **40** P1-32, 72, 84 · **41** P1-30, 34 · **42** P1-69, 70, 72 · **43** P1-117 · **44** P1-99 · **45** P1-99, 115, 119 · **46** P1-71, 84 · **47** P1-35b · **48** P1-36, 37, 85 · **49** P1-34 · **50** P1-91 · **51** P1-89 · **52** P1-74 · **53** P1-07b, 124, 125 · **54** P1-83 · **55** P1-02, 22, 80 · **56** P1-76, 77 · **57** P1-66 · **58** P1-66, 69 · **59** P1-68 · **60** P1-69, 70 · **61** P1-81 · **62** P1-23, 124 · **63** P1-16, 49, 78 · **64** P1-52, 94, 110 · **65** P1-52, 110 · **66** P1-53 · **67** P1-93 · **68** P1-120 · **69** P1-56, 87, 120 · **70** P1-121, 122 · **71** P1-84, 92 · **72** P1-84, 99 · **73** P1-37 · **74** P1-74, 75, 90, 94 · **75** P1-56, 90 · **76** P1-95, 97 · **77** P1-97 · **78** P1-123 · **79** P1-96 · **80** P1-14, 15, 58, 59a, 59b, 116 · **81** P1-127 · **82** P1-76, 102 · **83** P1-19a, 25, 79, 131 · **84** P1-33, 84 · **85** P1-28, 30 · **86** P1-111a · **87** P1-36, 85 · **88** P1-32, 36 · **89** P1-31, 34 · **90** P1-33 · **91** P1-68, 72 · **92** P1-04, 05, 45 · **93** P1-09b, 69 · **94** P1-38, 78, 106 · **95** P1-39, 78, 106 · **96** P1-26 · **97** P1-53, 94 · **98** P1-06, 124, 125 · **99** P1-20, 107, 124 · **100** P1-10, 98 · **101** P1-11, 111b · **102** P1-17, 101 · **103** P1-100 · **104** P1-99 · **105** P1-13, 82a, 91, 102 · **106** P1-18, 82b · **107** P1-08, 82b, 125 · **108** P1-14, 116, 117 · **109** P1-67, 109 · **110** P1-35a, 35b, 72 · **111** P1-71, 72 · **112** P1-73 · **113** P1-115, 118 · **114** P1-19b, 76, 105 · **115** P1-42, 104 · **116** P1-25, 79 · **117** P1-29, 86, 101 · **118** P1-22, 29, 62, 80 · **119** P0-35, P1-80, 102 · **120** P1-90, 92 · **121** P1-122 · **122** P1-122 · **123** P1-83 · **124** P1-41, 103 · **125** P1-40, 78 · **126** P1-16, 49, 83 · **127** P1-77, 94 · **128** P1-89 · **129** P1-84 · **130** P1-43, 125 · **131** P1-24, 46 · **132** P1-119 · **133** P1-06, 07b, 127 · **134** P1-108 · **135** P1-47a · **136** P1-35a · **137** P1-31, 34 · **138** P1-55, 79 · **139** P1-26 · **140** P1-16 · **141** P1-40 · **142** P1-22, 31 · **143** P1-34 · **144** P1-118 · **145** P1-33 · **146** P1-84, 125 · **147** P1-41 · **148** P1-38 · **149** P1-99 · **150** P1-41, 117, P2-11 · **151** P1-01a · **01** P1-111a · **08** P1-19a, 111a, 113, 114 · **18** P1-12 · **21** P1-47a, 47b, 49, 50 · **23** P1-25, 27, 79 · **24** P1-25, 79 · **25** P1-25, 26, 27, 79 · **27** P1-26, 124 · **28** P1-19a, 19b, 105, 131 · **31** P1-09a · **57** P1-66 · **58** P1-66, 69 · **80** P1-14, 15, 58, 59a, 59b, 116 · **83** P1-19a, 25, 79, 131 · **92** P1-04, 05, 45 · **96** P1-26 · **103** P1-100 · **105** P1-13, 82a, 91, 102 · **110** P1-35a, 35b, 72 · **116** P1-25, 79 · **131** P1-24, 46 · **135** P1-47a · **139** P1-26 |
| 2 | **01** P2-01, 02 · **02** P2-26 · **03** P2-05, 26 · **04** P2-04, 26 · **05** P2-27 · **06** P2-25 · **07** P2-05, 28 · **08** P2-21, 28, 29 · **09** P2-28 · **10** P2-06, 30 · **11** P2-07, 32 · **12** P2-07, 32 · **13** P2-07, 32 · **14** P2-11, 40 · **15** P2-08 · **16** P2-11, 12, 37 · **17** P2-13, 34 · **18** P2-13, 34 · **19** P2-15, 34 · **20** P2-21, 33 · **21** P2-27, 33 · **22** P2-25 · **23** P2-30, 36, 38 · **24** P2-24 · **25** P2-31, 38 · **26** P2-25 · **27** P2-09, 32 · **28** P2-10 · **29** P2-12, 23, 31 · **30** P2-22, 27 · **31** P2-18, 19, 20 · **32** P2-06, 30 · **33** P2-08, 32 · **34** P2-30, 32 · **35** P2-14, 34 · **36** P2-05, 34 · **37** P2-07, 32 · **38** P2-03 · **39** P2-22 · **40** P2-14, 34 |
| 3 | **01** P3-04 · **02** P3-06, 24, 31 · **03** P3-06, 31 · **04** P3-09 · **05** P3-08, 09 · **06** P3-06, 31 · **07** P3-04, 24 · **08** P3-05 · **09** P3-10, 35 · **10** P3-09 · **11** P3-07, 32 · **12** P3-04 · **13** P3-38 · **14** P3-06 · **15** P3-04, 10 · **16** P3-01, 02, 25 · **17** P3-12 · **18** P3-13, 14, 26, 35 · **19** P3-15, 16, 33 · **20** P3-16, 33 · **21** P3-03, 34 · **22** P3-28, 30 · **23** P3-20, 21, 24 · **24** P3-06, 31 · **25** P3-06, 31 · **26** P3-06, 31 · **27** P3-04 · **28** P3-07, 31, 32 · **29** P3-17, 27 · **30** P3-08, 32, 35 · **31** P3-05, 24 · **32** P3-12, 29 · **33** P3-09, 10 · **34** P3-04, 24 · **35** P3-07, 28 · **36** P3-24 · **37** P3-06, 31 · **38** P3-06, 31 · **39** P3-23 · **40** P3-15 · **41** P3-07 · **42** P3-13 · **43** P3-06, 31 · **44** P3-17 |
| 4 | **01** P4-01, 02, 10 · **02** P4-01 · **03** P4-02, 10 · **04** P4-05, 11 · **05** P4-06 · **06** P4-06, 12 · **07** P4-09 · **08** P4-04, 06, 12 · **09** P2-02, P4-02, 10 · **10** P1-129, 130 |
| 5 | **01** P5-03 · **02** P5-04 · **03** P5-03 · **04** P5-03 · **05** P5-01, 02 · **06** P5-01 · **07** P5-01, 02 · **08** P5-06 · **09** P5-07 |
| 6 | **01** P6-03 · **02** P6-02 · **03** P6-01 · **04** P6-01, 04 |

**What only trying can show (60-tests 9)**, and who tries it first  
**UN-01** P1-12 · **UN-02** P1-86 · **UN-03** P1-86 · **UN-04** P1-51 · **UN-05** P1-51 · **UN-06** P1-28 · **UN-07** P0-11, P1-06 I1-11 · **UN-08** P1-19a, 19b · **UN-09** P2-04 · **UN-10** P2-26 · **UN-11** P2-36 · **UN-12** P4-09 · **UN-13** P2-21 · **UN-14** P4-06 · **UN-15** P1-24 · **UN-16** P0-15 · **UN-17** P0-15 I0-29 · **UN-18** P0-39 · **UN-19** I0-24 I2-12 · **UN-20** P1-98 · **UN-21** P1-73 · **UN-22** P1-127 · **UN-23** P1-127, P3-38 · **UN-24** P1-15 · **UN-25** P1-30 · **UN-26** P0-39, P1-128, P1-127, P2-40, P3-38, P4-13 · **UN-27** P0-01 · **UN-28** P1-10 · **UN-29** P1-25, 33 · **UN-30** P1-32 · **UN-31** P0-14 · **UN-32** P1-105 · **UN-33** P2-24 · **UN-34** P0-02 · **UN-35** P1-98 · **UN-36** P1-30 · **UN-37** P0-42 · **UN-38** P0-42 · **UN-39** I0-40, the owner, on a test zone · **UN-40** P0-41 · **UN-41** OW1-6, only watched · **UN-42** P1-129

**Proof.** The script reads the lists of ids out of the files themselves (00-master 2 and 8, 20-design 10 and 11, 30-api 1.8, 4 and 5, 31-data 5, 40-infra 11 and 13, 50-messages 3, 60-tests 2 and 9, research 02 and 06) and fails when one has no package or owner step. Run on this file, Dec 25: 1142 ids checked (D 44, F 33, lint 18, 7.x 18, RI 36, C 63, SB 34, SS 29, FL 30, M 100, messages 179, settings and switches 33, steps of 40-infra 105, steps of 31-data 53, T rows 325, UN 42), 0 without a home (M56 only names ids; I1-10 and I1-16 are gone). It also checks that every blocker exists, that nothing blocks itself in a circle, that **no package of Release 1 waits for one outside it and each stands after its blockers in 1A.1**, that its gate reaches all 43, that packages and owner steps of Release 1 taken together make no circle and 1A.4 stands in a working order, that the rows with R1 in 60-tests, the go list and the *Tests* of the 43 are one set, that every other package has exactly one *Waits for*, that no phase's gate blocks anything, that each *Tests* row exists, and that each package of phases 0 to 4 stands in exactly one lane. What it can't check: that a package does what an id asks, and that a blocker nobody wrote down is missing. That is the reviewer's work.

**Asks of the other files, and who takes them.** Names of orders in the way and open disputes on `GET ME/deletion` (P2-13) · `Referrer-Policy: same-origin` on `/order*` (P1-99) · fans' terms that are due (P2-23) · GET beside POST on `/order/late` (P1-106) · `answerBy` in staff's note (P3-10) · S-32 at once when Stripe gives no date (P1-51) · a seller's room raised by staff, C38's call, needs the staff right of phase 1 (P1-11, 125) · the words that differ between 30-api and 50-messages: 50's are used.

## 7. Ticket plan

Made after the owner says yes to section 5 and this list (OW0-1, I0-12). Nothing exists yet.

### 7.1 Numbers

| Phase | os | sdk | app | ui | kit | design | website | all | in Release 1 | public: yes | title only | no | other | owner steps |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 9 |  | 26 | 3 | 1 | 1 | 2 | 42 | 19 | 28 | 5 | 3 | 6 | 13 |
| 1 | 60 | 3 | 69 | 2 |  | 4 | 2 | 140 | 24 | 75 | 2 | 52 | 11 | 11 |
| 2 | 15 | 1 | 20 |  | 1 | 1 | 2 | 40 |  | 19 | 5 | 13 | 3 | 19 |
| 3 | 17 | 1 | 16 | 2 |  | 1 | 1 | 38 |  | 18 | 2 | 14 | 4 | 8 |
| 4 | 6 | 1 | 5 |  |  | 1 |  | 13 |  | 5 | 1 | 7 |  | 3 |
| 5 | 3 |  | 4 |  |  |  |  | 7 |  | 4 |  | 3 |  | 4 |
| 6 | 2 |  | 2 |  |  |  |  | 4 |  | 2 |  | 2 |  | 4 |
| All | 112 | 6 | 142 | 7 | 2 | 8 | 7 | 284 | 43 | 151 | 15 | 94 | 24 | 95 |
| **Release 1 alone** | 21 |  | 19 |  |  | 1 | 2 | 43 | 43 | 17 | 5 | 15 | 6 | 33 |

A package in two repositories is counted at the first. Release 1's 33 owner steps are counted in "All" and not in a phase. 32 packages reuse a ticket, 252 need a new one.

### 7.2 Where details are kept

Some tickets hold only a title and what is better afterwards. Their details are with the team.

### 7.3 How they are made

| What | How |
|---|---|
| Where tickets stand | Levuche/app for all Levuche work, ui, kit, design and website too, so one board shows a phase and agents can reach it. saas-os/os for os and sdk. The full text of the ones in 7.2 in the private home |
| Milestones, Levuche/app | the seven of 40-infra 8.5: "Selling 0: Repairs and groundwork" to "Selling 6: More countries". A reused ticket moves into its phase's milestone; the rest stay in "Selling on creator pages" |
| Parents | in Levuche/app one for Release 1 and one for each row of 1A.6, label `tracking`, under app#183. In saas-os/os one for each parent branch, labels `commerce` and a size; os tickets hang under it, and it hangs under Levuche's |
| Labels | priority `P0: before launch`, `P1: soon after`, `P2: later`, which exist; `selling` on all; `seller screens`, `buyer site`, `buildbase`, `email`, `legal`, `needs owner`, `needs lawyer`, `release 1` (new, colour `0052CC`) on its 43, `order: first` on numbers 1 to 12 of 1A.1. `security` only in a private place |
| Owner steps | one ticket "Owner steps for Release 1" with 1A.4's rows as boxes, later one per trigger with section 3's rows, label `needs owner` |
| Title | the package's title, no code in front. The id stands in the last line, "Package P1-31" |
| Body, Levuche/app, "Public: yes" | the form "Task (Levuche team)": What and why (the package's first sentences) · Who can do this (the row of 30-api 9 or 11's screen; "Nothing changes for roles") · Done when (boxes, with the test numbers) · How to test · Out of scope · Related (blocked by, parent) |
| Body, "Public: title only" | one line on what is better afterwards, "Details are with the team", the parent. No *Done when*, no tests, no files |
| Body, saas-os/os | Summary, Scope with files, Done when |
| Pull requests | follow the mark of their package, commit messages and branch names too |
| Linking to this document | public tickets name sections only ("the order page, part 3.4"), never an address |
| Made in which order | the private home, labels, milestones, phase parents, the 43 of Release 1 in full (7.4). For everything else one ticket per row of 1A.6, a parent with the list of its packages; their tickets are written when the thing happens, or the texts go stale |
| Total | First round: 43 package tickets, 2 of them reused, one parent "Release 1" in Levuche/app and one in saas-os/os, one owner ticket, 12 parents for the rows of 1A.6. All 284 would be written over the years, never at once |

### 7.4 Release 1: how many, where, and the texts of Levuche/app

| | os | app | design | website | all |
|---|---|---|---|---|---|
| Full text in Levuche/app, public |  | 14 | 1 | 2 | 17 |
| Title and one line in Levuche/app, full text in the private home |  | 5 |  |  | 5 |
| Full text in saas-os/os or sdk, private | 15 |  |  |  | 15 |
| Title in saas-os/os, full text in the private home | 6 |  |  |  | 6 |
| All | 21 | 19 | 1 | 2 | 43 |

A package in two repositories is one ticket, counted at the first, with two pull requests (P1-35a, P1-45: the ticket in saas-os/os, the app's half named there and in the public parent by title). So Levuche/app gets 22 tickets, saas-os/os 21, the private home 11 texts. Reused: #438 (P0-03), #1279 and #190 (P1-111a).

Milestone in Levuche/app: "Selling 0: Repairs and groundwork" for the P0 ones, "Selling 1: Make selling safe" for the others. The parent is "Release 1: downloads, tips and free things", under #183.

**Every ticket that stands in Levuche/app has its text here.** Paste the text of a box as it is; the line above it says where, with which labels.

**The other 18 stand in saas-os/os** (P0-17, 19, P1-01a, 04, 05, 07a, 09a, 12, 13, 19a, 24, 25, 26, 27, 35a, 44, 45, 47a). Their text is the package of section 2 itself, cut like this: Summary = its first sentences, Scope = *Builds* and *Files*, Done when = *Done when* and *Tests*, Related = *After* and the slice. Two of them have a half in Levuche's repository (P1-35a, P1-45): it is named in the parent "Release 1" by title.

#### 1. P0-01

**Where:** Levuche/app, public · **Labels:** `selling`, `release 1`, `P0: before launch`, `ops`, `order: first`  
**Title:** The status page keeps its own address, and a nightly check reads our DNS and the end dates of our names

````markdown
## What and why
Links to the status page open its own address, so it can be read when our own sites can't. A nightly check compares our DNS records with a list and warns early when a domain name comes up for renewal.

Details are with the team.

## Related
- Part of: Release 1
````

#### 2. P0-02

**Where:** Levuche/app, public · **Labels:** `selling`, `release 1`, `P0: before launch`, `ops`, `order: first`  
**Title:** A button that sends a test alert

````markdown
## What and why
The three Workers keep their error alerts on through a deploy (#1511). What is missing is a way to prove that an alert reaches an inbox, today and in a year. A button on the staff page makes one harmless error on purpose. Cloudflare then mails about it like about any other.

## Who can do this
Only Levuche's team, on `/staff`. Nothing changes for creators or visitors.

## Done when
- [ ] `/staff` has "Send a test alert", with one line below it that says what will happen and that the mail can take some minutes
- [ ] One press makes one error with its own name, so that nobody takes it for a real one
- [ ] It answers "Test alert sent. The email can take a few minutes.", or "That didn’t send. Try again."
- [ ] The press is a form with a server action that checks the team itself; an agent's request is refused
- [ ] `docs/DEPLOY.md` says how alerts are set up, how to try them, and what to do when no mail comes
- [ ] After a deploy, Observability still shows Issues "on" for app, sites and pictures
- [ ] Test T0-12

## How to test
1. On dev, press it. The error stands in Workers Logs under its own name.
2. After the release the owner presses it on live: one mail. The same press two hours later: a second mail.
3. Open `/staff` as an ordinary creator: not found, as before.

## Out of scope
New alerts for other things. The health page's new fields.

## Related
- Follows #1511
- Part of: Release 1
- Package P0-02
````

#### 3. P0-03

**Where:** Levuche/app, public · **Labels:** `selling`, `release 1`, `P0: before launch`, `seller screens`, `order: first`  
**Title:** Every money screen asks for the owner or an admin

````markdown
Reuses #438. The new text goes on top, the old stays below under "Before".

## What and why
One rule in one file decides who may open orders, buyers and money, with one test for every role. `docs/ROLES.md` says the same.

Details are with the team.

## Related
- Part of: Release 1
````


#### 4. P0-06

**Where:** Levuche/app, public · **Labels:** `selling`, `release 1`, `P0: before launch`, `order: first`  
**Title:** A deleted site that sold is never erased by the nightly clean-up

````markdown
## What and why
Thirty days after a site is deleted, a nightly job clears it out. People who bought something from it keep what they paid for, so a site with a product that was ever put on sale is left alone from now on. Closing a site properly comes later; until then nothing that belongs to a buyer goes.

## Who can do this
It runs by itself. Nothing changes for roles.

## Done when
- [ ] `purgeDeletedSites` skips a site that has a row in `sale_confirmations`; the condition stands in the query, so skipped sites never fill the batch of five
- [ ] `purged()` keeps the row and writes one log line when BuildBase refuses or doesn't answer
- [ ] A site without such a row is cleared as today, files included
- [ ] Tests T0-01 and T0-02
- [ ] `docs/DATABASE.md` says the rule in one sentence

## How to test
1. `npm test`: a deleted site with a press and one without, both 31 days old. The first keeps every row and file, the second goes.
2. The same with BuildBase switched off in the test: nothing goes.
3. After the release: the live selling check of `docs/DEPLOY.md`.

## Out of scope
Closing a site. What a creator reads when they press Delete (its own ticket). The address of a site that sold: it is never freed (#559).

## Related
- Files: `src/lib/delete-site.ts`, `src/lib/sites.ts`, their tests
- Also named in #559 and #562
- Released alone, before anything else that touches sites
- Part of: Release 1
- Package P0-06
````

#### 5. P0-04

**Where:** saas-os/os, title only · **Labels:** `commerce`, `size:M`  
**Title:** Selling permissions of a workspace role come only from what was saved for it

````markdown
Title only, with a link to the parent. Details are in the private ticket.
````


#### 6. P0-05

**Where:** saas-os/os, title only · **Labels:** `commerce`, `size:M`  
**Title:** Fans' payout addresses and the owner's bank screens are answered only to who needs them

````markdown
Title only, with a link to the parent. Details are in the private ticket.
````


#### 7. P0-07

**Where:** saas-os/os, title only · **Labels:** `commerce`, `size:S`  
**Title:** A script that ends every sign-in of one organization once

````markdown
Title only, with a link to the parent. Details are in the private ticket.
````


#### 8. P0-20

**Where:** Levuche/app, public · **Labels:** `selling`, `release 1`, `P0: before launch`, `seller screens`, `order: first`  
**Title:** The bank screens and the fans list say who may see what

````markdown
## What and why
Two selling screens get clear words for what a person can see. An admin who opens the bank account or the documents reads that the owner looks after them, in place of an empty frame. The list of people who share a creator's page says whether each has added a PayPal address, which is all a seller needs to know.

## Who can do this
| Who | Bank account, documents | The list of fans |
|---|---|---|
| Owner | opens them, as today | "PayPal added" or "No PayPal address yet" |
| Admin | reads who to ask | the same |
| Editor, viewer | no access, as today | no access, as today |

## Done when
- [ ] An admin on Bank account and on Documents reads one line with the owner's name and no frame
- [ ] The fans list has the column with those two words
- [ ] Both screens read BuildBase's answer in its old and its new shape, so the order of releases doesn't matter
- [ ] The words stand in `selling-copy.ts` and nowhere else
- [ ] Looked at on a phone and a computer, light and dark
- [ ] Tests T0-07 and T0-08, our half

## How to test
1. On dev, open Selling, Bank account and Documents as an admin, then as the owner.
2. Open the affiliate program with one fan who added an address and one who didn't.

## Out of scope
The new design of Payouts. Changing who may do what.

## Related
- Files: `selling/bank/page.tsx`, `selling/documents/page.tsx`, `src/lib/selling/owner-program-form.ts`, `selling-copy.ts`
- Part of: Release 1
- Package P0-20
````

#### 9. P0-41

**Where:** Levuche/app, public · **Labels:** `selling`, `release 1`, `P0: before launch`, `order: first`  
**Title:** An order's link starts at levuche.com and leads to the order page

````markdown
## What and why
A receipt is kept for years, so the address in it has to work for years. From now on it is `https://levuche.com/order`. That address draws nothing: it sends the buyer on to where the order page stands today. If the order page ever moves, we change one setting and every receipt ever sent still opens. Links from before keep working as they are.

## Who can do this
Everybody who holds the link of an order. Nothing changes for roles.

## Done when
- [ ] `GET` and `HEAD` on `/order` and `/order/<one word>` answer 302 to the same path on the address in `ORDER_PAGE`
- [ ] Only the ten known parameters are passed on, `gift` among them, each with its known letters and length; everything else in the address is dropped
- [ ] The answer has an empty body, `no-store`, `no-referrer`, `noindex`, and sets no cookie
- [ ] Any other method answers 405; `/orders`, `/order/a/b`, `/order.html` go on to the website as before
- [ ] `ORDER_PAGE` missing or not a plain https address that ends in `/order`: the page we know
- [ ] The Worker's logs keep no query strings
- [ ] `robots.txt` has `Disallow: /order`; a test fails when a page of the website is ever called `order`
- [ ] The deploy asks for the address itself and turns red without it; the uptime check follows it to its end
- [ ] Test T0-34; `docs/DEPLOY.md` says how to move the order page

## How to test
1. `npm test` in the website's repository.
2. On dev, open `https://dev.levuche.com/order?order=check&token=check`: the browser ends on the dev order page, which says that the link isn't right.
3. On dev, open the link of a real test order through it: the order opens.
4. A minute later look in the Worker's logs: no query string.

## Out of scope
Changing the address in the receipts: that is a setting, one step of the owner, after this is live. Sending emails.

## Related
- Files, website repository: `src/lib/order-door.ts`, `order-door.test.ts`, `worker.ts` (after `httpsRedirect`, before `lowercaseRedirect`), `wrangler.jsonc`, `src/lib/agent-discovery.ts` (`robotsText` makes robots.txt), the deploy workflow, `docs/DEPLOY.md`
- Part of: Release 1
- Package P0-41
````

#### 10. P0-42

**Where:** Levuche/app, public · **Labels:** `selling`, `release 1`, `P0: before launch`, `ops`, `order: first`  
**Title:** Each workflow gets a Cloudflare key of its own, for one environment

````markdown
## What and why
Our workflows each use a key made for one job in one environment. Changing or ending one of them no longer touches the others.

Details are with the team.

## Related
- Part of: Release 1
````


#### 13. P0-08

**Where:** Levuche/app, public · **Labels:** `selling`, `release 1`, `P0: before launch`, `ops`  
**Title:** Scripts on a database run from one workflow, dry unless told otherwise

````markdown
## What and why
Copies and fills touch live rows. From now on they run from one workflow with a fixed list, a dry run first and a quiet log, so every run is written down.

## Who can do this
The team, from GitHub; production from `main` only.

## Done when
- [ ] "Run a data script" offers dev or production and the scripts that exist; it starts with `row-counts`, which only reads
- [ ] No option means a dry run that writes nothing
- [ ] Only words and dashes are taken as options; two runs at once wait for each other
- [ ] The log says done or failed; what was counted goes to a private bucket
- [ ] `docs/DATABASE.md` says how a new script gets on the list
- [ ] Test T0-31

## Out of scope
The scripts themselves: each comes with its own ticket and adds its own name.

## Related
- Part of: Release 1
- Blocked by: P0-42
- Files: `.github/workflows/data-script.yml`, `scripts/row-counts.mjs`, `docs/DATABASE.md`
- Package P0-08
````

#### 14. P0-21

**Where:** Levuche/app, public · **Labels:** `selling`, `release 1`, `P0: before launch`  
**Title:** More names are kept for Levuche's own addresses

````markdown
## What and why
More words are kept for Levuche's own pages, so that a new page of ours never meets an address that is taken. Whoever has one of them keeps it.

Details are with the team.

## Related
- Part of: Release 1
````

#### 15. P1-100

**Where:** Levuche/app, public · **Labels:** `selling`, `release 1`, `P0: before launch`  
**Title:** Order pages, sign-in and Your purchases stand on Levuche's own addresses

````markdown
## What and why
A buyer finds an order, the sign-in and Your purchases on the creator's levuche.page address, in the creator's look, also when the site has a domain of its own. Links in earlier emails keep working.

Details are with the team.

## Related
- Part of: Release 1
````

#### 16. P0-25

**Where:** Levuche/app, public · **Labels:** `selling`, `release 1`, `P0: before launch`, `ops`  
**Title:** The backup says when it saved nothing, and somebody watches how the database grows

````markdown
## What and why
A backup that saved nothing must look like one. The nightly job checks that the tables we can't lose are in the file, and opens an issue when something is wrong. Once a week it looks at how the database grows.

## Who can do this
Nothing changes for roles.

## Done when
- [ ] Dev and production are green in a run by hand on the day of the merge
- [ ] Without a bucket, or with a table missing, the run is red and one issue opens that says only that it failed
- [ ] A second failure adds a comment to the same issue
- [ ] Log and issue hold no number
- [ ] On Sundays the size is compared with two limits
- [ ] Test T0-22

## Out of scope
Putting a backup back.

## Related
- Part of: Release 1
- Blocked by: P0-42
- Files: `scripts/backup-database.mjs`, `src/lib/backup-check.ts`, `.github/workflows/backup.yml`
- Package P0-25
````

#### 17. P0-23

**Where:** Levuche/app, public · **Labels:** `selling`, `release 1`, `P0: before launch`  
**Title:** Each site remembers its seller and its first order

````markdown
## What and why
Later parts of selling need two facts no row holds today: who sells on a site, and the day of its first order. Both are written from now on, and filled in for the sites we have.

## Who can do this
Nothing changes for roles.

## Done when
- [ ] `0094_selling_groundwork.sql` is on dev
- [ ] Start selling writes the seller; the paid event and the answer to a free claim write the first order, once, and never move it
- [ ] Two scripts fill what is missing, dry by default, safe to run again
- [ ] After the fill every seller has one row, and every seller with an order has a first day
- [ ] Tests T0-31 and T0-42

## Out of scope
Closing a site. Showing any of this on a screen.

## Related
- Part of: Release 1
- Blocked by: P0-06, P0-08, P1-07a
- Files: `migrations/0094_selling_groundwork.sql`, `src/lib/selling/switches.ts`, `src/lib/selling-events.ts`, `sites/src/buy.ts`, two scripts
- Package P0-23
````

#### 18. P0-24

**Where:** Levuche/app, public · **Labels:** `selling`, `release 1`, `P0: before launch`  
**Title:** Selling rows are read and written through one door

````markdown
## What and why
All code reaches the tables that grow with orders through one function, and never joins them with the tables of pages. So they can move to a database of their own one day without a rewrite.

## Who can do this
Nothing changes for roles.

## Done when
- [ ] `sellingDb()` and the list of its tables, in `src/lib/db.ts`
- [ ] The four joins of today are two reads each
- [ ] `selling-db.test.ts` turns red for a planted join, a planted batch over both and a planted ask past the function
- [ ] The code works with the tables as they are and as they will be after 0097
- [ ] Nobody sees a difference
- [ ] Test T0-36

## Out of scope
Moving anything. Asking by seller in place of site.

## Related
- Part of: Release 1
- Two pull requests: the tests' stand-ins and the docs, then the function and its callers
- Before: P0-40
- Package P0-24
````

#### 19. P0-40

**Where:** Levuche/app, public · **Labels:** `selling`, `release 1`, `P0: before launch`  
**Title:** Selling rows name their seller, in one step and with selling on

````markdown
## What and why
A row names a site today. A site can change hands one day, so each row of a sale names its seller too.

## Who can do this
Nothing changes for roles.

## Done when
- [ ] First pull request: every store writes `seller_id` when the column is there, and the nightly job fills rows that have none
- [ ] Second, a day later: `0097_selling_rows.sql` and `0099_selling_notices.sql`, alone
- [ ] The counts are the same before and after; a day later no row is without a seller
- [ ] A test buy on dev has its seller
- [ ] That night's backup is green for dev and production
- [ ] Test T0-14

## Out of scope
Reading by seller.

## Related
- Part of: Release 1
- Blocked by: P0-23, P0-24, P0-25
- Package P0-40
````

#### 20. P0-26

**Where:** Levuche/app, public · **Labels:** `selling`, `release 1`, `P0: before launch`  
**Title:** Every text a person agreed to is saved before anyone can agree to it

````markdown
## What and why
Terms change over the years. What somebody agreed to must still open as it was that day, so every version is saved for good.

## Who can do this
Nothing changes for roles.

## Done when
- [ ] A deploy with a new version of our terms saves it first, and stops when it can't
- [ ] One run saves every version there has been; each hash in `consents` opens, or stands on a list for the owner
- [ ] Nothing in the code can delete there
- [ ] No creator's own policy is saved there
- [ ] Tests T0-11 and T0-25

## Out of scope
Creators' own policies (P1-67).

## Related
- Part of: Release 1
- Blocked by: P0-08 and one owner's step
- Files: `src/lib/text-archive.ts`, `scripts/archive-terms.ts`, `scripts/archive-legal.mjs`, `wrangler.jsonc`, `.github/workflows/deploy.yml`
- Package P0-26
````

#### 34. P1-59a

**Where:** Levuche/app, public · **Labels:** `selling`, `release 1`, `P0: before launch`, `email`  
**Title:** The words of Release 1's six emails

````markdown
## What and why
Three emails to a buyer about a refund, three to a creator: a sale, a refund that didn't arrive, a bank dispute. This ticket makes their HTML and text.

## Who can do this
Nothing changes for roles.

## Done when
- [ ] Six files in `brand/email/html/content/`, each named by its id, with the words of the message list
- [ ] `build.py` leaves the lines for choices where they stand
- [ ] Each opens right with every field and with each one missing
- [ ] Read on a phone and in a dark mail app
- [ ] Test T1-80

## Out of scope
Sending them, and putting them into BuildBase.

## Related
- Part of: Release 1
- Repository: design
- Blocked by: P0-17
- Package P1-59a
````

#### 38. P1-66

**Where:** Levuche/app, public · **Labels:** `selling`, `release 1`, `P0: before launch`  
**Title:** Every order knows its page, its version and the texts agreed to

````markdown
## What and why
A creator wants to know which page sold something, and a buyer's order should show the texts of that day. Each new order keeps both.

## Who can do this
Nothing changes for roles.

## Done when
- [ ] One row for each order: page, version, language, seller, the texts shown
- [ ] A press sent twice makes one row
- [ ] If the row can't be written the buyer still pays
- [ ] A download, a tip and a free claim each have one; a deposit and a call have one in the tests
- [ ] Tests T1-57 and T1-58, as far as Release 1 goes

## Out of scope
Showing it on a screen.

## Related
- Part of: Release 1
- Blocked by: P0-40, P1-09a
- Files: `sites/src/buy.ts`, `src/lib/selling/order-origins.ts`, `records.ts`, `service-orders.ts`, `tips.ts`
- Package P1-66
````

#### 39. P1-131

**Where:** Levuche/app, public · **Labels:** `selling`, `release 1`, `P0: before launch`, `seller screens`  
**Title:** The dashboard takes the SDK version of Release 1

````markdown
## What and why
Creators get "Send the receipt again" on an order, and a refund that says what is left when somebody else was faster. Both come with a new version of `@buildbase/sdk`.

## Who can do this
Owner and admins, as today.

## Done when
- [ ] `package.json` names the new version, alone in its pull request
- [ ] On dev a receipt goes again, and the fourth in a day is refused in words
- [ ] A refund from an old tab is refused with the total of now
- [ ] Every selling test is green
- [ ] Tests T1-28 and T1-83, as far as Release 1 goes

## Out of scope
A new design of the order screen.

## Related
- Part of: Release 1
- Blocked by: the SDK's release
- Package P1-131
````

#### 40. P1-82a

**Where:** Levuche/app, public · **Labels:** `selling`, `release 1`, `P0: before launch`, `seller screens`  
**Title:** Who sells is asked once, before the first sale, and stands on the order

````markdown
## What and why
A receipt should name the person or business behind a page. So Start selling asks for it once, before the payments step, and says who will read it.

## Who can do this
Only the owner starts selling. Owner and admins change the details, as today.

## Done when
- [ ] Name, person or business, and address are asked before the payments step and go along with it
- [ ] A new creator gets from nothing to "on sale" on dev without a refusal
- [ ] Who sells already is asked, and what is on sale goes on
- [ ] The order page says who sold it; an earlier order shows the shown name alone
- [ ] Looked at on a phone and a computer, light and dark
- [ ] Test T1-105, as far as Release 1 goes

## Out of scope
Confirming a new contact address (P1-82b).

## Related
- Part of: Release 1
- Blocked by: P1-13, P1-131
- Files: `selling/setup/`, `selling/seller-screens.tsx`, `selling/details/page.tsx`, `src/lib/selling/seller-contact.ts`, `sites/src/order.ts`, `src/components/order-view.tsx`
- Package P1-82a
````

#### 41. P1-111a

**Where:** Levuche/app, public · **Labels:** `selling`, `release 1`, `P0: before launch`, `buyer site`  
**Title:** One press on Buy makes one order, and a free thing is claimed once

````markdown
## What and why
On a slow phone people press twice. However often Buy is pressed, there is one order; and asking for the same free thing again looks like the first time and sends the receipt again.

## Who can do this
Everybody who buys. Nothing changes for roles.

## Done when
- [ ] Two presses at once, or again after a time-out: one order
- [ ] A typo mended, a box ticked, an answer changed: a new checkout with the new words
- [ ] After 25 minutes the form is fresh
- [ ] A free thing twice: one order, the same words, the receipt again
- [ ] No new secret is needed
- [ ] Tests T1-01, T1-03, T1-08 and T1-86, as far as Release 1 goes

## Out of scope
The button "Send it again" (P1-114).

## Related
- Part of: Release 1
- Reuses #1279 and #190. The new text goes on top, the old stays below under "Before"
- Blocked by: P1-19a, P1-66
- Files: `sites/src/buy.ts`, `src/lib/selling/buy.ts`, `kept-form.ts`
- Package P1-111a
````

#### 42. P1-126a

**Where:** Levuche/app, public · **Labels:** `selling`, `release 1`, `P0: before launch`, `legal`  
**Title:** What Release 1 changed is true on levuche.com and in Help

````markdown
## What and why
Help and the Privacy page say what is true after this release: deleting a site that sold, refunds and their emails, who sold it, a bank dispute, and what an order keeps.

## Who can do this
The owner reads each changed line and publishes Privacy.

## Done when
- [ ] The help guides on selling and free downloads are right
- [ ] Privacy has a new version, and its hash stands in `content/legal-versions.json` of the website
- [ ] No terms page changes: Seller terms, Buying from a creator and Affiliate terms keep their hash
- [ ] A search finds no page that promises what isn't there

## Out of scope
New terms.

## Related
- Part of: Release 1
- Blocked by: P1-27, P1-35a, P1-45, P1-47a, P1-82a
- Two pull requests: website and `docs/help/`
- Package P1-126a
````

#### 43. P1-128

**Where:** Levuche/app, public · **Labels:** `selling`, `release 1`, `P0: before launch`  
**Title:** Release 1 is checked on dev and live

````markdown
## What and why
One person or agent goes through the whole list, first on dev, then on live, and writes here what they saw.

## Who can do this
Reading and trying, with test accounts. The owner says go or no-go.

## Done when
- [ ] Every line of the go or no-go list has a yes, a date and who looked
- [ ] What couldn't be tried is written down as not tried, never as passed
- [ ] Everything found has a ticket

## Out of scope
Mending what is found.

## Related
- Part of: Release 1
- Blocked by: every other ticket of Release 1
- Package P1-128
````
