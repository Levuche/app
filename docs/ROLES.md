# Roles and permissions

Who may do what on a Levuche page. This file is the one list: every
feature that adds an action, a screen or a kind of data adds its row here
in the same pull request (see "Before you build a feature" below).

Decided on 6 December 2026 in #431. The code's list is
`src/lib/permissions.ts` (#433): every action below and what it needs.
`permissions.test.ts` checks this matrix against it and against what
Buildbase grants each role, so a change to one without the other fails.

## Roles

| Role                      | Who it's for                                           | In one line                                                    |
| ------------------------- | ------------------------------------------------------ | -------------------------------------------------------------- |
| Owner                     | The creator who made the page. Fixed.                  | Everything, and the only one who can delete the page.          |
| Admin                     | A partner or manager trusted with everything.          | Everything except deleting the page and connecting payouts.    |
| Editor                    | An assistant, designer or VA.                          | Changes and publishes the page. No money, buyers or team.      |
| Viewer                    | A client, a brand, anyone who looks but doesn't touch. | Looks at the page, its draft and its traffic. Changes nothing. |
| Shop helper (later, #442) | Someone who ships orders.                              | Sees and ships orders. No refunds, payouts or page changes.    |

The owner can't leave, be removed or have their role changed, and
ownership can't be handed over (Buildbase has no transfer). The invite
form picks Editor; anyone who joins without a role gets viewer.

Only the person an invitation was sent to sees it and can accept or decline
it, signed in with that email; Buildbase checks it and gives them the role it
names (#435). It isn't a page action, so it isn't in the matrix.

A **guest** (#1108) is a person who tapped Continue as guest on Buildbase's
sign-in and has given no email yet (Buildbase's `isAnonymous`, read with
`isGuest` in `src/lib/guest.ts`). A guest owns the pages they make, with
the owner's role, like anyone; what differs is how the app shows them
(rows below, #1109): "Guest" for a name, a banner with Save my page on
every screen, no Sign out, and never Buildbase's placeholder address.
Before a guest buys anything, they give an email and the code Buildbase
mails to it (#1111), and become an account with the same page.

## The matrix

One matrix for every page; no per-page changes.

| Area     | Action                                                                                                                                                                                                                                                                                                                                                                                                 | Owner | Admin | Editor | Viewer | Checked by                                                             |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :---: | :---: | :----: | :----: | ---------------------------------------------------------------------- |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :---: | :---: | :----: | :----: | ----------------------------------------                               |
| Page     | Open the page, draft, preview, versions, traffic stats and their CSV; copy short links, QR and an existing private preview link                                                                                                                                                                                                                                                                        |   ✓   |   ✓   |   ✓    |   ✓    | membership                                                             |
| Page     | Edit sections, design, brand, policies, short links, sharing, search, tag links, more pages; add a selling section to the draft; ask the team to look again                                                                                                                                                                                                                                            |   ✓   |   ✓   |   ✓    |        | `app:site:edit`                                                        |
| Page     | Show or hide the "Get your own page" badge (#8), once the page holds the no-badge add-on; applies at once                                                                                                                                                                                                                                                                                              |   ✓   |   ✓   |   ✓    |        | `app:site:edit` and the add-on                                         |
| Page     | Publish, roll back, schedule a publish, private preview link on, renew, off                                                                                                                                                                                                                                                                                                                            |   ✓   |   ✓   |   ✓    |        | `app:site:publish`                                                     |
| Page     | Discard changes on Publish (#1061): put the whole draft back to the live version, and put a discarded draft back while nothing has changed since. Viewers see neither                                                                                                                                                                                                                                  |   ✓   |   ✓   |   ✓    |        | `app:site:edit`                                                        |
| Page     | What changed on Publish (#1062): the list of the parts of the draft that differ from the live version, with See it                                                                                                                                                                                                                                                                                     |   ✓   |   ✓   |   ✓    |   ✓    | membership                                                             |
| Page     | Discard on a line of What changed (#1062): put that one part of the draft back to the live version, and put it back again while nothing has changed since. Viewers see the list without Discard                                                                                                                                                                                                        |   ✓   |   ✓   |   ✓    |        | `app:site:edit`                                                        |
| Page     | AI agents' `list_draft_changes` (#1083): the same list of changed parts as What changed, for the creator's agent with `sites:read`                                                                                                                                                                                                                                                                     |   ✓   |   ✓   |   ✓    |   ✓    | membership                                                             |
| Page     | AI agents' `discard_draft_changes` and `put_back_discarded_changes` (#1083): discard named parts or every change, and put the last discard back, for the creator's agent with `sites:edit`. A viewer's agent is refused                                                                                                                                                                                |   ✓   |   ✓   |   ✓    |        | `app:site:edit`                                                        |
| Page     | Fonts for headings and words, a text size, a font file uploaded (Design tab, Style, agents' `set_design` and `upload_font`)                                                                                                                                                                                                                                                                            |   ✓   |   ✓   |   ✓    |        | `app:site:edit`                                                        |
| Page     | Style presets (#730): save a section's look as a preset, pick one on a section, change it (it reaches every section that follows it on the page), rename or delete it; agents' `list_style_presets` and `apply_style_preset`. Viewers see which preset a section follows                                                                                                                               |   ✓   |   ✓   |   ✓    |        | `app:site:edit`                                                        |
| Page     | Copy a style preset to another page (#730): only to a page where the same person may also edit; it becomes that page's own preset                                                                                                                                                                                                                                                                      |   ✓   |   ✓   |   ✓    |        | `app:site:edit` on both pages                                          |
| Page     | Use an example page: replace the home page with it, take its look only, or add its sections (overview's Ideas for your page, #581)                                                                                                                                                                                                                                                                     |   ✓   |   ✓   |   ✓    |        | `app:site:edit`                                                        |
| Page     | Arrange a page's sections on a screen (the editor's Arrange, agents' `arrange_sections`); read the arrangement (`get_page`: anyone who may see the draft)                                                                                                                                                                                                                                              |   ✓   |   ✓   |   ✓    |        | `app:site:edit`                                                        |
| Page     | Read a GitHub profile section from GitHub (#1014): when its link is pasted, or with Read the profile again. The app keeps what GitHub answers; agents and saves never set it. Viewers see the profile as last read                                                                                                                                                                                     |   ✓   |   ✓   |   ✓    |        | `app:site:edit`                                                        |
| Page     | Link-card refresh (#5, sites Worker, about once a week a card): Levuche reads a link card's page again and brings a title, line, picture or icon still as the page gave it up to date, in the draft only; what a creator typed or picked stays. Anyone who may see the draft sees the change; it goes live when someone publishes                                                                      |       |       |        |        | none (system)                                                          |
| Page     | Open an uploaded font file at `/fonts/<id>`: public, with an unguessable address, as live pages load it                                                                                                                                                                                                                                                                                                |   ✓   |   ✓   |   ✓    |   ✓    | none (public, as pictures)                                             |
| Page     | Upload a clip for a section's video background (app#999), served at `/files/<id>`: public, with an unguessable address, as pictures are                                                                                                                                                                                                                                                                |   ✓   |   ✓   |   ✓    |        | `app:site:edit`                                                        |
| Page     | Open a showcase page at one of its share links (`/showcase/<token>`, #565): anyone with a working link (links don't end: owner, 10 Dec 2026), signed in or not                                                                                                                                                                                                                                         |   ✓   |   ✓   |   ✓    |   ✓    | none (public, the token)                                               |
| Page     | See and copy a showcase's working share link again (`/staff/showcases`, agent `share_showcase_link`, kept since migration 0039): the Levuche team only, any member, whoever made the link                                                                                                                                                                                                              |       |       |        |        | none (Levuche team: isStaff)                                           |
| Page     | Open a showcase page's editor from `/staff/showcases` (Edit the page, app#814; the list itself is the Levuche team's, isStaff): shown only on the pages the team member is a member of; staff get no way into anyone else's page, which answers Page not found                                                                                                                                         |   ✓   |   ✓   |   ✓    |   ✓    | membership                                                             |
| Page     | Turn off a showcase's share links (`/staff/showcases` Turn off links, or Make a new link, which turns off the older one): the Levuche team only, any member; the page stays a showcase and opens at no link until a new one is made                                                                                                                                                                    |       |       |        |        | none (Levuche team: isStaff)                                           |
| Page     | Claim a showcase page (`/claim`, #566): any signed-in person with a working share link; they pay the page fee and the page moves into their own workspace                                                                                                                                                                                                                                              |   ✓   |   ✓   |   ✓    |   ✓    | none (signed in + token)                                               |
| Page     | Make a page as a copy of a permanent showcase (`/new?showcase=<token>`): any signed-in person with its link; never one that isn't permanent, and nobody claims or removes a permanent one                                                                                                                                                                                                              |   ✓   |   ✓   |   ✓    |   ✓    | none (signed in + token)                                               |
| Page     | Quick copy of a permanent showcase (`/new?showcase=<token>&quick=1`, #1110): made at once with a generated address, by any signed-in person or guest with its link; a second visit opens the copy that same person made (`sites.copied_by`, their own Buildbase id) instead of making another                                                                                                          |   ✓   |   ✓   |   ✓    |   ✓    | none (signed in + token)                                               |
| Page     | Remove a showcase page for good (`/api/showcase/remove`, #569): anyone with a working share link, signed in or not, after a yes to the question; it records whether a signed-in team member pressed it                                                                                                                                                                                                 |   ✓   |   ✓   |   ✓    |   ✓    | none (public, the token)                                               |
| Page     | Undo a showcase removal within 10 minutes (`/api/showcase/undo`): only the team member who removed it, from that browser                                                                                                                                                                                                                                                                               |       |       |        |        | none (isStaff + same user + undo cookie)                               |
| Page     | Restore a showcase a team member removed (`/staff/showcases` Restore, agent `restore_showcase`), with a reason; refused for anyone else's removal                                                                                                                                                                                                                                                      |       |       |        |        | none (Levuche team: isStaff)                                           |
| Page     | Override a showcase removal made by someone not signed in as the team (`/staff/showcases` only), with a written reason                                                                                                                                                                                                                                                                                 |       |       |        |        | none (Levuche admin: isStaffAdmin)                                     |
| Leads    | See the lead dashboard (`/staff/leads`, `GET /api/staff/leads`, lookup, one lead, research batches): every lead, its accounts, status and history; the Levuche team only                                                                                                                                                                                                                               |       |       |        |        | none (Levuche team: isStaff)                                           |
| Leads    | Add, edit and move leads by hand (`/staff/leads/new`, `/staff/leads/<id>`, the `/api/staff/leads` writes): any team member; every change is in the lead's history with who made it                                                                                                                                                                                                                     |       |       |        |        | none (Levuche team: isStaff)                                           |
| Leads    | Set Messaged, Replied, Declined or Do not contact: a team member by hand only, never an agent                                                                                                                                                                                                                                                                                                          |       |       |        |        | none (Levuche team: isStaff, person)                                   |
| Leads    | Take a lead off Do not contact, with a reason                                                                                                                                                                                                                                                                                                                                                          |       |       |        |        | none (Levuche admin: isStaffAdmin)                                     |
| Leads    | Link a page to a lead or unlink it, make the lead's page a showcase for an account on any platform, record the check on every screen, and make or copy its share link (`/staff/leads/<id>` Page and showcase, `/api/staff/leads/<id>/site`, `/showcase`, `/showcase/test`, `/share-links`; leads phase 2): any team member; each step is in the lead's history; never for a lead marked Do not contact |       |       |        |        | none (Levuche team: isStaff)                                           |
| Leads    | See a lead's share link (one lead's screen, `GET /api/staff/leads/<id>`, agent `get_lead_page`): any team member; never in the leads list                                                                                                                                                                                                                                                              |       |       |        |        | none (Levuche team: isStaff)                                           |
| Leads    | Set Claimed and Expired: Levuche itself, from the showcase (claimed by the creator, or removed unclaimed: since 0041 a showcase ends only when removed); no person or agent                                                                                                                                                                                                                            |       |       |        |        | none (system)                                                          |
| Leads    | Make a showcase or share link for a page or account of a lead marked Do not contact (`/staff/showcases`, agents' `make_showcase` and `share_showcase_link`): nobody                                                                                                                                                                                                                                    |       |       |        |        | refused for everyone                                                   |
| Leads    | Get a post in the team's Slack channel for each lead status change (name, both statuses, who moved it, its reason, a link to the lead; `src/lib/team-slack.ts`): whoever the owner lets into that channel; the app checks nothing, it only posts to the webhook the owner set (`TEAM_SLACK_WEBHOOK_URL`)                                                                                               |       |       |        |        | none (owner: Slack channel members)                                    |
| Page     | Open the "Inspired by @handle" screen (`/new?like=<handle>`, #8): anyone, signed in or not; it shows only what the live page already shows                                                                                                                                                                                                                                                             |   ✓   |   ✓   |   ✓    |   ✓    | none (public, live pages only)                                         |
| Page     | Start a new page with a live page's look (`like=`): any signed-in person, as Make a page; only its colours, fonts and style, never its words or pictures                                                                                                                                                                                                                                               |   ✓   |   ✓   |   ✓    |   ✓    | none (signed in)                                                       |
| Page     | See how many new pages came from this page's badge, as a number only: never which pages or who made them                                                                                                                                                                                                                                                                                               |   ✓   |   ✓   |   ✓    |   ✓    | membership                                                             |
| Page     | Record which affiliate brought a new page (Make a page sends the code its browser kept from a `?ref=` link): set once, never shown to anyone in the app                                                                                                                                                                                                                                                |   ✓   |   ✓   |   ✓    |   ✓    | none (signed in, own new page)                                         |
| Account  | Join the Levuche affiliate program and see one's own link, code, earnings and payouts, and choose how one is paid (`/affiliates`, #571), with a line linking levuche.com's affiliate terms under the join card: any signed-in person, page or not; only ever their own; Buildbase checks the person on every call                                                                                      |   ✓   |   ✓   |   ✓    |   ✓    | none (signed in, own affiliate row)                                    |
| Account  | See one's own affiliate link with Copy, or a quiet line to join, on Home (live page), on Publish after the first publish and in Settings > Links for your bios: anyone signed in, on a page they can open; only their own, read from Buildbase with their session on the server; never another person's link                                                                                           |   ✓   |   ✓   |   ✓    |   ✓    | none (signed in, own affiliate row)                                    |
| Page     | The live badge and Made with Levuche carry the owner's affiliate code (`ref=`) once they joined: only the workspace owner's code, read from Buildbase on the server and put on the pages Buildbase says they own; an admin's, editor's or viewer's never; never a showcase; nobody sets it by hand                                                                                                     |   ✓   |       |        |        | owner (`isOwner`, from Buildbase)                                      |
| Account  | See who joined, what they earned and pay them out: the Levuche team in the Buildbase console only, never in the app                                                                                                                                                                                                                                                                                    |       |       |        |        | none (Buildbase console)                                               |
| Page     | Name and picture                                                                                                                                                                                                                                                                                                                                                                                       |   ✓   |   ✓   |        |        | `workspace:settings:edit`                                              |
| Page     | Address, own domain, take down and put back, read-only API keys                                                                                                                                                                                                                                                                                                                                        |   ✓   |   ✓   |        |        | `app:site:manage`                                                      |
| Page     | Delete, bring back                                                                                                                                                                                                                                                                                                                                                                                     |   ✓   |       |        |        | owner (`isOwner`)                                                      |
| Page     | A guest (#1109) makes and edits their own pages as their owner; the app shows them as Guest with a banner and Save my page (the page's email step) in place of Sign out, and never shows or emails Buildbase's placeholder address. Emails to a page's owners skip a guest owner                                                                                                                       |       |       |        |        | none (Buildbase `isAnonymous`: `isGuest`)                              |
| Money    | See whether the page, packs and no-badge add-on are bought                                                                                                                                                                                                                                                                                                                                             |   ✓   |   ✓   |   ✓    |   ✓    | membership                                                             |
| Money    | Buy the page, packs or the no-badge add-on, buy or renew the own-domain year, agree to Levuche's terms                                                                                                                                                                                                                                                                                                 |   ✓   |   ✓   |        |        | `workspace:billing:manage`                                             |
| Money    | A guest (#1111) gives an email and the 6-digit code Buildbase mails to it before any buy: pressing Buy, or Save my page (Publish with `?save=1`), opens that step, and the checkout goes on once the code is taken. The server's buy checks refuse a guest whatever the browser sends and open the same step                                                                                           |       |       |        |        | none (Buildbase `isAnonymous`: `isGuest`; the code is Buildbase's own) |
| Money    | Receipts                                                                                                                                                                                                                                                                                                                                                                                               |   ✓   |   ✓   |        |        | `workspace:billing:view`                                               |
| Selling  | Connect the Stripe account that gets paid, accept Seller terms                                                                                                                                                                                                                                                                                                                                         |   ✓   |       |        |        | owner (`isOwner`)                                                      |
| Selling  | See what buyers see: a selling section's buyer journey and what each sale leaves the page, before it goes on sale                                                                                                                                                                                                                                                                                      |   ✓   |   ✓   |        |        | `workspace:selling:manage`                                             |
| Selling  | Put on sale, pick a selling section's product, prices, discounts, selling settings, refunds, cancel a membership, charge a balance, ship, deliver                                                                                                                                                                                                                                                      |   ✓   |   ✓   |        |        | `workspace:selling:manage`                                             |
| Selling  | Upload a download's files and publish them for buyers (#779)                                                                                                                                                                                                                                                                                                                                           |   ✓   |   ✓   |        |        | `workspace:selling:manage`                                             |
| Selling  | Set the seller contact details buyers see at checkout and on their order page: an email to write to, and an address                                                                                                                                                                                                                                                                                    |   ✓   |   ✓   |        |        | `workspace:selling:manage`                                             |
| Selling  | Set the invoice details printed on buyers' invoices (#799): legal name, address, tax ID and invoice number prefix, on Selling > Seller details                                                                                                                                                                                                                                                         |   ✓   |   ✓   |        |        | `workspace:selling:manage`                                             |
| Selling  | See sales, orders, buyers, members, students, bookings, payouts, revenue                                                                                                                                                                                                                                                                                                                               |   ✓   |   ✓   |        |        | `workspace:selling:view`                                               |
| Selling  | Open a live page's buy page at `/buy/<section id>` and press to pay: public, like the live page; it only sells what the owner or an admin put on sale                                                                                                                                                                                                                                                  |   ✓   |   ✓   |   ✓    |   ✓    | none (public, as the live page)                                        |
| Selling  | Open an order page at `/order` with the link Buildbase sent after paying or in the receipt, and download its files: public to whoever holds that link, like a receipt                                                                                                                                                                                                                                  |   ✓   |   ✓   |   ✓    |   ✓    | none (the order's token)                                               |
| Selling  | Read Levuche's fee schedule at `/api/selling/fee-schedule` (#250), which levuche.com/fees draws its worked examples from: anyone, signed in or not, from any site; it holds only the fee rule, Stripe's estimate and the example prices, nothing about any creator                                                                                                                                     |   ✓   |   ✓   |   ✓    |   ✓    | none (public, no creator data)                                         |
| Audience | See the inbox, subscribers and form answers                                                                                                                                                                                                                                                                                                                                                            |   ✓   |   ✓   |        |        | `app:audience:view`                                                    |
| Audience | Export (CSV), delete, email subscribers, send sign-ups on, send form answers to a webhook                                                                                                                                                                                                                                                                                                              |   ✓   |   ✓   |        |        | `app:audience:manage`                                                  |
| Team     | See names and roles                                                                                                                                                                                                                                                                                                                                                                                    |   ✓   |   ✓   |   ✓    |   ✓    | `workspace:members:view`                                               |
| Team     | See emails and pending invitations                                                                                                                                                                                                                                                                                                                                                                     |   ✓   |   ✓   |        |        | `workspace:members:invite`                                             |
| Team     | Invite any role, resend, withdraw, change roles, remove anyone but the owner                                                                                                                                                                                                                                                                                                                           |   ✓   |   ✓   |        |        | `workspace:members:*`                                                  |
| Team     | Leave the page                                                                                                                                                                                                                                                                                                                                                                                         |       |   ✓   |   ✓    |   ✓    | membership, not the owner                                              |
| Agents   | Make a showcase, make it permanent or not, get its share link (a new one turns off the older one), and restore a team member's removal through an agent (`make_showcase` with `permanent`, `share_showcase_link`, `restore_showcase`): the Levuche team only, on a page on their own team                                                                                                              |       |       |        |        | none (Levuche team: isStaff)                                           |
| Agents   | Look up, save and move leads through an agent (`find_lead`, `create_lead`, `update_lead`, `add_lead_account`, `set_lead_status`, `list_leads`, `start_research_batch`): the Levuche team only; never Messaged, Replied, Declined or Do not contact                                                                                                                                                     |       |       |        |        | none (Levuche team: isStaff)                                           |
| Agents   | Link a lead's page, read its page, showcase and share link, and record the showcase check through an agent (`link_lead_site`, `get_lead_page`, `record_showcase_test`; `make_showcase` and `share_showcase_link` with `lead_id`): the Levuche team only, for a page on their own team; never for a lead marked Do not contact; at most 10 share links in 10 minutes per team member                    |       |       |        |        | none (Levuche team: isStaff)                                           |
| Agents   | Write levuche.com's showcase stories through an agent (`list_showcase_stories`, `get_showcase_story`, `upload_showcase_picture`, `save_showcase_story`, `delete_showcase_story`, `make_showcase_story`): showcase publishers only                                                                                                                                                                      |       |       |        |        | none (isShowcasePublisher)                                             |
| Agents   | Start a draft showcase story from a permanent showcase, with computer, tablet and phone pictures the server takes (`make_showcase_story`, app#743): showcase publishers only; only a permanent showcase's public page is visited, and nothing is published                                                                                                                                             |       |       |        |        | none (isShowcasePublisher)                                             |
| Agents   | Connect an AI agent: it works with its person's role, never more; buying always asks                                                                                                                                                                                                                                                                                                                   |   ✓   |   ✓   |   ✓    |   ✓    | the person's permissions                                               |
| Agents   | The editor's Ask an AI agent sheet: the server address, a prompt naming the page, its address and id, the private preview link while it's on, and the steps to publish; only where agents are on. Its Publish step opens Publish for those who may publish and shows who can to the rest                                                                                                               |   ✓   |   ✓   |   ✓    |        | `app:site:edit`; Publish: `app:site:publish`                           |
| Agents   | Confirm or decline an agent's request for Seller terms or payments (#786): the owner only, whoever's agent asked; the person whose agent asked sees "Waiting for the page owner" and can withdraw it; nobody else sees it                                                                                                                                                                              |   ✓   |       |        |        | owner (`isOwner`, routing.ts)                                          |
| Agents   | Confirm or decline an agent's request to put on sale, refund or publish a page that sells (#786): an owner or admin, whoever's agent asked; the person whose agent asked sees "Waiting for an owner or admin" and can withdraw it; nobody else sees it                                                                                                                                                 |   ✓   |   ✓   |        |        | `workspace:selling:manage` (`sell`)                                    |
| Agents   | Draft a download product through an agent: its words and price, its files and a draft release (`list_products`, `get_product`, `save_product`, `upload_product_file`, `prepare_release`, #787); never publishes an item or a release, and changes only items still in draft                                                                                                                            |   ✓   |   ✓   |        |        | `workspace:selling:manage` (`sell`)                                    |
| Agents   | Show a product in a draft selling section through an agent (`pick_product`, #787), as the editor's picker; it stays not on sale                                                                                                                                                                                                                                                                        |   ✓   |   ✓   |        |        | `workspace:selling:manage` and `app:site:edit`                         |
| Agents   | See agents' waiting requests on Start selling, the editor, Publish, the page's overview and Your pages (#786): only the ones each person may decide, and their own agent's (routing.ts)                                                                                                                                                                                                                |   ✓   |   ✓   |   ✓    |   ✓    | membership                                                             |

A **showcase page** (#565, [SITES.md](SITES.md#showcase-pages)) is one the
Levuche team made for a creator who hasn't claimed it. While it is one,
nobody publishes it or turns on its private preview link, whatever their
role: the server and agents refuse. Making a page a showcase, sharing it
and making it ordinary again aren't page actions: only the Levuche team
does them, on `/staff/showcases`, checked by `requireStaff` on every
action (the `STAFF_USER_IDS` list, or a verified email at a
`STAFF_EMAIL_DOMAINS` domain; the plan is that the team is the
Buildbase console's owners and admins, #577). Everyone else gets "not
found" there. Claiming and removing are the exceptions, because they belong
to the person it was made for: anyone holding a working share link may
claim it (signed in, paying the fee) or remove it. A **permanent** showcase
(made so on `/staff/showcases` by the team only, `requireStaff`) is an
example on levuche.com, so nobody claims or removes it from its link
(owner, 9 Dec 2026); anyone signed in may start a page as a copy of it.
Showcases and their share links don't end (owner, 10 Dec 2026): a
showcase keeps one working link, which works until the team turns it off
or makes a new one, or the page is made ordinary, claimed, removed,
paused or deleted.
A removal records whether a signed-in team member pressed Remove
(owner, 9 Dec 2026). Only that team member may undo it, for 10 minutes;
anyone on the team may restore a team member's removal later. A removal
by anyone else may be the creator's: restore refuses it, and only a
**Levuche admin** (`isStaffAdmin`: a showcase publisher, the staff list
narrowed by `SHOWCASE_PUBLISHERS` when it is set, so everyone on the team
today) may override it, on `/staff/showcases`, with a written reason.
Every removal, undo, restore and override is logged with who, when, the
page and why.
The team can't make a page permanent while someone holds it at the
checkout, nor once it is claimed (app#739). Once claimed, the page is
in the claimer's own workspace, where they're the owner and the team has no
role.

A **showcase story** is a case study on levuche.com/showcases, kept in
the Buildbase collection `showcases`. It isn't a page action and no page
role reaches it: only a **showcase publisher** may list, read, write or
delete one, upload its pictures, or start one from a permanent showcase,
through the six agent tools. A
publisher is someone on the Levuche team (`isStaff`), narrowed by the
Worker's `SHOWCASE_PUBLISHERS` setting when it is set (user ids, verified
emails, or `*@domain` for every verified address at a domain)
(`isShowcasePublisher`, `src/lib/staff.ts`), checked from their profile on
every call before Buildbase is asked anything; everyone else, team members
not listed and creators alike, is refused with `forbidden`. The writes use
the app Worker's `BUILDBASE_API_TOKEN`, the environment's one org key
(docs/DEPLOY.md). The public only reads published stories on levuche.com,
through the website's server.

Notices follow the same lines (#443): money and audience notices go to the
owner and admins only. Every such email reads its people with one helper,
`noticeRecipients` (`src/lib/notice-recipients.ts`): the owner, then each
admin, from Buildbase's members and roles when it's sent and never stored,
so a removed admin gets the next one no more, and an editor or viewer never
does. Today that's a form's, contact form's or sign-up's answer, a page
taken offline over its payment, and the own-domain reminders: 30 and 7
days before a domain's paid year ends and on the day it ends (#590,
`src/lib/domain-reminders.ts`). The email that someone left the team goes
to the owner alone (#441).

Form answers (C7) are audience, and so is what a Contact form or a
Newsletter sign-up takes (#513), which is kept and shown as answers: the Answers tab shows editors and viewers
one line saying who can, `list_form_answers` refuses them, and a form's
webhook is set or changed only with `app:audience:manage` (editors build
the form and its questions with `app:site:edit`). Each answer's email goes
to the page's admins. On the Answers tab, searching, filtering by section
or day and paging are `app:audience:view`; **Download CSV** (the route
`/api/sites/<id>/answers`, 403 `not_allowed` otherwise) and deleting
answers are `app:audience:manage`. Both are owner and admins today, so
everyone who sees the list may export and delete it.

## How the code checks

- Check a **permission**, never a role name. The one exception is the owner
  (`isOwner`), because Buildbase locks every permission on for admins.
- `getSite(workspaceId)` (screens and server functions) and
  `siteAccess()` (AI agents) give `can(permission)`, `may(need)` and
  `isOwner`, asked of Buildbase once per request. Agent tools name the
  action: `actorSite(actor, db, id, { allow: 'publish' })`. Refusals and
  "who can" lines come from `WHO_CAN` in `permissions.ts`. A role Levuche
  doesn't know (a custom role made in the console) gets exactly its
  permissions and shows its Buildbase name (`roleName`).
- Every server function, route and agent tool checks before it reads or
  writes, whatever the screen showed. Hiding a button is not a check. A
  server action on a page is wrapped in `siteAction(action, …)`
  (`site-action.ts`), so the check and its refusal are written once.
- Screens show a control through `<Allowed access action>`, which shows
  the "who can" line instead, and a read-only screen shows the one
  `<ReadOnlyNotice>`, naming the owner to ask (#436).
- Money (#438): buying and Levuche's terms go through `siteAction('buy')`,
  Seller terms through `siteAction('connectPayouts')` (the owner, as seller
  of record), and Put on sale refuses anyone without `sell`, an editor
  included: editors lay out a selling section but don't put it on sale.
  Screens decide with `getSite().allows(action)`, the same check.
  Start selling (`/sites/<id>/selling/setup`, #187) shows its steps to the
  owner only; others there are told to ask the owner. The Selling area
  (`/sites/<id>/selling`, #1065: Overview, Products, Orders, Payouts,
  Documents, Seller details, Bank account, Tax at checkout) and its menu
  item show to `seeSales` (owner and admins); anyone else who opens it
  lands on Start selling. Bank account and Documents show Stripe's screens
  to `connectPayouts` (the owner) only; an admin there is told the owner
  can. Tax at checkout lets the owner change the choice and shows it to
  an admin read-only. The orders CSV
  (`/api/sites/<id>/orders`) checks `seeSales` the same way and refuses
  others with 403. Stripe and payouts are
  manageable by the owner, products, a download's files, refunds and the
  contact details buyers see and the invoice details (#799) by `sell`.
  Buildbase checks each again. The buy and order
  pages show those contact details to anyone who opens them, like the
  seller's name.
- AI agents (#439) have their person's role on each page, checked on every
  call by the action's name (`actorSite(..., { allow })`), so a lowered or
  removed role counts from the next call. A refusal is `forbidden` with the
  same "who can" line. The team tools mark the owner and refuse to change
  or remove them, and an invitation's summary says what the role allows.
  Only the owner and admins make someone an admin: a role given by an
  invitation or a role change goes through `rolesToGive`, so a role made in
  the console that can change the team gives editor and viewer only.
- Access can change while a screen is open (#437). A refused action
  redraws the screen, so a lowered role sees it read-only straight away.
  Someone taken off the page sees "You’re no longer on this page" in a
  browser that had it open, someone who left it sees "You left this
  page" there, and a plain "not found" anywhere else, so
  nobody learns which pages exist. Two people (or a person and an AI
  agent) changing the same section, design, arrangement, page layout,
  policy draft, sharing words and look, link tagging, footer or short
  link never overwrite each other unseen: the later save is refused and
  names who saved first, when it's known ("Sam changed the footer a minute
  ago… reload to see the latest"; "Sam’s AI agent…"; "a former teammate"
  for someone no longer on the page). The Publish screen and the editor's
  publish sheet note teammates who changed the draft in the last 10
  minutes; publishing isn't blocked by it.
- A screen someone may open but not change shows it read-only, with one
  line saying who can ("Only admins can change the address"). A screen
  someone may not open at all, or data they may not see (money, buyers,
  emails), is left out with no hint of its numbers.
- A new permission is added in Buildbase (development, then production)
  by the owner, listed in the setup issue, and granted to the roles in the
  matrix. Admin gets it automatically.

## Before you build a feature

Every feature, fix that adds an action, new screen, new data, agent tool,
notice or API route needs its roles planned **before** the code. People
and AI agents alike:

1. Name each new action and each kind of data the feature reads or shows.
2. For each one, decide the row: which roles may, and which permission
   (or `isOwner`) checks it. Reuse a permission from the matrix when one
   fits; add a new `app:*` permission only when none does.
3. Write those rows in the issue's "Who can do this" part, and add them
   to the matrix above in the same pull request.
4. Decide what each role that may not sees instead: read-only, a line
   saying who can, or nothing.
5. Check it in the server code, the agent tool and the screen, and add a
   test that a role without the permission is refused.
6. Fill "Roles and permissions" in the pull request. CI refuses a pull
   request where it's empty.

If nothing changes for roles (a pure refactor, styles, docs), say so in
that part of the pull request.
